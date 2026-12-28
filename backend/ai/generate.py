"""Local image generation for extra card assets.

fast    : SDXL-Lightning 4-step UNet (ByteDance, OpenRAIL++) on SDXL base 1.0 text encoders + VAE.
          ~1-1.5 s per 1024 px image on an RTX 3080. VAE runs in bfloat16 (the stock SDXL VAE overflows in fp16).
quality : FLUX.2 [klein] 4B (Black Forest Labs, Apache-2.0), 4-step distilled. Much better prompt following.
          Transformer weights stored as fp8 (layerwise casting, computed in bf16) so it fits next to the rest;
          the Qwen3 text encoder is truncated to the layers FLUX.2 actually reads (hidden states 9/18/27) and is
          only moved to the GPU while encoding a new prompt (prompt embeddings are cached).

Prompt templating: with cutout=True the subject is asked to be isolated on plain white so it can be cut out;
the result is then matted with BiRefNet to produce the mask. The short "isolated on a plain white background"
phrase goes right after the subject (inside the first 77-token CLIP window, which also feeds SDXL's pooled
embedding), the longer rest of the template goes last. In fast mode the start latent is additionally biased
towards white along the picture's border only (see SdxlLightning._isolating_latents), because SDXL-Lightning
largely ignores the prompt's "on white" part. SDXL prompts longer than one CLIP window are encoded in chunks
instead of being truncated.

The request may give the prompt as parts (subject / style / extra) so the template can be placed between
them; a plain `prompt` still works.
"""
from __future__ import annotations

import contextlib
import gc
import hashlib
import itertools
import logging
import os
import random
import re
import threading
import time
from collections import OrderedDict
from pathlib import Path

import numpy as np
import torch
from PIL import Image

from . import hub, npu_words
from .config import MODELS, MODELS_DIR
from .offload import Shadow
from .vram import Managed, build_lock, cuda_ok, manager

log = logging.getLogger("ccc.generate")

# SDXL: short phrase right after the subject (first CLIP window) + the rest at the end
CUTOUT_EARLY = "isolated on a plain white background"
# Positive words only: CLIP has no negation, "no frame, no border, no scenery" adds frames, borders and scenery
# (and SDXL-Lightning runs without CFG, so the negative prompt can't take them out again).
CUTOUT_LATE = "the entire subject fully visible and centered with generous empty white margin on all sides"
CUTOUT_LATE_NEG = ("the whole subject fully visible and centered, empty white space around it, "
                   "no background scenery, no cast shadow, no frame, no border, no text")  # prompt lab only
# previous template (suffix only), kept for the prompt lab's before/after comparison
CUTOUT_SUFFIX = (
    "isolated subject on a plain pure white background, the entire subject fully visible and centered "
    "with generous empty white margin on all sides, no cast shadow, no floor, no frame, no text"
)
CUTOUT_SUFFIX_FLUX = (
    "The subject is shown on its own, isolated on a plain, pure white background, entirely visible and "
    "centered with generous empty white space around it on all sides. No cast shadow, no floor, no frame, no text."
)
# White start-latent bias in fast mode (see SdxlLightning._isolating_latents): strength and shape.
# Prompt lab (backend/tests/prompt_lab.py, fast mode, 7 Christmas subjects x styles; numbers in
# backend/README.md "Generator prompt lab"):
#  - without the bias SDXL-Lightning almost never leaves a white border (clean border 0 %, backdrop 97 %);
#  - a border-only field (the suspected cure for round "medallion" backdrops) made it worse: SDXL paints a
#    rectangular card / panel inside the lifted frame (medallion-or-panel 57-71 % vs 17 % for the bowl);
#  - squircle / corner fields and 0.04-0.08 strengths are all within noise of the bowl at 0.06;
#  - negated words in the prompt ("no frame, no border, no scenery") ADD frames and scenery (CLIP has no
#    negation, and Lightning runs without CFG so the negative prompt can't remove them).
# The round backdrops that remain come from the style words (vintage / victorian / watercolour: 20-43 %
# vs 3 % for no style / cartoon), not from the bias shape.
WHITE_BIAS = 0.06
BIAS_SHAPE = "bowl"
BORDER_WIDTH = 0.4     # border field: 1 at the frame, 0 from this fraction of the half-side inwards
# Generators are parked in RAM (free: CPU shadow copy) after this many idle seconds, so the 4-5 GB they hold
# go back to the browser; the next generation moves them in again (~1 s).
GEN_IDLE_S = float(os.environ.get("CCC_GEN_IDLE_S", "120"))
CLIP_CHUNK = 75        # CLIP text tokens per 77-token window (BOS + 75 + EOS)
CLIP_MAX_CHUNKS = 4    # long prompts: up to 300 tokens are encoded (A1111-style chunk concatenation)
_STYLE_WORDS = re.compile(
    r"\b(photo|photograph|illustration|drawing|painting|painted|watercolou?r|vintage|retro|sketch|cartoon|"
    r"render|3d|print|engraving|lithograph|etching|woodcut|clipart|clip art|poster|collage|scrap|pixel|anime|"
    r"comic|crayon|pencil|ink|gouache|oil|linocut|felt|craft)\b",
    re.I,
)


