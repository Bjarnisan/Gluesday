"""Reference photo library: references/<category>/{manifest.json, NOTES.md, images}.

manifest.json is a list of entries (or {"images": [...]}) with keys like
file, title, description, license, author, source_page, subtopic, image_url. Images that exist in the folder
but are missing from the manifest are listed too (without metadata) so nothing is hidden from review.

Real versus rendered: every image also carries how it was captured, so the app can tell real photos from
renders (the owner's rule: calibrate realism only on real photos and scans):
  capture           "photo" | "scan" | "photo-composite" | "render" | "digital-illustration" | "ai-generated" |
                    "screenshot", or "" when the manifest does not say (unlabelled; images missing from the
                    manifest are always unlabelled). Normalised to lower case with "-" (a few synonyms mapped).
  realism_use       "ground-truth" | "mood-only" | "" (unlabelled)
  capture_note      why it was classified that way ("" if none)
  capture_disputed  False, True, or the reason as a string when the manifest gives one

Folders starting with "_" or "." are not categories (references/_thumbs holds generated previews).

Resized previews: GET /api/references/files/<category>/<file>?w=<px> serves a JPEG no wider than the next
size bucket >= w (THUMB_BUCKETS), made with Pillow on first request and cached on disk under
references/_thumbs/ (git-ignored, safe to delete). The 520 px bucket uses the same files as
scripts/build-reference-gallery.mjs (references/_thumbs/<category>__<file>.jpg, max 520 x 1040), so the static
gallery and the app share them; the other buckets live in references/_thumbs/w<px>/.
"""
from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
from pathlib import Path
from urllib.parse import quote

from ai.config import REFERENCES_DIR
from ai.imageutil import FORMATS

log = logging.getLogger("ccc.references")

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}
# URL prefix the files are served under. /api/... works both through the Vite dev proxy (which only forwards
# /api) and in production; /references/... is served as well (see server.py).
URL_PREFIX = "/api/references/files"
THUMB_DIR = REFERENCES_DIR / "_thumbs"
# requested widths are rounded UP to one of these (bounded disk cache, shared between callers)
THUMB_BUCKETS = (160, 320, 520, 1024, 1600)
GALLERY_BUCKET = 520  # the size scripts/build-reference-gallery.mjs makes (same file names)

_cache: tuple[float, float, dict] | None = None
_json_cache: tuple[dict, bytes, bytes] | None = None  # (listing, json, gzipped json)
_dims: dict[str, tuple[float, int, int]] = {}  # path -> (mtime, w, h)


def _hidden(name: str) -> bool:
    return name.startswith(("_", "."))


def _read_json(p: Path):
    try:
        return json.loads(p.read_text(encoding="utf-8-sig"))
    except Exception as e:  # noqa: BLE001
        log.warning("bad manifest %s: %s", p, e)
        return None


def _entries(manifest) -> list[dict]:
    if isinstance(manifest, list):
        return [e for e in manifest if isinstance(e, dict)]
    if isinstance(manifest, dict):
        for k in ("images", "items", "entries", "files", "references"):
            v = manifest.get(k)
            if isinstance(v, list):
                return [e for e in v if isinstance(e, dict)]
    return []


def _first(e: dict, *keys, default=""):
    for k in keys:
        v = e.get(k)
        if v not in (None, ""):
            return v
    return default


# capture kinds the manifests use, plus a few spellings a hand-edited manifest might use
CAPTURE_KINDS = ("photo", "scan", "photo-composite", "render", "digital-illustration", "ai-generated", "screenshot")
REAL_CAPTURES = ("photo", "scan")
_CAPTURE_ALIASES = {
    "photograph": "photo", "real-photo": "photo", "camera": "photo",
    "scanned": "scan", "flatbed-scan": "scan",
    "composite": "photo-composite", "photocomposite": "photo-composite", "photo-montage": "photo-composite",
    "3d-render": "render", "cgi": "render", "cg": "render", "rendered": "render",
    "illustration": "digital-illustration", "digital": "digital-illustration", "digital-art": "digital-illustration",
    "ai": "ai-generated", "ai-image": "ai-generated", "generated": "ai-generated",
    "screen-capture": "screenshot", "screengrab": "screenshot",
}
_REALISM_ALIASES = {"ground-truth": "ground-truth", "groundtruth": "ground-truth", "calibration": "ground-truth",
                    "mood-only": "mood-only", "mood": "mood-only"}


def _slugish(v) -> str:
    return re.sub(r"[\s_]+", "-", str(v).strip().lower()) if isinstance(v, str) else ""


