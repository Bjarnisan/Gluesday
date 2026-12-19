#!/usr/bin/env node
/**
 * Gate G1, the default-identity baseline (docs/ZOOM_TEXTURES.md section 5, lane N6): hashes of what the renderer produces
 * at scale <= 1 on the demo card and three probe projects, captured BEFORE any zoom-texture lane edits a shader or the
 * Renderer, and re-checked after every lane.
 *
 *   node tests/zoom/identity.mjs --record            capture twice (two fresh browsers), refuse unless both are
 *                                                    identical, then write golden/identity-baseline.json
 *   node tests/zoom/identity.mjs --check             capture once, compare with the golden file; exit 1 on a mismatch
 *   node tests/zoom/identity.mjs --capture <file>    capture once and write the hashes there (no golden involved)
 *   options: --only demo,edges,print,tape   projects (default all)   --edge-tol N  allowed LSB on the frame-edge AA ring
 *            (default 0; W1 and later lanes pass 1: "frame-edge AA pixels at most 1 LSB after the desk split")
 *            --golden <file>   --base <url>
 *
 * What is hashed, per project (all with ?ids=fixed, dpr 1, the project exactly as the demo builds it):
 *   renders   Renderer.render at scales 0.25, 0.354, 0.5, 0.707, 1.0: the RGBA8 `out` texture (whole padded texture AND
 *             the frame crop). The renderer quantises the scale to 1/4 octaves (0.354 and the default fit zoom share the
 *             0.4204 bucket), `sq` is recorded next to every hash.
 *   exports   Renderer.renderToPixels at scale 1: the project's default capture, the phone look and the 110 film look
 *             (Z6: their grain is already finer than a texel at scale <= 1), and a glow = 1 camera (Z-review glow pop test),
 *             plus Renderer.render at scale 1.0 with that glow = 1 camera (the viewport's own glow pyramid).
 *   present   Renderer.present at zoom 0.334, 0.5, 1.0 (dpr 1, a fixed 900 x 760 CSS px view, the card's top-left corner at
 *             (40.37, 40.61): a fractional pan, so the card edge is anti-aliased), in the engine's own way (render at
 *             min(1, zoom x dpr x 1.25), then present). Card INTERIOR pixels (at least half a device px inside the frame
 *             edge, where the present's coverage is 1, so the desk, its shadow and everything outside are out; a render
 *             that includes the table also drops its 10 mm fade margin) are hashed; the frame-edge RING (pixel centres
 *             within half a device px of the frame edge: the anti-aliased mix of card and desk) is recorded separately,
 *             hash and raw bytes, so the later "at most 1 LSB after the desk split" rule can be checked.
 * The golden file also records the GPU string: hashes can differ between GPUs and drivers, so a mismatch on another
 * machine is a re-record, not a regression.
 *
 * Probe projects (made from the demo card by the store, deterministic ids and seeds):
 *   edges  torn card edge, burned and torn cut edges on the pieces
 *   print  halftone, photocopy and riso print on the pieces and a photocopy card
 *   tape   duct, washi, clear and masking tape; hot glue, glitter glue and PVA glue; a hot-glued tree
 */