def _join(*parts: str | None, sep: str = ", ") -> str:
    return sep.join(p.strip().strip(",").strip() for p in parts if p and p.strip().strip(","))


def build_prompt(prompt: str, cutout: bool, flux: bool, subject: str | None = None, style: str | None = None,
                 extra: str | None = None, template: str = "early") -> str:
    """Final prompt. `subject`/`style`/`extra` (optional parts) let the cut-out phrase sit right after the
    subject; without them the whole `prompt` counts as the subject. template='suffix' = the old layout."""
    if subject and subject.strip():
        subj, sty, ext = subject.strip().rstrip("."), (style or "").strip(), (extra or "").strip()
    else:
        subj, sty, ext = prompt.strip().rstrip("."), "", ""
    if not cutout:
        return _join(subj, sty, ext) if subject else prompt.strip()
    if not _STYLE_WORDS.search(_join(subj, sty)):
        if flux:
            subj = "A high quality studio photograph of " + subj
        else:
            sty = _join(sty, "high quality studio photograph")
    if flux:  # FLUX reads 512 tokens and follows sentences: style first, template sentence at the end
        return _join(_join(subj, sty, ext) + ".", CUTOUT_SUFFIX_FLUX, sep=" ")
    if template == "suffix":
        return _join(subj, sty, ext, CUTOUT_SUFFIX)
    if template == "suffix_pos":  # prompt lab: old position, positive words only
        return _join(subj, sty, ext, "isolated subject on a plain pure white background", CUTOUT_LATE)
    late = CUTOUT_LATE_NEG if template == "early_neg" else CUTOUT_LATE
    if template == "early_short":
        late = ""
    # A long subject (typed by hand, or a whole free-form prompt) would push the phrase out of the first
    # 77-token window (~45-50 words; also what SDXL pools): then it goes first.
    if len(subj.split()) > 30:
        return _join(CUTOUT_EARLY + ":", subj, sty, ext, late).replace(":,", ":")
    return _join(subj, CUTOUT_EARLY, sty, ext, late)


class _PromptCache:
    def __init__(self, size: int = 16) -> None:
        self.size = size
        self.d: OrderedDict = OrderedDict()

    def get(self, k):
        v = self.d.get(k)
        if v is not None:
            self.d.move_to_end(k)
        return v

    def put(self, k, v) -> None:
        self.d[k] = v
        self.d.move_to_end(k)
        while len(self.d) > self.size:
            self.d.popitem(last=False)


def _to_pil(img: torch.Tensor) -> Image.Image:
    """(3, H, W) in [-1, 1] -> PIL RGB."""
    a = ((img.float() / 2 + 0.5).clamp(0, 1) * 255.0).round().to(torch.uint8).permute(1, 2, 0).cpu().numpy()
    return Image.fromarray(a, "RGB")


