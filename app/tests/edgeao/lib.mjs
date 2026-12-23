/**
 * Shared kit of the Edge shadow gates (docs/EDGE_OCCLUSION.md section 8; lane E0). Reuses the zoom harness by IMPORTING from
 * tests/zoom (lib.mjs: the headless-Edge launcher, the page kit window.__zk with exportRegion, alignedView, the reporter;
 * img.mjs: PNG decode and diff stats). Nothing in tests/zoom is edited.
 *
 * What the GPU rows need: the shadow shader of lane E1 (the `u_edgeK` uniform in render/shaders/shadow.ts). Until it lands,
 * shaderLanded() is false and every GPU row prints SKIP with that reason (--force runs them anyway, to try the machinery
 * against today's shader: the numbers are then the OLD ambient-occlusion term, not the design's).
 *
 * The strip card (src/harness/edgeaoStrip.ts) is loaded into the APP page (the zoom kit needs window.__engine): the demo opens
 * first, then the strip replaces the project through the store (ids and seeds fixed). Millimetres on the card are canvas px at
 * 300 dpi; an export at scale S has S x 300 / 25.4 px per mm.
 */
import { GateError, alignedView, flag, has, launch, log, num, openDemo, sleep, waitRenderIdle, withDemo as zoomWithDemo, exportCrop, outDir, reporter } from '../zoom/lib.mjs';

export { GateError, alignedView, flag, has, launch, log, num, openDemo, sleep, waitRenderIdle, exportCrop, outDir, reporter };

export const BASE = String(flag('base', 'http://localhost:5173')).replace(/\/$/, '');
export const FORCE = has('force');

/** True when lane E1's shader (u_edgeK in shadow.ts) is what the dev server serves. */
export async function shaderLanded() {
  try {
    const r = await fetch(`${BASE}/src/render/shaders/shadow.ts`);
    if (!r.ok) return false;
    return (await r.text()).includes('u_edgeK');
  } catch {
    return false;
  }
}

/**
 * zoom's withDemo, plus one thing: with EDGEAO_MUTATION set (a JSON {target, from, to} written by mutations.mjs) the served text of
 * that module is patched with a string replacement BEFORE the page loads (no file is edited; the dev server is untouched).
 * The replacement must hit exactly once, or the run stops with a GateError (the mutation runner reports it as SKIP).
 */
