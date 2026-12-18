#!/usr/bin/env node
/**
 * Gate G2, view == export (docs/ZOOM_TEXTURES.md, amendments Z11, Z12): a view region at S = zoom x dpr in {2, 4, 8, 16}
 * must equal the renderToPixels crop of the same canvas rectangle: mean abs diff <= 0.01, max <= 2 LSB, 0 px over 2 LSB;
 * region against region with another size and origin: max 1 LSB (aligned origin and an origin offset by 32).
 *
 *   node tests/zoom/equiv.mjs [--dprs 1,1.25,1.5,2] [--s16] [--out <dir>] [--before] [--quick]
 *
 * What runs today:
 *   export side   __zk.exportRegion renders ONE export tile exactly like Renderer.renderToPixels (same plan, apron,
 *                 aligned origin, glow prepass). Proof of the machinery (the numbers of the analyst prototype: mean 0.003,
 *                 max 1 LSB, 0 px over 2 LSB at S = 2): region crops against a whole renderToPixels at S = 2, and region
 *                 against region (other origin, +32 offset, other apron) at S = 2, 4, 8 (--s16: 16).
 *   present path  the viewport canvas at zoom S / dpr (aligned to the export's pixel grid, alignedView) against the same
 *                 export crop: the BEFORE record (today the card is a bilinear magnification of a frame rendered at
 *                 scale <= 1, so these rows are red by design).
 *   view region   SKIPPED until the view-region renderer exists: see "THE HOOK" below.
 *
 * THE HOOK (what lane W2 must provide so the third part runs):
 *   window.__engine.readViewRegion()  (dev builds; also accepted as window.__gluesdayDiag.viewRegion())
 *     -> null when the last frame was drawn by the whole-frame path, else
 *        { S, tileX, tileY, width, height, data }   S = zoom x dpr exactly; data = RGBA8, row 0 = the TOP row of the
 *        region, covering frame pixels [tileX, tileX + width) x [tileY, tileY + height) at scale S, read straight
 *        from the view frame (before the present composites the desk).
 *   The script sets zoom / pan through the store (like a user), waits for idle, reads the region and compares the
 *   crop that is on screen with exportRegion of the same frame rectangle.
 */
import { join } from 'node:path';
import { SPOTS, alignedView, assertSpots, exportCrop, flag, grab, has, log, outDir, reporter, withDemo } from './lib.mjs';
import { diffStats, diffImage, savePng, crop } from './img.mjs';

const rep = reporter('equiv');
const out = outDir('equiv');
const DPRS = String(flag('dprs', '1,1.25,1.5,2')).split(',').map(Number);
const SS = has('quick') ? [2, 4] : [2, 4, 8];
if (has('s16')) SS.push(16);
const CW = 256, CH = 192;
const LIMIT = { mean: 0.01, max: 2, over2: 0 };
const ok = (s) => s.mean <= LIMIT.mean && s.max <= LIMIT.max && s.over2 <= LIMIT.over2;
const round = (s) => ({ mean: +s.mean.toFixed(4), max: s.max, over2: s.over2 });
const before = { proxy: {}, regionVsRegion: {}, presentPathVsExport: {}, viewRegion: 'not built' };

