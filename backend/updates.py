"""Is there a newer Gluesday, and (for a copy made by the setup program) fetching and starting the new setup.

The one thing the helper asks the internet for (requirement NFR-212): the latest release of the one repository, at most
once in 24 hours, in a thread of its own, with a short time limit. It sends nothing about the user or the computer: the
plain name "Gluesday" as User-Agent, no id, no version, no cookie. No release, no network or an odd answer: nothing is
said and one line goes into the log.

A release carries Gluesday-Setup-x64.exe, Gluesday-Setup-arm64.exe and latest.json (scripts/installer/README.md):
    {"version": "1.1.0", "files": {"x64": {"name": "Gluesday-Setup-x64.exe", "sha256": "...", "size": 123}, ...}}

What is fetched (NFR-213): only files of that repository's releases over https, redirects only to GitHub's own file
hosts, never more than the size latest.json names, into a temporary folder, and it is started only when its SHA-256
is the one in latest.json. Nothing here is taken from the page: both routes have no input but "look now".

The routes (behind guard.py like every other):
    GET  /api/update[?now=1]   what is known; starts a look if one is due (or asked for)
    POST /api/update/start     fetch the new setup, check it and start it (a copy made by the setup program only)
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import platform
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from fastapi import APIRouter, HTTPException

from swap import swap_in

log = logging.getLogger("ccc.update")


@dataclass(frozen=True)
class Source:
    """Where releases are read from. Nothing outside this file can change it (the tests replace it)."""
    api: str = "https://api.github.com/repos/Bjarnisan/Gluesday/releases/latest"
    files: str = "https://github.com/Bjarnisan/Gluesday/releases/download/"  # every file of a release begins so
    # where GitHub sends a download on to
    hosts: tuple[str, ...] = ("objects.githubusercontent.com", "release-assets.githubusercontent.com")
    scheme: str = "https"


SOURCE = Source()

DAY = 24 * 60 * 60
ASK_TIMEOUT_S = 6.0
FILE_TIMEOUT_S = 30.0          # the longest silence in a download
FILE_DEADLINE_S = 30 * 60.0    # and the longest a whole one may take
MAX_ANSWER = 512 * 1024        # GitHub's description of a release
MAX_LATEST = 64 * 1024         # latest.json
MAX_SETUP = 600 * 1024 ** 2    # a setup file
AGAIN_S = 5.0                  # "Look now" pressed twice is one look
MARKER = "gluesday-installed.json"   # written by the setup program into the folder it made
TEMP_PREFIX = "gluesday-update-"


class Refused(Exception):
    """Something about the release is not as it must be. The words are for the person."""


class NoRelease(Exception):
    pass


def numbers(version: str) -> tuple[int, ...] | None:
    """'v1.10' -> (1, 10, 0, 0), so that 1.10 is newer than 1.9. None: not a version number."""
    m = re.fullmatch(r"v?(\d{1,6}(?:\.\d{1,6}){0,3})", version.strip()) if isinstance(version, str) else None
    if not m:
        return None
    parts = [int(p) for p in m.group(1).split(".")]
    return tuple(parts + [0] * (4 - len(parts)))


def newer(found: str, current: str) -> bool:
    a, b = numbers(found), numbers(current)
    return a is not None and b is not None and a > b


def allowed(url: str, *, redirected: bool = False, source: Source | None = None) -> bool:
    """May this address be asked for a file of a release?"""
    s = source or SOURCE
    try:
        u = urlsplit(url)
        port = u.port
    except ValueError:
        return False
    if u.scheme != s.scheme or u.username or u.password or "\\" in url or any(ord(c) <= 32 for c in url):
        return False
    first = urlsplit(s.files)
    if u.hostname == first.hostname and port == first.port:
        # (no "..": the path must really stay below the releases)
        return url.startswith(s.files) and ".." not in u.path and "%2e" not in u.path.lower()
    return redirected and u.hostname in s.hosts and port in (None, 443)


class _Stay(urllib.request.HTTPRedirectHandler):
    """urllib follows nothing by itself: every step is looked at first (_open)."""

    def redirect_request(self, *a, **k):  # noqa: D102
        return None


def _http(url: str, timeout: float):
    """(status, headers, stream). No cookies, nothing about this computer."""
    req = urllib.request.Request(url, headers={"User-Agent": "Gluesday", "Accept": "*/*"})
    try:
        r = urllib.request.build_opener(_Stay).open(req, timeout=timeout)
        return r.status, r.headers, r
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e


def _open(url: str, timeout: float, http) -> tuple[int, object]:
    """The answer of `url`, following redirects that are allowed."""
    for hop in range(6):
        if not allowed(url, redirected=hop > 0):
            raise Refused(f"the download led to an address that is not allowed ({urlsplit(url).hostname})")
        status, headers, stream = http(url, timeout)
        if status in (301, 302, 303, 307, 308):
            stream.close()
            url = urljoin(url, headers.get("Location") or "")
            continue
        return status, stream
    raise Refused("the download was sent on too many times")


def _small(stream, limit: int):
    with stream:
        data = stream.read(limit + 1)
    if len(data) > limit:
        raise Refused("the answer is too big")
    return json.loads(data.decode("utf-8-sig"))


def look(current: str, arch: str, http=_http) -> dict | None:
    """The newer release: {"version", and "url", "sha256", "size" of this computer's setup file}. None: none newer."""
    status, _headers, stream = http(SOURCE.api, ASK_TIMEOUT_S)
    if status == 404:
        stream.close()
        raise NoRelease("there is no release yet")
    if status != 200:
        stream.close()
        raise Refused(f"GitHub answered {status}")
    release = _small(stream, MAX_ANSWER)
    assets = {a["name"]: a["browser_download_url"] for a in release["assets"]}
    status, stream = _open(assets["latest.json"], ASK_TIMEOUT_S, http)
    if status != 200:
        stream.close()
        raise Refused(f"latest.json answered {status}")
    latest = _small(stream, MAX_LATEST)
    version = latest["version"]
    if numbers(version) is None:
        raise Refused("latest.json has no version number")
    if not newer(version, current):
        return None
    found = {"version": version.strip().lstrip("v")}
    # a release without a file for this kind of computer is still told about (a copy from Git needs none)
    entry = latest.get("files", {}).get(arch)
    name = f"Gluesday-Setup-{arch}.exe"
    if entry and name in assets:
        sha, size = str(entry["sha256"]).lower(), entry["size"]
        if entry.get("name") != name or not re.fullmatch(r"[0-9a-f]{64}", sha) or type(size) is not int or not 0 < size <= MAX_SETUP:
            raise Refused("latest.json does not describe the setup file properly")
        if not allowed(assets[name]):
            raise Refused("the setup file is not one of this program's releases")
        found.update(url=assets[name], sha256=sha, size=size)
    return found


def download(found: dict, folder: Path, arch: str, http=_http) -> Path:
    """The setup file of `found`, checked. What does not fit is deleted and said plainly."""
    target = folder / f"Gluesday-Setup-{arch}.exe"
    part = target.with_suffix(".part")
    status, stream = _open(found["url"], FILE_TIMEOUT_S, http)
    if status != 200:
        stream.close()
        raise Refused(f"The download did not work (GitHub answered {status}).")
    digest, got, until = hashlib.sha256(), 0, time.monotonic() + FILE_DEADLINE_S
    try:
        with stream, open(part, "wb") as f:
            while chunk := stream.read(256 * 1024):
                got += len(chunk)
                if got > found["size"]:
                    raise Refused("The downloaded file is bigger than it should be. It was deleted and not started.")
                if time.monotonic() > until:
                    raise Refused("The download took too long. Try again later.")
                digest.update(chunk)
                f.write(chunk)
        if got != found["size"] or digest.hexdigest() != found["sha256"]:
            raise Refused("The downloaded file is not the one of the release. It was deleted and not started.")
        swap_in(part, target)
    finally:
        part.unlink(missing_ok=True)
    return target


def _start_setup(exe: Path, root: Path) -> subprocess.Popen:
    """The setup, on its own: it stops this helper, puts the new version in its place and starts that."""
    flags = 0x00000008 | 0x00000200 if os.name == "nt" else 0  # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
    # (from its own folder: a program whose folder is the installed one would hold that back from being replaced)
    return subprocess.Popen([str(exe), "/quiet", "/update", "/noopen", f"/dir={root}"], cwd=str(exe.parent),
                            close_fds=True, creationflags=flags)


class Updates:
    def __init__(self, root: Path, state_file: Path, http=_http, start_setup=_start_setup, clock=time.time):
        self.root, self.state_file = root, state_file
        self.http, self.start_setup, self.clock = http, start_setup, clock
        self.run = f"{os.getpid()}-{int(clock())}"  # tells the page that it speaks to another helper
        self.lock = threading.Lock()
        self.thread: threading.Thread | None = None
        self.asked_at = 0.0
        self.phase, self.why = "idle", None  # idle | downloading | installing | failed
        self.setup: subprocess.Popen | None = None
        self.memory: dict = {}

    # what kind of copy this is -------------------------------------------------------------------
    def how(self) -> str:
        """"setup": the setup program made it. "git": update.bat brings it up to date. "download": neither."""
        if (self.root / MARKER).is_file():
            return "setup"
        return "git" if (self.root / ".git").exists() else "download"

    def arch(self) -> str:
        try:
            arch = json.loads((self.root / MARKER).read_text("utf-8-sig"))["arch"]
        except (OSError, ValueError, KeyError, TypeError):
            arch = "arm64" if platform.machine().lower() == "arm64" else "x64"
        return "arm64" if arch == "arm64" else "x64"

    def current(self) -> str:
        """app/package.json is the one place of the version number."""
        try:
            return str(json.loads((self.root / "app" / "package.json").read_text("utf-8-sig"))["version"])
        except (OSError, ValueError, KeyError):
            return ""

    # what was found, kept between runs -----------------------------------------------------------
    def _read(self) -> dict:
        try:
            state = json.loads(self.state_file.read_text("utf-8"))
            return state if isinstance(state, dict) else {}
        except (OSError, ValueError):
            return self.memory

    def _write(self, state: dict) -> None:
        self.memory = state
        try:
            self.state_file.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.state_file.with_suffix(".tmp")
            tmp.write_text(json.dumps(state), "utf-8")
            swap_in(tmp, self.state_file)
        except OSError as e:
            log.info("the update check could not be noted: %s", e.strerror or e)

    def _look(self) -> dict | None:
        """One look, noted. Raises nothing: silence and one line in the log."""
        self._clean_temp()  # (the setup file of the last update is not kept)
        state = self._read()
        state["checked"] = self.clock()
        self._write(state)  # (noted before the answer: a helper that is closed meanwhile does not ask again today)
        try:
            found = look(self.current(), self.arch(), self.http)
            state.update(found=found, ok=True)
            log.info("update check: %s", f"version {found['version']} is there" if found else "this is the newest version")
        except NoRelease as e:
            found = None
            state.update(found=None, ok=True)
            log.info("update check: %s", e)
        except Exception as e:  # noqa: BLE001  (no network, an odd answer: never more than a line)
            found = None
            state.update(ok=False)
            log.info("update check did not work: %s: %s", type(e).__name__, e)
        self._write(state)
        return found

    # the two routes ------------------------------------------------------------------------------
    def status(self, now: bool = False) -> dict:
        with self.lock:
            checked = self._read().get("checked")
            age = self.clock() - checked if isinstance(checked, (int, float)) else DAY
            due = not 0 <= age < DAY or (now and self.clock() - self.asked_at >= AGAIN_S)
            if due and self.phase in ("idle", "failed") and not (self.thread and self.thread.is_alive()):
                self.asked_at = self.clock()
                self.thread = threading.Thread(target=self._look, name="update-check", daemon=True)
                self.thread.start()
        checking = bool(self.thread and self.thread.is_alive())
        if self.phase == "installing" and self.setup is not None and self.setup.poll() not in (None, 0):
            # the setup gave up before it stopped this helper
            self.phase, self.why = "failed", "The update did not work. Gluesday is as it was."
        state, current = self._read(), self.current()
        found = state.get("found")
        there = isinstance(found, dict) and newer(found.get("version", ""), current)
        how = self.how()
        return {"current": current, "newer": found["version"] if there else None,
                "can": bool(there and how == "setup" and found.get("url")), "how": how,
                "checking": checking, "ok": state.get("ok"), "phase": self.phase, "why": self.why, "run": self.run}

    def start(self) -> dict:
        if self.how() != "setup":
            raise HTTPException(409, "This copy was not made by the setup program, so it cannot update itself.")
        with self.lock:
            if self.phase in ("downloading", "installing"):
                raise HTTPException(409, "The update is already on its way.")
            self.phase, self.why = "downloading", None
        folder = None
        try:
            # asked afresh: what is started is what the release says now
            found = look(self.current(), self.arch(), self.http)
            if not found or not found.get("url"):
                raise Refused("There is no newer version to fetch.")
            self._clean_temp()
            folder = Path(tempfile.mkdtemp(prefix=TEMP_PREFIX))
            exe = download(found, folder, self.arch(), self.http)
        except Exception as e:  # noqa: BLE001
            if folder:
                shutil.rmtree(folder, ignore_errors=True)
            why = str(e) if isinstance(e, Refused) else "The new version could not be downloaded. Is the computer online?"
            log.warning("update: %s: %s", type(e).__name__, e)
            self.phase, self.why = "failed", why
            raise HTTPException(502, why) from e
        self.phase = "installing"
        log.info("update: starting the setup for version %s", found["version"])
        # (a moment later: the answer goes out first)
        threading.Timer(0.5, self._launch, (exe,)).start()
        return {"version": found["version"], "run": self.run}

    def _launch(self, exe: Path) -> None:
        try:
            self.setup = self.start_setup(exe, self.root)
        except OSError as e:
            log.warning("update: the setup did not start: %s", e.strerror or e)
            self.phase, self.why = "failed", "The new setup did not start. Gluesday is as it was."

    @staticmethod
    def _clean_temp() -> None:
        """Setup files of earlier updates (one that is running cannot be deleted, and is left)."""
        for p in Path(tempfile.gettempdir()).glob(TEMP_PREFIX + "*"):
            shutil.rmtree(p, ignore_errors=True)


def router(updates: Updates) -> APIRouter:
    r = APIRouter()

    @r.get("/api/update")
    def update_status(now: bool = False):
        return updates.status(now)

    @r.post("/api/update/start")
    def update_start():
        return updates.start()

    return r