# ------------------------------------------------------------------------------------------------
# fast: SDXL-Lightning
# ------------------------------------------------------------------------------------------------
class SdxlLightning(Managed):
    """UNet + VAE stay on the GPU while active (5.3 GB); the two CLIP text encoders (1.6 GB) only visit the
    GPU to encode a prompt that is not in the prompt cache."""

    name = "sdxl_lightning"
    title = "SDXL-Lightning 4-step (ByteDance, OpenRAIL++) on SDXL 1.0"
    priority = 20
    shadowed = True
    weights_gb = 5.3
    ram_gb = 7.0
    idle_park_s = GEN_IDLE_S

    def __init__(self) -> None:
        super().__init__()
        self.pipe = None
        self.prompts = _PromptCache()
        self.sh: dict[str, Shadow] = {}
        self._white: torch.Tensor | None = None

    def _load(self) -> None:
        from accelerate import init_empty_weights
        from diffusers import EulerDiscreteScheduler, StableDiffusionXLPipeline, UNet2DConditionModel
        from safetensors.torch import load_file

        base = hub.model_path("sdxl_base")
        light = hub.model_path("sdxl_lightning")
        cfg = UNet2DConditionModel.load_config(str(base), subfolder="unet")
        with init_empty_weights():
            unet = UNet2DConditionModel.from_config(cfg)
        unet.load_state_dict(load_file(str(light / "sdxl_lightning_4step_unet.safetensors")), assign=True)
        unet = unet.to(torch.float16).eval()
        pipe = StableDiffusionXLPipeline.from_pretrained(
            str(base), unet=unet, dtype=torch.float16, variant="fp16", use_safetensors=True
        )
        pipe.vae.to(torch.bfloat16)  # stock SDXL VAE produces NaNs in fp16; bf16 has the range and is fast
        pipe.vae.tile_latent_min_size = 64
        pipe.vae.tile_sample_min_size = 512
        pipe.scheduler = EulerDiscreteScheduler.from_config(pipe.scheduler.config, timestep_spacing="trailing")
        pipe.set_progress_bar_config(disable=True)
        self.sh = {k: Shadow(getattr(pipe, k)) for k in ("unet", "vae", "text_encoder", "text_encoder_2")}
        self.pipe = pipe

    def _to(self, dev: torch.device) -> None:
        self.sh["unet"].to(dev)
        self.sh["vae"].to(dev)
        if dev.type == "cpu":
            self.sh["text_encoder"].to(dev)
            self.sh["text_encoder_2"].to(dev)

    def _unload(self) -> None:
        self.pipe = None
        self.sh = {}
        self.prompts = _PromptCache()
        self._white = None

    def encode(self, prompt: str):
        hit = self.prompts.get(prompt)
        if hit is not None:
            return [t.to("cuda") for t in hit]
        te_gb = self.sh["text_encoder"].gb + self.sh["text_encoder_2"].gb
        manager.make_room_wait(te_gb + 0.3, self)
        self.sh["text_encoder"].to("cuda")
        self.sh["text_encoder_2"].to("cuda")
        try:
            ids = self.pipe.tokenizer(prompt, add_special_tokens=False, truncation=False).input_ids
            if len(ids) <= CLIP_CHUNK:
                pe, _, ppe, _ = self.pipe.encode_prompt(
                    prompt, device="cuda", num_images_per_prompt=1, do_classifier_free_guidance=False
                )
            else:
                pe, ppe = self._encode_long(ids)
        finally:
            self.sh["text_encoder"].to("cpu")
            self.sh["text_encoder_2"].to("cpu")
        self.prompts.put(prompt, (pe.cpu(), ppe.cpu()))
        return [pe, ppe]

    def _encode_long(self, ids: list[int]):
        """Prompts longer than one CLIP window (77 tokens) would silently lose their end - with the frontend's
        subject + style phrase + our cut-out template that is the style or the template. Instead: split into
        75-token chunks, wrap each in BOS/EOS, encode separately and concatenate along the sequence axis (the
        UNet's cross-attention takes any length); the pooled embedding comes from the first chunk."""
        if len(ids) > CLIP_CHUNK * CLIP_MAX_CHUNKS:
            log.info("prompt has %d CLIP tokens; using the first %d", len(ids), CLIP_CHUNK * CLIP_MAX_CHUNKS)
        chunks = [ids[i:i + CLIP_CHUNK] for i in range(0, len(ids), CLIP_CHUNK)][:CLIP_MAX_CHUNKS]
        parts, pooled = [], None
        for k, (tok, enc) in enumerate(((self.pipe.tokenizer, self.pipe.text_encoder),
                                        (self.pipe.tokenizer_2, self.pipe.text_encoder_2))):
            pad = tok.pad_token_id if tok.pad_token_id is not None else tok.eos_token_id
            embs = []
            for ci, ch in enumerate(chunks):
                row = [tok.bos_token_id] + ch + [tok.eos_token_id]
                row += [pad] * (CLIP_CHUNK + 2 - len(row))
                out = enc(torch.tensor([row], device="cuda"), output_hidden_states=True)
                if k == 1 and ci == 0:
                    pooled = out[0]  # CLIPTextModelWithProjection: text_embeds
                embs.append(out.hidden_states[-2])
            parts.append(torch.cat(embs, dim=1))
        unet_dtype = self.pipe.unet.dtype
        return torch.cat(parts, dim=-1).to(unet_dtype), pooled.to(unet_dtype)

    def _white_latent(self) -> torch.Tensor:
        """Per-channel SDXL latent of a plain white image, shape (1, 4, 1, 1)."""
        if self._white is None:
            vae = self.pipe.vae
            white = torch.ones(1, 3, 256, 256, device="cuda", dtype=vae.dtype)
            wl = vae.encode(white).latent_dist.mean * vae.config.scaling_factor
            self._white = wl.float().mean((2, 3), keepdim=True)
        return self._white

    def _isolating_latents(self, width: int, height: int, g: torch.Generator, bias: float = WHITE_BIAS,
                           shape: str = BIAS_SHAPE, border_width: float = BORDER_WIDTH,
                           power: float = 2.0) -> torch.Tensor:
        """Start noise nudged towards white near the picture's border. SDXL-Lightning (guidance 0) largely
        ignores 'isolated on white' in the prompt (full scenes / grey studio backdrops), but the low frequencies
        of the start latent steer its composition strongly.

        shape 'border' (default): 1 at the frame, falling smoothly to 0 at BORDER_WIDTH of the side - the middle
        of the picture gets plain noise, so nothing round is suggested. 'bowl' (the previous field, r^2 from the
        centre) is round: SDXL tends to answer it with a round 'medallion' backdrop behind the subject (which
        the matting then keeps as part of the subject)."""
        h, w = height // 8, width // 8
        noise = torch.randn((1, 4, h, w), generator=g, device="cuda", dtype=torch.float32)
        if shape == "none" or bias <= 0:
            return noise.to(torch.float16)
        yy, xx = torch.meshgrid(torch.linspace(-1, 1, h, device="cuda"),
                                torch.linspace(-1, 1, w, device="cuda"), indexing="ij")
        if shape == "bowl":
            field = (xx ** 2 + yy ** 2).clamp(0, 1.5)
        elif shape == "squircle":  # like the bowl but with square iso-lines: max(|x|, |y|)^power
            field = torch.maximum(xx.abs(), yy.abs()) ** power
        elif shape == "corners":  # only the four corners
            field = ((xx.abs() * yy.abs()) ** (power / 2)).clamp(0, 1)
        else:  # "border": 1 at the frame, smoothly 0 from border_width (fraction of the half-side) inwards
            d = 1 - torch.maximum(xx.abs(), yy.abs())  # 0 at the frame, 1 in the middle
            t = (1 - d / max(1e-3, border_width)).clamp(0, 1)
            field = t * t * (3 - 2 * t)
        return (noise + bias * field[None, None] * self._white_latent()).to(torch.float16)

    def run(self, prompt: str, width: int, height: int, seed: int, steps: int = 4,
            isolate: bool = False, lab: dict | None = None) -> Image.Image:
        pe, ppe = self.encode(prompt)
        g = torch.Generator("cuda").manual_seed(seed)
        lab = lab or {}
        latents = (self._isolating_latents(width, height, g, float(lab.get("bias", WHITE_BIAS)),
                                           str(lab.get("shape", BIAS_SHAPE)),
                                           float(lab.get("width", BORDER_WIDTH)), float(lab.get("power", 2.0)))
                   if isolate else None)
        lat = self.pipe(
            prompt_embeds=pe, pooled_prompt_embeds=ppe, guidance_scale=0.0, num_inference_steps=4,
            width=width, height=height, generator=g, latents=latents, output_type="latent",
        ).images
        vae = self.pipe.vae
        z = lat.to(torch.bfloat16) / vae.config.scaling_factor
        # Always tiled (512 px tiles, 25 % overlap, visually identical): a full 1024 px decode needs ~2.6 GB of
        # activations; next to the resident UNet that pushes cuDNN onto slow fallback kernels / WDDM paging
        # (measured 6-10 s instead of 0.3 s). Tiled: ~0.7 s, ~0.5 GB.
        img = vae.tiled_decode(z, return_dict=False)[0]
        return _to_pil(img[0])


