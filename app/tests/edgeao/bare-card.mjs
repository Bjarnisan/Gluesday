#!/usr/bin/env node
/**
 * The bare-card identity probe (docs/EDGE_OCCLUSION.md section 7 review correction (i)): a card with a background and the table and
 * NO piece. The Edge shadow change must leave it byte-identical (no shadow pass runs without a piece), and the four probes of
 * tests/zoom/identity.mjs all contain pieces, so without this probe the claim "no piece, no change" could not be observed.
 * Record it BEFORE lane E1 lands, check it after.
 *
 *   node tests/edgeao/bare-card.mjs --record     capture twice in two fresh browsers, write golden/bare-card.json when equal
 *   node tests/edgeao/bare-card.mjs --check      capture once and compare with the baseline (exit 1 on any difference)
 *   node tests/edgeao/bare-card.mjs --capture <file>   write the capture only
 *
 * What is hashed (SHA-256 of the RGBA bytes): Renderer.render at scales 0.25, 0.5 and 1 (padded texture and frame), and
 * renderToPixels at scale 1 (default capture). The recorded GPU string is compared too: on another GPU a mismatch is a
 * re-record, not a regression (as in tests/zoom/identity.mjs).
 *
 * The same probe for the zoom suite is prepared as a patch for tests/zoom/identity.mjs (a `bare` entry of its makeProbe,
 * carrying a copy of makeBareProbe below; the zoom job applies it: tests/zoom is not edited from here).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GateError, flag, has, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const GOLDEN = resolve(String(flag('golden', join(HERE, 'golden', 'bare-card.json'))));
const SCALES = [0.25, 0.5, 1];

/** Page side: the demo card without any piece (every layer removed), the table shown. The ONE definition of the probe. */
export function makeBareProbe() {
  const s = window.__store.getState();
  s.removeLayers(s.project.layers.map((l) => l.id));
  window.__store.getState().updateProject((d) => { d.finish = { ...d.finish, showSurface: true }; delete d.peels; }); // removing glued pieces leaves peel marks (from 20 Dec): a bare card has none
}

async function capturePage(spec) {
  const e = window.__engine, r = e.renderer, gl = r.kit.gl;
  await e.whenWarm();
  await e.whenIdle();
  const input = e.renderInput(e.project);
  // The finished picture, not a stand-in: the same question that a saved file asks (src/render/onItsWay.ts).
  const { drawAfresh, drawWhole, lacksOf } = await import('/src/render/onItsWay.ts');
  const ready = await drawWhole(() => r, () => { r.invalidate(); r.render(input, 1); }, { again: 5, limitMs: 120000 });
  if (ready.lacks.length) throw new Error(`GATE: the picture is not finished, still missing: ${ready.lacks.join(', ')}`);
  await e.whenIdle();
  drawAfresh(r);
  const hex = async (u8) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', u8)), (b) => b.toString(16).padStart(2, '0')).join('');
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
  const out = { layers: e.project.layers.length, renders: {}, exports: {}, env: window.__zk.env() };
  const jobs = [];
  for (const scale of spec.scales) {
    r.invalidate();
    const res = r.render(input, scale);
    const buf = readTex(res.texture, res.width, res.height);
    const rec = { scale, texW: res.width, texH: res.height };
    out.renders[`scale-${scale}`] = rec;
    jobs.push(hex(buf).then((h) => { rec.sha256Padded = h; }));
  }
  const px = r.renderToPixels(input, 1);
  const rec = { scale: 1, width: px.width, height: px.height };
  out.exports['default@1'] = rec;
  jobs.push(hex(px.data).then((h) => { rec.sha256 = h; }));
  if (lacksOf(r).length) throw new Error(`GATE: a stand-in was drawn during the capture, missing: ${lacksOf(r).join(', ')}`);
  await Promise.all(jobs);
  e.requestRender();
  return out;
}

async function captureOnce() {
  // settle: the GPU driver's code variants of the capture programs differ in the last float bit (tests/zoom/lib.mjs settleGpu): measure the steady one
  return withDemo({ width: 1920, height: 1200, dpr: 1, settle: true, setup: async (h) => {
    await h.page.evaluate(makeBareProbe);
    await waitRenderIdle(h.page, { quietMs: 500 });
  } }, async (h) => {
    const data = await h.page.evaluate(capturePage, { scales: SCALES });
    if (data.layers !== 0) throw new GateError(`the bare probe still has ${data.layers} layer(s)`);
    if (h.errors.length) log(`page errors: ${h.errors.slice(0, 3).join(' | ')}`);
    return data;
  });
}

const flat = (o) => {
  const m = new Map();
  for (const [k, v] of Object.entries(o.renders)) m.set(`render ${k}`, `${v.texW}x${v.texH} ${v.sha256Padded}`);
  for (const [k, v] of Object.entries(o.exports)) m.set(`export ${k}`, `${v.width}x${v.height} ${v.sha256}`);
  return m;
};

const mode = has('record') ? 'record' : has('check') ? 'check' : has('capture') ? 'capture' : null;
if (!mode) {
  console.log('usage: node tests/edgeao/bare-card.mjs --record | --check | --capture <file>');
  process.exit(2);
}
let code = 0;
if (mode === 'capture') {
  const f = String(flag('capture'));
  writeFileSync(f, JSON.stringify(await captureOnce(), null, 1));
  console.log(`bare card captured to ${f}`);
} else if (mode === 'record') {
  log('record: run 1 of 2');
  const a = await captureOnce();
  log('record: run 2 of 2 (a fresh browser: the hashes must be identical)');
  const b = await captureOnce();
  const fa = flat(a), fb = flat(b);
  const same = [...fa].every(([k, v]) => fb.get(k) === v) && fa.size === fb.size;
  if (!same) {
    console.log('FAIL bare record: the two runs differ, the baseline is NOT reproducible (nothing written)');
    code = 1;
  } else {
    mkdirSync(dirname(GOLDEN), { recursive: true });
    writeFileSync(GOLDEN, JSON.stringify({ recorded: new Date().toISOString().slice(0, 10), gpu: a.env.renderer, note: 'bare card (no piece, table shown), recorded BEFORE the edge shadow shader (lane E1); re-recorded by lane DET with the GPU settle burn-in (tests/zoom/lib.mjs settleGpu): the earlier file held the scale-1 render and the export in the transient driver code variant, this one holds the steady variant (bit-identical to the first-use variant)', ...a }, null, 1) + '\n');
    console.log(`PASS bare record: ${fa.size} hashes identical in two fresh runs -> ${GOLDEN}`);
  }
} else {
  if (!existsSync(GOLDEN)) {
    console.log(`FAIL bare check: no baseline at ${GOLDEN} (run --record first)`);
    process.exit(2);
  }
  const gold = JSON.parse(readFileSync(GOLDEN, 'utf8'));
  const cur = await captureOnce();
  if (gold.gpu && cur.env.renderer && gold.gpu !== cur.env.renderer) console.log(`WARN bare: the baseline was recorded on "${gold.gpu}", this run is on "${cur.env.renderer}": hashes can differ between GPUs`);
  const fg = flat(gold), fc = flat(cur);
  for (const [k, v] of fg) {
    const ok = fc.get(k) === v;
    console.log(`${ok ? 'PASS' : 'FAIL'} bare ${k}${ok ? '' : `  baseline ${v}  now ${fc.get(k)}`}`);
    if (!ok) code = 1;
  }
}
process.exitCode = code;
