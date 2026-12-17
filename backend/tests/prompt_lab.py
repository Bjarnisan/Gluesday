"""Prompt lab for the fast cut-out generator (SDXL-Lightning + white start-latent bias + BiRefNet).

Generates Christmas subjects x the frontend's style modifiers with several isolation variants through the
running backend (POST /api/generate with the testing-only `lab` knobs) and measures, per variant:

  clean border  the outer 2.5 % band of the picture is plain white (>= 97 % near-white pixels)
  touches edge  the subject mask reaches the picture edge (it would be cut off)
  backdrop      a non-white area that is not the subject covers > 4 % of the picture (painted background)
  medallion     a backdrop that sits behind the subject and is enclosed (disc / oval / panel), or a matte that
                is itself a filled ellipse much bigger than a round subject would be
  coverage      fraction of the picture covered by the subject mask

  backend\\.venv\\Scripts\\python.exe backend\\tests\\prompt_lab.py --out <dir> [--variants A,B] [--subjects 7]
      [--styles all|none,vintage] [--seed 1234] [--url http://127.0.0.1:8765]

Writes <out>/<variant>/<subject>__<style>.png (+ _mask.png), <out>/results.json and contact sheets
<out>/sheet_<variant>.jpg (rows = subjects, columns = styles).
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import re
import sys
import time
from pathlib import Path

import numpy as np
import requests
from PIL import Image, ImageDraw
from scipy import ndimage

REPO = Path(__file__).resolve().parents[2]
PROMPTS_TS = REPO / "app" / "src" / "ui" / "ai" / "prompts.ts"

SUBJECTS = {
    "snowman": "a happy snowman with a carrot nose, top hat, scarf and stick arms",
    "robin": "a plump european robin bird with a red breast, perched",
    "holly": "a sprig of holly with glossy green leaves and red berries",
    "reindeer": "a cute reindeer with big antlers and a red nose, full body, standing",
    "gingerbread": "a gingerbread man cookie with white icing details and candy buttons",
    "santa": "jolly santa claus with a white beard, red suit and a sack of presents, full body",
    "bauble": "a shiny red glass christmas bauble ornament with a gold cap and ribbon loop",
}

VARIANTS = {
    # before (round 1): template at the end, bowl-shaped bias 0.06
    "A": {"template": "suffix", "shape": "bowl", "bias": 0.06},
    # early cut-out phrase, border-only bias (width = fraction of the half-side)
    # round 1 of the lab: early phrase + a late part that still said "no frame, no border, no scenery"
    "B": {"template": "early_neg", "shape": "border", "bias": 0.10, "width": 0.4},
    "C": {"template": "early_neg", "shape": "border", "bias": 0.06, "width": 0.4},
    "D": {"template": "early_neg", "shape": "bowl", "bias": 0.06},
    "E": {"template": "early_neg", "shape": "none", "bias": 0.0},
    "F": {"template": "early_neg", "shape": "border", "bias": 0.06, "width": 0.25},
    "G": {"template": "early_neg", "shape": "squircle", "bias": 0.06, "power": 2.0},
    "H": {"template": "early_neg", "shape": "corners", "bias": 0.08, "power": 2.0},
    "I": {"template": "early_neg", "shape": "border", "bias": 0.04, "width": 0.6},
    "J": {"template": "early_neg", "shape": "bowl", "bias": 0.04},
    # round 2: positive words only (CLIP can't negate; Lightning has no CFG for the negative prompt)
    "K": {"template": "early", "shape": "bowl", "bias": 0.06},
    "L": {"template": "early", "shape": "squircle", "bias": 0.06, "power": 2.0},
    "M": {"template": "suffix", "shape": "squircle", "bias": 0.06, "power": 2.0},
    "N": {"template": "early_short", "shape": "bowl", "bias": 0.06},
    "O": {"template": "suffix_pos", "shape": "bowl", "bias": 0.06},
    "P": {"template": "early", "shape": "bowl", "bias": 0.08},
    "Q": {"template": "suffix_pos", "shape": "squircle", "bias": 0.06, "power": 2.0},
    # the helper's built-in defaults (no lab knobs): what the app gets
    "Z": {},
}


def style_mods() -> dict[str, str]:
    """id -> phrase, parsed from the frontend's prompts.ts (so the lab follows the app)."""
    src = PROMPTS_TS.read_text(encoding="utf-8")
    block = src[src.index("STYLE_MODS"):]
    block = block[: block.index("];")]
    out = {}
    for m in re.finditer(r"\{\s*id:\s*'([^']+)'.*?phrase:\s*(['\"])(.*?)\2", block, re.S):
        out[m.group(1)] = m.group(3)
    return out


def cutout_phrases() -> dict[str, str]:
    """id -> cutoutPhrase (style phrasing used when the picture is made for cutting out), if present."""
    src = PROMPTS_TS.read_text(encoding="utf-8")
    block = src[src.index("STYLE_MODS"):]
    block = block[: block.index("];")]
    out = {}
    for m in re.finditer(r"\{\s*id:\s*'([^']+)'[^{}]*?cutoutPhrase:\s*(['\"])(.*?)\2", block, re.S):
        out[m.group(1)] = m.group(3)
    return out


