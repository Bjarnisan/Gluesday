"""The helper's start: the port is taken first, the page is there before the AI part, and nothing about that is hidden.

Run:  backend/.venv/Scripts/python.exe -I backend/tests/start_test.py
"""
import json
import os
import socket
import struct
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


def give_up(port: int) -> bool:
    """A caller that goes away before it was answered, as a browser does. True when somebody was there to call."""
    with socket.socket() as s:
        s.settimeout(1)
        s.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("hh", 1, 0))
        try:
            s.connect(("127.0.0.1", port))
            return True
        except OSError:
            return False


# in a process of its own: what the import alone brings in, and what the answer is before the AI part is there
probe = """
import sys; sys.path.insert(0, r'%s')
import json, server
from types import SimpleNamespace as N
server.applog.previous_crash_for = lambda request: None
h = server.health(N())
server.hub.on_disk = lambda key: True
server.hub.cuda_likely = lambda: False
no_card = server._models_on_disk()
heavy = [m for m in ('torch', 'transformers', 'diffusers') if m in sys.modules]
print(json.dumps({'heavy': heavy, 'h': h, 'off': bool(server.AI_OFF), 'loaded': server.AI_LOADED, 'no_card': no_card}))
""" % BACKEND

# when the AI part begins to get ready, with stand-ins for the loading and short waits; and the priority it runs at
turns = """
import sys; sys.path.insert(0, r'%s')
import ctypes, json, threading, time, server
server.AI_OFF = None
server.AI_AFTER_START_S, server.AI_AT_LAST_S, server.AI_LETS_PASS_S, server.AI_STEPS_BACK_S = 1.0, 3.0, 5.0, 1.0
k = ctypes.windll.kernel32 if sys.platform == 'win32' else None
def level():
    return k.GetPriorityClass(ctypes.c_void_p(-1)) if k else 0
usual, out = level(), {}
def run(name, *acts):
    server._page_out.clear(); server._begin_ai.clear()
    t0, began = time.time(), []
    server._load_ai = lambda: None
    server._warm_all = lambda: (server._next_step(), began.append((round(time.time() - t0, 2), level())))
    t = threading.Thread(target=server._warmup); t.start()
    for act in acts:
        time.sleep(0.3); act()
    t.join(20)
    out[name] = [*began[0], level()]
run('nobody')
run('page only', server._page_out.set)
run('drawn', server._page_out.set, server.drawn)
def ask():
    g = server._need_ai(); next(g); out['asked at'] = level(); time.sleep(1); g.close()
run('asked', server._page_out.set, ask)
server._page_out.clear(); server._begin_ai.set()
server._warm_all = lambda: (server._next_step(), time.sleep(1.5), out.update(long=[level()]), server._next_step(), out['long'].append(level()))
server._warmup()
print(json.dumps({'usual': usual, 'low': 0x4000 if k else 0, **out}))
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
        n = got["no_card"]
        check("without an NVIDIA card it does not promise to make pictures, only to cut out", n["segment"]["available"] and not n["generate"]["available"] and not n["redraw"]["available"])
        if not got["off"]:
            h = got["h"]
            check("health says so: warming up, not done, no graphics card named",
                  h["ai"] and h["models"]["segment"]["warming"] and not h["warmup"]["done"] and h["gpu"] is None and h["vram"] is None)

    r = subprocess.run([sys.executable, "-B", "-c", turns], env=env, capture_output=True, text=True, encoding="utf-8", timeout=120)
    got = json.loads(r.stdout.strip().splitlines()[-1]) if r.returncode == 0 else None
    check("the warm-up runs with stand-ins", got is not None, r.stderr[-300:])
    if got:
        low, usual = got["low"], got["usual"]
        check("no page: it begins by itself", 0.9 < got["nobody"][0] < 2, str(got["nobody"]))
        check("a page that never says it has drawn: it begins at last", 3 < got["page only"][0] < 5, str(got["page only"]))
        check("a page that has drawn: at once", 0.5 < got["drawn"][0] < 1, str(got["drawn"]))
        check("it lets other programs go first, and takes its place again after", all(got[n][1] == low and got[n][2] == usual for n in ("nobody", "page only", "drawn")))
        check("a long one goes on at the usual priority", got["long"] == [usual, usual], str(got["long"]))
        check("an AI request before that is answered first, at full speed", got["asked at"] == usual and 1.5 < got["asked"][0] < 2.5, str(got["asked"]))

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
        # callers that give up, while it loads the AI part and after: the port stays open (Python's usual loop on Windows closes it)
        n = 0
        while n < 1500 and give_up(port):
            n += 1
        try:
            with urllib.request.urlopen(base + "/api/health", timeout=30) as h:
                heard = json.load(h)["ok"] is True
        except OSError:
            heard = False
        check("1500 callers that give up do not make it deaf", n == 1500 and heard, f"{n} called")
        two = subprocess.run(cmd, env=env, capture_output=True, text=True, encoding="utf-8", timeout=60)
        check("a second helper on the same port stops and says why", two.returncode == 1 and "is taken" in two.stderr, f"exit {two.returncode}")
        with urllib.request.urlopen(base + "/api/health", timeout=30) as h:
            check("the first one goes on", json.load(h)["ok"] is True)
    finally:
        p.terminate()
        p.wait(20)

print("all passed" if not bad else f"{bad} failed")
sys.exit(1 if bad else 0)