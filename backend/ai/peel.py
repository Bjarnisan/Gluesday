"""A photo taken apart from the front to the back, for "Make a card from a photo" (docs/AUTO_CARD.md).

The owner, 26 Dec 2026: "we can remove the front most item, for example a person standing in front of a tree, then we use image
gen to fill in the [missing] parts, some of which will be tree that was covered. Then we cut out the entire tree and glue it on
again. That way when we glue on the person that was standing in front of the tree we'll get the bumps from the person cutout
laying on top of the tree."

So: the pieces nothing lies on are taken out first, together, and what was behind them is painted (fill.py, quick: most of it is
covered again); in that picture SAM draws the outline of what lay right behind, whole now; those are taken out next; and so on. What
is printed on the card is painted once more from the photo, with all of them taken out at once: taken out one by one, a gap in the shape of a
person beside another person is often filled with a new person.

Measured on an RTX 3080 (26 Dec 2026): six pieces in four layers 11.6 s; the generator's first start takes 30 s more.
"""
from __future__ import annotations

import logging
import random
import threading
import time

import cv2
import numpy as np
from PIL import Image

from . import fill, segment
from . import generate as gen
from .vram import manager

log = logging.getLogger("ccc.peel")

#: The pictures' long side: 180 mm of card at 340 dpi. And the outlines': as in parts.py.
LONG, MASK_PX = 2400, 1024
#: So near (of the long side) two pieces touch: the hole of the one reaches the other.
TOUCH = fill.GROW + 0.004
#: The outline found anew must agree so well (IoU) with what was seen of the piece, and add at most so many times its area.
AGREE, MOST_NEW = 0.6, 2.0
MAX_PIECES, MAX_DEPTH = 40, 5
_asked_for = 0
#: How long the steps take about (s), only to say how far it is: the generator's loading, one layer painted, one closed softly
#: (one painted by Big-LaMa where there is no generator: fill.LAMA_S).
LOAD_S, TEXT_S, LAYER_S, SOFT_S = 14.0, 10.0, 3.2, 0.4
_loading_since: float | None = None
_step: dict | None = None


def _load() -> None:
    """What painting needs, into memory."""
    global _loading_since
    if _loading_since is None:
        _loading_since = time.time()
    try:
        manager.ensure_loaded(gen.quality)
        if not gen.quality.knows(fill.PROMPT):
            gen.quality.load_text()
    finally:
        _loading_since = None


def _to_load() -> float:
    """About how many seconds of loading there are still to go."""
    if not fill.can():
        return 0.0
    s = (0.0 if gen.quality.loaded else LOAD_S) + (0.0 if gen.quality.knows(fill.PROMPT) else TEXT_S)
    return max(2.0, s - (time.time() - _loading_since if _loading_since else 0.0)) if s else 0.0


def ready() -> bool:
    """Starts loading, beside whatever else is done: the window is open, so a photo is going to be taken apart. -> whether there is
    anything to load."""
    if _loading_since is not None or not _to_load():
        return False

    def run() -> None:
        try:
            _load()
        except Exception:  # noqa: BLE001  (said again, to somebody who listens, when it is really wanted)
            log.exception("the generator could not be loaded ahead of time")

    threading.Thread(target=run, name="peel-ready", daemon=True).start()
    return True


def progress() -> dict:
    """How far the photo is that is being taken apart: {"share": 0..1, "what": "" (nothing is), "loading" or "layer", "layer", "of"}.
    Within a step it goes by the clock, and waits for the step to end."""
    s = _step
    if s is None:
        return {"share": 0.0, "what": "", "layer": 0, "of": 0}
    part = min(0.95, (time.time() - s["since"]) / s["worth"])
    return {"share": round((s["done"] + s["worth"] * part) / s["total"], 4), "what": s["what"], "layer": s["layer"], "of": s["of"]}


