"""Gluesday - the app's log file, the backend's crash handlers and its unclean-shutdown marker.

The frontend ships its log entries here (POST /api/log). They are written to <logs>/app.log as plain text, so a
crash can be read in Notepad. Files in the log folder (backend/logs, or CCC_LOG_DIR):

  app.log           the frontend's log: one line per entry, stack and details on indented lines below it.
                    2 MB x 5 rotated copies (app.log.1 is the newest old one, app.log.5 the oldest).
  crash.log         faulthandler output: a Python traceback of every thread when the backend dies of a native
                    crash (a torch/CUDA segfault, an access violation), plus uncaught main-thread exceptions.
                    Each run starts with a "===== backend pid N started ... =====" line.
  backend.running   the unclean-shutdown marker. Written at start-up, touched every 30 s, removed on a clean
                    shutdown. Found at start-up while its process is gone: the previous backend crashed
                    (see startup(); /api/health reports it as previous_crash).

Endpoints (an APIRouter that server.py mounts):
  POST /api/log         {session, entries:[{t, level, source, msg, stack?, data?, seq?}]} -> {ok, acked, written}
  GET  /api/log         ?session=<id>&tail=<n> | ?file=server  -> {path, folder, lines, ...}
  POST /api/log/open    {which: 'app'|'server'|'folder'}: opens a fixed file in its default viewer, or the folder

Nothing here imports torch: server.py installs the crash handlers before its heavy imports.
"""
from __future__ import annotations

import collections
import datetime as _dt
import faulthandler
import json
import logging
import logging.handlers
import math
import os
import re
import subprocess
import sys
import threading
import time
import traceback
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool

log = logging.getLogger("ccc.applog")

# ------------------------------------------------------------------------------------------------
# limits and names
# ------------------------------------------------------------------------------------------------
MAX_BODY = 512 * 1024          # POST /api/log body
MAX_ENTRIES = 200              # entries per POST
MAX_MSG = 8 * 1024             # bytes of one message (longer ones are cut, not refused)
MAX_STACK = 16 * 1024          # bytes of one stack
MAX_DATA = 4 * 1024            # bytes of one entry's data (as JSON)
MAX_FIELD = 200                # source, header fields
APP_LOG = "app.log"
SERVER_LOG = "server.log"
CRASH_LOG = "crash.log"
CONSOLE_ERR_LOG = "console.err.log"
MARKER = "backend.running"
APP_LOG_BYTES = 2_000_000
APP_LOG_BACKUPS = 5
CRASH_LOG_MAX = 1_000_000      # crash.log is moved to crash.log.1 at start-up once it is bigger than this
DEFAULT_TAIL = 2000
MAX_TAIL = 20000
BEAT_S = 30                    # the marker's mtime is the backend's last sign of life
SHUTDOWN_WINDOW_S = 3600       # Windows shut down within this long after the last beat: not a crash
RESTART_GRACE_S = 120          # a backend started by hand, replaced this soon after its last beat: a restart
INDENT = "    "
CRASH_SEP = "===== backend pid "

SESSION_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$")
_SOURCE_BAD = re.compile(r"[^A-Za-z0-9_.:/-]")
# control characters (line breaks are split off before this), bidi overrides and the BOM: shown escaped
_ESCAPE_RE = re.compile(r"[\x00-\x08\x0b-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]")
_LEVELS = {"debug": "DEBUG", "trace": "DEBUG", "info": "INFO", "log": "INFO", "warn": "WARN", "warning": "WARN",
           "error": "ERROR", "fatal": "CRITICAL", "critical": "CRITICAL", "crash": "CRITICAL"}
# characters JSON may leave raw that would break or disguise a line: written as \uXXXX (still valid JSON)
_JSON_ODD_RE = re.compile("[%s]" % "".join(re.escape(chr(c)) for c in (*range(0x7F, 0xA0), 0x2028, 0x2029,
    0x200E, 0x200F, *range(0x202A, 0x202F), *range(0x2066, 0x206A), 0xFEFF)))
_HEADER_KINDS = {"header", "session-header", "session_header", "sessionHeader", "session-start", "session"}
_ENTRY_LINE = re.compile(r"^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3})  ([A-Z]+) *  (\S+)  (\S+)(?:  (.*))?$")
_HEADER_LINE = re.compile(r"^===== session (\S+) started (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)?")
_IS_WINDOWS = os.name == "nt"


# ------------------------------------------------------------------------------------------------
# state
# ------------------------------------------------------------------------------------------------
class _Writer:
    """app.log with rotation. One write = one entry's block, so rotation never splits an entry."""

    def __init__(self, path: Path, max_bytes: int, backups: int):
        self.path = path
        self.h = logging.handlers.RotatingFileHandler(path, maxBytes=max_bytes, backupCount=backups,
                                                      encoding="utf-8", errors="backslashreplace", delay=True)
        self.h.setFormatter(logging.Formatter("%(message)s"))

    def write(self, block: str) -> None:
        self.h.handle(logging.LogRecord("gluesday.app", logging.INFO, __file__, 0, block, None, None))

    def close(self) -> None:
        self.h.close()


