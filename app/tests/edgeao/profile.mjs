#!/usr/bin/env node
/**
 * Edge shadow profile gates (docs/EDGE_OCCLUSION.md section 8: G6, G7, G8, G9, G10, G11, G16), measured across the straight
 * edges of the strip card (src/harness/edgeaoStrip.ts) in an export at scale S (default 4: 0.021 mm per px), through the zoom
 * harness (tests/zoom/lib.mjs: exportRegion, the tile path of Renderer.renderToPixels).
 *
 *   node tests/edgeao/profile.mjs [--S 4] [--out <dir>] [--only G6,G7] [--force]
 *
 * Needs the dev server on http://localhost:5173 and, for the GPU rows, lane E1's shader (u_edgeK in render/shaders/shadow.ts).
 * Without it every row prints SKIP with that reason and no browser is launched (--force runs them against today's shader to
 * try the machinery: the numbers are then the OLD term, not the design).
 *
 * Reading the numbers: a profile is the export's linear luminance outward from a piece edge divided by the open paper (the
 * middle of the 24 mm gap beside the piece, 8 to 10 mm out). The darker of a piece's two sides is its shadow side. The bands
 * are the REAL ranges of section 8 (G6: d90/d50 1.5 to 2.8, foot of sheets 0.1 to 0.5 mm thick between 0.60 and 0.95, boards and
 * foam not below 0.30; G7: lit side at least 0.99 from 0.8 mm for sheets and 0.97 at 1 mm for boards; G8: recovery is monotone,
 * nothing brightens, no line narrower than 0.1 mm; G9: edgeOcclusion 0 removes the ring and the far field is bit-identical;
 * G10: the GPU ring equals edgeOcclusionProfile within 0.01 per channel-share).
 */
import {
  THICK, bothSides, edgeCrop, exportCrop, factors, flag, geometry, gpuBlocked, has, lightInfo, log, num, openStrip, outDir, reporter, setEdge, shape, withDemo,
} from './lib.mjs';

const rep = reporter('edgeao-profile');
const S = num('S', 4);
const ONLY = flag('only') && flag('only') !== true ? String(flag('only')).split(',') : null;
const want = (g) => !ONLY || ONLY.includes(g);
const GATES = [
  ['G6', 'profile bands (d90/d50, foot, far field)'], ['G7', 'lit side'], ['G8', 'no halo, no outline, monotone recovery'], ['G9', 'off, and far field bit-identical'],
  ['G10', 'GPU ring equals edgeOcclusionProfile (printer, cardstock, cardboard)'], ['G11', 'render view off still draws the ring'], ['G16', 'special cases (b, c, d, f, g)'],
];
const out = outDir('edgeao-profile');
const r3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : v);

if (await gpuBlocked(rep, GATES)) {
  rep.done();
  process.exit(0);
}

const SHEETS = ['printer', 'kraft', 'cardstock', 'watercolor'];
const BOARDS = ['cardboard', 'foam'];
const KEYS = ['tissue', ...SHEETS, ...BOARDS];
const HEIGHT = { tissue: 0.0675, printer: 0.1375, kraft: 0.1875, cardstock: 0.3375, watercolor: 0.4875, cardboard: 1.8375, foam: 1.1375 };

async function measureAll(page, g, keys = KEYS) {
  const m = {};
  for (const k of keys) {
    m[k] = await bothSides(page, g, S, k);
    if (m[k].error) throw new Error(`${k}: ${m[k].error}`);
  }
  return m;
}

