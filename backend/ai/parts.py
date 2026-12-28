"""
Everything in a photo that could be cut out (for "Make a card from a photo", docs/AUTO_CARD.md).

Two ways of looking, put together: SAM 2.1 asked at a grid of points (finds things nobody has a word for), and Grounding DINO
asked for things people like to cut out (finds whole things and says what they are; SAM draws their outline). What is worth
cutting out is not decided here: the app scores the parts (app/src/parts/score.ts), so its slider needs no AI.
"""
from __future__ import annotations

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor, wait

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from . import depth, hub, maskops, matting, segment
from .refine import snap_to_picture
from .vram import manager

log = logging.getLogger("ccc.parts")

# What is asked for by name. Two short lists: with one long one Grounding DINO mixes the words up.
BEINGS = "person. child. baby. dog. cat. bird. horse. animal. snowman. teddy bear."
THINGS = "hat. scarf. gift box. toy. balloon. ball. flower. tree. candle. cake. cup. car. bicycle. boat. house. sled. star. lantern. basket. chair."
#: parts smaller than this share of the photo are never offered, nor larger ones than MOST
LEAST, MOST = 0.0015, 0.8
SAME = 0.8  # two masks that share this much (IoU) are one part
MASK_PX = 1024  # the masks' long side: finer than any scissors on a card
MAX_PARTS = 80


def _decode(e: segment.Entry, points=None, boxes=None) -> tuple[torch.Tensor, torch.Tensor]:
    """Many points, or many boxes, at once -> (logits (n, k, 256, 256), predicted IoU (n, k)) on the processor."""
    sam2 = segment.sam2
    with manager.use(sam2, work_gb=0.8) as on_gpu:
        if e.model != sam2.key:
            raise KeyError(e.image_id)
        dev = segment.device() if on_gpu else torch.device("cpu")
        dtype = segment._dtype() if on_gpu else torch.float32
        emb = [t.to(dev, dtype) for t in e.embeddings]
        out_l, out_s = [], []
        what = points if points is not None else boxes
        step = 64 if on_gpu else 16
        with torch.inference_mode():
            for i in range(0, len(what), step):
                part = what[i:i + step]
                kw = ({"input_points": [[[list(p)] for p in part]], "input_labels": [[[1] for _ in part]]} if points is not None
                      else {"input_boxes": [[list(map(float, b)) for b in part]]})
                inputs = sam2.processor(original_sizes=[[e.height, e.width]], return_tensors="pt", **kw)
                args = {}
                for k in kw:
                    v = inputs[k].to(dev)
                    args[k] = v.to(dtype) if v.is_floating_point() else v
                out = sam2.model(image_embeddings=emb, multimask_output=points is not None, **args)
                out_l.append(out.pred_masks[0].float().cpu())
                out_s.append(out.iou_scores[0].float().cpu())
        return torch.cat(out_l), torch.cat(out_s)


def _beside() -> bool:
    """A computer without a graphics card where PyTorch would use one core (matting._one_core): there the depth is worked out beside
    the word lists. With CCC_MATTING_CORES=one, or with a graphics card, after them. (The two lists side by side were 2-3 s quicker
    again on such a computer, but took 2.4 GB more memory, and kept it.)"""
    return matting._one_core() and not torch.cuda.is_available()


_side: ThreadPoolExecutor | None = None
_side_lock = threading.Lock()


def _side_pool() -> ThreadPoolExecutor:
    global _side
    with _side_lock:
        if _side is None:
            _side = ThreadPoolExecutor(1, thread_name_prefix="parts")
        return _side


class _OnePicture:
    """Grounding DINO's picture part (its Swin backbone) worked out once for all the word lists of one photo: it does not depend on the
    words. Only while _named runs (the model's inference lock is held then); the call after it gets the backbone back. Each list gets
    lists of its own: the model appends a level to the list it is given."""

    def __init__(self, backbone: torch.nn.Module) -> None:
        self.backbone, self.had = backbone, "forward" in backbone.__dict__
        self.f, self.key, self.out = backbone.forward, None, None

    def __call__(self, pixel_values: torch.Tensor, pixel_mask: torch.Tensor):
        k = self.key
        if k is None or not (k[0].shape == pixel_values.shape and torch.equal(k[0], pixel_values) and torch.equal(k[1], pixel_mask)):
            self.out, self.key = self.f(pixel_values, pixel_mask), (pixel_values, pixel_mask)
        features, places = self.out
        return [tuple(x) for x in features], list(places)

    def __enter__(self) -> "_OnePicture":
        self.backbone.forward = self
        return self

    def __exit__(self, *_) -> None:
        if self.had:
            self.backbone.forward = self.f
        else:
            del self.backbone.forward
        self.key = self.out = None  # (nothing of the photo is kept)