class _State:
    def __init__(self) -> None:
        self.log_dir: Path = Path(__file__).resolve().parent / "logs"
        self.allowed_origins: set[str] = set()
        self.allowed_hosts: set[str] = {"localhost", "127.0.0.1", "::1"}
        self.writer: _Writer | None = None
        self.app_log_bytes = APP_LOG_BYTES
        self.app_log_backups = APP_LOG_BACKUPS
        self.started_ms = int(time.time() * 1000)
        # per session: the seqs written by this process, and (lazily, for entries older than this process) the
        # first lines already in the files, so re-sent entries are not written twice
        self.seqs: collections.OrderedDict[str, set[int]] = collections.OrderedDict()
        self.file_firsts: collections.OrderedDict[str, set[str]] = collections.OrderedDict()
        # crash handlers
        self.crash_file = None
        self.prev_crash_section: str | None = None   # crash.log text of the previous run (read before ours)
        self.prev_crash_mtime: float | None = None
        self.prev_crash_pid: int | None = None       # the pid on that section's '===== backend pid' line
        self.orig_excepthook = None
        self.orig_threading_hook = None
        # marker
        self.previous_crash: dict | None = None
        self.owns_marker = False
        self.beat_stop = threading.Event()
        self.beat_thread: threading.Thread | None = None
        self.ctrl_handler = None


_state = _State()


def configure(log_dir: Path | str, allowed_origins: Iterable[str] = (), *, app_log_bytes: int = APP_LOG_BYTES,
              app_log_backups: int = APP_LOG_BACKUPS) -> None:
    """Sets the log folder and the origins allowed to write to the log (besides same-origin requests)."""
    st = _state
    st.log_dir = Path(log_dir)
    st.log_dir.mkdir(parents=True, exist_ok=True)
    st.allowed_origins = {o.strip().rstrip("/").lower() for o in allowed_origins if o and o.strip()}
    st.allowed_hosts = {"localhost", "127.0.0.1", "::1"} | {_hostname(o.split("://", 1)[-1]) for o in st.allowed_origins}
    st.app_log_bytes, st.app_log_backups = app_log_bytes, app_log_backups
    if st.writer is not None:
        st.writer.close()
    st.writer = _Writer(st.log_dir / APP_LOG, app_log_bytes, app_log_backups)
    st.started_ms = int(time.time() * 1000)
    st.seqs.clear()
    st.file_firsts.clear()


def _writer() -> _Writer:
    if _state.writer is None:
        _state.log_dir.mkdir(parents=True, exist_ok=True)
        _state.writer = _Writer(_state.log_dir / APP_LOG, _state.app_log_bytes, _state.app_log_backups)
    return _state.writer


# ------------------------------------------------------------------------------------------------
# formatting (pure)
# ------------------------------------------------------------------------------------------------
def _esc(s: str) -> str:
    return _ESCAPE_RE.sub(lambda m: ("\\x%02x" if ord(m.group()) <= 0xFF else "\\u%04x") % ord(m.group()), s)


def _clean(s: Any) -> str:
    """Any value -> str that encodes as UTF-8 (lone surrogates from JSON are shown escaped)."""
    if not isinstance(s, str):
        s = "" if s is None else str(s)
    return s.encode("utf-8", "backslashreplace").decode("utf-8")


def split_lines(s: Any) -> list[str]:
    """Text -> safe single lines. Every kind of line break (\\n, \\r, \\u2028, \\x85, \\v, \\f, ...) splits, other
    control characters are shown escaped, so text can never start a line of its own in the file."""
    return [_esc(x) for x in _clean(s).splitlines()] or [""]


def _cap(s: str, limit: int) -> str:
    b = s.encode("utf-8")
    if len(b) <= limit:
        return s
    cut = b[:max(0, limit - 32)].decode("utf-8", "ignore")
    return f"{cut} ...[{len(b) - len(cut.encode('utf-8'))} bytes cut]"


def _one_line(v: Any, limit: int = MAX_FIELD) -> str:
    return " ".join(x.strip() for x in split_lines(_cap(_clean(v), limit)) if x.strip())


def _ms(t: Any) -> int:
    """Client time (ms since 1970, or an ISO string) -> ms. Missing, invalid or absurd: now."""
    ms = None
    if isinstance(t, (int, float)) and not isinstance(t, bool) and math.isfinite(t):
        ms = int(round(t))
    elif isinstance(t, str) and t:
        try:
            ms = int(round(_dt.datetime.fromisoformat(t.strip().replace("Z", "+00:00")).timestamp() * 1000))
        except (ValueError, OverflowError, OSError):
            ms = None
    if ms is None or not (946_684_800_000 <= ms <= 4_102_444_800_000):  # 2000..2100
        ms = int(time.time() * 1000)
    return ms


def local_time(ms: int) -> str:
    """ms since 1970 -> local 'YYYY-MM-DD HH:MM:SS.mmm'."""
    return _dt.datetime.fromtimestamp(ms // 1000).strftime("%Y-%m-%d %H:%M:%S") + ".%03d" % (ms % 1000)


def _level(v: Any) -> str:
    return _LEVELS.get(str(v).strip().lower(), "INFO") if v is not None else "INFO"


def _source(v: Any) -> str:
    s = _SOURCE_BAD.sub("", _clean(v))[:24]
    return s or "app"


def _data_json(d: Any) -> str:
    """Compact JSON on one line (like the frontend's JSON.stringify), at most 4 KB."""
    try:
        s = json.dumps(d, ensure_ascii=False, separators=(",", ":"), default=str)
    except (ValueError, TypeError, RecursionError):
        s = '"(data could not be written)"'
    s = _JSON_ODD_RE.sub(lambda m: "\\u%04x" % ord(m.group()), _clean(s))
    return " ".join(split_lines(_cap(s, MAX_DATA)))  # json.dumps escapes \n, \r and other C0 characters


def is_header(e: Any) -> bool:
    """The session header: kind/type 'header' on the entry or its data, header:true, or data with both a
    user agent and a build/version (the first entry the frontend writes)."""
    if not isinstance(e, dict):
        return False
    if e.get("header") is True or e.get("kind") in _HEADER_KINDS or e.get("type") in _HEADER_KINDS:
        return True
    d = e.get("data")
    if isinstance(d, dict):
        if d.get("kind") in _HEADER_KINDS or d.get("type") in _HEADER_KINDS:
            return True
        if ("ua" in d or "userAgent" in d) and ("build" in d or "buildId" in d or "version" in d):
            return True
    return False


def _browser(ua: str) -> str:
    for pat, name in ((r"Edg[A-Za-z]*/(\d+)", "Edge"), (r"OPR/(\d+)", "Opera"), (r"Firefox/(\d+)", "Firefox"),
                      (r"Chrom(?:e|ium)/(\d+)", "Chrome"), (r"Version/(\d+)[\d.]* .*Safari/", "Safari")):
        m = re.search(pat, ua)
        if m:
            return f"{name} {m.group(1)}" + (" headless" if "Headless" in ua else "")
    return _one_line(ua, 60)


def _num(v: Any) -> str | None:
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)) and math.isfinite(v):
        return f"{v:g}"
    s = _one_line(v, 20)
    return s or None


