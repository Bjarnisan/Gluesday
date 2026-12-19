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

const TAPE_ONLY = has('tape-only'); // W2c: only the tape-over-a-raised-piece rows at the end
const FULL_ONLY = has('full-only') || TAPE_ONLY;
if (!FULL_ONLY) await withDemo({ width: 1600, height: 1000, dpr: 1 }, async (h) => {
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

for (const dpr of FULL_ONLY ? [] : DPRS) {
  // W2b D3: a 2408 x 1778 device canvas (1204 x 889 css at dpr 2) needs more than the 4.5 Mpx budget with the reach kept, so its S_eff is below S
  // by design (docs/ZOOM_TEXTURES.md Z18 table); the equality rows use a device canvas that fits (2000 x 1400) at dpr 2
  // W2c D3: the reach now holds the tape tent / edge-shadow ring (3.3 mm: about 370 px per side at S = 8), so the exact plan at S = 8 only fits the budget on a smaller canvas at dpr 1.5 (1056 x 808 device px)
  const pg = dpr >= 2 ? [1000, 700] : dpr >= 1.5 ? [1100, 650] : [1600, 1000];
  await withDemo({ width: pg[0], height: pg[1], dpr }, async (h) => {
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
          rep.check('G2', `present path vs export, dpr ${dpr} S=${S} ${key}${off ? ` (+${off} px)` : ''}`, ok(sv), round(sv));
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

// ---- W2b (D3): the WHOLE viewport, edge band included, against the export. The scene's and the capture's reach (frost, glare,
// depth of field, the mip footprint) must lie inside the view frame even where the budget leaves no pan margin: the plan before
// D3 cut it to the margin, so within about 128 device px of the viewport edge the picture differed from the export. Probe: the
// torn tape end (SPOTS.tapeend), S = 4 and 16 at dpr 1 and 2, with the default capture (reach 0.225 mm) and with depth of
// field (reach about 2 mm: the case that really reads far). The page is small enough that the EXACT plan fits the budget with
// the reach (S_eff = S: a larger canvas lowers S_eff, which is correct but cannot be compared pixel for pixel), and the view
// asks for NO pan slack (Renderer.debugFlags.viewMarginMax = 0), so the edge band is exactly the reach.
//
// The pass criterion is "equal up to the float floor": two renders of the same pixels with a different region origin differ
// at a few isolated pixels of the torn fibre edge (a hashed lattice cell flips on 1e-3 px of varying precision, see Z18 D5:
// the same isolated pixels appear between two EXPORT regions, probe in docs). So: mean <= 0.01, over-2-LSB pixels <= 1e-4 of
// the crop AND no 16 x 16 block with more than 3 of them. A cut reach is a dense band, not isolated pixels. A NEGATIVE CONTROL
// (the plan before D3: Renderer.debugFlags.viewReach0) must turn the DOF row red.
const BAND = 160;
const FULL_OK = (all, dens) => all.mean <= 0.01 && all.over2 <= Math.max(4, 1e-4 * all.n) && dens <= 3;
before.fullViewport = {};

/** Page side: DOF on (or default capture), debug flags for the view plan. */
async function setupFull(page, o) {
  await page.evaluate(async (o) => {
    const e = window.__engine, st = window.__store;
    const rd = e.renderer.constructor;
    rd.debugFlags.viewMarginMax = 0;
    rd.debugFlags.viewReach0 = !!o.control;
    if (o.dof) {
      const cm = await import('/src/model/capture.ts');
      st.getState().updateProject((d) => {
        const c = JSON.parse(JSON.stringify(cm.resolveCapture(JSON.parse(JSON.stringify(d.finish)))));
        c.camera.depthOfField = o.dof;
        c.camera.focus = 'card';
        d.finish = cm.withCapture(d.finish, c);
        // the tree stands 14 mm above the card: with the card in focus the raised tree is out of focus and bleeds onto the sharp paper round it (reach 3.2 mm)
        const tree = d.layers.find((l) => l.id === 'l3');
        if (tree) tree.elevationMm = 14;
      }, { noHistory: true });
    }
  }, o);
}

async function fullCase(page, dpr, S, o) {
  // the DOF rows put the tree's cut edge 60 device px OUTSIDE the left edge: what lies beyond the viewport blurs the card paper inside it
  const probe = o.dof ? { c: SPOTS.treeedge.c, outside: 60 } : { c: SPOTS.tapeend.c, outside: 0 };
  const ci0 = await page.evaluate(() => { const c = document.querySelector('canvas.viewport-canvas'); return { cw: c.width, ch: c.height }; });
  const evenW = ci0.cw - (ci0.cw % 2), evenH = ci0.ch - (ci0.ch % 2);
  let cc = probe.outside ? [probe.c[0] + (evenW / 2 + probe.outside) / S, probe.c[1]] : probe.c;
  if (o.at) {
    // W2c D3: the probe sits at (fx, fy) of the viewport (0.97, 0.95 = 36 and 59 px (dpr 2, S 16) from the bottom right corner)
    const [fx, fy] = o.at;
    cc = [probe.c[0] - ((fx * evenW - evenW / 2) / S), probe.c[1] - ((fy * evenH - evenH / 2) / S)];
    cc = [Math.min(Math.max(cc[0], evenW / 2 / S + 4), 1500 - evenW / 2 / S - 4), Math.min(Math.max(cc[1], evenH / 2 / S + 4), 2100 - evenH / 2 / S - 4)];
  }
  // a fresh view frame: the plan (and so the debug flags of this case) decides the region, not a region kept from the last case
  await page.evaluate(() => { const e = window.__engine; e.renderer.disposeViewFrame(); e.requestRender(); });
  const v = await alignedView(page, S, cc, evenW, evenH);
  const W = v.ci.cw, H = v.ci.ch;
  const ox = v.x0 - v.X0, oy = v.y0 - v.Y0; // frame px of device px (0, 0)
  const exp = await exportCrop(page, { S, x0: ox, y0: oy, w: W, h: H });
  if (exp.error) return { error: exp.error };
  const vp = await grab(page, 0, 0, W, H);
  const all = diffStats(vp, 0, 0, exp.img, 0, 0, W, H);
  all.n = W * H * 3;
  const bad = [];
  const blocks = new Map();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const d = Math.max(Math.abs(vp.data[i] - exp.img.data[i]), Math.abs(vp.data[i + 1] - exp.img.data[i + 1]), Math.abs(vp.data[i + 2] - exp.img.data[i + 2]));
    if (d > 2) { bad.push({ x, y, d, edge: Math.min(x, y, W - 1 - x, H - 1 - y) }); const k = (y >> 4) * 4096 + (x >> 4); blocks.set(k, (blocks.get(k) ?? 0) + 1); }
  }
  const dens = Math.max(0, ...blocks.values());
  const inBand = bad.filter((b) => b.edge < BAND).length;
  const vr = await page.evaluate(() => { const r = window.__engine.readViewRegion(); return r ? { S: r.S, tile: [r.tileX, r.tileY, r.width, r.height] } : null; });
  const worst = bad.length ? bad.sort((a, b) => b.d - a.d).slice(0, 5).map((b) => `${b.x},${b.y}:${b.d}@e${b.edge}`).join(' ') : null;
  return { all, dens, bad: bad.length, inBand, vr, worst, W, H, vp, exp };
}

// W2c D3: the view reach now includes the scene stages (the tape's tent 1.2 mm, the edge-shadow ring 3.3 mm), so at S = 16 the exact
// plan (viewport + reach + alignment) only fits the 4.5 Mpx budget for a SMALL canvas (reach about 730 px per side at S = 16 and 8 DOF,
// 460 at S = 4 DOF at dpr 2): each case names the page it needs, and a row whose region is below S fails (it cannot be compared pixel for pixel).
const FULL_CASES = [];
const PAGE_BIG = (dpr) => (dpr === 1 ? [1200, 800] : [1000, 700]);
const PAGE_S16 = (dpr) => (dpr === 1 ? [900, 520] : [600, 400]);
const q1 = has('quick');
for (const dpr of q1 ? [1] : [1, 2]) for (const S of q1 ? [4] : [4, 16]) FULL_CASES.push({ dpr, S, dof: 0, page: S >= 8 ? PAGE_S16(dpr) : PAGE_BIG(dpr) });
for (const [dpr, S] of q1 ? [[1, 4]] : [[1, 4], [1, 8], [2, 4]]) FULL_CASES.push({ dpr, S, dof: 1, page: S >= 8 ? (dpr === 1 ? [700, 400] : PAGE_S16(dpr)) : dpr === 2 ? [800, 560] : PAGE_BIG(dpr) });
const FULL_GROUPS = new Map();
for (const c of FULL_CASES) { const k = `${c.dpr}|${c.page.join('x')}|${c.dof}`; if (!FULL_GROUPS.has(k)) FULL_GROUPS.set(k, []); FULL_GROUPS.get(k).push(c); }
for (const cases of TAPE_ONLY ? [] : FULL_GROUPS.values()) {
  const { dpr, page: pg, dof } = cases[0];
  await withDemo({ width: pg[0], height: pg[1], dpr }, async (h) => {
    const { page } = h;
    await assertSpots(page, ['tapeend']);
    await setupFull(page, { dof });
    for (const c of cases) {
      const tag = `dpr${dpr}-S${c.S}${dof ? '-dof' : ''}`;
      const r = await fullCase(page, dpr, c.S, { dof });
      if (r.error) { rep.skip('G2', `full viewport ${tag}`, r.error); continue; }
      const exact = !!r.vr && Math.abs(r.vr.S - c.S) < 1e-9;
      const info = { canvas: `${r.W}x${r.H}`, regionS: r.vr?.S && +r.vr.S.toFixed(3), tile: r.vr ? r.vr.tile.join(',') : null, over2: r.bad, inBand160: r.inBand, maxBlock: r.dens, worst: r.worst };
      rep.check('G2', `FULL viewport vs export (${dof ? `tree edge 60 px outside, tree up 14 mm, DOF ${dof}` : 'tape end'}), dpr ${dpr} S=${c.S}: exact S and equal up to the float floor, edge band included`, exact && FULL_OK(r.all, r.dens), { mean: +r.all.mean.toFixed(4), max: r.all.max, ...info });
      before.fullViewport[tag] = { mean: +r.all.mean.toFixed(4), max: r.all.max, ...info };
      savePng(join(out, `full-${tag}-diffx16.png`), diffImage(r.vp, r.exp.img, 16));
      // the negative control (dpr 1, S = 4, DOF: the default capture's 0.225 mm reach is too small to see the cut)
      if (dpr === 1 && c.S === 4 && dof) {
        await page.evaluate(() => { window.__engine.renderer.constructor.debugFlags.viewReach0 = true; });
        const q = await fullCase(page, dpr, c.S, { dof });
        await page.evaluate(() => { window.__engine.renderer.constructor.debugFlags.viewReach0 = false; });
        if (!q.error) rep.check('G2', `  negative control (the plan before D3: reach cut to the margin) turns the row red (DOF)`, !FULL_OK(q.all, q.dens), { mean: +q.all.mean.toFixed(4), max: q.all.max, over2: q.bad, inBand160: q.inBand, maxBlock: q.dens });
      }
    }
    await page.evaluate(() => { const d = window.__engine.renderer.constructor.debugFlags; d.viewMarginMax = null; d.viewReach0 = false; });
  });
}
// ---- W2c (D3): TAPE OVER A RAISED PIECE near the viewport edge. The tape layer drapes over height steps with a tent field (glue/
// gluePass.ts drawTape); the pixels of the tape within about 1 mm of the viewport edge read heights outside it. W2b's rows probed
// the torn tape end at the centre and a depth-of-field tree, so a view reach that was too SHORT (158 px at S = 16 against 200
// needed) stayed green (the 64-px alignment of the region hid a reach cut to a quarter). Probe: the torn tape end over the tree,
// placed at 3 % / 5 % and 97 % / 95 % of the viewport (36 to 60 px from the edge at dpr 2, S 16), no pan slack
// (viewMarginMax = 0). Two scenes: "tent only" (Edge shadow 0: the view reach is the capture's plus TAPE_TENT_REACH_MM = 1.2 mm, so
// the tent is the only thing that can be missing) and the default scene (the edge-shadow ring EDGE_AO_REACH_MM = 3.3 mm). The
// NEGATIVE CONTROL is the tent-only scene with the scene-stage reach cut to nothing (debugFlags.viewReachShort = 0, the W2b
// plan): the bottom-right placement must go red. The page is small enough that the exact plan holds the reach (S_eff = S).
before.tapeEdge = {};
const TAPE_ROWS = has('quick')
  ? [{ name: 'tent only', eo0: true, dpr: 1, S: 4, page: [1200, 800], control: true }]
  : [
      { name: 'tent only', eo0: true, dpr: 2, S: 16, page: [1000, 700], control: true },
      { name: 'tent only', eo0: true, dpr: 1, S: 4, page: [1200, 800], control: true },
      { name: 'default scene (tent + edge-shadow ring reach)', eo0: false, dpr: 2, S: 16, page: [600, 400] },
      { name: 'default scene (tent + edge-shadow ring reach)', eo0: false, dpr: 1, S: 4, page: [1200, 800] },
    ];
const PLACES = [['bottom right', [0.97, 0.95]], ['top left', [0.03, 0.05]]];
for (const row of TAPE_ROWS) {
  await withDemo({ width: row.page[0], height: row.page[1], dpr: row.dpr }, async (h) => {
    const { page } = h;
    await assertSpots(page, ['tapeend']);
    await page.evaluate(async (eo0) => {
      const rd = window.__engine.renderer.constructor;
      rd.debugFlags.viewMarginMax = 0; rd.debugFlags.viewReach0 = false; rd.debugFlags.viewReachShort = 1;
      if (eo0) window.__store.getState().updateProject((d) => { d.finish = { ...d.finish, edgeOcclusion: 0 }; }, { noHistory: true });
    }, row.eo0);
    for (const [pname, at] of PLACES) {
      const tag = `tape-${row.eo0 ? 'tent' : 'default'}-dpr${row.dpr}-S${row.S}-${pname.replace(' ', '')}`;
      const r = await fullCase(page, row.dpr, row.S, { dof: 0, at });
      if (r.error) { rep.skip('G2', `tape over a raised piece ${tag}`, r.error); continue; }
      const exact = !!r.vr && Math.abs(r.vr.S - row.S) < 1e-9;
      const info = { canvas: `${r.W}x${r.H}`, regionS: r.vr?.S && +r.vr.S.toFixed(3), tile: r.vr ? r.vr.tile.join(',') : null, over2: r.bad, inBand160: r.inBand, maxBlock: r.dens, worst: r.worst };
      rep.check('G2', `FULL viewport tape over a raised piece at the ${pname} edge (${row.name}), dpr ${row.dpr} S=${row.S}: exact S and equal to the export up to the float floor`, exact && FULL_OK(r.all, r.dens), { mean: +r.all.mean.toFixed(4), max: r.all.max, ...info });
      before.tapeEdge[tag] = { mean: +r.all.mean.toFixed(4), max: r.all.max, ...info };
      savePng(join(out, `${tag}-diffx16.png`), diffImage(r.vp, r.exp.img, 16));
      if (row.control) {
        await page.evaluate(() => { window.__engine.renderer.constructor.debugFlags.viewReachShort = 0; });
        const q = await fullCase(page, row.dpr, row.S, { dof: 0, at });
        await page.evaluate(() => { window.__engine.renderer.constructor.debugFlags.viewReachShort = 1; });
        if (!q.error) {
          const red = !FULL_OK(q.all, q.dens);
          const nums = { mean: +q.all.mean.toFixed(4), max: q.all.max, over2: q.bad, inBand160: q.inBand, maxBlock: q.dens };
          // the bottom right placement is the one W2b's verifier found red; the others are recorded (the alignment slack can hide a short reach there)
          if (pname === 'bottom right' && row.S === 16) rep.check('G2', `  negative control (scene-stage reach cut to nothing: the plan before W2c D3) turns this row red`, red, nums);
          else rep.info('G2', `  control (scene-stage reach cut to nothing) at the ${pname} edge, dpr ${row.dpr} S=${row.S}: ${red ? 'red' : 'still green (the alignment slack hides it)'}`, nums);
        }
      }
    }
    await page.evaluate(() => { const d = window.__engine.renderer.constructor.debugFlags; d.viewMarginMax = null; d.viewReach0 = false; d.viewReachShort = 1; });
  });
}
const code = rep.done({ crops: out }, { G2: before });
process.exitCode = code;