def b64img(s: str) -> Image.Image:
    return Image.open(io.BytesIO(base64.b64decode(s)))


def metrics(img: Image.Image, mask: Image.Image, subject: str) -> dict:
    s = 256
    a = np.asarray(img.convert("RGB").resize((s, s), Image.BILINEAR)).astype(np.int16)
    m = np.asarray(mask.convert("L").resize((s, s), Image.BILINEAR)) >= 128
    mn, mx = a.min(axis=2), a.max(axis=2)
    white = (mn >= 225) & (mx - mn <= 30)
    b = max(2, round(0.025 * s))
    band = np.zeros((s, s), bool)
    band[:b] = band[-b:] = True
    band[:, :b] = band[:, -b:] = True
    border_white = float(white[band].mean())
    nonwhite = (mn < 215) | (mx - mn > 40)
    subj = ndimage.binary_dilation(m, iterations=max(2, round(0.03 * s)))
    back = nonwhite & ~subj
    back = ndimage.binary_opening(back, iterations=2)  # ignore thin outlines / noise
    back_frac = float(back.mean())
    medallion = False
    reason = ""
    if back_frac > 0.04 and m.any():
        # rays from the subject's centre: in how many directions is there backdrop beyond the subject?
        cy, cx = ndimage.center_of_mass(m)
        hits = 0
        n_dir = 72
        for k in range(n_dir):
            ang = 2 * np.pi * k / n_dir
            dy, dx = np.sin(ang), np.cos(ang)
            r = np.arange(1, s * 0.75)
            yy = np.round(cy + dy * r).astype(int)
            xx = np.round(cx + dx * r).astype(int)
            ok = (yy >= 0) & (yy < s) & (xx >= 0) & (xx < s)
            if back[yy[ok], xx[ok]].any():
                hits += 1
        surround = hits / n_dir
        frame_touch = float(back[band].mean())
        if surround >= 0.6 and frame_touch < 0.35:
            medallion, reason = True, f"backdrop {back_frac:.2f} surrounds {surround:.2f}, frame {frame_touch:.2f}"
    cov = float(m.mean())
    if m.any() and not medallion and subject != "bauble":
        ys, xs = np.nonzero(m)
        h, w = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
        fill = m.sum() / (np.pi / 4 * h * w)
        filled = ndimage.binary_fill_holes(m)
        solidity = m.sum() / max(1, filled.sum())
        if cov > 0.25 and 0.9 < fill < 1.06 and solidity > 0.97:
            medallion, reason = True, f"mask is a filled ellipse (fill {fill:.2f}, cov {cov:.2f})"
    return {"border_white": round(border_white, 4), "clean_border": border_white >= 0.97,
            "backdrop": back_frac > 0.04, "backdrop_frac": round(back_frac, 4), "medallion": medallion,
            "medallion_reason": reason, "coverage": round(cov, 4),
            "touches_edge": bool(m[band].any())}


