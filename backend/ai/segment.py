"""Interactive segmentation: SAM 2.1 (points / box) + text prompts.

Text prompts: SAM 3 (facebook/sam3) when its gated weights have been downloaded with an approved Hugging Face
account; otherwise Grounding DINO (ungated, Apache-2.0) turns the text into boxes which SAM 2.1 segments.

Image embeddings are cached per image_id (LRU), so each click only runs the tiny mask decoder (~10-30 ms).
"""
from __future__ import annotations

import hashlib
import logging
import re
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass, field

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from . import hub, maskops
from .vram import Managed, device, manager

log = logging.getLogger("ccc.segment")

CACHE_SIZE = 12


def _dtype() -> torch.dtype:
    return torch.bfloat16 if torch.cuda.is_available() else torch.float32


# ------------------------------------------------------------------------------------------------
# Models
# ------------------------------------------------------------------------------------------------
class Sam2(Managed):
    name = "sam2"
    title = "SAM 2.1 (Meta, Apache-2.0)"
    priority = 100  # stays resident: clicks must be instant
    weights_gb = 0.45
    ram_gb = 0.5

    def __init__(self) -> None:
        super().__init__()
        self.model = None
        self.processor = None
        # registry key of the weights loaded last ("sam2" large / "sam2_tiny"): a photo studied by one is never answered
        # by the other (cache.get and _sam2_decode check it)
        self.key: str | None = None

    def _load(self) -> None:
        from transformers import Sam2Model, Sam2Processor

        self.key = hub.pick("sam2")
        path = hub.model_path(self.key)
        self.processor = Sam2Processor.from_pretrained(path)
        self.model = Sam2Model.from_pretrained(path, dtype=_dtype(), use_safetensors=True).eval()

    def _to(self, dev: torch.device) -> None:
        self.model.to(dev)

    def _unload(self) -> None:
        self.model = None
        self.processor = None

    def on_evicted(self) -> None:
        cache.to_cpu()


class GroundingDino(Managed):
    name = "gdino"
    title = "Grounding DINO base (IDEA-Research, Apache-2.0)"
    priority = 40
    weights_gb = 0.5
    ram_gb = 0.95
    idle_park_s = 180.0  # text prompts are occasional; 0.9 GB (fp32) is better spent on the browser

    def __init__(self) -> None:
        super().__init__()
        self.model = None
        self.processor = None

    def _load(self) -> None:
        from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor

        path = hub.model_path("gdino")
        self.processor = AutoProcessor.from_pretrained(path)
        # fp32 weights: Grounding DINO's deformable attention is fragile in half precision.
        self.model = AutoModelForZeroShotObjectDetection.from_pretrained(path, use_safetensors=True).eval()
        self.weights_gb = 0.95

    def _to(self, dev: torch.device) -> None:
        self.model.to(dev)

    def _unload(self) -> None:
        self.model = None
        self.processor = None


class Sam3Text(Managed):
    """SAM 3 concept segmentation (text prompts). Only used when the gated weights are present locally."""

    name = "sam3"
    title = "SAM 3 (Meta, SAM License, gated)"
    priority = 30
    weights_gb = 1.8
    ram_gb = 3.5
    idle_park_s = 180.0

    def __init__(self) -> None:
        super().__init__()
        self.model = None
        self.processor = None

    def _load(self) -> None:
        from transformers import Sam3Model, Sam3Processor

        path = hub.model_path("sam3")
        self.processor = Sam3Processor.from_pretrained(path)
        self.model = Sam3Model.from_pretrained(path, dtype=_dtype(), use_safetensors=True).eval()

    def _to(self, dev: torch.device) -> None:
        self.model.to(dev)

    def _unload(self) -> None:
        self.model = None
        self.processor = None


sam2 = manager.register(Sam2())
gdino = manager.register(GroundingDino())
sam3 = manager.register(Sam3Text())


# ------------------------------------------------------------------------------------------------
# Embedding cache
# ------------------------------------------------------------------------------------------------
@dataclass
class Entry:
    image_id: str
    width: int
    height: int
    embeddings: list  # list[torch.Tensor] (SAM 2.1 FPN features)
    small: Image.Image  # downscaled copy for the text detectors
    small_scale: float  # small px = full px * small_scale
    created: float = field(default_factory=time.time)
    model: str = ""  # Sam2.key of the weights that made the embeddings
    detections: dict = field(default_factory=dict)  # text -> list[(box, score, label)]


