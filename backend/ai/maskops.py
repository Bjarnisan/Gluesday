"""Fast mask clean-up on the GPU: drop tiny specks, fill pin-holes, keep the anti-aliased edge.

Connected components run on a <= ~1024 px block grid (max-pooled for specks so nothing tiny is missed,
min-pooled for holes so holes survive), then the decisions are applied at full resolution. ~3-6 ms for a
12 MP mask instead of ~60 ms with full-resolution OpenCV.
"""
from __future__ import annotations

import math

import cv2
import numpy as np
import torch
import torch.nn.functional as F

GRID = 1024
SPECK_FRAC = 0.0004   # islands / holes smaller than this fraction of the image are cleaned
SPECK_REL = 0.05      # ...unless the island is at least this fraction of the biggest island


def _blocks_to_full(m_small: np.ndarray, f: int, H: int, W: int, dev) -> torch.Tensor:
    t = torch.from_numpy(m_small.astype(np.uint8)).to(dev)
    if f > 1:
        t = t.repeat_interleave(f, 0).repeat_interleave(f, 1)
    return t[:H, :W].bool()


def clean_alpha(alpha: torch.Tensor, keep_points=None) -> torch.Tensor:
    """alpha: (H, W) float tensor in [0,1] (any device). Returns cleaned alpha (same device)."""
    H, W = alpha.shape
    dev = alpha.device
    b = (alpha >= 0.5)
    if not bool(b.any()):
        return alpha
    f = max(1, math.ceil(max(H, W) / GRID))
    bf = b.float()[None, None]
    if f > 1:
        any_ = F.max_pool2d(bf, f, f, ceil_mode=True)[0, 0]
        all_ = -F.max_pool2d(-bf, f, f, ceil_mode=True)[0, 0]
    else:
        any_ = all_ = bf[0, 0]
    any_np = any_.to(torch.uint8).cpu().numpy()
    all_np = all_.to(torch.uint8).cpu().numpy()
    h, w = any_np.shape
    min_area = max(4, int(h * w * SPECK_FRAC))
    out = alpha

    n, lab, stats, _ = cv2.connectedComponentsWithStats(any_np, connectivity=8, ltype=cv2.CV_32S)
    if n > 2:
        areas = stats[:, cv2.CC_STAT_AREA]
        keep = (areas >= min_area) | (areas >= areas[1:].max() * SPECK_REL)
        keep[0] = True
        for (x, y) in keep_points or []:
            xs, ys = int(x) // f, int(y) // f
            if 0 <= xs < w and 0 <= ys < h:
                keep[lab[ys, xs]] = True
        if not keep.all():
            rm = _blocks_to_full((~keep)[lab], f, H, W, dev)
            out = out.masked_fill(rm, 0.0)

    n, lab, stats, _ = cv2.connectedComponentsWithStats(1 - all_np, connectivity=8, ltype=cv2.CV_32S)
    if n > 2:
        areas = stats[:, cv2.CC_STAT_AREA]
        x0, y0 = stats[:, cv2.CC_STAT_LEFT], stats[:, cv2.CC_STAT_TOP]
        x1, y1 = x0 + stats[:, cv2.CC_STAT_WIDTH], y0 + stats[:, cv2.CC_STAT_HEIGHT]
        touches = (x0 == 0) | (y0 == 0) | (x1 >= w) | (y1 >= h)
        fill = (areas < min_area) & ~touches
        fill[0] = False
        if fill.any():
            fl = _blocks_to_full(fill[lab], f, H, W, dev)
            out = out.masked_fill(fl, 1.0)
    return out


def soft_threshold(L: torch.Tensor, level: float = 0.0, band: float = 3.0) -> torch.Tensor:
    """Field L (logits, or probabilities with level=0.5) -> alpha with a ~1 px linear ramp across L=level."""
    L = L.float() - level
    gx = torch.zeros_like(L)
    gy = torch.zeros_like(L)
    gx[:, 1:-1] = (L[:, 2:] - L[:, :-2]) * 0.5
    gy[1:-1, :] = (L[2:, :] - L[:-2, :]) * 0.5
    sel = L.abs() < band
    g = 1.0
    if bool(sel.any()):
        gm = torch.sqrt(gx[sel] ** 2 + gy[sel] ** 2)
        if gm.numel() > 1_000_000:
            gm = gm[:: gm.numel() // 1_000_000 + 1]
        g = float(torch.clamp(torch.quantile(gm, 0.5), min=1e-4))
    return torch.clamp(0.5 + L / g, 0.0, 1.0)


def to_u8(alpha: torch.Tensor) -> np.ndarray:
    return (alpha * 255.0 + 0.5).clamp(0, 255).to(torch.uint8).cpu().numpy()
