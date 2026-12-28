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

GRID = 18  # points a side asked in each square
MOST = 90  # things given back at most
SIM, HIST, LIGHT = 0.6, 0.45, 30.0  # like enough: features (cosine), colours (shared share), lightness (L apart)
WORD_SIM, WORD_SCORE = 0.35, 0.26  # for what was found by its word
LOOSE_SIM = 0.45  # what the slider's right end still takes without a word for it
NAMED, FEW_NAMED = 0.19, 8  # a word this strong names a thing; with fewer named than this, looks decide
RIM, RIM_SLACK = 5, 3  # how far round a click is asked too, and how far off a thing a click may be and still mean it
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
                    "mean": mean[i].cpu().numpy(), "hist": hist[i].cpu().numpy(), "q": float(quality[i]), "cut": cut, "word": 0.0})
    return out


def _outline_at(e: segment.Entry, point, square, size) -> dict | None:
    """Of SAM's three answers at this point the smallest that is nearly as sure (one click means the thing, not what it
    hangs on)."""
    logits, iou = parts._decode(e, points=[point])
    logits, iou = logits.flatten(0, 1).to(segment.device()), iou.flatten()
    found = _things(e, logits, iou, square, size)
    if not found:
        return None
    best = max(t["q"] for t in found)
    return min((t for t in found if t["q"] > 0.75 * best), key=lambda t: t["area"])


def _holds(t: dict, x: float, y: float) -> bool:
    """Is this place (photo px) on the thing, or no further than RIM_SLACK px from it?"""
    x0, y0, x1, y1 = t["box"]
    i, j, r = int(x) - x0, int(y) - y0, RIM_SLACK
    return bool(_mask(t)[max(0, j - r):max(0, j + r + 1), max(0, i - r):max(0, i + r + 1)].any())


def _click(e: segment.Entry, point, square, size) -> dict | None:
    """The clicked thing's outline. A click on the very rim of a small thing gets from SAM, a pixel to one side or the other,
    the thing or all that it hangs on (a bauble or the whole tree). So the places round the click are asked too: a much
    smaller, sure thing found there that holds the click is what was meant."""
    own = _outline_at(e, point, square, size)
    if own is None:
        return None
    x, y = point
    held = []
    for dx, dy in ((-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)):
        near = (min(square[2] - 1.0, max(0.0, x + dx * RIM)), min(square[3] - 1.0, max(0.0, y + dy * RIM)))
        t = _outline_at(e, near, square, size)
        if t and t["q"] >= 0.85 and t["area"] < own["area"] / 8 and _holds(t, square[0] + x, square[1] + y):
            held.append(t)
    if not held:
        return own
    found = max(held, key=lambda t: t["q"])
    # asked once more from its middle: then every click on the rim gets the very same outline
    x0, y0, x1, y1 = found["box"]
    again = _outline_at(e, ((x0 + x1) / 2 - square[0], (y0 + y1) / 2 - square[1]), square, size)
    return again if again and 0.5 < again["area"] / max(1, found["area"]) < 2 else found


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
    idx = torch.nonzero((iou > 0.6) & (steady > 0.7) & (share > 0.0004) & (share < 0.6)).flatten()
    out = _things(e, logits[idx], (iou * steady)[idx], square, img.size)
    for t in out:
        t["packed"], t["shape"] = np.packbits(t["mask"]), t["mask"].shape
        del t["mask"]
    with _lock:
        _seen[key] = out
        while len(_seen) > 160:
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


def _sure(ref: dict, t: dict) -> bool:
    """Like enough to be taken unasked: what the slider shows untouched."""
    size = t["area"] / max(1, ref["area"])
    (ra, rf), (ta, tf) = _form(ref), _form(t)
    if not 0.3 < size < 3.0 or ta > ra * 1.5 + 0.2 or abs(tf - rf) > 0.25:
        return False
    sim, hist = float(ref["f"] @ t["f"]), float(np.minimum(ref["hist"], t["hist"]).sum())
    # called by the same word close up, and of much the same colour
    if (t["word"] > WORD_SCORE and sim > WORD_SIM and hist >= 0.2) or (t["word"] > 0.2 and sim > LOOSE_SIM and hist >= 0.4):
        return True
    return t["q"] >= 0.75 and sim >= SIM and hist >= HIST and abs(float(ref["mean"][0] - t["mean"][0])) <= LIGHT


