"""fullspeed.py: the helper asks Windows not to slow it (a process without a window is slowed to save power, about 5x on a Snapdragon).
That it is set, for this process and for a child by its handle, that CCC_FULL_SPEED=0 leaves it to Windows, and that the helper,
started hidden as start.ps1 starts it, says so in its log. Elsewhere than Windows it does nothing.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\fullspeed_test.py

Exit code 1 if any check failed.
"""
from __future__ import annotations

import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
import fullspeed  # noqa: E402

results: list[bool] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append(bool(ok))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)
    return bool(ok)


if sys.platform != "win32":
    check("not Windows: nothing is done", fullspeed.full_speed() == "" and fullspeed.throttled() is None)
    sys.exit(0 if all(results) else 1)

os.environ.pop("CCC_FULL_SPEED", None)
said = fullspeed.full_speed()
check("this process: set", said == "full speed", said)
check("... and Windows says it is not slowed", fullspeed.throttled() is False, str(fullspeed.throttled()))

# a child by its handle (as heic.py does with its PowerShell)
with subprocess.Popen([sys.executable, "-c", "import time; time.sleep(5)"], creationflags=subprocess.CREATE_NO_WINDOW) as p:
    before = fullspeed.throttled(int(p._handle))
    said = fullspeed.full_speed(int(p._handle))
    check("a child without a window, by its handle: set", said == "full speed" and fullspeed.throttled(int(p._handle)) is False,
          f"{said}, before {before}")
    p.kill()

# the switch
code = "import sys; sys.path.insert(0, sys.argv[1]); import fullspeed; print(fullspeed.full_speed(), fullspeed.throttled())"
out = subprocess.run([sys.executable, "-I", "-c", code, str(BACKEND)], env={**os.environ, "CCC_FULL_SPEED": "0"},
                     capture_output=True, text=True, creationflags=subprocess.CREATE_NO_WINDOW).stdout.strip()
check("CCC_FULL_SPEED=0: left to Windows", out.startswith("left to Windows") and out.endswith("True"), out)

# the helper itself, started without a window on a port of its own: says so in its log
with socket.socket() as s:
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
tmp = Path(tempfile.mkdtemp(prefix="gluesday-fullspeed-"))
env = {**os.environ, "CCC_PORT": str(port), "CCC_LOG_DIR": str(tmp / "logs"), "CCC_PROJECTS_DIR": str(tmp / "projects"),
       "CCC_PRELOAD": "none"}
helper = subprocess.Popen([sys.executable, "-u", str(BACKEND / "server.py")], env=env, cwd=str(BACKEND.parent),
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
try:
    up = False
    for _ in range(300):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=2) as r:
                up = r.status == 200
                break
        except OSError:
            time.sleep(0.1)
    logged = (tmp / "logs" / "server.log").read_text(encoding="utf-8", errors="replace") if up else ""
    check("the helper started hidden says 'processor: full speed' in its log", "processor: full speed" in logged, logged[-400:])
finally:
    helper.kill()
    helper.wait(10)

print(f"{sum(results)}/{len(results)} checks passed")
sys.exit(0 if all(results) else 1)