def normalize_capture(v) -> str:
    """Manifest "capture" -> one of CAPTURE_KINDS, any other non-empty label as-is (slugified), or ""."""
    s = _slugish(v)
    return _CAPTURE_ALIASES.get(s, s)


def normalize_realism(v) -> str:
    s = _slugish(v)
    return _REALISM_ALIASES.get(s, s)


def _disputed(v):
    """capture_disputed: a non-empty string keeps its text (the reason), anything else becomes a bool."""
    if isinstance(v, str):
        t = v.strip()
        return t if t and t.lower() not in ("false", "no", "0") else False
    return bool(v)


def capture_fields(e: dict | None) -> dict:
    e = e or {}
    note = e.get("capture_note")
    return {
        "capture": normalize_capture(e.get("capture")),
        "realism_use": normalize_realism(e.get("realism_use")),
        "capture_note": note.strip() if isinstance(note, str) else "",
        "capture_disputed": _disputed(e.get("capture_disputed")),
    }


def _title_from_notes(notes: str, slug: str) -> str:
    for line in notes.splitlines():
        m = re.match(r"^#\s+(.+?)\s*$", line)
        if m:
            t = m.group(1)
            t = re.sub(r"^\d+\s*[-.:)]\s*", "", t)            # "03 - Hand-torn..." -> "Hand-torn..."
            t = re.sub(r"\s*[:-]\s*reference notes\s*$", "", t, flags=re.I)
            return t.strip() or slug
    return re.sub(r"^\d+-", "", slug).replace("-", " ").capitalize()


def _stamp() -> float:
    m = 0.0
    if not REFERENCES_DIR.exists():
        return m
    for d in REFERENCES_DIR.iterdir():
        if d.is_dir() and not _hidden(d.name):
            try:
                m = max(m, d.stat().st_mtime)
                for f in ("manifest.json", "NOTES.md"):
                    p = d / f
                    if p.exists():
                        m = max(m, p.stat().st_mtime)
            except OSError:
                pass
    return m


def _size_of(p: Path) -> tuple[int, int]:
    """Pixel size from the image header (cached by mtime; 0x0 if unreadable)."""
    try:
        mt = p.stat().st_mtime
    except OSError:
        return 0, 0
    hit = _dims.get(str(p))
    if hit and hit[0] == mt:
        return hit[1], hit[2]
    w = h = 0
    try:
        from PIL import Image

        with Image.open(p, formats=FORMATS) as im:  # header only, no decode
            w, h = im.size
            try:  # EXIF orientations 5-8 are displayed rotated by 90 degrees
                if im.getexif().get(0x0112) in (5, 6, 7, 8):
                    w, h = h, w
            except Exception:  # noqa: BLE001
                pass
    except Exception:  # noqa: BLE001
        pass
    _dims[str(p)] = (mt, w, h)
    return w, h


def list_references() -> dict:
    global _cache
    stamp = _stamp()
    if _cache and _cache[0] == stamp and time.time() - _cache[1] < 30:
        return _cache[2]
    cats = []
    if REFERENCES_DIR.exists():
        for d in sorted(p for p in REFERENCES_DIR.iterdir() if p.is_dir() and not _hidden(p.name)):
            slug = d.name
            notes_p = d / "NOTES.md"
            notes = notes_p.read_text(encoding="utf-8-sig", errors="replace") if notes_p.exists() else ""
            files_on_disk = {p.name: p for p in d.iterdir()
                             if p.is_file() and p.suffix.lower() in IMAGE_EXT and p.stat().st_size > 0}
            images = []
            seen = set()

            def item(f: str, e: dict | None) -> dict:
                w, h = _size_of(files_on_disk[f])
                url = f"{URL_PREFIX}/{quote(slug)}/{quote(f)}"
                e = e or {}
                return {
                    "file": f,
                    "url": url,
                    "thumb": url + "?w=320",
                    "width": w,
                    "height": h,
                    "bytes": files_on_disk[f].stat().st_size,
                    "title": str(_first(e, "title", "name", default=f)),
                    "description": str(_first(e, "description", "notes", "caption")),
                    "license": str(_first(e, "license", "licence")),
                    "author": str(_first(e, "author", "artist", "creator", "credit")),
                    "source_page": str(_first(e, "source_page", "source", "page", "url")),
                    "subtopic": str(_first(e, "subtopic", "topic", "group",
                                           default=f.split("__")[0] if "__" in f else "")),
                    **capture_fields(e),
                }

            man_p = d / "manifest.json"
            for e in _entries(_read_json(man_p)) if man_p.exists() else []:
                f = str(_first(e, "file", "filename", "local", "path", "name"))
                f = Path(f).name if f else ""
                if not f or f not in files_on_disk or f in seen:
                    continue
                seen.add(f)
                images.append(item(f, e))
            for f in sorted(set(files_on_disk) - seen):
                images.append(item(f, None))
            if not images and not notes:
                continue
            cats.append({"slug": slug, "title": _title_from_notes(notes, slug), "notes_md": notes, "images": images})
    out = {"categories": cats, "thumb_widths": list(THUMB_BUCKETS)}
    if _cache is None or _cache[2] != out:
        global _json_cache
        _json_cache = None
        _cache = (stamp, time.time(), out)
    else:  # unchanged: keep the old object (and its cached JSON)
        _cache = (stamp, time.time(), _cache[2])
    return _cache[2]


