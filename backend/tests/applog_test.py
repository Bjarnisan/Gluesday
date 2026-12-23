"""Unit test of the app log, the crash handlers and the unclean-shutdown marker (backend/applog.py): no GPU.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\applog_test.py [--no-server]

Uses FastAPI's TestClient on a bare app with applog's router and temporary log folders (never backend/logs).
Covers: Origin / Host / Content-Type rejection, the size limits, the line format (and that a message cannot forge
a line), session filtering across rotated files, ack and duplicate skipping, the marker (crash, still running,
Windows shutdown, power cut, the heartbeat), the open endpoint never taking a path (os.startfile and Explorer
mocked), the server-log tail, and the crash handlers: a real native crash (faulthandler._sigsegv) in a child
process leaves a traceback in crash.log that the next start reports as previous_crash.

Last, unless --no-server: imports server.py with CCC_LOG_DIR set to a temp folder (loads torch, 5-20 s; no model,
no CUDA context) and checks /api/log is mounted before the SPA fallback, /api/health has previous_crash, and the
real lifespan (model warm-up stubbed out) writes backend.running and removes it on a clean exit. Exit code 1 if
any check failed.
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import applog  # noqa: E402

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append((name, ok, info))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info else ""), flush=True)
    return ok


TMP = Path(tempfile.mkdtemp(prefix="gluesday-applog-test-"))
ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173", "http://127.0.0.1:4173",
           "http://127.0.0.1:8765", "http://localhost:8765"]
BASE = "http://127.0.0.1:8765"
JSON = {"Content-Type": "application/json"}

app = FastAPI()
app.include_router(applog.router)
client = TestClient(app, base_url=BASE)


class Capture(logging.Handler):
    def __init__(self) -> None:
        super().__init__(logging.DEBUG)
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


cap = Capture()
logging.getLogger("ccc.applog").addHandler(cap)
logging.getLogger("ccc.applog").setLevel(logging.DEBUG)


def fresh(name: str, **kw) -> Path:
    d = TMP / name
    d.mkdir()
    applog.configure(d, ORIGINS, **kw)
    return d


def ms(y, mo, d, h, mi, s, milli=0) -> int:
    return int(dt.datetime(y, mo, d, h, mi, s).timestamp()) * 1000 + milli


T0 = ms(2026, 12, 18, 21, 42, 3, 123)


def post(body=None, headers: dict | None = None, raw=None, path="/api/log"):
    h = dict(JSON)
    h.update(headers or {})
    h = {k: v for k, v in h.items() if v is not None}
    return client.post(path, content=raw if raw is not None else json.dumps(body), headers=h)


def app_lines(d: Path) -> list[str]:
    p = d / "app.log"
    return p.read_text(encoding="utf-8").splitlines() if p.exists() else []


def entry(msg: str, seq: int | None = None, **kw) -> dict:
    e = {"t": T0, "level": "info", "source": "app", "msg": msg, **kw}
    if seq is not None:
        e["seq"] = seq
    return e


# ------------------------------------------------------------------------------------------------
def test_guards() -> None:
    print("\n-- origin / host / content-type")
    d = fresh("guard")
    seq = iter(range(1, 1000))
    body = lambda m: {"session": "s-guard1", "entries": [entry(m, next(seq))]}  # noqa: E731
    r = post(body("no-origin"))
    check("no Origin header: accepted", r.status_code == 200 and r.json() == {"ok": True, "acked": 1, "written": 1},
          f"{r.status_code} {r.text}")
    for o in ("http://localhost:5173", "http://127.0.0.1:8765", "http://localhost:8765", "http://LOCALHOST:5173/"):
        r = post(body("from " + o), {"Origin": o})
        check(f"Origin {o}: accepted", r.status_code == 200, f"{r.status_code} {r.text}")
    for o in ("https://evil.example", "null", "http://localhost:5174", "http://127.0.0.1:8765.evil.example",
              "http://localhost"):
        r = post(body("EVIL " + o), {"Origin": o})
        check(f"Origin {o}: 403", r.status_code == 403, f"{r.status_code}")
    r = post(body("EVIL host"), {"Host": "evil.example:8765"})
    check("Host evil.example (DNS rebinding): 403", r.status_code == 403, f"{r.status_code}")
    r = post(body("vite proxy host"), {"Host": "localhost:5173", "Origin": "http://localhost:5173"})
    check("Host localhost:5173 via the Vite proxy: accepted", r.status_code == 200, f"{r.status_code}")
    for ct in ("text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x",
               "application/jsonx", None):
        r = post(body(f"EVIL ct {ct}"), {"Content-Type": ct})
        check(f"Content-Type {ct}: 415", r.status_code == 415, f"{r.status_code}")
    r = post(body("charset"), {"Content-Type": "application/json; charset=utf-8"})
    check("application/json; charset=utf-8: accepted", r.status_code == 200, f"{r.status_code}")
    text = "\n".join(app_lines(d))
    check("nothing from rejected requests was written", "EVIL" not in text and "from http://localhost:5173" in text)
    r = client.get("/api/log", headers={"Origin": "https://evil.example"})
    check("GET with a foreign Origin: 403", r.status_code == 403, f"{r.status_code}")
    r = client.get("/api/log", headers={"Host": "evil.example"})
    check("GET with a foreign Host: 403", r.status_code == 403, f"{r.status_code}")
    r = client.get("/api/log")
    check("GET same-origin: 200 with the file's path, home folder hidden", r.status_code == 200 and "folder" not in r.json()
          and r.json()["path"] == applog.redact(str((d / "app.log").resolve())), r.text[:200])


def test_limits() -> None:
    print("\n-- limits")
    d = fresh("limits")
    r = post({"session": "s-lim", "entries": [entry(f"n{i}", i) for i in range(200)]})
    check("200 entries: accepted", r.status_code == 200 and r.json()["written"] == 200, r.text[:100])
    n = len(app_lines(d))
    r = post({"session": "s-lim", "entries": [entry(f"x{i}", 1000 + i) for i in range(201)]})
    check("201 entries: 413", r.status_code == 413, f"{r.status_code}")
    check("... and nothing written", len(app_lines(d)) == n)
    r = post({"session": "s-lim", "entries": [entry("y" * 600_000)]})
    check("body > 512 KB: 413", r.status_code == 413, f"{r.status_code}")
    r = post(raw=iter([b'{"session":"s-lim","entries":[' + b" " * 300_000, b" " * 300_000 + b"]}"]))
    check("body > 512 KB sent chunked (no Content-Length): 413", r.status_code == 413, f"{r.status_code}")
    r = post({"session": "s-lim", "entries": [entry("z" * 8000 + "END", 2000)]})
    check("message just under 8 KB: kept whole", r.status_code == 200 and app_lines(d)[-1].endswith("END"))
    r = post({"session": "s-lim", "entries": [entry("m" * 20_000, 2001, stack="s" * 100_000),
                                              entry("data-test", 2002, data={"big": "d" * 10_000})]})
    lines = app_lines(d)
    msg_line = next(ln for ln in reversed(lines) if "  s-lim  app  mmm" in ln)
    msg = msg_line.split("  s-lim  app  ", 1)[1]
    check("message > 8 KB: cut to 8 KB with a note", r.status_code == 200 and len(msg.encode()) <= 8192
          and "bytes cut]" in msg, f"{len(msg.encode())} bytes")
    stack_line = next(ln for ln in reversed(lines) if ln.startswith("    sss"))
    check("stack cut to 16 KB", len(stack_line) <= 16 * 1024 + 8 and "bytes cut]" in stack_line, str(len(stack_line)))
    data = next(ln for ln in reversed(lines) if "  data-test  " in ln).split("  data-test  ", 1)[1]
    check("data cut to 4 KB", data.startswith('{"big":"ddd') and len(data.encode()) <= 4096, str(len(data)))
    for bad, why in (({"session": "bad id", "entries": []}, "space"), ({"session": "../x", "entries": []}, "path"),
                     ({"session": "", "entries": []}, "empty"), ({"session": "s" * 65, "entries": []}, "65 chars"),
                     ({"session": 5, "entries": []}, "number"), ({"session": "s-ok", "entries": {}}, "dict entries"),
                     ({"entries": []}, "no session"), ([1, 2], "array body")):
        r = post(bad)
        check(f"bad body ({why}): 400", r.status_code == 400, f"{r.status_code}")
    r = post(raw=b"{not json")
    check("not JSON: 400", r.status_code == 400, f"{r.status_code}")
    r = post(raw=b"[" * 100_000)
    check("deeply nested JSON: 400, no crash", r.status_code == 400, f"{r.status_code}")
    r = post({"session": "s-lim", "entries": [1, "x", None, [], entry("only-this-one")]})
    check("entries that are not objects are skipped", r.status_code == 200 and r.json()["written"] == 1, r.text)


def test_format() -> None:
    print("\n-- line format")
    d = fresh("format")
    sess = "s-7f3k2a"
    ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 " \
         "Safari/537.36 Edg/143.0.3650.66"
    header = {"t": T0, "level": "info", "source": "app", "msg": "session started", "seq": 0,
              "data": {"kind": "header", "version": "0.1.0", "build": "2026-12-18T20:01Z abc1234", "ua": ua,
                       "screen": {"w": 1920, "h": 1080}, "dpr": 1.25, "cores": 16, "memory": 8, "webgl2": True}}
    entries = [
        header,
        {"t": T0, "level": "error", "source": "render", "msg": "message", "seq": 1,
         "stack": "TypeError: x is undefined\n    at Rx (http://127.0.0.1:8765/assets/main-D849ZfZh.js:1:23456)"},
        {"t": T0, "level": "info", "source": "app", "msg": "hi", "seq": 2, "data": {"component": "RightPanel"}},
        {"t": T0, "level": "warn", "source": "gl", "msg": "context lost\nsecond line", "seq": 3},
        {"t": T0, "level": "debug", "source": "perf", "msg": "", "seq": 4},
        {"t": "2026-12-18T21:42:03.123", "level": "WARNING", "source": "io", "msg": "iso time", "seq": 5},
        {"t": "garbage", "level": "nonsense", "source": "", "msg": "bad time", "seq": 6},
        {"t": 1e30, "msg": "absurd time", "seq": 7, "level": "fatal"},
    ]
    r = post({"session": sess, "entries": entries})
    check("posted", r.status_code == 200 and r.json() == {"ok": True, "acked": 7, "written": 8}, r.text)
    L = app_lines(d)
    want_header = ("===== session s-7f3k2a started 2026-12-18 21:42:03 · v0.1.0 · build 2026-12-18T20:01Z abc1234 · "
                   "Edge 143 · 1920x1080@1.25 =====")
    check("session header line", L[0] == want_header, L[0])
    check("header data on an indented line", L[1].startswith('    data: {"kind":"header"') and ua in L[1], L[1][:80])
    check("entry line: '2026-12-18 21:42:03.123  ERROR  s-7f3k2a  render  message'",
          L[2] == "2026-12-18 21:42:03.123  ERROR  s-7f3k2a  render  message", repr(L[2]))
    check("stack on indented lines (trimmed, like the frontend's formatEntry)",
          L[3] == "    TypeError: x is undefined"
          and L[4] == "    at Rx (http://127.0.0.1:8765/assets/main-D849ZfZh.js:1:23456)", repr(L[3:5]))
    check("INFO padded to 5, data as JSON on the first line (like the frontend)",
          L[5] == '2026-12-18 21:42:03.123  INFO   s-7f3k2a  app  hi  {"component":"RightPanel"}', repr(L[5]))
    check("WARN padded to 5, second message line indented",
          L[6] == "2026-12-18 21:42:03.123  WARN   s-7f3k2a  gl  context lost" and L[7] == "    second line",
          repr(L[6:8]))
    check("empty message: '<source>  ' like the frontend", L[8] == "2026-12-18 21:42:03.123  DEBUG  s-7f3k2a  perf  ",
          repr(L[8]))
    check("ISO time string, 'WARNING' level", L[9] == "2026-12-18 21:42:03.123  WARN   s-7f3k2a  io  iso time",
          repr(L[9]))
    today = dt.date.today().isoformat()
    check("bad time -> now, unknown level -> INFO, empty source -> app",
          L[10].startswith(today) and "  INFO   s-7f3k2a  app  bad time" in L[10], repr(L[10]))
    check("absurd time -> now, 'fatal' -> CRITICAL", L[11].startswith(today) and "  CRITICAL  s-7f3k2a  app  " in L[11],
          repr(L[11]))
    # the frontend's own header text (install.ts) is used as it is when it names this session
    fe_text = "session s-fe1 started 2026-12-18 21:42:03 · build 0.1.0 abc1234 · Edge 143 · 1920x1080@1.25"
    h1 = applog.format_entry("s-fe1", {"t": T0, "kind": "header", "msg": fe_text, "data": {"userAgent": ua}})
    check("frontend header text kept: '===== <msg> ====='", h1.splitlines()[0] == f"===== {fe_text} =====",
          h1.splitlines()[0])
    h1b = applog.format_entry("s-other", {"t": T0, "kind": "header", "msg": fe_text, "data": {"userAgent": ua}})
    check("... but not when it names another session", h1b.startswith("===== session s-other started"),
          h1b.splitlines()[0])
    # heuristic header: data with a user agent and a build, no kind
    h2 = applog.format_entry("s-h2", {"t": T0, "msg": "start", "data": {"ua": "Firefox/140.0", "build": "b1",
                                                                         "screen": "2560x1440", "dpr": 2}})
    check("header recognised from ua + build", h2.splitlines()[0] ==
          "===== session s-h2 started 2026-12-18 21:42:03 · build b1 · Firefox 140 · 2560x1440@2 =====",
          h2.splitlines()[0])
    check("not a header: plain data", not applog.is_header({"data": {"ua": "x"}}) and
          not applog.is_header({"msg": "session"}))

    # log injection: nothing in a message, stack, source, level or data can start a line of its own
    forged = "2026-12-18 21:42:03.123  ERROR  s-forged  x  pwned"
    evil = {"t": T0, "level": "error\n" + forged, "source": "render\n" + forged,
            "msg": "first\n" + forged + "\r" + forged + "\r\n===== session s-forged started 2026-12-18 21:42:03 ====="
                   "\u2028" + forged + "\x85" + forged + "\v" + forged + "\f" + forged + "\x1c" + forged
                   + " colour \x1b[31mred\x00 bidi \u202e",
            "stack": "Error\n" + forged + "\u2029" + forged,
            "data": {"s": "a\u2028" + forged, "t": "b\n" + forged}}
    r = post({"session": "s-real", "entries": [evil]})
    L = app_lines(d)
    block = L[L.index(next(ln for ln in L if "s-real" in ln)):]
    check("forged entry: written as one block", r.status_code == 200 and len(block) >= 10, str(len(block)))
    check("... first line is the real entry (bad level -> INFO, source stripped to safe characters, data JSON "
          "escaped)", block[0].startswith("2026-12-18 21:42:03.123  INFO   s-real  render")
          and "  first  {" in block[0] and "\\u2028" in block[0] and "\\n" in block[0]
          and len(block[0].split("  ")[3]) <= 24 and "s-forged  " not in block[0].split("  first  ")[0],
          repr(block[0][:120]))
    check("... every other line is indented", all(ln.startswith("    ") for ln in block[1:]),
          repr([ln for ln in block[1:] if not ln.startswith("    ")][:2]))
    check("... no line starts like an entry or a header",
          not any(ln.startswith(("2026", "=====")) for ln in block[1:]))
    check("... control characters escaped", "\\x1b[31mred\\x00" in "\n".join(block) and "\\u202e" in "\n".join(block)
          and "\x1b" not in "\n".join(block))
    r = client.get("/api/log", params={"session": "s-forged"})
    check("GET ?session=s-forged finds nothing", r.status_code == 200 and r.json()["lines"] == [], r.text[:200])
    r = client.get("/api/log", params={"session": "s-real"})
    check("GET ?session=s-real returns the whole block", r.json()["lines"] == block, f"{len(r.json()['lines'])}")
    r = client.get("/api/log", params={"session": sess})
    j = r.json()
    check("GET ?session parses entries", j["entries"][0]["header"] is True and j["entries"][1]["t"] == T0
          and j["entries"][1]["level"] == "ERROR" and j["entries"][1]["source"] == "render"
          and j["entries"][1]["msg"] == "message" and j["entries"][1]["more"][0] == "TypeError: x is undefined",
          json.dumps(j["entries"][1])[:200])
    # pure function: same output as the file
    check("format_entry is pure and matches the file",
          applog.format_entry(sess, entries[1]).splitlines() == app_lines(d)[2:5])
    check("lone surrogates do not break writing", "\\ud800" in applog.format_entry("s", {"msg": "x\ud800y"}))


def test_rotation() -> None:
    print("\n-- session filtering across rotated files")
    d = fresh("rot", app_log_bytes=4000, app_log_backups=5)
    seq = {"s-aaa": 0, "s-bbb": 0}
    pad = "." * 60
    for batch in range(10):
        entries_a, entries_b = [], []
        for i in range(5):
            for s, lst in (("s-aaa", entries_a), ("s-bbb", entries_b)):
                seq[s] += 1
                lst.append({"t": T0 + seq[s], "level": "warn", "source": "app", "msg": f"{s} #{seq[s]:03d} {pad}",
                            "seq": seq[s], "stack": f"Error: {s}\n    at f (x.js:1:{seq[s]})"})
        post({"session": "s-aaa", "entries": entries_a})
        post({"session": "s-bbb", "entries": entries_b})
    files = sorted(p.name for p in d.iterdir() if p.name.startswith("app.log"))
    check("rotated into several files", len(files) >= 4 and "app.log.1" in files, str(files))
    starts_ok = all(applog._ENTRY_LINE.match((d / f).read_text(encoding="utf-8").splitlines()[0]) for f in files)
    check("no entry is split across files", starts_ok)
    r = client.get("/api/log", params={"session": "s-aaa", "tail": 10000})
    j = r.json()
    msgs = [e["msg"].split(" .")[0] for e in j["entries"]]
    check("all 50 entries of s-aaa, in order", msgs == [f"s-aaa #{i:03d}" for i in range(1, 51)],
          f"{len(msgs)}: {msgs[:2]} .. {msgs[-2:]}")
    check("... with their stack lines", len(j["lines"]) == 150 and j["lines"][1] == "    Error: s-aaa")
    check("... and nothing of s-bbb", not any("s-bbb" in ln for ln in j["lines"]))
    check("... read from the rotated files", "app.log.1" in j["files"] and j["truncated"] is False, str(j["files"]))
    r = client.get("/api/log", params={"session": "s-aaa", "tail": 10})
    j = r.json()
    got = [e["msg"].split(" .")[0] for e in j["entries"]]
    check("tail=10: whole entries only (3 x 3 lines), the last ones", len(j["lines"]) == 9
          and got == ["s-aaa #048", "s-aaa #049", "s-aaa #050"] and j["truncated"], str(got))
    r = client.get("/api/log", params={"tail": 6})
    j = r.json()
    got = [e["msg"].split(" .")[0] for e in j["entries"]]
    check("no session: tail of the newest entries", len(j["lines"]) == 6 and got == ["s-bbb #049", "s-bbb #050"],
          str(got))
    r = client.get("/api/log", params={"session": "s-nobody"})
    check("unknown session: empty", r.json()["lines"] == [])
    r = client.get("/api/log", params={"session": "bad id"})
    check("bad session id: 400", r.status_code == 400)
    r = client.get("/api/log", params={"file": "../../secrets"})
    check("file other than app/server: 400", r.status_code == 400)


def test_ack() -> None:
    print("\n-- ack and duplicates")
    d = fresh("ack")
    r = post({"session": "s-ack", "entries": [entry(f"e{i}", i) for i in range(1, 6)]})
    check("acked = highest seq", r.json() == {"ok": True, "acked": 5, "written": 5}, r.text)
    r = post({"session": "s-ack", "entries": [entry(f"e{i}", i) for i in range(4, 8)]})
    check("re-sent entries are skipped, still acked", r.json() == {"ok": True, "acked": 7, "written": 2}, r.text)
    r = post({"session": "s-ack", "entries": [entry("e3", 3)]})
    check("an old seq alone: acked, not written", r.json() == {"ok": True, "acked": 3, "written": 0}, r.text)
    msgs = [ln.rsplit("  ", 1)[1] for ln in app_lines(d)]
    check("each entry once in the file", msgs == [f"e{i}" for i in range(1, 8)], str(msgs))
    r = post({"session": "s-ack", "entries": [entry("no seq"), entry("no seq 2")]})
    check("entries without seq: acked null, written", r.json() == {"ok": True, "acked": None, "written": 2}, r.text)
    r = post({"session": "s-other", "entries": [entry("other", 1)]})
    check("seq is per session", r.json() == {"ok": True, "acked": 1, "written": 1}, r.text)

    # the browser's pagehide keepalive sends only the newest entries; the gap before them comes later (re-ship)
    d = fresh("gap")
    now_ms = int(time.time() * 1000)
    e = lambda i: {"t": now_ms - 60_000 + i, "level": "info", "source": "app", "msg": f"g{i}", "seq": i}  # noqa: E731
    post({"session": "s-gap", "entries": [e(i) for i in (1, 2, 3)]})
    r = post({"session": "s-gap", "entries": [e(i) for i in (8, 9, 10)]})
    check("keepalive tail ahead of a gap: written", r.json() == {"ok": True, "acked": 10, "written": 3}, r.text)
    r = post({"session": "s-gap", "entries": [e(i) for i in range(4, 11)]})
    check("re-ship of the gap + the tail again: only the gap written", r.json() == {"ok": True, "acked": 10,
                                                                                  "written": 4}, r.text)
    msgs = [ln.rsplit("  ", 1)[1] for ln in app_lines(d)]
    check("every entry once (gap filled, nothing lost)", sorted(msgs, key=lambda m: int(m[1:])) ==
          [f"g{i}" for i in range(1, 11)] and len(msgs) == 10, str(msgs))
    # the backend restarted (no memory of what it wrote): entries older than this process are matched by line
    applog.configure(d, ORIGINS)
    r = post({"session": "s-gap", "entries": [e(i) for i in range(5, 12)]})
    check("after a backend restart: re-sent entries matched by line, new one written",
          r.json() == {"ok": True, "acked": 11, "written": 1}, r.text)
    msgs = [ln.rsplit("  ", 1)[1] for ln in app_lines(d)]
    check("... still every entry once", len(msgs) == 11 and len(set(msgs)) == 11, str(msgs))


def _plant_marker(d: Path, pid: int, started: float, beat: float, launched_by: str | None = None) -> Path:
    p = d / "backend.running"
    m = {"pid": pid, "started": started}
    if launched_by is not None:
        m["launched_by"] = launched_by
    p.write_text(json.dumps(m), encoding="utf-8")
    os.utime(p, (beat, beat))
    return p


def _plant_crash_log(d: Path, pid: int, body: str, mtime: float) -> None:
    p = d / "crash.log"
    p.write_text(f"===== backend pid 111 started 2026-12-18 20:00:00 =====\nolder run\n"
                 f"===== backend pid {pid} started 2026-12-18 21:40:00 =====\n{body}", encoding="utf-8")
    os.utime(p, (mtime, mtime))


def test_marker_fixes() -> None:
    """The fixer's cases: F7 (a fatal trace then a shutdown), E2E-7/F8 (dev.ps1 -Restart), F10 (/api/health)."""
    print("\n-- unclean-shutdown marker: crash.log, restarts, health")
    real = (applog._pid_alive, applog._system_shutdown_time, applog._boot_time)
    now = time.time()
    fatal = ("Windows fatal exception: access violation\n\nThread 0x00001234 (most recent call first):\n"
             '  File "C:\\x\\segment.py", line 42 in run\n')
    try:
        applog._pid_alive = lambda pid, started: False
        applog._boot_time = lambda: now - 86400

        # F7: crashed with a trace, Windows shut down 30 min later (inside the 1 h window)
        d = fresh("fix-fatal-then-shutdown")
        applog._state.prev_crash_section = None
        _plant_marker(d, 888_001, now - 9000, now - 4000)
        _plant_crash_log(d, 888_001, fatal, now - 3990)
        applog._system_shutdown_time = lambda: now - 4000 + 1800
        r = applog.startup(console_handler=False)
        check("F7: a fatal trace, then Windows shut down 30 min later: still a crash",
              r is not None and r["pid"] == 888_001 and "access violation" in r["crash_log_tail"], str(r)[:200])
        applog.shutdown()

        # ... but a trace of ANOTHER run (an older pid), or one the process lived on after, does not count
        d = fresh("fix-other-pid-shutdown")
        applog._state.prev_crash_section = None
        _plant_marker(d, 888_002, now - 9000, now - 4000)
        _plant_crash_log(d, 777_777, fatal, now - 3990)
        r = applog.startup(console_handler=False)
        check("F7: another run's trace + a shutdown: not a crash", r is None, str(r)[:200])
        applog.shutdown()
        d = fresh("fix-handled-trace-shutdown")
        applog._state.prev_crash_section = None
        _plant_marker(d, 888_003, now - 9000, now - 4000)
        _plant_crash_log(d, 888_003, fatal, now - 8000)  # written long before its last beat: it lived on
        r = applog.startup(console_handler=False)
        check("F7: a trace the process lived on after + a shutdown: not a crash", r is None, str(r)[:200])
        applog.shutdown()
        d = fresh("fix-cpp-exception-shutdown")
        applog._state.prev_crash_section = None
        _plant_marker(d, 888_004, now - 9000, now - 4000)
        _plant_crash_log(d, 888_004, "Windows fatal exception: code 0xe06d7363\n", now - 3990)
        r = applog.startup(console_handler=False)
        check("F7: a C++ exception note (a library caught it) + a shutdown: not a crash", r is None, str(r)[:200])
        applog.shutdown()
        applog._system_shutdown_time = lambda: None

        # E2E-7 / F8: dev.ps1 -Restart kills a backend started by hand and starts a new one right away
        d = fresh("fix-dev-restart")
        applog._state.prev_crash_section = None
        _plant_marker(d, 888_010, now - 600, now - 20, launched_by="hand")
        r = applog.startup(console_handler=False)
        check("E2E-7: started by hand, replaced 20 s after its last beat: a restart, not a crash", r is None,
              str(r)[:200])
        check("... logged as a restart", any("was restarted" in x.getMessage() for x in cap.records))
        applog.shutdown()

        d = fresh("fix-dev-crash-later")
        applog._state.prev_crash_section = None
        _plant_marker(d, 888_011, now - 6000, now - 3000, launched_by="hand")
        r = applog.startup(console_handler=False)
        check("E2E-7: started by hand, gone for 50 min: a crash", r is not None and r["pid"] == 888_011)
        applog.shutdown()

        d = fresh("fix-dev-fatal")
        applog._state.prev_crash_section = None
        _plant_marker(d, 888_012, now - 600, now - 20, launched_by="hand")
        _plant_crash_log(d, 888_012, fatal, now - 15)
        r = applog.startup(console_handler=False)
        check("E2E-7: started by hand, restarted soon, but with a fatal trace: a crash", r is not None)
        applog.shutdown()

        d = fresh("fix-startps1-killed")
        applog._state.prev_crash_section = None
        _plant_marker(d, 888_013, now - 600, now - 20, launched_by="start.ps1")
        r = applog.startup(console_handler=False)
        check("E2E-7: started by start.ps1 and killed (its -Restart removes the marker first): a crash",
              r is not None and r["pid"] == 888_013)
        # F10: /api/health's previous_crash for the app vs another site
        from starlette.requests import Request as _Req

        def req(host: str, origin: str | None = None) -> _Req:
            headers = [(b"host", host.encode())] + ([(b"origin", origin.encode())] if origin else [])
            return _Req({"type": "http", "method": "GET", "path": "/api/health", "headers": headers,
                         "query_string": b""})

        mine = applog.previous_crash_for(req("127.0.0.1:8765"))
        foreign = applog.previous_crash_for(req("evil.example:8765"))
        other_site = applog.previous_crash_for(req("127.0.0.1:8765", "https://evil.example"))
        check("F10: the app gets the crash.log tail", mine is not None and "crash_log_tail" in mine)
        check("F10: a foreign Host gets only the bare fact", foreign is not None and "crash_log_tail" not in foreign
              and "reason" not in foreign and foreign["pid"] == 888_013, str(foreign)[:200])
        check("F10: another site's Origin gets only the bare fact", other_site is not None
              and "crash_log_tail" not in other_site)
        applog.shutdown()

        # this process's marker says who started it
        d = fresh("fix-launcher")
        applog._state.prev_crash_section = None
        old = os.environ.get("CCC_LAUNCHED_BY")
        os.environ["CCC_LAUNCHED_BY"] = "start.ps1"
        try:
            applog.startup(console_handler=False)
            check("the marker records the launcher",
                  json.loads((d / "backend.running").read_text(encoding="utf-8")).get("launched_by") == "start.ps1")
            applog.shutdown()
        finally:
            if old is None:
                os.environ.pop("CCC_LAUNCHED_BY", None)
            else:
                os.environ["CCC_LAUNCHED_BY"] = old
    finally:
        applog._pid_alive, applog._system_shutdown_time, applog._boot_time = real