# ------------------------------------------------------------------------------------------------
# quality: FLUX.2 [klein] 4B
# ------------------------------------------------------------------------------------------------
TE_LAYERS_USED = (9, 18, 27)


class Flux2Klein(Managed):
    """Transformer (3.6 GB) and text encoder (3.4 GB) are both *stored* in fp8 e4m3 and computed in bf16
    (diffusers layerwise casting; prompt embeddings stay within cos 0.9997 of bf16, images indistinguishable).
    Transformer + VAE stay on the GPU while active; the text encoder only visits the GPU for prompts that are
    not in the prompt cache - layer by layer when VRAM is short (see encode()); if even that does not fit,
    the transformer is swapped out meanwhile (free, it has a CPU shadow copy).

    The text encoder is half of what is read from disk (8 of 16 GB). It is read only for a prompt nobody has the numbers of:
    those of a prompt that is always the same (`keep`) are kept in a small file beside the models."""

    name = "flux2_klein"
    builds_itself = True  # (reading it takes 10 to 20 s: the small models do not wait for that)
    title = "FLUX.2 [klein] 4B distilled (Black Forest Labs, Apache-2.0)"
    priority = 10
    shadowed = True
    weights_gb = 4.0
    ram_gb = 4.1  # (TEXT_GB more once the text encoder is there)
    TEXT_GB = 3.4
    idle_park_s = GEN_IDLE_S

    def __init__(self) -> None:
        super().__init__()
        self.pipe = None
        self.prompts = _PromptCache()
        self.sh: dict[str, Shadow] = {}
        self.te_rest: Shadow | None = None
        self.te_layers: list[Shadow] = []
        self._te_modules: list = []
        self._text_lock = threading.Lock()

    @staticmethod
    def _own(mod) -> None:
        """The few tensors left in bf16 (norms, embeddings) are views of the memory-mapped safetensors files and
        would keep the whole bf16 mappings (7+ GB) committed: give them their own storage."""
        for t in itertools.chain(mod.parameters(), mod.buffers()):
            if t.dtype != torch.float8_e4m3fn:
                t.data = t.data.clone()

    def _load(self) -> None:
        from diffusers import Flux2KleinPipeline

        path = hub.model_path("flux2_klein")
        with build_lock:
            pipe = Flux2KleinPipeline.from_pretrained(str(path), dtype=torch.bfloat16, use_safetensors=True, text_encoder=None)
        pipe.transformer.enable_layerwise_casting(storage_dtype=torch.float8_e4m3fn, compute_dtype=torch.bfloat16)
        self._own(pipe.transformer)
        pipe.vae.tile_latent_min_size = 64
        pipe.vae.tile_sample_min_size = 512
        pipe.set_progress_bar_config(disable=True)
        self.sh = {k: Shadow(getattr(pipe, k)) for k in ("transformer", "vae")}
        self.pipe = pipe
        gc.collect()

    def load_text(self) -> None:
        """Reads the text encoder too (about 10 s), if it is not there yet."""
        with self._text_lock:
            if self.te_rest is not None:
                return
            t0 = time.time()
            self._load_text()
            self.ram_gb = type(self).ram_gb + self.TEXT_GB
            log.info("loaded the text encoder of %s in %.1fs", self.name, time.time() - t0)
        with manager.lock:
            manager._trim_ram(keep=self)

    def _load_text(self) -> None:
        import transformers
        from diffusers.hooks import apply_layerwise_casting

        pipe, path = self.pipe, hub.model_path("flux2_klein")
        kind = getattr(transformers, type(pipe).load_config(str(path))["text_encoder"][1])
        with build_lock:
            te = kind.from_pretrained(str(path / "text_encoder"), dtype=torch.bfloat16, use_safetensors=True).eval()
        # FLUX.2 only reads hidden_states[9, 18, 27]: hidden_states[k] is the *input* of layer k, so layers
        # 0..27 are needed and layers 28+ (8 of 36) are dead weight -> drop them (-1.6 GB).
        keep = max(TE_LAYERS_USED) + 1
        inner = te.model if hasattr(te, "model") else te
        if hasattr(inner, "layers") and len(inner.layers) > keep:
            inner.layers = inner.layers[:keep]
            te.config.num_hidden_layers = keep
            if hasattr(inner.config, "num_hidden_layers"):
                inner.config.num_hidden_layers = keep
            if getattr(te.config, "layer_types", None):
                te.config.layer_types = te.config.layer_types[:keep]
        # embed_tokens is tied to lm_head (Embedding lookups cannot read fp8) and norms stay in bf16
        apply_layerwise_casting(te, storage_dtype=torch.float8_e4m3fn, compute_dtype=torch.bfloat16,
                                skip_modules_pattern=("embed_tokens", "norm", "lm_head"))
        self._own(te)
        # streamed through the GPU one decoder layer at a time (see encode()).
        layers = inner.layers
        prefix = "model.layers." if inner is not te else "layers."
        self.te_layers = [Shadow(layer) for layer in layers]
        self._te_modules = list(layers)
        pipe.text_encoder = te
        self.te_rest = Shadow(te, skip=(prefix,))      # embeddings (tied lm_head), final norm, rotary
        gc.collect()

    def _to(self, dev: torch.device) -> None:
        self.sh["transformer"].to(dev)
        self.sh["vae"].to(dev)
        if dev.type == "cpu" and self.te_rest is not None:
            self.te_rest.to(dev)
            for s in self.te_layers:
                s.to(dev)

    def _unload(self) -> None:
        self.pipe = None
        self.sh = {}
        self.te_rest = None
        self.te_layers = []
        self._te_modules = []
        self.ram_gb = type(self).ram_gb
        self.prompts = _PromptCache()

    @staticmethod
    def _kept(prompt: str) -> Path:
        key = hashlib.sha256(f"{MODELS['flux2_klein'].revision} {TE_LAYERS_USED} {prompt}".encode()).hexdigest()[:24]
        return MODELS_DIR / ".prompts" / f"{key}.safetensors"

    def knows(self, prompt: str) -> bool:
        """Whether this prompt needs no text encoder."""
        return self.prompts.get(prompt) is not None or self._kept(prompt).is_file()

    def _read_kept(self, prompt: str) -> torch.Tensor | None:
        from safetensors.torch import load_file

        f = self._kept(prompt)
        try:
            # (a copy: the file itself is not held open, so it can be written anew)
            pe = load_file(str(f))["embeds"].clone() if f.is_file() else None
            return pe if pe is not None and pe.ndim == 3 and pe.dtype == torch.bfloat16 and bool(pe.isfinite().all()) else None
        except Exception as e:  # noqa: BLE001  (a damaged file: made anew)
            log.warning("the kept prompt %s cannot be read: %s", f.name, e)
            return None

    def _keep(self, prompt: str, pe: torch.Tensor) -> None:
        from safetensors.torch import save_file

        f = self._kept(prompt)
        part = f.with_suffix(f".{os.getpid()}.part")
        try:
            f.parent.mkdir(parents=True, exist_ok=True)
            save_file({"embeds": pe.contiguous()}, str(part))
            os.replace(part, f)
        except OSError as e:  # (a full or read-only disk: it works without, only slower)
            log.warning("the prompt could not be kept: %s", e)
            with contextlib.suppress(OSError):
                part.unlink(missing_ok=True)

    def encode(self, prompt: str, keep: bool = False) -> torch.Tensor:
        """Prompt embeddings (cached; `keep`: on disk too, for a prompt that is always the same). The 3.6 GB text encoder is never on the GPU as a whole: the embedding
        table (0.8 GB) visits for the encode and the 28 decoder layers (~0.1 GB each in fp8) are copied in and
        dropped again one by one by forward hooks - the same 3.6 GB of PCIe traffic as moving it at once, but
        peak VRAM ~1.2 GB instead of ~3.9 GB, so nothing else (SAM, BiRefNet) has to be evicted for it."""
        hit = self.prompts.get(prompt)
        if hit is None and keep and (hit := self._read_kept(prompt)) is not None:
            self.prompts.put(prompt, hit)
        if hit is not None:
            return hit.to("cuda")
        self.load_text()
        whole = self.te_rest.gb + sum(s.gb for s in self.te_layers) + 0.6
        # whole encoder at once when it fits without evicting anything (0.6 s), else streamed (1.0 s)
        stream = manager.free_gb() < whole + manager.safety_gb
        need = (self.te_rest.gb + 2 * max(s.gb for s in self.te_layers) + 0.6) if stream else whole
        swapped = False
        if not manager.make_room_wait(need, self):
            self.sh["transformer"].to("cpu")  # free: weights are re-pointed at their RAM copy
            torch.cuda.empty_cache()
            swapped = True
        handles = []
        if stream:
            for mod, sh in zip(self._te_modules, self.te_layers):
                handles.append(mod.register_forward_pre_hook(lambda _m, _a, sh=sh: sh.to("cuda")))
                handles.append(mod.register_forward_hook(lambda _m, _a, _o, sh=sh: sh.to("cpu")))
        else:
            for s in self.te_layers:
                s.to("cuda")
        self.te_rest.to("cuda")
        try:
            pe = self.pipe._get_qwen3_prompt_embeds(
                text_encoder=self.pipe.text_encoder, tokenizer=self.pipe.tokenizer, prompt=prompt,
                dtype=torch.bfloat16, device=torch.device("cuda"), max_sequence_length=512,
                hidden_states_layers=TE_LAYERS_USED,
            )
        finally:
            for h in handles:
                h.remove()
            for s in self.te_layers:
                s.to("cpu")
            self.te_rest.to("cpu")
            if swapped:
                self.sh["transformer"].to("cuda")
        self.prompts.put(prompt, pe.cpu())
        if keep:
            self._keep(prompt, pe.cpu())
        return pe

    def run(self, prompt: str, width: int, height: int, seed: int, steps: int = 4,
            isolate: bool = False, lab: dict | None = None) -> Image.Image:
        pe = self.encode(prompt)  # FLUX follows the 'isolated on white' prompt by itself
        g = torch.Generator("cuda").manual_seed(seed)
        lat = self.pipe(
            prompt_embeds=pe, width=width, height=height, num_inference_steps=steps, guidance_scale=1.0,
            generator=g, output_type="latent",
        ).images
        vae = self.pipe.vae
        # tiled (512 px tiles): same reason as SDXL - a full decode next to the resident transformer is slow
        img = vae.tiled_decode(lat.to(vae.dtype), return_dict=False)[0]
        return _to_pil(img[0])