def _like(ref: dict, t: dict, word: str | None) -> float | None:
    """How alike, for the order of the slider; None: not of this kind at all. Its word says most, then features and form,
    colour least."""
    size = t["area"] / max(1, ref["area"])
    (ra, rf), (ta, tf) = _form(ref), _form(t)
    # a round thing is held to being no squarer (a picture frame is no bauble); one half hidden may fill less of its box
    if not 0.2 < size < 4.0 or ta > ra * 1.7 + 0.5 or ta < ra / 2.2 or rf - tf > 0.3 or tf - rf > (0.15 if rf > 0.7 else 0.3):
        return None
    sim = float(ref["f"] @ t["f"])
    called = t["word"] > 0.2
    if sim < (0.15 if called else LOOSE_SIM):
        return None
    hist = float(np.minimum(ref["hist"], t["hist"]).sum())
    shape = 1 - abs(tf - rf) / 0.3
    big = 1 - min(1.0, abs(float(np.log(max(size, 1e-3)))) / 1.4)
    # much lighter or darker than the clicked one and with none of its colours: more likely a bit of the room
    off = 0.0 if called or hist > 0.1 else 0.12 * min(1.0, max(0.0, abs(float(t["mean"][0] - ref["mean"][0])) - 12) / 20) + 0.8 * max(0.0, abs(float(np.log(ta / ra))) - 0.15)
    return 0.4 * sim + 0.12 * shape + 0.12 * big + 0.16 * hist + (0.3 + 0.6 * t["word"] if called else 0.0) - off


