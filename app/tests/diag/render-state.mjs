#!/usr/bin/env node
/**
 * Render-state determinism repro: does "the same project renders the same bytes regardless of what was rendered before"?
 *
 *   node tests/diag/render-state.mjs [--orders "1;0.5,1;0.25,0.5,1;0.25,0.354,0.5,1"] [--runs 10] [--export] [--dump <dir>]
 *
 * For every order (semicolon separated lists of render scales) and every run (a fresh browser + page: the bare-card probe of
 * tests/edgeao/bare-card.mjs, nothing but the card and the table) it renders each scale of the order with Renderer.invalidate()
 * before it (as the identity probes do), hashes the padded `out` texture of the LAST render of the order (always scale 1 here) and,
 * with --export, the renderToPixels(scale 1) bytes after it. The output lists the hash of each run, grouped, so "which orders give
 * which hash" reads off directly; with --dump <dir> the last texture of every run is written as raw RGBA and the pixel diff of
 * every distinct state against the first state is printed (count, max LSB, first coordinates).
 *
 * Exit 0 when every order gives ONE hash over all its runs AND all orders agree, else 1.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { flag, has, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

/** The bare-card probe (a copy of makeBareProbe of tests/edgeao/bare-card.mjs, which cannot be imported: it runs its CLI on load). */
function makeBareProbe() {
  const s = window.__store.getState();
  s.removeLayers(s.project.layers.map((l) => l.id));
  window.__store.getState().updateProject((d) => { d.finish = { ...d.finish, showSurface: true }; });
}

const ORDERS = String(flag('orders', '1;0.5,1;0.25,0.5,1;0.25,0.354,0.5,1')).split(';').map((s) => s.split(',').map(Number));
const RUNS = Number(flag('runs', 10));
const DUMP = flag('dump') && flag('dump') !== true ? resolve(String(flag('dump'))) : null;
const WITH_EXPORT = has('export');

async function pageSide(spec) {
  const e = window.__engine, r = e.renderer, gl = r.kit.gl;
  await e.whenWarm();
  await e.whenIdle();
  const input = e.renderInput(e.project);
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
  if (spec.warm && spec.warm.length) {
    // warm-up renders (not measured), a GPU fence and a pause, then the measured order
    for (const sc of spec.warm) { r.invalidate(); r.render(input, sc); }
    if (spec.warmExport) r.renderToPixels(input, 1);
    await r.kit.gpuIdle();
    if (spec.warmSleep) await new Promise((res) => setTimeout(res, spec.warmSleep));
    e.requestRender();
    await e.whenIdle();
  }
  if (spec.sleep) await new Promise((res) => setTimeout(res, spec.sleep));
  // every GL call happens before the first await (the engine's own frame loop cannot run in between)
  let last = null, lastW = 0, lastH = 0;
  const bufs = [];
  const uLog = [];
  if (spec.inter) {
    const o0 = r.optical();
    const orig = o0.run.bind(o0);
    o0.run = (s, out, u, glow) => { uLog.push(JSON.stringify({ seed: s.seed, w: s.w, h: s.h, tx: s.tileX, ty: s.tileY, fw: s.fullW, fh: s.fullH, glow: glow && glow.tex ? 'tex' : glow, u }, (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v))); return orig(s, out, u, glow); };
  }
  for (const scale of spec.order) {
    if (spec.gap) await new Promise((res) => setTimeout(res, spec.gap));
    r.invalidate();
    const res = r.render(input, scale);
    last = readTex(res.texture, res.width, res.height);
    lastW = res.width; lastH = res.height;
    const rec = { scale, buf: last };
    if (spec.inter) {
      // the frame's intermediate targets (what the scene pass left in acc, what the capture left in hread), read back as float
      const f = r.frames[r.frames.length - 1];
      const rf = (tex, w, h) => {
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        const b = new Float32Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, b);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.deleteFramebuffer(fb);
        return new Uint8Array(b.buffer);
      };
      const o = r.opticalStage;
      rec.inter = { acc0: rf(f.acc.textures[0], f.w, f.h), acc1: rf(f.acc.textures[1], f.w, f.h), hread: rf(f.hread.textures[0], f.w, f.h) };
      if (o.grain) rec.inter.grain = rf(o.grain, 256, 256);
      if (o.lut) rec.inter.lut = rf(o.lut.tex, o.lut.w ?? 1024, 1);
      if (o.lin) rec.inter.lin = rf(o.lin.tex, o.lin.w, o.lin.h);
      rec.meta = { grain: !!o.grain, lut: o.lut ? o.lut.key.slice(0, 40) : null, lin: !!o.lin, draws: o.lastDraws, uhash: (uLog.length ? uLog[uLog.length - 1].length : 0) };
      rec.uJson = uLog[uLog.length - 1];
    }
    bufs.push(rec);
  }
  const expPx = spec.withExport ? r.renderToPixels(input, 1) : null;
  const per = [];
  for (const b of bufs) {
    const p = { scale: b.scale, hash: await hex(b.buf) };
    if (b.inter) { p.inter = ''; for (const [k, v] of Object.entries(b.inter)) p.inter += `${k} ${(await hex(v)).slice(0, 5)} `; p.inter += JSON.stringify(b.meta); }
    p.u = b.uJson ?? null;
    per.push(p);
  }
  const exp = expPx ? await hex(expPx.data) : null;
  let b64 = null;
  if (spec.dump) { let s = ''; for (let i = 0; i < last.length; i += 0x8000) s += String.fromCharCode.apply(null, last.subarray(i, i + 0x8000)); b64 = btoa(s); }
  e.requestRender();
  return { per, w: lastW, h: lastH, exp, b64, env: window.__zk.env(), uLog };
}