def test_marker() -> None:
    print("\n-- unclean-shutdown marker")
    real = (applog._pid_alive, applog._system_shutdown_time, applog._boot_time)
    now = time.time()
    try:
        applog._pid_alive = lambda pid, started: False
        applog._system_shutdown_time = lambda: None
        applog._boot_time = lambda: now - 86400

        d = fresh("marker-none")
        applog._state.prev_crash_section = None
        r = applog.startup(console_handler=False)
        m = json.loads((d / "backend.running").read_text(encoding="utf-8"))
        check("no marker: no crash, ours written", r is None and m["pid"] == os.getpid() and applog._state.owns_marker)
        applog.shutdown()
        check("clean shutdown removes the marker", not (d / "backend.running").exists())

        d = fresh("marker-crash")
        applog._state.prev_crash_section = None
        _plant_marker(d, 999_999, now - 600, now - 50)
        (d / "crash.log").write_text(
            "===== backend pid 111 started 2026-12-18 20:00:00 =====\nold stuff of an earlier run\n"
            "===== backend pid 999999 started 2026-12-18 21:40:00 =====\n"
            "Windows fatal exception: access violation\n\nThread 0x00001234 (most recent call first):\n"
            '  File "C:\\x\\segment.py", line 42 in run\n', encoding="utf-8")
        r = applog.startup(console_handler=False)
        check("dead pid: previous crash reported", r is not None and r["pid"] == 999_999, str(r)[:200])
        check("... with the previous run's crash.log section", r is not None and "access violation" in
              r["crash_log_tail"] and "segment.py" in r["crash_log_tail"] and "old stuff" not in r["crash_log_tail"])
        check("... at = last sign of life (crash.log written after the last beat)",
              r is not None and abs(r["at"] / 1000 - (d / "crash.log").stat().st_mtime) < 2, str(r and r["at"]))
        check("... started and at_text", r is not None and r["started"] == int((now - 600) * 1000)
              and len(r["at_text"]) == 19)
        check("previous_crash() serves it", applog.previous_crash() == r)
        check("... and our marker replaced it", json.loads((d / "backend.running").read_text())["pid"] == os.getpid())
        check("crash logged as ERROR", any(x.levelno == logging.ERROR and "stopped unexpectedly" in x.getMessage()
                                           for x in cap.records))
        applog.shutdown()

        d = fresh("marker-nocrashlog")
        applog._state.prev_crash_section = None
        _plant_marker(d, 999_998, now - 600, now - 40)
        r = applog.startup(console_handler=False)
        check("killed without a traceback: crash with an empty tail, at = last beat",
              r is not None and r["crash_log_tail"] == "" and abs(r["at"] / 1000 - (now - 40)) < 2, str(r)[:200])
        applog.shutdown()

        d = fresh("marker-alive")
        applog._state.prev_crash_section = None
        applog._pid_alive = lambda pid, started: True
        p = _plant_marker(d, 4242, now - 600, now - 10)
        r = applog.startup(console_handler=False)
        check("pid still running: not a crash", r is None and applog.previous_crash() is None)
        check("... its marker left alone and not ours", json.loads(p.read_text())["pid"] == 4242
              and not applog._state.owns_marker)
        applog.shutdown()
        check("... and not removed by our shutdown", p.exists())
        applog._pid_alive = lambda pid, started: False

        d = fresh("marker-shutdown")
        applog._state.prev_crash_section = None
        _plant_marker(d, 999_997, now - 600, now - 3000)
        applog._system_shutdown_time = lambda: now - 3000 + 20
        r = applog.startup(console_handler=False)
        check("Windows shut down 20 s after the last beat: not a crash", r is None)
        check("... our marker written", json.loads((d / "backend.running").read_text())["pid"] == os.getpid())
        applog.shutdown()

        d = fresh("marker-crash-then-shutdown")
        applog._state.prev_crash_section = None
        _plant_marker(d, 999_996, now - 90_000, now - 80_000)
        applog._system_shutdown_time = lambda: now - 80_000 + 5 * 3600
        r = applog.startup(console_handler=False)
        check("Windows shut down 5 h after the last beat: a crash", r is not None and r["pid"] == 999_996)
        applog.shutdown()

        d = fresh("marker-powercut")
        applog._state.prev_crash_section = None
        _plant_marker(d, 999_995, now - 9000, now - 8000)
        applog._system_shutdown_time = lambda: now - 86_400 * 3
        applog._boot_time = lambda: now - 7000
        r = applog.startup(console_handler=False)
        check("computer booted after the last beat, no shutdown recorded (power cut): not a crash", r is None)
        applog.shutdown()
        applog._boot_time = lambda: now - 86400

        d = fresh("marker-garbage")
        applog._state.prev_crash_section = None
        (d / "backend.running").write_text("{garbage", encoding="utf-8")
        r = applog.startup(console_handler=False)
        check("unreadable marker: reported as a crash (pid unknown)", r is not None and r["pid"] is None)
        applog.shutdown()

        # heartbeat
        d = fresh("marker-beat")
        applog._state.prev_crash_section = None
        old_beat = applog.BEAT_S
        applog.BEAT_S = 0.1
        try:
            applog.startup(console_handler=False)
            p = d / "backend.running"
            os.utime(p, (now - 1000, now - 1000))
            time.sleep(0.5)
            check("heartbeat touches the marker", p.stat().st_mtime > now - 5)
            p.unlink()  # what start.ps1 -Restart does before Stop-Process
            time.sleep(0.5)
            check("a removed marker is not brought back", not p.exists())
            applog.shutdown()
        finally:
            applog.BEAT_S = old_beat
    finally:
        applog._pid_alive, applog._system_shutdown_time, applog._boot_time = real

    # the real pid check
    check("_pid_alive: this process", applog._pid_alive(os.getpid(), time.time()))
    check("_pid_alive: a reused pid (process newer than the marker) is not ours",
          not applog._pid_alive(os.getpid(), time.time() - 86400 * 365))
    child = subprocess.Popen([sys.executable, "-I", "-c", "import os; print(os.getpid())"], stdout=subprocess.PIPE,
                             text=True)
    out, _ = child.communicate(timeout=60)
    check("_pid_alive: an ended process", not applog._pid_alive(int(out.strip()), time.time() - 60), out.strip())
    check("_pid_alive: no pid", not applog._pid_alive(None, None) and not applog._pid_alive(0, None))


