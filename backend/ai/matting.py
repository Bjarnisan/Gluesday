"""Automatic subject matting (background removal) with BiRefNet (MIT, official repo, pinned revision).

BiRefNet ships its architecture as remote code; it is loaded with trust_remote_code from a *pinned commit* of
the official ZhengPeng7/BiRefNet repo (reviewed: pure torch/timm/kornia/einops model code, no I/O).
"""
from __future__ import annotations

import logging
import time

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from . import hub
from .config import MODELS
from .refine import refine_alpha
from . import maskops
from .vram import Managed, device, manager

log = logging.getLogger("ccc.matting")

SIZE = 1024
MEAN = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)


def _pair(v) -> tuple[int, int]:
    return (int(v[0]), int(v[1])) if isinstance(v, (tuple, list)) else (int(v), int(v))


def deform_conv2d_torch(input, offset, weight, bias=None, stride=(1, 1), padding=(0, 0), dilation=(1, 1),
                        mask=None):
    """Modulated deformable convolution (DCNv2) in plain PyTorch: bilinear grid_sample at the offset kernel
    taps, times the modulation mask, then one einsum with the weights. Same maths as
    torchvision.ops.deform_conv2d (zero outside the image, per-neighbour), for groups = offset groups = 1.

    Why: torchvision's CUDA kernel launches on the legacy default stream instead of the current one. Run on
    our high-priority interactive stream (vram.interactive) its result is read before it is written -> NaN
    masks. This version runs on whatever stream is current."""
    N, C, H, W = input.shape
    oc, ic, kh, kw = weight.shape
    if ic != C or offset.shape[1] != 2 * kh * kw:
        raise NotImplementedError("grouped deformable conv")
    sh, sw = _pair(stride)
    ph, pw = _pair(padding)
    dh, dw = _pair(dilation)
    Ho, Wo = offset.shape[2], offset.shape[3]
    K = kh * kw
    dev, dt = input.device, torch.float32
    ys = (torch.arange(Ho, device=dev, dtype=dt) * sh - ph).view(1, 1, Ho, 1)
    xs = (torch.arange(Wo, device=dev, dtype=dt) * sw - pw).view(1, 1, 1, Wo)
    ky = (torch.arange(kh, device=dev, dtype=dt) * dh).repeat_interleave(kw).view(1, K, 1, 1)
    kx = (torch.arange(kw, device=dev, dtype=dt) * dw).repeat(kh).view(1, K, 1, 1)
    off = offset.float().view(N, K, 2, Ho, Wo)  # torchvision layout: (dy, dx) per kernel tap
    py = ys + ky + off[:, :, 0]
    px = xs + kx + off[:, :, 1]
    # align_corners=True: pixel index i <-> -1 + 2 i / (size - 1)
    gx = px * (2.0 / max(W - 1, 1)) - 1.0
    gy = py * (2.0 / max(H - 1, 1)) - 1.0
    grid = torch.stack((gx, gy), dim=-1).view(N, K * Ho, Wo, 2).to(input.dtype)
    s = F.grid_sample(input, grid, mode="bilinear", padding_mode="zeros", align_corners=True)
    s = s.view(N, C, K, Ho, Wo)
    if mask is not None:
        s = s * mask.view(N, 1, K, Ho, Wo).to(s.dtype)
    out = torch.einsum("nckhw,ock->nohw", s, weight.reshape(oc, C, K).to(s.dtype))
    if bias is not None:
        out = out + bias.view(1, -1, 1, 1).to(out.dtype)
    return out


def _stream_safe(tv_deform):
    def deform_conv2d(*args, **kw):
        if torch.cuda.is_available() and torch.cuda.current_stream() != torch.cuda.default_stream():
            return deform_conv2d_torch(*args, **kw)
        return tv_deform(*args, **kw)

    return deform_conv2d


class BiRefNet(Managed):
    name = "birefnet"
    title = "BiRefNet general (ZhengPeng7, MIT)"
    priority = 60
    weights_gb = 0.45
    ram_gb = 0.9

    def __init__(self) -> None:
        super().__init__()
        self.model = None

    def _load(self) -> None:
        import sys

        from transformers import AutoModelForImageSegmentation

        key = hub.pick("birefnet")  # BiRefNet lite without CUDA
        path = hub.model_path(key)
        self.model = AutoModelForImageSegmentation.from_pretrained(
            str(path), trust_remote_code=True, revision=MODELS[key].revision, use_safetensors=True
        ).eval()
        if torch.cuda.is_available():
            self.model.half()
        # the remote code calls torchvision's deform_conv2d through its module global: make it stream-safe
        mod = sys.modules.get(type(self.model).__module__)
        tv = getattr(mod, "deform_conv2d", None)
        if tv is not None and not getattr(tv, "_ccc_stream_safe", False):
            safe = _stream_safe(tv)
            safe._ccc_stream_safe = True
            mod.deform_conv2d = safe

    def _to(self, dev: torch.device) -> None:
        self.model.to(dev)

    def _unload(self) -> None:
        self.model = None


birefnet = manager.register(BiRefNet())


def matte(image: Image.Image, crisp: bool = True, clean: bool = True) -> tuple[np.ndarray, dict]:
    """Returns (mask uint8 (H, W), timings)."""
    t0 = time.time()
    W, H = image.size
    rgb = np.array(image.convert("RGB"))
    with manager.use(birefnet, work_gb=1.4) as on_gpu:
        dev = device() if on_gpu else torch.device("cpu")
        dtype = torch.float16 if on_gpu else torch.float32
        x = torch.from_numpy(rgb).to(dev).permute(2, 0, 1)[None].float() / 255.0
        x = F.interpolate(x, size=(SIZE, SIZE), mode="bilinear", align_corners=False, antialias=True)
        x = ((x - MEAN.to(dev)) / STD.to(dev)).to(dtype)
        if not on_gpu:
            birefnet.model.float()
        pred = birefnet.model(x)[-1].float().sigmoid()  # (1, 1, 1024, 1024)
        t_inf = time.time() - t0
        prob = F.interpolate(pred, size=(H, W), mode="bilinear", align_corners=False)[0, 0]
        alpha = refine_alpha(rgb, prob, crisp=crisp, low_res_side=SIZE)
        if clean:
            alpha = maskops.clean_alpha(alpha)
        mask = maskops.to_u8(alpha)
    return mask, {"inference_ms": round(t_inf * 1000), "total_ms": round((time.time() - t0) * 1000)}
