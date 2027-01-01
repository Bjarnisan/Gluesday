"""Unit test of the check for updates (backend/updates.py, NFR-212, NFR-213): no network, no GPU.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\updates_test.py

Covers: versions compared as numbers; the answers (no release, older, equal, newer, broken, slow, no network); once a
day; the download's rules (wrong host, http, wrong sum, too big, wrong size, redirects); the setup started only for a
checked file; both routes behind the guard. Exit code 1 if any check failed.
"""
from __future__ import annotations

import hashlib
import io
import json
import shutil
import sys
import tempfile
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi import FastAPI, HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import guard  # noqa: E402
import updates as U  # noqa: E402

results: list[tuple[str, bool]] = []


def check(name: str, ok: bool, info: str = "") -> None:
    results.append((name, ok))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)


FILES = U.SOURCE.files
SETUP = b"MZ pretend setup " * 1000


def latest(version="1.1.0", data=SETUP, **entry) -> bytes:
    e = {"name": "Gluesday-Setup-x64.exe", "sha256": hashlib.sha256(data).hexdigest(), "size": len(data), **entry}
    return json.dumps({"version": version, "files": {"x64": e}}).encode()


def release(names=("latest.json", "Gluesday-Setup-x64.exe"), base=FILES + "v1.1.0/") -> bytes:
    return json.dumps({"assets": [{"name": n, "browser_download_url": base + n} for n in names]}).encode()


class Net:
    """A pretend internet: address -> (status, headers, bytes), or an exception."""

    def __init__(self, **over):
        self.asked: list[str] = []
        self.pages = {U.SOURCE.api: (200, {}, release()), FILES + "v1.1.0/latest.json": (200, {}, latest()),
                      FILES + "v1.1.0/Gluesday-Setup-x64.exe": (200, {}, SETUP)}

    def __call__(self, url, timeout):
        self.asked.append(url)
        page = self.pages.get(url, (404, {}, b""))
        if isinstance(page, BaseException):
            raise page
        status, headers, body = page
        return status, headers, io.BytesIO(body)


root = Path(tempfile.mkdtemp(prefix="gluesday-updates-test-"))


def copy(name: str, version="1.0.0", how="setup", net=None, started=None, clock=time.time) -> U.Updates:
    d = root / name
    (d / "app").mkdir(parents=True)
    (d / "app" / "package.json").write_text(json.dumps({"version": version}), "utf-8")
    if how == "setup":
        (d / U.MARKER).write_text(json.dumps({"arch": "x64"}), "utf-8")
    if how == "git":
        (d / ".git").write_text("gitdir: elsewhere", "utf-8")
    return U.Updates(d, d / "state.json", http=net or Net(), clock=clock,
                     start_setup=lambda exe, r: started.append((exe, r)) if started is not None else None)


def ask(u: U.Updates, now=False) -> dict:
    u.status(now)
    if u.thread:
        u.thread.join(5)
    return u.status()


print("versions")
check("1.10 is newer than 1.9", U.newer("1.10.0", "1.9.9"))
check("v1.1 is newer than 1.0.0", U.newer("v1.1", "1.0.0"))
check("equal and older are not newer", not U.newer("1.0", "1.0.0") and not U.newer("0.9", "1.0.0"))
check("words are not a version", not U.newer("2.0-beta", "1.0.0") and not U.newer("", "1.0.0") and not U.newer(None, "1.0.0"))

print("the answers")
a = ask(copy("newer"))
check("a newer one is offered", a["newer"] == "1.1.0" and a["can"] and a["how"] == "setup" and a["current"] == "1.0.0", str(a))
a = ask(copy("older", version="1.2.0"))
check("an older one is never offered", a["newer"] is None and not a["can"] and a["ok"], str(a))
a = ask(copy("equal", version="1.1.0"))
check("nor an equal one", a["newer"] is None, str(a))
net = Net()
net.pages[U.SOURCE.api] = (404, {}, b"")
a = ask(copy("none", net=net))
check("no release: nothing", a["newer"] is None and a["ok"], str(a))
for name, page in (("not-json", (200, {}, b"<html>")), ("no-assets", (200, {}, b"{}")), ("error", (500, {}, b"")),
                   ("no-network", OSError("no network")), ("slow", TimeoutError("timed out")),
                   ("huge", (200, {}, b"[" * (U.MAX_ANSWER + 2)))):
    net = Net()
    net.pages[U.SOURCE.api] = page
    a = ask(copy(name, net=net))
    check(f"{name}: nothing", a["newer"] is None and a["ok"] is False and a["phase"] == "idle", str(a))