def _screen(d: dict) -> str | None:
    s = d.get("screen")
    w = h = dpr = None
    if isinstance(s, dict):
        w, h, dpr = s.get("w", s.get("width")), s.get("h", s.get("height")), s.get("dpr")
    elif isinstance(s, (list, tuple)) and len(s) >= 2:
        w, h = s[0], s[1]
    elif isinstance(s, str) and s.strip():
        txt = _one_line(s, 40)
        dpr = d.get("dpr", d.get("devicePixelRatio"))
        return txt + (f"@{_num(dpr)}" if _num(dpr) and "@" not in txt else "")
    dpr = d.get("dpr", d.get("devicePixelRatio", dpr))
    if _num(w) is None or _num(h) is None:
        return None
    return f"{_num(w)}x{_num(h)}" + (f"@{_num(dpr)}" if _num(dpr) else "")


def format_header(session: str, e: dict) -> str:
    """'===== session s-7f3k2a started 2026-12-18 21:42:03 · build … · Edge 143 · 1920x1080@1.25 ====='
    plus the full header data on an indented line. The frontend writes that text as the header's msg; it is
    used as it is when it names this session, else the line is built from the data."""
    d = e.get("data") if isinstance(e.get("data"), dict) else {}
    msg = _one_line(e.get("msg", e.get("message", "")), 600)
    if msg.startswith(f"session {session} "):
        out = [f"===== {msg} ====="]
        if d:
            out.append(INDENT + "data: " + _data_json(d))
        return "\n".join(out)
    parts = [f"session {session} started {local_time(_ms(e.get('t')))[:19]}"]
    version = d.get("version")
    build = d.get("build", d.get("buildId"))
    if isinstance(build, dict):
        build = " ".join(str(v) for v in build.values() if v not in (None, ""))
    if version not in (None, ""):
        parts.append("v" + _one_line(version, 40).lstrip("v"))
    if build not in (None, ""):
        parts.append("build " + _one_line(build, 80))
    ua = d.get("ua", d.get("userAgent"))
    if isinstance(ua, str) and ua.strip():
        parts.append(_browser(ua))
    scr = _screen(d)
    if scr:
        parts.append(scr)
    out = ["===== " + " · ".join(parts) + " ====="]
    if msg and msg.lower() not in ("session", "session start", "session started", "session header"):
        out.append(INDENT + msg)
    if d:
        out.append(INDENT + "data: " + _data_json(d))
    return "\n".join(out)


def format_entry(session: str, e: dict) -> str:
    """One entry -> its block in app.log, without the trailing newline. The same text as the frontend's
    formatEntry() (app/src/diag/log.ts), so the log viewer can merge the file with the browser's copy:

        2026-12-18 21:42:03.123  ERROR  s-7f3k2a  render  first line of the message  {"data":"as JSON"}
            more lines of the message
            TypeError: ... (the stack, line by line)
            at Rx (http://127.0.0.1:8765/assets/main-D849ZfZh.js:1:23456)

    Every line after the first is indented, and line breaks of any kind in the text only ever start such an
    indented line, so nothing an entry contains can pass for another entry."""
    if is_header(e):
        return format_header(session, e)
    msg = split_lines(_cap(_clean(e.get("msg", e.get("message", ""))), MAX_MSG))
    first = f"{local_time(_ms(e.get('t')))}  {_level(e.get('level')):<5}  {session}  {_source(e.get('source'))}  {msg[0]}"
    if "data" in e:
        first += "  " + _data_json(e["data"])
    more = msg[1:]
    stack = e.get("stack")
    if stack:
        more += split_lines(_cap(_clean(stack), MAX_STACK))
    return "\n".join([first] + [INDENT + x.strip() for x in more if x.strip()])


# ------------------------------------------------------------------------------------------------
# writing
# ------------------------------------------------------------------------------------------------
def _first_lines_in_files(session: str) -> set[str]:
    """First lines of the session's entries already in app.log and its rotated copies (cached per session)."""
    st = _state
    got = st.file_firsts.get(session)
    if got is None:
        got = set()
        for p in _app_log_files():
            text = _read_text(p)
            if session in text:
                got |= {b["lines"][0] for b in _blocks(text.splitlines()) if b["session"] == session}
        st.file_firsts[session] = got
        while len(st.file_firsts) > 16:
            st.file_firsts.popitem(last=False)
    return got


