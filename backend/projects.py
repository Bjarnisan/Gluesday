"""Project storage: <PROJECTS_DIR>/<name>.xmascard (zip: project.json + assets/...).

Safety: names are validated (no separators, no '..', no Windows reserved names / trailing dots), every path is
resolved and checked to stay inside PROJECTS_DIR, writes are atomic (temp file + os.replace), the previous
version is kept in .backups/ and DELETE moves the file to .trash/ instead of destroying it (.trash keeps the newest
40 entries for 30 days).
"""
from __future__ import annotations

import io
import os
import re
import shutil
import tempfile
import time
import unicodedata
import zipfile
from pathlib import Path

from ai.config import PROJECTS_DIR

EXT = ".xmascard"
MAX_BYTES = 2 * 1024 ** 3
_RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
_BAD = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
THUMB_NAMES = ("assets/thumbnail.png", "assets/thumbnail.jpg", "assets/thumbnail.jpeg", "assets/thumbnail.webp",
               "thumbnail.png")


class BadName(ValueError):
    pass


class BadProject(ValueError):
    pass


TRASH_KEEP_DAYS = 30
TRASH_KEEP_MAX = 40
_housekept = False


def ensure_dirs() -> None:
    global _housekept
    PROJECTS_DIR.mkdir(parents=True, exist_ok=True)
    if not _housekept:
        _housekept = True
        housekeeping()


def housekeeping() -> None:
    """Empties .trash of entries older than TRASH_KEEP_DAYS (and beyond the newest TRASH_KEEP_MAX) and removes
    upload temp files left behind by a crash. Never touches live projects or .backups."""
    now = time.time()
    tdir = PROJECTS_DIR / ".trash"
    if tdir.is_dir():
        items = sorted((p for p in tdir.glob("*" + EXT) if p.is_file()), key=lambda p: p.stat().st_mtime, reverse=True)
        for i, p in enumerate(items):
            if i >= TRASH_KEEP_MAX or now - p.stat().st_mtime > TRASH_KEEP_DAYS * 86400:
                try:
                    p.unlink()
                except OSError:
                    pass
    for p in PROJECTS_DIR.glob(".upload-*" + EXT + ".part"):
        try:
            if now - p.stat().st_mtime > 86400:
                p.unlink()
        except OSError:
            pass


def clean_name(name: str) -> str:
    name = unicodedata.normalize("NFC", (name or "").strip())
    if name.lower().endswith(EXT):
        name = name[: -len(EXT)].strip()
    if not name or len(name) > 120:
        raise BadName("project name must be 1-120 characters")
    if _BAD.search(name):
        raise BadName('project name may not contain < > : " / \\ | ? * or control characters')
    if name in (".", "..") or name.startswith(".") or name.endswith((".", " ")):
        raise BadName("project name may not start with '.' or end with '.' or a space")
    if name.split(".")[0].upper() in _RESERVED:
        raise BadName("that name is reserved by Windows")
    return name


def path_for(name: str) -> Path:
    n = clean_name(name)
    root = PROJECTS_DIR.resolve()
    p = (root / (n + EXT)).resolve()
    if p.parent != root:
        raise BadName("invalid project name")
    return p


def list_projects() -> list[dict]:
    ensure_dirs()
    out = []
    for p in PROJECTS_DIR.glob("*" + EXT):
        if not p.is_file():
            continue
        st = p.stat()
        out.append({"name": p.name[: -len(EXT)], "updatedAt": int(st.st_mtime * 1000), "size": st.st_size})
    out.sort(key=lambda d: -d["updatedAt"])
    return out


def validate_zip(path: Path) -> None:
    try:
        with zipfile.ZipFile(path) as z:
            names = set(z.namelist())
            if "project.json" not in names:
                raise BadProject("zip has no project.json")
            for n in names:
                if n.startswith(("/", "\\")) or ".." in Path(n).parts:
                    raise BadProject(f"unsafe path in zip: {n}")
    except zipfile.BadZipFile as e:
        raise BadProject("body is not a zip file") from e


def begin_upload(name: str):
    """Validates the name and opens a temp file next to the destination. Returns (file object, tmp path)."""
    ensure_dirs()
    path_for(name)
    fd, tmp = tempfile.mkstemp(prefix=".upload-", suffix=EXT + ".part", dir=PROJECTS_DIR)
    return os.fdopen(fd, "wb"), tmp


def abort_upload(tmp: str) -> None:
    try:
        os.unlink(tmp)
    except OSError:
        pass


def commit_upload(name: str, tmp: str, total: int) -> dict:
    """Validates the uploaded zip and atomically replaces <name>.xmascard (previous version -> .backups/)."""
    dest = path_for(name)
    try:
        if total == 0:
            raise BadProject("empty body")
        validate_zip(Path(tmp))
        if dest.exists():
            bdir = PROJECTS_DIR / ".backups"
            bdir.mkdir(exist_ok=True)
            shutil.copy2(dest, bdir / dest.name)
        os.replace(tmp, dest)
    except BaseException:
        abort_upload(tmp)
        raise
    st = dest.stat()
    return {"name": dest.name[: -len(EXT)], "updatedAt": int(st.st_mtime * 1000), "size": st.st_size}


def delete(name: str) -> bool:
    p = path_for(name)
    if not p.exists():
        return False
    tdir = PROJECTS_DIR / ".trash"
    tdir.mkdir(exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    os.replace(p, tdir / f"{p.name[: -len(EXT)]}.{stamp}{EXT}")
    housekeeping()
    return True


_thumb_cache: dict[str, tuple[float, bytes, str]] = {}


def thumbnail(name: str) -> tuple[bytes, str] | None:
    p = path_for(name)
    if not p.exists():
        raise FileNotFoundError(name)
    mtime = p.stat().st_mtime
    hit = _thumb_cache.get(str(p))
    if hit and hit[0] == mtime:
        return hit[1], hit[2]
    try:
        with zipfile.ZipFile(p) as z:
            names = set(z.namelist())
            for t in THUMB_NAMES:
                if t in names:
                    data = z.read(t)
                    ext = t.rsplit(".", 1)[-1].lower()
                    mime = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}[ext]
                    _thumb_cache[str(p)] = (mtime, data, mime)
                    return data, mime
    except zipfile.BadZipFile:
        return None
    return None


def read_bytes_io(name: str) -> io.BufferedReader:
    p = path_for(name)
    if not p.exists():
        raise FileNotFoundError(name)
    return open(p, "rb")
