"""Pictures from words on the NPU (ai/npu_words.py): off without the settings file, on with it, the NPU part missing, a
model file that is not the one expected or does not load, and let go after the pause. No NPU and no model needed: the
NPU process is a small stand-in and Windows' answer is faked.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\npu_words_test.py

Exit code 1 if any check failed.
"""
from __future__ import annotations

import base64
import hashlib
import io
import json
import os
import sys
import tempfile
import time
from pathlib import Path

tmp = Path(tempfile.mkdtemp(prefix="gluesday-npu-test-"))
os.environ.update(CCC_PROJECTS_DIR=str(tmp / "projects"), CCC_LOG_DIR=str(tmp / "logs"), CCC_PRELOAD="none",
                  CUDA_VISIBLE_DEVICES="-1", CCC_NPU_WORDS=str(tmp / "npu-words.json"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import server  # noqa: E402
from ai import npu_words  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

bad = 0


def check(name: str, ok: bool, info: str = "") -> None:
    global bad
    bad += not ok
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)


c = TestClient(server.app, base_url="http://127.0.0.1:8765", raise_server_exceptions=False)
ASK = {"prompt": "a red apple", "width": 1024, "height": 768, "seed": 7}


def generate_status() -> dict:
    return c.get("/api/health").json()["models"]["generate"]


def same(a: dict, b: dict) -> bool:
    """The same answer, but for what changes by itself while the program warms up."""
    drop = ("warming", "loading", "ready", "note", "busy", "queued")
    return {k: v for k, v in a.items() if k not in drop} == {k: v for k, v in b.items() if k not in drop}


# --- off: no settings file. Everything as without this feature: nothing said, nothing offered, nothing started
r = c.post("/api/generate", json=ASK)  # (this also loads the AI part: the health after it is the one to compare with)
before = generate_status()
check("off without the file: not available", npu_words.available() is False and npu_words.settings() is None)
check("off without the file: health says nothing of it", "small" not in before and "NPU" not in json.dumps(before), json.dumps(before)[:300])
check("off without the file: making a picture answers as before", r.status_code == 503 and "no image generator available" in r.text,
      f"{r.status_code} {r.text[:200]}")
check("off without the file: no NPU process", npu_words.npu.proc is None)
(tmp / "npu-words.json").write_text(json.dumps({"on": False, "models": str(tmp), "python": sys.executable}))
check("a file that says off is off", npu_words.available() is False and same(generate_status(), before))
(tmp / "npu-words.json").write_text("{not json")
check("a broken file is off", npu_words.available() is False and same(generate_status(), before))

# --- on: a model folder of stand-in files (their checksums put in place of the real ones), a stand-in NPU process
models = tmp / "sd15"
for rel in npu_words.FILES:
    (models / rel).parent.mkdir(parents=True, exist_ok=True)
    (models / rel).write_bytes(rel.encode())
npu_words.FILES = {rel: hashlib.sha256(rel.encode()).hexdigest() for rel in npu_words.FILES}
part = tmp / "part"
(part / "ExecutionProvider").mkdir(parents=True)
(part / "ExecutionProvider" / "onnxruntime_providers_qnn.dll").write_bytes(b"stand-in")
starts = tmp / "starts.txt"
worker = tmp / "worker.py"
worker.write_text(f"""
import base64, json, sys
first = json.loads(sys.stdin.readline())
open({str(starts)!r}, "a").write(first["part"] + "\\n")
if "broken" in first["models"]:
    print(json.dumps({{"error": "Load model failed"}}), flush=True); sys.exit()
print(json.dumps({{"ready": True, "load_s": 0.1}}), flush=True)
for line in sys.stdin:
    ask = json.loads(line)
    assert len(ask["tokens"]) == 77 and len(ask["neg"]) == 77
    px = bytes([ask["seed"] % 256, 100, 200]) * (512 * 512)
    print(json.dumps({{"image": base64.b64encode(px).decode(), "shape": [512, 512, 3], "s": 0.01}}), flush=True)
""")
npu_words.WORKER = worker
npu_words._ask_windows = lambda: [str(tmp / "an-older-one-without-it"), str(part)]
npu_words.npu._tokens = lambda folder, text: [49406] + [320] * 75 + [49407]
(tmp / "npu-words.json").write_text(json.dumps({"on": True, "models": str(models), "python": sys.executable}))

st = generate_status()
check("on with the file: available, and says it is the small model", st.get("available") is True and "small, quick" in st.get("small", ""),
      json.dumps(st)[:300])
check("on with the file: not loaded before the first wish", st.get("loaded") is False and npu_words.npu.proc is None)
r = c.post("/api/generate", json=ASK)
ok = r.status_code == 200
res = r.json() if ok else {}
check("on with the file: a picture is made", ok and len(res.get("images", [])) == 1, f"{r.status_code} {r.text[:300]}")
if ok:
    pic = Image.open(io.BytesIO(base64.b64decode(res["images"][0]["image"])))
    check("cut to the asked shape around the middle (512 x 384 for 4:3)", pic.size == (512, 384), str(pic.size))
    check("the seed is the asked one, and the picture is from it", res["images"][0]["seed"] == 7 and pic.getpixel((10, 10))[0] == 7)
    check("the answer names the small model", res.get("model") == npu_words.TITLE and "small" in res and res.get("quality") == "npu")
check("loaded once, by the part Windows named", starts.read_text().splitlines() == [str(part / "ExecutionProvider" / "onnxruntime_providers_qnn.dll")],
      starts.read_text())
r2 = c.post("/api/generate", json={**ASK, "seed": 8, "count": 2})
check("the next wishes use the same process", r2.status_code == 200 and len(starts.read_text().splitlines()) == 1
      and [i["seed"] for i in r2.json()["images"]] == [8, 9], r2.text[:200])
check("health: loaded while it is there", generate_status().get("loaded") is True)

# --- let go after the pause
npu_words.IDLE_S = 0.3
proc = npu_words.npu.proc
c.post("/api/generate", json=ASK)  # (the watch now looks every 0.075 s)
time.sleep(3.0)
check("let go after the pause without a wish", npu_words.npu.proc is None and proc is not None and proc.poll() is not None)
r = c.post("/api/generate", json=ASK)
check("the next wish starts it again", r.status_code == 200 and len(starts.read_text().splitlines()) == 2, r.text[:200])
npu_words.npu.let_go()
npu_words.IDLE_S = 300

# --- the NPU part missing: a plain sentence, as before otherwise
npu_words._ask_windows = lambda: []
r = c.post("/api/generate", json=ASK)
check("part missing: a plain sentence, no crash", r.status_code == 503 and "NPU part from Windows is not on this computer" in r.text,
      f"{r.status_code} {r.text[:200]}")


def refuse():
    raise PermissionError("refused")


npu_words._ask_windows = refuse
r = c.post("/api/generate", json=ASK)
check("Windows refusing to say: a plain sentence", r.status_code == 503 and "could not be asked" in r.text, f"{r.status_code} {r.text[:200]}")
npu_words._ask_windows = lambda: [str(part)]
(part / "ExecutionProvider" / "onnxruntime_providers_qnn.dll").unlink()
r = c.post("/api/generate", json=ASK)
check("the package there but not its library: part missing", r.status_code == 503 and "not on this computer" in r.text, r.text[:200])
(part / "ExecutionProvider" / "onnxruntime_providers_qnn.dll").write_bytes(b"stand-in")
n_starts = len(starts.read_text().splitlines())

# --- a model file that is not the one expected: not loaded
(models / "unet_onnx" / "unet.bin").write_bytes(b"something else")
r = c.post("/api/generate", json=ASK)
check("wrong checksum: refused with a plain sentence", r.status_code == 503 and "not the one expected" in r.text and "unet" in r.text,
      f"{r.status_code} {r.text[:200]}")
check("wrong checksum: the NPU process is not started", len(starts.read_text().splitlines()) == n_starts and npu_words.npu.proc is None)
(models / "unet_onnx" / "unet.bin").unlink()
check("a model file missing: not available, answers as before",
      npu_words.available() is False and "no image generator available" in c.post("/api/generate", json=ASK).text)
(models / "unet_onnx" / "unet.bin").write_bytes(b"unet_onnx/unet.bin")

# --- a model that does not load on the NPU
broken = tmp / "broken-sd15"
os.rename(models, broken)
(tmp / "npu-words.json").write_text(json.dumps({"on": True, "models": str(broken), "python": sys.executable}))
r = c.post("/api/generate", json=ASK)
check("a model that does not load: a plain sentence, no crash", r.status_code == 503 and "did not load" in r.text, f"{r.status_code} {r.text[:200]}")
check("and no process left", npu_words.npu.proc is None)

# --- a process that never answers: ended after the limit, a plain sentence, and the next wish can start it again
os.rename(broken, models)
(tmp / "npu-words.json").write_text(json.dumps({"on": True, "models": str(models), "python": sys.executable}))
hang = tmp / "hang.py"
hang.write_text(f"""
import json, sys, time
first = json.loads(sys.stdin.readline())
open({str(tmp / "hang-starts.txt")!r}, "a").write("start\\n")
if {str(tmp / "hang-at-start")!r} and __import__("os").path.exists({str(tmp / "hang-at-start")!r}):
    time.sleep(3600)
print(json.dumps({{"ready": True}}), flush=True)
sys.stdin.readline()
time.sleep(3600)
""")
npu_words.WORKER = hang
npu_words.START_S = npu_words.PICTURE_S = 1.0
(tmp / "hang-at-start").write_text("")
t = time.time()
r = c.post("/api/generate", json=ASK)
check("never ready: ended after the limit with a plain sentence", r.status_code == 503 and "could not be started" in r.text and time.time() - t < 15,
      f"{r.status_code} {r.text[:200]} after {time.time() - t:.1f} s")
check("never ready: no process left", npu_words.npu.proc is None)
(tmp / "hang-at-start").unlink()
t = time.time()
r = c.post("/api/generate", json=ASK)
proc = None
check("no picture: ended after the limit with a plain sentence", r.status_code == 503 and "stopped while making" in r.text and time.time() - t < 15,
      f"{r.status_code} {r.text[:200]} after {time.time() - t:.1f} s")
check("no picture: no process left, and the lock is free again", npu_words.npu.proc is None and npu_words.npu.lock.acquire(timeout=1))
npu_words.npu.lock.release()
npu_words.WORKER = worker
r = c.post("/api/generate", json=ASK)
check("after a hang the next wish works", r.status_code == 200, f"{r.status_code} {r.text[:200]}")
npu_words.npu.let_go()

# --- the switch file gone again: exactly as before
(tmp / "npu-words.json").unlink()
check("the file removed: as before again", same(generate_status(), before))

print("FAILED" if bad else "all ok", f"({bad} failed)" if bad else "")
sys.exit(1 if bad else 0)