def write_entries(session: str, entries: list) -> tuple[int, int | None]:
    """Writes the entries to app.log. Returns (written, acked): acked is the highest `seq` in the batch (None if
    no entry has one).

    Entries sent twice are written once: an entry whose seq this process already wrote for the session is
    skipped (the browser re-sends what it never saw acknowledged, e.g. a pagehide keepalive batch). Seqs are
    matched one by one, not as a high-water mark, because a keepalive batch carries only the newest entries and
    the gap before it arrives later. An entry older than this process (the backend restarted in between) is
    skipped if the files already hold the same line."""
    st = _state
    w = _writer()
    seen = st.seqs.get(session)
    if seen is None:
        seen = st.seqs[session] = set()
    st.seqs.move_to_end(session)
    while len(st.seqs) > 64:
        st.seqs.popitem(last=False)
    acked: int | None = None
    written = 0
    for e in entries:
        if not isinstance(e, dict):
            continue
        seq = e.get("seq")
        seq = seq if isinstance(seq, int) and not isinstance(seq, bool) else None
        if seq is not None:
            acked = seq if acked is None else max(acked, seq)
            if seq in seen:
                continue
            seen.add(seq)
        try:
            block = format_entry(session, e)
        except Exception as ex:  # noqa: BLE001  (never lose the rest of the batch over one odd entry)
            log.warning("unreadable log entry: %s", ex)
            block = f"{local_time(_ms(None))}  ERROR  {session}  log  (unreadable log entry: {type(ex).__name__})"
        if _ms(e.get("t")) < st.started_ms and block.split("\n", 1)[0] in _first_lines_in_files(session):
            continue
        w.write(block)
        written += 1
    if len(seen) > 5000:  # keep the newest; the browser only ever re-sends its last few hundred
        keep = sorted(seen)[-2500:]
        seen.clear()
        seen.update(keep)
    return written, acked


# ------------------------------------------------------------------------------------------------
# reading
# ------------------------------------------------------------------------------------------------
def _app_log_files() -> list[Path]:
    """app.log and its rotated copies, oldest first."""
    d = _state.log_dir
    files = [d / f"{APP_LOG}.{i}" for i in range(_state.app_log_backups, 0, -1)] + [d / APP_LOG]
    return [p for p in files if p.is_file()]


def _read_text(p: Path) -> str:
    try:
        return p.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _blocks(lines: list[str]) -> list[dict]:
    """Lines -> blocks: an entry or header line with the indented lines below it."""
    out: list[dict] = []
    cur: dict | None = None
    for ln in lines:
        m = _ENTRY_LINE.match(ln)
        h = None if m else _HEADER_LINE.match(ln)
        if m or h:
            cur = {"session": m.group(3) if m else h.group(1), "lines": [ln], "m": m, "h": h}
            out.append(cur)
        elif cur is None:
            cur = {"session": None, "lines": [ln], "m": None, "h": None}
            out.append(cur)
        else:
            cur["lines"].append(ln)
    return out


def _parse_ms(text: str | None, fmt: str) -> int | None:
    if not text:
        return None
    try:
        return int(round(_dt.datetime.strptime(text, fmt).timestamp() * 1000))
    except (ValueError, OverflowError, OSError):
        return None


def _entry_of(b: dict) -> dict:
    more = [x[len(INDENT):] if x.startswith(INDENT) else x for x in b["lines"][1:]]
    if b["m"]:
        m = b["m"]
        return {"t": _parse_ms(m.group(1), "%Y-%m-%d %H:%M:%S.%f"), "level": m.group(2), "session": m.group(3),
                "source": m.group(4), "msg": m.group(5) or "", "more": more, "header": False}
    if b["h"]:
        return {"t": _parse_ms(b["h"].group(2), "%Y-%m-%d %H:%M:%S"), "level": "INFO", "session": b["session"],
                "source": "session", "msg": b["lines"][0], "more": more, "header": True}
    return {"t": None, "level": "INFO", "session": None, "source": "", "msg": b["lines"][0], "more": more,
            "header": False}


def _tail_blocks(blocks: list[dict], tail: int) -> tuple[list[dict], bool]:
    picked: list[dict] = []
    n = 0
    for b in reversed(blocks):
        if n + len(b["lines"]) > tail:
            if not picked:  # one block bigger than the whole tail: keep its end
                picked.append({**b, "lines": b["lines"][-tail:]})
            return picked[::-1], True
        picked.append(b)
        n += len(b["lines"])
    return picked[::-1], False


def read_app_log(session: str | None = None, tail: int = DEFAULT_TAIL) -> dict:
    """The last `tail` lines of app.log (whole entries), or of one session's entries across app.log and its
    rotated copies."""
    blocks: list[dict] = []
    files = _app_log_files()
    if session is None:
        for p in reversed(files):  # newest first, until there are enough lines
            blocks = _blocks(_read_text(p).splitlines()) + blocks
            if sum(len(b["lines"]) for b in blocks) >= tail:
                break
    else:
        for p in files:
            text = _read_text(p)
            if session not in text:
                continue
            blocks += [b for b in _blocks(text.splitlines()) if b["session"] == session]
    picked, truncated = _tail_blocks(blocks, tail)
    d = _state.log_dir
    return {
        "path": redact(str((d / APP_LOG).resolve())),  # shown under the log, so that a person can find the file
        "session": session,
        "lines": [redact(ln) for b in picked for ln in b["lines"]],
        "entries": [{**e, "msg": redact(e["msg"]), "more": [redact(x) for x in e["more"]]} for e in map(_entry_of, picked)],
        "truncated": truncated,
        "files": [p.name for p in files],
    }


def _tail_lines(p: Path, n: int, max_bytes: int = 4_000_000) -> list[str]:
    try:
        size = p.stat().st_size
        with open(p, "rb") as f:
            if size > max_bytes:
                f.seek(size - max_bytes)
            raw = f.read()
    except OSError:
        return []
    lines = raw.decode("utf-8", errors="replace").splitlines()
    if size > max_bytes and lines:
        lines = lines[1:]  # started mid-line
    return lines[-n:] if n > 0 else []


