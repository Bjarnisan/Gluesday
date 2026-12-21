/**
 * Shared kit of the Edge fibres gates (docs/EDGE_FIBRES.md section 11.2; lane F0). Reuses the zoom harness by IMPORTING from
 * tests/zoom (lib.mjs: the headless-Edge launcher, the page kit window.__zk with exportRegion, alignedView, the reporter; img.mjs:
 * PNG decode and diff stats). Nothing in tests/zoom is edited.
 *
 * What the GPU rows need: the hair shader of lane F1 (the `edgeHairs` loop and the `u_efK` uniform in render/shaders/paper.ts or
 * piece.ts). Until it lands, shaderLanded() is false and every GPU row prints SKIP with that reason (--force runs them anyway, to
 * try the machinery against today's shader: the numbers are then the OLD torn haze, not the design's).
 *
 * The strip card (src/harness/fibresStrip.ts) is loaded into the APP page (the zoom kit needs window.__engine): the demo opens
 * first, then the strip replaces the project through the store (ids and seeds fixed). Millimetres on the card are canvas px at
 * 300 dpi; an export at scale S has S x 300 / 25.4 px per mm (S 8 = 94.5 px per mm, 0.0106 mm per pixel).
 */
import { GateError, alignedView, flag, has, launch, log, num, openDemo, sleep, waitRenderIdle, withDemo as zoomWithDemo, exportCrop, outDir, reporter } from '../zoom/lib.mjs';
import { measureHairs, measureOutside, mirrorX } from './measure.mjs';

export { GateError, alignedView, flag, has, launch, log, num, openDemo, sleep, waitRenderIdle, exportCrop, outDir, reporter, measureHairs };

export const BASE = String(flag('base', 'http://localhost:5173')).replace(/\/$/, '');
export const FORCE = has('force');
const MARKERS = ['edgeHairs', 'u_efK'];
const SHADER_FILES = ['/src/render/shaders/piece.ts', '/src/render/shaders/paper.ts', '/src/render/shaders/detail.ts'];

/** True when lane F1's shader (the `edgeHairs` loop / `u_efK` uniform) is what the dev server serves. */
export async function shaderLanded() {
  try {
    for (const f of SHADER_FILES) {
      const r = await fetch(`${BASE}${f}`);
      if (!r.ok) continue;
      const t = await r.text();
      if (MARKERS.some((m) => t.includes(m))) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * zoom's withDemo, plus one thing: with FIBRES_MUTATION set (a JSON {target, from, to} written by mutations.mjs) the served text of
 * that module is patched with a string replacement BEFORE the page loads (no file is edited; the dev server is untouched). The
 * replacement must hit exactly once, or the run prints MUTATION-MISS (the mutation runner reports it as SKIP, never a pass).
 */
export async function withDemo(o, fn) {
  const raw = process.env.FIBRES_MUTATION;
  if (!raw) return zoomWithDemo(o, fn);
  const mut = JSON.parse(raw);
  const h = await launch(o);
  try {
    await h.context.route((u) => u.pathname.startsWith(mut.target), async (route) => {
      const res = await route.fetch();
      let text = await res.text();
      const parts = text.split(mut.from);
      if (parts.length !== 2) { console.log(`MUTATION-MISS ${mut.target}`); return route.fulfill({ response: res, body: text }); }
      text = parts.join(mut.to);
      return route.fulfill({ response: res, body: text, headers: { ...res.headers(), 'content-length': String(Buffer.byteLength(text)) } });
    });
    await openDemo(h.page, o);
    if (o.setup) await o.setup(h);
    return await fn(h);
  } finally {
    await h.close();
  }
}

export const SKIP_REASON = 'lane F1 (the edgeHairs shader in render/shaders) has not landed: the GPU rows need it';

/** Prints the SKIP rows of `gates` and returns true when the GPU rows must not run (shader missing, no --force). */
export async function gpuBlocked(rep, gates) {
  if (FORCE) {
    log('--force: running the GPU rows against whatever shader is served (numbers are NOT the design if F1 has not landed)');
    return false;
  }
  if (await shaderLanded()) return false;
  for (const [g, name] of gates) rep.skip(g, name, SKIP_REASON);
  return true;
}

// ------------------------------------------------------------------------------------------------ the strip in the app
/** Replaces the demo with the strip card (page side) and waits for the engine to go idle. o = { efib, eao, style, preset, bg, cardPaper, only, quiet, zoom }. */
export async function openFibres(page, o = {}) {
  await page.evaluate(async (o) => {
    const m = await import('/src/harness/fibresStrip.ts');
    const p = m.buildFibresStrip({ style: o.style, preset: o.preset, efib: o.efib, eao: o.eao, bg: o.bg, cardPaper: o.cardPaper, only: o.only, quiet: o.quiet });
    const st = window.__store.getState();
    st.setProject(p, { resetHistory: true });
    st.setUi({ renderOn: true, zoom: o.zoom ?? 0.4 });
  }, o);
  await waitRenderIdle(page, { quietMs: 500, timeout: 120000 });
}

/** Moves the Edge fibres through the real store op path (the Paper-section edit), then waits. */
export async function setFibres(page, v) {
  await page.evaluate(async (v) => {
    const ops = await import('/src/ui/panels/scene/sceneOps.ts');
    ops.setPaperLook({ edgeFibres: v }, 'Edge fibres', 'scene:paper:fibres');
  }, v);
  await waitRenderIdle(page, { quietMs: 400, timeout: 120000 });
}

/** Piece table, card size, dpi and the frame origin: page side. */
export async function geometry(page) {
  return page.evaluate(async () => {
    const m = await import('/src/harness/fibresStrip.ts');
    const l = await window.__zk.layout();
    return { pieces: m.FIBRE_PIECES.map((p) => ({ ...p })), card: { ...m.FIBRES_CARD_MM }, dpi: m.FIBRES_DPI, frameRect: l.frameRect };
  });
}

/** Hair numbers of BOTH straight edges (left and right) of one piece: twice the edge, fewer lucky or unlucky stretches of long hairs. */
export async function hairsBoth(page, g, key, o = {}) {
  const a = await hairsOf(page, g, key, { ...o, side: 'right' });
  const b = await hairsOf(page, g, key, { ...o, side: 'left' });
  if (a.error || b.error) return { error: a.error ?? b.error };
  const lengths = [...a.lengths, ...b.lengths].sort((x, y) => x - y);
  const edgeMm = a.edgeMm + b.edgeMm;
  const q = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(p * arr.length))] : NaN);
  const longs = lengths.filter((l) => l >= (o.longMm ?? 0.3));
  const n = a.n + b.n, long = a.long + b.long; // (the counts are the transect crossings of measureOutside, not the component lengths)
  return { n, perMm: n / edgeMm, lengths, long, longPerMm: long / edgeMm, median: q(lengths, 0.5), p95: q(lengths, 0.95), medianLong: q(longs, 0.5), p95Long: q(longs, 0.95), edgeMm, ground: a.ground, paper: a.paper, paperTop: a.paperTop, maxHairLum: Math.max(a.maxHairLum ?? 0, b.maxHairLum ?? 0), ppm: a.ppm, img: a.img };
}