def test_open() -> None:
    print("\n-- POST /api/log/open")
    d = fresh("open")
    calls: list[tuple[str, Path]] = []
    real = (applog._startfile, applog._run_explorer, applog._IS_WINDOWS)
    applog._startfile = lambda p: calls.append(("start", Path(p)))
    applog._run_explorer = lambda p: calls.append(("explorer", Path(p)))
    applog._IS_WINDOWS = True
    try:
        r = post({"which": "app"}, path="/api/log/open")
        check("app: opens <logs>/app.log", r.status_code == 200 and calls == [("start", (d / "app.log").resolve())]
              and (d / "app.log").exists(), f"{r.status_code} {calls}")
        calls.clear()
        r = post({"which": "server"}, path="/api/log/open")
        check("server: opens <logs>/server.log", r.status_code == 200
              and calls == [("start", (d / "server.log").resolve())], str(calls))
        calls.clear()
        r = post({"which": "folder"}, {"Origin": "http://127.0.0.1:8765"}, path="/api/log/open")
        check("folder: Explorer with app.log selected", r.status_code == 200
              and calls == [("explorer", (d / "app.log").resolve())], str(calls))
        calls.clear()
        r = client.post("/api/log/open?path=C:/Windows/win.ini&file=C:/x", content=json.dumps({"which": "app"}),
                        headers=JSON)
        check("query parameters are ignored: still the fixed app.log", r.status_code == 200
              and calls == [("start", (d / "app.log").resolve())], str(calls))
        calls.clear()
        for bad in ({"which": "C:\\Windows\\System32\\calc.exe"}, {"which": "app", "path": "C:\\Windows\\win.ini"},
                    {"path": "C:\\Windows\\win.ini"}, {"which": "../server"}, {"which": "app.log"},
                    {"which": ["app"]}, {"which": None}, {}, "app", ["app"]):
            r = post(bad, path="/api/log/open")
            check(f"never a path: {json.dumps(bad)} -> 400", r.status_code == 400, f"{r.status_code}")
        r = post({"which": "app"}, {"Origin": "https://evil.example"}, path="/api/log/open")
        check("foreign Origin: 403", r.status_code == 403)
        r = post({"which": "app"}, {"Content-Type": "text/plain"}, path="/api/log/open")
        check("text/plain: 415", r.status_code == 415)
        r = post({"which": "app"}, {"Host": "evil.example"}, path="/api/log/open")
        check("foreign Host: 403", r.status_code == 403)
        check("nothing opened by rejected requests", calls == [], str(calls))
        applog._IS_WINDOWS = False
        r = post({"which": "app"}, path="/api/log/open")
        check("not Windows: 501", r.status_code == 501 and calls == [], f"{r.status_code}")
        applog._IS_WINDOWS = True

        def fail(_p):
            raise OSError("no application is associated")
        applog._startfile = fail
        r = post({"which": "app"}, path="/api/log/open")
        check("no viewer for .log: 500 with the reason", r.status_code == 500 and "associated" in r.text)
    finally:
        applog._startfile, applog._run_explorer, applog._IS_WINDOWS = real