def _short_name(path: str) -> str:
    """The same folder with Windows' short names (C:\\Users\\SOMEBO~1), or "" where there are none."""
    if not _IS_WINDOWS:
        return ""
    try:
        import ctypes
        buf = ctypes.create_unicode_buffer(1024)
        n = ctypes.windll.kernel32.GetShortPathNameW(path, buf, len(buf))
        return buf.value if 0 < n < len(buf) else ""
    except Exception:  # noqa: BLE001
        return ""


def _home_dirs() -> list[str]:
    homes = {os.environ.get("USERPROFILE", ""), os.environ.get("HOME", "")}
    try:
        homes.add(str(Path.home()))
    except RuntimeError:
        pass
    homes |= {_short_name(h) for h in homes if h}
    homes = {h.rstrip("\\/") for h in homes}
    return sorted((h for h in homes if len(h) > 3), key=len, reverse=True)  # never a bare drive or "/"


def _home_pattern(homes: Iterable[str]) -> re.Pattern:
    """Each home folder in every spelling a log can hold: / or \\ between its parts, doubled as often as repr() and
    JSON did it, and the %20 form of an address."""
    def spellings(h: str) -> str:
        return r"(?:\\+|/+)".join(f"(?:{re.escape(x)}|{re.escape(quote(x))})" for x in re.split(r"[\\/]+", h))
    return re.compile("|".join(map(spellings, homes)) or r"(?!)", re.IGNORECASE)


_home_re: re.Pattern | None = None


def redact(text: str) -> str:
    """The user's home folder (and so their Windows user name) in a log -> %USERPROFILE%, so the text
    can be copied into a bug report as it is. The files on disk are left as they are."""
    global _home_re
    if _home_re is None:
        _home_re = _home_pattern(_home_dirs())
    return _home_re.sub("%USERPROFILE%", text)


def read_server_log(tail: int = DEFAULT_TAIL) -> dict:
    """The backend's own logs: the tail of server.log, then crash.log and console.err.log (home folder hidden).
    `lines` has all three (the other two under a '===== crash.log =====' line, if they have anything);
    `sections` has them apart."""
    d = _state.log_dir
    sections = []
    for name, n in ((SERVER_LOG, tail), (CRASH_LOG, 300), (CONSOLE_ERR_LOG, 300)):
        p = d / name
        lines = [redact(x) for x in _tail_lines(p, n)]
        sections.append({"name": name, "exists": p.is_file(), "lines": lines})
    lines = list(sections[0]["lines"])
    for s in sections[1:]:
        if any(x.strip() for x in s["lines"]):
            lines += ["", f"===== {s['name']} (last {len(s['lines'])} lines) =====", *s["lines"]]
    return {"path": redact(str((d / SERVER_LOG).resolve())), "lines": lines, "sections": sections}


# ------------------------------------------------------------------------------------------------
# request checks
# ------------------------------------------------------------------------------------------------
def _hostname(host: str) -> str:
    host = host.strip().lower()
    if host.startswith("["):
        return host[1:host.find("]")] if "]" in host else host[1:]
    return host.rsplit(":", 1)[0] if host.count(":") == 1 else host


def _check_request(request: Request, *, need_json: bool) -> None:
    """Blocks other websites: a request that carries an Origin must come from the app itself (or the dev
    server); the Host must be this machine (DNS rebinding); writes must be application/json (an HTML form or
    a no-cors fetch cannot send that without a CORS preflight, which other origins fail)."""
    host = request.headers.get("host")
    if host is not None and _hostname(host) not in _state.allowed_hosts:
        raise HTTPException(403, "requests to the log must come from this computer")
    origin = request.headers.get("origin")
    if origin is not None and origin.strip().rstrip("/").lower() not in _state.allowed_origins:
        raise HTTPException(403, "origin not allowed")
    if need_json:
        ct = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
        if ct != "application/json":
            raise HTTPException(415, "Content-Type must be application/json")


async def _read_body(request: Request, limit: int) -> bytes:
    cl = request.headers.get("content-length")
    if cl is not None:
        try:
            n = int(cl)
        except ValueError:
            raise HTTPException(400, "bad Content-Length")
        if n > limit:
            raise HTTPException(413, f"body larger than {limit // 1024} KB")
    buf = bytearray()
    async for chunk in request.stream():
        buf += chunk
        if len(buf) > limit:
            raise HTTPException(413, f"body larger than {limit // 1024} KB")
    return bytes(buf)


def _json_body(raw: bytes) -> Any:
    try:
        return json.loads(raw)
    except (ValueError, RecursionError):
        raise HTTPException(400, "body is not valid JSON")


# ------------------------------------------------------------------------------------------------
# endpoints
# ------------------------------------------------------------------------------------------------
router = APIRouter()


@router.post("/api/log")
async def post_log(request: Request):
    _check_request(request, need_json=True)
    payload = _json_body(await _read_body(request, MAX_BODY))
    if not isinstance(payload, dict):
        raise HTTPException(400, "body must be {session, entries}")
    session = payload.get("session")
    if not isinstance(session, str) or not SESSION_RE.match(session):
        raise HTTPException(400, "session must be 1-64 letters, digits or _ . : -")
    entries = payload.get("entries")
    if not isinstance(entries, list):
        raise HTTPException(400, "entries must be a list")
    if len(entries) > MAX_ENTRIES:
        raise HTTPException(413, f"at most {MAX_ENTRIES} entries per request")
    written, acked = await run_in_threadpool(_write_locked, session, entries)
    return {"ok": True, "acked": acked, "written": written}


