#!/usr/bin/env node
/**
 * Gate G3, texture energy per CSS px stays in a band across zoom (docs/ZOOM_TEXTURES.md). E_fine = RMS of the
 * difference-of-Gaussians band sigma 0.5-2 CSS px of the luma (0-255) in a window of at most 120 x 120 CSS px that lies
 * fully inside the surface (14 CSS px away from its border). Spots: bare card paper, felt (the tree), tape film, the
 * star, the glue smear and the lettering of the demo card.
 *
 *   node tests/zoom/energy.mjs [--dprs 1,2] [--out <dir>] [--before] [--quick]
 *
 * Gate numbers, at zoom 2, 4, 8 (dpr 1) and at the same device magnification at dpr 2 (zoom 1, 2, 4):
 *   0.6 <= E(z) / E(1) <= 1.7          E(1) = zoom 1, dpr 1, the same spot (the lettering stem is 14 canvas px wide: its
 *                                      window shrinks and its reference is taken in the same, smaller window)
 *   viewport E / export E >= 0.9       the export crop is the same device pixels rendered by an export tile at scale S
 *                                      (today viewport 0.37 paper, 0.26 felt, 0.09 lettering at 8x)
 *   paper E at zoom 8 >= 0.35          (zoom 1: 0.38, today 0.16)
 * The "zoom-out ratio vs area average >= 0.8" part of G3 is not measured here: the design does not define its reference.
 * Every row is the BEFORE record of today's renderer; the build lanes must turn the red rows green. Crops of every
 * viewport / export pair at S = 8 are written to --out.
 */
import { join } from 'node:path';
import { SPOTS, alignedView, assertSpots, exportCrop, flag, grab, has, log, outDir, reporter, withDemo } from './lib.mjs';
import { eFine, luma, savePng } from './img.mjs';

const rep = reporter('energy');
const out = outDir('energy');
const DPRS = has('quick') ? [1] : String(flag('dprs', '1,2')).split(',').map(Number);
const KEYS = ['paper', 'felt', 'tape', 'star', 'glue', 'lettering'];
const E1 = {}; // spot -> E(zoom 1, dpr 1) of the viewport
const table = {}; // dpr -> spot -> S -> { vp, ex }

/** Half size (CSS px) of the measured window at zoom z (CSS px per canvas px): inside the surface, at most 60. */
function windowHalf(spot, z) {
  const r = SPOTS[spot].clear * z;
  return Math.min(60, r - (r >= 40 ? 14 : 0.3 * r));
}
const measure = (img, dpr, half) => {
  const cx = img.w / 2, cy = img.h / 2, hd = half * dpr;
  const win = { x0: Math.max(0, Math.floor(cx - hd)), y0: Math.max(0, Math.floor(cy - hd)), x1: Math.min(img.w, Math.ceil(cx + hd)), y1: Math.min(img.h, Math.ceil(cy + hd)) };
  return eFine(luma(img), img.w, img.h, dpr, win);
};

for (const dpr of DPRS) {
  const Ss = dpr === 1 ? [1, 2, 4, 8] : [2, 4, 8];
  await withDemo({ width: 1600, height: 1000, dpr }, async (h) => {
    const { page } = h;
    await assertSpots(page, KEYS);
    for (const key of KEYS) {
      for (const S of Ss) {
        const z = S / dpr;
        const half = windowHalf(key, z);
        if (half < 6) { log(`${key} S=${S} dpr ${dpr}: window too small, skipped`); continue; }
        const cw = 2 * Math.ceil((half + 8) * dpr), ch = cw;
        const v = await alignedView(page, S, SPOTS[key].m, cw, ch);
        const vp = await grab(page, v.X0, v.Y0, cw, ch);
        const ex = await exportCrop(page, { S, x0: v.x0, y0: v.y0, w: cw, h: ch });
        if (ex.error) { rep.skip('G3', `${key} S=${S} dpr ${dpr}`, ex.error); continue; }
        const mv = measure(vp, dpr, half), me = measure(ex.img, dpr, half);
        ((table[dpr] ??= {})[key] ??= {})[S] = { half: +half.toFixed(1), vp: +mv.eFine.toFixed(3), ex: +me.eFine.toFixed(3), mean: +mv.mean.toFixed(1) };
        if (dpr === 1 && S === 1) E1[key] = mv.eFine;
        if (S === 8) { savePng(join(out, `dpr${dpr}-${key}-S8-viewport.png`), vp); savePng(join(out, `dpr${dpr}-${key}-S8-export.png`), ex.img); }
        log(`dpr ${dpr} ${key} S=${S}: E viewport ${mv.eFine.toFixed(3)}  export ${me.eFine.toFixed(3)}  (window half ${half.toFixed(0)} CSS px)`);
      }
    }
  });
}

// ------------------------------------------------------------------------------------------------ verdicts
const before = { definition: 'E_fine of luma 0-255, DoG sigma 0.5-2 CSS px, window <= 120 x 120 CSS px', E1, table, ratioToZoom1: {}, viewportOverExport: {} };
for (const dpr of DPRS) {
  for (const key of KEYS) {
    const row = table[dpr]?.[key];
    if (!row) continue;
    for (const S of [2, 4, 8]) {
      const c = row[S];
      if (!c) continue;
      const ref = E1[key];
      if (ref) {
        const ratio = c.vp / ref;
        rep.check('G3', `${key} E(S=${S}) / E(1), dpr ${dpr} (0.6 .. 1.7)`, ratio >= 0.6 && ratio <= 1.7, { ratio: +ratio.toFixed(3), E: c.vp, E1: +ref.toFixed(3) });
        (before.ratioToZoom1[`dpr${dpr}`] ??= {})[`${key}-S${S}`] = +ratio.toFixed(3);
      } else rep.skip('G3', `${key} E(S=${S}) / E(1), dpr ${dpr}`, 'no valid zoom-1 reference window');
      const vo = c.vp / c.ex;
      rep.check('G3', `${key} viewport / export E at S=${S}, dpr ${dpr} (>= 0.9)`, vo >= 0.9, { ratio: +vo.toFixed(3), viewport: c.vp, export: c.ex });
      (before.viewportOverExport[`dpr${dpr}`] ??= {})[`${key}-S${S}`] = +vo.toFixed(3);
    }
  }
}
const p8 = table[1]?.paper?.[8];
if (p8) rep.check('G3', 'bare card paper E at zoom 8 (>= 0.35)', p8.vp >= 0.35, { E: p8.vp, zoom1: +(E1.paper ?? 0).toFixed(3) });
rep.skip('G3', 'zoom-out E ratio vs area average (>= 0.8)', 'the design gives no reference definition; see shimmer.mjs for the mean-colour sweep');

process.exitCode = rep.done({ E1, table }, { G3: before });