import { deflateSync, inflateSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { GOLDEN_DIR, GateError, canvasInfo, flag, has, log, num, outDir, withDemo, waitRenderIdle } from './lib.mjs';

const GOLDEN_FILE = resolve(String(flag('golden', join(GOLDEN_DIR, 'identity-baseline.json'))));
const VIEW = { vw: 900, vh: 760, panX: 40.37, panY: 40.61 };
const ZOOMS = [0.334, 0.5, 1.0];
const SCALES = [0.25, 0.354, 0.5, 0.707, 1.0];
const ALL = ['demo', 'edges', 'print', 'tape'];
const ONLY = flag('only') && flag('only') !== true ? String(flag('only')).split(',') : ALL;
const EDGE_TOL = num('edge-tol', 0);

// ------------------------------------------------------------------------------------------------ probe projects
/** Runs in the page after the demo is idle: edits the demo card into a probe through the store. */
function makeProbe(name) {
  const store = () => window.__store.getState();
  const F = window.__projectIO.factory;
  const look = (id, part, patch) => store().updateLayer(id, (d) => { d.look = { ...d.look, [part]: { ...(d.look[part] ?? {}), ...patch } }; });
  const add = (layer, id, seed) => { layer.id = id; layer.seed = seed; store().addLayer(layer); };
  if (name === 'edges') {
    store().updateProject((d) => { d.background.edge = 'torn'; });
    look('l0', 'cut', { tool: 'burned' });
    look('l1', 'cut', { tool: 'torn' });
    look('l3', 'cut', { tool: 'burned' });
    look('l4', 'cut', { tool: 'torn' });
    look('l6', 'cut', { tool: 'torn' });
  } else if (name === 'print') {
    store().updateProject((d) => { d.background.paper = { ...d.background.paper, printMode: 'photocopy' }; });
    look('l3', 'paper', { printMode: 'halftone', halftoneLpi: 40 });
    look('l4', 'paper', { printMode: 'photocopy' });
    look('l0', 'paper', { printMode: 'halftone', halftoneLpi: 30 });
    look('l1', 'paper', { printMode: 'riso' });
    look('l6', 'paper', { printMode: 'photocopy' });
  } else if (name === 'tape') {
    const p = store().project;
    const W = p.canvas.widthPx, H = p.canvas.heightPx;
    store().updateLayer('l5', (d) => { d.tape = 'duct'; d.color = '#9aa0a6'; d.widthMm = 24; d.lengthMm = 46; });
    const washi = F.createTapeLayer(p, W * 0.3, H * 0.3, 0.4); washi.tape = 'washi'; washi.widthMm = 15; washi.lengthMm = 38; washi.pattern = 2; add(washi, 'px1', 4101);
    const clear = F.createTapeLayer(p, W * 0.2, H * 0.62, -0.2); clear.tape = 'clear'; add(clear, 'px2', 4102);
    const mask = F.createTapeLayer(p, W * 0.6, H * 0.36, 0.9); mask.tape = 'masking'; mask.color = '#e6d3a3'; add(mask, 'px3', 4103);
    store().updateLayer('l2', (d) => { d.glue = 'hot-glue'; d.strokes[0].widthMm = 11; });
    const k = p.canvas.dpi / 25.4;
    const gl1 = F.createGlueLayer(p); gl1.glue = 'glitter-glue'; gl1.strokes = [{ widthMm: 7, points: [[W * 0.55, H * 0.76], [W * 0.55 + 14 * k, H * 0.76 - 4 * k], [W * 0.55 + 28 * k, H * 0.76]] }]; add(gl1, 'px4', 4104);
    const gl2 = F.createGlueLayer(p); gl2.glue = 'pva'; gl2.strokes = [{ widthMm: 8, points: [[W * 0.15, H * 0.4], [W * 0.15 + 10 * k, H * 0.4 + 5 * k], [W * 0.15 + 20 * k, H * 0.4 + 2 * k]] }]; add(gl2, 'px5', 4105);
    look('l3', 'glue', { type: 'hot-glue', amount: 0.8, mess: 0.6, lift: 0.4 });
  } else if (name !== 'demo') throw new Error(`unknown probe ${name}`);
}

// ------------------------------------------------------------------------------------------------ page side
/** Runs in the page: every GL read and render happens before the first await, then the hashing. */
async function capturePage(spec) {
  const e = window.__engine, r = e.renderer, gl = r.kit.gl;
  await e.whenWarm();
  await e.whenIdle();
  const cm = await import('/src/model/capture.ts');
  const project = e.project;
  const input = e.renderInput(project);
  const out = { renders: {}, exports: {}, present: {}, env: window.__zk.env() };
  const jobs = [];
  // (the order of the keys below is the order of the golden file)
  const hex = async (u8) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', u8)), (b) => b.toString(16).padStart(2, '0')).join('');
  const sq = (scale) => Math.min(1, Math.pow(2, Math.ceil(Math.log2(Math.max(0.02, scale)) * 4 - 1e-6) / 4));
  const readTex = (tex, w, h) => {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    return buf;
  };
  const cropTL = (buf, w, cw, ch) => { const o = new Uint8Array(cw * ch * 4); for (let y = 0; y < ch; y++) o.set(buf.subarray(y * w * 4, (y * w + cw) * 4), y * cw * 4); return o; };
  const renderRecord = (key, inp, scale) => {
    r.invalidate();
    const res = r.render(inp, scale);
    const q = sq(scale);
    const fr = res.frameRect;
    const fullW = Math.round((fr[2] - fr[0]) * q), fullH = Math.round((fr[3] - fr[1]) * q);
    const buf = readTex(res.texture, res.width, res.height);
    const rec = { scale, sq: q, texW: res.width, texH: res.height, frameW: fullW, frameH: fullH };
    out.renders[key] = rec;
    const frame = cropTL(buf, res.width, fullW, fullH);
    jobs.push(hex(buf).then((h) => { rec.sha256Padded = h; }), hex(frame).then((h) => { rec.sha256Frame = h; }));
  };
  // ---- (a) Renderer.render at scales <= 1
  for (const s of spec.scales) renderRecord(`scale-${s}`, input, s);
  // ---- (b) renderToPixels at scale 1: default capture, phone, 110 film, glow 1
  const withCap = (cap) => (cap ? e.renderInput({ ...project, finish: cm.withCapture(project.finish, cap) }) : input);
  const looks = [['default', null], ['phone', cm.captureFor('phone')], ['film110', cm.captureFor('film', { film: { format: '110' } })], ['glow1', cm.captureFor('camera', { camera: { glow: 1 } })]];
  for (const [name, cap] of looks) {
    const px = r.renderToPixels(withCap(cap), 1);
    const rec = { scale: 1, width: px.width, height: px.height, tiles: r.lastExport?.tiles.length ?? null, apronPx: r.lastExport?.apronPx ?? null };
    out.exports[`${name}@1`] = rec;
    jobs.push(hex(px.data).then((h) => { rec.sha256 = h; }));
  }
  renderRecord('glow1-render', withCap(looks[3][1]), 1);
  // ---- (c) present at three zooms
  const dpr = window.devicePixelRatio || 1;
  const W = Math.round(spec.view.vw * dpr), H = Math.round(spec.view.vh * dpr);
  const cv = e.canvas;
  if (cv.width < W || cv.height < H) throw new Error(`GATE: the viewport canvas is ${cv.width}x${cv.height}, smaller than the fixed ${W}x${H} view`);
  const caps = await import('/src/render/capture/caps.ts');
  const pxPerMm = project.canvas.dpi / 25.4;
  // a render that includes the table fades its 8 mm margin into the desk: keep 10 mm out of the interior then
  const surround = caps.layoutOf(project).surround;
  const INS = surround === 'table' ? 10 * pxPerMm : 0;
  const desk = e.getView().desk;
  for (const zoom of spec.zooms) {
    const view = { zoom, panX: spec.view.panX, panY: spec.view.panY, viewportW: spec.view.vw, viewportH: spec.view.vh, dpr, desk };
    const scale = Math.max(0.05, Math.min(1, zoom * dpr * 1.25));
    r.invalidate();
    const res = r.render(input, scale);
    r.present(res, view, input);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const raw = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    // W1: the desk is a program of its own, so the frame-edge ring can no longer be compared with the baseline (the desk under
    // it changed by design). The composite law is checked instead, desk-independent: the same view drawn as the world pass alone
    // (D) and as the card composite alone over a black (Cb) and a white (Cw) clear; the canvas has no alpha, so the coverage comes
    // from them: 1 - a = (Cw - Cb) / 255 per channel, and every ring pixel must equal Cb + D x (1 - a) (P = card x a + D x (1 - a)).
    const Rn = r.constructor;
    const partRead = (mode) => {
      Rn.debugFlags.presentParts = mode;
      try { r.present(res, view, input); } finally { Rn.debugFlags.presentParts = 'both'; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const b = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b);
      return b;
    };
    const rawD = Rn.debugFlags && 'presentParts' in Rn.debugFlags ? partRead('desk') : null;
    const rawC = rawD ? partRead('card') : null, rawW = rawD ? partRead('cardWhite') : null;
    const fr = res.frameRect;
    const interior = [], ring = [];
    let compMax = 0, compN = 0;
    for (let j = 0; j < H; j++) {
      const row = (H - 1 - j) * W * 4;
      const cy = ((j + 0.5) / dpr - view.panY) / zoom;
      for (let i = 0; i < W; i++) {
        const cx = ((i + 0.5) / dpr - view.panX) / zoom;
        const dIn = Math.min(cx - fr[0], fr[2] - cx, cy - fr[1], fr[3] - cy);
        const o = row + i * 4;
        const dDev = dIn * zoom * dpr; // device px inside the frame edge (negative outside)
        if (dIn >= INS && dDev >= 0.5) interior.push(raw[o], raw[o + 1], raw[o + 2]);
        else if (Math.abs(dDev) < 0.5) {
          ring.push(raw[o], raw[o + 1], raw[o + 2]);
          if (rawD) {
            for (let c = 0; c < 3; c++) compMax = Math.max(compMax, Math.abs(raw[o + c] - Math.round(rawC[o + c] + rawD[o + c] * ((rawW[o + c] - rawC[o + c]) / 255))));
            compN++;
          }
        }
      }
    }
    const iu = Uint8Array.from(interior), ru = Uint8Array.from(ring);
    const rec = { zoom, renderScale: scale, sq: sq(scale), surround, interiorPixels: iu.length / 3, ringPixels: ru.length / 3, ringB64: window.__zk.b64(ru), composite: rawD ? { maxLsb: compMax, pixels: compN } : null };
    out.present[`zoom-${zoom}`] = rec;
    jobs.push(hex(iu).then((h) => { rec.sha256Interior = h; }), hex(ru).then((h) => { rec.sha256Ring = h; }));
  }
  await Promise.all(jobs);
  e.requestRender();
  return out;
}

// ------------------------------------------------------------------------------------------------ capture one run
async function captureProject(name) {
  return withDemo({ width: 1920, height: 1200, dpr: 1, setup: async (h) => {
    if (name !== 'demo') {
      await h.page.evaluate(makeProbe, name);
      await waitRenderIdle(h.page, { quietMs: 500 });
    }
    const ci = await canvasInfo(h.page);
    if (ci.dpr !== 1) throw new GateError(`identity needs dpr 1, got ${ci.dpr}`);
  } }, async (h) => {
    const data = await h.page.evaluate(capturePage, { scales: SCALES, zooms: ZOOMS, view: VIEW });
    if (h.errors.length) log(`page errors during ${name}: ${h.errors.slice(0, 3).join(' | ')}`);
    return data;
  });
}

async function captureAll() {
  const t0 = Date.now();
  const projects = {};
  for (const name of ONLY) {
    log(`capturing ${name}`);
    projects[name] = await captureProject(name);
    log(`  ${name} done (${Math.round((Date.now() - t0) / 1000)} s)`);
  }
  const env = Object.values(projects)[0]?.env ?? {};
  return { projects, gpu: env.renderer ?? null, floatTargets: env.floatTargets ?? null, maxTex: env.maxTex ?? null };
}

// ------------------------------------------------------------------------------------------------ comparing
/** Flat map of everything that is gated: key -> value (hashes and sizes). The raw ring bytes are compared separately. */
function flatten(cap) {
  const m = new Map();
  for (const [pn, p] of Object.entries(cap.projects)) {
    for (const [k, r] of Object.entries(p.renders)) { m.set(`${pn}/render/${k}/frame`, r.sha256Frame); m.set(`${pn}/render/${k}/padded`, r.sha256Padded); m.set(`${pn}/render/${k}/size`, `${r.texW}x${r.texH} frame ${r.frameW}x${r.frameH} sq ${r.sq}`); }
    for (const [k, r] of Object.entries(p.exports)) { m.set(`${pn}/export/${k}`, r.sha256); m.set(`${pn}/export/${k}/size`, `${r.width}x${r.height}`); }
    for (const [k, r] of Object.entries(p.present)) { m.set(`${pn}/present/${k}/interior`, r.sha256Interior); m.set(`${pn}/present/${k}/counts`, `${r.interiorPixels}+${r.ringPixels}`); }
  }
  return m;
}
const ringRaw = (rec) => Buffer.from(rec.ringB64, 'base64');
function ringDiff(a, b) {
  if (a.length !== b.length) return Infinity;
  let max = 0;
  for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > max) max = d; }
  return max;
}
/** Compares two captures: { diffs: [{key, a, b}], ringMax: Map(project/zoom -> max LSB), ringKeys }. */
function compare(a, b) {
  const fa = flatten(a), fb = flatten(b);
  const diffs = [];
  for (const k of new Set([...fa.keys(), ...fb.keys()])) if (fa.get(k) !== fb.get(k)) diffs.push({ key: k, a: fa.get(k) ?? null, b: fb.get(k) ?? null });
  const ring = [];
  for (const [pn, p] of Object.entries(a.projects)) for (const [z, rec] of Object.entries(p.present)) {
    const o = b.projects[pn]?.present[z];
    if (!o) { ring.push({ key: `${pn}/present/${z}/ring`, max: Infinity, same: false }); continue; }
    if (o.composite) { // lane W1 on: the desk under the ring is a program of its own; the card composite law decides (see capturePage)
      ring.push({ key: `${pn}/present/${z}/ring`, same: o.composite.maxLsb === 0, max: o.composite.maxLsb, composite: o.composite.pixels });
      continue;
    }
    const same = rec.sha256Ring === o.sha256Ring;
    ring.push({ key: `${pn}/present/${z}/ring`, same, max: same ? 0 : ringDiff(ringRaw(rec), ringRaw(o)) });
  }
  return { diffs, ring };
}