/** Page side: whole export at S = 2 against region crops; region against region at other origins. */
async function proxyInPage(spec) {
  const e = window.__engine, r = e.renderer, zk = window.__zk;
  const cmp = (a, aw, ax, ay, b, bw, bx, by, w, h) => {
    let sum = 0, max = 0, n = 0, over2 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ia = ((ay + y) * aw + ax + x) * 4, ib = ((by + y) * bw + bx + x) * 4;
      for (let c = 0; c < 3; c++) { const d = Math.abs(a[ia + c] - b[ib + c]); sum += d; if (d > max) max = d; if (d > 2) over2++; n++; }
    }
    return { mean: sum / n, max, over2 };
  };
  const res = { export: [], regionVsRegion: [] };
  await e.whenWarm(); await e.whenIdle();
  const input = e.renderInput(e.project);
  // ---- a whole export at S = 2 against crops of region renders (aligned origin, +32 origin offset)
  const S = 2;
  const t0 = performance.now();
  const px = r.renderToPixels(input, S);
  res.exportMs = Math.round(performance.now() - t0);
  res.exportSize = [px.width, px.height];
  for (const w of spec.windows) {
    for (const shift of [0, 32]) {
      const x0 = Math.round(w.c[0] * S) - spec.cw / 2, y0 = Math.round(w.c[1] * S) - spec.ch / 2;
      const rr = await zk.exportRegion({ S, x0, y0, w: spec.cw, h: spec.ch, shift });
      if (rr.error) { res.export.push({ key: w.key, shift, error: rr.error }); continue; }
      res.export.push({ key: w.key, shift, ...cmp(zk.lastRaw.buf, spec.cw, 0, 0, px.data, px.width, x0, y0, spec.cw, spec.ch), apron: rr.apron });
    }
  }
  // ---- region against region, S in spec.ss: the same crop from a region with another origin / apron
  for (const SS of spec.ss) {
    for (const w of spec.windows.slice(0, 2)) {
      const x0 = Math.round(w.c[0] * SS) - spec.cw / 2, y0 = Math.round(w.c[1] * SS) - spec.ch / 2;
      const a = await zk.exportRegion({ S: SS, x0, y0, w: spec.cw, h: spec.ch });
      if (a.error) { res.regionVsRegion.push({ key: w.key, S: SS, error: a.error }); continue; }
      const bufA = new Uint8Array(zk.lastRaw.buf);
      for (const [name, o] of [['offset32', { shift: 32 }], ['apron+64', { apron: a.apron + 64 }], ['x+37', { dx: 37 }]]) {
        const dx = o.dx ?? 0;
        // dx moves the crop inside a differently placed region: compare a crop shifted by dx px (the pixels they share)
        const b = await zk.exportRegion({ S: SS, x0: x0 + dx, y0, w: spec.cw, h: spec.ch, shift: o.shift, apron: o.apron });
        if (b.error) { res.regionVsRegion.push({ key: w.key, S: SS, name, error: b.error }); continue; }
        const bufB = zk.lastRaw.buf;
        res.regionVsRegion.push({ key: w.key, S: SS, name, regionA: [a.rx, a.ry, a.rw, a.rh], regionB: [b.rx, b.ry, b.rw, b.rh], ...cmp(bufA, spec.cw, dx, 0, bufB, spec.cw, 0, 0, spec.cw - dx, spec.ch) });
      }
    }
  }
  e.requestRender();
  return res;
}

await withDemo({ width: 1600, height: 1000, dpr: 1 }, async (h) => {
  const { page } = h;
  await assertSpots(page, ['paper', 'felt', 'treeedge']);
  const windows = ['paper', 'felt', 'treeedge'].map((k) => ({ key: k, c: SPOTS[k].c }));
  log('export-side proof (renderToPixels at S = 2 against region crops; region against region)');
  const px = await page.evaluate(proxyInPage, { windows, cw: CW, ch: CH, ss: SS });
  before.proxy = { exportMs: px.exportMs, exportSize: px.exportSize };
  for (const r of px.export) {
    if (r.error) { rep.skip('G2', `export tile S=2 ${r.key}`, r.error); continue; }
    rep.check('G2', `export-side S=2 ${r.key} origin shift ${r.shift}: region crop vs renderToPixels`, ok(r), { ...round(r), apron: r.apron });
    (before.proxy.rows ??= []).push({ key: r.key, shift: r.shift, ...round(r) });
  }
  for (const r of px.regionVsRegion) {
    if (r.error) { rep.skip('G2', `region vs region S=${r.S} ${r.key} ${r.name}`, r.error); continue; }
    rep.check('G2', `region vs region S=${r.S} ${r.key} ${r.name} (max 1 LSB)`, r.max <= 1 && r.over2 === 0, { ...round(r), regionA: r.regionA.join('x'), regionB: r.regionB.join('x') });
    (before.regionVsRegion[`S${r.S}`] ??= []).push({ key: r.key, name: r.name, ...round(r) });
  }
});

