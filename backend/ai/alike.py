"""
One click -> the thing under it and all the things like it (GLU-NEW-4, "glitter what I point at").

The clicked thing is outlined by SAM 2.1. Its likes are sought in overlapping squares of the photo sized after it, so that a
bauble is as large to SAM as it needs to be: every outline SAM finds at a grid of points is kept when its picture features,
colours, size and form are like the clicked one's. Where Grounding DINO has a word for the thing, what it finds by that word
counts too, in any colour. Wrong takes are worse than missed ones (a missed one can be clicked), so the bar is high.

Without a CUDA graphics card only the clicked thing is given (`all` false): looking everywhere would take minutes.
"""
from __future__ import annotations

import logging
import threading
import time
from collections import OrderedDict

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from . import hub, parts, segment
from .refine import snap_to_picture
from .vram import manager

log = logging.getLogger("ccc.alike")

GRID = 24  # points a side asked in each square
MOST = 80  # things given back at most
SIM, HIST, LIGHT = 0.6, 0.45, 30.0  # like enough: features (cosine), colours (shared share), lightness (L apart)
WORD_SIM, WORD_SCORE = 0.35, 0.3  # for what was found by its word
VOCAB = (
    "bauble. christmas ball. ornament. balloon. candle flame. candle. star. snowflake. flower. window.",
    "gift box. flower pot. button. boat. chair. light bulb. letter. apple. bird. hat.",
    "bell. heart. leaf. cup. bottle. door. plate. toy. ball. pumpkin.",
)

_seen: OrderedDict[tuple, list] = OrderedDict()  # (image_id, square) -> what SAM outlines there
_lock = threading.Lock()


def _lab(img: Image.Image) -> torch.Tensor:
    a = cv2.cvtColor(np.asarray(img.convert("RGB"), np.float32) / 255.0, cv2.COLOR_RGB2Lab)
    return torch.from_numpy(a).permute(2, 0, 1)


def _entry(image_id: str, img: Image.Image) -> segment.Entry:
    """A square's picture features, in an Entry of its own (not in the cache of photos, which it would empty)."""
    with manager.use(segment.sam2, work_gb=1.2) as on_gpu:
        emb = segment._embed(img, on_gpu)
    return segment.Entry(image_id=image_id, width=img.width, height=img.height, embeddings=emb, small=img, small_scale=1.0, model=segment.sam2.key or "")


def _describe(e: segment.Entry, logits: torch.Tensor, lab: torch.Tensor):
    """logits (n, 256, 256) -> features (n, d), mean Lab (n, 3), colour histogram (n, 64)."""
    on = (logits > 0).float()
    feats = []
    for t in e.embeddings[1:]:
        f = t[0].float().to(on.device)
        f = f - f.mean((1, 2), keepdim=True)
        m = F.interpolate(on[:, None], size=f.shape[-2:], mode="area")[:, 0]
        v = torch.einsum("nhw,chw->nc", m, f) / m.sum((1, 2)).clamp(min=1e-6)[:, None]
        feats.append(F.normalize(v, dim=1))
    lab = F.interpolate(lab[None].to(on.device), size=(256, 256), mode="area")[0]
    ia = ((lab[1].flatten() + 60) / 120 * 8).clamp(0, 7).long()
    ib = ((lab[2].flatten() + 60) / 120 * 8).clamp(0, 7).long()
    bins = F.one_hot(ia * 8 + ib, 64).float()
    # inside, a px in from the edge, so that what is behind does not colour it
    core = -F.max_pool2d(-on[:, None], 3, 1, 1)[:, 0]
    core = torch.where((core.sum((1, 2)) > 4)[:, None, None], core, on).flatten(1)
    n = core.sum(1).clamp(min=1)[:, None]
    return torch.cat([feats[1], feats[0]], 1) / np.sqrt(2), core @ lab.flatten(1).T / n, core @ bins / n