def levels(masks: list[np.ndarray]) -> list[int]:
    """The masks from the front to the back -> how many layers lie on each: 0 = nothing touches it from in front."""
    r = max(1, round(TOUCH * max(masks[0].shape))) if masks else 1
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    on = [m > 127 for m in masks]
    wide = [cv2.dilate(m.astype(np.uint8), k) > 0 for m in on]
    out: list[int] = []
    for i in range(len(on)):
        over = [out[j] for j in range(i) if (wide[j] & on[i]).any()]
        out.append(min(MAX_DEPTH - 1, 1 + max(over)) if over else 0)
    return out


def _inside(m: np.ndarray, n: int = 4) -> list[tuple[int, int]]:
    """Up to n points well inside a mask and far from each other."""
    d = cv2.distanceTransform(np.pad(m.astype(np.uint8), 1), cv2.DIST_L2, 5)[1:-1, 1:-1]
    yy, xx = np.mgrid[0:m.shape[0], 0:m.shape[1]]
    best, pts = float(d.max()), []
    while len(pts) < n:
        y, x = np.unravel_index(int(d.argmax()), d.shape)
        if d[y, x] < 0.3 * best or d[y, x] <= 1:
            break
        pts.append((int(x), int(y)))
        d = np.where((xx - x) ** 2 + (yy - y) ** 2 < (2.2 * best) ** 2, 0, d)
    return pts


def _hull(m: np.ndarray) -> np.ndarray:
    ys, xs = np.nonzero(m)
    out = np.zeros(m.shape, np.uint8)
    cv2.fillConvexPoly(out, cv2.convexHull(np.stack([xs, ys], 1).astype(np.int32)), 1)
    return out > 0


def whole(seen: np.ndarray, hole: np.ndarray, answers: list[np.ndarray]) -> np.ndarray:
    """The whole outline (bool) of a piece of which `seen` could be seen, now that what lay in `hole` is gone: what was seen, and
    in the hole what the answer says that agrees best with it. None agrees: the shape is closed as a rubber band would."""
    best, how = None, AGREE
    free = ~hole
    for a in answers:
        u = ((a | seen) & free).sum()
        iou = ((a & seen & free).sum() / u) if u else 0.0
        if iou > how and (a & hole & ~seen).sum() <= MOST_NEW * seen.sum():
            best, how = a, iou
    new = seen | ((best if best is not None else _hull(seen)) & hole)
    # (the thin line between the two: SAM's edge and the hole's do not meet to the pixel)
    r = max(1, round(0.004 * max(seen.shape)))
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    new = new | ((cv2.morphologyEx(new.astype(np.uint8), cv2.MORPH_CLOSE, k) > 0) & hole)
    # one piece of paper: what hangs together with what was seen
    n, lab = cv2.connectedComponents(new.astype(np.uint8), connectivity=8)
    keep = np.zeros(n, bool)
    keep[np.unique(lab[seen])] = True
    keep[0] = False
    return keep[lab]


def _ask(picture: Image.Image, seen: list[np.ndarray], holes: list[np.ndarray]) -> list[list[np.ndarray]]:
    """SAM 2.1's answers for each piece in a picture of the masks' size."""
    out = []
    h, w = seen[0].shape
    with manager.use(segment.sam2, work_gb=1.2) as on_gpu:
        e = segment.Entry(image_id="", width=w, height=h, embeddings=segment._embed(picture, on_gpu), small=picture, small_scale=1.0,
                          model=segment.sam2.key or "")
        for m, hole in zip(seen, holes):
            pts = _inside(m & ~hole) or _inside(m)
            got: list[np.ndarray] = []
            if pts:
                reach = m | hole
                for box in (None, _box(m), _box(reach)):
                    logits, _ = segment._sam2_decode(e, pts, [1] * len(pts), box, box is None)
                    got += [v > 0 for v in segment._to_full(logits, h, w).cpu().numpy()]
            out.append(got)
    return out


def _box(m: np.ndarray) -> list[float]:
    ys, xs = np.nonzero(m)
    return [float(xs.min()), float(ys.min()), float(xs.max() + 1), float(ys.max() + 1)]


def peel(picture: Image.Image, masks: list[np.ndarray], seed: int | None = None) -> dict:
    """_peel, and progress() says how far it is."""
    global _step
    try:
        with fill.keep_lama():  # (Big-LaMa, where it paints, is loaded once for all the layers and let go of after them)
            return _peel(picture, masks, seed)
    finally:
        # (one that was overtaken by a newer one leaves that one's alone)
        if _step is not None and _step["by"] == threading.get_ident():
            _step = None