await withDemo({ width: 1600, height: 1000, dpr: 1, setup: (h) => openStrip(h.page, {}) }, async (h) => {
  const { page } = h;
  const g = await geometry(page);
  const L = await lightInfo(page);
  log(`light: tl ${r3(L.tl)} soft ${r3(L.soft)} ambient ${L.ambient.map(r3).join('/')} K ${r3(L.K)}  (S ${S}, ${r3((g.dpi / 25.4) * S)} px/mm)`);
  const on = await measureAll(page, g);
  await setEdge(page, 0);
  const off = await measureAll(page, g);
  await setEdge(page, 2);
  const deep = await measureAll(page, g, BOARDS);
  const defaultK = L.K;
  await setEdge(page, defaultK);
  const sd = (m, k) => m[k][m[k].shadow].shape;
  const lt = (m, k) => m[k][m[k].lit].shape;

  // ---- G6 profile bands
  if (want('G6')) {
    for (const k of KEYS) {
      const s = sd(on, k), t = THICK[k];
      const row = { foot: r3(s.foot), d50: r3(s.d50), d90: r3(s.d90), ratio: r3(s.ratio), side: on[k].shadow };
      if (k !== 'tissue') rep.check('G6', `${k}: d90/d50 in [1.5, 2.8]`, s.ratio >= 1.5 && s.ratio <= 2.8, row);
      if (SHEETS.includes(k)) rep.check('G6', `${k}: foot (total, with the cast shadow) in [0.60, 0.95] for a sheet of ${t} mm`, s.foot >= 0.6 && s.foot <= 0.95, row);
      if (BOARDS.includes(k)) rep.check('G6', `${k}: foot not darker than 0.30`, s.foot >= 0.3, row);
      if (SHEETS.includes(k)) rep.check('G6', `${k}: no darkening beyond 3.3 mm (factor 1 +- 0.008 at 4.5 mm)`, Math.abs(s.at(4.5) - 1) <= 0.008, { at45: r3(s.at(4.5)) });
    }
    rep.info('G6', 'thin-sheet feet at 0.05 mm', Object.fromEntries(KEYS.map((k) => [k, r3(sd(on, k).foot)])));
  }
  // ---- G7 lit side
  if (want('G7')) {
    for (const k of KEYS) {
      if (k === 'tissue') continue;
      const l = lt(on, k);
      if (SHEETS.includes(k)) rep.check('G7', `${k}: lit side >= 0.99 from 0.8 mm`, l.at(0.8) >= 0.99, { at08: r3(l.at(0.8)), foot: r3(l.foot) });
      else rep.check('G7', `${k}: lit side >= 0.97 at 1 mm`, l.at(1.0) >= 0.97, { at1: r3(l.at(1.0)), foot: r3(l.foot) });
    }
  }
  // ---- G8 no halo, no outline
  if (want('G8')) {
    for (const k of KEYS) {
      for (const side of ['left', 'right']) {
        const s = on[k][side].shape;
        const nm = `${k} ${side === on[k].shadow ? 'shadow' : 'lit'} side`;
        rep.check('G8', `${nm}: recovery monotone (no later fall > 0.008), nothing brightens (max <= 1.008)`, s.fall <= 0.008 && s.maxF <= 1.008, { fall: r3(s.fall), maxF: r3(s.maxF) });
        if (s.D0 >= 0.05) rep.check('G8', `${nm}: no dark line narrower than 0.1 mm (still >= half the foot darkening at 0.1 mm)`, 1 - s.at(0.1) >= 0.5 * s.D0, { foot: r3(s.foot), at01: r3(s.at(0.1)) });
        rep.check('G8', `${nm}: no value below the foot`, s.minFactor >= s.foot - 0.006, { foot: r3(s.foot), min: r3(s.minFactor) });
      }
    }
  }
  // ---- G9 off and the far field
  if (want('G9')) {
    for (const k of ['printer', 'cardstock', 'cardboard']) {
      const a = sd(on, k), b = sd(off, k);
      rep.check('G9', `${k}: Edge shadow 0 removes the ring (foot ${r3(b.foot)} lighter than ${r3(a.foot)})`, b.foot >= a.foot + 0.01, { on: r3(a.foot), off: r3(b.foot) });
    }
    // the far field: one row across the whole card at mid-height of the top row, every pixel farther than 3.4 mm from a piece outline
    const k = g.dpi / 25.4, ppm = k * S;
    const row = async () => {
      const c = await exportCrop(page, { S, x0: Math.round((0 - g.frameRect[0]) * S), y0: Math.round((20 * k - g.frameRect[1]) * S), w: Math.round(g.card.w * k * S), h: 1 });
      return c.img;
    };
    await setEdge(page, 0);
    const r0 = await row();
    await setEdge(page, defaultK);
    const r1 = await row();
    const edges = g.pieces.filter((p) => p.cy === 20).flatMap((p) => [p.cx - p.w / 2, p.cx + p.w / 2]);
    let diff = 0, n = 0, near = 0;
    for (let x = 0; x < r0.w; x++) {
      const mm = x / ppm;
      if (edges.some((e) => Math.abs(mm - e) < 3.4) || g.pieces.some((p) => p.cy === 20 && mm > p.cx - p.w / 2 && mm < p.cx + p.w / 2)) { near++; continue; }
      n++;
      for (let c = 0; c < 3; c++) if (r0.data[x * 4 + c] !== r1.data[x * 4 + c]) diff++;
    }
    rep.check('G9', `far field bit-identical (${n} px beyond 3.4 mm of every outline, ${near} near or inside skipped)`, diff === 0, { differing: diff });
  }
  // ---- G10 GLSL equals TS
  if (want('G10')) {
    for (const k of ['printer', 'cardstock', 'cardboard']) {
      const side = on[k].shadow;
      const a = on[k][side].crop, b = off[k][side].crop;
      const fa = factors(a), fb = factors(b);
      const ppm = a.ppm;
      const xs = [0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1.0, 1.5];
      const ts = await page.evaluate(async ({ h, xs, L }) => {
        const eo = await import('/src/render/edgeOcclusion.ts');
        return xs.map((x) => 1 - eo.edgeOcclusionProfile({ h, x, side: 'shadow', K: L.K, ambient: L.ambient[1], soft: L.soft, tl: L.tl }));
      }, { h: HEIGHT[k], xs, L });
      const gpu = xs.map((x) => { const i = Math.min(fa.f.length - 1, Math.round(x * ppm)); return (fb.f[i] - fa.f[i]); });
      const err = Math.max(...gpu.map((v, i) => Math.abs(v - ts[i])));
      rep.check('G10', `${k}: GPU ring share equals edgeOcclusionProfile within 0.01 (h ${HEIGHT[k]} mm, tl ${r3(L.tl)}, soft ${r3(L.soft)})`, err <= 0.01, { maxErr: r3(err), gpu: gpu.map(r3).join(','), ts: ts.map(r3).join(',') });
    }
  }
  // ---- G11 render view off
  if (want('G11')) {
    await openStrip(page, { renderOn: false });
    const k = await bothSides(page, g, S, 'printer');
    await setEdge(page, 0);
    const k0 = await bothSides(page, g, S, 'printer');
    await setEdge(page, 2);
    const k2 = await bothSides(page, g, S, 'printer');
    const f = (m) => m[m.shadow].shape.foot;
    rep.check('G11', 'Render view off: the ring is present (Edge shadow 0 is lighter than the default)', f(k0) >= f(k) + 0.01, { off: r3(f(k0)), def: r3(f(k)) });
    rep.check('G11', 'Render view off: the setting still changes it (2 is deeper than the default)', f(k2) <= f(k) - 0.01, { deep: r3(f(k2)), def: r3(f(k)) });
  }
  // ---- G16
  if (want('G16')) {
    // (b) an overhead light: finite, symmetric ring, no NaN garbage
    await openStrip(page, { overhead: true });
    const o = await bothSides(page, g, S, 'cardstock');
    await setEdge(page, 0);
    const o0 = await bothSides(page, g, S, 'cardstock');
    const lf = o.left.shape.foot, rf = o.right.shape.foot;
    const range = (m) => [m.left, m.right].every((s) => s.crop.finite && s.shape.minFactor > 0.3 && s.shape.maxF < 1.02);
    rep.check('G16', '(b) overhead light: the ring is symmetric (left and right feet within 0.02) and present', Math.abs(lf - rf) <= 0.02 && o0.left.shape.foot >= lf + 0.005, { left: r3(lf), right: r3(rf), off: r3(o0.left.shape.foot) });
    rep.check('G16', '(b) overhead light: every pixel finite and the profile within [0.3, 1.02]', range(o) && range(o0));
    // (g) the classic single lamp
    await openStrip(page, { rig: false });
    const c1 = await bothSides(page, g, S, 'cardstock');
    await setEdge(page, 0);
    const c0 = await bothSides(page, g, S, 'cardstock');
    rep.check('G16', '(g) classic rig (no rig): finite and a ring is drawn', c1[c1.shadow].crop.finite && c0[c0.shadow].shape.foot >= c1[c1.shadow].shape.foot + 0.005, { on: r3(c1[c1.shadow].shape.foot), off: r3(c0[c0.shadow].shape.foot) });
    // (c) a second shadow slot (a fill that casts): the ring is drawn exactly once
    const ringShare = async (opts) => {
      await openStrip(page, opts);
      const a = await bothSides(page, g, S, 'printer');
      await setEdge(page, 0);
      const b = await bothSides(page, g, S, 'printer');
      const side = a.shadow;
      const fa = factors(a[side].crop), fb = factors(b[side].crop);
      const i = Math.round(0.1 * a[side].crop.ppm);
      return fb.f[i] - fa.f[i];
    };
    const one = await ringShare({});
    const two = await ringShare({ fillShadows: true });
    rep.check('G16', '(c) a fill that casts a shadow: the ring is drawn once (share at 0.1 mm within 0.01 of the single-slot card)', Math.abs(one - two) <= 0.01, { oneSlot: r3(one), twoSlots: r3(two) });
    // (d) tissue: no ring inside its own footprint, a faint one outside
    await openStrip(page, {});
    const ti = await edgeCrop(page, g, S, 'tissue', 'right', {});
    await setEdge(page, 0);
    const ti0 = await edgeCrop(page, g, S, 'tissue', 'right', {});
    const inside = (c) => { let s = 0, n = 0; for (let i = -Math.round(1.5 * c.ppm); i < -Math.round(0.2 * c.ppm); i++) { s += c.lum[c.d0 + i]; n++; } return s / n; };
    const rel = Math.abs(inside(ti) - inside(ti0)) / inside(ti0);
    const fo = factors(ti), fo0 = factors(ti0);
    const i05 = Math.round(0.1 * ti.ppm);
    rep.check('G16', '(d) tissue: no ring inside its own footprint (relative change <= 0.003)', rel <= 0.003, { rel: r3(rel) });
    rep.check('G16', '(d) tissue: a faint ring outside (the share is positive and under 0.06)', fo0.f[i05] - fo.f[i05] > 0.002 && fo0.f[i05] - fo.f[i05] < 0.06, { share: r3(fo0.f[i05] - fo.f[i05]) });
    // (f) Deep on foam and board: never below 1 - 0.9 A from this term, never pure black
    const A = Math.max(...L.ambient);
    for (const k of BOARDS) {
      const s = deep[k][deep[k].shadow].shape, s0 = off[k][off[k].shadow].shape;
      const crop = deep[k][deep[k].shadow].crop;
      let minPx = 255;
      for (let i = 0; i < crop.raw.data.length; i += 4) minPx = Math.min(minPx, crop.raw.data[i], crop.raw.data[i + 1], crop.raw.data[i + 2]);
      rep.check('G16', `(f) Deep (2.0) on ${k}: the ring never removes more than 0.9 of the ambient (foot >= cast-only foot - 0.9 A - 0.03) and is not pure black`, s.foot >= s0.foot - 0.9 * A - 0.03 && minPx > 6, { deep: r3(s.foot), castOnly: r3(s0.foot), A: r3(A), minPx });
    }
    rep.skip('G16', '(a) a style with shadowStrength 0 still draws the ring', 'no shipped style has shadowStrength 0; needs a test style (E1 adds the project-level probe)');
    rep.skip('G16', '(e) a lifted corner (Daycare) has a wider ring than Master', 'needs a lift probe on the strip (E1: the corner crop of two skills)');
  }
});

const code = rep.done({ crops: out });
process.exitCode = code;