const results = [];
for (const order of ORDERS) {
  for (let run = 0; run < RUNS; run++) {
    const d = await withDemo({ width: 1920, height: 1200, dpr: 1, setup: async (h) => {
      await h.page.evaluate(makeBareProbe);
      await waitRenderIdle(h.page, { quietMs: 500 });
    } }, (h) => h.page.evaluate(pageSide, { order, withExport: WITH_EXPORT, dump: !!DUMP, inter: has('inter'), sleep: Number(flag('sleep', 0)), gap: Number(flag('gap', 0)), warm: flag('warm') && flag('warm') !== true ? String(flag('warm')).split(',').map(Number) : null, warmSleep: Number(flag('warmSleep', 0)), warmExport: has('warmExport') }));
    if (has('inter') && d.uLog.length > 1) {
      const first = d.uLog[0];
      d.uLog.forEach((s, k) => { if (s !== first) { const a = JSON.parse(first), b = JSON.parse(s); const keys = Object.keys(a.u).filter((q) => JSON.stringify(a.u[q]) !== JSON.stringify(b.u[q])); log(`  u of call ${k} differs from call 0 in: ${keys.join(',') || '(non-u: ' + JSON.stringify({ ...b, u: 0 }) + ')'} ${keys.map((q) => `${q}: ${JSON.stringify(a.u[q])} -> ${JSON.stringify(b.u[q])}`).join(' ; ')}`); } });
    }
    results.push({ order: order.join(','), run, last: d.per[d.per.length - 1].hash, per: d.per.map((p) => `${p.scale}:${p.hash.slice(0, 8)}`).join(' '), exp: d.exp, w: d.w, h: d.h, b64: d.b64 });
    log(`order ${order.join(',')} run ${run}: ${d.per.map((p) => `${p.scale}:${p.hash.slice(0, 6)}${p.inter ? ` [${p.inter}]` : ''}`).join(' ')}${d.exp ? ` export ${d.exp.slice(0, 6)}` : ''}`);
  }
}

const states = new Map();
for (const r of results) { const k = `${r.last}|${r.exp ?? ''}`; if (!states.has(k)) states.set(k, { key: k, last: r.last, exp: r.exp, runs: [], b64: r.b64, w: r.w, h: r.h }); states.get(k).runs.push(`${r.order}#${r.run}`); }
console.log(`\n${states.size} distinct state(s) over ${results.length} fresh pages`);
let i = 0;
for (const s of states.values()) {
  console.log(`state ${i++}: last ${s.last.slice(0, 16)}${s.exp ? ` export ${s.exp.slice(0, 16)}` : ''}  x${s.runs.length}: ${s.runs.join(' ')}`);
}
if (DUMP && states.size > 1) {
  mkdirSync(DUMP, { recursive: true });
  const all = [...states.values()].map((s) => ({ ...s, buf: Buffer.from(s.b64, 'base64') }));
  all.forEach((s, k) => writeFileSync(join(DUMP, `state${k}.rgba`), s.buf));
  const ref = all[0];
  for (let k = 1; k < all.length; k++) {
    const b = all[k].buf; let n = 0, max = 0; const first = [];
    for (let p = 0; p < b.length; p += 4) {
      let m = 0; for (let c = 0; c < 4; c++) m = Math.max(m, Math.abs(b[p + c] - ref.buf[p + c]));
      if (m) { n++; if (m > max) max = m; if (first.length < 12) first.push(`(${(p / 4) % ref.w},${Math.floor(p / 4 / ref.w)}) ${ref.buf.subarray(p, p + 3).join(',')}->${b.subarray(p, p + 3).join(',')}`); }
    }
    console.log(`state ${k} vs state 0: ${n} differing px, max ${max} LSB; first: ${first.join(' | ')}`);
  }
}
const orderHashes = new Map();
for (const r of results) { if (!orderHashes.has(r.order)) orderHashes.set(r.order, new Set()); orderHashes.get(r.order).add(`${r.last}|${r.exp ?? ''}`); }
for (const [o, set] of orderHashes) console.log(`order ${o}: ${set.size} distinct`);
process.exitCode = states.size === 1 ? 0 : 1;
