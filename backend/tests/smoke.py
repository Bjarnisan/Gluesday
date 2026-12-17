"""End-to-end smoke test of the backend API with real photos (app/public/samples).

Usage (server must be running on 127.0.0.1:8765):
    backend\\.venv\\Scripts\\python.exe backend\\tests\\smoke.py [--out DIR] [--no-gen] [--no-quality] [--base URL]

Writes overlays of every returned mask (and generated images) into --out so they can be inspected, and prints a
timing table. Exit code 1 if any check failed.
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO = Path(__file__).resolve().parents[2]
SAMPLES = REPO / "app" / "public" / "samples"

# sample -> (click point, box, text prompt)
CASES = {
    "portrait-man-outdoors.jpg": ((800, 730), (395, 40, 1215, 1067), "man"),
    "portrait-man-studio.jpg": ((660, 700), (0, 80, 1334, 2000), "man"),
    "dog-corgi.jpg": ((670, 1190), (390, 460, 970, 1840), "dog"),
    "christmas-tree-presents.jpg": ((500, 1000), (150, 120, 1000, 1500), "christmas tree"),
    "cat-tabby.jpg": ((600, 900), (170, 230, 960, 1590), "cat"),
}
# unknown sample files get a centre click, a centre box and the prompt "animal"

results: list[tuple[str, bool, str]] = []
timings: list[tuple[str, float]] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append((name, ok, info))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info else ""), flush=True)
    return ok


class Api:
    def __init__(self, base: str) -> None:
        self.base = base.rstrip("/")

    def req(self, method: str, path: str, body: bytes | None = None, ctype: str | None = None,
            timeout: float = 600):
        r = urllib.request.Request(self.base + path, data=body, method=method)
        if ctype:
            r.add_header("Content-Type", ctype)
        t0 = time.time()
        try:
            with urllib.request.urlopen(r, timeout=timeout) as resp:
                data = resp.read()
                return resp.status, data, resp.headers, time.time() - t0
        except urllib.error.HTTPError as e:
            return e.code, e.read(), e.headers, time.time() - t0

    def json(self, method: str, path: str, obj=None, timeout: float = 600):
        body = json.dumps(obj).encode() if obj is not None else None
        st, data, h, dt = self.req(method, path, body, "application/json" if body else None, timeout)
        try:
            return st, json.loads(data), dt
        except Exception:  # noqa: BLE001
            return st, {"raw": data[:300].decode("utf-8", "replace")}, dt

    def upload(self, path: str, file: Path | tuple[str, bytes], fields: dict | None = None, timeout: float = 600):
        """file: a Path, or (filename, bytes)."""
        fname, data = (file.name, file.read_bytes()) if isinstance(file, Path) else file
        ctype = "image/png" if fname.lower().endswith(".png") else "image/jpeg"
        boundary = uuid.uuid4().hex
        parts = []
        for k, v in (fields or {}).items():
            parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode())
        parts.append(
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{fname}\"\r\n"
            f"Content-Type: {ctype}\r\n\r\n".encode() + data + b"\r\n")
        parts.append(f"--{boundary}--\r\n".encode())
        st, data, h, dt = self.req("POST", path, b"".join(parts), f"multipart/form-data; boundary={boundary}",
                                   timeout)
        try:
            return st, json.loads(data), dt
        except Exception:  # noqa: BLE001
            return st, {"raw": data[:300].decode("utf-8", "replace")}, dt


def b64img(s: str) -> Image.Image:
    return Image.open(io.BytesIO(base64.b64decode(s)))


def overlay(photo: Image.Image, mask: Image.Image, points=(), box=None, label: str = "") -> Image.Image:
    """Photo with the cut-out region kept and the rest dimmed + red outline (for visual review)."""
    m = np.asarray(mask.convert("L")).astype(np.float32) / 255.0
    p = np.asarray(photo.convert("RGB")).astype(np.float32)
    dim = p * 0.25 + np.array([30, 60, 140], np.float32) * 0.35
    out = p * m[..., None] + dim * (1 - m[..., None])
    edge = np.asarray(mask.convert("L").filter(ImageFilter.FIND_EDGES)).astype(np.float32) / 255.0
    edge = np.clip(edge * 3, 0, 1)
    out = out * (1 - edge[..., None]) + np.array([255, 40, 40], np.float32) * edge[..., None]
    im = Image.fromarray(out.clip(0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    r = max(6, im.width // 120)
    for (x, y, lab) in points:
        d.ellipse([x - r, y - r, x + r, y + r], fill=(0, 255, 0) if lab == 1 else (255, 0, 255), outline="black")
    if box:
        d.rectangle(box, outline=(255, 255, 0), width=max(2, im.width // 400))
    if label:
        d.rectangle([0, 0, im.width, 28], fill=(0, 0, 0))
        d.text((8, 6), label, fill=(255, 255, 255))
    return im


def save_small(im: Image.Image, path: Path, side: int = 900) -> None:
    s = min(1.0, side / max(im.size))
    if s < 1:
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    im.convert("RGB").save(path, quality=88)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8765")
    ap.add_argument("--out", default=str(Path(tempfile.gettempdir()) / "ccc-smoke"))
    ap.add_argument("--no-gen", action="store_true")
    ap.add_argument("--no-quality", action="store_true")
    ap.add_argument("--samples", nargs="*", help="subset of sample file names")
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    api = Api(args.base)
    print(f"backend {args.base}  -> outputs in {out}")

    # ---------------------------------------------------------------- health
    st, h, dt = api.json("GET", "/api/health")
    check("GET /api/health", st == 200 and h.get("ok") is True, f"{h.get('device')} {h.get('gpu')}")
    models = h.get("models", {})
    for k in ("segment", "matting", "generate"):
        m = models.get(k, {})
        check(f"health.models.{k}", {"available", "loaded", "name", "note"} <= set(m), f"available={m.get('available')}")
    text_ok = bool(models.get("segment", {}).get("text"))

    # ---------------------------------------------------------------- segmentation + matting
    sample_files = [p for p in sorted(SAMPLES.glob("*.jpg")) if not args.samples or p.name in args.samples]
    for f in sample_files:
        photo = Image.open(f)
        W, H = photo.size
        case = CASES.get(f.name) or ((W // 2, H // 2), (W // 8, H // 8, W * 7 // 8, H * 7 // 8), "animal")
        (px, py), box, text = case
        stem = f.stem
        print(f"\n[{f.name}] {W}x{H}")
        # a random trailer after the JPEG end marker changes the content hash (-> a really uncached prepare)
        # without changing the pixels (decoders stop at EOI)
        fresh = (f.name, f.read_bytes() + b"\xff\xd9smoke" + uuid.uuid4().bytes)
        st, r, dt = api.upload("/api/segment/prepare", fresh)
        ok = check(f"prepare {stem}", st == 200 and r.get("width") == W and r.get("height") == H
                   and r.get("cached") is False, f"{dt*1000:.0f} ms (server {r.get('ms')} ms)")
        timings.append((f"prepare {stem} (uncached)", dt))
        if not ok:
            print("   ", r)
            continue
        iid = r["image_id"]
        st, r2, dt2 = api.upload("/api/segment/prepare", fresh)
        check(f"prepare cached {stem}", st == 200 and r2.get("cached") is True and r2.get("image_id") == iid,
              f"{dt2*1000:.0f} ms")

        # single click (multimask)
        st, r, dt = api.json("POST", "/api/segment", {"image_id": iid, "points": [[px, py]], "labels": [1]})
        ok = check(f"click {stem}", st == 200 and len(r.get("masks", [])) >= 1, f"{dt*1000:.0f} ms, {len(r.get('masks', []))} masks, scores {[round(s, 2) for s in r.get('scores', [])]}")
        timings.append((f"click {stem}", dt))
        if ok:
            m0 = b64img(r["masks"][0])
            check(f"click mask size {stem}", m0.size == (W, H) and m0.mode == "L", f"{m0.size} {m0.mode}")
            cov = (np.asarray(m0) > 127).mean()
            check(f"click mask non-trivial {stem}", 0.01 < cov < 0.95 and np.asarray(m0)[py, px] > 127,
                  f"coverage {cov:.2f}, clicked pixel {np.asarray(m0)[py, px]}")
            for i, s in enumerate(r["masks"]):
                save_small(overlay(photo, b64img(s), [(px, py, 1)], None, f"click mask {i} score {r['scores'][i]:.3f}"),
                           out / f"{stem}_click_{i}.jpg")
        # second click (refine) with a negative point outside the subject
        st, r, dt = api.json("POST", "/api/segment", {"image_id": iid, "points": [[px, py], [20, 20]],
                                                      "labels": [1, 0], "multimask": False})
        check(f"click+neg {stem}", st == 200 and len(r.get("masks", [])) == 1, f"{dt*1000:.0f} ms")
        timings.append((f"click2 {stem}", dt))
        # box
        st, r, dt = api.json("POST", "/api/segment", {"image_id": iid, "box": list(box)})
        ok = check(f"box {stem}", st == 200 and len(r.get("masks", [])) >= 1, f"{dt*1000:.0f} ms")
        if ok:
            save_small(overlay(photo, b64img(r["masks"][0]), [], box, "box"), out / f"{stem}_box.jpg")
        # text
        if text_ok:
            st, r, dt = api.json("POST", "/api/segment", {"image_id": iid, "text": text})
            ok = check(f"text '{text}' {stem}", st == 200 and len(r.get("masks", [])) >= 1,
                       f"{dt*1000:.0f} ms backend={r.get('backend')} boxes={r.get('boxes')}")
            timings.append((f"text {stem}", dt))
            if ok:
                bx = r.get("boxes", [None])[0] if r.get("boxes") else None
                save_small(overlay(photo, b64img(r["masks"][0]), [], bx, f"text '{text}'"), out / f"{stem}_text.jpg")
        # matting
        st, r, dt = api.upload("/api/matting", f)
        ok = check(f"matting {stem}", st == 200 and "mask" in r, f"{dt*1000:.0f} ms ({r.get('inference_ms')} ms net)")
        timings.append((f"matting {stem}", dt))
        if ok:
            mm = b64img(r["mask"])
            check(f"matting mask size {stem}", mm.size == (W, H), str(mm.size))
            a = np.asarray(mm)
            cov = (a > 127).mean()
            # content, not just shape: subject point inside, top-left corner outside (catches NaN / empty mattes)
            check(f"matting mask content {stem}", 0.03 < cov < 0.9 and a[py, px] > 200 and a[4, 4] < 60,
                  f"coverage {cov:.2f}, at subject {a[py, px]}, at corner {a[4, 4]}")
            save_small(overlay(photo, mm, [], None, "matting"), out / f"{stem}_matting.jpg")
            mm.save(out / f"{stem}_matting_mask.png")

    # unknown image id -> 404
    st, r, dt = api.json("POST", "/api/segment", {"image_id": "nope", "points": [[1, 1]], "labels": [1]})
    check("segment unknown image_id -> 404", st == 404)
    st, r, dt = api.json("POST", "/api/segment", {"image_id": "nope"})
    check("segment without prompts -> 4xx", 400 <= st < 500)
    st, r, dt = api.upload("/api/segment/prepare", ("notes.jpg", b"this is not an image"))
    check("prepare non-image -> 400", st == 400, str(r.get("detail", ""))[:80])
    st, r, dt = api.upload("/api/matting", ("empty.png", b""))
    check("matting empty upload -> 400", st == 400, str(r.get("detail", ""))[:80])

    # a transparent PNG (already a cut-out) -> its own alpha comes back
    cut = Image.new("RGBA", (300, 200), (0, 0, 0, 0))
    ImageDraw.Draw(cut).ellipse([50, 30, 250, 170], fill=(200, 30, 40, 255))
    pb = io.BytesIO()
    cut.save(pb, "PNG")
    st, r, dt = api.upload("/api/matting", ("cutout.png", pb.getvalue()))
    ok = st == 200 and r.get("source") == "alpha"
    if ok:
        am = np.asarray(b64img(r["mask"]))
        ok = am.shape == (200, 300) and am[100, 150] == 255 and am[5, 5] == 0
    check("matting of a transparent PNG returns its alpha", ok, f"source={r.get('source')}")

    # text prompt with several instances: masks[0] = union, then one mask per box
    tree = SAMPLES / "christmas-tree-presents.jpg"
    if text_ok and tree.exists() and (not args.samples or tree.name in args.samples):
        st, r, dt = api.upload("/api/segment/prepare", tree)
        st, r, dt = api.json("POST", "/api/segment", {"image_id": r.get("image_id"), "text": "wrapped present"})
        nb, nm = len(r.get("boxes") or []), len(r.get("masks") or [])
        check("text with several matches -> union + instances", st == 200 and nb >= 2 and nm == nb + 1,
              f"{nb} boxes, {nm} masks, {dt*1000:.0f} ms")
        timings.append(("text 'wrapped present' (multi)", dt))
        if st == 200 and nm:
            photo = Image.open(tree)
            save_small(overlay(photo, b64img(r["masks"][0]), [], None, "text 'wrapped present' (union)"),
                       out / "christmas-tree-presents_text_multi.jpg")

    # ---------------------------------------------------------------- generation
    if not args.no_gen and models.get("generate", {}).get("available"):
        st, r, dt = api.json("POST", "/api/generate", {"prompt": "   "})
        check("generate empty prompt -> 400", st == 400, str(st))
        qualities = ["fast"] + ([] if args.no_quality else ["quality"])
        for q in qualities:
            if not models["generate"].get("qualities", {}).get(q, {}).get("available", True):
                print(f"  (skip {q}: not available)")
                continue
            for run, (prompt, cutout) in enumerate([
                ("a gingerbread man cookie with white icing and red buttons", True),
                ("a vintage Victorian illustration of a robin on a holly branch", True),
                ("a snowy pine forest at dusk, wide landscape", False),
            ]):
                st, r, dt = api.json("POST", "/api/generate", {"prompt": prompt, "quality": q, "cutout": cutout,
                                                               "seed": 42 + run, "count": 1}, timeout=900)
                ok = check(f"generate {q} #{run}", st == 200 and len(r.get("images", [])) == 1,
                           f"{dt:.2f} s total, per-image {r.get('per_image_seconds')}, gen {r.get('generate_seconds')}")
                timings.append((f"generate {q} #{run} (cutout={cutout})", dt))
                if ok:
                    it = r["images"][0]
                    img = b64img(it["image"])
                    img.save(out / f"gen_{q}_{run}.png")
                    if cutout:
                        gm = np.asarray(b64img(it["mask"])) if "mask" in it else None
                        gcov = float((gm > 127).mean()) if gm is not None else 0.0
                        check(f"generate {q} #{run} mask", gm is not None and 0.03 < gcov < 0.9 and gm[4, 4] < 60,
                              f"coverage {gcov:.2f}")
                        if "mask" in it:
                            save_small(overlay(img, b64img(it["mask"]), [], None, f"{q}: {prompt[:40]}"),
                                       out / f"gen_{q}_{run}_mask.jpg")
                else:
                    print("   ", r)
            # repeat with the same prompt (prompt-embedding cache) and count=2
            st, r, dt = api.json("POST", "/api/generate", {"prompt": "a red bauble ornament", "quality": q,
                                                           "cutout": False, "count": 2, "seed": 7}, timeout=900)
            check(f"generate {q} count=2", st == 200 and len(r.get("images", [])) == 2
                  and r["images"][0]["seed"] != r["images"][1]["seed"], f"{dt:.2f} s, per-image {r.get('per_image_seconds')}")
            timings.append((f"generate {q} count=2", dt))
        # tall size, count=2, and responsiveness: while a generation runs, /api/health (the frontend polls it
        # with a 4 s timeout) and clicks on the cutting mat must keep answering quickly
        click_iid = None
        if sample_files:
            st, r, dt = api.upload("/api/segment/prepare", sample_files[0])
            click_iid = r.get("image_id")
        bg: dict = {}

        def _bg_gen():
            bg["res"] = api.json("POST", "/api/generate", {"prompt": "a snowman with a red scarf", "quality": "fast",
                                                           "cutout": True, "width": 832, "height": 1216, "count": 2,
                                                           "seed": 3}, timeout=900)

        th = threading.Thread(target=_bg_gen)
        th.start()
        lat, click_lat, busy_seen = [], [], False
        while th.is_alive():
            st, h3, dt = api.json("GET", "/api/health", timeout=30)
            lat.append(dt if st == 200 else 99.0)
            busy_seen = busy_seen or bool(h3.get("models", {}).get("generate", {}).get("busy"))
            if click_iid and len(click_lat) < 3:
                st, r, dt = api.json("POST", "/api/segment", {"image_id": click_iid, "points": [[200, 200]],
                                                              "labels": [1]})
                click_lat.append(dt if st == 200 else 99.0)
            time.sleep(0.2)
        th.join()
        st, r, dt = bg["res"]
        ok = st == 200 and len(r.get("images", [])) == 2
        if ok:
            gi = b64img(r["images"][0]["image"])
            ok = gi.size == (832, 1216) and r.get("width") == 832 and r.get("height") == 1216
            gi.save(out / "gen_fast_tall.png")
        check("generate tall 832x1216 count=2", ok, f"{dt:.2f} s, per-image {r.get('per_image_seconds')}")
        check("health answers during generation", bool(lat) and max(lat) < 2.0,
              f"{len(lat)} polls, max {max(lat or [0]) * 1000:.0f} ms, busy seen={busy_seen}")
        if click_lat:
            check("clicks answer during generation", max(click_lat) < 5.0,
                  " / ".join(f"{c * 1000:.0f} ms" for c in click_lat))
        st, h2, _ = api.json("GET", "/api/health")
        print("  vram after generation:", h2.get("vram"))
        # segmentation still works (and is fast) after the generators took the GPU
        if sample_files:
            st, r, dt = api.upload("/api/segment/prepare", sample_files[0])
            iid = r.get("image_id")
            st, r, dt = api.json("POST", "/api/segment", {"image_id": iid, "points": [[100, 100]], "labels": [1]})
            check("click after generation", st == 200, f"{dt*1000:.0f} ms")
            timings.append(("click after generation", dt))

    # ---------------------------------------------------------------- projects
    name = "Smoke Test Project"
    q = urllib.parse.quote(name)
    buf = io.BytesIO()
    thumb = Image.new("RGB", (64, 48), (200, 30, 40))
    tb = io.BytesIO()
    thumb.save(tb, "PNG")
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("project.json", json.dumps({"version": 1, "name": name}))
        z.writestr("assets/thumbnail.png", tb.getvalue())
    st, data, hdr, dt = api.req("PUT", f"/api/projects/{q}", buf.getvalue(), "application/zip")
    check("PUT project", st == 200, data[:120].decode("utf-8", "replace"))
    st, lst, dt = api.json("GET", "/api/projects")
    entry = next((p for p in lst if p.get("name") == name), None) if isinstance(lst, list) else None
    check("GET /api/projects lists it", entry is not None and entry["size"] > 0 and entry["updatedAt"] > 1e12, str(entry))
    st, data, hdr, dt = api.req("GET", f"/api/projects/{q}")
    check("GET project zip", st == 200 and data == buf.getvalue(), f"{len(data)} bytes")
    st, data, hdr, dt = api.req("GET", f"/api/projects/{q}/thumbnail")
    check("GET thumbnail", st == 200 and data == tb.getvalue(), hdr.get("content-type", "") if hdr else "")
    st, data, hdr, dt = api.req("PUT", f"/api/projects/{q}", b"not a zip", "application/zip")
    check("PUT non-zip -> 400", st == 400)
    st, data, hdr, dt = api.req("GET", f"/api/projects/{q}")
    check("failed PUT kept old version", st == 200 and data == buf.getvalue())
    for bad in ["..%2F..%2Fevil", "CON", ".hidden", "a%5Cb", "x%3Ay"]:
        st, data, hdr, dt = api.req("PUT", f"/api/projects/{bad}", buf.getvalue(), "application/zip")
        check(f"PUT bad name '{urllib.parse.unquote(bad)}' rejected", st in (400, 404, 405), str(st))
    st, r, dt = api.json("DELETE", f"/api/projects/{q}")
    check("DELETE project", st == 200)
    st, data, hdr, dt = api.req("GET", f"/api/projects/{q}")
    check("deleted project -> 404", st == 404)
    # non-ASCII names (the owner's family name / Norwegian letters / emoji) survive the round trip
    uname = "Jul 2026 – Familie ÆØÅ 🎄"
    uq = urllib.parse.quote(uname)
    st, data, hdr, dt = api.req("PUT", f"/api/projects/{uq}", buf.getvalue(), "application/zip")
    ok = st == 200
    st, lst, dt = api.json("GET", "/api/projects")
    ok = ok and any(p.get("name") == uname for p in lst)
    st, data, hdr, dt = api.req("GET", f"/api/projects/{uq}")
    ok = ok and st == 200 and data == buf.getvalue()
    st, r, dt = api.json("DELETE", f"/api/projects/{uq}")
    check("non-ASCII project name round trip", ok and st == 200, uname)

    # ---------------------------------------------------------------- references
    st, refs, dt = api.json("GET", "/api/references")
    cats = refs.get("categories", []) if isinstance(refs, dict) else []
    n_img = sum(len(c.get("images", [])) for c in cats)
    check("GET /api/references", st == 200 and isinstance(cats, list), f"{len(cats)} categories, {n_img} images, {dt*1000:.0f} ms")
    first = next((c for c in cats if c.get("images")), None)
    if first:
        img = first["images"][0]
        st, data, hdr, dt = api.req("GET", img["url"])
        check("GET reference file via url", st == 200 and len(data) > 1000, img["url"])
        st, data, hdr, dt = api.req("GET", f"/references/{urllib.parse.quote(first['slug'])}/{urllib.parse.quote(img['file'])}")
        check("GET /references/<cat>/<file>", st == 200 and len(data) > 1000)
        st, data, hdr, dt = api.req("GET", "/api/references/files/..%2F..%2Fbackend/server.py")
        check("reference traversal blocked", st == 404, str(st))

    # ---------------------------------------------------------------- frontend
    st, data, hdr, dt = api.req("GET", "/")
    check("GET / serves HTML", st == 200 and b"<" in data[:200])
    st, data, hdr, dt = api.req("GET", "/some/client/route")
    check("SPA fallback", st == 200)
    st, data, hdr, dt = api.req("GET", "/api/definitely-not-here")
    check("unknown /api route -> 404", st == 404)

    # ---------------------------------------------------------------- summary
    print("\nTimings:")
    for k, v in timings:
        print(f"  {k:55s} {v*1000:9.0f} ms")
    failed = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed; outputs in {out}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