def _peel(picture: Image.Image, masks: list[np.ndarray], seed: int | None = None) -> dict:
    """masks: uint8 of one size and the picture's shape, the piece on top first. -> {"pictures": [PIL, ...] (the photo is not among them:
    the first is what is left when the top pieces are gone, the last, without any of them, is what is printed on the card), "pieces": [{"picture": 0 = the photo,
    n = pictures[n - 1], "mask": None (as given) or uint8}], "seconds"}"""
    if not masks or len(masks) > MAX_PIECES:
        raise ValueError(f"1 to {MAX_PIECES} masks are wanted")
    h, w = masks[0].shape
    if any(m.shape != (h, w) for m in masks) or abs(w * picture.height - h * picture.width) > 0.02 * w * picture.height:
        raise ValueError("the masks must have one size and the shape of the picture")
    if seed is None or seed < 0:
        seed = random.randint(0, 2**31 - 2)
    global _asked_for, _step
    _asked_for += 1
    mine = _asked_for
    t0 = time.time()
    first = now = picture.convert("RGB")
    if max(now.size) > LONG:
        k = LONG / max(now.size)
        first = now = now.resize((round(now.width * k), round(now.height * k)), Image.LANCZOS)
    level = levels(masks)
    pieces: list[dict] = [{"picture": 0, "mask": None} for _ in masks]
    on = [m > 127 for m in masks]
    pictures: list[Image.Image] = []
    gone, taken = np.zeros((h, w), bool), np.zeros((h, w), np.uint8)
    last = max(level)
    load, each = _to_load(), LAYER_S if fill.can() else fill.LAMA_S if fill.lama_ready() else SOFT_S

    def step(what: str, lv: int, done: float, worth: float) -> None:
        global _step
        if mine == _asked_for:
            _step = {"what": what, "layer": lv, "of": last + 1, "done": done, "worth": worth, "total": load + each * (last + 1), "since": time.time(), "by": threading.get_ident()}

    if load:
        step("loading", 0, 0.0, load)
        _load()
    for lv in range(last + 1):
        if mine != _asked_for:  # (another choice of pieces was asked for meanwhile: this one is no longer wanted)
            raise ValueError("a newer photo or choice of pieces was asked for")
        step("layer", lv + 1, load + each * lv, each)
        here = [i for i, v in enumerate(level) if v == lv]
        if lv:
            small = now.resize((w, h), Image.LANCZOS)
            holes = [gone & ~on[i] for i in here]
            # (in holes that were only closed softly there is nothing to see)
            answers = _ask(small, [on[i] for i in here], holes) if fill.can() else [[] for _ in here]
            for i, hole, got in zip(here, holes, answers):
                full = whole(on[i], hole, got)
                # (cut from the picture where nothing lies on it: a scarf within a cat's outline too is not printed on the cat; one
                # nothing lay on stays as it was)
                if (full & gone).sum() > 0.01 * on[i].sum():
                    soft = cv2.GaussianBlur(full.astype(np.float32) * 255, (0, 0), 1.0)
                    pieces[i] = {"picture": lv, "mask": np.maximum(np.where(hole, soft, 0), masks[i]).clip(0, 255).astype(np.uint8)}
                    on[i] = full
        union = np.zeros((h, w), np.uint8)
        for i in here:
            union[on[i]] = 255
        taken |= union
        what = taken if lv == last else union
        now = fill.fill(first if lv == last else now, cv2.resize(what, now.size, interpolation=cv2.INTER_LINEAR), seed + lv)["pil"]
        pictures.append(now)
        gone |= fill.grown(union)
    seconds = round(time.time() - t0, 2)
    log.info("%d pieces in %d layers, %d made whole: %.1f s", len(masks), last + 1, sum(p["picture"] > 0 for p in pieces), seconds)
    return {"pictures": pictures, "pieces": pieces, "seed": seed, "seconds": seconds}
