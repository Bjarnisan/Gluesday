"""A finished photo of a card, drawn once more by FLUX.2 [klein], so that it looks more like a photograph.

Two ways (both from tries on rendered cards):
  alone    the start latent is the picture itself with `noise` of noise on it. The model does not see the original.
           0.35-0.5: real paper and light, the card stays the same; 0.7 begins to alter small things, 0.85 invents pieces.
  example  the same start, and the picture is given as a reference as well. Up to about 0.87 hardly anything happens,
           0.93-0.95 is a good middle, above that glue smears grow and small colours can be lost.

The picture is redrawn at up to 1.8 megapixels (WORK_PIXELS), which fits on a 10 GB card. The app brings the fine detail back and puts photo pieces back as they were (app/src/raytrace/photo/redraw/).
"""
from __future__ import annotations

import logging
import math
import random
import time

from PIL import Image

from . import generate as gen
from . import hub

log = logging.getLogger("ccc.redraw")

WAYS = ("alone", "example")
NOISE_MIN, NOISE_MAX = 0.05, 0.98  # (1.0 throws the picture away: it has drawn a second sheet)
WORK_PIXELS = 1_770_000  # 1152 x 1536: 5.4 GB at the peak, about 8 s alone and 13 s with the example
SIDE_MIN, SIDE_MAX = 256, 1536
WORDS_MAX = 800
STEPS = 4

BASE = ("Turn this computer rendering into a real, unedited smartphone photograph of a handmade paper collage card. "
        "Real cut construction paper with visible fibres and slightly uneven scissor-cut edges, thin real shadows "
        "where the paper lifts.")
KEEP = (" Keep the card exactly the same: the same pieces in the same places with the same shapes and colours, the "
        "same tape, the same writing, the same framing and camera angle. Add nothing and remove nothing.")
SCENE = "The card lies on a table."  # (when the app says nothing about light and table)


def work_size(width: int, height: int, pixels: int | None = None) -> tuple[int, int]:
    """The size to redraw at: the picture's own shape, at most `pixels`, never larger than the picture (but for the
    rounding), sides in steps of 16 and within SIDE_MIN..SIDE_MAX."""
    pixels = pixels or WORK_PIXELS
    k = min(1.0, math.sqrt(pixels / max(1, width * height)), SIDE_MAX / max(width, height))
    k = max(k, SIDE_MIN / max(1, min(width, height)))
    w, h = (min(SIDE_MAX, max(SIDE_MIN, int(round(v * k / 16)) * 16)) for v in (width, height))
    return w, h


def prompt_for(words: str) -> str:
    """`words`: what the app says about the scene (light, table, what is written on the card)."""
    said = " ".join(words.split())[:WORDS_MAX].strip()
    return f"{BASE} {said or SCENE}{KEEP}"


def check(how: str, noise: float, words: str) -> None:
    if how not in WAYS:
        raise ValueError("how must be 'alone' or 'example'")
    if not (math.isfinite(noise) and NOISE_MIN <= noise <= NOISE_MAX):
        raise ValueError(f"noise must be between {NOISE_MIN} and {NOISE_MAX}")
    if len(words) > WORDS_MAX:
        raise ValueError(f"words: at most {WORDS_MAX} characters")


def _paint(src: Image.Image, how: str, noise: float, seed: int, prompt: str) -> Image.Image:
    """The model itself. `src` has the work size already; the caller holds the model on the graphics card."""
    import numpy as np
    import torch
    from diffusers.pipelines.flux2.pipeline_flux2_klein import compute_empirical_mu

    q = gen.quality
    pipe, vae = q.pipe, q.pipe.vae
    w, h = src.size
    embeds = q.encode(prompt)
    g = torch.Generator("cuda").manual_seed(seed)
    tiling = vae.use_tiling
    vae.enable_tiling()
    try:
        with torch.no_grad():
            im = pipe.image_processor.preprocess(src, height=h, width=w).to("cuda", vae.dtype)
            z = pipe._encode_vae_image(image=im, generator=g).float()
        # start the schedule at `noise`: the pipeline shifts the sigmas it is given by the picture's size, so the
        # shift is undone here
        shift = math.exp(compute_empirical_mu(image_seq_len=z.shape[2] * z.shape[3], num_steps=STEPS))
        sigmas = [1 / (1 + shift * (1 / s - 1)) for s in np.linspace(noise, noise / STEPS, STEPS)]
        start = torch.randn(z.shape, generator=g, device="cuda")
        latents = ((1 - noise) * z + noise * start).to(torch.bfloat16)
        lat = pipe(image=src if how == "example" else None, prompt_embeds=embeds, width=w, height=h,
                   num_inference_steps=STEPS, guidance_scale=1.0, generator=g, latents=latents, sigmas=sigmas,
                   output_type="latent").images
        with torch.no_grad():
            out = vae.tiled_decode(lat.to(vae.dtype), return_dict=False)[0]
    finally:
        vae.use_tiling = tiling
    return gen._to_pil(out[0])


def redraw(picture: Image.Image, how: str, noise: float, seed: int | None = None, words: str = "") -> dict:
    """-> {"pil": the new picture at the work size, "seed", "width", "height", "seconds"}."""
    check(how, noise, words)
    if not gen.available("quality"):
        raise hub.Unavailable("Making a photo more real needs the picture generator (FLUX.2 klein) and a graphics "
                              "card. It is not installed here: backend\\.venv\\Scripts\\python.exe "
                              "backend\\download_models.py")
    if seed is None or seed < 0:
        seed = random.randint(0, 2**31 - 2)
    w, h = work_size(*picture.size)
    src = picture.convert("RGB")
    if src.size != (w, h):
        src = src.resize((w, h), Image.LANCZOS)
    t0 = time.time()
    with gen.turn():
        with gen.manager.use(gen.quality, work_gb=3.0) as on_gpu:
            if not on_gpu:
                raise hub.Unavailable("making a photo more real needs a graphics card (CUDA)")
            out = _paint(src, how, noise, seed, prompt_for(words))
            gen.free_cache()
    seconds = round(time.time() - t0, 2)
    log.info("redraw %s %.2f %dx%d seed %d: %.1f s", how, noise, w, h, seed, seconds)
    return {"pil": out, "seed": seed, "width": w, "height": h, "seconds": seconds}
