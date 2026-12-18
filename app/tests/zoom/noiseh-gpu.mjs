#!/usr/bin/env node
/**
 * noiseH on the GPU against its JS reference (lane N1; docs/ZOOM_TEXTURES.md 3.4, gates G12 and G17).
 *
 *   node tests/zoom/noiseh-gpu.mjs [--base http://localhost:5173] [--headed]
 *
 * Headless Edge, a private WebGL2 context with RGBA32F targets, the Vite dev server for the modules
 * (src/render/shaders/noiseH.ts, noiseHRef.ts, common.ts): nothing of the app is loaded and nothing is registered.
 * Checks: every chunk compiles alone, all together, and beside common.ts NOISE with the hash left out;
 * hash12 / hash22 / hash42 equal the JS reference bit for bit; vnH and the packed vnH4 equal the double-precision
 * vnH; bandFbm4 / bandFbm8 equal the scalar design core (height and analytic gradient) at five pixel sizes;
 * fibres2 equals fibres per layer; lineCov equals its JS port; sdDigit draws the ten seven-segment digits; specks
 * fade to their mean coverage; edgeFibres fades out below a pixel; the float32 phase error of the packed lattice
 * coordinate stays under 0.1 px at 700 mm and zoom 32 (G17, emulated in JS).
 * Exit code 0 when every check passes, 1 otherwise, 2 on a runner error.
 */
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = createRequire(join(APP, 'package.json'))('playwright-core');
const argv = process.argv.slice(2);
const baseArg = argv.indexOf('--base');
const BASE = (baseArg >= 0 ? argv[baseArg + 1] : 'http://localhost:5173').replace(/\/$/, '');

