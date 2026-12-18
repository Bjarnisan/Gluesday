"""Unit test of the request guard (backend/guard.py, NFR-042) on a tiny app: no GPU, no models.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\guard_test.py

Covers: another website's Origin is refused on reads, writes, deletes and CORS preflights; a DNS-rebinding Host
is refused even without an Origin; the app's own origins (backend, Vite dev, preview) and requests without an
Origin pass; and server.py installs the guard. Exit code 1 if any check failed.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi import FastAPI  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import guard  # noqa: E402

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append((name, ok, info))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info else ""), flush=True)
    return ok


ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173", "http://127.0.0.1:4173",
           "http://127.0.0.1:8765", "http://localhost:8765"]
calls: list[str] = []
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS[:4], allow_methods=["*"], allow_headers=["*"])
guard.install(app, ORIGINS)


@app.get("/api/projects")
def list_projects():
    calls.append("list")
    return {"projects": ["secret card"]}


@app.put("/api/projects/{name}")
def save(name: str):
    calls.append("save " + name)
    return {"ok": True}


@app.delete("/api/projects/{name}")
def delete(name: str):
    calls.append("delete " + name)
    return {"ok": True}


@app.post("/api/generate")
def generate():
    calls.append("generate")
    return {"ok": True}


@app.get("/")
def index():
    return {"page": "app"}


c = TestClient(app, base_url="http://127.0.0.1:8765")

print("-- hostname()")
check("port stripped", guard.hostname("localhost:5173") == "localhost")
check("ipv6 in brackets", guard.hostname("[::1]:8765") == "::1")
check("bare host", guard.hostname("127.0.0.1") == "127.0.0.1")
check("case folded", guard.hostname("LocalHost:1") == "localhost")

print("-- the app itself passes")
for o in ORIGINS:
    calls.clear()
    r = c.put("/api/projects/a", headers={"Origin": o})
    check(f"PUT from {o}: 200 and saved", r.status_code == 200 and calls == ["save a"], f"{r.status_code} {calls}")
r = c.get("/api/projects")
check("GET without Origin (same-origin read): 200", r.status_code == 200)
r = c.get("/api/projects", headers={"Host": "localhost:5173", "Origin": "http://localhost:5173"})
check("through the Vite proxy (Host localhost:5173): 200", r.status_code == 200)
r = c.get("/api/projects", headers={"Host": "[::1]:8765"})
check("Host [::1]: 200", r.status_code == 200)
r = c.options("/api/projects/a", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "PUT"})
check("preflight from the dev server: allowed", r.status_code == 200
      and r.headers.get("access-control-allow-origin") == "http://localhost:5173", f"{r.status_code}")

print("-- other websites are refused, and nothing runs")
EVIL = ["https://evil.example", "http://localhost.evil.example", "null", "http://localhost:5174", "http://127.0.0.1"]
for o in EVIL:
    calls.clear()
    for method, path in (("PUT", "/api/projects/a"), ("DELETE", "/api/projects/a"), ("POST", "/api/generate"),
                         ("GET", "/api/projects")):
        r = c.request(method, path, headers={"Origin": o, "Content-Type": "text/plain"}, content=b"x")
        check(f"{method} {path} from {o}: 403", r.status_code == 403, f"{r.status_code}")
    check(f"nothing ran for {o}", calls == [], str(calls))
r = c.post("/api/generate", headers={"Origin": "https://evil.example", "Content-Type": "application/x-www-form-urlencoded"},
           content=b"prompt=x")
check("HTML form post from another site: 403", r.status_code == 403)
r = c.options("/api/projects/a", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "DELETE"})
check("preflight from another site: 403, no allow-origin",
      r.status_code == 403 and "access-control-allow-origin" not in r.headers, f"{r.status_code}")

print("-- DNS rebinding (attacker's host name pointing at 127.0.0.1)")
calls.clear()
for host in ("evil.example", "evil.example:8765", "127.0.0.1.nip.io:8765", "192.168.1.20:8765"):
    r = c.get("/api/projects", headers={"Host": host})
    check(f"GET with Host {host}: 403 (no Origin needed)", r.status_code == 403, f"{r.status_code}")
    r = c.put("/api/projects/a", headers={"Host": host})
    check(f"PUT with Host {host}: 403", r.status_code == 403, f"{r.status_code}")
    r = c.get("/", headers={"Host": host})
    check(f"the page itself with Host {host}: 403", r.status_code == 403, f"{r.status_code}")
check("nothing ran under a rebinding host", calls == [], str(calls))

print("-- server.py installs the guard before any route")
src = (Path(__file__).resolve().parents[1] / "server.py").read_text(encoding="utf-8")
i_guard = src.find("guard.install(app")
i_route = src.find("@app.")
check("guard.install(app, ...) present", i_guard > 0)
check("installed before the first route", 0 < i_guard < i_route, f"{i_guard} vs {i_route}")
check("uses the same origins as the log", "applog.configure(LOG_DIR, APP_ORIGINS)" in src)

failed = [n for n, ok, _ in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