class EmbeddingCache:
    def __init__(self, size: int) -> None:
        self.size = size
        self.items: OrderedDict[str, Entry] = OrderedDict()
        self.lock = threading.Lock()

    def get(self, image_id: str) -> Entry | None:
        with self.lock:
            e = self.items.get(image_id)
            if e is not None and e.model != sam2.key:
                del self.items[image_id]  # studied by the other size of SAM
                e = None
            if e is not None:
                self.items.move_to_end(image_id)
            return e

    def put(self, e: Entry) -> None:
        with self.lock:
            self.items[e.image_id] = e
            self.items.move_to_end(e.image_id)
            while len(self.items) > self.size:
                self.items.popitem(last=False)

    def to_cpu(self) -> None:
        with self.lock:
            for e in self.items.values():
                e.embeddings = [t.to("cpu") for t in e.embeddings]


cache = EmbeddingCache(CACHE_SIZE)


def image_id_for(data: bytes) -> str:
    return hashlib.sha1(data).hexdigest()[:20]


# ------------------------------------------------------------------------------------------------
# Prepare
# ------------------------------------------------------------------------------------------------
def prepare(image: Image.Image, image_id: str) -> Entry:
    e = cache.get(image_id)
    if e is not None:
        return e
    W, H = image.size
    with manager.use(sam2, work_gb=1.2) as on_gpu:
        dev = device() if on_gpu else torch.device("cpu")
        dtype = _dtype() if on_gpu else torch.float32
        inputs = sam2.processor(images=image, return_tensors="pt")
        pv = inputs["pixel_values"].to(dev, dtype)
        emb = sam2.model.get_image_embeddings(pv)
        emb = [t.detach() for t in emb]
    s = min(1.0, 1333.0 / max(W, H))
    small = image if s >= 1.0 else image.resize((max(1, round(W * s)), max(1, round(H * s))), Image.BILINEAR)
    e = Entry(image_id=image_id, width=W, height=H, embeddings=emb, small=small, small_scale=s, model=sam2.key or "")
    cache.put(e)
    return e


# ------------------------------------------------------------------------------------------------
# Mask post-processing
# ------------------------------------------------------------------------------------------------
def _to_full(low_res: torch.Tensor, H: int, W: int) -> torch.Tensor:
    """(N, h, w) low-res logits -> (N, H, W) logits (float32, on the same device)."""
    return F.interpolate(low_res[:, None].float(), size=(H, W), mode="bilinear", align_corners=False)[:, 0]


def _masks_to_u8(logits_full: torch.Tensor, keep_points=None, clean: bool = True) -> list[np.ndarray]:
    """Full-res logits (N, H, W) -> anti-aliased, cleaned uint8 masks (all maths on the logits' device)."""
    out = []
    for i in range(logits_full.shape[0]):
        a = maskops.soft_threshold(logits_full[i], 0.0, 3.0)
        if clean:
            a = maskops.clean_alpha(a, keep_points)
        out.append(maskops.to_u8(a))
    return out


# ------------------------------------------------------------------------------------------------
# SAM 2.1 decoding
# ------------------------------------------------------------------------------------------------
def _sam2_decode(e: Entry, points, labels, box, multimask: bool):
    """Returns (logits (N, h, w) low-res on device, scores list[float]) sorted best first."""
    kw = {}
    if points:
        kw["input_points"] = [[[list(map(float, p)) for p in points]]]
        kw["input_labels"] = [[[int(v) for v in labels]]]
    if box is not None:
        kw["input_boxes"] = [[list(map(float, box))]]
    with manager.use(sam2, work_gb=0.3) as on_gpu:
        if e.model != sam2.key:  # the model was loaded again in the other size since the photo was studied
            raise KeyError(e.image_id)
        dev = device() if on_gpu else torch.device("cpu")
        dtype = _dtype() if on_gpu else torch.float32
        inputs = sam2.processor(original_sizes=[[e.height, e.width]], return_tensors="pt", **kw)
        args = {}
        for k in ("input_points", "input_labels", "input_boxes"):
            if k in inputs:
                v = inputs[k].to(dev)
                args[k] = v.to(dtype) if v.is_floating_point() else v
        emb = [t.to(dev, dtype) for t in e.embeddings]
        out = sam2.model(image_embeddings=emb, multimask_output=multimask, **args)
        logits = out.pred_masks[0, 0].float()  # (n, 256, 256)
        scores = out.iou_scores[0, 0].float()
        order = torch.argsort(scores, descending=True)
        return logits[order], [float(s) for s in scores[order].cpu()]


# ------------------------------------------------------------------------------------------------
# Text -> boxes
# ------------------------------------------------------------------------------------------------
def _phrases(text: str) -> str:
    parts = [p.strip().lower() for p in re.split(r"[.,;\n]|\band\b", text) if p.strip()]
    return " ".join(p + "." for p in parts[:8]) or text.strip().lower() + "."