def _things(e: segment.Entry, logits: torch.Tensor, quality: torch.Tensor, square, size) -> list[dict]:
    """SAM's answers in one square as things in the photo's own px."""
    if not len(quality):
        return []
    x0, y0, w, h = square
    W, H = size
    f, mean, hist = _describe(e, logits, _lab(e.small))
    big = (F.interpolate(logits[:, None], size=(h, w), mode="bilinear", align_corners=False)[:, 0] > 0).cpu().numpy()
    out = []
    for i in range(len(quality)):
        ys, xs = np.nonzero(big[i])
        if not len(xs):
            continue
        a, b, c, d = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
        # cut off by a square's side that is not the photo's: another square has it whole
        cut = (a <= 1 and x0 > 0) or (b <= 1 and y0 > 0) or (c >= w - 1 and x0 + w < W) or (d >= h - 1 and y0 + h < H)
        out.append({"box": (a + x0, b + y0, c + x0, d + y0), "mask": big[i][b:d, a:c].copy(), "area": int(big[i].sum()), "f": f[i].cpu().numpy(),
                    "mean": mean[i].cpu().numpy(), "hist": hist[i].cpu().numpy(), "q": float(quality[i]), "cut": cut})
    return out


def _click(e: segment.Entry, point, square, size) -> dict | None:
    """The clicked thing's outline: of SAM's three answers the smallest that is nearly as sure (one click means the thing,
    not what it hangs on)."""
    logits, iou = parts._decode(e, points=[point])
    logits, iou = logits.flatten(0, 1).to(segment.device()), iou.flatten()
    found = _things(e, logits, iou, square, size)
    if not found:
        return None
    best = max(t["q"] for t in found)
    return min((t for t in found if t["q"] > 0.75 * best), key=lambda t: t["area"])


def _squares(W: int, H: int, side: int) -> list[tuple[int, int, int, int]]:
    def starts(n):
        if side >= n:
            return [0]
        k = int(np.ceil((n - side) / (side * 0.7))) + 1
        return [round(i * (n - side) / (k - 1)) for i in range(k)]

    return [(x, y, min(side, W), min(side, H)) for y in starts(H) for x in starts(W)]


def _all_in(image_id: str, img: Image.Image, square) -> list[dict]:
    key = (image_id, square)
    with _lock:
        if key in _seen:
            _seen.move_to_end(key)
            return _seen[key]
    x0, y0, w, h = square
    e = _entry(image_id, img.crop((x0, y0, x0 + w, y0 + h)))
    points = [((i + 0.5) * w / GRID, (j + 0.5) * h / GRID) for j in range(GRID) for i in range(GRID)]
    logits, iou = parts._decode(e, points=points)
    logits, iou = logits.flatten(0, 1).to(segment.device()), iou.flatten().to(segment.device())
    steady = (logits > 1).float().sum((1, 2)) / (logits > -1).float().sum((1, 2)).clamp(min=1)
    share = (logits > 0).float().mean((1, 2))
    idx = torch.nonzero((iou > 0.75) & (steady > 0.8) & (share > 0.0004) & (share < 0.6)).flatten()
    out = _things(e, logits[idx], (iou * steady)[idx], square, img.size)
    for t in out:
        t["packed"], t["shape"] = np.packbits(t["mask"]), t["mask"].shape
        del t["mask"]
    with _lock:
        _seen[key] = out
        while len(_seen) > 48:
            _seen.popitem(last=False)
    return out


def _mask(t: dict) -> np.ndarray:
    if "mask" in t:
        return t["mask"]
    h, w = t["shape"]
    return np.unpackbits(t["packed"])[: h * w].reshape(h, w).astype(bool)


def _shared(a: dict, b: dict) -> float:
    """The share of the smaller of the two that lies on the other."""
    ax0, ay0, ax1, ay1 = a["box"]
    bx0, by0, bx1, by1 = b["box"]
    x0, y0, x1, y1 = max(ax0, bx0), max(ay0, by0), min(ax1, bx1), min(ay1, by1)
    if x1 <= x0 or y1 <= y0:
        return 0.0
    ma, mb = _mask(a)[y0 - ay0:y1 - ay0, x0 - ax0:x1 - ax0], _mask(b)[y0 - by0:y1 - by0, x0 - bx0:x1 - bx0]
    return float((ma & mb).sum()) / max(1, min(a["area"], b["area"]))


