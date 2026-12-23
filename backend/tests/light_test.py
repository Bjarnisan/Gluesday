"""The server on a computer without the AI part (requirements-light.lock.txt): cards are saved and opened, the AI says it is not there.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\light_test.py

Runs the real app of server.py on temporary folders. PyTorch, NumPy and the model libraries are hidden from it, so it also
works where they are installed. Exit code 1 if any check failed.
"""
from __future__ import annotations

import io
import os
import re
import sys
import tempfile
import zipfile
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
tmp = Path(tempfile.mkdtemp(prefix="gluesday-light-test-"))
os.environ.update(CCC_PROJECTS_DIR=str(tmp / "projects"), CCC_LOG_DIR=str(tmp / "logs"))
for k in ("CCC_HOST", "CCC_ALLOW_NETWORK", "CCC_ALLOW_DOWNLOAD", "CCC_PORT", "CCC_PRELOAD"):
    os.environ.pop(k, None)

# everything of the full list that is not in the light list cannot be imported
IMPORTED_AS = {"opencv-python-headless": "cv2", "python-dotenv": "dotenv", "pyyaml": "yaml", "protobuf": "google.protobuf",
               "huggingface-hub": "huggingface_hub", "kornia-rs": "kornia_rs"}


def names(file: str) -> set[str]:
    return set(re.findall(r"^([a-z0-9-]+)==", (BACKEND / file).read_text(encoding="utf-8"), re.M))


full, light = names("requirements.lock.txt"), names("requirements-light.lock.txt")
# (the test client itself needs an HTTP library; the server does not)
CLIENT = {"httpx2", "httpcore2", "certifi", "truststore"}
for name in full - light - CLIENT:
    sys.modules[IMPORTED_AS.get(name, name.replace("-", "_"))] = None  # type: ignore[assignment]
sys.path.insert(0, str(BACKEND))

import server  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

failed = 0


def check(name: str, ok: bool, info: str = "") -> None:
    global failed
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)
    failed += not ok


print("-- the two lists")
both = {f: dict(re.findall(r"^([a-z0-9-]+)==(\S+)", (BACKEND / f).read_text(encoding="utf-8"), re.M))
        for f in ("requirements.lock.txt", "requirements-light.lock.txt")}
wrong = {n for n, v in both["requirements-light.lock.txt"].items() if both["requirements.lock.txt"].get(n) != v}
check("the light list has the same versions as the full one", not wrong, str(wrong))
check("PyTorch is hidden from this test", "torch" in full - light and sys.modules["torch"] is None)

with TestClient(server.app, base_url="http://127.0.0.1:8765") as c:  # (with its start-up)
    print("-- without the AI part")
    h = c.get("/api/health").json()
    check("the server is there and says it has no AI", h["ok"] and h["ai"] is False and h["vram"] is None and h["gpu"] is None, str(h)[:200])
    check("no AI feature is offered", all(m["available"] is False for m in h["models"].values()))
    check("it does not seem to warm up", h["warmup"]["done"] is True and not any(m.get("warming") for m in h["models"].values()))
    for path, kw in (("segment/prepare", {"files": {"image": b"x"}}), ("segment", {"json": {"image_id": "a"}}), ("matting", {"files": {"image": b"x"}}),
                     ("generate", {"json": {"prompt": "a cat"}}), ("redraw", {"files": {"image": b"x"}}), ("models/unload", {})):
        r = c.post(f"/api/{path}", **kw)
        check(f"/api/{path} says so in plain words", r.status_code == 503 and "not installed" in r.json()["detail"], f"{r.status_code} {r.text[:80]}")

    print("-- cards")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("project.json", '{"format": "gluesday", "version": 1}')
    r = c.put("/api/projects/Light card", content=buf.getvalue(), headers={"Content-Type": "application/zip"})
    check("a card is saved", r.status_code == 200, r.text[:120])
    check("it is in the list", "Light card" in c.get("/api/projects").text)
    r = c.get("/api/projects/Light card")
    check("it opens, byte for byte", r.status_code == 200 and r.content == buf.getvalue())
    check("a file that is not a card is refused", c.put("/api/projects/Bad", content=b"no").status_code == 400)
    check("a card that is not there is a 404", c.get("/api/projects/Gone").status_code == 404)
    check("it can be thrown away", c.delete("/api/projects/Light card").status_code == 200)
    print("-- the rest")
    check("the reference library answers", c.get("/api/references").status_code == 200)
    check("another website is still refused", c.get("/api/projects", headers={"Origin": "https://other.example"}).status_code == 403)

print("all passed" if not failed else f"{failed} FAILED")
sys.exit(1 if failed else 0)
