"""How near everything in a photo is (Depth Anything V2 Small, Apache-2.0), for "Make a card from a photo": of two pieces that
meet, the nearer one is glued on top (app/src/parts/order.ts). Where the model is not downloaded, the outlines alone decide."""
from __future__ import annotations

import logging

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from . import hub
from .vram import Managed, device, manager

log = logging.getLogger("ccc.depth")

#: The picture the model looks at: its short side, never a longer one than this, and both whole patches of the network.
SHORT, LONG, PATCH = 518, 1036, 14
MEAN = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)


class Depth(Managed):
    name = "depth"
    title = "Depth Anything V2 Small (Apache-2.0)"
    priority = 20
    weights_gb = 0.1
    ram_gb = 0.1

    def __init__(self) -> None:
        super().__init__()
        self.model = None

    def _load(self) -> None:
        from transformers import DepthAnythingForDepthEstimation

        self.model = DepthAnythingForDepthEstimation.from_pretrained(str(hub.model_path("depth")), use_safetensors=True).eval()

    def _to(self, dev: torch.device) -> None:
        self.model.to(dev)

    def _unload(self) -> None:
        self.model = None


depth = manager.register(Depth())


def looked_at(w: int, h: int) -> tuple[int, int]:
    """The size (w, h) the model gets a photo of this size in."""
    k = min(SHORT / min(w, h), LONG / max(w, h))
    return max(PATCH, round(w * k / PATCH) * PATCH), max(PATCH, round(h * k / PATCH) * PATCH)


def picture(photo: Image.Image, w: int, h: int) -> np.ndarray | None:
    """uint8 (h, w), 0 = farthest .. 255 = nearest. None without the model, or when it fails: it only helps to choose."""
    if not hub.is_downloaded("depth"):
        return None
    try:
        lw, lh = looked_at(*photo.size)
        with manager.use(depth, work_gb=0.5) as on_gpu:
            dev = device() if on_gpu else torch.device("cpu")
            x = torch.from_numpy(np.array(photo.convert("RGB"))).to(dev).permute(2, 0, 1)[None].float() / 255.0
            x = F.interpolate(x, size=(lh, lw), mode="bicubic", align_corners=False, antialias=True)
            with torch.inference_mode():
                near = depth.model(pixel_values=(x - MEAN.to(dev)) / STD.to(dev)).predicted_depth.float()
            z = F.interpolate(near[None], size=(h, w), mode="bilinear", align_corners=False)[0, 0].cpu().numpy()
        lo, hi = np.percentile(z, [0.1, 99.9])
        if not np.isfinite(z).all() or hi - lo < 1e-6:
            return None
        return ((z - lo) / (hi - lo) * 255).clip(0, 255).astype(np.uint8)
    except Exception as e:  # noqa: BLE001
        log.warning("no depth picture (%s: %s); the outlines decide what is in front", type(e).__name__, e)
        return None