export async function withDemo(o, fn) {
  const raw = process.env.EDGEAO_MUTATION;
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

export const SKIP_REASON = 'lane E1 (shadow.ts u_edgeK) has not landed: the GPU rows need the shader';

/** Prints the SKIP rows of `gates` and returns true when the GPU rows must not run (shader missing, no --force). */
export async function gpuBlocked(rep, gates) {
  if (FORCE) {
    log('--force: running the GPU rows against whatever shader is served (numbers are NOT the design if E1 has not landed)');
    return false;
  }
  if (await shaderLanded()) return false;
  for (const [g, name] of gates) rep.skip(g, name, SKIP_REASON);
  return true;
}

// ------------------------------------------------------------------------------------------------ the strip in the app
/**
 * Replaces the demo with the strip card (page side) and waits for the engine to go idle.
 * o = { eao, preset, style, bg, cardPaper, only, renderOn (default true), rig (false = classic lamp), patch (page fn name) }
 */
export async function openStrip(page, o = {}) {
  await page.evaluate(async (o) => {
    const m = await import('/src/harness/edgeaoStrip.ts');
    const p = m.buildStrip({ style: o.style, preset: o.preset, eao: o.eao, bg: o.bg, cardPaper: o.cardPaper, only: o.only });
    if (o.rig === false && p.lighting.rig) { const { rig: _r, ...classic } = p.lighting; p.lighting = classic; }
    if (typeof o.azimuth === 'number') { // the key's azimuth (180 = from the left, perpendicular to the strip's vertical edges)
      const rig = p.lighting.rig;
      if (rig) p.lighting = { ...p.lighting, azimuthDeg: o.azimuth, rig: { ...rig, key: { ...rig.key, azimuthDeg: o.azimuth } } };
      else p.lighting = { ...p.lighting, azimuthDeg: o.azimuth };
    }
    if (o.overhead) {
      const rig = p.lighting.rig;
      if (rig) p.lighting = { ...p.lighting, elevationDeg: 90, rig: { ...rig, key: { ...rig.key, elevationDeg: 90 } } };
      else p.lighting = { ...p.lighting, elevationDeg: 90 };
    }
    if (o.fillShadows && p.lighting.rig && p.lighting.rig.fills.length) {
      const fills = p.lighting.rig.fills.map((f, i) => (i === 0 ? { ...f, on: true, shadows: true } : f));
      p.lighting = { ...p.lighting, rig: { ...p.lighting.rig, fills } };
    }
    const st = window.__store.getState();
    st.setProject(p, { resetHistory: true });
    st.setUi({ renderOn: o.renderOn !== false, zoom: 0.4 });
  }, o);
  await waitRenderIdle(page, { quietMs: 500, timeout: 120000 });
}

/** Moves the Edge shadow through the real store op path (the Paper-section edit), then waits. */
export async function setEdge(page, v) {
  await page.evaluate(async (v) => {
    const ops = await import('/src/ui/panels/scene/sceneOps.ts');
    ops.setPaperLook({ edgeOcclusion: v }, 'Edge shadow', 'scene:paper:edge');
  }, v);
  await waitRenderIdle(page, { quietMs: 400, timeout: 120000 });
}

/** Piece table, card size, dpi and the frame origin: page side. */
export async function geometry(page) {
  return page.evaluate(async () => {
    const m = await import('/src/harness/edgeaoStrip.ts');
    const l = await window.__zk.layout();
    return { pieces: m.STRIP_PIECES.map((p) => ({ ...p })), card: { ...m.STRIP_CARD_MM }, dpi: m.STRIP_DPI, frameRect: l.frameRect };
  });
}

/**
 * The light the shader sees for the strip card: the key's horizontal reach per mm of height (tl, 0 overhead), the rig's softness
 * 0..1, the ambient share (1 - sTint) per channel and the effective setting K. computeLight without a baked room (the design's
 * own review used the same call); a room with an environment can move sTint a little: the row says so in its numbers.
 */
export async function lightInfo(page) {
  return page.evaluate(async () => {
    const e = window.__engine;
    const light = await import('/src/render/light.ts');
    const eo = await import('/src/render/edgeOcclusion.ts');
    const caps = await import('/src/render/capture/caps.ts');
    const project = e.project;
    const cardThick = project.background.paper.thicknessMm ?? 0.3;
    const L = light.computeLight(project, { cardThickMm: cardThick }).rig;
    const pos = Array.from(L.shadow.pos.slice(0, 4));
    const par = Array.from(L.shadow.par.slice(0, 4));
    const tint = Array.from(L.shadow.tint.slice(0, 3));
    // a distant light (w = 0): xyz is the direction; a lamp (w = 1): the direction is taken at the card centre
    const cx = project.canvas.widthPx / 2 / (project.canvas.dpi / 25.4), cy = project.canvas.heightPx / 2 / (project.canvas.dpi / 25.4);
    const d = pos[3] === 0 ? [pos[0], pos[1], pos[2]] : [pos[0] - cx, pos[1] - cy, pos[2] - cardThick];
    const tl = Math.hypot(d[0], d[1]) / Math.max(d[2], 0.12 * Math.hypot(d[0], d[1], d[2]));
    return {
      n: L.shadow.n, pos, par, tint, tl, soft: eo.edgeOcclusionSoft(par[1]), ambient: tint.map((t) => 1 - t),
      K: eo.edgeOcclusionStrength(project.finish, caps.renderedCapture(project)),
      dirXY: [d[0], d[1]],
    };
  });
}

// ------------------------------------------------------------------------------------------------ pixels and profiles
const lin8 = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
export const luminance = (r, g, b) => 0.2126 * lin8(r) + 0.7152 * lin8(g) + 0.0722 * lin8(b);
export const pxPerMm = (g, S) => (g.dpi / 25.4) * S;

/**
 * An export crop across ONE edge of a piece at scale S: `outMm` outward and `inMm` inward, `rows` pixel rows around mid-height.
 * side 'right' = the edge at cx + w/2 (outward is +x), 'left' = cx - w/2 (outward is -x). For the stack top the outward side
 * lies on the stack base. Returns { lum: Float64Array of the row-averaged linear luminance by outward index i (pixel i covers
 * d = i / ppm .. (i + 1) / ppm mm outward; negative d is inside), d0: index of the edge, ppm } or { error }.
 */
export async function edgeCrop(page, g, S, key, side, o = {}) {
  const piece = g.pieces.find((p) => p.key === key);
  const outMm = o.outMm ?? 10, inMm = o.inMm ?? 2, rows = o.rows ?? 12;
  const ppm = pxPerMm(g, S);
  const k = g.dpi / 25.4;
  const fr = g.frameRect;
  const edgeX = (side === 'right' ? piece.cx + piece.w / 2 : piece.cx - piece.w / 2) * k; // canvas px
  const edgePx = Math.round((edgeX - fr[0]) * S); // frame px at S
  const W = Math.round((outMm + inMm) * ppm);
  const x0 = side === 'right' ? edgePx - Math.round(inMm * ppm) : edgePx - Math.round(outMm * ppm);
  const y0 = Math.round((piece.cy * k - fr[1]) * S) - Math.floor(rows / 2) + (o.dy ?? 0);
  const c = await exportCrop(page, { S, x0, y0, w: W, h: rows });
  if (c.error) return { error: c.error };
  const { img } = c;
  const nOut = Math.round(outMm * ppm), nIn = Math.round(inMm * ppm);
  const lum = new Float64Array(nOut + nIn);
  const rgb = new Float64Array((nOut + nIn) * 3);
  let finite = true;
  for (let i = -nIn; i < nOut; i++) {
    const x = side === 'right' ? nIn + i : nOut - 1 - i; // column in the crop of outward index i
    let s = 0, sr = 0, sg = 0, sb = 0;
    for (let y = 0; y < rows; y++) {
      const j = (y * img.w + x) * 4;
      const r = img.data[j], gg = img.data[j + 1], b = img.data[j + 2];
      if (![r, gg, b].every(Number.isFinite)) finite = false;
      s += luminance(r, gg, b); sr += lin8(r); sg += lin8(gg); sb += lin8(b);
    }
    lum[i + nIn] = s / rows;
    rgb[(i + nIn) * 3] = sr / rows; rgb[(i + nIn) * 3 + 1] = sg / rows; rgb[(i + nIn) * 3 + 2] = sb / rows;
  }
  return { lum, rgb, d0: nIn, ppm, nIn, nOut, finite, raw: img };
}

/** The factor profile of an edge crop: lum divided by the open paper (mean over d in [refA, refB] mm outward). Index 0 = d 0. */
export function factors(crop, ref = [8, 10]) {
  const { lum, d0, ppm, nOut } = crop;
  const a = Math.min(nOut - 1, Math.round(ref[0] * ppm)), b = Math.min(nOut, Math.round(ref[1] * ppm));
  let s = 0, n = 0;
  for (let i = a; i < b; i++) { s += lum[d0 + i]; n++; }
  const open = s / Math.max(1, n);
  const f = new Float64Array(nOut);
  for (let i = 0; i < nOut; i++) f[i] = lum[d0 + i] / open;
  return { f, open, ppm };
}

/** Moving average with an odd window over a Float64Array. */
export function smooth(a, w = 5) {
  const h = (w - 1) >> 1, o = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) { let s = 0, n = 0; for (let j = Math.max(0, i - h); j <= Math.min(a.length - 1, i + h); j++) { s += a[j]; n++; } o[i] = s / n; }
  return o;
}

