"""Project storage: <PROJECTS_DIR>/<name>.gluesday (zip: project.json + assets/...).

Older files from before the rename (the app was "Cut & Paste Christmas") are <name>.xmascard with the same layout.
They are listed, loaded, given thumbnails and deleted exactly like .gluesday files: a name resolves to
<name>.gluesday if it exists, else <name>.xmascard. Saving always writes <name>.gluesday and moves an old
same-name .xmascard into .backups/, so the list shows one entry per name.

Safety: names are validated (no separators, no '..', no Windows reserved names / trailing dots), every path is
resolved and checked to stay inside PROJECTS_DIR, writes are atomic (temp file + os.replace), the previous
version is kept in .backups/ and DELETE moves the file to .trash/ instead of destroying it (.trash keeps the newest
40 entries for 30 days).
"""
from __future__ import annotations

import io
import logging
import os
import re
import shutil
import tempfile
import threading
import time
import unicodedata
import zipfile
from collections import OrderedDict
from pathlib import Path

from ai.config import PROJECTS_DIR
from swap import swap_in

log = logging.getLogger("ccc.projects")

EXT = ".gluesday"
LEGACY_EXTS = (".xmascard",)  # read, listed and deleted; never written
EXTS = (EXT, *LEGACY_EXTS)  # preference order when both exist for one name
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
        items = sorted((p for p in _glob_projects(tdir) if p.is_file()), key=lambda p: p.stat().st_mtime, reverse=True)
        for i, p in enumerate(items):
            if i >= TRASH_KEEP_MAX or now - p.stat().st_mtime > TRASH_KEEP_DAYS * 86400:
                try:
                    p.unlink()
                except OSError:
                    pass
    for ext in EXTS:
        for p in PROJECTS_DIR.glob(".upload-*" + ext + ".part"):
            try:
                if now - p.stat().st_mtime > 86400:
                    p.unlink()
            except OSError:
                pass


def _ext_of(filename: str) -> str | None:
    """The project extension a file name ends with (case-insensitive), or None."""
    low = filename.lower()
    return next((e for e in EXTS if low.endswith(e)), None)


def _stem(p: Path) -> str:
    """'Family.gluesday' / 'Family.xmascard' -> 'Family'."""
    ext = _ext_of(p.name)
    return p.name[: -len(ext)] if ext else p.stem


def _glob_projects(folder: Path):
    """Every project file (any extension) directly in `folder`."""
    for ext in EXTS:
        yield from folder.glob("*" + ext)


def clean_name(name: str) -> str:
    name = unicodedata.normalize("NFC", (name or "").strip())
    ext = _ext_of(name)
    if ext:
        name = name[: -len(ext)].strip()
    if not name or len(name) > 120:
        raise BadName("project name must be 1-120 characters")
    if _BAD.search(name):
        raise BadName('project name may not contain < > : " / \\ | ? * or control characters')
    if name in (".", "..") or name.startswith(".") or name.endswith((".", " ")):
        raise BadName("project name may not start with '.' or end with '.' or a space")
    if name.split(".")[0].upper() in _RESERVED:
        raise BadName("that name is reserved by Windows")
    return name


def _paths_for(name: str) -> list[Path]:
    """Every file <name> could be stored in, preferred first: <name>.gluesday, then the older <name>.xmascard."""
    n = clean_name(name)
    root = PROJECTS_DIR.resolve()
    out = []
    for ext in EXTS:
        p = (root / (n + ext)).resolve()
        if p.parent != root:
            raise BadName("invalid project name")
        out.append(p)
    return out


def save_path_for(name: str) -> Path:
    """Where a save of <name> goes: always <name>.gluesday."""
    return _paths_for(name)[0]


def path_for(name: str) -> Path:
    """The existing file of project <name>: <name>.gluesday if present, else an older <name>.xmascard.
    If neither exists, returns the .gluesday path (callers check .exists())."""
    paths = _paths_for(name)
    return next((p for p in paths if p.is_file()), paths[0])