def _named(e: segment.Entry) -> list[tuple[list[float], float, str]]:
    """Grounding DINO's boxes for the two lists: (box in photo px, score, word)."""
    if not hub.is_downloaded("gdino"):
        return []
    gdino = segment.gdino
    found = []
    with manager.use(gdino, work_gb=1.0) as on_gpu:
        dev = segment.device() if on_gpu else torch.device("cpu")
        if not on_gpu and matting._one_core():
            matting._all_cores(gdino.model)  # (its layers in pieces on every core, as BiRefNet's; once per model)
        with _OnePicture(gdino.model.model.backbone):
            for words in (BEINGS, THINGS):
                inputs = gdino.processor(images=e.small, text=words, return_tensors="pt").to(dev)
                with torch.inference_mode():
                    out = gdino.model(**inputs)
                res = gdino.processor.post_process_grounded_object_detection(
                    out, inputs.input_ids, threshold=0.3, text_threshold=0.25, target_sizes=[(e.small.height, e.small.width)])[0]
                names = res["text_labels"] if "text_labels" in res else res.get("labels", [])
                for b, s, name in zip(res["boxes"].tolist(), res["scores"].tolist(), names):
                    b = [v / e.small_scale for v in b]
                    if (b[2] - b[0]) * (b[3] - b[1]) < 0.95 * e.width * e.height:
                        found.append((b, float(s), str(name).strip()))
    return segment._nms(found, 0.75)[:40]


def _iou(a: torch.Tensor, areas: torch.Tensor, i: int) -> torch.Tensor:
    inter = a @ a[i]
    return inter / (areas + areas[i] - inter).clamp(min=1)


def _outline(logits: torch.Tensor, rgb: torch.Tensor, h: int, w: int) -> np.ndarray:
    """One part's 256 px answer -> its outline (h, w), drawn along the edges of the photo itself: SAM's own runs a few px outside."""
    full = segment._to_full(logits[None], h, w)[0]
    on = full > 0
    if not bool(on.any()):
        return np.zeros((h, w), np.uint8)
    r = max(2, round(max(h, w) / 256 * 1.5))
    ys, xs = torch.nonzero(on.any(1)).flatten(), torch.nonzero(on.any(0)).flatten()
    y0, y1 = max(0, int(ys[0]) - 3 * r), min(h, int(ys[-1]) + 1 + 3 * r)
    x0, x1 = max(0, int(xs[0]) - 3 * r), min(w, int(xs[-1]) + 1 + 3 * r)
    if min(y1 - y0, x1 - x0) > 2 * r:
        p = snap_to_picture(rgb[:, y0:y1, x0:x1], torch.sigmoid(full[y0:y1, x0:x1]), r)
        # never further from SAM's own line than the filter reaches: in the dark, where the photo shows no edge, it would wander off
        near = lambda v, k=r: F.max_pool2d(v[None, None], 2 * k + 1, 1, k)[0, 0]  # noqa: E731
        inside = (full[y0:y1, x0:x1] > 0).float()
        p = torch.maximum(torch.minimum(p, near(inside)), 1 - near(1 - inside))
        # and what SAM keeps apart stays apart: a scrap beside the part is not joined to it across a narrow gap
        n, lab = cv2.connectedComponents(inside.to(torch.uint8).cpu().numpy(), connectivity=8)
        if n > 2:
            lab = torch.from_numpy(lab).to(p)
            # (one px more than the filter: both sides reach the middle of the widest gap it could close)
            one, other = near(lab, r + 1), n - near(torch.where(inside > 0, n - lab, torch.zeros_like(lab)), r + 1)
            p = torch.where((inside == 0) & (one != other), torch.zeros_like(p), p)
        a = torch.zeros_like(full)
        a[y0:y1, x0:x1] = maskops.soft_threshold(p, 0.5, 0.3)
    else:
        a = maskops.soft_threshold(full, 0.0, 3.0)
    return maskops.to_u8(maskops.clean_alpha(a, None))