def _nms(dets, iou_thr=0.6):
    dets = sorted(dets, key=lambda d: -d[1])
    keep = []
    for d in dets:
        bx = d[0]
        ok = True
        for k in keep:
            kb = k[0]
            ix = max(0.0, min(bx[2], kb[2]) - max(bx[0], kb[0]))
            iy = max(0.0, min(bx[3], kb[3]) - max(bx[1], kb[1]))
            inter = ix * iy
            ua = (bx[2] - bx[0]) * (bx[3] - bx[1]) + (kb[2] - kb[0]) * (kb[3] - kb[1]) - inter
            if ua > 0 and inter / ua > iou_thr:
                ok = False
                break
        if ok:
            keep.append(d)
    return keep


def detect_text(e: Entry, text: str, box_threshold: float = 0.3, text_threshold: float = 0.25):
    """Grounding DINO: text -> [(box_xyxy_fullres, score, label)] best first."""
    key = text.strip().lower()
    if key in e.detections:
        return e.detections[key]
    with manager.use(gdino, work_gb=1.0) as on_gpu:
        dev = device() if on_gpu else torch.device("cpu")
        inputs = gdino.processor(images=e.small, text=_phrases(text), return_tensors="pt").to(dev)
        out = gdino.model(**inputs)
        res = gdino.processor.post_process_grounded_object_detection(
            out,
            inputs.input_ids,
            threshold=box_threshold,
            text_threshold=text_threshold,
            target_sizes=[(e.small.height, e.small.width)],
        )[0]
    inv = 1.0 / e.small_scale
    dets = []
    # (not res.get("text_labels", res.get("labels")): the eager default reads the deprecated key -> FutureWarning)
    labels = res["text_labels"] if "text_labels" in res else res.get("labels", [])
    for b, s, lab in zip(res["boxes"].tolist(), res["scores"].tolist(), labels):
        b = [b[0] * inv, b[1] * inv, b[2] * inv, b[3] * inv]
        b = [max(0.0, min(e.width, b[0])), max(0.0, min(e.height, b[1])),
             max(0.0, min(e.width, b[2])), max(0.0, min(e.height, b[3]))]
        if b[2] - b[0] < 2 or b[3] - b[1] < 2:
            continue
        # drop "whole image" boxes when something smaller was found too (classic GDINO failure mode)
        dets.append((b, float(s), str(lab)))
    dets = _nms(dets)[:8]
    if len(dets) > 1:
        area = e.width * e.height
        dets = [d for d in dets if (d[0][2] - d[0][0]) * (d[0][3] - d[0][1]) < 0.97 * area] or dets
    e.detections[key] = dets
    return dets


def _sam3_text(e: Entry, image: Image.Image | None, text: str):
    """SAM 3 concept segmentation -> list of (mask_logits_full (H, W) tensor, score)."""
    if image is None:
        raise RuntimeError("SAM 3 needs the image; re-prepare it")
    with manager.use(sam3, work_gb=2.0) as on_gpu:
        dev = device() if on_gpu else torch.device("cpu")
        inputs = sam3.processor(images=image, text=text.strip(), return_tensors="pt").to(dev)
        if on_gpu:
            inputs["pixel_values"] = inputs["pixel_values"].to(_dtype())
        out = sam3.model(**inputs)
        res = sam3.processor.post_process_instance_segmentation(
            out, threshold=0.4, mask_threshold=0.5, target_sizes=inputs.get("original_sizes").tolist()
        )[0]
    masks = res["masks"]  # (N, H, W) bool
    scores = res["scores"].tolist()
    return [(masks[i].float() * 8.0 - 4.0, float(scores[i])) for i in range(len(scores))]


# ------------------------------------------------------------------------------------------------
# Public API
# ------------------------------------------------------------------------------------------------
_images: OrderedDict[str, Image.Image] = OrderedDict()  # full images, only kept when SAM 3 is in use


def warmup() -> None:
    """Runs one prepare + click on a synthetic image so CUDA kernels / cuDNN plans are ready for the user."""
    im = Image.new("RGB", (800, 600), (230, 230, 230))
    from PIL import ImageDraw

    ImageDraw.Draw(im).ellipse([250, 150, 550, 450], fill=(200, 30, 40))
    e = prepare(im, "__warmup__")
    segment("__warmup__", points=[[400, 300]], labels=[1])
    with cache.lock:
        cache.items.pop(e.image_id, None)


def text_backend() -> str:
    if hub.is_downloaded("sam3"):
        return "sam3"
    if hub.is_downloaded("gdino"):
        return "gdino"
    return "none"


def remember_image(image_id: str, image: Image.Image) -> None:
    if text_backend() != "sam3":
        return
    _images[image_id] = image
    _images.move_to_end(image_id)
    while len(_images) > 4:
        _images.popitem(last=False)