/** The golden form: the capture with the raw ring bytes deflated (they are only needed for the edge tolerance). */
function toGolden(cap) {
  const g = JSON.parse(JSON.stringify(cap));
  for (const p of Object.values(g.projects)) {
    delete p.env;
    for (const rec of Object.values(p.present)) rec.ringB64 = deflateSync(Buffer.from(rec.ringB64, 'base64'), { level: 9 }).toString('base64');
  }
  return { format: 1, kind: 'gluesday-zoom-identity-baseline', gate: 'G1', design: 'docs/ZOOM_TEXTURES.md section 5', scales: SCALES, zooms: ZOOMS, view: VIEW, ...g };
}
function fromGolden(g) {
  const c = JSON.parse(JSON.stringify(g));
  for (const p of Object.values(c.projects)) for (const rec of Object.values(p.present)) rec.ringB64 = inflateSync(Buffer.from(rec.ringB64, 'base64')).toString('base64');
  return c;
}

function printTable(cap) {
  for (const [pn, p] of Object.entries(cap.projects)) {
    console.log(`  ${pn}`);
    for (const [k, r] of Object.entries(p.renders)) console.log(`    render ${k.padEnd(14)} sq ${String(r.sq.toFixed(4)).padEnd(7)} ${r.texW}x${r.texH}  ${r.sha256Frame.slice(0, 16)}`);
    for (const [k, r] of Object.entries(p.exports)) console.log(`    export ${k.padEnd(14)} ${r.width}x${r.height}  ${r.sha256.slice(0, 16)}`);
    for (const [k, r] of Object.entries(p.present)) console.log(`    present ${k.padEnd(13)} interior ${String(r.interiorPixels).padEnd(7)} ${r.sha256Interior.slice(0, 16)}  ring ${r.ringPixels} px ${r.sha256Ring.slice(0, 16)}`);
  }
}

