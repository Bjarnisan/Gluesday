#!/usr/bin/env node
/**
 * Which pass flips? Renders the bare card once at scale 1 while recording the real arguments of OpticalCapture.run (scene
 * acc, uniforms, glow source), then calls run() again N times with exactly those arguments and nothing else in between,
 * hashing the 'lin' texture (level 0), the pyramid's U1 and the RGBA8 output after every call.
 *
 *   node tests/diag/lin-state.mjs [--runs 6] [--calls 8] [--sleep ms] [--readEach]
 *
 * With --readEach the three hashes are read back after EVERY call (a GPU stall between calls); without it all calls are queued
 * and read at the end (but then only the last state survives, so the output is hashed once per call via a copy).
 * Exit 1 when any page shows a change between two calls with identical inputs.
 */
import { flag, has, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const RUNS = Number(flag('runs', 6)), CALLS = Number(flag('calls', 8)), SLEEP = Number(flag('sleep', 0));

function makeBareProbe() {
  const s = window.__store.getState();
  s.removeLayers(s.project.layers.map((l) => l.id));
  window.__store.getState().updateProject((d) => { d.finish = { ...d.finish, showSurface: true }; });
}

async function pageSide(spec) {
  const e = window.__engine, r = e.renderer, gl = r.kit.gl;
  await e.whenWarm();
  await e.whenIdle();
  if (spec.sleep) await new Promise((res) => setTimeout(res, spec.sleep));
  const input = e.renderInput(e.project);
  const hex = async (u8) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', u8)), (b) => b.toString(16).padStart(2, '0')).join('');
  const readF = (tex, w, h, level = 0) => {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, level);
    const b = new Float32Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, b);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    return b;
  };
  const readU8 = (tex, w, h) => {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const b = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    return b;
  };
  if (spec.variant) {
    // a patched util program (the lin pass reads r.prog('render-capture-util')): what removes the state dependence?
    const cap = await import('/src/render/shaders/capture.ts');
    const fin = await import('/src/render/shaders/finish.ts');
    const rep = { square: 'vec3 toLin(vec3 c) { vec3 m = max(c, vec3(0.0)); return m * m; }', exp2log2: 'vec3 toLin(vec3 c) { return exp2(2.2 * log2(max(c, vec3(1e-30)))); }', sqrt: 'vec3 toLin(vec3 c) { vec3 m = max(c, vec3(0.0)); return m * sqrt(m); }' }[spec.variant];
    const src = cap.CAPTURE_UTIL_FS.replace('vec3 toLin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }', rep);
    if (src === cap.CAPTURE_UTIL_FS) throw new Error('variant: toLin not found');
    const prog = r.kit.program('diag-util-variant', fin.FULLSCREEN_VS, src);
    const orp = r.prog.bind(r);
    r.prog = (n) => (n === 'render-capture-util' ? prog : orp(n));
  }
  const o = r.optical();
  const orig = o.run.bind(o);
  let args = null;
  o.run = (s, out, u, glow) => { args = [s, out, u, glow]; return orig(s, out, u, glow); };
  r.invalidate();
  r.render(input, 1);
  o.run = orig;
  const [s, out, u, glow] = args;
  const snap = () => ({ lin: o.lin ? readF(o.lin.tex, o.lin.w, o.lin.h) : null, out: readU8(out.textures[0], s.w, s.h), u1: o.pyr ? readF(o.pyr.U[0].t.textures[0], o.pyr.U[0].w, o.pyr.U[0].h) : null });
  // GL call log of each iteration (method + scalar args + object ids), to diff the iteration that flips against the one before
  const glLog = []; let cur = null; const ids = new WeakMap(); let nid = 0;
  const idOf = (o) => { if (!ids.has(o)) ids.set(o, ++nid); return `#${ids.get(o)}`; };
  if (spec.gllog) for (const k of Object.getOwnPropertyNames(Object.getPrototypeOf(gl))) {
    if (typeof gl[k] !== 'function' || /^(get|is|check|read|create|delete)/.test(k)) continue;
    const f = gl[k].bind(gl);
    gl[k] = (...a) => { if (cur) cur.push(`${k}(${a.map((x) => (x && typeof x === 'object' && !ArrayBuffer.isView(x) ? idOf(x) : ArrayBuffer.isView(x) ? `arr${x.length}` : x)).join(',')})`); return f(...a); };
  }
  if (spec.freeze) { // lin and the glow chain are NOT recomputed after the first capture: only the final render-capture pass is drawn again
    const linObj = { tex: o.lin.tex, w: o.lin.w, h: o.lin.h }, u1 = o.pyr.U[0];
    o.linPass = () => linObj; o.glowChain = () => u1;
  }
  // canary programs of our own, drawn after every iteration on a fixed synthetic texture: does the state flip for them too?
  let canary = null;
  if (spec.canary) {
    const fin = await import('/src/render/shaders/finish.ts'); const com = await import('/src/render/shaders/common.ts');
    const PFS = `${com.HEADER}\nout vec4 o;\nuniform vec2 u_size;\nvoid main() { vec2 p = gl_FragCoord.xy / u_size; float v = 0.65 + 0.3 * sin(p.x * 91.7 + p.y * 37.3) * cos(p.y * 53.1 - p.x * 11.9) + 0.0007 * sin(gl_FragCoord.x * 1.37 + gl_FragCoord.y * 0.91); o = vec4(v, v * 0.97 + 0.02, v * 0.9 + 0.05, 1.0); }`;
    const mk = (body) => `${com.HEADER}\nout vec4 o;\nuniform sampler2D u_src;\n${com.COLOR}\nvoid main() { ivec2 p = ivec2(gl_FragCoord.xy) * 2; vec3 s = vec3(0.0); for (int i = 0; i < 4; i++) { vec3 c = texelFetch(u_src, p + ivec2(i & 1, i >> 1), 0).rgb; ${body} } o = vec4(min(s * 0.25, vec3(16.0)), 1.0); }`;
    const f16 = { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
    const W = 1792, H = 2432;
    const T = r.kit.target(W, H, [f16]), Lc = r.kit.target(W >> 1, H >> 1, [f16]);
    const P = r.kit.program('diag-cp', fin.FULLSCREEN_VS, PFS);
    T.bind(); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); P.use().f('u_size', W, H); r.kit.drawQuad();
    const Qs = { pow: r.kit.program('diag-cq1', fin.FULLSCREEN_VS, mk('s += toLin(c);')), sq: r.kit.program('diag-cq2', fin.FULLSCREEN_VS, mk('s += c * c;')) };
    canary = () => { const out = {}; for (const [k, Q] of Object.entries(Qs)) { Lc.bind(); gl.viewport(0, 0, W >> 1, H >> 1); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); Q.use().tex('u_src', T.textures[0]); r.kit.drawQuad(); out[k] = readF(Lc.textures[0], W >> 1, H >> 1); } return out; };
  }
  const canaryRows = [];
  let quadN = 0; const skip = new Set(spec.skip); const quadLog = [];
  if (spec.skip) { const dq = r.kit.drawQuad.bind(r.kit); r.kit.drawQuad = () => { quadN++; if (spec.skipActive) { quadLog.push(`${quadN}:${gl.getParameter(gl.CURRENT_PROGRAM) ? 'prog' : '-'}`); if (skip.has(quadN)) return; } dq(); }; }
  const snaps = [snap()];
  for (let k = 1; k < spec.calls; k++) {
    cur = spec.gllog ? [] : null; if (cur) glLog.push(cur);
    quadN = 0; spec.skipActive = true;
    if (spec.mode === 'full') { r.invalidate(); r.render(input, 1); } // the whole render: scene + capture + mipmap of out
    else if (spec.mode === 'mip') { orig(s, out, u, glow); gl.bindTexture(gl.TEXTURE_2D, out.textures[0]); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null); }
    else if (spec.mode === 'rewrite') { // acc colour copied out and back (same values), then the capture
      const fr = r.frames.find((x) => x.acc === s.acc);
      const tmp = r.colorRead(fr);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fr.acc.fbo); gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, tmp.fbo);
      gl.blitFramebuffer(0, 0, fr.w, fr.h, 0, 0, fr.w, fr.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tmp.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fr.acc.fbo); fr.acc.bindDrawBuffers([true, false]);
      gl.blitFramebuffer(0, 0, fr.w, fr.h, 0, 0, fr.w, fr.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      orig(s, out, u, glow);
    }
    else if (spec.mode === 'clear' || spec.mode === 'junkdraw') { // acc cleared (or junk-drawn) and restored from saved copies, then the capture
      const fr = r.frames.find((x) => x.acc === s.acc);
      if (!r.__sv) {
        const f16 = { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
        r.__sv = [r.kit.target(fr.w, fr.h, [f16]), r.kit.target(fr.w, fr.h, [f16])];
        const blit = (from, att, to) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from); gl.readBuffer(att); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to); gl.blitFramebuffer(0, 0, fr.w, fr.h, 0, 0, fr.w, fr.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); };
        blit(fr.acc.fbo, gl.COLOR_ATTACHMENT0, r.__sv[0].fbo); blit(fr.acc.fbo, gl.COLOR_ATTACHMENT1, r.__sv[1].fbo);
        r.__blit = blit;
      }
      gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
      fr.acc.bindDrawBuffers([true, true]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fr.acc.fbo);
      gl.clearBufferfv(gl.COLOR, 0, [0.1, 0.2, 0.3, 1]); gl.clearBufferfv(gl.COLOR, 1, [1, 0, 0, 1]);
      if (spec.mode === 'junkdraw') { fr.acc.bindDrawBuffers([true, false]); gl.viewport(0, 0, fr.w, fr.h); r.prog('render-height').use(); r.kit.drawQuad(); }
      // restore: colour then height (draw buffer = the one attachment being restored)
      for (const [src, att] of [[r.__sv[0].fbo, 0], [r.__sv[1].fbo, 1]]) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src); gl.readBuffer(gl.COLOR_ATTACHMENT0);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fr.acc.fbo); gl.drawBuffers([att === 0 ? gl.COLOR_ATTACHMENT0 : gl.NONE, att === 1 ? gl.COLOR_ATTACHMENT1 : gl.NONE]);
        gl.blitFramebuffer(0, 0, fr.w, fr.h, 0, 0, fr.w, fr.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      fr.acc.bindDrawBuffers([true, false]);
      orig(s, out, u, glow);
    }
    else if (spec.mode === 'scenecopy') { // the scene redrawn into acc, then the capture reads a BLITTED COPY of acc (not the rendered textures)
      const fr = r.frames.find((x) => x.acc === s.acc);
      if (!r.__cp) { const f16 = { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }; r.__cp = [r.kit.target(fr.w, fr.h, [f16]), r.kit.target(fr.w, fr.h, [f16])]; }
      r.invalidate();
      r.drawScene(input, { cx0: r.lastResult.rect[0], cy0: r.lastResult.rect[1], cx1: r.lastResult.rect[2], cy1: r.lastResult.rect[3], w: s.w, h: s.h, scale: 1, tileX: 0, tileY: 0, fullW: s.fullW, fullH: s.fullH }, fr);
      gl.disable(gl.SCISSOR_TEST);
      for (const [att, dst] of [[gl.COLOR_ATTACHMENT0, r.__cp[0]], [gl.COLOR_ATTACHMENT1, r.__cp[1]]]) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fr.acc.fbo); gl.readBuffer(att); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fbo);
        gl.blitFramebuffer(0, 0, fr.w, fr.h, 0, 0, fr.w, fr.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
      gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      orig({ ...s, acc: { textures: [r.__cp[0].textures[0], r.__cp[1].textures[0]] } }, out, u, glow);
    }
    else if (spec.mode === 'scene2') { // the scene drawn into ANOTHER frame (the captured acc is not rewritten), then the capture of the first
      if (!r.__f2) r.__f2 = r.makeFrame(s.w, s.h);
      r.drawScene(input, { cx0: r.lastResult.rect[0], cy0: r.lastResult.rect[1], cx1: r.lastResult.rect[2], cy1: r.lastResult.rect[3], w: s.w, h: s.h, scale: 1, tileX: 0, tileY: 0, fullW: s.fullW, fullH: s.fullH }, r.__f2);
      orig(s, out, u, glow);
    }
    else if (spec.mode === 'fullnomip') { // the whole render, but its generateMipmap of the out texture skipped
      if (!r.__nomip) { r.__nomip = true; const gm = gl.generateMipmap.bind(gl); gl.generateMipmap = (t) => { if (gl.getParameter(gl.TEXTURE_BINDING_2D) === out.textures[0]) return; gm(t); }; }
      r.invalidate(); r.render(input, 1);
    }
    else if (spec.mode === 'fullpin') { // the whole render with the uniforms object of the first capture pinned
      if (!r.__pinned) { r.__pinned = true; r.uniformsFor = () => u; }
      r.invalidate(); r.render(input, 1);
    }
    else if (spec.mode === 'scenemip') { r.invalidate(); r.drawScene(input, { cx0: r.lastResult.rect[0], cy0: r.lastResult.rect[1], cx1: r.lastResult.rect[2], cy1: r.lastResult.rect[3], w: s.w, h: s.h, scale: 1, tileX: 0, tileY: 0, fullW: s.fullW, fullH: s.fullH }, r.frames.find((x) => x.acc === s.acc)); orig(s, out, u, glow); gl.bindTexture(gl.TEXTURE_2D, out.textures[0]); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null); }
    else if (spec.mode === 'timed') { // 'scene' with the wall time of the scene draw and of the capture (each ended by a GPU fence via readPixels of 1 px)
      const px = new Uint8Array(4);
      const fin = () => { r.frames.find((x) => x.acc === s.acc).out.bind(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
      r.invalidate();
      const t0 = performance.now();
      r.drawScene(input, { cx0: r.lastResult.rect[0], cy0: r.lastResult.rect[1], cx1: r.lastResult.rect[2], cy1: r.lastResult.rect[3], w: s.w, h: s.h, scale: 1, tileX: 0, tileY: 0, fullW: s.fullW, fullH: s.fullH }, r.frames.find((x) => x.acc === s.acc));
      fin();
      const t1 = performance.now();
      orig(s, out, u, glow);
      fin();
      const t2 = performance.now();
      (r.__times ??= []).push(`scene ${Math.round(t1 - t0)}ms capture ${Math.round(t2 - t1)}ms`);
    }
    else if (spec.mode === 'scene') { r.invalidate(); r.drawScene(input, { cx0: r.lastResult.rect[0], cy0: r.lastResult.rect[1], cx1: r.lastResult.rect[2], cy1: r.lastResult.rect[3], w: s.w, h: s.h, scale: 1, tileX: 0, tileY: 0, fullW: s.fullW, fullH: s.fullH }, r.frames.find((x) => x.acc === s.acc)); orig(s, out, u, glow); }
    else orig(s, out, u, glow);
    cur = null;
    snaps.push(snap());
    if (canary) canaryRows.push(canary());
  }
  let logDiff = null;
  if (spec.gllog && glLog.length > 2) {
    const [a, b, c] = glLog; // iteration 1 (same as 0), iteration 2 (the flip), iteration 3
    const d = (x, y) => { const n = Math.max(x.length, y.length); const out = []; for (let i = 0; i < n && out.length < 12; i++) if (x[i] !== y[i]) out.push(`@${i}: ${x[i]} | ${y[i]}`); return { lenX: x.length, lenY: y.length, first: out }; };
    logDiff = { it1_vs_it2: d(a, b), it2_vs_it3: d(b, c) };
  }
  const rows = [];
  for (const sn of snaps) rows.push({ lin: sn.lin ? (await hex(new Uint8Array(sn.lin.buffer))).slice(0, 6) : '-', u1: sn.u1 ? (await hex(new Uint8Array(sn.u1.buffer))).slice(0, 6) : '-', out: (await hex(sn.out)).slice(0, 6) });
  // how big is a lin difference (float) between the first two distinct lin results
  let linDiff = null;
  for (let k = 1; k < snaps.length && !linDiff; k++) {
    if (rows[k].lin !== rows[0].lin) {
      let n = 0, max = 0, first = null;
      for (let i = 0; i < snaps[0].lin.length; i++) { const d = Math.abs(snaps[k].lin[i] - snaps[0].lin[i]); if (d > 0) { n++; if (d > max) max = d; if (!first) first = { texel: Math.floor(i / 4), ch: i % 4, a: snaps[0].lin[i], b: snaps[k].lin[i] }; } }
      linDiff = { call: k, floats: n, maxAbs: max, first, w: o.lin.w };
    }
  }
  // which of the two lin results is the correctly rounded one? (double precision reference from the acc texels the pass read)
  let refStats = null;
  const kd = rows.findIndex((x) => x.lin !== rows[0].lin);
  if (kd > 0) {
    const acc = readF(s.acc.textures[0], s.w, s.h);
    const half = (v) => { // round a double to the nearest binary16 value (normal range only)
      if (v === 0) return 0; const ex = Math.floor(Math.log2(Math.abs(v))); const q = 2 ** (ex - 10); return Math.round(v / q) * q;
    };
    const A = snaps[0].lin, B = snaps[kd].lin, w = o.lin.w, h = o.lin.h;
    let nA = 0, nB = 0, nNeither = 0, n = 0; const ex = [];
    for (let y = 0; y < h && n < 3000; y++) for (let x = 0; x < w && n < 3000; x++) for (let c = 0; c < 3; c++) {
      const i = (y * w + x) * 4 + c;
      if (A[i] === B[i]) continue;
      n++;
      let sum = 0;
      for (let t = 0; t < 4; t++) { const qx = x * 2 + (t & 1), qy = y * 2 + (t >> 1); sum += Math.pow(Math.max(acc[(qy * s.w + qx) * 4 + c], 0), 2.2); }
      const ref = Math.min(sum * 0.25, 16), rh = half(ref);
      if (rh === A[i]) nA++; else if (rh === B[i]) nB++; else nNeither++;
      if (ex.length < 4) ex.push({ x, y, c, ref, A: A[i], B: B[i] });
    }
    refStats = { examined: n, refRoundsToA: nA, refRoundsToB: nB, neither: nNeither, ex };
  }
  e.requestRender();
  const canaryHashes = []; for (const c of canaryRows) canaryHashes.push(`pow ${(await hex(new Uint8Array(c.pow.buffer))).slice(0, 5)} sq ${(await hex(new Uint8Array(c.sq.buffer))).slice(0, 5)}`);
  return { canaryHashes, quadLog: quadLog.slice(0, 30).join(' '), logDiff, times: r.__times, refStats, rows, linDiff, draws: o.lastDraws, glowAmt: u.glowAmt, glowIsOwn: glow === 'own', needsLin: u.needsLin, gather: u.gather, sharp: u.sharp };
}