def _form(t: dict) -> tuple[float, float]:
    w, h = t["box"][2] - t["box"][0], t["box"][3] - t["box"][1]
    return max(w, h) / max(1, min(w, h)), t["area"] / max(1, w * h)


def _score(ref: dict, t: dict) -> float | None:
    size = t["area"] / max(1, ref["area"])
    (ra, rf), (ta, tf) = _form(ref), _form(t)
    if t["cut"] or not 0.3 < size < 3.0 or ta > ra * 1.7 + 0.3 or abs(tf - rf) > 0.25:
        return None
    sim, hist = float(ref["f"] @ t["f"]), float(np.minimum(ref["hist"], t["hist"]).sum())
    if sim < SIM or hist < HIST or abs(float(ref["mean"][0] - t["mean"][0])) > LIGHT:
        return None
    return sim * 0.6 + hist * 0.3 + t["q"] * 0.1


def _detect(e: segment.Entry, words: str, threshold: float):
    e.detections.clear()
    return segment.detect_text(e, words, box_threshold=threshold, text_threshold=0.2)


def _word(img: Image.Image, box) -> str | None:
    """What Grounding DINO calls the clicked thing, if it has a word for it. Asked close up: of a crowd of them it only gives
    the eight surest, and the clicked one need not be among those."""
    long = max(box[2] - box[0], box[3] - box[1])
    w, h = min(img.width, max(160, long * 4)), min(img.height, max(160, long * 4))
    x0 = int(min(img.width - w, max(0, (box[0] + box[2]) / 2 - w / 2)))
    y0 = int(min(img.height - h, max(0, (box[1] + box[3]) / 2 - h / 2)))
    crop = img.crop((x0, y0, x0 + w, y0 + h))
    e = segment.Entry(image_id="word", width=w, height=h, embeddings=[], small=crop, small_scale=1.0)
    a = (box[0] - x0, box[1] - y0, box[2] - x0, box[3] - y0)
    best = (0.0, None)
    for words in VOCAB:
        for b, s, label in _detect(e, words, 0.2):
            ix, iy = max(0.0, min(a[2], b[2]) - max(a[0], b[0])), max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
            iou = ix * iy / max(1e-6, (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - ix * iy)
            if iou > 0.4 and iou * s > best[0]:
                best = (iou * s, label)
    return _ask(best[1]) if best[1] else None


def _ask(label: str) -> str:
    """The words to look for: the listed ones in Grounding DINO's label, which may run several together."""
    said = set(label.split())
    words = [p for group in VOCAB for p in group.rstrip(".").split(". ") if set(p.split()) <= said]
    if {"bauble", "ornament"} & said or "christmas ball" in words:
        words = ["bauble", "christmas ball"]
    return ". ".join(words) + "." if words else label


def _named(image_id: str, img: Image.Image, squares, word: str) -> list[dict]:
    out = []
    for square in squares:
        x0, y0, w, h = square
        crop = img.crop((x0, y0, x0 + w, y0 + h))
        probe = segment.Entry(image_id="word", width=w, height=h, embeddings=[], small=crop, small_scale=1.0)
        dets = [d for d in _detect(probe, word, 0.25) if (d[0][2] - d[0][0]) * (d[0][3] - d[0][1]) <= 0.6 * w * h]
        if not dets:
            continue
        e = _entry(image_id, crop)
        logits, _ = parts._decode(e, boxes=[d[0] for d in dets])
        out += _things(e, logits[:, 0].to(segment.device()), torch.tensor([d[1] for d in dets]), square, img.size)
    return out


def _neat(img: Image.Image, t: dict) -> tuple[list[int], np.ndarray]:
    """The outline drawn along the photo's own edges (never further than the filter reaches), crumbs dropped: box, mask."""
    mask = _mask(t)
    x0, y0, x1, y1 = t["box"]
    r = max(2, round(max(x1 - x0, y1 - y0) / 170))
    pad = 3 * r
    a, b, c, d = max(0, x0 - pad), max(0, y0 - pad), min(img.width, x1 + pad), min(img.height, y1 + pad)
    full = np.zeros((d - b, c - a), np.uint8)
    full[y0 - b:y1 - b, x0 - a:x1 - a] = mask
    if min(full.shape) > 2 * r + 1:
        rgb = torch.from_numpy(np.asarray(img.crop((a, b, c, d)), np.float32) / 255.0).permute(2, 0, 1).to(segment.device())
        p = (snap_to_picture(rgb, torch.from_numpy(full).float().to(segment.device()), r) > 0.5).cpu().numpy().astype(np.uint8)
        k = np.ones((2 * r + 1, 2 * r + 1), np.uint8)
        full = np.maximum(np.minimum(p, cv2.dilate(full, k)), cv2.erode(full, k))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(full, connectivity=8)
    if n > 2:
        keep = np.flatnonzero(stats[:, cv2.CC_STAT_AREA] >= 0.06 * stats[1:, cv2.CC_STAT_AREA].max())
        full = (np.isin(lab, keep) & (lab > 0)).astype(np.uint8)
    ys, xs = np.nonzero(full)
    if not len(xs):
        return list(t["box"]), mask.astype(np.uint8)
    i, j, k2, m = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    return [a + i, b + j, a + k2, b + m], full[j:m, i:k2]


def find(e: segment.Entry, point, only: bool = False) -> dict:
    """point: photo px. -> {"things": [{"box": [x0, y0, x1, y1] photo px, "mask": u8 of the box's size in the small copy}],
    "all": whether likes were looked for, "ms"}. things[0] is the clicked one."""
    t0 = time.time()
    img, s = e.small.convert("RGB"), e.small_scale
    W, H = img.size
    p = (min(W - 1.0, max(0.0, point[0] * s)), min(H - 1.0, max(0.0, point[1] * s)))
    whole = (0, 0, W, H)
    ref = _click(e if s >= 1.0 else _entry(e.image_id, img), p, whole, (W, H))
    if ref is None:
        return {"things": [], "all": False, "ms": round((time.time() - t0) * 1000)}
    long = max(ref["box"][2] - ref["box"][0], ref["box"][3] - ref["box"][1])
    side = int(min(max(W, H), max(384, long * 9)))
    # once more in a square of the size the others are looked at in: a small thing is outlined better there, and compares fairly
    if side < max(W, H) and torch.cuda.is_available():
        tw, th = min(side, W), min(side, H)
        square = (int(min(W - tw, max(0, p[0] - tw / 2))), int(min(H - th, max(0, p[1] - th / 2))), tw, th)
        crop = img.crop((square[0], square[1], square[0] + tw, square[1] + th))
        ref = _click(_entry(e.image_id, crop), (p[0] - square[0], p[1] - square[1]), square, (W, H)) or ref
    else:
        square = whole
    kept = [ref]
    look = not only and torch.cuda.is_available() and ref["area"] < 0.25 * W * H
    if look:
        squares = _squares(W, H, side)
        scored = []
        for q in squares:
            scored += [(sc, t) for t in _all_in(e.image_id, img, q) if (sc := _score(ref, t)) is not None]
        word = _word(img, ref["box"]) if hub.is_downloaded("gdino") else None
        if word:
            for t in _named(e.image_id, img, squares, word):
                size = t["area"] / max(1, ref["area"])
                if not t["cut"] and 0.3 < size < 3.0 and t["q"] > WORD_SCORE and float(ref["f"] @ t["f"]) > WORD_SIM and abs(_form(t)[1] - _form(ref)[1]) < 0.25:
                    scored.append((1 + t["q"], t))
        for _, t in sorted(scored, key=lambda x: -x[0]):
            if len(kept) < MOST and all(_shared(t, k) < 0.3 for k in kept):
                kept.append(t)
        log.info("%d like the clicked one (%s), %d squares, %.1f s", len(kept) - 1, word, len(squares), time.time() - t0)
    things = []
    for t in kept:
        box, mask = _neat(img, t)
        things.append({"box": [round(v / s, 1) for v in box], "mask": mask.astype(np.uint8) * 255})
    return {"things": things, "all": bool(torch.cuda.is_available()), "ms": round((time.time() - t0) * 1000)}
