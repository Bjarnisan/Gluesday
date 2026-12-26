"""The photo behind the pieces that were taken out of it, painted by FLUX.2 [klein]: what was behind the people and things
goes on, so a piece that is glued a little beside its place has background next to it and not the same face once more.

The model has no way to fill in a part of a picture by itself, and three were tried on 26 Dec 2026: closing the holes with a
blur and starting from noise in them gave fog; "remove every person" took away people that were not to go. What works: the
pieces are painted over in one loud colour, and the model is asked to take that colour away. It then draws the whole picture
anew, and finishes what is half hidden (a child behind another gets her other arm). Only the holes are taken from its picture;
its colours there are brought back to the photo's by what the two have in common around them (_colours_of).
"""
from __future__ import annotations

import logging
import random
import time

import cv2
import numpy as np
from PIL import Image

from . import generate as gen
from .redraw import work_size

log = logging.getLogger("ccc.fill")

#: The size it is painted at (only the holes are used, and a card shows them beside pieces) and the steps: 2.4 s on an RTX 3080,
#: and as good as 1 MP in 4 steps (7.7 s). SDXL-Lightning (2.2 s) knows nothing of the photo and leaves the outlines.
PIXELS = 600_000
STEPS = 2
#: The hole is so much larger than the piece, as a share of the long side: hair, a soft edge and the shadow go too.
GROW = 0.012
#: A bit of photo that is left between pieces and smaller than this share of it goes too.
SLIVER = 0.0015
#: The edge of the hole fades over so much of the long side.
FADE = 0.004
#: The colour that says "this must go", and where the two pictures differ by more than this (of 255) they do not show the same.
MARK, SAME = (255, 0, 255), 100.0
PROMPT = ("Remove the magenta shapes from this photograph and show the background that is behind them. The background simply "
          "continues there. Keep everything else in the photograph exactly as it is.")


def _spread(v: np.ndarray, known: np.ndarray) -> np.ndarray:
    """`v` (h, w, c) where `known` (0..1) says so, and everywhere else what is round there: smaller and smaller pictures of
    what is known, and back up."""
    levels = [(v.astype(np.float32) * known[..., None], known.astype(np.float32))]
    while min(levels[-1][1].shape) > 2 and levels[-1][1].min() < 0.99:
        c, k = levels[-1]
        size = (max(1, (c.shape[1] + 1) // 2), max(1, (c.shape[0] + 1) // 2))
        levels.append((cv2.resize(c, size, interpolation=cv2.INTER_AREA).reshape(size[1], size[0], -1), cv2.resize(k, size, interpolation=cv2.INTER_AREA)))
    c, k = levels[-1]
    full = c / np.maximum(k, 1e-6)[..., None]
    for c, k in reversed(levels[:-1]):
        up = cv2.resize(full, (c.shape[1], c.shape[0]), interpolation=cv2.INTER_LINEAR).reshape(c.shape)
        full = c + up * (1 - np.minimum(k, 1))[..., None]
    return full


def grown(mask: np.ndarray) -> np.ndarray:
    """The hole for these pieces: bool, a little larger than they are, and without the slivers of photo left between them."""
    r = max(2, round(GROW * max(mask.shape)))
    hole = cv2.dilate((mask > 100).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
    n, label, stats, _ = cv2.connectedComponentsWithStats(1 - hole, connectivity=4)
    small = np.zeros(n, bool)
    small[1:] = stats[1:, cv2.CC_STAT_AREA] < SLIVER * hole.size
    return (hole > 0) | small[label]


def _colours_of(painted: np.ndarray, photo: np.ndarray, hole: np.ndarray) -> np.ndarray:
    """The painted picture with the photo's colours: how the two differ where they show the same, evenly spread, is taken off it."""
    d = photo.astype(np.float32) - painted.astype(np.float32)
    known = ((np.abs(cv2.blur(d, (5, 5))).max(-1) < SAME) & ~hole).astype(np.float32)
    if known.mean() < 0.02:
        return painted
    r = max(3, round(0.006 * max(hole.shape)))
    return np.clip(painted + cv2.GaussianBlur(_spread(d, known), (0, 0), r), 0, 255)


def join(photo: np.ndarray, painted: np.ndarray, hole: np.ndarray) -> np.ndarray:
    """The photo, and in its holes the painted picture (the same size): outside the holes nothing changes at all."""
    k = max(1, round(FADE * max(hole.shape)))
    a = cv2.blur(cv2.erode(hole.astype(np.float32), np.ones((k + 1, k + 1), np.uint8), borderValue=1), (k + 1, k + 1))[..., None]
    full = _colours_of(painted, photo, hole)
    return np.where(hole[..., None], photo * (1 - a) + full * a, photo).clip(0, 255).round().astype(np.uint8)


def _paint(marked: Image.Image, seed: int, steps: int) -> Image.Image:
    """The model itself: the photo with what must go painted over -> the photo without it."""
    import torch

    q = gen.quality
    vae = q.pipe.vae
    embeds = q.encode(PROMPT, keep=True)
    tiling = vae.use_tiling
    vae.enable_tiling()
    try:
        lat = q.pipe(image=marked, prompt_embeds=embeds, width=marked.width, height=marked.height, num_inference_steps=steps,
                     guidance_scale=1.0, generator=torch.Generator("cuda").manual_seed(seed), output_type="latent").images
        with torch.no_grad():
            out = vae.tiled_decode(lat.to(vae.dtype), return_dict=False)[0]
    finally:
        vae.use_tiling = tiling
    return gen._to_pil(out[0])


def can() -> bool:
    """Whether this computer can paint what was behind (else it is closed softly)."""
    return gen.available("quality")


def fill(picture: Image.Image, mask: np.ndarray, seed: int | None = None) -> dict:
    """mask: uint8, the size of the picture, 255 where pieces are taken out. -> {"pil": the photo, whole, at its own size,
    "seed", "seconds"}. Outside the holes it is the photo, dot for dot. Without a graphics card or the generator the holes are
    closed with the colours round them: nearly all of it is covered by the pieces again."""
    if mask.shape != (picture.height, picture.width):
        raise ValueError("the mask must have the size of the picture")
    if seed is None or seed < 0:
        seed = random.randint(0, 2**31 - 2)
    photo = picture.convert("RGB")
    hole = grown(mask)
    if not hole.any() or hole.mean() > 0.97:  # (nothing to do, or nothing left to go by)
        return {"pil": photo, "seed": seed, "seconds": 0.0}
    t0 = time.time()
    w, h = work_size(*photo.size, PIXELS)
    small = np.array(photo.resize((w, h), Image.LANCZOS))
    small[cv2.resize(hole.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA) > 0.3] = MARK
    out = None
    if can():
        with gen.turn():
            with gen.manager.use(gen.quality, work_gb=3.0) as on_gpu:
                if on_gpu:
                    out = _paint(Image.fromarray(small), seed, STEPS)
                    gen.free_cache()
    if out is None:
        known = 1 - cv2.resize(hole.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA)
        out = Image.fromarray(np.clip(_spread(small.astype(np.float32), np.where(known > 0.7, 1.0, 0.0)), 0, 255).astype(np.uint8))
    done = join(np.asarray(photo), np.asarray(out.resize(photo.size, Image.LANCZOS)), hole)
    seconds = round(time.time() - t0, 2)
    log.info("fill %dx%d, %.0f %% of the photo, seed %d: %.1f s", w, h, 100 * float(hole.mean()), seed, seconds)
    return {"pil": Image.fromarray(done), "seed": seed, "seconds": seconds}
