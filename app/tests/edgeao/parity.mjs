#!/usr/bin/env node
/**
 * Gate G5 (docs/EDGE_OCCLUSION.md section 8): the viewport equals the export. A view of the strip card at S = zoom x dpr in
 * {2, 4, 8} (default dpr 1) against the export tile of the same frame rectangle (the zoom harness: alignedView puts the viewport
 * and the export on one pixel grid; exportRegion renders the tile exactly like Renderer.renderToPixels), with the tolerance of
 * the existing view-equals-export gate (tests/zoom/equiv.mjs, RND-135): mean <= 0.01, max <= 2 LSB, 0 px over 2 LSB. The crops
 * hold the printer right edge (the shadow side), the cardstock right edge and the stack top corner. The same strip with
 * Edge shadow 0 must pass the same limits, so the ring is the only thing that differs between the two runs.
 *
 *   node tests/edgeao/parity.mjs [--dprs 1] [--S 2,4,8] [--out <dir>] [--force]
 *
 * The viewport side of the comparison is today's present path until the zoom view-region renderer (W2) exists. That path is a
 * bilinear magnification of a frame drawn at scale <= 1 (red by design in tests/zoom/equiv.mjs); this script therefore
 * compares the VIEW REGION (window.__engine.readViewRegion) and SKIPS with that reason when the hook is missing. The export
 * side runs either way: the ring is then checked region against region (aligned origin against an origin offset by 32).
 */
import { join } from 'node:path';
import { alignedView, exportCrop, flag, geometry, gpuBlocked, has, log, openStrip, outDir, reporter, setEdge, withDemo } from './lib.mjs';
import { crop, diffImage, diffStats, savePng } from '../zoom/img.mjs';

const rep = reporter('edgeao-parity');
const out = outDir('edgeao-parity');
const DPRS = String(flag('dprs', '1')).split(',').map(Number);
const SS = String(flag('S', '2,4,8')).split(',').map(Number);
const CW = 256, CH = 192;
const LIMIT = { mean: 0.01, max: 2, over2: 0 };
const ok = (s) => s.mean <= LIMIT.mean && s.max <= LIMIT.max && s.over2 <= LIMIT.over2;
const round = (s) => ({ mean: +s.mean.toFixed(4), max: s.max, over2: s.over2 });

if (await gpuBlocked(rep, [['G5', 'viewport equals export at zoom 2, 4, 8 (ring on and Edge shadow 0)']])) {
  rep.done();
  process.exit(0);
}

const SPOTS = [
  { key: 'printer-shadow', piece: 'printer', dx: +1, dy: 0 },
  { key: 'cardstock-shadow', piece: 'cardstock', dx: +1, dy: 0 },
  { key: 'stack-top-corner', piece: 'stack-top', dx: +1, dy: +1 },
];

for (const dpr of DPRS) {
  // (a page whose canvas fits the 4.5 Mpx view-frame budget with the strip's reach at S 8: the strip has a frosted tissue, reach 3.5 mm,
  // and a bigger page is rendered at S_eff 7.84 and magnified, which is not the comparison of this gate)
  await withDemo({ width: 1000, height: 700, dpr, setup: (h) => openStrip(h.page, {}) }, async (h) => {
    const { page } = h;
    const g = await geometry(page);
    const k = g.dpi / 25.4;
    const hook = await page.evaluate(() => (typeof window.__engine?.readViewRegion === 'function' ? 'engine' : typeof window.__gluesdayDiag?.viewRegion === 'function' ? 'diag' : null));
    for (const mode of ['ring', 'eao0']) {
      if (mode === 'eao0') await setEdge(page, 0);
      for (const S of SS) {
        for (const sp of SPOTS) {
          const piece = g.pieces.find((p) => p.key === sp.piece);
          const c = [(piece.cx + (sp.dx * piece.w) / 2) * k, (piece.cy + (sp.dy * piece.h) / 2) * k];
          const tag = `${mode}-dpr${dpr}-S${S}-${sp.key}`;
          const v = await alignedView(page, S, c, CW, CH);
          const exp = await exportCrop(page, { S, x0: v.x0, y0: v.y0, w: CW, h: CH });
          if (exp.error) { rep.skip('G5', tag, exp.error); continue; }
          // export side proof: the same crop from a region with another origin must agree to 1 LSB (the ring is a function of mm)
          const exp2 = await exportCrop(page, { S, x0: v.x0, y0: v.y0, w: CW, h: CH, shift: 32 });
          const sr = diffStats(exp.img, 0, 0, exp2.img, 0, 0, CW, CH);
          rep.check('G5', `${tag}: export region origin +32 vs aligned (max 1 LSB)`, sr.max <= 1 && sr.over2 === 0, round(sr));
          if (!hook) { rep.skip('G5', `${tag}: viewport vs export`, 'view-region renderer (W2, window.__engine.readViewRegion) not built yet'); continue; }
          const vr = await page.evaluate((hook) => {
            const r = hook === 'engine' ? window.__engine.readViewRegion() : window.__gluesdayDiag.viewRegion();
            if (!r) return null;
            return { S: r.S, tileX: r.tileX, tileY: r.tileY, width: r.width, height: r.height, b64: window.__zk.b64(new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength)) };
          }, hook);
          if (!vr) { rep.fail('G5', `${tag}: the hook returned null (the whole-frame path drew the view above S = 1)`); continue; }
          const data = Buffer.from(vr.b64, 'base64');
          const region = { w: vr.width, h: vr.height, data: new Uint8Array(data.buffer, data.byteOffset, data.length) };
          const s = diffStats(region, v.x0 - vr.tileX, v.y0 - vr.tileY, exp.img, 0, 0, CW, CH);
          rep.check('G5', `${tag}: viewport (view region) equals export`, ok(s) && Math.abs(vr.S - S) < 1e-9, { ...round(s), regionS: vr.S });
          if (!ok(s)) savePng(join(out, `${tag}-diffx16.png`), diffImage(crop(region, v.x0 - vr.tileX, v.y0 - vr.tileY, CW, CH), exp.img, 16));
        }
      }
    }
    log(`dpr ${dpr} done`);
  });
}

const code = rep.done({ crops: out });
process.exitCode = code;