export const pxPerMm = (g, S) => (g.dpi / 25.4) * S;

/**
 * An export crop across ONE vertical edge of a piece at scale S, as an OUTWARD crop (column 0 is the edge, column x is x / ppm mm
 * out; the rows run along the edge). side 'right' = the edge at cx + w/2, 'left' = cx - w/2 (mirrored so it also reads outward).
 * o = { outMm (default 4), inMm (0.2), alongMm (6: the stretch of edge, centred on mid-height), shift (px, the export origin shift) }.
 * Returns { img, ppm, alongMm } or { error }.
 */
export async function edgeCrop(page, g, S, key, side, o = {}) {
  const piece = g.pieces.find((p) => p.key === key);
  if (!piece) return { error: `no piece ${key}` };
  const outMm = o.outMm ?? 4, inMm = o.inMm ?? 0.2, alongMm = o.alongMm ?? 6;
  const ppm = pxPerMm(g, S);
  const k = g.dpi / 25.4, fr = g.frameRect;
  const edgeX = (side === 'right' ? piece.cx + piece.w / 2 : piece.cx - piece.w / 2) * k;
  const edgePx = Math.round((edgeX - fr[0]) * S);
  const W = Math.round((outMm + inMm) * ppm), H = Math.round(alongMm * ppm);
  const x0 = side === 'right' ? edgePx - Math.round(inMm * ppm) : edgePx - Math.round(outMm * ppm);
  const y0 = Math.round((piece.cy * k - fr[1]) * S) - (H >> 1);
  const c = await exportCrop(page, { S, x0, y0, w: W, h: H, ...(o.shift ? { shift: o.shift } : {}) });
  if (c.error) return { error: c.error };
  const skip = Math.round(inMm * ppm);
  const raw = c.img;
  const img = { w: W - skip, h: H, data: new Uint8Array((W - skip) * H * 4) };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W - skip; x++) {
      const sx = side === 'right' ? skip + x : W - skip - 1 - x; // outward index x -> crop column
      img.data.set(raw.data.subarray((y * W + sx) * 4, (y * W + sx) * 4 + 4), (y * img.w + x) * 4);
    }
  }
  // `raw` keeps the paper INSIDE the first `inPx` columns for BOTH sides (a left-side crop is mirrored): measureOutside reads outward
  // crops. (Before 19 Dec the left side was measured unmirrored, so every left-edge count was junk: the G6 "exact 2x" was that.)
  const rawOut = side === 'right' ? raw : mirrorX(raw);
  return { img, ppm, alongMm: H / ppm, raw: rawOut, inPx: skip };
}