for name, body in (("no-version", b"{}"), ("bad-version", latest("new!")), ("bad-sum", latest(sha256="abc")),
                   ("bad-size", latest(size=-1)), ("giant", latest(size=U.MAX_SETUP + 1)), ("other-name", latest(name="x.exe"))):
    net = Net()
    net.pages[FILES + "v1.1.0/latest.json"] = (200, {}, body)
    a = ask(copy(name, net=net))
    check(f"latest.json {name}: nothing", a["newer"] is None, str(a))

gate = threading.Event()


class Slow(Net):
    def __call__(self, url, timeout):
        gate.wait(5)
        return super().__call__(url, timeout)


u = copy("waits", net=Slow())
t0 = time.time()
a = u.status()
check("nothing waits for the look", a["checking"] and a["newer"] is None and time.time() - t0 < 0.5, str(a))
gate.set()
u.thread.join(5)
check("and its answer comes later", u.status()["newer"] == "1.1.0")

print("once a day")
now = [1_000_000.0]
net = Net()
u = copy("daily", net=net, clock=lambda: now[0])
ask(u)
first = len(net.asked)
now[0] += U.DAY - 60
ask(u)
check("not again within a day", len(net.asked) == first)
u2 = U.Updates(u.root, u.state_file, http=net, clock=lambda: now[0])
check("also not after a restart (kept in a file)", ask(u2)["newer"] == "1.1.0" and len(net.asked) == first)
ask(u2, now=True)
check("Look now asks", len(net.asked) > first)
second = len(net.asked)
ask(u2, now=True)
check("pressed twice asks once", len(net.asked) == second)
now[0] += U.DAY + 1
ask(u)
check("after a day it asks again", len(net.asked) > second)

print("the note of it")
net = Net()
u = copy("held", net=net)
u.state_file.parent.mkdir(parents=True, exist_ok=True)
u.state_file.write_text("{}", "utf-8")
held = open(u.state_file, "rb")  # (as a virus scanner does: Windows lets nobody put another in its place)
threading.Timer(0.3, held.close).start()
check("held for a moment: the newer version is still told", ask(u)["newer"] == "1.1.0")
check("and noted", json.loads(u.state_file.read_text("utf-8")).get("found", {}).get("version") == "1.1.0")

print("addresses")
ok = FILES + "v1.1.0/Gluesday-Setup-x64.exe"
check("a file of a release", U.allowed(ok))
for bad in (ok.replace("https", "http"), ok.replace("github.com", "github.com.evil.test"), ok.replace("Bjarnisan", "somebody"),
            ok.replace("https://", "https://user@"), FILES + "../../../x/y", FILES + "%2e%2e/x", "https://objects.githubusercontent.com/x",
            "file:///C:/x.exe", ok.replace("github.com", "github.com:444")):
    check(f"refused: {bad}", not U.allowed(bad))
check("GitHub's file host, as a redirect only", U.allowed("https://release-assets.githubusercontent.com/a?b=c", redirected=True))
check("no other host as a redirect", not U.allowed("https://evil.test/x", redirected=True))
check("no http as a redirect", not U.allowed("http://objects.githubusercontent.com/x", redirected=True))


def fetch(name: str, change) -> tuple[str, U.Updates, list, Net]:
    """start() with a changed internet: what it says, and what was started."""
    net, started = Net(), []
    change(net)
    u = copy(name, net=net, started=started)
    try:
        u.start()
        said = ""
    except HTTPException as e:
        said = str(e.detail)
    time.sleep(0.8)
    return said, u, started, net