def list_projects() -> list[dict]:
    ensure_dirs()
    by_name: dict[str, dict] = {}
    for p in _glob_projects(PROJECTS_DIR):  # .gluesday first, so it wins over a same-name .xmascard
        if not p.is_file():
            continue
        name = _stem(p)
        key = name.casefold()  # Windows file names are case-insensitive
        if key in by_name:
            continue
        st = p.stat()
        by_name[key] = {"name": name, "updatedAt": int(st.st_mtime * 1000), "size": st.st_size}
    out = list(by_name.values())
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
    save_path_for(name)
    fd, tmp = tempfile.mkstemp(prefix=".upload-", suffix=EXT + ".part", dir=PROJECTS_DIR)
    return os.fdopen(fd, "wb"), tmp


def abort_upload(tmp: str) -> None:
    try:
        os.unlink(tmp)
    except OSError:
        pass


def commit_upload(name: str, tmp: str, total: int) -> dict:
    """Validates the uploaded zip and atomically replaces <name>.gluesday (previous version -> .backups/).
    An older same-name <name>.xmascard is moved to .backups/ too: the .gluesday now replaces it."""
    dest, *legacy = _paths_for(name)
    bdir = PROJECTS_DIR / ".backups"
    try:
        if total == 0:
            raise BadProject("empty body")
        validate_zip(Path(tmp))
        if dest.exists():
            bdir.mkdir(exist_ok=True)
            shutil.copy2(dest, bdir / dest.name)
        swap_in(tmp, dest)
    except BaseException:
        abort_upload(tmp)
        raise
    for old in legacy:
        if old.is_file():
            try:
                bdir.mkdir(exist_ok=True)
                os.replace(old, bdir / old.name)
            except OSError as e:  # the save itself succeeded; the list prefers the .gluesday anyway
                log.warning("could not move %s to .backups: %s", old.name, e)
    _forget_thumb(dest, *legacy)
    st = dest.stat()
    return {"name": _stem(dest), "updatedAt": int(st.st_mtime * 1000), "size": st.st_size}


def delete(name: str) -> bool:
    """Moves <name>.gluesday and any older same-name <name>.xmascard to .trash/ (else the old file would
    reappear in the list)."""
    found = [p for p in _paths_for(name) if p.is_file()]
    if not found:
        return False
    tdir = PROJECTS_DIR / ".trash"
    tdir.mkdir(exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    for p in found:
        ext = _ext_of(p.name) or p.suffix
        os.replace(p, tdir / f"{_stem(p)}.{stamp}{ext}")
    _forget_thumb(*found)
    housekeeping()
    return True


THUMB_MAX_BYTES = 8 * 1024 ** 2  # a larger "thumbnail" is not one the app wrote: the list shows the card without
THUMB_CACHE_ITEMS = 64
THUMB_CACHE_BYTES = 32 * 1024 ** 2
_thumb_cache: OrderedDict[str, tuple[float, bytes, str]] = OrderedDict()  # oldest use first
_thumb_lock = threading.Lock()


def _remember_thumb(key: str, value: tuple[float, bytes, str]) -> None:
    with _thumb_lock:
        _thumb_cache[key] = value
        _thumb_cache.move_to_end(key)
        while len(_thumb_cache) > THUMB_CACHE_ITEMS or sum(len(v[1]) for v in _thumb_cache.values()) > THUMB_CACHE_BYTES:
            _thumb_cache.popitem(last=False)


def _forget_thumb(*paths: Path) -> None:
    with _thumb_lock:
        for p in paths:
            _thumb_cache.pop(str(p), None)


def thumbnail(name: str) -> tuple[bytes, str] | None:
    p = path_for(name)
    if not p.exists():
        raise FileNotFoundError(name)
    mtime = p.stat().st_mtime
    hit = _thumb_cache.get(str(p))
    if hit and hit[0] == mtime:
        _remember_thumb(str(p), hit)
        return hit[1], hit[2]
    try:
        with zipfile.ZipFile(p) as z:
            names = set(z.namelist())
            for t in THUMB_NAMES:
                if t in names:
                    if z.getinfo(t).file_size > THUMB_MAX_BYTES:
                        return None
                    data = z.read(t)
                    ext = t.rsplit(".", 1)[-1].lower()
                    mime = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}[ext]
                    _remember_thumb(str(p), (mtime, data, mime))
                    return data, mime
    except zipfile.BadZipFile:
        return None
    return None


def read_bytes_io(name: str) -> io.BufferedReader:
    p = path_for(name)
    if not p.exists():
        raise FileNotFoundError(name)
    return open(p, "rb")