fast = manager.register(SdxlLightning())
quality = manager.register(Flux2Klein())


# ------------------------------------------------------------------------------------------------
# Public API
# ------------------------------------------------------------------------------------------------
def available(q: str) -> bool:
    if not cuda_ok():
        return False
    if q == "fast":
        return hub.is_downloaded("sdxl_base") and hub.is_downloaded("sdxl_lightning")
    return hub.is_downloaded("flux2_klein")


_gen_lock = threading.Lock()
_active = 0  # generation requests running or waiting for _gen_lock
_active_lock = threading.Lock()


def busy() -> bool:
    """True while a generation runs (others queue behind it)."""
    return _active > 0


def queued() -> int:
    return max(0, _active - 1)


@contextlib.contextmanager
def turn():
    """This request's turn with a generator: one at a time, two do not fit next to each other on a 10 GB card."""
    global _active
    with _active_lock:
        _active += 1
    try:
        with _gen_lock:
            yield
    finally:
        with _active_lock:
            _active -= 1


def free_cache() -> None:
    torch.cuda.empty_cache()  # hand cached blocks back (the browser's WebGL canvas shares this GPU)


def _round(v: int, m: int) -> int:
    return max(m, int(round(v / m)) * m)


def mask_stats(mask: np.ndarray, thr: int = 128) -> dict:
    """bbox [x0, y0, x1, y1] (exclusive) of mask >= thr, coverage (fraction of the picture) and whether the
    subject touches the picture's edge."""
    m = mask >= thr
    H, W = m.shape
    rows, cols = np.flatnonzero(m.any(axis=1)), np.flatnonzero(m.any(axis=0))
    if not len(rows):
        return {"bbox": None, "coverage": 0.0, "touches_edge": False}
    x0, x1, y0, y1 = int(cols[0]), int(cols[-1]) + 1, int(rows[0]), int(rows[-1]) + 1
    edge = max(2, round(0.004 * max(W, H)))
    return {"bbox": [x0, y0, x1, y1], "coverage": round(float(m.mean()), 4),
            "touches_edge": x0 < edge or y0 < edge or x1 > W - edge or y1 > H - edge}


