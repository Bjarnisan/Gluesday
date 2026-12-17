"""Edge-aware mask refinement helpers (torch, run on the GPU when available)."""
from __future__ import annotations

import numpy as np
import torch
import torch.nn.functional as F


def _box(x: torch.Tensor, r: int) -> torch.Tensor:
    """Mean filter with window (2r+1)^2 on (N, C, H, W), separable avg-pooling (O(r) per pixel).
    (Not cumulative sums: in float32 their cancellation error on multi-megapixel images is ~1e-2, which
    the guided filter's variance term turns into salt-and-pepper holes.)"""
    k = 2 * r + 1
    xp = F.pad(x, (r, r, r, r), mode="replicate")
    xp = F.avg_pool2d(xp, (1, k), stride=1)
    return F.avg_pool2d(xp, (k, 1), stride=1)


def guided_filter(guide: torch.Tensor, p: torch.Tensor, r: int, eps: float) -> torch.Tensor:
    """Classic grey-guide guided filter (He et al.). guide, p: (H, W) float32 in [0,1]."""
    I = guide[None, None]
    P = p[None, None]
    mean_I = _box(I, r)
    mean_p = _box(P, r)
    cov_Ip = _box(I * P, r) - mean_I * mean_p
    var_I = _box(I * I, r) - mean_I * mean_I
    a = cov_Ip / (var_I + eps)
    b = mean_p - a * mean_I
    q = _box(a, r) * I + _box(b, r)
    return q[0, 0]


def refine_alpha(rgb: np.ndarray | None, prob_full: torch.Tensor, crisp: bool = True,
                 low_res_side: int = 1024) -> torch.Tensor:
    """prob_full: (H, W) probabilities upsampled from a ~low_res_side prediction. Snaps the edge to image
    edges with a guided filter (radius ~ upscale factor) and, if crisp, re-thresholds to a ~1 px AA ramp."""
    H, W = prob_full.shape
    scale = max(H, W) / float(low_res_side)
    p = prob_full.float()
    if rgb is not None and scale > 1.3:
        g = torch.from_numpy(rgb).to(p.device).float().mean(-1) / 255.0
        r = int(max(2, min(16, round(scale * 1.5))))
        p = guided_filter(g, p, r, 1e-3).clamp(0, 1)
    if not crisp:
        return p
    # 1 px anti-aliasing ramp around the 0.5 level set
    from .maskops import soft_threshold

    return soft_threshold(p, 0.5, 0.3)