let flips = 0;
for (let run = 0; run < RUNS; run++) {
  const d = await withDemo({ width: 1920, height: 1200, dpr: 1, setup: async (h) => {
    await h.page.evaluate(makeBareProbe);
    await waitRenderIdle(h.page, { quietMs: 500 });
  } }, (h) => h.page.evaluate(pageSide, { calls: CALLS, sleep: SLEEP, mode: String(flag('mode', 'run')), gllog: has('gllog'), canary: has('canary'), inval: has('inval'), freeze: has('freeze'), skip: flag('skip') && flag('skip') !== true ? String(flag('skip')).split(',').map(Number) : null, variant: flag('variant') && flag('variant') !== true ? String(flag('variant')) : null }));
  const sig = (k) => d.rows.map((x) => x[k]).join(' ');
  const changed = new Set(d.rows.map((x) => `${x.lin}${x.u1}${x.out}`)).size > 1;
  if (changed) flips++;
  log(`run ${run}${changed ? ' CHANGED' : ''}: lin ${sig('lin')} | u1 ${sig('u1')} | out ${sig('out')}${d.linDiff ? ` | lin diff ${JSON.stringify(d.linDiff)}` : ''}${d.refStats ? ` | REF ${JSON.stringify(d.refStats).slice(0, 150)}` : ''}${d.times ? ` | ${d.times.join(' ; ')}` : ''}${d.quadLog ? ` | quads ${d.quadLog}` : ''}${d.canaryHashes.length ? `\n   CANARY ${d.canaryHashes.join(' ; ')}` : ''}${d.logDiff ? `\n   GLDIFF ${JSON.stringify(d.logDiff, null, 1)}` : ''}${run === 0 ? ` | draws ${d.draws} glowAmt ${d.glowAmt} own ${d.glowIsOwn} needsLin ${d.needsLin} gather ${d.gather} sharp ${d.sharp}` : ''}`);
}
console.log(`${flips} of ${RUNS} fresh pages changed between calls with identical inputs`);
process.exitCode = flips ? 1 : 0;