for (const dpr of DPRS) {
  await withDemo({ width: 1600, height: 1000, dpr }, async (h) => {
    const { page } = h;
    await assertSpots(page, ['paper', 'treeedge']);
    const hook = await page.evaluate(() => (typeof window.__engine?.readViewRegion === 'function' ? 'engine' : typeof window.__gluesdayDiag?.viewRegion === 'function' ? 'diag' : null));
    for (const S of SS) {
      for (const key of ['paper', 'treeedge']) {
        // a few screen positions: aligned, and the crop centre moved by 32 device px (another region origin)
        for (const off of [0, 32]) {
          const c = [SPOTS[key].c[0] + off / S, SPOTS[key].c[1]];
          const v = await alignedView(page, S, c, CW, CH);
          const exp = await exportCrop(page, { S, x0: v.x0, y0: v.y0, w: CW, h: CH });
          if (exp.error) { rep.skip('G2', `S=${S} dpr ${dpr} ${key}`, exp.error); continue; }
          const tag = `dpr${dpr}-S${S}-${key}${off ? `-off${off}` : ''}`;
          // today's present path: the viewport canvas
          const vp = await grab(page, v.X0, v.Y0, CW, CH);
          const sv = diffStats(vp, 0, 0, exp.img, 0, 0, CW, CH);
          rep.check('G2', `present path vs export, dpr ${dpr} S=${S} ${key}${off ? ` (+${off} px)` : ''} (red until the view region ships)`, ok(sv), round(sv));
          (before.presentPathVsExport[`dpr${dpr}`] ??= {})[`S${S}-${key}${off ? `-off${off}` : ''}`] = round(sv);
          if (!off) { savePng(join(out, `${tag}-viewport.png`), vp); savePng(join(out, `${tag}-export.png`), exp.img); savePng(join(out, `${tag}-diffx16.png`), diffImage(vp, exp.img, 16)); }
          // the view region (W2)
          if (hook) {
            const vr = await page.evaluate((hook) => {
              const r = hook === 'engine' ? window.__engine.readViewRegion() : window.__gluesdayDiag.viewRegion();
              if (!r) return null;
              return { S: r.S, tileX: r.tileX, tileY: r.tileY, width: r.width, height: r.height, b64: window.__zk.b64(new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength)) };
            }, hook);
            if (!vr) { rep.fail('G2', `view region at dpr ${dpr} S=${S}: the hook returned null (whole-frame path drawn above S = 1)`); continue; }
            const data = Buffer.from(vr.b64, 'base64');
            const region = { w: vr.width, h: vr.height, data: new Uint8Array(data.buffer, data.byteOffset, data.length) };
            const sr = diffStats(region, v.x0 - vr.tileX, v.y0 - vr.tileY, exp.img, 0, 0, CW, CH);
            rep.check('G2', `VIEW REGION vs export, dpr ${dpr} S=${S} ${key}${off ? ` (+${off} px)` : ''}`, ok(sr) && Math.abs(vr.S - S) < 1e-9, { ...round(sr), regionS: vr.S, tile: `${vr.tileX},${vr.tileY} ${vr.width}x${vr.height}` });
            if (!off) savePng(join(out, `${tag}-region-crop.png`), crop(region, v.x0 - vr.tileX, v.y0 - vr.tileY, CW, CH));
          }
        }
      }
    }
    if (!hook) rep.skip('G2', `dpr ${dpr}: view region vs export crop`, 'view renderer not built yet');
  });
}

const code = rep.done({ crops: out }, { G2: before });
process.exitCode = code;