def contact_sheet(rows: list[str], cols: list[str], cells: dict, path: Path, label: str) -> None:
    t = 150
    pad = 4
    top, left = 22, 80
    W = left + len(cols) * (t + pad)
    H = top + len(rows) * (t + pad) + 18
    sheet = Image.new("RGB", (W, H), (60, 60, 60))
    d = ImageDraw.Draw(sheet)
    d.text((4, 4), label, fill=(255, 255, 255))
    for j, c in enumerate(cols):
        d.text((left + j * (t + pad) + 2, H - 16), c[:20], fill=(220, 220, 220))
    for i, r in enumerate(rows):
        d.text((4, top + i * (t + pad) + t // 2), r[:12], fill=(220, 220, 220))
        for j, c in enumerate(cols):
            cell = cells.get((r, c))
            if not cell:
                continue
            im, met = cell
            th = im.convert("RGB").resize((t, t), Image.BILINEAR)
            x, y = left + j * (t + pad), top + i * (t + pad)
            sheet.paste(th, (x, y))
            col = (220, 40, 40) if met["medallion"] else (240, 160, 0) if met["backdrop"] else \
                (60, 160, 230) if met["touches_edge"] else (40, 180, 60) if met["clean_border"] else (150, 150, 150)
            d.rectangle([x, y, x + t - 1, y + t - 1], outline=col, width=3)
    sheet.save(path, quality=85)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--variants", default="A,B")
    ap.add_argument("--subjects", type=int, default=len(SUBJECTS))
    ap.add_argument("--styles", default="all")
    ap.add_argument("--seed", type=int, default=1234)
    ap.add_argument("--url", default="http://127.0.0.1:8765")
    ap.add_argument("--cutout-phrases", action="store_true",
                    help="use the styles' cutoutPhrase (if prompts.ts defines one) instead of phrase")
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    styles = style_mods()
    if args.cutout_phrases:
        styles.update(cutout_phrases())
    if args.styles != "all":
        keep = args.styles.split(",")
        styles = {k: v for k, v in styles.items() if k in keep}
    subjects = dict(list(SUBJECTS.items())[: args.subjects])
    res_path = out / "results.json"
    results = json.loads(res_path.read_text()) if res_path.exists() else {}
    for vname in args.variants.split(","):
        knobs = VARIANTS[vname]
        vdir = out / vname
        vdir.mkdir(exist_ok=True)
        cells = {}
        t_gen = []
        for si, (sk, subj) in enumerate(subjects.items()):
            for sti, (stk, phrase) in enumerate(styles.items()):
                key = f"{vname}/{sk}__{stk}"
                seed = args.seed + 97 * si + 13 * sti
                extra = "" if re.search(r"christmas|xmas|santa|festive|yule", subj, re.I) else "christmas"
                body = {"prompt": "", "subject": subj, "style": phrase, "extra": extra, "cutout": True,
                        "quality": "fast", "seed": seed, "width": 1024, "height": 1024, "count": 1, "lab": knobs}
                t0 = time.time()
                for attempt in range(3):
                    try:
                        r = requests.post(args.url + "/api/generate", json=body, timeout=600)
                        r.raise_for_status()
                        break
                    except Exception as e:  # noqa: BLE001
                        print("retry", key, e, file=sys.stderr)
                        time.sleep(5)
                else:
                    continue
                dt = time.time() - t0
                j = r.json()
                it = j["images"][0]
                img, mask = b64img(it["image"]), b64img(it["mask"])
                img.save(vdir / f"{sk}__{stk}.png")
                mask.save(vdir / f"{sk}__{stk}_mask.png")
                met = metrics(img, mask, sk)
                met.update(seed=seed, seconds=round(dt, 2), gen_s=j.get("per_image_seconds"),
                           prompt=j.get("prompt_used"))
                results[key] = met
                cells[(sk, stk)] = (img, met)
                t_gen.extend(j.get("per_image_seconds") or [])
                print(f"{key:40s} border {met['border_white']:.3f} back {met['backdrop_frac']:.3f} "
                      f"med {int(met['medallion'])} edge {int(met['touches_edge'])} cov {met['coverage']:.2f} "
                      f"{dt:.1f}s", flush=True)
                res_path.write_text(json.dumps(results, indent=1))
        contact_sheet(list(subjects), list(styles), cells, out / f"sheet_{vname}.jpg",
                      f"variant {vname} {knobs}  green=clean border, blue=touches edge, orange=backdrop, red=medallion")
        summarize(results, vname, t_gen)


def summarize(results: dict, vname: str, t_gen: list | None = None) -> dict:
    rows = [v for k, v in results.items() if k.startswith(vname + "/")]
    if not rows:
        return {}
    n = len(rows)
    s = {
        "variant": vname, "n": n,
        "clean_border": round(sum(r["clean_border"] for r in rows) / n, 3),
        "touches_edge": round(sum(r["touches_edge"] for r in rows) / n, 3),
        "backdrop": round(sum(r["backdrop"] for r in rows) / n, 3),
        "medallion": round(sum(r["medallion"] for r in rows) / n, 3),
        "coverage_median": round(float(np.median([r["coverage"] for r in rows])), 3),
        "gen_s_median": round(float(np.median([g for r in rows for g in (r.get("gen_s") or [])])), 2)
        if any(r.get("gen_s") for r in rows) else None,
    }
    print("SUMMARY", json.dumps(s), flush=True)
    return s


def rescore(out: Path) -> None:
    """Recomputes the metrics of saved pictures (after changing metrics()) and redraws the sheets."""
    res_path = out / "results.json"
    results = json.loads(res_path.read_text())
    by_variant: dict[str, dict] = {}
    for key, met in results.items():
        v, name = key.split("/", 1)
        sk, stk = name.split("__", 1)
        p = out / v / f"{name}.png"
        if not p.exists():
            continue
        img = Image.open(p)
        new = metrics(img, Image.open(out / v / f"{name}_mask.png"), sk)
        met.update(new)
        by_variant.setdefault(v, {})[(sk, stk)] = (img, met)
    res_path.write_text(json.dumps(results, indent=1))
    for v, cells in by_variant.items():
        rows = list(dict.fromkeys(k[0] for k in cells))
        cols = list(dict.fromkeys(k[1] for k in cells))
        contact_sheet(rows, cols, cells, out / f"sheet_{v}.jpg", f"variant {v} {VARIANTS.get(v)}")
        summarize(results, v)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--summary":
        res = json.loads(Path(sys.argv[2]).read_text())
        for v in sorted({k.split("/")[0] for k in res}):
            summarize(res, v)
    elif len(sys.argv) > 1 and sys.argv[1] == "--rescore":
        rescore(Path(sys.argv[2]))
    else:
        main()