_write_lock = threading.Lock()


def _write_locked(session: str, entries: list) -> tuple[int, int | None]:
    with _write_lock:
        return write_entries(session, entries)


@router.get("/api/log")
def get_log(request: Request, session: str | None = None, tail: int = DEFAULT_TAIL, file: str = "app"):
    _check_request(request, need_json=False)
    tail = max(1, min(tail, MAX_TAIL))
    if file == "server":
        return read_server_log(tail)
    if file != "app":
        raise HTTPException(400, "file must be 'app' or 'server'")
    if session is not None and session != "" and not SESSION_RE.match(session):
        raise HTTPException(400, "bad session id")
    return read_app_log(session or None, tail)


def _startfile(path: Path) -> None:
    os.startfile(str(path))  # type: ignore[attr-defined]  # Windows only


def _run_explorer(path: Path) -> None:
    explorer = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "explorer.exe"
    subprocess.Popen(f'"{explorer}" /select,"{path}"')  # a fixed path of ours, never user input


def _ensure_file(p: Path) -> Path:
    if not p.exists():
        p.parent.mkdir(parents=True, exist_ok=True)
        p.touch()
    return p


def _open_target(which: str) -> Path:
    d = _state.log_dir.resolve()
    if which == "folder":
        p = _ensure_file(d / APP_LOG)
        _run_explorer(p)
        return d
    p = _ensure_file(d / (APP_LOG if which == "app" else SERVER_LOG))
    _startfile(p)
    return p


@router.post("/api/log/open")
async def open_log(request: Request):
    """Opens app.log or server.log in the default viewer (normally Notepad), or the log folder in Explorer with
    app.log selected. Takes a name from a fixed list, never a path."""
    _check_request(request, need_json=True)
    payload = _json_body(await _read_body(request, 1024))
    if not isinstance(payload, dict) or set(payload) != {"which"} or payload["which"] not in ("app", "server",
                                                                                                "folder"):
        raise HTTPException(400, "body must be {which: 'app' | 'server' | 'folder'}")
    if not _IS_WINDOWS:
        raise HTTPException(501, "opening log files is only supported on Windows")
    which = payload["which"]
    try:
        await run_in_threadpool(_open_target, which)
    except OSError as ex:
        log.warning("could not open the %s log: %s", which, ex)
        raise HTTPException(500, f"could not open it: {ex.strerror or ex}")
    return {"ok": True, "which": which}


# ------------------------------------------------------------------------------------------------
# crash handlers
# ------------------------------------------------------------------------------------------------
def _now_text() -> str:
    return _dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _last_crash_section(p: Path) -> tuple[str, float | None, int | None]:
    """The text the previous run left in crash.log after its '===== backend pid' line, the file's mtime, and the
    pid on that line (None when there is none)."""
    try:
        mtime = p.stat().st_mtime
    except OSError:
        return "", None, None
    lines = _tail_lines(p, 100_000, max_bytes=256_000)
    pid = None
    for i in range(len(lines) - 1, -1, -1):
        if lines[i].startswith(CRASH_SEP):
            m = re.match(r"\s*(\d+)", lines[i][len(CRASH_SEP):])
            pid = int(m.group(1)) if m else None
            lines = lines[i + 1:]
            break
    return "\n".join(lines).strip(), mtime, pid


# what faulthandler / our excepthook write when the process dies of it
_FATAL_RE = re.compile(r"^(Fatal Python error|Windows fatal exception: (?!code 0x(?:e06d7363|406d1388))|"
                       r"Uncaught exception at )", re.M | re.I)


def _fatal_trace(m: dict) -> bool:
    """Did the run that left marker `m` write a fatal trace to crash.log as its last sign of life? (Its pid is on
    the section's line, and crash.log was written no earlier than its last beat: a trace the process lived on
    after was a handled exception, e.g. a C++ exception a library caught.)"""
    st = _state
    return bool(st.prev_crash_section and m.get("pid") and st.prev_crash_pid == m.get("pid")
                and st.prev_crash_mtime is not None and st.prev_crash_mtime >= m["beat"] - 1
                and _FATAL_RE.search(st.prev_crash_section))


def install_crash_handlers(log_dir: Path | str) -> None:
    """faulthandler -> <log_dir>/crash.log (all threads), so a native crash leaves a Python traceback; uncaught
    exceptions (main thread and other threads) are logged as CRITICAL. Call once, as early as possible."""
    st = _state
    if st.crash_file is not None:
        return
    d = Path(log_dir)
    d.mkdir(parents=True, exist_ok=True)
    st.log_dir = d
    p = d / CRASH_LOG
    st.prev_crash_section, st.prev_crash_mtime, st.prev_crash_pid = _last_crash_section(p)
    try:
        if p.is_file() and p.stat().st_size > CRASH_LOG_MAX:
            os.replace(p, d / (CRASH_LOG + ".1"))
    except OSError:
        pass
    f = open(p, "a", encoding="utf-8", errors="backslashreplace")
    f.write(f"\n{CRASH_SEP}{os.getpid()} started {_now_text()} =====\n")
    f.flush()
    st.crash_file = f
    faulthandler.enable(file=f, all_threads=True)
    st.orig_excepthook = sys.excepthook
    st.orig_threading_hook = threading.excepthook
    sys.excepthook = _excepthook
    threading.excepthook = _thread_excepthook


def uninstall_crash_handlers() -> None:
    """Undoes install_crash_handlers (tests)."""
    st = _state
    if st.crash_file is None:
        return
    faulthandler.disable()
    if st.orig_excepthook is not None:
        sys.excepthook = st.orig_excepthook
    if st.orig_threading_hook is not None:
        threading.excepthook = st.orig_threading_hook
    try:
        st.crash_file.close()
    except OSError:
        pass
    st.crash_file = None