def test_server_tail() -> None:
    print("\n-- GET /api/log?file=server")
    d = fresh("srv")
    (d / "server.log").write_text("".join(f"21:00:{i % 60:02d} INFO    ccc.server: line {i}\n" for i in range(3000)),
                                  encoding="utf-8")
    home = str(Path.home())
    (d / "crash.log").write_text("===== backend pid 1 started x =====\nFatal Python error: Segmentation fault\n"
                                 f'  File "{home.upper()}\\AppData\\Local\\Programs\\Python\\x.py", line 1 in f\n',
                                 encoding="utf-8")
    with open(d / "console.err.log", "w", encoding="utf-8") as f:
        for i in range(120_000):
            f.write(f"console line {i} " + "x" * 40 + "\n")
    r = client.get("/api/log", params={"file": "server", "tail": 100})
    j = r.json()
    names = [s["name"] for s in j["sections"]]
    check("sections: server.log, crash.log, console.err.log", names == ["server.log", "crash.log", "console.err.log"],
          str(names))
    srv = j["sections"][0]["lines"]
    check("server.log tail", len(srv) == 100 and srv[-1].endswith("line 2999") and j["path"].endswith("server.log")
          and j["lines"][:100] == srv)
    check("crash.log included", "Fatal Python error: Segmentation fault" in j["sections"][1]["lines"])
    check("lines = server.log, then crash.log and console.err.log under their own lines",
          "===== crash.log (last 3 lines) =====" in j["lines"] and "===== console.err.log (last 300 lines) =====" in
          j["lines"] and j["lines"][-1].startswith("console line 119999"), str([x for x in j["lines"] if "=====" in x]))
    all_lines = "\n".join(ln for s in j["sections"] for ln in s["lines"]).lower()
    check("the home folder (Windows user name) is hidden in the lines", j["sections"][1]["lines"][-1] ==
          '  File "%USERPROFILE%\\AppData\\Local\\Programs\\Python\\x.py", line 1 in f'
          and home.lower() not in all_lines, j["sections"][1]["lines"][-1])
    _p = applog._home_pattern([r"C:\Users\Åse Berg", r"C:\Users\SEBER~1", r"\\nas\home\ase"])
    for _t in (r"C:\Users\Åse Berg\x", r"'C:\\Users\\Åse Berg\\x'", r'"C:\\\\users\\\\åse berg\\\\x"', "file:///C:/Users/%C3%85se%20Berg/x", "C:/Users/Åse Berg/x",
               r"C:\\Users\\seber~1\\AppData\\Local\\Temp", r"\\nas\home\ase\x"):
        check(f"the home folder is hidden in {_t}", "%USERPROFILE%" in _p.sub("%USERPROFILE%", _t) and not any(
            w in _p.sub("%USERPROFILE%", _t).lower() for w in ("berg", "seber", r"\ase")), _p.sub("%USERPROFILE%", _t))
    check("another folder stays", _p.sub("-", r"C:\Users\Public\x D:\Åse Berg") == r"C:\Users\Public\x D:\Åse Berg")
    _home = str(Path.home())
    _e = {"t": 1_760_000_000_000, "level": "error", "source": "x", "msg": f"m {_home}\\a", "stack": f"E\n at {_home}\\b", "data": {"p": f"{_home}\\c"}, "seq": 990_001}
    applog.write_entries("s-home1", [_e])
    _got = applog.read_app_log("s-home1")
    check("the app's own log comes back with the home folder hidden, in the lines and in the entries", len(_got["entries"]) == 1
          and str(_got).count("%USERPROFILE%") >= 6 and Path.home().name.lower() not in str({k: _got[k] for k in ("lines", "entries")}).lower(), str(_got)[:300])
    ce = j["sections"][2]["lines"]
    check("console.err.log (6 MB) tail read from the end", len(ce) == 300 and ce[-1].startswith("console line 119999"),
          ce[-1][:30] if ce else "empty")
    (d / "console.err.log").write_text("", encoding="utf-8")
    j = client.get("/api/log", params={"file": "server", "tail": 10}).json()
    check("an empty console.err.log is left out of lines", not any("console.err.log" in x for x in j["lines"]))