def _cut_out(images: list[dict]) -> None:
    from .matting import matte

    for it in images:
        mask, _ = matte(it["pil"])
        it["mask"] = mask
        it.update(mask_stats(mask))


def _generate_npu(prompt: str, width: int, height: int, seed: int | None, count: int, cutout: bool,
                  subject: str | None, style: str | None, extra: str | None) -> dict:
    """Without a CUDA GPU, when switched on for this computer: the small model on the NPU (ai/npu_words.py), 512 px square,
    cut to the asked shape."""
    count = max(1, min(6, int(count or 1)))
    if seed is None or seed < 0:
        seed = random.randint(0, 2**31 - 2)
    full_prompt = build_prompt(prompt, cutout, False, subject, style, extra)
    w, h = int(width or 1024), int(height or 1024)
    t0 = time.time()
    images, timings = [], []
    with turn():
        t_wait = time.time() - t0
        for i in range(count):
            t1 = time.time()
            s = (seed + i) % (2**31 - 1)
            images.append({"pil": npu_words.fit(npu_words.npu.picture(full_prompt, s), w, h), "seed": s})
            timings.append(round(time.time() - t1, 3))
    gen_s = time.time() - t0
    if cutout:
        _cut_out(images)
    W, H = images[0]["pil"].size
    return {
        "images": images,
        "quality": "npu",
        "model": npu_words.TITLE,
        "small": npu_words.SMALL,
        "prompt_used": full_prompt,
        "width": W,
        "height": H,
        "steps": 20,
        "negative_used": None,
        "seconds": round(time.time() - t0, 3),
        "generate_seconds": round(gen_s, 3),
        "queue_seconds": round(t_wait, 3),
        "per_image_seconds": timings,
    }