def segment(image_id: str, points=None, labels=None, box=None, text: str | None = None,
            multimask: bool | None = None, clean: bool = True) -> dict:
    e = cache.get(image_id)
    if e is None:
        raise KeyError(image_id)
    points = [list(map(float, p[:2])) for p in (points or [])]
    labels = list(labels or [1] * len(points))
    if len(labels) != len(points):
        raise ValueError("points and labels must have the same length")
    pos_pts = [(int(round(p[0])), int(round(p[1]))) for p, lb in zip(points, labels) if lb == 1]
    t0 = time.time()

    if text and text.strip():
        return _segment_text(e, text, points, labels, box, pos_pts, clean, t0)

    if not points and box is None:
        raise ValueError("need points, a box or text")
    if multimask is None:
        multimask = len(points) <= 1 and box is None
    logits, scores = _sam2_decode(e, points, labels, box, multimask)
    full = _to_full(logits, e.height, e.width)
    masks = _masks_to_u8(full, pos_pts, clean)
    return {"masks": masks, "scores": scores, "ms": round((time.time() - t0) * 1000), "union": False}


def _segment_text(e: Entry, text, points, labels, box, pos_pts, clean, t0) -> dict:
    backend = text_backend()
    if backend == "sam3":
        try:
            inst = _sam3_text(e, _images.get(e.image_id), text)
            if box is not None:
                inst = [(m, s) for (m, s) in inst if _overlaps_mask(m, box)]
            res = _combine(e, [m for m, _ in inst], [s for _, s in inst], pos_pts, clean, t0, backend)
            res.pop("order", None)
            return res
        except Exception as ex:  # noqa: BLE001
            log.warning("SAM 3 text segmentation failed (%s); falling back to Grounding DINO", ex)
            backend = "gdino"
    if backend != "gdino" or not hub.is_downloaded("gdino"):
        raise hub.Unavailable("text prompts need Grounding DINO or SAM 3 (run backend\\download_models.py)")
    dets = detect_text(e, text)
    if box is not None:
        dets = [d for d in dets if _box_iou_or_inside(d[0], box)]
    if not dets:
        return {"masks": [], "scores": [], "boxes": [], "labels": [], "ms": round((time.time() - t0) * 1000),
                "backend": backend, "union": False, "instances": 0}
    full_list, scores = [], []
    for b, s, _lab in dets:
        # points inside this box refine it (positive and negative)
        pp, pl = [], []
        for p, lb in zip(points, labels):
            if b[0] - 4 <= p[0] <= b[2] + 4 and b[1] - 4 <= p[1] <= b[3] + 4:
                pp.append(p)
                pl.append(lb)
        logits, sc = _sam2_decode(e, pp, pl, b, multimask=False)
        full_list.append(_to_full(logits[:1], e.height, e.width)[0])
        scores.append(float(s) * 0.5 + float(sc[0]) * 0.5)
    res = _combine(e, full_list, scores, pos_pts, clean, t0, backend)
    order = res.pop("order", list(range(len(dets))))  # instance masks are sorted by score: same order here
    res["boxes"] = [[round(v, 1) for v in dets[i][0]] for i in order]
    res["labels"] = [dets[i][2] for i in order]
    return res


def _combine(e: Entry, logits_list, scores, pos_pts, clean, t0, backend) -> dict:
    """masks[0] = union of all instances (what "cut out the dogs" means); then each instance, best first.
    `union` tells whether masks[0] is that union (more than one instance), `instances` how many follow."""
    if not logits_list:
        return {"masks": [], "scores": [], "ms": round((time.time() - t0) * 1000), "backend": backend,
                "union": False, "instances": 0}
    order = sorted(range(len(scores)), key=lambda i: -scores[i])
    stack = torch.stack([logits_list[i] for i in order])
    sc = [scores[i] for i in order]
    many = len(order) > 1
    if many:
        union = stack.max(dim=0, keepdim=True).values
        stack = torch.cat([union, stack])
        sc = [max(sc)] + sc
    masks = _masks_to_u8(stack, pos_pts, clean)
    return {"masks": masks, "scores": sc, "ms": round((time.time() - t0) * 1000), "backend": backend,
            "union": many, "instances": len(order), "order": order}


def _box_iou_or_inside(b, box) -> bool:
    ix = max(0.0, min(b[2], box[2]) - max(b[0], box[0]))
    iy = max(0.0, min(b[3], box[3]) - max(b[1], box[1]))
    inter = ix * iy
    a = max(1e-6, (b[2] - b[0]) * (b[3] - b[1]))
    return inter / a > 0.5


def _overlaps_mask(m: torch.Tensor, box) -> bool:
    x0, y0, x1, y1 = [int(round(v)) for v in box]
    sub = m[max(0, y0):max(0, y1), max(0, x0):max(0, x1)]
    tot = (m > 0).sum().item()
    return tot > 0 and (sub > 0).sum().item() / tot > 0.5