def _excepthook(exc_type, exc, tb) -> None:
    st = _state
    if issubclass(exc_type, KeyboardInterrupt):
        (st.orig_excepthook or sys.__excepthook__)(exc_type, exc, tb)
        return
    try:
        log.critical("uncaught exception", exc_info=(exc_type, exc, tb))
        if st.crash_file is not None:
            st.crash_file.write(f"Uncaught exception at {_now_text()}:\n" + "".join(
                traceback.format_exception(exc_type, exc, tb)))
            st.crash_file.flush()
    except Exception:  # noqa: BLE001
        (st.orig_excepthook or sys.__excepthook__)(exc_type, exc, tb)


def _thread_excepthook(args) -> None:
    if args.exc_type is SystemExit:
        return
    try:
        name = args.thread.name if args.thread is not None else "?"
        log.critical("uncaught exception in thread %s", name,
                     exc_info=(args.exc_type, args.exc_value, args.exc_traceback))
    except Exception:  # noqa: BLE001
        (_state.orig_threading_hook or threading.__excepthook__)(args)


# ------------------------------------------------------------------------------------------------
# unclean-shutdown marker
# ------------------------------------------------------------------------------------------------
def _marker_path() -> Path:
    return _state.log_dir / MARKER


def _read_marker() -> dict | None:
    """{pid, started, beat} of the marker on disk (beat = its mtime), or None if there is none."""
    p = _marker_path()
    try:
        beat = p.stat().st_mtime
        raw = p.read_text(encoding="utf-8")
    except OSError:
        return None
    try:
        m = json.loads(raw)
        if not isinstance(m, dict):
            m = {}
    except ValueError:
        m = {}
    pid = m.get("pid")
    started = m.get("started")
    by = m.get("launched_by")
    return {"pid": pid if isinstance(pid, int) and not isinstance(pid, bool) else None,
            "started": float(started) if isinstance(started, (int, float)) and not isinstance(started, bool)
            else None,
            "beat": beat,
            "launched_by": by if isinstance(by, str) else None}


def _pid_alive(pid: int | None, started: float | None) -> bool:
    """Is the process that wrote the marker still running? (A reused pid of a newer process does not count.)"""
    if not pid or pid <= 0:
        return False
    try:
        import psutil
    except ImportError:
        return False  # psutil is in requirements.txt; never os.kill(pid, 0) on Windows: that terminates it
    try:
        if not psutil.pid_exists(pid):
            return False
        ct = psutil.Process(pid).create_time()
    except psutil.NoSuchProcess:
        return False
    except Exception:  # noqa: BLE001  (access denied: someone else's process, so not our backend)
        return False
    return started is None or ct <= started + 5


def _system_shutdown_time() -> float | None:
    """When Windows last shut down (HKLM\\...\\Control\\Windows\\ShutdownTime), as a Unix time."""
    if not _IS_WINDOWS:
        return None
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Windows") as k:
            v, _typ = winreg.QueryValueEx(k, "ShutdownTime")
        ft = int.from_bytes(bytes(v)[:8], "little")
        return ft / 1e7 - 11_644_473_600 if ft else None
    except Exception:  # noqa: BLE001
        return None


def _boot_time() -> float | None:
    try:
        import psutil

        return float(psutil.boot_time())
    except Exception:  # noqa: BLE001
        return None


def assess_marker(m: dict) -> tuple[str, str]:
    """('running' | 'system' | 'crash', why) for a marker left on disk."""
    if m.get("pid") == os.getpid():
        return "running", "this process"
    if _pid_alive(m.get("pid"), m.get("started")):
        return "running", f"pid {m.get('pid')} is still running"
    beat = m["beat"]
    sd = _system_shutdown_time()
    if sd is not None and sd >= beat - 5:
        if sd <= beat + SHUTDOWN_WINDOW_S:
            return "system", "Windows shut down or restarted while it ran"
        return "crash", "it stopped well before Windows shut down"
    bt = _boot_time()
    if bt is not None and bt > beat + 1:
        return "system", "the computer restarted while it ran (power cut or reset?)"
    return "crash", "no clean shutdown"


def _launcher() -> str:
    """Who started this backend: 'start.ps1' (it sets CCC_LAUNCHED_BY; its -Restart / -Stop remove the marker
    first) or 'hand' (dev.ps1, which also removes the marker on a clean stop, or python server.py: a restart there
    may kill the old process without a clean shutdown)."""
    v = os.environ.get("CCC_LAUNCHED_BY", "").strip()
    return v[:40] if v else "hand"


def _write_marker() -> None:
    p = _marker_path()
    tmp = p.with_name(MARKER + ".tmp")
    tmp.write_text(json.dumps({"pid": os.getpid(), "started": time.time(), "started_text": _now_text(),
                               "launched_by": _launcher()}), encoding="utf-8")
    os.replace(tmp, p)


def assess_previous(m: dict, now: float | None = None) -> tuple[str, str]:
    """assess_marker plus what crash.log says (the previous run's section must already be read):
    - a fatal trace of that very run, written as its last sign of life, is a crash even when Windows shut down
      soon after (the beat may be up to an hour older than the shutdown);
    - a backend started by hand (dev.ps1, python server.py) that is replaced within RESTART_GRACE_S of its last
      beat, without a fatal trace, was restarted on purpose (e.g. by an older dev.ps1 or a hand-run
      python server.py that killed it without removing the marker): 'restart', not a crash. (A kill without a trace in that window is not reported: dev runs only.)"""
    verdict, why = assess_marker(m)
    if verdict == "running":
        return verdict, why
    fatal = _fatal_trace(m)
    if verdict == "system" and fatal:
        return "crash", "it crashed (crash.log has its last words) before the computer shut down"
    t = time.time() if now is None else now
    if verdict == "crash" and not fatal and m.get("launched_by") == "hand" and 0 <= t - m["beat"] <= RESTART_GRACE_S:
        return "restart", "it was started by hand and replaced right after its last sign of life (a restart)"
    return verdict, why