def find(e: segment.Entry) -> dict:
    """-> {"width", "height", "parts": [{"mask": u8 (h, w), "iou", "stability", "name", "named", "area"}], "depth": u8 (h, w) or None, "ms"}"""
    manager.step_aside()  # (what was painted for the photo before this one is done)
    t0 = time.time()
    n = 24 if torch.cuda.is_available() else 12
    long = max(e.width, e.height)
    nx, ny = max(4, round(n * e.width / long)), max(4, round(n * e.height / long))
    pts = [((x + 0.5) * e.width / nx, (y + 0.5) * e.height / ny) for y in range(ny) for x in range(nx)]
    logits, iou = _decode(e, points=pts)
    logits, iou = logits.flatten(0, 1), iou.flatten()
    t1 = time.time()
    k = min(1.0, MASK_PX / long)
    w, h = max(1, round(e.width * k)), max(1, round(e.height * k))
    beside = _beside()
    # (the depth only after the points: it would slow them, and they come first)
    near_job = _side_pool().submit(depth.picture, e.small, w, h) if beside else None
    try:
        return _find(e, logits, iou, w, h, beside, near_job, t0, t1)
    finally:
        if near_job is not None:
            wait([near_job])  # (never left running after the call)


def _find(e, logits, iou, w, h, beside, near_job, t0, t1) -> dict:
    """find() after the points: the words, the masks, the depth."""
    names, sure = [""] * len(iou), [0.0] * len(iou)
    dets = _named(e)
    if dets:
        bl, bi = _decode(e, boxes=[d[0] for d in dets])
        logits, iou = torch.cat([bl[:, 0], logits]), torch.cat([bi[:, 0], iou])
        names, sure = [d[2] for d in dets] + names, [d[1] for d in dets] + sure
    t2 = time.time()
    area = (logits > 0).float().mean((1, 2))
    # steady: the outline hardly moves when the threshold does
    steady = (logits > 1).float().sum((1, 2)) / (logits > -1).float().sum((1, 2)).clamp(min=1)
    known = torch.tensor([bool(x) for x in names])
    ok = (area > LEAST) & (area < MOST) & (((iou > 0.8) & (steady > 0.85)) | (known & (iou > 0.6)))
    idx = [int(i) for i in torch.nonzero(ok).flatten()]
    # the best of each lot that is the same part: one with a name first, then the surest
    idx.sort(key=lambda i: -(float(iou[i]) * float(steady[i]) + (1.0 if names[i] else 0.0)))
    keep: list[int] = []
    if idx:
        flat = (logits[idx] > 0).float().flatten(1)
        areas = flat.sum(1)
        gone = torch.zeros(len(idx), dtype=torch.bool)
        for j in range(len(idx)):
            if gone[j]:
                continue
            keep.append(idx[j])
            gone |= _iou(flat, areas, j) > SAME
            if len(keep) == MAX_PARTS:
                break
    pic = np.asarray(e.small.convert("RGB").resize((w, h), Image.LANCZOS), np.float32) / 255.0
    rgb = torch.from_numpy(pic).permute(2, 0, 1)
    parts = []
    with manager.use(segment.sam2, work_gb=0.3) as on_gpu:
        dev = segment.device() if on_gpu else torch.device("cpu")
        rgb = rgb.to(dev)
        masks = [_outline(logits[i].to(dev), rgb, h, w) for i in keep]
    for i, a in zip(keep, masks):
        share = float((a > 127).mean())
        if share < LEAST:
            continue
        parts.append({"mask": a, "iou": round(float(iou[i]), 4), "stability": round(float(steady[i]), 4), "name": names[i],
                      "named": round(sure[i], 4), "area": round(share, 5)})
    t3 = time.time()
    if near_job is not None:
        near = near_job.result() if len(parts) > 1 else None
    else:
        near = depth.picture(e.small, w, h) if len(parts) > 1 else None
    log.info("%d parts: points %.2f s, words %.2f s, masks %.2f s, depth %.2f s%s", len(parts), t1 - t0, t2 - t1, t3 - t2, time.time() - t3,
             " (the depth beside the words)" if beside else "")
    return {"width": w, "height": h, "parts": parts, "depth": near, "ms": round((time.time() - t0) * 1000)}