def left() -> list[Path]:
    return [p for d in Path(tempfile.gettempdir()).glob(U.TEMP_PREFIX + "*") for p in d.iterdir()]


print("the download")
setup_url = FILES + "v1.1.0/Gluesday-Setup-x64.exe"
said, u, started, _ = fetch("good", lambda n: None)
check("a checked file is started, for this folder", not said and len(started) == 1 and started[0][1] == u.root
      and started[0][0].read_bytes() == SETUP and u.phase == "installing", f"{said} {started} {u.phase}")


def redirect(to):
    def change(n):
        n.pages[setup_url] = (302, {"Location": to}, b"")
        n.pages["https://release-assets.githubusercontent.com/f"] = (200, {}, SETUP)
        n.pages["https://evil.test/f"] = (200, {}, SETUP)
        n.pages["http://release-assets.githubusercontent.com/f"] = (200, {}, SETUP)
    return change


said, u, started, _ = fetch("redirect", redirect("https://release-assets.githubusercontent.com/f"))
check("a redirect to GitHub's file host is followed", len(started) == 1, said)
for name, change in (
    ("wrong-host", redirect("https://evil.test/f")),
    ("http", redirect("http://release-assets.githubusercontent.com/f")),
    ("wrong-sum", lambda n: n.pages.__setitem__(setup_url, (200, {}, SETUP[:-1] + b"!"))),
    ("too-big", lambda n: n.pages.__setitem__(setup_url, (200, {}, SETUP + b"more"))),
    ("cut-short", lambda n: n.pages.__setitem__(setup_url, (200, {}, SETUP[:100]))),
    ("not-there", lambda n: n.pages.__setitem__(setup_url, (404, {}, b""))),
    ("network", lambda n: n.pages.__setitem__(setup_url, OSError("reset"))),
    ("assets-elsewhere", lambda n: n.pages.__setitem__(U.SOURCE.api, (200, {}, release(base="https://evil.test/")))),
):
    U.Updates._clean_temp()
    said, u, started, net = fetch(name, change)
    check(f"{name}: said, nothing started, nothing kept",
          bool(said) and not started and u.phase == "failed" and u.why == said and not left()
          and not any("evil.test" in x or x.startswith("http:") for x in net.asked), f"{said!r} {started} {left()} {net.asked}")
said, u, started, _ = fetch("same", lambda n: n.pages.__setitem__(FILES + "v1.1.0/latest.json", (200, {}, latest("1.0.0"))))
check("an equal version is not fetched", bool(said) and not started, said)

print("copies that cannot update themselves")
for how in ("git", "download"):
    u = copy(how, how=how)
    a = ask(u)
    check(f"{how}: told, but not offered", a["newer"] == "1.1.0" and a["how"] == how and not a["can"], str(a))
    try:
        u.start()
        check(f"{how}: start refused", False)
    except HTTPException as e:
        check(f"{how}: start refused", e.status_code == 409)

print("a setup that gives up")
u = copy("gives-up")
u.phase, u.setup = "installing", type("P", (), {"poll": lambda self: 3})()
a = u.status()
check("is told to the page", a["phase"] == "failed" and bool(a["why"]), str(a))

print("behind the guard")
app = FastAPI()
guard.install(app, ["http://127.0.0.1:8765"], {})
started = []
app.include_router(U.router(copy("guarded", started=started)))
c = TestClient(app, base_url="http://127.0.0.1:8765")
for name, headers in (("another origin", {"origin": "https://evil.test"}), ("another page", {"sec-fetch-site": "cross-site"}),
                      ("another host", {"host": "evil.test:8765"})):
    codes = [c.get("/api/update", headers=headers).status_code, c.post("/api/update/start", headers=headers).status_code]
    check(f"{name}: refused on both routes", codes == [403, 403], str(codes))
time.sleep(0.8)
check("and nothing was started", not started)
check("the app's own page is answered", c.get("/api/update", headers={"sec-fetch-site": "same-origin"}).status_code == 200)

U.Updates._clean_temp()
shutil.rmtree(root, ignore_errors=True)
bad = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(bad)} of {len(results)} checks passed")
sys.exit(1 if bad else 0)