/** Hair numbers of one edge of one piece at S (default 8). */
export async function hairsOf(page, g, key, o = {}) {
  const S = o.S ?? 8;
  const base = { inMm: 0.4, alongMm: S >= 8 ? 20 : 22, ...o };
  const side = o.side ?? 'right';
  // (the straight-edge crops of the strip have a lit paper body inside the edge: count what leaves it; a piece with no body, or the
  // synthetic crops of the self test, are counted from the crop's first columns)
  // The crop is placed at the NOMINAL edge. A hand-cut edge (Daycare scissors since 21 Dec) can wander more than the 0.4 mm of body in the
  // crop, and then the crop holds no paper and only the hairs that cross the nominal line would be counted (Daycare read half of its
  // real count and the G7 ladder failed). When the crop has no paper, widen it inward (and outward by the same amount, the hairs
  // still reach 2.7 mm from the real edge) before giving up: the boundary of the body is what measureOutside counts from.
  let c = null, outside = null;
  for (const extra of [0, 1.6, 3.6]) {
    c = await edgeCrop(page, g, S, key, side, { ...base, inMm: base.inMm + extra, outMm: (o.outMm ?? 4) + extra });
    if (c.error) return { error: c.error };
    outside = measureOutside(c.raw, c.inPx, c.ppm, { rampMm: key.startsWith('torn') || key.startsWith('deckle') ? 0.03 : /^(laser|folded|burned)/.test(key) ? 0.06 : 0.02, thresh: 0.2, minMm: 0.045, ...o });
    if (!outside.noPaper) break;
  }
  if (!outside.noPaper) return { ...outside, ppm: c.ppm, img: c.img };
  return { ...measureHairs(c.img, c.ppm, o), ppm: c.ppm, img: c.img };
}

/**
 * The REAL bands of G1 (docs/EDGE_FIBRES.md section 11.2), per piece key of the strip card. total / long: hairs per mm of edge
 * (long = >= 0.3 mm); medianLong, p95 in mm. Absent = no band for that number.
 */
export const BANDS = {
  'torn-printer': { total: [6, 12], long: [0.3, 1.0], medianLong: [0.25, 0.55], p95: [0, 1.0] },
  'torn-newspaper': { long: [1.0, 3.0], p95: [0, 1.3] },
  'torn-watercolor': { long: [0.5, 2.0], p95Long: [1.2, 2.5] },
  'scissors-printer': { total: [2.5, 6], median: [0.05, 0.15], p95: [0, 0.5] },
  'scissors-cardstock': { total: [0, 2.5], p95: [0, 0.15] },
  'scissors-glossy-photo': { total: [0, 2.5], p95: [0, 0.15] },
  'knife-printer': { total: [1.5, 4], p95: [0, 0.25] },
  'laser-printer': { total: [0, 0] },
  'folded-printer': { total: [0, 0] },
};

/**
 * The bands at the NORMAL view (--S 1), where the visibility floor (EDGE_FIBRES.md 14, owner answer "a little bolder") draws every hair
 * at least 0.4 px wide: the component counter sees the torn hairs (about a pixel long at S 1, so fewer and rounder than the honest S 8)
 * and, by design, no sub-pixel scissors or knife fuzz (the G4 integral row of parity.mjs gates the floor itself). Measured 19 Dec on the
 * strip card; a band is the measurement with a margin, NOT a REAL number: the honest bands above are for S >= 2.
 */
export const BANDS_S1 = {
  'torn-printer': { total: [0.4, 2.0], long: [0.4, 1.4], p95: [0, 1.3] },
  'torn-newspaper': { total: [0.5, 2.2], long: [0.4, 1.4], p95: [0, 1.4] },
  'torn-watercolor': { total: [0.4, 2.0], long: [0.4, 1.5], p95Long: [0.8, 2.0] },
  'scissors-printer': { total: [0, 1.0] },
  'scissors-cardstock': { total: [0, 1.0] },
  'scissors-glossy-photo': { total: [0, 1.0] },
  'knife-printer': { total: [0, 1.0] },
  'laser-printer': { total: [0, 0] },
  'folded-printer': { total: [0, 0] },
};

export const inBand = (v, band) => Number.isFinite(v) && v >= band[0] && v <= band[1];

export { mirrorX };