def _around(lab: np.ndarray, t: dict) -> np.ndarray:
    """The colour (Lab, median) of what the thing hangs or stands before: a bauble's likes are before the same tree."""
    x0, y0, x1, y1 = t["box"]
    r = max(3, (max(x1 - x0, y1 - y0) + 1) // 2)
    a, b, c, d = max(0, x0 - r), max(0, y0 - r), min(lab.shape[1], x1 + r), min(lab.shape[0], y1 + r)
    out = np.ones((d - b, c - a), bool)
    out[y0 - b:y1 - b, x0 - a:x1 - a] = ~_mask(t)
    px = lab[b:d, a:c][out]
    return np.median(px, 0) if len(px) else lab[y0, x0]


def _shaped(ref: dict, t: dict, away: float) -> float | None:
    """For the far end of the slider: the same shape and size, before the same background, whatever its colour and features."""
    size = t["area"] / max(1, ref["area"])
    (ra, rf), (ta, tf) = _form(ref), _form(t)
    if not (0.4 < size < 2.2 and abs(ta - ra) < 0.25 and abs(tf - rf) < 0.1 and t["q"] >= 0.86 and away < 33):
        return None
    return t["q"] - abs(tf - rf) - 0.3 * abs(float(np.log(size))) - 0.02 * away + 0.3 * float(ref["f"] @ t["f"])


def _expected(ref: dict, t: dict, score: float, few: bool) -> bool:
    """Is it taken at the start, though not beyond doubt? A thing the word finder gave the same word needs to look only
    roughly like the clicked one; where the finder names next to nothing (small things in a busy photo), looks and shape
    have to be nearer. `few`: did it name next to none of the candidates."""
    (ra, rf), (ta, tf) = _form(ref), _form(t)
    if not 0.3 <= t["area"] / max(1, ref["area"]) <= 1.5:
        return False
    if t["word"] >= NAMED:
        return score >= 0.28 and float(ref["f"] @ t["f"]) >= 0.35 and 0.85 <= ta / ra <= 1.2 and abs(tf - rf) <= 0.1
    return few and score >= 0.40 and t["q"] >= 0.75 and 0.8 <= ta / ra <= 1.3 and abs(tf - rf) <= 0.15


def _rank(img: Image.Image, ref: dict, found: list[dict], word: str | None, people: np.ndarray | None) -> tuple[list[dict], int]:
    """One of each thing, the clicked one first, then the sure ones, then the others, each lot the likest first. -> and how many are sure."""
    things: list[dict] = []
    # the same thing is outlined from several points and squares: keep the outline SAM is surest of, and remember its word
    for t in sorted((t for t in found if not t["cut"]), key=lambda t: -t["q"]):
        twin = next((k for k in things if 0.55 < t["area"] / max(1, k["area"]) < 1.8 and _shared(t, k) > 0.6), None)
        if twin is None:
            things.append(dict(t))
        else:
            twin["word"] = max(twin["word"], t["word"])
    if people is not None:
        # nothing on a person or an animal is taken for a bauble or a button
        things = [t for t in things if not _on(people, t)]
    things = [t for t in things if _shared(t, ref) < 0.3]
    lab = cv2.cvtColor(np.asarray(img, np.float32) / 255.0, cv2.COLOR_RGB2Lab)
    back = _around(lab, ref)

    def away(t):
        d = _around(lab, t) - back
        return float(np.hypot(0.5 * d[0], np.hypot(d[1], d[2])))

    scored, far = [], []
    for thing in things:
        like = _like(ref, thing, word)
        if like is None:
            if (shaped := _shaped(ref, thing, away(thing))) is not None:
                far.append((shaped, thing))
            continue
        # (before quite another background: further to the right)
        if thing["word"] <= 0.2:
            like -= 0.006 * max(0.0, away(thing) - 12)
        scored.append((_sure(ref, thing), like, thing))
    # the ones known by their shape only stand among the less sure ones by how good the shape is
    scored += [(False, 0.22 + 0.3 * s, thing) for s, thing in far]
    # One who clicks a bauble expects the baubles: the start also takes those that are near enough to it
    named = sum(thing["word"] >= NAMED for _, _, thing in scored)
    few = named < FEW_NAMED and 2 * named < len(scored)
    scored = [(is_sure or _expected(ref, thing, score, few), score, thing) for is_sure, score, thing in scored]
    scored.sort(key=lambda x: (not x[0], -x[1]))
    kept, sure = [ref], 1
    for is_sure, _, thing in scored:
        if len(kept) < MOST and all(_shared(thing, k) < 0.3 for k in kept):
            kept.append(thing)
            sure += is_sure
    return kept, sure


def _detect(e: segment.Entry, words: str, threshold: float, text: float = 0.2):
    e.detections.clear()
    return segment.detect_text(e, words, box_threshold=threshold, text_threshold=text)


def _close(img: Image.Image, box, times: int, least: int):
    """A square round the box, as an Entry for the word finder, and the box in it."""
    long = max(box[2] - box[0], box[3] - box[1])
    w, h = min(img.width, max(least, long * times)), min(img.height, max(least, long * times))
    x0 = int(min(img.width - w, max(0, (box[0] + box[2]) / 2 - w / 2)))
    y0 = int(min(img.height - h, max(0, (box[1] + box[3]) / 2 - h / 2)))
    e = segment.Entry(image_id="word", width=w, height=h, embeddings=[], small=img.crop((x0, y0, x0 + w, y0 + h)), small_scale=1.0)
    return e, (box[0] - x0, box[1] - y0, box[2] - x0, box[3] - y0)


def _iou(a, b) -> float:
    ix, iy = max(0.0, min(a[2], b[2]) - max(a[0], b[0])), max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    return ix * iy / max(1e-6, (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - ix * iy)


def _word(img: Image.Image, box) -> str | None:
    """What Grounding DINO calls the clicked thing, if it has a word for it. Asked close up: of a crowd of them it only gives
    the eight surest, and the clicked one need not be among those."""
    for times in (4, 7):
        e, a = _close(img, box, times, 160)
        best = (0.0, None)
        for words in VOCAB:
            for b, s, label in _detect(e, words, 0.15, 0.1):
                iou = _iou(a, b)
                if label and iou > 0.4 and iou * s > best[0]:
                    best = (iou * s, label)
        if best[1]:
            log.info("word close up x%d: %r %.3f", times, best[1], best[0])
            return _ask(best[1])
    return None


def _boxes(picture: Image.Image, word: str, threshold: float = 0.15) -> list[tuple[list[float], float]]:
    """All that Grounding DINO finds by the word, not only its eight surest."""
    g = segment.gdino
    with manager.use(g, work_gb=1.0) as on_gpu:
        dev = segment.device() if on_gpu else torch.device("cpu")
        inputs = g.processor(images=picture, text=segment._phrases(word), return_tensors="pt").to(dev)
        out = g.model(**inputs)
        res = g.processor.post_process_grounded_object_detection(out, inputs.input_ids, threshold=threshold, text_threshold=0.1,
                                                                 target_sizes=[(picture.height, picture.width)])[0]
    return list(zip(res["boxes"].tolist(), res["scores"].tolist()))


def _people(e: segment.Entry, img: Image.Image) -> np.ndarray | None:
    """Where people and animals are (bool, the photo's small copy)."""
    probe = segment.Entry(image_id="word", width=img.width, height=img.height, embeddings=[], small=img, small_scale=1.0)
    boxes = [d[0] for d in _detect(probe, "person. face. hand. dog. cat.", 0.35)]
    if not boxes:
        return None
    logits, _ = parts._decode(e, boxes=boxes)
    full = F.interpolate(logits[:, :1].to(segment.device()).float(), size=(img.height, img.width), mode="bilinear", align_corners=False)[:, 0]
    out = np.zeros((img.height, img.width), bool)
    for mask, (x0, y0, x1, y1) in zip((full > 0).cpu().numpy(), boxes):
        # never further than the finder's own box: an outline that leaks into the room would leave nothing to glitter
        if (x1 - x0) * (y1 - y0) < 0.6 * img.width * img.height:
            a, b, c, d = max(0, int(x0)), max(0, int(y0)), int(np.ceil(x1)), int(np.ceil(y1))
            out[b:d, a:c] |= mask[b:d, a:c]
    log.info("people and animals on %.2f of the photo", out.mean())
    return out


def _on(where: np.ndarray, t: dict) -> bool:
    x0, y0, x1, y1 = t["box"]
    return float((where[y0:y1, x0:x1] & _mask(t)).sum()) > 0.6 * t["area"]


def _ask(label: str) -> str:
    """The words to look for: the listed ones in Grounding DINO's label, which may run several together."""
    said = set(label.split())
    words = [p for group in VOCAB for p in group.rstrip(".").split(". ") if set(p.split()) <= said]
    particular = [p for p in words if p not in ("bauble", "christmas ball", "ornament", "ball")]
    if particular:
        words = particular
        # (a label run together: the surer word only, or balloons would take every bauble for a star)
        for firm in ("gift box",), ("star", "snowflake"):
            if any(p in words for p in firm):
                words = [p for p in words if p in firm]
                break
    elif {"bauble", "ornament"} & said or "christmas ball" in words:
        words = ["bauble", "christmas ball"]
    return ". ".join(words) + "." if words else label


def _named(image_id: str, img: Image.Image, squares, word: str) -> list[dict]:
    """What Grounding DINO finds by the word in each square, outlined; "word" is how sure it is."""
    out = []
    for square in squares:
        x0, y0, w, h = square
        crop = img.crop((x0, y0, x0 + w, y0 + h))
        dets = [d for d in _boxes(crop, word, 0.18) if (d[0][2] - d[0][0]) * (d[0][3] - d[0][1]) <= 0.1 * w * h]
        if not dets:
            continue
        e = _entry(image_id, crop)
        logits, iou = parts._decode(e, boxes=[d[0] for d in dets])
        things = _things(e, logits[:, 0].to(segment.device()), iou[:, 0], square, img.size)
        for thing, d in zip(things, dets):
            thing["word"] = d[1]
        out += things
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
    "sure": how many of them are taken unasked, "all": whether likes were looked for, "ms"}. things[0] is the clicked one,
    the others follow the likest first: the slider takes more or fewer of them."""
    t0 = time.time()
    img, s = e.small.convert("RGB"), e.small_scale
    W, H = img.size
    p = (min(W - 1.0, max(0.0, point[0] * s)), min(H - 1.0, max(0.0, point[1] * s)))
    whole = (0, 0, W, H)
    ref = _click(e if s >= 1.0 else _entry(e.image_id, img), p, whole, (W, H))
    if ref is None:
        return {"things": [], "sure": 0, "all": False, "ms": round((time.time() - t0) * 1000)}
    long = max(ref["box"][2] - ref["box"][0], ref["box"][3] - ref["box"][1])
    side = int(min(max(W, H), max(352, long * 7)))
    # once more in a square of the size the others are looked at in: a small thing is outlined better there, and compares fairly
    if side < max(W, H) and torch.cuda.is_available():
        tw, th = min(side, W), min(side, H)
        square = (int(min(W - tw, max(0, p[0] - tw / 2))), int(min(H - th, max(0, p[1] - th / 2))), tw, th)
        crop = img.crop((square[0], square[1], square[0] + tw, square[1] + th))
        ref = _click(_entry(e.image_id, crop), (p[0] - square[0], p[1] - square[1]), square, (W, H)) or ref
    else:
        square = whole
    kept, sure = [ref], 1
    look = not only and torch.cuda.is_available() and ref["area"] < 0.25 * W * H
    if look:
        squares = _squares(W, H, side)
        found = []
        for q in squares:
            found += [dict(t, word=0.0) for t in _all_in(e.image_id, img, q)]
        t1 = time.time()
        word = _word(img, ref["box"]) if hub.is_downloaded("gdino") else None
        if not word and hub.is_downloaded("gdino"):
            # the clicked one has no name of its own: what are the surest of its likes called?
            likes = _rank(img, ref, found, None, None)
            names = [n for t in likes[0][1:min(likes[1], 4)] if (n := _word(img, t["box"]))]
            word = max(set(names), key=names.count) if names else None
        t2 = time.time()
        if word:
            found += _named(e.image_id, img, squares, word)
        people = _people(e if s >= 1.0 else _entry(e.image_id, img), img) if hub.is_downloaded("gdino") else None
        if people is not None and _on(people, ref):
            people = None  # it is something on a person that was clicked
        t3 = time.time()
        kept, sure = _rank(img, ref, found, word, people)
        log.info("click %s box %s area %d q %.3f; word %r; on the card: sam2 %s gdino %s; %d outlines, %d with a word; squares %d of side %d",
                 [round(v, 1) for v in p], ref["box"], ref["area"], ref["q"], word, segment.sam2.on_gpu, hub.is_downloaded("gdino") and segment.gdino.on_gpu,
                 len(found), sum(t["word"] > 0 for t in found), len(squares), side)
        log.info("squares %.1f, word %.1f, named+people %.1f, asked %.1f s", t1 - t0, t2 - t1, t3 - t2, time.time() - t3)
        log.info("%d of %d like the clicked one (%s), %d squares, %.1f s", sure - 1, len(kept) - 1, word, len(squares), time.time() - t0)
    things = []
    for t in kept:
        box, mask = _neat(img, t)
        things.append({"box": [round(v / s, 1) for v in box], "mask": mask.astype(np.uint8) * 255})
    return {"things": things, "sure": sure, "all": bool(torch.cuda.is_available()), "ms": round((time.time() - t0) * 1000)}
