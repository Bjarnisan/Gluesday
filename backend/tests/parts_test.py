"""The parts of a photo ("Make a card from a photo"): what POST /api/segment/parts answers. No GPU work, no models.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\parts_test.py

What the AI itself finds is tried with real photos (app/tests/ui/autocard.mjs). Exit code 1 if any check failed.
"""
from __future__ import annotations

import base64
import io
import os
import sys
import tempfile
from pathlib import Path

tmp = Path(tempfile.mkdtemp(prefix="gluesday-parts-test-"))
os.environ.update(CCC_PROJECTS_DIR=str(tmp / "projects"), CCC_LOG_DIR=str(tmp / "logs"), CCC_PRELOAD="none", CUDA_VISIBLE_DEVICES="-1")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np  # noqa: E402

import server  # noqa: E402
from ai import depth, hub, parts, segment  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

bad = 0


def check(name: str, ok: bool, info: str = "") -> None:
    global bad
    bad += not ok
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)


c = TestClient(server.app, base_url="http://127.0.0.1:8765", raise_server_exceptions=False)
post = lambda body: c.post("/api/segment/parts", json=body)  # noqa: E731

r = post({"image_id": "gone"})
check("a photo it does not know is a 404 that says so", r.status_code == 404 and "unknown image_id" in r.text, f"{r.status_code} {r.text[:200]}")
check("no photo named is a 422", post({}).status_code == 422)

mask = np.zeros((30, 40), np.uint8)
mask[5:20, 10:30] = 255
entry = object()
was = parts.find, segment.wait_refined, segment.cache.get
try:
    segment.wait_refined = lambda image_id, timeout: entry if image_id == "here" else None
    segment.cache.get = lambda image_id: entry if image_id == "here" else None
    asked = []

    def find(e):
        asked.append(e)
        return {"width": 40, "height": 30, "parts": [{"mask": mask.copy(), "name": "dog", "named": 0.7, "iou": 0.9}]}

    parts.find = find
    r = post({"image_id": "here"})
    check("it answers with the parts", r.status_code == 200 and asked == [entry], f"{r.status_code} {r.text[:200]}")
    a = r.json() if r.status_code == 200 else {"parts": [{}]}
    check("the size, the word and how sure it is", (a.get("width"), a.get("height"), len(a["parts"])) == (40, 30, 1) and a["parts"][0].get("name") == "dog" and a["parts"][0].get("iou") == 0.9)
    png = a["parts"][0].get("mask", "")
    got = np.array(Image.open(io.BytesIO(base64.b64decode(png.split(",")[-1]))).convert("L")) if png else None
    check("the outline comes as a picture, unchanged", got is not None and np.array_equal(got, mask))
    check("no depth picture: the answer does not speak of one", "depth" not in a)

    near = np.tile(np.arange(40, dtype=np.uint8) * 6, (30, 1))
    parts.find = lambda e: {**find(e), "depth": near.copy()}
    b = post({"image_id": "here"}).json()
    seen = np.array(Image.open(io.BytesIO(base64.b64decode(b.get("depth", "").split(",")[-1]))).convert("L")) if b.get("depth") else None
    check("the depth picture comes unchanged too", seen is not None and np.array_equal(seen, near))

    def lost(e):
        raise KeyError("here")

    parts.find = lost
    check("a photo that was put away meanwhile is a 404", post({"image_id": "here"}).status_code == 404)
finally:
    parts.find, segment.wait_refined, segment.cache.get = was

# the outline: SAM's is some px too wide, the photo says where the edge is
import torch  # noqa: E402

H, W = 512, 640
yy, xx = np.mgrid[0:H, 0:W]
far = np.hypot(xx - 320, yy - 256)
rgb = np.where((far < 120)[..., None], np.array([0.75, 0.3, 0.2]), np.array([0.35, 0.5, 0.35])).astype(np.float32)
ly, lx = np.mgrid[0:256, 0:256]
wide = 124 - np.hypot((lx + 0.5) * W / 256 - 320, (ly + 0.5) * H / 256 - 256)  # 4 px outside
a = parts._outline(torch.from_numpy(wide.astype(np.float32)), torch.from_numpy(rgb).permute(2, 0, 1), H, W)
on = a > 127
slack = float(np.sqrt(on.sum() / np.pi)) - 120
check("the outline is moved to the edge in the photo", abs(slack) < 1.2, f"{slack:.2f} px outside, SAM's own was 4")
check("and nothing else changes", bool(on[far < 116].all()) and not bool(on[far > 128].any()))
flat = parts._outline(torch.from_numpy(wide.astype(np.float32)), torch.full((3, H, W), 0.5), H, W) > 127
check("where the photo shows no edge SAM's line stays", abs(float(np.sqrt(flat.sum() / np.pi)) - 124) < 1.5)

# half in the dark: a weak answer there, and nothing in the photo to hold on to
dim = np.where((xx > 320)[..., None], np.float32(0.02), rgb).astype(np.float32)
weak = np.where(lx > 128, wide * 0.08, wide).astype(np.float32)
a = parts._outline(torch.from_numpy(weak), torch.from_numpy(dim).permute(2, 0, 1), H, W) > 127
check("in the dark it does not wander off", not bool(a[far > 128].any()) and bool(a[far < 119].all()), f"{int(a[far > 128].sum())} px too far")

# two pieces with a narrow dark gap between them
gap = np.minimum(np.abs(lx - 128) - 1.6, 60 - np.maximum(np.abs(lx - 128), np.abs(ly - 128))).astype(np.float32) * 2
a = parts._outline(torch.from_numpy(gap), torch.full((3, H, W), 0.03), H, W) > 127
check("what is apart stays apart", bool(a.any()) and not bool(a.all(0).any()) and not bool(a[:, 318:322].any(1).all()) and not bool(a[:, 320].any()))

# the image generator, still on the card from the photo before, makes room; one that is at work stays
from ai.vram import Managed, VramManager  # noqa: E402


class Fake(Managed):
    def __init__(self, name: str, big: bool, pins: int = 0) -> None:
        super().__init__()
        self.name, self.shadowed, self.pins, self.state = name, big, pins, "gpu"

    def _to(self, dev) -> None:
        pass


room = VramManager()
idle, busy, small = room.register(Fake("idle", True)), room.register(Fake("busy", True, 1)), room.register(Fake("small", False))
room.step_aside()
check("an idle generator leaves the card, a busy one and the small models stay", (idle.state, busy.state, small.state) == ("cpu", "gpu", "gpu"), f"{idle.state} {busy.state} {small.state}")
seen = []
was_aside, was_all = parts.manager.step_aside, parts._decode
try:
    parts.manager.step_aside = lambda: seen.append("aside")
    parts._decode = lambda *a, **k: (_ for _ in ()).throw(KeyError("stop here"))
    try:
        parts.find(type("E", (), {"width": 64, "height": 48})())
    except KeyError:
        pass
    check("and it is asked to before anything is looked for", seen == ["aside"], str(seen))
finally:
    parts.manager.step_aside, parts._decode = was_aside, was_all

print(f"{bad} wrong" if bad else "all right")
sys.exit(1 if bad else 0)