def list_references_json() -> tuple[bytes, bytes]:
    """The listing as compact UTF-8 JSON and its gzip (cached until the listing changes)."""
    global _json_cache
    import gzip

    data = list_references()
    hit = _json_cache
    if hit is None or hit[0] is not data:
        raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        hit = (data, raw, gzip.compress(raw, 6))
        _json_cache = hit
    return hit[1], hit[2]


def file_path(category: str, file: str) -> Path | None:
    """Safe resolution of references/<category>/<file>."""
    if not category or not file or "/" in category or "\\" in category or "/" in file or "\\" in file:
        return None
    if ".." in (category, file):
        return None
    root = REFERENCES_DIR.resolve()
    p = (root / category / file).resolve()
    try:
        p.relative_to(root)
    except ValueError:
        return None
    if p.suffix.lower() not in IMAGE_EXT and p.name not in ("NOTES.md", "manifest.json"):
        return None
    return p if p.is_file() else None


# ------------------------------------------------------------------------------------------------
# resized previews
# ------------------------------------------------------------------------------------------------
_thumb_locks: dict[str, threading.Lock] = {}
_thumb_locks_lock = threading.Lock()


def bucket_for(w: int) -> int:
    for b in THUMB_BUCKETS:
        if w <= b:
            return b
    return THUMB_BUCKETS[-1]


def _thumb_target(category: str, file: str, b: int) -> Path:
    name = f"{category}__{file}.jpg"
    return THUMB_DIR / name if b == GALLERY_BUCKET else THUMB_DIR / f"w{b}" / name


def thumbnail(category: str, file: str, w: int) -> Path | None:
    """Path of a cached JPEG preview of references/<category>/<file> at most bucket_for(w) px wide (2x as
    tall), made on first use. Returns the original when it is already that small; None if not an image."""
    src = file_path(category, file)
    if src is None or src.suffix.lower() not in IMAGE_EXT or _hidden(category):
        return None
    b = bucket_for(max(1, int(w)))
    dst = _thumb_target(category, file, b)
    try:
        st = src.stat()
        if dst.exists() and dst.stat().st_mtime >= st.st_mtime and dst.stat().st_size > 0:
            return dst
    except OSError:
        pass
    with _thumb_locks_lock:
        lk = _thumb_locks.setdefault(str(dst), threading.Lock())
    with lk:
        if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime and dst.stat().st_size > 0:
            return dst
        from PIL import Image, ImageOps

        t0 = time.time()
        with Image.open(src, formats=FORMATS) as im0:
            if im0.width <= b and im0.height <= 2 * b and src.suffix.lower() in (".jpg", ".jpeg"):
                return src  # already small: no point re-encoding
            im0.draft("RGB", (b, b))  # JPEG: decode at a reduced size (much faster)
            im = ImageOps.exif_transpose(im0)
            if im.mode in ("RGBA", "LA", "P", "PA"):
                im = im.convert("RGBA")
                bg = Image.new("RGB", im.size, (251, 248, 240))
                bg.paste(im, mask=im.getchannel("A"))
                im = bg
            elif im.mode != "RGB":
                im = im.convert("RGB")
            im.thumbnail((b, 2 * b), Image.LANCZOS)
            dst.parent.mkdir(parents=True, exist_ok=True)
            tmp = dst.with_name(f"{dst.name}.{os.getpid()}.{threading.get_ident()}.tmp")
            im.save(tmp, "JPEG", quality=82 if b <= 520 else 86, optimize=True, progressive=b > 320)
            os.replace(tmp, dst)
        log.debug("thumb %s/%s w%d in %.0f ms", category, file, b, (time.time() - t0) * 1000)
        return dst
