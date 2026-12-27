"""How near things in a photo are (ai/depth.py). No GPU work. The model itself is tried where it is downloaded.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\depth_test.py

Exit code 1 if any check failed.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

os.environ.update(CUDA_VISIBLE_DEVICES="-1", CCC_ALLOW_DOWNLOAD="0")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

from ai import config, depth, hub  # noqa: E402

bad = 0


def check(name: str, ok: bool, info: str = "") -> None:
    global bad
    bad += not ok
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)


for w, h in ((1024, 796), (796, 1024), (4000, 700), (300, 300), (40, 3000)):
    a, b = depth.looked_at(w, h)
    check(f"{w} x {h} is looked at in whole patches, never too large", a % 14 == 0 and b % 14 == 0 and max(a, b) <= depth.LONG and min(a, b) >= 14, f"{a} x {b}")
check("only plain numbers are fetched, checked by their sum", all(f.endswith((".safetensors", ".json")) for f in config.MODELS["depth"].allow) and len(config.MODELS["depth"].sha256) == 64)

photo = Image.fromarray(np.full((120, 160, 3), 128, np.uint8))
have, load = hub.is_downloaded, depth.Depth._load
try:
    hub.is_downloaded = lambda k: False
    check("without the model there is no depth picture, and no error", depth.picture(photo, 80, 60) is None)
    hub.is_downloaded = lambda k: True

    def broken(self):
        raise OSError("broken file")

    depth.Depth._load = broken
    check("a broken model is no error either", depth.picture(photo, 80, 60) is None)
finally:
    hub.is_downloaded, depth.Depth._load = have, load

sample = Path(__file__).resolve().parents[2] / "app/public/samples/cat-tabby.jpg"
if hub.is_downloaded("depth"):
    im = Image.open(sample).convert("RGB")
    w, h = 400, round(400 * im.height / im.width)
    z = depth.picture(im, w, h)
    check("the model answers in the size asked for", z is not None and z.shape == (h, w) and z.dtype == np.uint8)
    if z is not None:
        cat, behind = float(z[int(h * 0.3):int(h * 0.6), int(w * 0.4):int(w * 0.6)].mean()), float(z[: int(h * 0.12), int(w * 0.75):].mean())
        check("a cat is nearer than the floor behind it", cat > behind + 40, f"cat {cat:.0f}, behind {behind:.0f}")
else:
    print("  (the model is not downloaded here: not tried)")

print(f"{bad} wrong" if bad else "all right")
sys.exit(1 if bad else 0)