// ------------------------------------------------------------------------------------------------ main
async function main() {
  const mode = has('record') ? 'record' : has('check') ? 'check' : has('capture') ? 'capture' : null;
  if (!mode) { console.log('usage: node tests/zoom/identity.mjs --record | --check | --capture <file>   [--only demo,edges,print,tape] [--edge-tol N]'); process.exit(2); }
  if (mode === 'capture') {
    const cap = await captureAll();
    printTable(cap);
    const f = flag('capture');
    if (typeof f === 'string') { mkdirSync(dirname(resolve(f)), { recursive: true }); writeFileSync(resolve(f), JSON.stringify(toGolden(cap), null, 1) + '\n'); log(`wrote ${f}`); }
    return 0;
  }
  if (mode === 'record') {
    log('record: run 1 of 2');
    const a = await captureAll();
    log('record: run 2 of 2 (a fresh browser; the hashes must be identical)');
    const b = await captureAll();
    const cmp = compare(a, b);
    const bad = cmp.diffs.length || cmp.ring.some((r) => !r.same);
    if (bad) {
      console.log('FAIL G1 record: the two runs differ, the baseline is NOT reproducible (nothing written)');
      for (const d of cmp.diffs.slice(0, 30)) console.log(`  ${d.key}: ${d.a} vs ${d.b}`);
      for (const r of cmp.ring.filter((x) => !x.same)) console.log(`  ${r.key}: ring max ${r.max} LSB`);
      return 1;
    }
    printTable(a);
    console.log(`PASS G1 record: ${flatten(a).size} hashes and sizes identical in two fresh runs`);
    const existing = existsSync(GOLDEN_FILE) ? JSON.parse(readFileSync(GOLDEN_FILE, 'utf8')) : null;
    if (existing) {
      const same = compare(fromGolden(existing), a);
      console.log(same.diffs.length || same.ring.some((r) => !r.same) ? `note: differs from the existing golden file in ${same.diffs.length} entries (overwriting)` : 'note: identical to the existing golden file');
    }
    mkdirSync(dirname(GOLDEN_FILE), { recursive: true });
    writeFileSync(GOLDEN_FILE, JSON.stringify(toGolden(a), null, 1) + '\n');
    log(`wrote ${GOLDEN_FILE}`);
    return 0;
  }
  // ---- check
  const g = existsSync(GOLDEN_FILE) ? JSON.parse(readFileSync(GOLDEN_FILE, 'utf8')) : null;
  if (!g) { console.log(`FAIL G1 check: no baseline at ${GOLDEN_FILE} (run --record first)`); return 2; }
  const gold = fromGolden(g);
  for (const k of Object.keys(gold.projects)) if (!ONLY.includes(k)) delete gold.projects[k];
  const cur = await captureAll();
  if (gold.gpu && cur.gpu && gold.gpu !== cur.gpu) console.log(`WARN G1: the baseline was recorded on "${gold.gpu}", this run is on "${cur.gpu}": hashes can differ between GPUs and drivers`);
  const cmp = compare(gold, cur);
  const ringBad = cmp.ring.filter((r) => !r.same && !(r.max <= EDGE_TOL));
  const ringOk = cmp.ring.filter((r) => !r.same && r.max <= EDGE_TOL);
  for (const d of cmp.diffs) console.log(`  MISMATCH ${d.key}: baseline ${d.a} now ${d.b}`);
  const ringWhat = (r) => (r.composite ? `frame-edge ring (${r.composite} px) deviates from card x coverage over the desk` : 'frame-edge ring differs from the baseline');
  for (const r of ringBad) console.log(`  MISMATCH ${r.key}: ${ringWhat(r)} by up to ${r.max} LSB (allowed ${EDGE_TOL})`);
  for (const r of ringOk) console.log(`  note ${r.key}: ${ringWhat(r)} by up to ${r.max} LSB (allowed ${EDGE_TOL})`);
  const n = flatten(gold).size + cmp.ring.length;
  const writeResult = (fails) => writeFileSync(join(outDir('identity'), 'identity.json'), JSON.stringify({ script: 'identity', passes: fails ? 0 : 1, fails, skips: 0, entries: n, mismatches: cmp.diffs.length + ringBad.length }, null, 1));
  if (cmp.diffs.length || ringBad.length) {
    writeResult(1);
    console.log(`FAIL G1 identity: ${cmp.diffs.length + ringBad.length} of ${n} entries differ from the baseline`);
    return 1;
  }
  writeResult(0);
  console.log(`PASS G1 identity: ${n} entries identical to the baseline (${ringOk.length ? `${ringOk.length} frame-edge rings within ${EDGE_TOL} LSB` : 'edge rings 0 LSB'}) on ${ONLY.join(', ')}`);
  return 0;
}

process.exitCode = await main();