CHILD = r"""
import sys, time, faulthandler
sys.path.insert(0, {backend!r})
import applog
d = {d!r}
applog.install_crash_handlers(d)
applog.configure(d, [])
applog.startup(console_handler=False)
print("marker written", flush=True)
faulthandler._sigsegv()
"""


def test_crash_handlers() -> None:
    print("\n-- crash handlers (a real native crash in a child process)")
    d = TMP / "native"
    d.mkdir()
    code = CHILD.format(backend=str(BACKEND), d=str(d))
    t0 = time.time()
    p = subprocess.run([sys.executable, "-I", "-c", code], capture_output=True, text=True, timeout=120)
    crash = (d / "crash.log").read_text(encoding="utf-8", errors="replace")
    check("child died of the segfault", p.returncode != 0 and "marker written" in p.stdout,
          f"exit {p.returncode} {p.stderr[-200:]!r}")
    check("crash.log has the fatal error and a traceback",
          ("Segmentation fault" in crash or "access violation" in crash) and "most recent call first" in crash
          and 'File "<string>"' in crash, crash[-300:])
    check("marker left behind", (d / "backend.running").exists())

    # the next start: install (reads the previous section, then writes its own line), then startup
    applog.uninstall_crash_handlers()
    applog._state.prev_crash_section = None
    real = (applog._system_shutdown_time, applog._boot_time)
    applog._system_shutdown_time = lambda: None
    applog._boot_time = lambda: t0 - 86400
    try:
        applog.install_crash_handlers(d)
        applog.configure(d, ORIGINS)
        r = applog.startup(console_handler=False)
    finally:
        applog._system_shutdown_time, applog._boot_time = real
    check("next start reports previous_crash with the child's traceback", r is not None
          and ("Segmentation fault" in r["crash_log_tail"] or "access violation" in r["crash_log_tail"])
          and "most recent call first" in r["crash_log_tail"], str(r)[:300])
    check("... with the home folder hidden", r is not None and str(Path.home()).lower() not in
          r["crash_log_tail"].lower() and ("%USERPROFILE%" in r["crash_log_tail"]
                                           or str(Path.home()).lower() not in crash.lower()))
    lines = (d / "crash.log").read_text(encoding="utf-8").splitlines()
    check("crash.log got this run's separator", lines[-1].startswith(f"===== backend pid {os.getpid()} started"),
          lines[-1])

    cap.records.clear()
    t = threading.Thread(target=lambda: 1 / 0, name="boom-thread")
    t.start()
    t.join()
    recs = [x for x in cap.records if x.levelno == logging.CRITICAL]
    check("uncaught exception in a thread: logged CRITICAL", len(recs) == 1 and "boom-thread" in recs[0].getMessage()
          and recs[0].exc_info and recs[0].exc_info[0] is ZeroDivisionError, str([x.getMessage() for x in recs]))
    cap.records.clear()
    try:
        raise ValueError("main thread boom")
    except ValueError as ex:
        sys.excepthook(type(ex), ex, ex.__traceback__)
    recs = [x for x in cap.records if x.levelno == logging.CRITICAL]
    check("uncaught exception (sys.excepthook): logged CRITICAL", len(recs) == 1, str(len(recs)))
    check("... and written to crash.log", "ValueError: main thread boom" in (d / "crash.log").read_text(encoding="utf-8"))
    applog.shutdown()
    applog.uninstall_crash_handlers()
    check("uninstall restores the hooks", sys.excepthook is not applog._excepthook
          and threading.excepthook is not applog._thread_excepthook)