def _remove_marker() -> None:
    st = _state
    if not st.owns_marker:
        return
    st.beat_stop.set()
    try:
        m = _read_marker()
        if m is None or m.get("pid") in (None, os.getpid()):
            _marker_path().unlink(missing_ok=True)
    except OSError:
        pass
    st.owns_marker = False


def _beat_loop(stop: threading.Event) -> None:
    p = _marker_path()
    while not stop.wait(BEAT_S):
        try:
            os.utime(p, None)
        except FileNotFoundError:
            return  # removed on purpose (start.ps1 -Restart): do not bring it back
        except OSError:
            pass


def _install_console_handler() -> None:
    """Closing the console window or shutting Windows down is not a crash: drop the marker. (Windows does not
    deliver the shutdown event to processes that loaded user32.dll; the ShutdownTime check covers that.)"""
    st = _state
    if not _IS_WINDOWS or st.ctrl_handler is not None:
        return
    try:
        import ctypes
        from ctypes import wintypes

        handler_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.DWORD)

        def handler(ctrl: int) -> bool:
            if ctrl in (2, 6):  # CTRL_CLOSE_EVENT, CTRL_SHUTDOWN_EVENT (not LOGOFF: that may be another user)
                try:
                    log.info("console closing / Windows shutting down: not a crash")
                    _remove_marker()
                except Exception:  # noqa: BLE001
                    pass
            return False  # let the next handler (the default one) end the process

        h = handler_type(handler)
        if ctypes.windll.kernel32.SetConsoleCtrlHandler(h, True):
            st.ctrl_handler = h  # keep the callback alive
    except Exception as ex:  # noqa: BLE001
        log.debug("no console handler: %s", ex)


def startup(*, console_handler: bool = True) -> dict | None:
    """Call at backend start-up (lifespan). Reports a backend that died without a clean shutdown, then writes
    this process's marker. Returns previous_crash (also served by /api/health), or None."""
    st = _state
    st.previous_crash = None
    if st.prev_crash_section is None:  # crash handlers not installed (tests): read crash.log now
        st.prev_crash_section, st.prev_crash_mtime, st.prev_crash_pid = _last_crash_section(st.log_dir / CRASH_LOG)
    m = _read_marker()
    if m is not None:
        verdict, why = assess_previous(m)
        if verdict == "running":
            log.warning("another backend seems to be running (%s): leaving its marker alone", why)
            return None
        if verdict == "system":
            log.info("the previous backend (pid %s) ended with the computer (%s): not a crash", m.get("pid"), why)
        elif verdict == "restart":
            log.info("the previous backend (pid %s) was restarted (%s): not a crash", m.get("pid"), why)
        else:
            tail = st.prev_crash_section or ""
            at = m["beat"]
            if tail and st.prev_crash_mtime and st.prev_crash_mtime > at:
                at = st.prev_crash_mtime
            tail = redact("\n".join(tail.splitlines()[-60:]))
            if len(tail.encode("utf-8")) > 8 * 1024:  # keep the end: the crashing thread's stack is last
                tail = "...\n" + tail.encode("utf-8")[-8 * 1024:].decode("utf-8", "ignore")
            st.previous_crash = {
                "at": int(at * 1000),
                "at_text": _dt.datetime.fromtimestamp(at).strftime("%Y-%m-%d %H:%M:%S"),
                "started": int(m["started"] * 1000) if m.get("started") else None,
                "pid": m.get("pid"),
                "reason": why,
                "crash_log_tail": tail,
            }
            log.error("the previous backend (pid %s) stopped unexpectedly around %s (%s)%s", m.get("pid"),
                      st.previous_crash["at_text"], why,
                      (". crash.log:\n" + tail) if tail else "; crash.log has no traceback (killed, out of memory "
                                                              "or power cut?)")
    try:
        _write_marker()
    except OSError as ex:
        log.warning("could not write %s: %s", MARKER, ex)
        return st.previous_crash
    st.owns_marker = True
    st.beat_stop.set()  # a beat thread of an earlier startup() call
    st.beat_stop = threading.Event()
    st.beat_thread = threading.Thread(target=_beat_loop, args=(st.beat_stop,), name="applog-beat", daemon=True)
    st.beat_thread.start()
    if console_handler:
        _install_console_handler()
    return st.previous_crash


def shutdown() -> None:
    """Call on a clean shutdown (lifespan exit): removes the marker."""
    _remove_marker()


def previous_crash() -> dict | None:
    """{at (ms), at_text, started (ms), pid, reason, crash_log_tail (text)} of a backend that crashed before this
    one started, or None."""
    return dict(_state.previous_crash) if _state.previous_crash else None


def previous_crash_for(request: Request) -> dict | None:
    """previous_crash() for /api/health: the crash.log tail only for the app itself (the log endpoints' Host and
    Origin rules); anyone else (another website, a DNS-rebinding page) gets the bare fact."""
    pc = previous_crash()
    if pc is None:
        return None
    try:
        _check_request(request, need_json=False)
    except HTTPException:
        pc.pop("crash_log_tail", None)
        pc.pop("reason", None)
    return pc
