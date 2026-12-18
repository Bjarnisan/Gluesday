"""Unit test of the reference library listing (backend/references.py): no server, no GPU.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\references_test.py

Builds a small references folder in a temporary directory and checks that the listing passes the "real versus
rendered" fields through (capture, realism_use, capture_note, capture_disputed), tolerates missing or odd values
(missing capture = unlabelled ""), lists images that are not in the manifest, and hides "_" folders. Then lists
the real references folder and prints labelled / unlabelled counts per folder. Exit code 1 if any check failed.
"""
from __future__ import annotations

import json
import shutil
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import references  # noqa: E402

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append((name, ok, info))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info else ""), flush=True)
    return ok


def _jpeg() -> bytes:
    """A tiny real JPEG (the listing reads the pixel size from its header)."""
    import io

    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (4, 3), (200, 180, 150)).save(buf, "JPEG")
    return buf.getvalue()


JPEG = _jpeg()

TMP = Path(tempfile.mkdtemp(prefix="gluesday-references-test-"))
try:
    cat = TMP / "01-test-cuts"
    cat.mkdir()
    for f in ("a__real-photo.jpg", "b__scan.jpg", "c__render.jpg", "d__no-capture.jpg", "e__odd.jpg", "f__unlisted.jpg"):
        (cat / f).write_bytes(JPEG)
    (cat / "manifest.json").write_text(json.dumps([
        {"file": "a__real-photo.jpg", "title": "A", "capture": "photo", "realism_use": "ground-truth",
         "capture_note": "  Phone photo on a desk.  "},
        {"file": "b__scan.jpg", "capture": "Scan", "realism_use": "mood-only", "capture_disputed": True,
         "capture_note": "A: scan / B: photo"},
        {"file": "c__render.jpg", "capture": "render", "realism_use": "mood-only", "capture_note": None,
         "capture_disputed": None},
        {"file": "d__no-capture.jpg", "title": "no capture fields at all"},
        {"file": "e__odd.jpg", "capture": "Digital Illustration", "realism_use": "Mood only",
         "capture_disputed": "auditors disagree"},
    ]), encoding="utf-8")
    (TMP / "02-empty").mkdir()
    (TMP / "02-empty" / "NOTES.md").write_text("# 02 - Empty: reference notes\n", encoding="utf-8")
    (TMP / "_thumbs").mkdir()
    (TMP / "_thumbs" / "x.jpg").write_bytes(JPEG)

    references.REFERENCES_DIR = TMP
    references.THUMB_DIR = TMP / "_thumbs"
    references._cache = None
    references._json_cache = None

    lib = references.list_references()
    slugs = [c["slug"] for c in lib["categories"]]
    check("'_' folders are not categories", "_thumbs" not in slugs, str(slugs))
    check("folder with only NOTES.md is listed", "02-empty" in slugs)
    c = next(c for c in lib["categories"] if c["slug"] == "01-test-cuts")
    by = {im["file"]: im for im in c["images"]}
    check("all 6 images listed (5 in manifest + 1 unlisted)", len(by) == 6, str(len(by)))
    check("pixel size read", by["a__real-photo.jpg"]["width"] == 4 and by["a__real-photo.jpg"]["height"] == 3)
    for im in by.values():
        missing = [k for k in ("capture", "realism_use", "capture_note", "capture_disputed") if k not in im]
        if missing:
            check(f"{im['file']} has all capture fields", False, str(missing))
    a, b, r, d, e, u = (by[f] for f in ("a__real-photo.jpg", "b__scan.jpg", "c__render.jpg", "d__no-capture.jpg",
                                         "e__odd.jpg", "f__unlisted.jpg"))
    check("photo passes through", a["capture"] == "photo" and a["realism_use"] == "ground-truth"
          and a["capture_note"] == "Phone photo on a desk." and a["capture_disputed"] is False, str(a))
    check("capture is lower-cased, disputed True kept", b["capture"] == "scan" and b["realism_use"] == "mood-only"
          and b["capture_disputed"] is True and b["capture_note"].startswith("A: scan"), str(b))
    check("render with null note / disputed", r["capture"] == "render" and r["capture_note"] == ""
          and r["capture_disputed"] is False, str(r))
    check("missing capture = unlabelled ''", d["capture"] == "" and d["realism_use"] == "" and d["capture_note"] == ""
          and d["capture_disputed"] is False, str(d))
    check("spaces normalised, disputed reason kept", e["capture"] == "digital-illustration"
          and e["realism_use"] == "mood-only" and e["capture_disputed"] == "auditors disagree", str(e))
    check("image not in manifest is unlabelled", u["capture"] == "" and u["title"] == "f__unlisted.jpg", str(u))
    check("synonyms", references.normalize_capture("Photograph") == "photo"
          and references.normalize_capture("AI") == "ai-generated"
          and references.normalize_capture("photo composite") == "photo-composite"
          and references.normalize_capture(None) == "" and references.normalize_capture(3) == "")
    raw, gz = references.list_references_json()
    j = json.loads(raw)
    check("JSON carries the fields", j["categories"][0]["images"][0].get("capture") == "photo")

    # bad manifest -> files still listed, unlabelled
    (cat / "manifest.json").write_text("{not json", encoding="utf-8")
    references._cache = None
    lib = references.list_references()
    c = next(c for c in lib["categories"] if c["slug"] == "01-test-cuts")
    check("invalid manifest: files listed, unlabelled", len(c["images"]) == 6
          and all(im["capture"] == "" for im in c["images"]))
finally:
    shutil.rmtree(TMP, ignore_errors=True)

# the real references folder
real = Path(__file__).resolve().parents[2] / "references"
references.REFERENCES_DIR = real
references.THUMB_DIR = real / "_thumbs"
references._cache = None
references._json_cache = None
t0 = time.time()
lib = references.list_references()
dt = time.time() - t0
total = sum(len(c["images"]) for c in lib["categories"])
check("real references folder lists", total > 0, f"{len(lib['categories'])} categories, {total} images, {dt*1000:.0f} ms")
print("\n  folder                          images  labelled  unlabelled  real  other  mood-only  disputed")
for c in lib["categories"]:
    ims = c["images"]
    if not ims:
        continue
    lab = sum(1 for im in ims if im["capture"])
    real_n = sum(1 for im in ims if im["capture"] in references.REAL_CAPTURES)
    mood = sum(1 for im in ims if im["realism_use"] == "mood-only")
    disp = sum(1 for im in ims if im["capture_disputed"])
    print(f"  {c['slug']:<31} {len(ims):>6}  {lab:>8}  {len(ims) - lab:>10}  {real_n:>4}  {lab - real_n:>5}  {mood:>9}  {disp:>8}")

bad = [r for r in results if not r[1]]
print(f"\n{len(results) - len(bad)}/{len(results)} checks passed")
sys.exit(1 if bad else 0)
