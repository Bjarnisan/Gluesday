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
  THICK, bothSides, edgeCrop, exportCrop, factors, flag, geometry, gpuBlocked, has, lightInfo, log, num, openStrip, outDir, pxPerMm, reporter, setEdge, shape, waitRenderIdle, withDemo,
} from './lib.mjs';

const rep = reporter('edgeao-profile');
const S = num('S', 4);
const ONLY = flag('only') && flag('only') !== true ? String(flag('only')).split(',') : null;
const want = (g) => !ONLY || ONLY.includes(g);
const GATES = [
  ['G6', 'profile bands (d90/d50, foot, far field)'], ['G7', 'lit side'], ['G8', 'no halo, no outline, monotone recovery'], ['G9', 'off, and far field bit-identical'],
  ['G10', 'GPU ring equals edgeOcclusionProfile (printer, cardstock, cardboard)'], ['G11', 'render view off still draws the ring'], ['G16', 'special cases (a, b, c, d, e, f, g)'],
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
  // The sides come from the light (the side away from the key is the ring's shadow side), not from the darker total: a piece's own
  // lip, a dark cut edge (kraft) or a lifted foot (foam) make the darker total side a poor witness of the ring.
  const sideOf = (k) => {
    const piece = g.pieces.find((p) => p.key === k);
    const keyX = L.pos[3] === 0 ? L.pos[0] : L.pos[0] - piece.cx;
    return keyX < 0 ? { shadow: 'right', lit: 'left' } : { shadow: 'left', lit: 'right' };
  };
  const sd = (m, k) => m[k][sideOf(k).shadow].shape;
  // The RING itself, the term alone: 1 - (off - on), the darkening the ring takes out of the open paper's light, with the cast
  // shadow, the piece's own lip and its cut-wall highlight in both renders and cancelled (the combine is subtractive:
  // f = 1 - cast - ambient * ao, so the difference is exactly ambient * ao * (1 - Tw)). G6 shape, G7 and G8 are measured on this,
  // from the piece's VISIBLE edge: the first pixel (outward from inside) where the ring shows. The visible edge sits about 0.07 mm
  // from the nominal one (inside it on one side, outside on the other: a placement offset of the strip, not of the shader), and
  // a profile that starts at the nominal edge would count the piece's own pixels as the ring's foot.
  const ringOf = (k, side, onM = on, offM = off) => {
    const a = onM[k][side].crop, b = offM[k][side].crop;
    const open = (c) => factors(c).open;
    const oa = open(a), ob = open(b), n = a.nOut + a.nIn;
    const share = new Float64Array(n);
    for (let j = 0; j < n; j++) share[j] = b.lum[j] / ob - a.lum[j] / oa;
    const j0 = a.d0 - Math.round(0.4 * a.ppm); // the nominal edge is at index d0 (a.d0 = nIn); look from 0.4 mm inside it
    let mx = 0;
    for (let j = Math.max(0, j0); j < Math.min(n, a.d0 + Math.round(0.3 * a.ppm)); j++) mx = Math.max(mx, share[j]);
    let e = -1; // the first pixel at 60 % of the peak near the edge (the antialiased pixel of the piece's own edge is not the ring's foot)
    for (let j = Math.max(0, j0); j < n; j++) if (share[j] > Math.max(0.004, 0.6 * mx)) { e = j; break; }
    const f = new Float64Array(Math.max(1, n - (e < 0 ? 0 : e)));
    for (let i = 0; i < f.length; i++) f[i] = 1 - (e < 0 ? 0 : share[e + i]);
    return shape({ f, ppm: a.ppm });
  };
  // ---- G6 profile bands
  if (want('G6')) {
    for (const k of KEYS) {
      const s = sd(on, k), t = THICK[k], r = ringOf(k, sideOf(k).shadow), s0 = sd(off, k);
      const row = { foot: r3(s.foot), footOff: r3(s0.foot), ringFoot: r3(r.foot), ringD50: r3(r.d50), ringD90: r3(r.d90), ringRatio: r3(r.ratio), side: sideOf(k).shadow };
      if (k !== 'tissue') rep.check('G6', `${k}: ring d90/d50 in [1.5, 2.8]`, r.ratio >= 1.5 && r.ratio <= 2.8, row);
      // the band is for the total (cast shadow included); where the piece's own edge is already darker than the band without the ring
      // (a dark cut edge: kraft) the test is what the ring adds (at most 0.12)
      if (SHEETS.includes(k)) rep.check('G6', `${k}: foot (total, with the cast shadow) in [0.60, 0.95] for a sheet of ${t} mm`, (s.foot >= 0.6 || (s0.foot < 0.6 && s0.foot - s.foot <= 0.12)) && s.foot <= 0.95, row);
      if (BOARDS.includes(k)) rep.check('G6', `${k}: foot not darker than 0.30`, s.foot >= 0.3, row);
      if (SHEETS.includes(k)) rep.check('G6', `${k}: no darkening beyond 3.3 mm (factor 1 +- 0.008 at 4.5 mm)`, Math.abs(s.at(4.5) - 1) <= 0.008, { at45: r3(s.at(4.5)) });
    }
    rep.info('G6', 'ring-only feet at 0.05 mm (shadow side)', Object.fromEntries(KEYS.map((k) => [k, r3(ringOf(k, sideOf(k).shadow).foot)])));
    rep.info('G6', 'total feet at 0.05 mm (shadow side, with the cast shadow)', Object.fromEntries(KEYS.map((k) => [k, r3(sd(on, k).foot)])));
  }
  // ---- G7 lit side (the ring on the side toward the key). The bands of RND-066 were written for a key perpendicular to the edge; the
  // strip's default key (azimuth 120) is 60 degrees off the edge normal, which halves the shift across the edge, so the gate
  // rows run with the key from the left (az 180, below, after the other gates) and the diagonal-key numbers are reported here.
  if (want('G7')) {
    const o = {};
    for (const k of KEYS) {
      if (k === 'tissue') continue;
      const l = ringOf(k, sideOf(k).lit);
      o[k] = `0.8mm ${r3(l.at(0.8))}, 1mm ${r3(l.at(1.0))}`;
    }
    rep.info('G7', 'lit side with the strip default key (azimuth 120, 60 deg off the edge normal; informational)', o);
  }  // ---- G8 no halo, no outline (on the ring)
  if (want('G8')) {
    for (const k of KEYS) {
      for (const side of ['left', 'right']) {
        const s = ringOf(k, side);
        const nm = `${k} ${side === sideOf(k).shadow ? 'shadow' : 'lit'} side`;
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
      const piece = g.pieces.find((p) => p.key === k);
      // the side AWAY from the key (the ring's shadow side), from the lamp / direction of the rig, not from the darker total
      const keyX = L.pos[3] === 0 ? L.pos[0] : L.pos[0] - piece.cx;
      const side = keyX < 0 ? 'right' : 'left';
      const a = on[k][side].crop, b = off[k][side].crop;
      const fa = factors(a), fb = factors(b);
      const ppm = a.ppm;
      const xs = [0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1.0, 1.5];
      // The TS profile is the 1-D case (the key's horizontal direction perpendicular to the edge). A real key leans along the
      // edge too, and only the component along the edge normal (the strip's edges are vertical: x) moves the filter centre
      // across it: tl is projected on x, from the lamp to this piece (the same per-pixel direction the shader uses). The
      // sheet's diffuse transmittance Tw (Renderer.sheetOptics) scales the ring outside its own footprint (design 3.6).
      const ts = await page.evaluate(async ({ h, xs, L, px, py, paper }) => {
        const eo = await import('/src/render/edgeOcclusion.ts');
        const papers = await import('/src/model/papers.ts');
        const Tw = papers.getPaperSurface(paper).sss.T;
        const hr = window.__engine.project.background.paper.thicknessMm ?? 0.3;
        const w = L.pos[3];
        const lx = L.pos[0] - px * w, ly = L.pos[1] - py * w, lz = L.pos[2] - hr * w;
        const len = Math.hypot(lx, ly, lz), hxy = Math.hypot(lx, ly);
        const tlx = Math.min(hxy / Math.max(lz, 0.12 * len), 1) * (Math.abs(lx) / hxy);
        return xs.map((x) => L.ambient[1] * eo.edgeOcclusionProfileAo({ h, x, side: 'shadow', K: L.K, ambient: 1, soft: L.soft, tl: tlx }) * (1 - Tw));
      }, { h: HEIGHT[k], xs, L, px: piece.cx, py: piece.cy, paper: piece.paper });
      const gpu = xs.map((x) => { const i = Math.min(fa.f.length - 1, Math.round(x * ppm)); return (fb.f[i] - fa.f[i]); });
      const err = Math.max(...gpu.map((v, i) => Math.abs(v - ts[i])));
      // the shader's 13-tap disc on a mip-filtered coverage texture approximates the analytic disc: 0.01 absolute, or 15 % of the peak share
      // (0.012 and 20 % since the owner note: a smaller disc and a steeper foot (gamma 1.8) amplify the 13-tap filter's error, which reads about 17 % low at the foot of the tallest step: EDGE_OCCLUSION.md 12)
      const tol = Math.max(0.012, 0.2 * Math.max(...ts));
      rep.check('G10', `${k}: GPU ring share equals edgeOcclusionProfile within max(0.012, 20 % of the peak) (h ${HEIGHT[k]} mm, tl ${r3(L.tl)}, soft ${r3(L.soft)})`, err <= tol, { maxErr: r3(err), tol: r3(tol), gpu: gpu.map(r3).join(','), ts: ts.map(r3).join(',') });
    }
    // Deep (2.0): where the cap of 0.9 binds, the GPU ring equals the model's (a dropped cap would run to black)
    {
      const k = 'cardboard';
      const piece = g.pieces.find((p) => p.key === k);
      const keyX = L.pos[3] === 0 ? L.pos[0] : L.pos[0] - piece.cx;
      const side = keyX < 0 ? 'right' : 'left';
      const a = deep[k][side].crop, b = off[k][side].crop;
      const fa = factors(a), fb = factors(b);
      const x = 0.02, i = Math.round(x * a.ppm); // (0.02 mm, was 0.15: the shorter, steeper ring leaves the cap binding only close to the edge)
      const gpu = fb.f[i] - fa.f[i];
      const ts = await page.evaluate(async ({ h, x, L, px, py, paper }) => {
        const eo = await import('/src/render/edgeOcclusion.ts');
        const papers = await import('/src/model/papers.ts');
        const Tw = papers.getPaperSurface(paper).sss.T;
        const hr = window.__engine.project.background.paper.thicknessMm ?? 0.3;
        const w = L.pos[3];
        const lx = L.pos[0] - px * w, ly = L.pos[1] - py * w, lz = L.pos[2] - hr * w;
        const len = Math.hypot(lx, ly, lz), hxy = Math.hypot(lx, ly);
        const tlx = Math.min(hxy / Math.max(lz, 0.12 * len), 1) * (Math.abs(lx) / hxy);
        return L.ambient[1] * eo.edgeOcclusionProfileAo({ h, x, side: 'shadow', K: 2, ambient: 1, soft: L.soft, tl: tlx }) * (1 - Tw);
      }, { h: HEIGHT[k], x, L, px: piece.cx, py: piece.cy, paper: piece.paper });
      rep.check('G10', `${k} at Deep (2.0): the GPU ring share at 0.02 mm equals the model within 0.02 (the cap of 0.9 binds)`, Math.abs(gpu - ts) <= 0.02, { gpu: r3(gpu), model: r3(ts) });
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
    rep.check('G16', '(b) overhead light: the ring is symmetric (left and right feet within 0.03) and present', Math.abs(lf - rf) <= 0.03 && o0.left.shape.foot >= lf + 0.005, { left: r3(lf), right: r3(rf), off: r3(o0.left.shape.foot) });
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
    // (a) shadowStrength 0 (no cast shadow at all): the ring is still drawn, and nothing else. No shipped style has strength 0, so
    // the page wraps Renderer.drawPiece to hand it a style with shadowStrength 0 (the same input otherwise).
    await openStrip(page, {});
    await page.evaluate(() => {
      const R = window.__engine.renderer;
      if (!R.__orig_drawPiece) R.__orig_drawPiece = R.drawPiece;
      R.drawPiece = function (ctx, ...rest) { return R.__orig_drawPiece.call(this, { ...ctx, style: { ...ctx.style, shadowStrength: 0 } }, ...rest); };
    });
    await setEdge(page, 0);
    const z0 = await bothSides(page, g, S, 'cardstock', { outMm: 10 });
    await setEdge(page, 0.7);
    const z1 = await bothSides(page, g, S, 'cardstock', { outMm: 10 });
    await page.evaluate(() => { const R = window.__engine.renderer; R.drawPiece = R.__orig_drawPiece; delete R.__orig_drawPiece; });
    {
      const sd = z1.shadow;
      const fz0 = factors(z0[sd].crop), fz1 = factors(z1[sd].crop);
      const i01 = Math.round(0.1 * z1[sd].crop.ppm), i5 = Math.round(5 * z1[sd].crop.ppm);
      rep.check('G16', '(a) shadowStrength 0: the ring is still drawn (share at 0.1 mm >= 0.03) and no cast shadow remains (Edge shadow 0: factor 1 +-0.01 at 0.1 and 5 mm)',
        fz0.f[i01] - fz1.f[i01] >= 0.03 && Math.abs(fz0.f[i01] - 1) <= 0.01 && Math.abs(fz0.f[i5] - 1) <= 0.01, { share: r3(fz0.f[i01] - fz1.f[i01]), off01: r3(fz0.f[i01]), off5: r3(fz0.f[i5]) });
    }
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
    // (e) a lifted corner (a glue lift, the Daycare corner) has a wider ring than the flat sheet, at the same place: the step is
    // higher there (dh + lift). The ring only (Edge shadow on against off) at 1 mm from the cut, 0.6 mm from the end of the edge.
    {
      const pc = g.pieces.find((p) => p.key === 'cardstock');
      const dy = Math.round((pc.h / 2 - 0.6) * pxPerMm(g, S));
      const share1 = async (lift) => {
        await openStrip(page, {});
        await page.evaluate((lift) => { window.__store.getState().updateProject((d) => { for (const l of d.layers) if (l.id === 'edgeao_cardstock') l.look.glue = { ...l.look.glue, lift }; }, { noHistory: true }); }, lift);
        await waitRenderIdle(page, { quietMs: 500, timeout: 120000 });
        const a = await bothSides(page, g, S, 'cardstock', { dy });
        await setEdge(page, 0);
        const b = await bothSides(page, g, S, 'cardstock', { dy });
        const sd = a.shadow, fa = factors(a[sd].crop), fb = factors(b[sd].crop);
        const i = Math.round(1.0 * a[sd].crop.ppm);
        return fb.f[i] - fa.f[i];
      };
      const flat = await share1(0), lifted = await share1(1);
      rep.check('G16', '(e) a lifted corner has a wider ring than the flat sheet (the ring share at 1 mm is at least 0.01 deeper; 0.025 before the shorter reach)', lifted >= flat + 0.01, { flat: r3(flat), lifted: r3(lifted) });
    }
  }

  // ---- G7 gate rows: the key perpendicular to the edges (from the left, azimuth 180), the geometry the bands were written for
  if (want('G7')) {
    await openStrip(page, { azimuth: 180 });
    const Lp = await lightInfo(page);
    const onP = await measureAll(page, g, KEYS.filter((k) => k !== 'tissue'));
    await setEdge(page, 0);
    const offP = await measureAll(page, g, KEYS.filter((k) => k !== 'tissue'));
    log(`G7 key from the left: tl ${r3(Lp.tl)} soft ${r3(Lp.soft)} K ${r3(Lp.K)}`);
    for (const k of KEYS) {
      if (k === 'tissue') continue;
      const l = ringOf(k, 'left', onP, offP); // the key is on the left: the left edge is the lit side
      // (watercolor, 0.49 mm, is the thickest of the sheets: its ring reaches R - shift = 1.0 mm on the lit side, so it is held at 1 mm)
      // (the shorter ring leaves the lit side clear from 0.8 mm even with no shift, so the band alone no longer sees a missing shift (M1): the lit
      // side is also held at 0.3 mm, where the shifted disc has barely begun and an unshifted one is a quarter dark)
      if (SHEETS.includes(k)) rep.check('G7', `${k}: lit side >= 0.95 at 0.3 mm (the shift moves the ring off the lit side)`, l.at(0.3) >= 0.95, { at03: r3(l.at(0.3)), foot: r3(l.foot) });
      if (k === 'watercolor') rep.check('G7', `${k}: lit side >= 0.99 from 1 mm (key perpendicular to the edge)`, l.at(1.0) >= 0.99, { at1: r3(l.at(1.0)), at08: r3(l.at(0.8)), foot: r3(l.foot) });
      else if (SHEETS.includes(k)) rep.check('G7', `${k}: lit side >= 0.99 from 0.8 mm (key perpendicular to the edge)`, l.at(0.8) >= 0.99, { at08: r3(l.at(0.8)), foot: r3(l.foot) });
      else rep.check('G7', `${k}: lit side >= 0.97 at 1 mm (key perpendicular to the edge)`, l.at(1.0) >= 0.97, { at1: r3(l.at(1.0)), foot: r3(l.foot) });
    }
  }
});

const code = rep.done({ crops: out });
process.exitCode = code;