def test_server_module() -> None:
    print("\n-- server.py wiring (imports torch; the lifespan runs with the model warm-up stubbed out)")
    d = TMP / "server"
    d.mkdir()
    os.environ["CCC_LOG_DIR"] = str(d)
    applog.uninstall_crash_handlers()
    applog._state.previous_crash = None  # left by test_crash_handlers; server.py's lifespan is not run here
    t0 = time.time()
    import server  # noqa: E402

    check("server imported", True, f"{time.time() - t0:.1f} s")
    check("CCC_LOG_DIR honoured", server.LOG_DIR == d and applog._state.log_dir == d)
    check("crash handlers installed into it", f"===== backend pid {os.getpid()}" in (d / "crash.log").read_text())
    routes = list(server.app.router.routes)

    def holds_applog(r) -> bool:  # FastAPI >= 0.16x wraps included routers; older versions copy the routes
        return getattr(r, "original_router", None) is applog.router or getattr(r, "path", "") == "/api/log"

    i_log = next((i for i, r in enumerate(routes) if holds_applog(r)), None)
    i_spa = next((i for i, r in enumerate(routes) if getattr(r, "path", "") == "/{full_path:path}"), None)
    check("/api/log routes before the SPA fallback", i_log is not None and i_spa is not None and i_log < i_spa,
          f"{i_log} < {i_spa}")
    c = TestClient(server.app, base_url=BASE)
    r = c.post("/api/log", content=json.dumps({"session": "s-srv", "entries": [entry("through server.py", 1)]}),
               headers={**JSON, "Origin": BASE})
    check("POST /api/log through server.app", r.status_code == 200 and r.json()["acked"] == 1, r.text)
    r = c.post("/api/log", content=json.dumps({"session": "s-srv", "entries": [entry("x")]}),
               headers={**JSON, "Origin": "http://evil.example"})
    check("... foreign Origin: 403", r.status_code == 403, f"{r.status_code}")
    r = c.get("/api/log", params={"session": "s-srv"})
    check("GET /api/log through server.app", r.status_code == 200 and r.json()["lines"][0].endswith("through server.py")
          and r.json()["path"] == applog.redact(str((d / "app.log").resolve())), r.text[:200])
    r = c.get("/api/logs")
    check("unknown /api route still 404 from the SPA fallback", r.status_code == 404)
    server._health_models = lambda: {}
    server._gpu_name = lambda: None
    server.manager = type("M", (), {"stats": staticmethod(lambda: {})})()
    r = c.get("/api/health")
    check("/api/health has previous_crash: null", r.status_code == 200 and "previous_crash" in r.json()
          and r.json()["previous_crash"] is None, r.text[:200])
    _plant_marker(d, 999_994, time.time() - 600, time.time() - 30)
    real = (applog._pid_alive, applog._system_shutdown_time, applog._boot_time)
    applog._pid_alive, applog._system_shutdown_time, applog._boot_time = (lambda p, s: False), (lambda: None), (
        lambda: time.time() - 86400)
    try:
        applog.startup(console_handler=False)
    finally:
        applog._pid_alive, applog._system_shutdown_time, applog._boot_time = real
    pc = c.get("/api/health").json()["previous_crash"]
    check("/api/health reports a planted crash", isinstance(pc, dict) and pc["pid"] == 999_994
          and {"at", "at_text", "pid", "crash_log_tail"} <= set(pc), str(pc)[:200])
    applog.shutdown()
    check("marker removed by applog.shutdown()", not (d / "backend.running").exists())

    # server.py's real lifespan (its model warm-up stubbed out): writes the marker, removes it on a clean exit
    server._startup = lambda: None
    with TestClient(server.app, base_url=BASE) as c2:
        m = json.loads((d / "backend.running").read_text(encoding="utf-8"))
        check("lifespan start-up writes backend.running with this pid", m["pid"] == os.getpid())
        check("... and /api/health says no previous crash", c2.get("/api/health").json()["previous_crash"] is None)
    check("lifespan clean shutdown removes backend.running", not (d / "backend.running").exists())
    applog.uninstall_crash_handlers()
    root = logging.getLogger()
    for h in list(root.handlers):
        if isinstance(h, logging.FileHandler):
            h.close()
            root.removeHandler(h)


def main() -> int:
    print(f"temp log folders under {TMP}")
    test_guards()
    test_limits()
    test_format()
    test_rotation()
    test_ack()
    test_marker()
    test_marker_fixes()
    test_open()
    test_server_tail()
    test_crash_handlers()
    if "--no-server" not in sys.argv:
        test_server_module()
    failed = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    try:
        code = main()
    finally:
        applog.uninstall_crash_handlers()
        if applog._state.writer is not None:
            applog._state.writer.close()
        shutil.rmtree(TMP, ignore_errors=True)
    sys.exit(code)
