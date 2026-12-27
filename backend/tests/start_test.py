"""The helper's start: the port is taken first, the page is there before the AI part, and nothing about that is hidden.

Run:  backend/.venv/Scripts/python.exe -I backend/tests/start_test.py
"""
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
bad = 0


def check(name: str, ok: bool, more: str = "") -> None:
    global bad
    bad += not ok
    print(("ok   " if ok else "FAIL ") + name + (f"  ({more})" if more else ""))


# in a process of its own: what the import alone brings in, and what the answer is before the AI part is there
probe = """
import sys; sys.path.insert(0, r'%s')
import json, server
from types import SimpleNamespace as N
server.applog.previous_crash_for = lambda request: None
h = server.health(N())
heavy = [m for m in ('torch', 'transformers', 'diffusers') if m in sys.modules]
print(json.dumps({'heavy': heavy, 'h': h, 'off': bool(server.AI_OFF), 'loaded': server.AI_LOADED}))
""" % BACKEND

with tempfile.TemporaryDirectory(prefix="gluesday-start-test-", ignore_cleanup_errors=True) as tmp:
    dist = Path(tmp) / "dist"
    (dist / "assets").mkdir(parents=True)  # (without it the helper does not take the folder for a built app)
    (dist / "index.html").write_text("<!doctype html><title>page</title>", encoding="utf-8")
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {**os.environ, "CCC_LOG_DIR": str(Path(tmp) / "logs"), "CCC_PROJECTS_DIR": str(Path(tmp) / "projects"),
           "CCC_DIST_DIR": str(dist), "CCC_PORT": str(port), "CCC_PRELOAD": "none", "PYTHONIOENCODING": "utf-8"}
    r = subprocess.run([sys.executable, "-B", "-c", probe], env=env, capture_output=True, text=True, encoding="utf-8", timeout=120)
    got = json.loads(r.stdout.strip().splitlines()[-1]) if r.returncode == 0 else None
    check("the server can be imported", got is not None, r.stderr[-300:])
    if got:
        check("PyTorch is not loaded for that", not got["heavy"], ", ".join(got["heavy"]))
        if not got["off"]:
            h = got["h"]
            check("health says so: warming up, not done, no graphics card named",
                  h["ai"] and h["models"]["segment"]["warming"] and not h["warmup"]["done"] and h["gpu"] is None and h["vram"] is None)

    base = f"http://127.0.0.1:{port}"
    cmd = [sys.executable, "-B", str(BACKEND / "server.py")]
    p = subprocess.Popen(cmd, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        until = time.time() + 60
        while time.time() < until:
            try:
                socket.create_connection(("127.0.0.1", port), 1).close()
                break
            except OSError:
                time.sleep(0.02)
        # one call, at once: it has to wait for its answer, not be refused
        with urllib.request.urlopen(base + "/", timeout=60) as page:
            check("a call made the moment the port is open gets the page", page.status == 200 and b"page" in page.read())
        with urllib.request.urlopen(base + "/api/health", timeout=30) as h:
            check("and health right after", json.load(h)["ok"] is True)
        two = subprocess.run(cmd, env=env, capture_output=True, text=True, encoding="utf-8", timeout=60)
        check("a second helper on the same port stops and says why", two.returncode == 1 and "is taken" in two.stderr, f"exit {two.returncode}")
        with urllib.request.urlopen(base + "/api/health", timeout=30) as h:
            check("the first one goes on", json.load(h)["ok"] is True)
    finally:
        p.terminate()
        p.wait(20)

print("all passed" if not bad else f"{bad} failed")
sys.exit(1 if bad else 0)