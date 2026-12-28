"""Automatic subject matting (background removal) with BiRefNet (MIT, official repo, pinned revision).

BiRefNet ships its architecture as remote code; it is loaded with trust_remote_code from a *pinned commit* of
the official ZhengPeng7/BiRefNet repo (reviewed: pure torch/timm/kornia/einops model code, no I/O).
"""
from __future__ import annotations

import logging
import os
import threading
import time
import types
from concurrent.futures import ThreadPoolExecutor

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
                        mask=None, row0: int = 0):
    """Modulated deformable convolution (DCNv2) in plain PyTorch: bilinear grid_sample at the offset kernel
    taps, times the modulation mask, then one einsum with the weights. Same maths as
    torchvision.ops.deform_conv2d (zero outside the image, per-neighbour), for groups = offset groups = 1.

    Why: torchvision's CUDA kernel launches on the legacy default stream instead of the current one. Run on
    our high-priority interactive stream (vram.interactive) its result is read before it is written -> NaN
    masks. This version runs on whatever stream is current. `offset` (and `mask`) may be a band of output rows starting at row0."""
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
    ys = ((torch.arange(Ho, device=dev, dtype=dt) + row0) * sh - ph).view(1, 1, Ho, 1)  # (row0: these are output rows row0..)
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


# ------------------------------------------------------------------------------------------------ on the processor: all its cores
# PyTorch for Windows on ARM has no oneDNN, and its matrix products ran as fast with 1 thread as with 18 (Snapdragon X2 Elite): BiRefNet
# took 8 to 12 s on one core. Its layers are cut into pieces computed side by side on threads (PyTorch lets go of Python's lock while
# it computes): a convolution in bands of output rows, a linear layer in rows, a window attention in windows, a deformable convolution
# in bands. Every output number is computed as before, only elsewhere: the mask is the same. Only BiRefNet's own layers, only on the
# processor, and only where PyTorch has no oneDNN (with it, PyTorch already uses every core). On a graphics card nothing changes.

_pool: ThreadPoolExecutor | None = None
_pool_lock = threading.Lock()
#: Pieces at most, and the least work (multiply-adds) worth a piece of its own.
PIECES = max(1, min(12, (os.cpu_count() or 1) - 2))
_MIN_WORK = 5e7


_inside = threading.local()


def _side_by_side(jobs: list) -> list:
    global _pool
    if len(jobs) == 1 or getattr(_inside, "yes", False):  # (a piece within a piece is done where it is: no waiting on oneself)
        return [j() for j in jobs]
    with _pool_lock:
        if _pool is None:
            _pool = ThreadPoolExecutor(PIECES, thread_name_prefix="matting")
    grad, inference = torch.is_grad_enabled(), torch.is_inference_mode_enabled()  # (per thread in PyTorch: the pieces take the caller's)

    def piece(j):
        _inside.yes = True
        try:
            with torch.inference_mode(inference), torch.set_grad_enabled(grad):
                return j()
        finally:
            _inside.yes = False

    return list(_pool.map(piece, jobs))


