"""Unit test of the request guard (backend/guard.py, NFR-042) on a tiny app: no GPU, no models.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\guard_test.py

Covers: another website's Origin is refused on reads, writes, deletes and CORS preflights; a DNS-rebinding Host
is refused even without an Origin; requests that another page started are refused except a link to the start page;
the app's own origins and requests without an Origin pass, also through the Vite dev proxy; the body limits; and
server.py installs the guard. Exit code 1 if any check failed.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import guard  # noqa: E402

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append((name, ok, info))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info else ""), flush=True)
    return ok


ORIGINS = ["http://127.0.0.1:8765", "http://localhost:8765"]
calls: list[str] = []
app = FastAPI()
guard.install(app, ORIGINS, {"/big": 10_000_000, "/files/": 5_000_000})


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


@app.post("/{path:path}")
async def take(path: str, request: Request):
    n = len(await request.body())
    calls.append(f"took {n}")
    return {"bytes": n}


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
DEV = {"Host": "localhost:5173", "Origin": "http://127.0.0.1:8765", "Sec-Fetch-Site": "same-origin"}
r = c.put("/api/projects/a", headers=DEV)
check("through the Vite proxy, which speaks for its own page: 200", r.status_code == 200)
r = c.get("/api/projects", headers={"Host": "[::1]:8765"})
check("Host [::1]: 200", r.status_code == 200)
vite = (Path(__file__).resolve().parents[2] / "app" / "vite.config.ts").read_text(encoding="utf-8")
check("(the proxy does that only for the page it serves itself)", "if (req.headers.origin === `http://${req.headers.host}`)" in vite)

check("(and speaks to the port the backend listens on)", "process.env.CCC_PORT" in vite)

print("-- other websites are refused, and nothing runs")
EVIL = ["https://evil.example", "http://localhost.evil.example", "null", "http://localhost:5173", "http://127.0.0.1"]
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
for host in ("127.0.0.1:8765@evil.example", "127.0.0.1:8765, evil.example", "localhost:evil", "localhost:", "localhost:8765:1",
             "[::1]x:8765", "::1", "", "localhost:8765 "[:-1] + "/x"):
    r = c.get("/api/projects", headers={"Host": host})
    check(f"Host {host!r} is not a name and a port: 403", r.status_code == 403, f"{r.status_code}")
g = guard.Guard(None, frozenset(guard.norm_origin(o) for o in ORIGINS), guard.LOCAL_HOSTS, {})
scope = {"type": "http", "method": "GET", "path": "/"}
for what, hosts, ok in (("no Host", [], False), ("two Hosts", [b"127.0.0.1:8765", b"evil.example"], False), ("one Host", [b"127.0.0.1:8765"], True)):
    check(f"{what}: {'passes' if ok else 'refused'}", (g.refusal(scope, guard.Headers(raw=[(b"host", h) for h in hosts])) is None) == ok)
check("nothing ran under a rebinding host", calls == [], str(calls))

print("-- requests that another page started (Sec-Fetch-Site)")
LINK = {"Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document", "Sec-Fetch-User": "?1"}
calls.clear()
for site in ("cross-site", "same-site"):
    for path in ("/api/projects", "/harness.html", "/assets/main.js", "/references/a/b.jpg"):
        for what, h in (("a picture", {"Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "image"}), ("a link", LINK),
                        ("a frame", {"Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "iframe"})):
            r = c.get(path, headers={"Sec-Fetch-Site": site, **h})
            check(f"{site}: {path} as {what}: 403", r.status_code == 403, f"{r.status_code}")
    r = c.get("/", headers={"Sec-Fetch-Site": site, **LINK})
    check(f"{site}: a link to the start page opens the app", r.status_code == 200, f"{r.status_code}")
    r = c.get("/?view=full", headers={"Sec-Fetch-Site": site, **LINK})
    check(f"{site}: with a view of its own too", r.status_code == 200, f"{r.status_code}")
    r = c.get("/", headers={"Sec-Fetch-Site": site, "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "iframe"})
    check(f"{site}: the start page in a frame: 403", r.status_code == 403, f"{r.status_code}")
    r = c.post("/", headers={"Sec-Fetch-Site": site, **LINK})
    check(f"{site}: a form sent to the start page: 403", r.status_code == 403, f"{r.status_code}")
check("nothing ran", calls == [], str(calls))
for site in ("none", "same-origin"):
    r = c.get("/api/projects", headers={"Sec-Fetch-Site": site, **LINK})
    check(f"{site} (a bookmark, a typed address, the app itself): 200", r.status_code == 200, f"{r.status_code}")

print("-- how much a request may send")


def body(n: int, step: int = 100_000):
    for i in range(0, n, step):
        yield b"x" * min(step, n - i)


for path, most in (("/any", guard.LIMIT_DEFAULT), ("/big", 10_000_000), ("/files/x", 5_000_000), ("/files", guard.LIMIT_DEFAULT)):
    for how, make in (("announced", lambda n: b"x" * n), ("in chunks", body)):
        calls.clear()
        r = c.post(path, content=make(most))
        check(f"{path}, {how}: {most} bytes pass", r.status_code == 200 and calls == [f"took {most}"], f"{r.status_code} {calls}")
        calls.clear()
        r = c.post(path, content=make(most + 1))
        check(f"{path}, {how}: one more is a 413, and nothing ran", r.status_code == 413 and calls == [] and "too large" in r.text, f"{r.status_code} {calls}")

print("-- headers")
for r in (c.get("/"), c.get("/", headers={"Host": "evil.example"}), c.post("/any", content=b"x" * (guard.LIMIT_DEFAULT + 1)), c.get("/none")):
    check(f"a {r.status_code} carries the security headers", all(r.headers.get(k) == v for k, v in guard.SECURITY_HEADERS.items()))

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
