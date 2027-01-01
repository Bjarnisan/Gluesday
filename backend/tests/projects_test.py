"""Unit test of the project storage (backend/projects.py) in a temporary folder: no server, no GPU.

    backend\\.venv\\Scripts\\python.exe backend\\tests\\projects_test.py

Covers .gluesday save/list/load/thumbnail/delete and the older .xmascard files (from before the app was renamed
to Gluesday): listed and loaded by name, re-saved as .gluesday with the old file moved to .backups/, one list entry
per name, deleted together. Exit code 1 if any check failed.
"""
from __future__ import annotations

import io
import json
import os
import shutil
import sys
import tempfile
import threading
import time
import zipfile
from pathlib import Path

TMP = Path(tempfile.mkdtemp(prefix="gluesday-projects-test-"))
os.environ["CCC_PROJECTS_DIR"] = str(TMP)  # must be set before ai.config is imported
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import projects  # noqa: E402

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append((name, ok, info))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info else ""), flush=True)
    return ok


def card_zip(name: str, fmt: str = "gluesday", thumb: bytes | None = b"\x89PNG fake") -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("project.json", json.dumps({"format": fmt, "version": 1, "name": name, "layers": []}))
        if thumb:
            z.writestr("assets/thumbnail.png", thumb)
    return buf.getvalue()


def put(name: str, data: bytes) -> dict:
    f, tmp = projects.begin_upload(name)
    with f:
        f.write(data)
    return projects.commit_upload(name, tmp, len(data))


def read(name: str) -> bytes:
    with projects.read_bytes_io(name) as f:
        return f.read()


def names() -> list[str]:
    return [p["name"] for p in projects.list_projects()]


def main() -> int:
    print(f"projects dir: {TMP}")
    check("PROJECTS_DIR is the temp folder", projects.PROJECTS_DIR.resolve() == TMP.resolve(), str(projects.PROJECTS_DIR))
    check("new extension", projects.EXT == ".gluesday" and ".xmascard" in projects.LEGACY_EXTS)

    # --- new files
    a = card_zip("Family 2026")
    r = put("Family 2026", a)
    check("PUT writes <name>.gluesday", (TMP / "Family 2026.gluesday").is_file() and r["name"] == "Family 2026", str(r))
    check("listed", names() == ["Family 2026"], str(names()))
    check("read back", read("Family 2026") == a)
    check("thumbnail", projects.thumbnail("Family 2026") == (b"\x89PNG fake", "image/png"))
    check("name with .gluesday suffix means the same card", read("Family 2026.gluesday") == a)
    b = card_zip("Family 2026 v2")
    put("Family 2026", b)
    check("overwrite keeps the previous version in .backups", (TMP / ".backups" / "Family 2026.gluesday").read_bytes() == a)
    check("overwrite stores the new bytes", read("Family 2026") == b)

    # --- older .xmascard files
    old = card_zip("Christmas card", fmt="xmascard", thumb=b"old thumb")
    (TMP / "Grandma.xmascard").write_bytes(old)
    time.sleep(0.02)
    check("an .xmascard is listed by its name", sorted(names()) == ["Family 2026", "Grandma"], str(names()))
    check("path_for finds the .xmascard", projects.path_for("Grandma").name == "Grandma.xmascard")
    check("an .xmascard loads", read("Grandma") == old)
    check("name with .xmascard suffix means the same card", read("Grandma.xmascard") == old)
    check("an .xmascard has a thumbnail", projects.thumbnail("Grandma") == (b"old thumb", "image/png"))
    new = card_zip("Grandma")
    r = put("Grandma", new)
    check("re-saving an .xmascard writes <name>.gluesday", (TMP / "Grandma.gluesday").read_bytes() == new and r["name"] == "Grandma", str(r))
    check("... and moves the old .xmascard to .backups", not (TMP / "Grandma.xmascard").exists()
          and (TMP / ".backups" / "Grandma.xmascard").read_bytes() == old)
    check("... and the list shows it once", sorted(names()) == ["Family 2026", "Grandma"], str(names()))
    check("... and it loads the new bytes", read("Grandma") == new)

    # both files present (e.g. copied in by hand): .gluesday wins, one list entry, delete removes both
    (TMP / "Both.xmascard").write_bytes(old)
    put("Both", new)
    (TMP / "Both.xmascard").write_bytes(old)  # put moved it away; put it back
    lst = [p for p in projects.list_projects() if p["name"].lower() == "both"]
    check("same name in both formats is listed once", len(lst) == 1 and lst[0]["size"] == len(new), str(lst))
    check(".gluesday is preferred over .xmascard", read("Both") == new)
    check("delete returns True", projects.delete("Both") is True)
    check("delete moves both files to .trash", not (TMP / "Both.gluesday").exists() and not (TMP / "Both.xmascard").exists()
          and len(list((TMP / ".trash").glob("Both.*.gluesday"))) == 1 and len(list((TMP / ".trash").glob("Both.*.xmascard"))) == 1)
    check("deleted card is no longer listed", "Both" not in names(), str(names()))

    # delete of a lone .xmascard
    (TMP / "Lonely.xmascard").write_bytes(old)
    check("delete of an .xmascard", projects.delete("Lonely") and not (TMP / "Lonely.xmascard").exists() and "Lonely" not in names())
    check("delete of a missing card returns False", projects.delete("Nobody") is False)
    try:
        read("Nobody")
        check("missing card -> FileNotFoundError", False)
    except FileNotFoundError:
        check("missing card -> FileNotFoundError", True)

    # unrelated files are not cards
    (TMP / "notes.txt").write_text("x")
    (TMP / "Half.gluesday.part").write_bytes(b"x")
    check("other files are not listed", sorted(names()) == ["Family 2026", "Grandma"], str(names()))

    # bad names are still rejected
    for bad in ["../evil", "CON", ".hidden", "a\\b", "x:y", "", "trailing.", "CON.gluesday"]:
        try:
            projects.save_path_for(bad)
            check(f"bad name {bad!r} rejected", False)
        except projects.BadName:
            check(f"bad name {bad!r} rejected", True)

    # a virus scanner or the search index holds the card for a moment: the save waits for it
    put("Held", card_zip("first")); second = card_zip("second")
    held = open(TMP / "Held.gluesday", "rb")
    threading.Timer(0.3, held.close).start()
    try:
        put("Held", second)
        check("a card that is held for a moment is saved all the same", read("Held") == second)
    except OSError as e:
        check("a card that is held for a moment is saved all the same", False, str(e))
    held.close()
    check("nothing is left beside it", not list(TMP.glob(".upload-*")))

    failed = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    try:
        code = main()
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    sys.exit(code)
