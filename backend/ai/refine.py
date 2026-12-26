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


def snap_to_picture(rgb: torch.Tensor, p: torch.Tensor, r: int, eps: float = 2e-3, times: int = 3) -> torch.Tensor:
    """Moves the edge of p (H, W; 0..1) to where the colours of rgb (3, H, W; 0..1) change, within about r px: the guided filter
    with a colour guide (He et al.), so an edge between two colours equally bright counts too. Gone over a few times: once moves
    an outline that is a few px off only part of the way (measured, docs/AUTO_CARD.md)."""
    mi = _box(rgb[None], r)[0]
    pairs = [(0, 0), (0, 1), (0, 2), (1, 1), (1, 2), (2, 2)]
    prod = _box(torch.stack([rgb[a] * rgb[b] for a, b in pairs])[None], r)[0]
    s = {k: prod[i] - mi[k[0]] * mi[k[1]] for i, k in enumerate(pairs)}
    rr, gg, bb = s[(0, 0)] + eps, s[(1, 1)] + eps, s[(2, 2)] + eps
    rg, rb, gb = s[(0, 1)], s[(0, 2)], s[(1, 2)]
    # the inverse of the 3 x 3 matrix, written out (many times faster than solving one per pixel)
    a00, a01, a02 = gg * bb - gb * gb, rb * gb - rg * bb, rg * gb - rb * gg
    a11, a12, a22 = rr * bb - rb * rb, rg * rb - rr * gb, rr * gg - rg * rg
    det = (rr * a00 + rg * a01 + rb * a02).clamp(min=1e-14)
    for _ in range(times):
        m = _box(torch.cat([rgb * p, p[None]])[None], r)[0]
        mp = m[3]
        x, y, z = m[:3] - mi * mp
        a = torch.stack([a00 * x + a01 * y + a02 * z, a01 * x + a11 * y + a12 * z, a02 * x + a12 * y + a22 * z]) / det
        ab = _box(torch.cat([a, (mp - (a * mi).sum(0))[None]])[None], r)[0]
        p = ((ab[:3] * rgb).sum(0) + ab[3]).clamp(0, 1)
    return p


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
