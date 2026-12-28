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

# Grounding DINO's two word lists: the picture part once; the depth beside them on a computer without a graphics card
import contextlib  # noqa: E402
import time  # noqa: E402


class Backbone(torch.nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.calls = 0

    def forward(self, pixel_values, pixel_mask):
        self.calls += 1
        time.sleep(0.05)
        return [(pixel_values * 2, pixel_mask)], [pixel_values + 1]


class Inputs(dict):
    def to(self, dev):
        return self

    @property
    def input_ids(self):
        return self["input_ids"]


class Dino(torch.nn.Module):
    """Grounding DINO's shape: the picture part, then the words; a box per word, its score from the picture."""

    def __init__(self) -> None:
        super().__init__()
        self.model = torch.nn.Module()
        self.model.backbone = Backbone()
        self.broken = None

    def forward(self, pixel_values, pixel_mask, input_ids, words):
        if words == self.broken:
            raise ValueError("this list cannot be read")
        features, places = self.model.backbone(pixel_values, pixel_mask)
        places.append(torch.zeros(1))  # (as the model does: a level more on the list it gets)
        return {"words": words, "level": float(features[0][0].mean()), "places": len(places)}


class Processor:
    def __call__(self, images, text, return_tensors):
        px = torch.from_numpy(np.asarray(images, np.float32)).permute(2, 0, 1)[None] / 255
        return Inputs(pixel_values=px, pixel_mask=torch.ones(1, *px.shape[-2:], dtype=torch.long), input_ids=torch.zeros(1, 3), words=text)

    def post_process_grounded_object_detection(self, out, input_ids, threshold, text_threshold, target_sizes):
        first = out["words"].split(".")[0]
        x = 5.0 if first == "person" else 40.0
        return [{"boxes": torch.tensor([[x, 4.0, x + 10, 20.0]]), "scores": torch.tensor([out["level"] / out["places"]]), "text_labels": [first]}]


dino = type("G", (), {})()
dino.model, dino.processor = Dino(), Processor()
photo = type("E", (), {"width": 80, "height": 40, "small_scale": 1.0, "small": Image.new("RGB", (80, 40), (200, 120, 40))})()
was_gd, was_dl, was_use, was_beside = segment.gdino, hub.is_downloaded, parts.manager.use, parts._beside
try:
    segment.gdino = dino
    hub.is_downloaded = lambda name: True
    parts.manager.use = lambda m, work_gb=0.0: contextlib.nullcontext(False)
    one = parts._named(photo)
    bb = dino.model.model.backbone
    check("the picture part is worked out once for both lists", bb.calls == 1, f"{bb.calls} times")
    check("each list gets lists of its own, and both its box", [w for _, _, w in one] == ["person", "hat"] and len({round(s, 6) for _, s, _ in one}) == 1, str(one))
    check("and the model has its picture part back, nothing of the photo kept", "forward" not in bb.__dict__)
    two = parts._named(photo)
    check("the next photo: the picture part worked out again, the same answer", bb.calls == 2 and two == one, f"{bb.calls} times")

    dino.model.broken = parts.THINGS
    try:
        parts._named(photo)
        check("an error in the second list comes out as that error", False)
    except ValueError:
        check("an error in the second list comes out as that error", True)
    check("and the picture part is given back then too", "forward" not in bb.__dict__)
    dino.model.broken = None

    # the depth beside the words: only after the points, and never left running
    order, was_dec, was_named, was_pic = [], parts._decode, parts._named, depth.picture

    def decode(e, points=None, boxes=None):
        time.sleep(0.1)
        order.append("points")
        return torch.zeros(len(points), 3, 8, 8), torch.zeros(len(points), 3)

    def named(e):
        order.append("words")
        raise RuntimeError("the words failed")

    def picture(img, w, h):
        order.append("depth")
        time.sleep(0.3)
        order.append("depth done")
        return None

    parts._decode, parts._named, depth.picture, parts._beside = decode, named, picture, lambda: True
    try:
        parts.find(photo)
        check("an error in the words step comes out", False)
    except RuntimeError:
        check("the depth starts after the points and has finished when the call ends, also after an error",
              order[0] == "points" and "depth done" in order and order.index("depth") > 0, str(order))
    finally:
        parts._decode, parts._named, depth.picture = was_dec, was_named, was_pic
finally:
    segment.gdino, hub.is_downloaded, parts.manager.use, parts._beside = was_gd, was_dl, was_use, was_beside
was_cores = os.environ.get("CCC_MATTING_CORES")
os.environ["CCC_MATTING_CORES"] = "one"
check("CCC_MATTING_CORES=one: the depth after the words again", not parts._beside())
if was_cores is None:
    del os.environ["CCC_MATTING_CORES"]
else:
    os.environ["CCC_MATTING_CORES"] = was_cores

print(f"{bad} wrong" if bad else "all right")
sys.exit(1 if bad else 0)