/** Shape numbers of an outward factor profile: foot (at 0.05 mm), d50, d90 (mm where the darkening is 50 / 10 % of the foot), the largest later fall. */
export function shape(prof) {
  const { f, ppm } = prof;
  const s = smooth(f, 5);
  const i0 = Math.max(1, Math.round(0.05 * ppm));
  const foot = s[i0];
  const D0 = 1 - foot;
  const at = (frac) => {
    if (D0 < 0.004) return NaN;
    for (let i = i0; i < s.length; i++) if (1 - s[i] <= D0 * frac) return (i + 0.5) / ppm;
    return NaN;
  };
  const d50 = at(0.5), d90 = at(0.1);
  let maxF = -Infinity, minAfter = Infinity;
  for (let i = i0; i < s.length; i++) { maxF = Math.max(maxF, s[i]); minAfter = Math.min(minAfter, s[i]); }
  // recovery must be monotone: the factor never falls again once it has risen (allow 8-bit noise)
  let fall = 0, peak = -Infinity;
  for (let i = i0; i < s.length; i++) { peak = Math.max(peak, s[i]); fall = Math.max(fall, peak - s[i]); }
  return { foot, D0, d50, d90, ratio: d90 / d50, maxF, minFactor: minAfter, fall, at: (mm) => s[Math.min(s.length - 1, Math.round(mm * ppm))] };
}