def generate(prompt: str, width: int = 1024, height: int = 1024, steps: int | None = None, seed: int | None = None,
             quality_mode: str = "fast", count: int = 1, cutout: bool = False, negative: str | None = None,
             subject: str | None = None, style: str | None = None, extra: str | None = None,
             lab: dict | None = None) -> dict:
    """`lab` (testing only, see backend/tests/prompt_lab.py): {"bias": float, "shape": "border"|"bowl"|"none",
    "template": "early"|"suffix"} overrides the fast-mode isolation settings."""
    if (not prompt or not prompt.strip()) and subject and subject.strip():
        prompt = _join(subject, style, extra)
    if not prompt or not prompt.strip():
        raise ValueError("empty prompt")
    lab = dict(lab or {})
    q = "quality" if quality_mode == "quality" else "fast"
    if not available(q):
        alt = "fast" if q == "quality" else "quality"
        if available(alt):
            log.warning("%s generator unavailable, using %s", q, alt)
            q = alt
        elif npu_words.available():
            return _generate_npu(prompt, width, height, seed, count, cutout, subject, style, extra)
        else:
            raise hub.Unavailable("no image generator available (needs a CUDA GPU and the downloaded models: "
                                  "backend\\.venv\\Scripts\\python.exe backend\\download_models.py)")
    gen = fast if q == "fast" else quality
    flux = gen is quality
    width = min(1536, max(512, _round(int(width or 1024), 64 if not flux else 16)))
    height = min(1536, max(512, _round(int(height or 1024), 64 if not flux else 16)))
    count = max(1, min(6, int(count or 1)))
    steps = 4 if not flux else max(1, min(12, int(steps or 4)))
    if seed is None or seed < 0:
        seed = random.randint(0, 2**31 - 2)
    full_prompt = build_prompt(prompt, cutout, flux, subject, style, extra, str(lab.get("template", "early")))
    t0 = time.time()
    images = []
    timings = []
    px = width * height / (1024 * 1024)
    with turn():
        t_wait = time.time() - t0
        with manager.use(gen, work_gb=(1.2 if not flux else 1.6) * px) as on_gpu:
            if not on_gpu:
                raise hub.Unavailable("image generation needs a CUDA GPU")
            for i in range(count):
                t1 = time.time()
                s = (seed + i) % (2**31 - 1)
                img = gen.run(full_prompt, width, height, s, steps, isolate=cutout, lab=lab)
                images.append({"pil": img, "seed": s})
                timings.append(round(time.time() - t1, 3))
            free_cache()
    gen_s = time.time() - t0
    if cutout:
        _cut_out(images)
    return {
        "images": images,
        "quality": q,
        "model": gen.title,
        "prompt_used": full_prompt,
        "width": width,
        "height": height,
        "steps": steps,
        "negative_used": False if negative else None,
        "seconds": round(time.time() - t0, 3),
        "generate_seconds": round(gen_s, 3),
        "queue_seconds": round(t_wait, 3),
        "per_image_seconds": timings,
    }