/** Runs in the blank page. Returns { checks: [{ name, ok, detail }] }. */
async function inPage() {
  const checks = [];
  const ok = (name, cond, detail) => checks.push({ name, ok: !!cond, detail });
  const H = await import('/src/render/shaders/noiseH.ts');
  const R = await import('/src/render/shaders/noiseHRef.ts');
  const C = await import('/src/render/shaders/common.ts');
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 4;
  const gl = canvas.getContext('webgl2', { antialias: false });
  if (!gl) throw new Error('no WebGL2 context');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float render targets (EXT_color_buffer_float)');
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const VS = '#version 300 es\nin vec2 a_unit; void main(){ gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }';
  const tex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  /** Compiles HEADER + lib + uniforms + body, draws it into a W x H RGBA32F target and returns the pixels. */
  const run = (body, lib, W, Hh, uni = {}) => {
    const fs = `${C.HEADER}\n${lib}\nuniform vec4 u_a; uniform vec4 u_b; uniform int u_mode; out vec4 o_c;\n${body}`;
    const v = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(v, VS);
    gl.compileShader(v);
    const f = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(f, fs);
    gl.compileShader(f);
    const p = gl.createProgram();
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.bindAttribLocation(p, 0, 'a_unit');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`link: ${gl.getShaderInfoLog(f) || ''}${gl.getProgramInfoLog(p) || ''}`);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, Hh, 0, gl.RGBA, gl.FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, W, Hh);
    gl.useProgram(p);
    if (uni.a) gl.uniform4fv(gl.getUniformLocation(p, 'u_a'), uni.a);
    if (uni.b) gl.uniform4fv(gl.getUniformLocation(p, 'u_b'), uni.b);
    gl.uniform1i(gl.getUniformLocation(p, 'u_mode'), uni.mode ?? 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    const px = new Float32Array(W * Hh * 4);
    gl.readPixels(0, 0, W, Hh, gl.RGBA, gl.FLOAT, px);
    const err = gl.getError();
    gl.deleteProgram(p);
    gl.deleteShader(v);
    gl.deleteShader(f);
    if (err) throw new Error(`GL error ${err}`);
    return px;
  };
  const maxDiff = (a, b) => {
    let m = 0;
    for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
    return m;
  };
  const chan = (a, k) => a.filter((_, i) => i % 4 === k);

  // ---- compile: every chunk alone, everything, and beside common NOISE without the duplicate hash
  const EMPTY = 'void main(){ o_c = vec4(0.5); }';
  for (const n of H.NOISE_H_ORDER) {
    try {
      run(EMPTY, H.noiseH([n]), 2, 2);
      ok(`compile ${n}`, true);
    } catch (e) {
      ok(`compile ${n}`, false, String(e.message).slice(0, 600));
    }
  }
  try {
    run(EMPTY, H.NOISE_H, 2, 2);
    ok('compile NOISE_H', true);
  } catch (e) {
    ok('compile NOISE_H', false, String(e.message).slice(0, 600));
  }
  try {
    run(EMPTY, C.COLOR + C.NOISE + C.VORONOI + H.noiseH(['bandFbm8', 'bandFbmL', 'fibres', 'edgeFibres', 'specks', 'vnH'], { hash: false }), 2, 2);
    ok('compile common NOISE + noiseH(hash: false)', true);
  } catch (e) {
    ok('compile common NOISE + noiseH(hash: false)', false, String(e.message).slice(0, 600));
  }

  // ---- hashes: bit for bit (cells far from the origin and negative)
  {
    const W = 64;
    const Hh = 48;
    const cellOf = 'vec2 cell = vec2(id - ivec2(32, 24)) * 37.0 + vec2(0.3, 0.7);';
    const A = run(`void main(){ ivec2 id = ivec2(gl_FragCoord.xy); ${cellOf} vec2 h2 = hash22(cell); o_c = vec4(hash12(cell), h2, hash42(cell).w); }`, H.NOISE_H, W, Hh);
    const B = run(`void main(){ ivec2 id = ivec2(gl_FragCoord.xy); ${cellOf} o_c = hash42(cell); }`, H.NOISE_H, W, Hh);
    const eA = new Float32Array(W * Hh * 4);
    const eB = new Float32Array(W * Hh * 4);
    for (let y = 0; y < Hh; y++) {
      for (let x = 0; x < W; x++) {
        const cx = (x - 32) * 37 + 0.3;
        const cy = (y - 24) * 37 + 0.7;
        const o = (y * W + x) * 4;
        const h2 = R.hash22(cx, cy);
        const h4 = R.hash42(cx, cy);
        eA.set([R.hash12(cx, cy), h2[0], h2[1], h4[3]], o);
        eB.set(h4, o);
      }
    }
    const dA = maxDiff(A, eA);
    const dB = maxDiff(B, eB);
    ok('hash12 / hash22 / hash42 equal the JS reference (max diff over 3072 cells)', dA <= 2e-7 && dB <= 2e-7, { dA, dB });
  }

  // ---- vnH and the packed vnH4
  {
    const W = 40;
    const Hh = 30;
    const at = (x, y) => [(x + 0.5) * 0.173 + 3.1, (y + 0.5) * 0.211 - 4.7];
    const lanes = (px, py) => [[px, py], [px + 10.3, py + 2.1], [px - 5.7, py + 7.7], [px * 1.3, py * 0.7]];
    const P = 'vec2 id = gl_FragCoord.xy - 0.5; vec2 p = (id + 0.5) * vec2(0.173, 0.211) + vec2(3.1, -4.7);';
    for (const mode of [0, 1, 2]) {
      const g = run(
        `void main(){ ${P} vec4 dx, dy; vec4 n = vnH4(vec4(p.x, p.x + 10.3, p.x - 5.7, p.x * 1.3), vec4(p.y, p.y + 2.1, p.y + 7.7, p.y * 0.7), dx, dy); o_c = u_mode == 0 ? n : (u_mode == 1 ? dx : dy); }`,
        H.NOISE_H, W, Hh, { mode },
      );
      const e = new Float32Array(W * Hh * 4);
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
        const [px, py] = at(x, y);
        lanes(px, py).forEach((l, k) => { e[(y * W + x) * 4 + k] = R.vnH(l[0], l[1])[mode]; });
      }
      const d = maxDiff(g, e);
      ok(`vnH4 lanes equal the JS vnH (${['value', 'd/dx', 'd/dy'][mode]})`, d < (mode === 0 ? 2e-5 : 2e-3), d);
    }
    const g = run(`void main(){ ${P} o_c = vec4(vnH(p), 0.0); }`, H.NOISE_H, W, Hh);
    const e = new Float32Array(W * Hh * 4);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) e.set([...R.vnH(...at(x, y)), 0], (y * W + x) * 4);
    ok('vnH equals the JS vnH', maxDiff(g, e) < 2e-3, maxDiff(g, e));
  }

  // ---- bandFbm4 / bandFbm8 against the scalar design core
  {
    const W = 48;
    const Hh = 32;
    for (const [fn, oct] of [['bandFbm4', 4], ['bandFbm8', 8], ['bandFbmL', 8]]) {
      for (const pix of [0.0008, 0.006, 0.03, 0.2, 0.4]) {
        const g = run(`void main(){ vec2 id = gl_FragCoord.xy - 0.5; vec2 p = (id + 0.5) * 0.0123 + vec2(41.3, 17.9); o_c = vec4(${fn}(p, 0.7, u_a.x, 0.64, 5.0), 0.0); }`, H.NOISE_H, W, Hh, { a: [pix, 0, 0, 0] });
        const e = new Float32Array(W * Hh * 4);
        let scale = 1e-9;
        for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
          const r = R.bandFbmRef((x + 0.5) * 0.0123 + 41.3, (y + 0.5) * 0.0123 + 17.9, 0.7, pix, 0.64, 5, oct);
          e.set([...r, 0], (y * W + x) * 4);
          scale = Math.max(scale, Math.abs(r[1]), Math.abs(r[2]));
        }
        const dh = maxDiff(chan(g, 0), chan(e, 0));
        const dg = Math.max(maxDiff(chan(g, 1), chan(e, 1)), maxDiff(chan(g, 2), chan(e, 2))) / scale;
        ok(`${fn} equals the scalar core at pix ${pix} mm (height ${dh.toExponential(1)}, gradient ${dg.toExponential(1)} of ${scale.toFixed(1)})`, dh < 3e-4 && dg < 2e-3, { dh, dg, scale });
      }
    }
  }

  // ---- fibres2 == fibres per layer; coverage range and mean
  {
    const W = 96;
    const Hh = 96;
    const LA = [0.15, 0.08, 0.012, 0.51];
    const LB = [0.6, 0.4, 0.03, 0.95];
    const single = (L, pix, seed) =>
      run(`void main(){ vec2 id = gl_FragCoord.xy - 0.5; vec2 q = (id + 0.5) * u_b.x + vec2(7.77, 3.33); o_c = vec4(fibres(q, u_a.x, u_a.y, u_a.z, u_a.w, u_b.x, u_b.y), 0.0); }`, H.NOISE_H, W, Hh, { a: L, b: [pix, seed, 0, 0] });
    const pair = (pix, mode) =>
      run(`void main(){ vec2 id = gl_FragCoord.xy - 0.5; vec2 q = (id + 0.5) * u_b.x + vec2(7.77, 3.33); vec3 fa, fb; fibres2(q, vec4(0.15, 0.08, 0.012, 0.51), vec4(0.6, 0.4, 0.03, 0.95), vec2(0.0, 4.0), u_b.x, fa, fb); o_c = u_mode == 0 ? vec4(fa, 0.0) : vec4(fb, 0.0); }`, H.NOISE_H, W, Hh, { b: [pix, 0, 0, 0], mode });
    for (const pix of [0.002, 0.01]) {
      const a1 = single(LA, pix, 0);
      const b1 = single(LB, pix, 4);
      const dA = maxDiff(a1, pair(pix, 0));
      const dB = maxDiff(b1, pair(pix, 1));
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < a1.length; i += 4) {
        lo = Math.min(lo, a1[i], b1[i]);
        hi = Math.max(hi, a1[i], b1[i]);
      }
      ok(`fibres2 equals fibres per layer at pix ${pix} mm, coverage in [0, 1]`, dA === 0 && dB === 0 && lo >= 0 && hi <= 1.000001, { dA, dB, lo, hi });
    }
  }

  // ---- lineCov, sdDigit, specks, edgeFibres
  {
    for (const pix of [0.002, 0.05, 0.3]) {
      const W = 64;
      const Hh = 8;
      const g = run(`void main(){ vec2 id = gl_FragCoord.xy - 0.5; float x = (id.x + id.y * 64.0) * 0.0173 - 3.0; o_c = vec4(lineCov(x, 1.0, 0.3, u_a.x), 0.0, 0.0, 0.0); }`, H.NOISE_H, W, Hh, { a: [pix, 0, 0, 0] });
      const e = new Float32Array(W * Hh * 4);
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) e[(y * W + x) * 4] = R.lineCovRef((x + y * 64) * 0.0173 - 3.0, 1.0, 0.3, pix);
      ok(`lineCov equals the JS port at pix ${pix} mm`, maxDiff(g, e) < 5e-5, maxDiff(g, e));
    }
    const SEG = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
    const W = 10;
    const Hh = 7;
    const g = run(
      `void main(){ ivec2 id = ivec2(gl_FragCoord.xy); float hh = 2.0, hw = 1.0; vec2 m[7] = vec2[7](vec2(0.0, hh), vec2(hw, 0.5 * hh), vec2(hw, -0.5 * hh), vec2(0.0, -hh), vec2(-hw, -0.5 * hh), vec2(-hw, 0.5 * hh), vec2(0.0, 0.0)); o_c = vec4(sdDigit(m[id.y], id.x, 2.0, 0.4), 0.0, 0.0, 0.0); }`,
      H.NOISE_H, W, Hh,
    );
    const bad = [];
    for (let n = 0; n < 10; n++) for (let s = 0; s < 7; s++) {
      const d = g[(s * W + n) * 4];
      const lit = (SEG[n] >> s) & 1;
      if (lit ? d > -0.19 : d < 0) bad.push({ digit: n, segment: 'abcdefg'[s], d, lit });
    }
    ok('sdDigit lights exactly the segments of the ten digits (segment midpoints inside / outside)', bad.length === 0, bad.slice(0, 5));
    const fade = (pix) => run(`void main(){ vec2 id = gl_FragCoord.xy - 0.5; vec2 q = (id + 0.5) * u_a.x + vec2(5.5, 9.1); o_c = vec4(specks(q, 0.5, 4.0, 0.08, u_a.x, 2.0), 0.0, 0.0, 1.0); }`, H.NOISE_H, 128, 128, { a: [pix, 0, 0, 0] });
    // density 4 per mm^2 in cells of 0.5 mm: one fleck per cell; mean coverage = pi E[r^2] / C^2 with E[r^2] = 0.4908 r^2
    const expectMean = Math.min(1, 4 * 0.25) * 1.5419 * 0.0064 / 0.25;
    const meanDev = maxDiff(chan(fade(0.25), 0), chan(fade(0.25), 0).map(() => expectMean));
    ok(`specks at 2 px per cell are exactly the mean coverage ${expectMean.toFixed(4)}`, meanDev < 1e-6, meanDev);
    const sharp = fade(0.01);
    let mx = 0;
    for (let i = 0; i < sharp.length; i += 4) mx = Math.max(mx, sharp[i]);
    ok('specks at 0.01 mm per pixel: discs, coverage in [0, 1]', mx > 0.5 && mx <= 1.0001, { max: mx });
    const hair = (pix) => run(`void main(){ vec2 id = gl_FragCoord.xy - 0.5; vec2 sd = vec2((id.x + 0.5) * u_a.x + 3.3, (id.y + 0.5) * u_a.x); o_c = vec4(edgeFibres(sd, 0.2, 0.6, 0.09, 0.3, 0.018, 0.8, u_a.x, 1.0), 0.0, 0.0, 1.0); }`, H.NOISE_H, 128, 128, { a: [pix, 0, 0, 0] });
    const h1 = hair(0.002);
    const h2 = hair(0.1);
    let hm = 0;
    for (let i = 0; i < h1.length; i += 4) hm = Math.max(hm, h1[i]);
    ok('edgeFibres draws hairs at 0.002 mm per pixel (coverage reaches 1 or close) and fades to nothing at 0.1 mm per pixel', hm > 0.5 && hm <= 1.0001 && Math.max(...chan(h2, 0)) === 0, { max: hm });
  }

  // ---- float precision (G17): float32 packed coordinate against double
  {
    const pixMm = 25.4 / 300 / 64;
    let worst = 0;
    for (const [px, py] of [[700.123, 399.777], [300.317, 212.903], [-512.4, 701.2]]) {
      for (let k = 0; k < 8; k++) {
        const [cs, sn] = H.noiseHRot(k);
        worst = Math.max(worst, R.phaseErrorPx(px, py, 0.7 / 2 ** k, pixMm, cs, sn, k * 17.3 + 5));
      }
    }
    ok(`float32 lattice phase error at zoom 32, dpr 2, 700 mm: ${worst.toFixed(3)} px (limit 0.1)`, worst < 0.1, worst);
  }
  return { checks };
}

let code = 0;
const browser = await chromium.launch({ channel: 'msedge', headless: !argv.includes('--headed'), args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 300 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('[pageerror]', String(e.message).slice(0, 400)));
  await page.route(`${BASE}/__noiseh.html`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>noiseh</title><body></body>' }));
  await page.goto(`${BASE}/__noiseh.html`, { waitUntil: 'load', timeout: 60000 });
  const { checks } = await page.evaluate(inPage);
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.name}${!c.ok && c.detail !== undefined ? ` ${JSON.stringify(c.detail)}` : ''}`);
  const failed = checks.filter((c) => !c.ok).length;
  console.log(failed ? `${failed} of ${checks.length} checks FAILED` : `all ${checks.length} checks passed`);
  code = failed ? 1 : 0;
} catch (e) {
  console.error(String(e?.stack ?? e));
  code = 2;
} finally {
  await browser.close();
}
process.exit(code);