def _cuts(n: int, work: float) -> list[tuple[int, int]]:
    k = int(max(1, min(PIECES, n, work // _MIN_WORK)))
    edges = [round(i * n / k) for i in range(k + 1)]
    return [(a, b) for a, b in zip(edges, edges[1:]) if b > a]


def _conv_in_bands(conv: torch.nn.Conv2d, x: torch.Tensor) -> torch.Tensor:
    if x.device.type != "cpu" or conv.groups != 1 or conv.padding_mode != "zeros" or isinstance(conv.padding, str) or x.shape[0] != 1:
        return conv._ccc_forward(x)
    (kh, kw), (sh, sw), (ph, pw), (dh, dw) = conv.kernel_size, conv.stride, conv.padding, conv.dilation
    if ph or pw:
        x = F.pad(x, (pw, pw, ph, ph))
    Ho = (x.shape[2] - dh * (kh - 1) - 1) // sh + 1
    Wo = (x.shape[3] - dw * (kw - 1) - 1) // sw + 1
    cuts = _cuts(Ho, Ho * Wo * conv.out_channels * conv.in_channels * kh * kw)
    if len(cuts) == 1:
        return F.conv2d(x, conv.weight, conv.bias, conv.stride, 0, conv.dilation)
    return torch.cat(_side_by_side([lambda a=a, b=b: F.conv2d(x[:, :, a * sh:(b - 1) * sh + dh * (kh - 1) + 1], conv.weight, conv.bias,
                                                               conv.stride, 0, conv.dilation) for a, b in cuts]), dim=2)


def _linear_in_rows(lin: torch.nn.Linear, x: torch.Tensor) -> torch.Tensor:
    # (with autograd on: whole, the answer written in pieces has no gradient)
    if x.device.type != "cpu" or x.dim() < 2 or (torch.is_grad_enabled() and (x.requires_grad or lin.weight.requires_grad)):
        return lin._ccc_forward(x)
    rows = x.reshape(-1, x.shape[-1])
    cuts = _cuts(rows.shape[0], rows.shape[0] * lin.in_features * lin.out_features)
    if len(cuts) == 1:
        return lin._ccc_forward(x)
    # (each piece writes its rows into the one answer: pieces of their own, joined after, stayed taken by the heap, 3 GB for Grounding DINO)
    out = torch.empty(rows.shape[0], lin.out_features, dtype=rows.dtype)

    def piece(a: int, b: int) -> None:
        if lin.bias is None:
            torch.mm(rows[a:b], lin.weight.t(), out=out[a:b])
        else:
            torch.addmm(lin.bias, rows[a:b], lin.weight.t(), out=out[a:b])

    _side_by_side([lambda a=a, b=b: piece(a, b) for a, b in cuts])
    return out.view(*x.shape[:-1], lin.out_features)


def _attention_in_windows(att: torch.nn.Module, x: torch.Tensor, mask: torch.Tensor | None = None) -> torch.Tensor:
    B_, N, C = x.shape
    if x.device.type != "cpu" or (mask is not None and mask.shape[0] != B_):
        return att._ccc_forward(x, mask)
    cuts = _cuts(B_, B_ * N * N * C * 2)
    if len(cuts) == 1:
        return att._ccc_forward(x, mask)
    return torch.cat(_side_by_side([lambda a=a, b=b: att._ccc_forward(x[a:b], None if mask is None else mask[a:b]) for a, b in cuts]))


def _deform_in_bands(tv_deform):
    def deform_conv2d(input, offset, weight, bias=None, stride=(1, 1), padding=(0, 0), dilation=(1, 1), mask=None):
        if input.device.type != "cpu" or input.shape[0] != 1 or weight.shape[1] != input.shape[1] or offset.shape[1] != 2 * weight.shape[2] * weight.shape[3]:
            return tv_deform(input, offset, weight, bias=bias, stride=stride, padding=padding, dilation=dilation, mask=mask)
        Ho, Wo = offset.shape[2], offset.shape[3]
        cuts = _cuts(Ho, Ho * Wo * weight.numel())
        return torch.cat(_side_by_side([lambda a=a, b=b: deform_conv2d_torch(
            input, offset[:, :, a:b], weight, bias, stride, padding, dilation, None if mask is None else mask[:, :, a:b], row0=a)
            for a, b in cuts]), dim=2)

    return deform_conv2d


def _one_core() -> bool:
    """PyTorch would compute BiRefNet on one core (no oneDNN), and CCC_MATTING_CORES=one does not ask for the old way."""
    return not torch.backends.mkldnn.is_available() and PIECES > 1 and os.environ.get("CCC_MATTING_CORES", "all") != "one"


def _all_cores(model: torch.nn.Module) -> None:
    """BiRefNet's layers, cut into pieces on the processor (above)."""
    for m in model.modules():
        if getattr(m, "_ccc_forward", None) is not None:
            continue
        kind = type(m).__name__
        way = _conv_in_bands if isinstance(m, torch.nn.Conv2d) else _linear_in_rows if isinstance(m, torch.nn.Linear) else \
            _attention_in_windows if kind == "WindowAttention" else None
        if way is not None:
            m._ccc_forward = m.forward
            m.forward = types.MethodType(way, m)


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
            safe = _stream_safe(_deform_in_bands(tv) if _one_core() else tv)
            safe._ccc_stream_safe = True
            mod.deform_conv2d = safe
        if _one_core():
            _all_cores(self.model)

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
