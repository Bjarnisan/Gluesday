"""Image decode/encode helpers shared by the AI endpoints."""
from __future__ import annotations

import base64
import io

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

Image.MAX_IMAGE_PIXELS = 300_000_000  # big scans are fine; still guards against decompression bombs

MAX_SIDE = 8192
# the most pixels a card may have (MAX_CANVAS_AREA in app/src/project/limits.ts); a photo in the app has at most 4000 x 4000
MAX_PIXELS = 40_000_000

# What the app sends and the reference library holds. The first bytes decide, not the name: anything else is refused
# (Pillow knows many more formats, some of which hand the file to other programs).
FORMATS = ("JPEG", "PNG", "WEBP", "AVIF", "GIF", "BMP")


class BadImage(ValueError):
    pass


def _too_large(im: Image.Image) -> str | None:
    """Looks at the size in the header, BEFORE the pixels are decoded (a 60000x60000 PNG is a few KB but 10 GB decoded)."""
    if im.width <= MAX_SIDE and im.height <= MAX_SIDE and im.width * im.height <= MAX_PIXELS:
        return None
    return f"image too large ({im.width}x{im.height}); max side {MAX_SIDE}px and {MAX_PIXELS // 10 ** 6} million pixels in all"


def decode_image(data: bytes) -> Image.Image:
    """Decodes an uploaded image, applies EXIF orientation (browsers display images rotated by EXIF, so
    the mask must match the displayed orientation), flattens alpha onto white and returns RGB."""
    if not data:
        raise BadImage("empty image upload")
    try:
        im = Image.open(io.BytesIO(data), formats=FORMATS)
    except UnidentifiedImageError as e:
        raise BadImage("not an image file, or a format that cannot be read (use JPEG, PNG or WebP)") from e
    except Exception as e:  # noqa: BLE001
        raise BadImage(f"cannot decode image: {e}") from e
    why = _too_large(im)
    if why:
        raise BadImage(why)
    try:
        im.load()
    except Exception as e:  # noqa: BLE001
        raise BadImage(f"cannot decode image: {e}") from e
    try:
        im = ImageOps.exif_transpose(im)
    except Exception:  # noqa: BLE001  (broken EXIF -> keep pixels as stored)
        pass
    if im.mode in ("RGBA", "LA", "PA") or (im.mode == "P" and "transparency" in im.info):
        im = im.convert("RGBA")
        bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        im = bg
    if im.mode != "RGB":
        im = im.convert("RGB")
    return im


def alpha_of(data: bytes) -> np.ndarray | None:
    """Returns the uploaded image's own alpha channel (H, W uint8) if it has a meaningful one."""
    try:
        im = Image.open(io.BytesIO(data), formats=FORMATS)
        if _too_large(im):
            return None  # decode_image() rejects it with a proper message
        if im.mode not in ("RGBA", "LA", "PA") and not (im.mode == "P" and "transparency" in im.info):
            return None
        im = ImageOps.exif_transpose(im)
        a = np.asarray(im.convert("RGBA"))[..., 3]
    except Exception:  # noqa: BLE001
        return None
    if a.min() > 250:
        return None
    return a


def png_b64(arr: np.ndarray) -> str:
    """uint8 array (H, W) -> base64 PNG (single channel 'L'); (H, W, 3) -> RGB PNG."""
    if arr.dtype != np.uint8:
        arr = np.clip(arr, 0, 255).astype(np.uint8)
    mode = "L" if arr.ndim == 2 else "RGB"
    buf = io.BytesIO()
    Image.fromarray(arr, mode=mode).save(buf, format="PNG", compress_level=1)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def pil_png_b64(im: Image.Image) -> str:
    buf = io.BytesIO()
    im.save(buf, format="PNG", compress_level=3)
    return base64.b64encode(buf.getvalue()).decode("ascii")