/** The darker of the two sides of a piece edge is the shadow side. */
export async function bothSides(page, g, S, key, o = {}) {
  const out = {};
  for (const side of ['left', 'right']) {
    const c = await edgeCrop(page, g, S, key, side, o);
    if (c.error) return { error: c.error };
    const p = factors(c, o.ref);
    out[side] = { crop: c, prof: p, shape: shape(p) };
  }
  const shadow = out.left.shape.foot < out.right.shape.foot ? 'left' : 'right';
  return { left: out.left, right: out.right, shadow, lit: shadow === 'left' ? 'right' : 'left' };
}

/** Paper thickness (mm) of the strip pieces: for the bands that depend on it (the design's table). */
export const THICK = { tissue: 0.03, printer: 0.1, kraft: 0.15, cardstock: 0.3, watercolor: 0.45, cardboard: 1.8, foam: 0.1, 'stack-top': 0.1 };

// ------------------------------------------------------------------------------------------------ the tape card (U069)
/**
 * Replaces the demo with the tape strip card (src/harness/edgeaoTape.ts: one straight strip of each tape kind, long edges vertical)
 * and waits for the engine to go idle. o = { eao, preset, bg, cardPaper, only, width, under, over, table, shiftX, tapeRing (0 = the
 * tape ring off, the paper's ring untouched: globalThis.__glueTapeRing) }.
 */
export async function openTape(page, o = {}) {
  await page.evaluate(async (o) => {
    const m = await import('/src/harness/edgeaoTape.ts');
    globalThis.__glueTapeRing = o.tapeRing === 0 ? 0 : undefined;
    const p = m.buildTapeStrip({ preset: o.preset, eao: o.eao, bg: o.bg, cardPaper: o.cardPaper, only: o.only, width: o.width, under: o.under, over: o.over, table: o.table, shiftX: o.shiftX });
    if (typeof o.azimuth === 'number') {
      const rig = p.lighting.rig;
      if (rig) p.lighting = { ...p.lighting, azimuthDeg: o.azimuth, rig: { ...rig, key: { ...rig.key, azimuthDeg: o.azimuth } } };
      else p.lighting = { ...p.lighting, azimuthDeg: o.azimuth };
    }
    if (o.overhead) {
      const rig = p.lighting.rig;
      if (rig) p.lighting = { ...p.lighting, elevationDeg: 90, rig: { ...rig, key: { ...rig.key, elevationDeg: 90 } } };
      else p.lighting = { ...p.lighting, elevationDeg: 90 };
    }
    const st = window.__store.getState();
    st.setProject(p, { resetHistory: true });
    st.setUi({ renderOn: o.renderOn !== false, zoom: 0.4 });
  }, o);
  await waitRenderIdle(page, { quietMs: 500, timeout: 120000 });
}

/** The strips as `edgeCrop` pieces (key = the tape kind, h = the length), the card, dpi and frame origin. Their centres are where the card puts them: on
 *  whole canvas pixels (harness/edgeaoTape.ts tapeMm), up to 0.04 mm beside the nominal millimetres. The width is not rounded: the shader has it in mm. */
export async function tapeGeometry(page) {
  return page.evaluate(async () => {
    const m = await import('/src/harness/edgeaoTape.ts');
    const l = await window.__zk.layout();
    const at = (mm) => (m.tapeMm(mm) * 25.4) / m.TAPE_DPI;
    return { pieces: m.TAPE_STRIPS.map((s) => ({ key: s.kind, cx: at(s.cx), cy: at(s.cy), w: s.w, h: s.len })), card: { ...m.TAPE_CARD_MM }, dpi: m.TAPE_DPI, frameRect: l.frameRect };
  });
}

/** The tape ring's own profile across a long edge: 1 - (the light the ring takes), from two renders (ring on, ring off), as the piece gates do. */
export function ringShare(onCrop, offCrop) {
  const open = (c) => factors(c).open;
  const oa = open(onCrop), ob = open(offCrop), n = onCrop.nOut + onCrop.nIn;
  const share = new Float64Array(n);
  for (let j = 0; j < n; j++) share[j] = offCrop.lum[j] / ob - onCrop.lum[j] / oa;
  return share;
}
