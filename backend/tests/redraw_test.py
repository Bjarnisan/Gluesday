"""POST /api/redraw: what it takes, what it refuses, the size it works at. No GPU work, no models.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\redraw_test.py

Exit code 1 if any check failed.
"""
from __future__ import annotations

import base64
import io
import os
import sys
import tempfile
from pathlib import Path

tmp = Path(tempfile.mkdtemp(prefix="gluesday-redraw-test-"))
os.environ.update(CCC_PROJECTS_DIR=str(tmp / "projects"), CCC_LOG_DIR=str(tmp / "logs"), CCC_PRELOAD="none",
                  CUDA_VISIBLE_DEVICES="-1")
for k in ("CCC_HOST", "CCC_ALLOW_NETWORK", "CCC_ALLOW_DOWNLOAD", "CCC_PORT"):
    os.environ.pop(k, None)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import server  # noqa: E402

server.logging.getLogger("httpx2").setLevel(server.logging.WARNING)
from ai import generate, redraw  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

results: list[bool] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append(bool(ok))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)
    return bool(ok)


c = TestClient(server.app, base_url="http://127.0.0.1:8765", raise_server_exceptions=False)  # (no `with`: no start-up)


def png(w: int = 96, h: int = 128) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (w, h), (200, 120, 90)).save(buf, "PNG")
    return buf.getvalue()


def post(data: bytes | None = None, **form):
    return c.post("/api/redraw", files={"image": ("p.png", data if data is not None else png(), "image/png")},
                  data={k: str(v) for k, v in form.items()})


print("-- the size it works at")
for given, want in (((1500, 2000), (1152, 1536)), ((2000, 1500), (1536, 1152)), ((672, 896), (672, 896)),
                    ((100, 100), (256, 256)), ((8000, 500), (1536, 256))):
    got = redraw.work_size(*given)
    check(f"{given} -> {want}", got == want, str(got))
    check(f"{given}: steps of 16, not above the model's share", all(v % 16 == 0 for v in got) and got[0] * got[1] <= 1.1 * redraw.WORK_PIXELS, str(got))

print("-- what it says to the model")
said = redraw.prompt_for("The card lies on a linen tablecloth, lit by candlelight.")
check("the app's words are in it", "linen" in said and "candlelight" in said and "window" not in said and "wooden" not in said)
check("and that the card stays the same", "Keep the card exactly the same" in said)
check("without words: no made-up light or table", "window" not in redraw.prompt_for("") and "wooden" not in redraw.prompt_for(""))
check("long words are cut", len(redraw.prompt_for("x " * 5000)) < 1500)

print("-- refused before the model is asked")
called: list[tuple] = []
real_paint, real_available, real_use = redraw._paint, generate.available, generate.manager.use


def paint(src, how, noise, seed, prompt):
    called.append((src.size, how, noise, seed, prompt))
    return src


class Held:
    def __enter__(self):
        return True

    def __exit__(self, *a):
        return False


redraw._paint = paint
generate.manager.use = lambda *a, **k: Held()
generate.available = lambda q: True
try:
    for name, form in (("an unknown way", {"how": "other"}), ("no noise", {"noise": 0}), ("all noise", {"noise": 1}),
                       ("noise that is no number", {"noise": "nan"}), ("too many words", {"words": "a" * 801})):
        r = post(**form)
        check(f"{name}: 400", r.status_code == 400, f"{r.status_code} {r.text[:120]}")
    r = post(b"not a picture")
    check("no picture: 400", r.status_code == 400, str(r.status_code))
    r = c.post("/api/redraw", content=b"x" * (server.MAX_REDRAW_BYTES + 100_000), headers={"content-type": "multipart/form-data; boundary=x"})
    check("a body over the limit: 413", r.status_code == 413, str(r.status_code))
    r = c.post("/api/redraw", files={"image": ("p.png", png(), "image/png")}, headers={"origin": "https://example.org"})
    check("another site's page: 403", r.status_code == 403, str(r.status_code))
    check("none of these reached the model", not called, str(len(called)))

    print("-- a good request")
    r = post(png(1500, 2000), how="example", noise=0.94, seed=7, words="lit by candlelight")
    body = r.json()
    check("200, at the work size", r.status_code == 200 and (body["width"], body["height"]) == (1152, 1536), r.text[:120])
    check("the picture comes back as PNG", Image.open(io.BytesIO(base64.b64decode(body["image"]))).size == (1152, 1536))
    check("way, noise, seed and words reach the model", called and called[-1][:4] == ((1152, 1536), "example", 0.94, 7) and "candlelight" in called[-1][4])
    check("the seed is told", body["seed"] == 7)
    check("a seed of its own when none is given", post().json()["seed"] >= 0)
    check("nobody is left waiting", generate.queued() == 0)

    print("-- without the model")
    generate.available = lambda q: False
    n = len(called)
    r = post()
    check("503 that says what is missing", r.status_code == 503 and "download_models.py" in r.text, f"{r.status_code} {r.text[:160]}")
    check("and nothing is run", len(called) == n)
    health = c.get("/api/health").json()
    check("health says it is not there", health["models"]["redraw"]["available"] is False)
finally:
    redraw._paint, generate.available, generate.manager.use = real_paint, real_available, real_use

source = Path(redraw.__file__).read_text(encoding="utf-8")
check("redraw.py loads nothing itself (the installed generator is used, no download)", "from_pretrained" not in source and "snapshot_download" not in source)

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
