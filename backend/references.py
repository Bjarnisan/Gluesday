"""Reference photo library: references/<category>/{manifest.json, NOTES.md, images}.

manifest.json is a list of entries (or {"images": [...]}) with keys like
file, title, description, license, author, source_page, subtopic, image_url. Images that exist in the folder
but are missing from the manifest are listed too (without metadata) so nothing is hidden from review.
"""
from __future__ import annotations

import json
import logging
import re
import time
from pathlib import Path
from urllib.parse import quote

from ai.config import REFERENCES_DIR

log = logging.getLogger("ccc.references")

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}
# URL prefix the files are served under. /api/... works both through the Vite dev proxy (which only forwards
# /api) and in production; /references/... is served as well (see server.py).
URL_PREFIX = "/api/references/files"

_cache: tuple[float, float, dict] | None = None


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
        if d.is_dir():
            try:
                m = max(m, d.stat().st_mtime)
                for f in ("manifest.json", "NOTES.md"):
                    p = d / f
                    if p.exists():
                        m = max(m, p.stat().st_mtime)
            except OSError:
                pass
    return m


def list_references() -> dict:
    global _cache
    stamp = _stamp()
    if _cache and _cache[0] == stamp and time.time() - _cache[1] < 30:
        return _cache[2]
    cats = []
    if REFERENCES_DIR.exists():
        for d in sorted(p for p in REFERENCES_DIR.iterdir() if p.is_dir()):
            slug = d.name
            notes_p = d / "NOTES.md"
            notes = notes_p.read_text(encoding="utf-8-sig", errors="replace") if notes_p.exists() else ""
            files_on_disk = {p.name: p for p in d.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXT}
            images = []
            seen = set()
            man_p = d / "manifest.json"
            for e in _entries(_read_json(man_p)) if man_p.exists() else []:
                f = str(_first(e, "file", "filename", "local", "path", "name"))
                f = Path(f).name if f else ""
                if not f or f not in files_on_disk or f in seen:
                    continue
                seen.add(f)
                images.append({
                    "file": f,
                    "url": f"{URL_PREFIX}/{quote(slug)}/{quote(f)}",
                    "title": str(_first(e, "title", "name", default=f)),
                    "description": str(_first(e, "description", "notes", "caption")),
                    "license": str(_first(e, "license", "licence")),
                    "author": str(_first(e, "author", "artist", "creator", "credit")),
                    "source_page": str(_first(e, "source_page", "source", "page", "url")),
                    "subtopic": str(_first(e, "subtopic", "topic", "group")),
                })
            for f in sorted(set(files_on_disk) - seen):
                images.append({
                    "file": f, "url": f"{URL_PREFIX}/{quote(slug)}/{quote(f)}", "title": f, "description": "",
                    "license": "", "author": "", "source_page": "", "subtopic": f.split("__")[0] if "__" in f else "",
                })
            if not images and not notes:
                continue
            cats.append({"slug": slug, "title": _title_from_notes(notes, slug), "notes_md": notes, "images": images})
    out = {"root": str(REFERENCES_DIR), "categories": cats}
    _cache = (stamp, time.time(), out)
    return out


def file_path(category: str, file: str) -> Path | None:
    """Safe resolution of references/<category>/<file>."""
    if not category or not file or "/" in category or "\\" in category or "/" in file or "\\" in file:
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
