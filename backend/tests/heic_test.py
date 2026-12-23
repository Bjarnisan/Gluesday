"""POST /api/image/heic: HEIC/HEIF phone photos as upright JPEG, with Windows' own decoder (heic.py). No models.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\heic_test.py [--photo some.heic]

Windows cannot write HEIC, so the turning is checked on JPEGs with the same orientation tag; --photo also sends a real
HEIC photo. Exit code 1 if any check failed.
"""
from __future__ import annotations

import io
import os
import sys
import tempfile
from pathlib import Path

tmp = Path(tempfile.mkdtemp(prefix="gluesday-heic-test-"))
os.environ.update(CCC_PROJECTS_DIR=str(tmp / "projects"), CCC_LOG_DIR=str(tmp / "logs"), CCC_PRELOAD="none",
                  CUDA_VISIBLE_DEVICES="-1")
for k in ("CCC_HOST", "CCC_ALLOW_NETWORK", "CCC_ALLOW_DOWNLOAD", "CCC_PORT"):
    os.environ.pop(k, None)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import heic  # noqa: E402
import server  # noqa: E402

server.logging.getLogger("httpx2").setLevel(server.logging.WARNING)
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

results: list[bool] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append(bool(ok))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)
    return bool(ok)


c = TestClient(server.app, base_url="http://127.0.0.1:8765", raise_server_exceptions=False)  # (no `with`: no start-up)


def send(data: bytes, name: str = "photo.heic"):
    return c.post("/api/image/heic", files={"image": (name, data, "image/heic")})


def ftyp(brand: bytes) -> bytes:
    return b"\x00\x00\x00\x18ftyp" + brand + b"\x00" * 12


check("HEIC and HEIF brands are known", all(heic.is_heic(ftyp(b)) for b in (b"heic", b"heix", b"mif1", b"msf1")))
check("AVIF is left to the browser", not heic.is_heic(ftyp(b"avif")))
jpg = io.BytesIO()
Image.new("RGB", (8, 8)).save(jpg, "JPEG")
check("a JPEG is not HEIC", not heic.is_heic(jpg.getvalue()))
check("too short is not HEIC", not heic.is_heic(b"ftypheic"))

r = send(jpg.getvalue(), "photo.heic")
check("a JPEG named .heic is refused (the bytes decide)", r.status_code == 400, f"{r.status_code}")
r = send(b"")
check("an empty upload is refused", r.status_code == 400, f"{r.status_code}")
check("the body limit is the photo limit", server.MAX_HEIC_BYTES == 64 * 1024 ** 2)

if sys.platform == "win32":
    r = send(ftyp(b"heic") + b"not really a picture" * 50)
    check("a broken HEIC says what to do (415), not a crash", r.status_code == 415 and "Microsoft Store" in r.json().get("detail", ""),
          f"{r.status_code} {r.text[:120]}")

    # A 40 x 20 picture, white on the left, stored as a camera would for each orientation tag: it must come out upright.
    upright = Image.new("RGB", (40, 20), "black")
    upright.paste("white", (0, 0, 20, 20))
    stored_as = {1: [], 2: [Image.FLIP_LEFT_RIGHT], 3: [Image.ROTATE_180], 4: [Image.FLIP_TOP_BOTTOM], 5: [Image.TRANSPOSE],
                 6: [Image.ROTATE_90], 7: [Image.TRANSVERSE], 8: [Image.ROTATE_270]}
    for tag, ops in stored_as.items():
        im = upright
        for op in ops:
            im = im.transpose(op)
        ex = Image.Exif()
        ex[274] = tag
        ex[0x010F] = "SomeCamera"
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=95, exif=ex.tobytes())
        out = Image.open(io.BytesIO(heic.to_jpeg(buf.getvalue())))
        g = out.convert("L")
        check(f"orientation {tag} comes out upright", out.size == (40, 20) and g.getpixel((5, 10)) > 200 and g.getpixel((35, 10)) < 50,
              f"{out.size} {g.getpixel((5, 10))} {g.getpixel((35, 10))}")
        if tag == 6:
            check("the camera's notes are not in the JPEG", len(out.getexif()) == 0, f"{dict(out.getexif())}")

    if "--photo" in sys.argv:
        photo = Path(sys.argv[sys.argv.index("--photo") + 1])
        r = send(photo.read_bytes(), photo.name)
        ok = r.status_code == 200 and r.headers.get("content-type") == "image/jpeg"
        im = Image.open(io.BytesIO(r.content)) if ok else None
        check("a real HEIC photo comes back as a JPEG", ok and im.format == "JPEG", f"{r.status_code} {r.text[:120]}")
        if im:
            print(f"       {photo.name}: {im.size[0]} x {im.size[1]}, {len(r.content) / 1024 ** 2:.1f} MB")
else:
    r = send(ftyp(b"heic") + b"x" * 100)
    check("not Windows: a plain reason (415)", r.status_code == 415, f"{r.status_code}")

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
