#!/usr/bin/env node
/**
 * The detail pass (lane N4, docs/ZOOM_TEXTURES.md 3.3 / 3.6, amendments Z1 to Z4, Z12) in a private WebGL2 context.
 *
 *   node tests/zoom/detail-harness.mjs [--compile] [--calibrate] [--gpu] [--sheets] [--out DIR] [--papers a,b] [--base URL] [--runs 6]
 *
 * With no mode flag: compile + calibrate + gpu + sheets. Headless Edge (ANGLE / D3D11), the Vite dev server for the modules.
 *   --compile    cold compile + link median of >= 5 nonce-busted compiles of both programs (gates since Z17: render-detail <= 250 ms,
 *                render-detail-card <= 420 ms)
 *   --calibrate  measures the mean coverage of every fibre shape, the tooth noise SD and the speck mean on the GPU and compares them
 *                with the tables of src/render/detailParams.ts (the multiplier must average to 1: no brightness pop)
 *   --gpu        gating (draw count 0 at S <= 1.06), mean preservation per paper and scale, determinism, no seam between tiles,
 *                no detail beyond the true cut edge of a torn / scissored card at zoom 8 (G21) and of a piece, hairs only
 *                outside, draw cost at 1.3 and 4.5 Mpx (<= 1.0 / <= 2.5 ms)
 *   --mutate-piece "from=>to@@from=>to" / --mutate-card "..."   test only: run with an in-memory broken copy of the shader (shows a gate go red)
 *   --sheets     loads the demo (the app renders the BASE paper at zoom 1, 2, 4, 8, 16 through __zk.exportRegion-style tiles), draws the
 *                detail multiplier in a private context with the same geometry, composites out = rgb + base * a offline (the capture
 *                chain is not re-run: an approximation), measures E_fine continuity (G3: E(z)/E(1) in 0.6..1.7 at zoom 2, 4, 8; bare
 *                paper E_fine at zoom 8 >= 0.35) and writes contact sheets: REAL macro photograph next to RENDERED crops of the
 *                same physical size. Every image is named REAL or RENDERED in its file name.
 * Exit 0 when every gate passes, 1 on a failed gate, 2 on a runner error.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eFine, encodePng, luma, resize, sheet } from './img.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const ROOT = resolve(APP, '..');
const { chromium } = createRequire(join(APP, 'package.json'))('playwright-core');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true) : d; };
const has = (n) => argv.includes(`--${n}`);
const BASE = String(opt('base', 'http://localhost:5173')).replace(/\/$/, '');
const OUT = resolve(String(opt('out', join(tmpdir(), 'gluesday-detail'))));
mkdirSync(OUT, { recursive: true });
const anyMode = ['compile', 'calibrate', 'gpu', 'sheets'].some(has);
const want = (m) => has(m) || !anyMode;
const PAPERS = String(opt('papers', 'printer,cardstock,construction,kraft,newspaper,magazine,glossy-photo,matte-photo,tissue,watercolor,foil,parchment')).split(',');
const RUNS = Math.max(5, Number(opt('runs', 6)));
const BROWSER_ARGS = ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'];

const rows = [];
let fails = 0;
const log = (...a) => console.log(...a);
const gate = (id, name, pass, detail) => {
  rows.push({ id, name, pass, detail });
  if (!pass) fails++;
  log(`${pass ? 'PASS' : 'FAIL'}  ${id}  ${name}${detail === undefined ? '' : `  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
};
const info = (name, v) => log(`      ${name}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);

// ------------------------------------------------------------------------------------------------ page kit
/** Installed into the page (window.__dkInit): everything GL lives here. Runs in the browser; no outer scope. */
async function detailKit() {
  const [C, D, P, H, RND] = await Promise.all([
    import('/src/render/shaders/common.ts'),
    import('/src/render/shaders/detail.ts'),
    import('/src/render/detailParams.ts'),
    import('/src/render/shaders/noiseH.ts'),
    import('/src/util/random.ts'),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('no WebGL2');
  const floatTargets = !!gl.getExtension('EXT_color_buffer_float');
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const compile = (vs, fs) => {
    const v = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(v, vs);
    gl.compileShader(v);
    const f = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(f, fs);
    gl.compileShader(f);
    const p = gl.createProgram();
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.bindAttribLocation(p, 0, 'a_unit');
    gl.linkProgram(p);
    const ok = gl.getProgramParameter(p, gl.LINK_STATUS);
    const log = `${gl.getShaderInfoLog(v) || ''}${gl.getShaderInfoLog(f) || ''}${gl.getProgramInfoLog(p) || ''}`;
    gl.deleteShader(v);
    gl.deleteShader(f);
    if (!ok) { gl.deleteProgram(p); throw new Error(`link failed: ${log.slice(0, 1500)}`); }
    return p;
  };
  const progs = new Map();
  const prog = (key, vs, fs) => { let p = progs.get(key); if (!p) { p = { p: compile(vs, fs), loc: new Map() }; progs.set(key, p); } return p; };
  const setU = (pr, name, v) => {
    let l = pr.loc.get(name);
    if (l === undefined) { l = gl.getUniformLocation(pr.p, name); pr.loc.set(name, l); }
    if (l === null) return;
    if (typeof v === 'number') gl.uniform1f(l, v);
    else if (v.i !== undefined) gl.uniform1i(l, v.i);
    else if (v.length === 1) gl.uniform1f(l, v[0]);
    else if (v.length === 2) gl.uniform2fv(l, v);
    else if (v.length === 3) gl.uniform3fv(l, v);
    else if (v.length === 4) gl.uniform4fv(l, v);
    else if (v.length === 9) gl.uniformMatrix3fv(l, false, v);
  };

  // ---- the app's noise texture (resources.ts createNoiseTexture: mulberry32(0x5eed1234), 256^2 RGBA8, REPEAT, LINEAR)
  const noiseTex = (() => {
    const rnd = RND.mulberry32(0x5eed1234);
    const data = new Uint8Array(256 * 256 * 4);
    for (let i = 0; i < data.length; i++) data[i] = Math.floor(rnd() * 256);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  })();

  // ---- float target
  let tgt = null;
  const target = (w, h, fmt = 'RGBA16F') => {
    if (tgt && tgt.w === w && tgt.h === h && tgt.fmt === fmt) return tgt;
    if (tgt) { gl.deleteTexture(tgt.tex); gl.deleteFramebuffer(tgt.fbo); }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl[fmt], w, h, 0, gl.RGBA, fmt === 'RGBA8' ? gl.UNSIGNED_BYTE : gl.FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    tgt = { tex, fbo, w, h, fmt };
    return tgt;
  };
  const read = (w, h) => { const out = new Float32Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, out); return out; };
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

  // ---- geometry shared by every draw: a target of w x h px showing canvas px [x0, x0 + w/S] x [y0, y0 + h/S]
  const viewMat = (S, x0, y0, w, h) => { const sx = (2 * S) / w, sy = (2 * S) / h; return [sx, 0, 0, 0, sy, 0, -1 - x0 * sx, -1 - y0 * sy, 1]; };
  const TOOL = { scissors: 0, knife: 1, torn: 2, burned: 3, folded: 4, pinking: 5, deckle: 6, laser: 7, clean: 8 };
  const PXMM = 300 / 25.4;

  let detailFsPiece = D.DETAIL_FS;
  let detailFsCard = D.DETAIL_CARD_FS;
  /**
   * Test only (--mutate-piece / --mutate-card "from=>to@@from=>to"): replaces text in an IN-MEMORY copy of a shader source, so that a gate can be
   * shown to go red on a deliberately broken shader without touching the repository. Throws when a pattern is not in the source.
   */
  const mutate = (which, pairs) => {
    let s = which === 'piece' ? detailFsPiece : detailFsCard;
    for (const [a, b] of pairs) {
      if (!s.includes(a)) throw new Error(`mutate: "${a}" not found in the ${which} source`);
      s = s.split(a).join(b);
    }
    if (which === 'piece') detailFsPiece = s; else detailFsCard = s;
    progs.delete(which);
  };

  /**
   * Draws the detail pass into the float target and returns the pixels (rgb = hair, a = multiplier; target cleared to the neutral
   * (0, 0, 0, 1); blending off: the shader output itself) unless o.blend (the cost runs). o = { variant, paper, S, x0, y0, w, h, tool,
   * hairs, strength, slope, seedOff, W, H, pxPerMm, params?, blend, repeat, noRead, fs? }.
   */
  const drawDetail = (o) => {
    const W = o.W ?? 1500, Hh = o.H ?? 2100, pxPerMm = o.pxPerMm ?? PXMM;
    const tool = o.tool ?? 'clean';
    const dp = o.params ?? P.detailParamsFor({ paperId: o.paper, strength: o.strength ?? 1 });
    const u = P.detailUniformValues(dp, { scale: o.S, pxPerMm, slope: o.slope ?? [0.35, 0.3], tool: o.hairs === false ? 'clean' : tool, seedOff: o.seedOff ?? [123.4, 456.7] });
    const card = o.variant !== 'piece';
    const pr = prog(card ? 'card' : 'piece', D.DETAIL_VS, o.fs ?? (card ? detailFsCard : detailFsPiece));
    const T = target(o.w, o.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
    gl.viewport(0, 0, o.w, o.h);
    gl.disable(gl.BLEND);
    if (o.blend) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.SRC_ALPHA, gl.ZERO, gl.ONE); }
    gl.clearColor(o.clear?.[0] ?? 0, o.clear?.[1] ?? 0, o.clear?.[2] ?? 0, o.clear?.[3] ?? 1);
    if (!o.noClear) gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(pr.p);
    setU(pr, 'u_view', viewMat(o.S, o.x0, o.y0, o.w, o.h));
    for (const [k, v] of Object.entries(u)) setU(pr, k, v);
    setU(pr, 'u_pxPerMm', pxPerMm);
    setU(pr, 'u_scale', o.S);
    setU(pr, 'u_pieceRotV', [1, 0, 0, 1]);
    setU(pr, 'u_grainV', W >= Hh ? [1, 0] : [0, 1]);
    if (card) {
      setU(pr, 'u_piece', [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      setU(pr, 'u_pieceScale', 1);
      setU(pr, 'u_texSize', [W, Hh]);
      setU(pr, 'u_quadMin', [o.x0, o.y0]);
      setU(pr, 'u_quadMax', [o.x0 + o.w / o.S, o.y0 + o.h / o.S]);
      setU(pr, 'u_clip', [W, Hh, o.table === false ? 0 : 1, TOOL[tool] ?? 8]);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      setU(pr, 'u_noise', { i: 1 });
    } else {
      const pc = o.piece; // { tex, texW, texH, ox, oy, scale }
      const sc = pc.scale ?? 1;
      setU(pr, 'u_piece', [sc, 0, 0, 0, sc, 0, pc.ox, pc.oy, 1]);
      setU(pr, 'u_pieceScale', sc);
      setU(pr, 'u_texSize', [pc.texW, pc.texH]);
      const t0 = [(o.x0 - pc.ox) / sc, (o.y0 - pc.oy) / sc];
      setU(pr, 'u_quadMin', t0);
      setU(pr, 'u_quadMax', [t0[0] + o.w / o.S / sc, t0[1] + o.h / o.S / sc]);
      setU(pr, 'u_clip', [pc.cardW ?? 0, pc.cardH ?? 0, pc.cardW ? 1 : 0, 8]);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, pc.tex);
      setU(pr, 'u_fields', { i: 2 });
    }
    const reps = o.repeat ?? 1;
    for (let i = 0; i < reps; i++) gl.drawArrays(gl.TRIANGLES, 0, 6);
    if (o.noRead) return null;
    return read(o.w, o.h);
  };

  /** A rectangle piece as a fields texture (R = signed distance in texels, + inside; 16F, clamp, linear), margin m texels. */
  const rectPiece = (pw, ph, m, ox, oy) => {
    const tw = pw + 2 * m, th = ph + 2 * m;
    const data = new Float32Array(tw * th * 4);
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      const qx = Math.abs(x + 0.5 - tw / 2) - pw / 2, qy = Math.abs(y + 0.5 - th / 2) - ph / 2;
      const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
      const o = (y * tw + x) * 4;
      data[o] = -d; data[o + 3] = 1;
    }
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, tw, th, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { tex, texW: tw, texH: th, ox, oy, scale: 1, pw, ph, m };
  };

  /** The card's own signed distance (mm) at every pixel of the same geometry: the card path's cardSdfAt text, independent program. */
  const probeFs = `${C.HEADER}${C.NOISE}
in vec2 v_canvas; layout(location=0) out vec4 o_color;
uniform float u_pxPerMm; uniform vec4 u_clip;
${D.cardSdfChunk()}
void main() { o_color = vec4(cardSdfAt(v_canvas, u_clip.xy, int(u_clip.w + 0.5), u_clip.z > 0.5), 0.0, 0.0, 1.0); }`;
  const probeE = (o) => {
    const W = o.W ?? 1500, Hh = o.H ?? 2100;
    const pr = prog('probe', D.DETAIL_VS, probeFs);
    const T = target(o.w, o.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
    gl.viewport(0, 0, o.w, o.h);
    gl.disable(gl.BLEND);
    gl.useProgram(pr.p);
    setU(pr, 'u_view', viewMat(o.S, o.x0, o.y0, o.w, o.h));
    setU(pr, 'u_pxPerMm', o.pxPerMm ?? PXMM);
    setU(pr, 'u_piece', [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    setU(pr, 'u_texSize', [W, Hh]);
    setU(pr, 'u_quadMin', [o.x0, o.y0]);
    setU(pr, 'u_quadMax', [o.x0 + o.w / o.S, o.y0 + o.h / o.S]);
    setU(pr, 'u_clip', [W, Hh, 1, TOOL[o.tool] ?? 8]);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    setU(pr, 'u_noise', { i: 1 });
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    const px = read(o.w, o.h);
    const e = new Float32Array(o.w * o.h);
    for (let i = 0; i < e.length; i++) e[i] = px[i * 4];
    return e;
  };

  /** Mean / std of the shader multiplier m = a^2.2 over a pixel list, plus peak. */
  const stats = (px, w, h, win) => {
    const x0 = win?.[0] ?? 0, y0 = win?.[1] ?? 0, x1 = win?.[2] ?? w, y1 = win?.[3] ?? h;
    let s = 0, s2 = 0, n = 0, mn = 9, mx = -9;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const m = Math.pow(px[(y * w + x) * 4 + 3], 2.2);
      s += m; s2 += m * m; n++; if (m < mn) mn = m; if (m > mx) mx = m;
    }
    const mean = s / n;
    return { mean, std: Math.sqrt(Math.max(0, s2 / n - mean * mean)), min: mn, max: mx, n };
  };

  window.__dk = { mutate, gl, C, D, P, H, floatTargets, timer, renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown', compile, prog, setU, noiseTex, target, read, b64, viewMat, TOOL, PXMM, drawDetail, rectPiece, probeE, stats, detailFsPiece, detailFsCard };
}

// ------------------------------------------------------------------------------------------------ page tests (each runs in the page)
const T = {
  /** Cold compile medians. */
  async compile({ runs }) {
    const dk = window.__dk;
    const out = {};
    for (const [label, fs] of [['render-detail', dk.D.DETAIL_FS], ['render-detail-card', dk.D.DETAIL_CARD_FS]]) {
      const ms = [];
      for (let i = -1; i < runs; i++) {
        const nonce = `\n// nonce ${Math.random()}\n`;
        const t0 = performance.now();
        const p = dk.compile(dk.D.DETAIL_VS, fs + nonce);
        const t = performance.now() - t0;
        dk.gl.deleteProgram(p);
        if (i >= 0) ms.push(t);
      }
      ms.sort((a, b) => a - b);
      out[label] = { runs: ms.map((v) => Math.round(v)), median: Math.round(ms[(ms.length - 1) >> 1]), min: Math.round(ms[0]) };
    }
    return out;
  },

  /** Means measured on the GPU: fibre shapes, tooth noise SD, speck mean per paper. */
  async calibrate() {
    const dk = window.__dk, P = dk.P;
    const fs = `${dk.C.HEADER}
in vec2 v_canvas; layout(location=0) out vec4 o_color;
uniform vec4 u_a; uniform vec4 u_b; uniform vec4 u_c; uniform vec4 u_d;
${dk.H.noiseH(['bandFbm4', 'fibres', 'specks', 'vis'])}
void main() {
  vec2 q = v_canvas;
  if (u_d.x < 0.5) { vec3 fa, fb; fibres2(q, u_a, u_b, vec2(u_c.x, u_c.x + 733.0), u_d.y, fa, fb); o_color = vec4(fa.x, fb.x, 0.0, 1.0); }
  else if (u_d.x < 1.5) { vec3 T = bandFbm4(q, u_c.y, u_d.y, u_c.z, u_c.x); o_color = vec4(T.x, 0.0, 0.0, 1.0); }
  else { o_color = vec4(specks(q, u_a.x, u_a.y, u_a.z, u_d.y, u_c.x), 0.0, 0.0, 1.0); }
}`;
    const pr = dk.prog('cal', dk.D.DETAIL_VS, fs);
    const gl = dk.gl;
    const N = 2048;
    const T = dk.target(N, N);
    const draw = (a, b, c, d, pixMm, off) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
      gl.viewport(0, 0, N, N);
      gl.disable(gl.BLEND);
      gl.useProgram(pr.p);
      // canvas px = mm / pixMm; v_canvas is q in mm: u_view maps [off, off + N pixMm]
      const span = N * pixMm, s = 2 / span;
      dk.setU(pr, 'u_view', [s, 0, 0, 0, s, 0, -1 - off[0] * s, -1 - off[1] * s, 1]);
      dk.setU(pr, 'u_piece', [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      dk.setU(pr, 'u_texSize', [1, 1]);
      dk.setU(pr, 'u_quadMin', off);
      dk.setU(pr, 'u_quadMax', [off[0] + span, off[1] + span]);
      dk.setU(pr, 'u_a', a); dk.setU(pr, 'u_b', b); dk.setU(pr, 'u_c', c); dk.setU(pr, 'u_d', d);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return dk.read(N, N);
    };
    const mean = (px, k) => { let s = 0; for (let i = 0; i < N * N; i++) s += px[i * 4 + k]; return s / (N * N); };
    const res = { shapes: {}, tooth: null, specks: {} };
    const ids = Object.keys(P.FIBRE_SHAPES).filter((k) => k !== 'off');
    for (let i = 0; i < ids.length; i += 2) {
      const A = P.FIBRE_SHAPES[ids[i]], B = P.FIBRE_SHAPES[ids[i + 1] ?? ids[i]];
      let sa = 0, sb = 0;
      const offs = [[0, 0], [37.1, 12.3], [-81.4, 55.5], [200.2, -64.7], [310.6, 91.3], [-150.9, -222.4], [71.7, 140.2], [-12.9, 300.8]];
      for (const off of offs) {
        const px = draw([A.C, A.Lm, A.W, 3], [B.C, B.Lm, B.W, 3], [5, 0, 0, 0], [0, 0.004, 0, 0], 0.004, off);
        sa += mean(px, 0); sb += mean(px, 1);
      }
      res.shapes[ids[i]] = sa / offs.length;
      if (ids[i + 1]) res.shapes[ids[i + 1]] = sb / offs.length;
    }
    {
      // tooth: bandFbmL with every octave visible (pixMm tiny relative to lam0 / 2^8): SD of the returned height
      let s = 0, s2 = 0, n = 0;
      for (const off of [[0, 0], [117.3, 59.1], [-444.2, 71.9], [250.5, -310.2], [-90.1, -80.6]]) {
        const px = draw([0, 0, 0, 0], [0, 0, 0, 0], [3, 0.28, P.TOOTH_GAIN, 0], [1, 0.004, 0, 0], 0.004, off);
        for (let i = 0; i < N * N; i += 7) { const v = px[i * 4]; s += v; s2 += v * v; n++; }
      }
      res.tooth = { mean: s / n, sd: Math.sqrt(s2 / n - (s / n) ** 2) };
    }
    for (const id of ['printer', 'construction', 'kraft', 'glossy-photo', 'tissue']) {
      const sp = P.detailParamsFor({ paperId: id }).specks;
      if (!(sp.dens > 0)) continue;
      let s = 0;
      const offs = [[0, 0], [11.1, 7.7], [-30.5, 41.2], [90.9, -12.8]];
      for (const off of offs) s += mean(draw([sp.C, sp.dens, sp.rMm, 0], [0, 0, 0, 0], [9, 0, 0, 0], [2, 0.004, 0, 0], 0.004, off), 0);
      res.specks[id] = { measured: s / offs.length, analytic: sp.mean };
    }
    return res;
  },

  /** Gating, mean preservation, determinism, seams, G21, cost. */
  async gpu({ papers }) {
    const dk = window.__dk, P = dk.P, gl = dk.gl;
    const res = { means: {}, det: {}, g21: {}, cost: {} };
    // ---- mean preservation (card variant, interior): the multiplier averages to 1 at every footprint it is drawn at
    for (const id of papers) {
      res.means[id] = {};
      for (const S of [2, 4, 8, 16]) {
        let wsum = 0, ssum = 0, k = 0;
        for (const [x0, y0] of [[300, 400], [700, 1100], [900, 300], [500, 1700]]) {
          const px = dk.drawDetail({ variant: 'card', paper: id, S, x0, y0, w: 512, h: 512, tool: 'clean', hairs: false });
          const st = dk.stats(px, 512, 512);
          wsum += st.mean; ssum += st.std; k++;
        }
        res.means[id][S] = { mean: wsum / k, std: ssum / k };
      }
    }
    // ---- determinism: the same draw twice, with another program drawn in between
    {
      const o = { variant: 'card', paper: 'kraft', S: 8, x0: 400, y0: 800, w: 384, h: 384, tool: 'torn' };
      const a = dk.drawDetail(o);
      dk.drawDetail({ ...o, paper: 'printer', S: 4 });
      const b = dk.drawDetail(o);
      let d = 0;
      for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
      res.det.maxDiff = d;
    }
    // ---- seams: one 640 x 512 draw against two half draws with other origins (like export tiles)
    {
      const o = { variant: 'card', paper: 'cardstock', S: 8, w: 640, h: 512, x0: 500.3, y0: 900.7, tool: 'clean', hairs: false };
      const whole = dk.drawDetail(o);
      const l = dk.drawDetail({ ...o, w: 320 });
      const r = dk.drawDetail({ ...o, w: 320, x0: o.x0 + 320 / 8 });
      let dl = 0, dr = 0, sig = 0;
      for (let y = 0; y < 512; y++) for (let x = 0; x < 320; x++) {
        dl = Math.max(dl, Math.abs(whole[(y * 640 + x) * 4 + 3] - l[(y * 320 + x) * 4 + 3]));
        dr = Math.max(dr, Math.abs(whole[(y * 640 + 320 + x) * 4 + 3] - r[(y * 320 + x) * 4 + 3]));
        sig = Math.max(sig, Math.abs(whole[(y * 640 + x) * 4 + 3] - 1));
      }
      res.det.seam = { left: dl, right: dr, signal: sig };
    }
    // ---- G21: nothing outside the true cut edge (card variant, zoom 8) and nothing outside a piece
    for (const tool of ['torn', 'scissors', 'deckle']) {
      const S = 8, w = 640, h = 512, x0 = -8, y0 = 800;
      const hairsOff = dk.drawDetail({ variant: 'card', paper: 'construction', S, x0, y0, w, h, tool, hairs: false });
      const hairsOn = dk.drawDetail({ variant: 'card', paper: 'construction', S, x0, y0, w, h, tool, hairs: true });
      const e = dk.probeE({ S, x0, y0, w, h, tool });
      const pixMm = 1 / (S * dk.PXMM);
      const hp = P.hairParamsFor('construction', tool);
      const reach = hp.Lcap + 0.05 + pixMm;
      let outside = 0, leakOff = 0, leakOn = 0, hairPx = 0, insideSig = 0, inside = 0, hairBeyond = 0, over = 0;
      for (let i = 0; i < w * h; i++) {
        const a0 = hairsOff[i * 4 + 3], r0 = hairsOff[i * 4], a1 = hairsOn[i * 4 + 3], r1 = hairsOn[i * 4], g1 = hairsOn[i * 4 + 1];
        if (e[i] < -pixMm) {
          outside++;
          if (Math.abs(a0 - 1) > 1e-6 || Math.abs(r0) > 1e-6) leakOff++;
          const neutral = Math.abs(a1 - 1) < 1e-6 && Math.abs(r1) < 1e-6 && Math.abs(g1) < 1e-6;
          if (!neutral) { hairPx++; if (e[i] < -reach) hairBeyond++; if (a1 > 1 + 1e-6) over++; }
          if (a1 > 1 + 1e-6) leakOn++;
        } else if (e[i] > 2 * pixMm) { inside++; if (Math.abs(a0 - 1) > 1e-4) insideSig++; }
      }
      res.g21[tool] = { outside, leakOff, leakOn, hairPx, hairBeyond, inside, insideSigFrac: insideSig / Math.max(1, inside), reachMm: reach, over };
    }
    {
      // a piece: rectangle 300 x 200 texels at canvas (100, 100); region around its left edge
      const pc = dk.rectPiece(300, 200, 40, 60, 60);
      const S = 8, w = 640, h = 512, x0 = 70, y0 = 120;
      const px = dk.drawDetail({ variant: 'piece', paper: 'kraft', S, x0, y0, w, h, tool: 'torn', hairs: true, piece: pc });
      const px0 = dk.drawDetail({ variant: 'piece', paper: 'kraft', S, x0, y0, w, h, tool: 'torn', hairs: false, piece: pc });
      const pixMm = 1 / (S * dk.PXMM), mmPerTex = 1 / dk.PXMM;
      const hp = P.hairParamsFor('kraft', 'torn');
      const reach = hp.Lcap + 0.05 + pixMm;
      let outside = 0, leakOff = 0, hairPx = 0, hairBeyond = 0, inside = 0, sig = 0;
      const left = 60 + 40; // canvas x of the piece's left edge (margin 40 + origin 60 - 40)... texel m sits at canvas ox + m
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const cx = x0 + (i + 0.5) / S, cy = y0 + (j + 0.5) / S;
        const tx = cx - pc.ox, ty = cy - pc.oy;
        const qx = Math.abs(tx - pc.texW / 2) - pc.pw / 2, qy = Math.abs(ty - pc.texH / 2) - pc.ph / 2;
        const e = -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0)) * mmPerTex;
        const k = (j * w + i) * 4;
        if (e < -pixMm) {
          outside++;
          if (Math.abs(px0[k + 3] - 1) > 1e-6 || Math.abs(px0[k]) > 1e-6) leakOff++;
          if (Math.abs(px[k + 3] - 1) > 1e-6 || Math.abs(px[k]) > 1e-6) { hairPx++; if (e < -reach) hairBeyond++; }
        } else if (e > 2 * pixMm) { inside++; if (Math.abs(px0[k + 3] - 1) > 1e-4) sig++; }
      }
      res.g21.piece = { outside, leakOff, hairPx, hairBeyond, inside, insideSigFrac: sig / Math.max(1, inside), left };
      // T2: the coverage ramp NEXT TO the edge (the rows above only look at pixels more than one pixel off it). The same piece with its
      // left edge moved 40 texels further out (same texel coordinates, so the same noise and the same m at every pixel) gives the
      // multiplier a_far there; at a pixel whose analytic distance to the true edge is e, the edge piece must give
      // a = 1 + (a_far - 1) x clamp(e / pixMm + 0.5, 0, 1). Any change of the coverage term (sign, offset, scale, ramp width) breaks this.
      {
        const pcB = dk.rectPiece(340, 200, 0, 60, 60);
        const far = dk.drawDetail({ variant: 'piece', paper: 'kraft', S, x0, y0, w, h, tool: 'torn', hairs: false, piece: pcB });
        let n = 0, maxErr = 0, sumErr = 0, wrongSide = 0;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const e = ((x0 + (i + 0.5) / S - pc.ox) - 40) * mmPerTex;    // mm, + inside: the left edge sits at texel 40; the rows are clear of the corners
          if (Math.abs(e) > 2.5 * pixMm) continue;
          const k = (j * w + i) * 4;
          const dA = far[k + 3] - 1;
          if (Math.abs(dA) < 0.01) continue;
          const exp = Math.min(1, Math.max(0, e / pixMm + 0.5));
          const got = (px0[k + 3] - 1) / dA;
          const err = Math.abs(got - exp);
          n++; sumErr += err; if (err > maxErr) maxErr = err;
          if (e > 1.5 * pixMm && got < 0.5) wrongSide++;
          if (e < -1.5 * pixMm && got > 0.5) wrongSide++;
        }
        res.g21.piece.rampN = n; res.g21.piece.rampMaxErr = maxErr; res.g21.piece.rampMeanErr = n ? sumErr / n : 1; res.g21.piece.rampWrongSide = wrongSide;
      }
    }
    // ---- draw cost with blending, interior pixels, kraft (the heaviest paper) at zoom 8
    for (const [label, w, h] of [['1.3Mpx', 1280, 1016], ['4.5Mpx', 2400, 1875]]) {
      const runs = [];
      for (let r = 0; r < 7; r++) {
        const reps = 40; // sustained load: short bursts leave the GPU at a low clock and read 3-5 x too slow
        dk.drawDetail({ variant: 'card', paper: 'kraft', S: 8, x0: 400, y0: 600, w, h, tool: 'clean', hairs: false, blend: true, repeat: 1, clear: [1, 1, 1, 1] });
        gl.finish();
        const t0 = performance.now();
        dk.drawDetail({ variant: 'card', paper: 'kraft', S: 8, x0: 400, y0: 600, w, h, tool: 'clean', hairs: false, blend: true, repeat: reps, noRead: true });
        const probe = new Float32Array(4);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, probe);
        runs.push((performance.now() - t0) / reps);
      }
      runs.sort((a, b) => a - b);
      const med = runs[3];
      const out = { medianMs: med, minMs: runs[0], runs: runs.map((v) => +v.toFixed(3)) };
      // GPU time with a timer query where the browser offers one
      if (dk.timer) {
        const q = gl.createQuery();
        const gpu = [];
        for (let r = 0; r < 5; r++) {
          gl.beginQuery(dk.timer.TIME_ELAPSED_EXT, q);
          dk.drawDetail({ variant: 'card', paper: 'kraft', S: 8, x0: 400, y0: 600, w, h, tool: 'clean', hairs: false, blend: true, repeat: 40, noRead: true, noClear: true });
          gl.endQuery(dk.timer.TIME_ELAPSED_EXT);
          gl.finish();
          for (let k = 0; k < 50 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await new Promise((r2) => setTimeout(r2, 4));
          if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(dk.timer.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 40e6);
        }
        gpu.sort((a, b) => a - b);
        if (gpu.length) out.gpuMs = gpu[gpu.length >> 1];
      }
      res.cost[label] = out;
    }
    return res;
  },
};

// ------------------------------------------------------------------------------------------------ run
async function newPage(browser, app) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(180000);
  page.on('pageerror', (e) => log(`[pageerror] ${e.message.slice(0, 300)}`));
  page.on('console', (m) => { if (m.type() === 'error') log(`[console.error] ${m.text().slice(0, 300)}`); });
  if (!app) {
    await page.route(`${BASE}/__detail.html`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>detail</title><body></body>' }));
    await page.goto(`${BASE}/__detail.html`, { waitUntil: 'load', timeout: 60000 });
  }
  return { context, page };
}
async function installKit(page) {
  await page.evaluate(`window.__dkInit = ${detailKit.toString()}`);
  await page.evaluate(() => window.__dkInit());
}
/** Runs the test function `name` of T in the page (they are methods; serialise them as functions). */
async function runT(page, name, arg) {
  const src = T[name].toString();
  const fn = src.startsWith('async') ? src.replace(/^async\s+\w+\s*\(/, 'async function (') : src.replace(/^\w+\s*\(/, 'function (');
  return page.evaluate(`(${fn})(${JSON.stringify(arg ?? {})})`);
}

async function main() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: BROWSER_ARGS });
  try {
    const { page } = await newPage(browser, false);
    await installKit(page);
    for (const which of ['piece', 'card']) {
      const m = opt(`mutate-${which}`);
      if (m && m !== true) {
        await page.evaluate(([w, pairs]) => window.__dk.mutate(w, pairs), [which, String(m).split('@@').map((p) => p.split('=>'))]);
        log(`MUTATED ${which} shader (in memory only): ${m}`);
      }
    }
    const env = await page.evaluate(() => ({ renderer: window.__dk.renderer, floatTargets: window.__dk.floatTargets, timerQuery: !!window.__dk.timer }));
    log(`renderer: ${env.renderer}; float targets ${env.floatTargets}; timer query ${env.timerQuery}`);
    if (!env.floatTargets) throw new Error('this browser has no float render targets: the detail pass is off here (Z12); nothing to measure');
    const mod = await page.evaluate(async () => { const P = await import('/src/render/detailParams.ts'); return { tool: P.TOOTH_NOISE_SD, shapes: P.FIBRE_MEAN, draw1: P.detailDraws(1.06, 300 / 25.4), draw2: P.detailDraws(1.07, 300 / 25.4), noFloat: P.detailDraws(8, 300 / 25.4, false) }; });
    gate('G19', 'draw count 0 at S <= 1.06, 1 at S >= 1.07, 0 without float targets (Z12)', !mod.draw1 && mod.draw2 && !mod.noFloat);

    if (want('compile')) {
      const c = await runT(page, 'compile', { runs: RUNS });
      for (const [k, v] of Object.entries(c)) {
        info(k, `${v.median} ms median of ${v.runs.length} (min ${v.min}; ${v.runs.join(', ')})`);
        const cap = k === 'render-detail-card' ? 420 : 250;
        gate('G-compile', `${k} cold compile median <= ${cap} ms (Z17)`, v.median <= cap, `${v.median} ms`);
      }
    }
    if (want('calibrate')) {
      const c = await runT(page, 'calibrate');
      info('fibre shape means (GPU)', Object.fromEntries(Object.entries(c.shapes).map(([k, v]) => [k, +v.toFixed(4)])));
      for (const [k, v] of Object.entries(c.shapes)) gate('cal', `FIBRE_MEAN[${k}] = ${mod.shapes[k]} vs GPU ${v.toFixed(4)} (<= 8 % off)`, Math.abs(v - mod.shapes[k]) <= 0.08 * v + 1e-4);
      info('tooth noise', c.tooth);
      gate('cal', `TOOTH_NOISE_SD ${mod.tool} vs GPU ${c.tooth.sd.toFixed(3)} (<= 8 % off)`, Math.abs(c.tooth.sd - mod.tool) <= 0.08 * c.tooth.sd);
      for (const [k, v] of Object.entries(c.specks)) gate('cal', `speck mean ${k}: analytic ${v.analytic.toExponential(3)} vs GPU ${v.measured.toExponential(3)} (<= 20 %)`, Math.abs(v.measured - v.analytic) <= 0.2 * v.measured + 1e-5);
    }
    if (want('gpu')) {
      const r = await runT(page, 'gpu', { papers: PAPERS });
      log('mean of the multiplier (linear) / std per paper and zoom:');
      for (const [id, m] of Object.entries(r.means)) {
        log(`   ${id.padEnd(14)}${Object.entries(m).map(([S, v]) => `S${S}: ${v.mean.toFixed(4)} (sd ${v.std.toFixed(3)})`).join('   ')}`);
        for (const [S, v] of Object.entries(m)) gate('mean', `${id} S=${S} mean of the multiplier within 1.5 % of 1`, Math.abs(v.mean - 1) <= 0.015, `${v.mean.toFixed(4)}`);
      }
      gate('det', 'the same draw twice gives the same bytes', r.det.maxDiff === 0, `max diff ${r.det.maxDiff}`);
      gate('seam', 'tile seam: halves drawn with other origins equal the whole draw (max |da| <= 2e-3, signal > 0.01)', r.det.seam.left <= 2e-3 && r.det.seam.right <= 2e-3 && r.det.seam.signal > 0.01, r.det.seam);
      for (const [k, v] of Object.entries(r.g21)) {
        const ramp = v.rampN === undefined ? '' : `; coverage ramp at the edge: ${v.rampN} pixels, max error ${v.rampMaxErr.toFixed(3)} <= 0.1, ${v.rampWrongSide} on the wrong side`;
        const rampOk = v.rampN === undefined || (v.rampN >= 100 && v.rampMaxErr <= 0.1 && v.rampWrongSide === 0);
        gate('G21', `${k}: no detail outside the cut edge (hairs off: ${v.leakOff} leaks of ${v.outside} outside pixels; hairs reach <= cap: ${v.hairBeyond} beyond${ramp})`, v.leakOff === 0 && v.hairBeyond === 0 && (v.leakOn ?? 0) === 0 && (v.over ?? 0) === 0 && v.insideSigFrac > 0.5 && rampOk, v);
      }
      for (const [k, v] of Object.entries(r.cost)) info(`cost ${k}`, v);
      gate('cost', 'draw cost at 1.3 Mpx <= 1.0 ms', (r.cost['1.3Mpx'].gpuMs > 0 ? r.cost['1.3Mpx'].gpuMs : r.cost['1.3Mpx'].medianMs) <= 1.0, r.cost['1.3Mpx']);
      gate('cost', 'draw cost at 4.5 Mpx <= 2.5 ms', (r.cost['4.5Mpx'].gpuMs > 0 ? r.cost['4.5Mpx'].gpuMs : r.cost['4.5Mpx'].medianMs) <= 2.5, r.cost['4.5Mpx']);
    }
    await page.context().close();
    if (want('sheets')) await sheets(browser);
  } finally {
    await browser.close();
  }
  writeFileSync(join(OUT, 'detail-harness.json'), JSON.stringify({ rows, fails }, null, 1));
  log(`\n${rows.length - fails} passed, ${fails} failed; output in ${OUT}`);
  process.exitCode = fails ? 1 : 0;
}

// ------------------------------------------------------------------------------------------------ sheets
/** REAL macro photographs with the physical scale of a pixel (mm per px, estimates are marked est). */
const REAL = {
  printer: { file: '08-paper-types/printer-paper__plain-paper-fibers-microscope__flickr.jpg', mmPx: 0.0035, est: true },
  construction: { file: '08-paper-types/construction-paper__macro-cut-edge-loose-fibers__commons.jpg', mmPx: 0.015, est: true },
  kraft: { file: '14-paper-macro-textures/kraft__kraft-sheet-texture__flickr.jpg', mmPx: 0.02, est: true },
  newspaper: { file: '14-paper-macro-textures/newsprint__grey-newsprint-fibre-macro__flickr.jpg', mmPx: 0.03, est: true },
  watercolor: { file: '14-paper-macro-textures/watercolour-paper__directional-tooth-scan__flickr.jpg', mmPx: 0.02, est: true },
  magazine: { file: '14-paper-macro-textures/coated-paper__halftone-print-microscope__commons.jpg', mmPx: 0.005, est: true },
  'glossy-photo': { file: '14-paper-macro-textures/coated-paper__halftone-print-microscope__commons.jpg', mmPx: 0.005, est: true },
  tissue: { file: '14-paper-macro-textures/microscope__lens-tissue-brightfield-10x__commons.png', mmPx: 0.00164, est: false },
  parchment: { file: '14-paper-macro-textures/raking-light__antique-rag-paper-sunlit__flickr.jpg', mmPx: 0.03, est: true },
};

/** One crop of the app's BASE render (paper replaced on a bare card, optional edge tool and table) with the detail multiplier map of the same window. */
async function pairShot(page, a) {
  return page.evaluate(async ({ id, S, SPOT, WIN, edge, table }) => {

          const e = window.__engine, rd = e.renderer, gl = rd.kit.gl, dk = window.__dk;
          const caps = await import('/src/render/capture/caps.ts');
          const plan = await import('/src/render/capture/plan.ts');
          const LI = await import('/src/render/light.ts');
          const PT = await import('/src/model/papers.ts');
          let project = e.project;
          project = { ...project, layers: [], finish: table ? { ...project.finish, showSurface: true } : project.finish, background: { ...project.background, paper: { ...project.background.paper, type: id }, imageAssetId: null, edge, color: PT.getPaperType(id).baseColor } };
          const input = e.renderInput(project);
          const layout = caps.layoutOf(project);
          const fr = layout.frameRect;
          const full = caps.exportSize(project, S);
          const sx = full.w / (fr[2] - fr[0]);
          const pl = plan.planCapture(project, caps.renderedCapture(project), sx, sx, { export: true, tiled: true });
          const pxPerMm = project.canvas.dpi / 25.4;
          const apron = plan.apronFor(3.5 + pl.reachMm, pxPerMm, sx, Math.max(pl.glowLevels, plan.gatherLevel(pl.reachMm * pxPerMm * sx)), pl.alignPx);
          const x0 = Math.round((SPOT[0] - fr[0]) * S) - WIN / 2, y0 = Math.round((SPOT[1] - fr[1]) * S) - WIN / 2;
          const align = pl.alignPx;
          const rx = Math.floor((x0 - apron) / align) * align, ry = Math.floor((y0 - apron) / align) * align;
          const rw = Math.ceil((x0 + WIN + apron - rx) / align) * align, rh = Math.ceil((y0 + WIN + apron - ry) / align) * align;
          const frames = [];
          const f = rd.makeFrame(rw, rh);
          frames.push(f);
          try {
            const reg = { cx0: fr[0] + rx / sx, cy0: fr[1] + ry / sx, cx1: fr[0] + (rx + rw) / sx, cy1: fr[1] + (ry + rh) / sx, w: rw, h: rh, scale: sx, tileX: rx, tileY: ry, fullW: full.w, fullH: full.h };
            const info = rd.drawScene(input, reg, f);
            rd.runCapture(input, reg, f, info, null);
            f.out.bind();
            const buf = new Uint8Array(WIN * WIN * 4);
            gl.readPixels(x0 - rx, y0 - ry, WIN, WIN, gl.RGBA, gl.UNSIGNED_BYTE, buf);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            // the detail multiplier at the same canvas window
            const light = LI.computeLight(project);
            const slope = dk.P.slopeLightFromLightInfo(light, [project.canvas.widthPx / pxPerMm / 2, project.canvas.heightPx / pxPerMm / 2, 0]);
            const cx0 = fr[0] + x0 / sx, cy0 = fr[1] + y0 / sx;
            const px = dk.drawDetail({ variant: 'card', paper: id, S: sx, x0: cx0, y0: cy0, w: WIN, h: WIN, tool: edge, hairs: edge !== 'clean', hairScale: [0.85, 0.85, 0.85], slope, W: project.canvas.widthPx, H: project.canvas.heightPx, pxPerMm, strength: project.finish?.paperTexture ?? 1, table, hairScale: [0.85, 0.85, 0.85] });
            const f32 = new Uint8Array(px.buffer.slice(0));
            return { base: dk.b64(buf), mult: dk.b64(f32), slope, sx, pxPerMm, fr };
          } finally {
            for (const fr2 of frames) rd.disposeFrame(fr2);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          }
        }, a);
}

/** Base (rows flipped to top-down) and base * a + rgb composite of a pairShot result. */
function compose(r, WIN) {
        const base = new Uint8Array(Buffer.from(r.base, 'base64'));
        const mb = Buffer.from(r.mult, 'base64');
        const mult = new Float32Array(mb.buffer.slice(mb.byteOffset, mb.byteOffset + mb.length));
        // base rows come bottom-up from readPixels: flip; the multiplier is top-down (row 0 = canvas y0): flip the base to match
        const flipped = new Uint8ClampedArray(WIN * WIN * 4);
        for (let y = 0; y < WIN; y++) flipped.set(base.subarray((WIN - 1 - y) * WIN * 4, (WIN - y) * WIN * 4), y * WIN * 4);
        const comp = new Uint8ClampedArray(WIN * WIN * 4);
        for (let i = 0; i < WIN * WIN; i++) {
          for (let c = 0; c < 3; c++) comp[i * 4 + c] = Math.round(mult[i * 4 + c] * 255 + flipped[i * 4 + c] * mult[i * 4 + 3]);
          comp[i * 4 + 3] = 255;
        }
  return { flipped, comp };
}

async function sheets(browser) {
  log('\n--- sheets: app base render + private detail pass ---');
  const lib = await import('./lib.mjs');
  const dir = join(OUT, 'sheets');
  mkdirSync(dir, { recursive: true });
  const h = await lib.launch({ width: 1500, height: 950, dpr: 1 });
  try {
    await lib.openDemo(h.page, {});
    await installKit(h.page);
    const SPOT = [1200, 760];
    const WIN = 256;
    const ladder = [1, 2, 4, 8, 16];
    const results = {};
    for (const id of PAPERS) {
      const per = {};
      for (const S of ladder) {
        // base crop from the app (paper replaced on a bare card) + the multiplier map from the private context, same geometry
        const r = await pairShot(h.page, { id, S, SPOT, WIN, edge: 'clean', table: false });
        
        const { flipped, comp } = compose(r, WIN);
        per[S] = { base: { w: WIN, h: WIN, data: flipped }, comp: { w: WIN, h: WIN, data: comp }, slope: r.slope };
        
      }
      results[id] = per;
      const E = (img) => eFine(luma(img), img.w, img.h, 1, { x0: 8, y0: 8, x1: img.w - 8, y1: img.h - 8 }).eFine;
      const eb = ladder.map((S) => E(per[S].base)), ec = ladder.map((S) => E(per[S].comp));
      log(`${id.padEnd(13)} slope ${per[1].slope.map((v) => v.toFixed(2))}  E_fine base ${eb.map((v) => v.toFixed(2)).join(' ')} | +detail ${ec.map((v) => v.toFixed(2)).join(' ')}`);
      for (const [S, k] of [[2, 1], [4, 2], [8, 3]]) {
        const ratio = ec[k] / Math.max(ec[0], 1e-6);
        gate('G3', `${id}: E_fine(zoom ${S}) / E_fine(1) in 0.6..1.7 with the detail pass`, ratio >= 0.6 && ratio <= 1.7, `${ratio.toFixed(2)} (base alone ${(eb[k] / Math.max(eb[0], 1e-6)).toFixed(2)})`);
      }
      gate('G3', `${id}: E_fine at zoom 8 >= 0.35 (zoom 1: ${ec[0].toFixed(2)})`, ec[3] >= 0.35 || ec[0] < 0.2, `${ec[3].toFixed(2)}`);
      // contact sheets: row 1 = REAL | S=8 base | S=8 +detail ; row 2 = REAL (half the window) | S=16 base | S=16 +detail
      const real = REAL[id];
      let realA = null, realB = null;
      if (real && existsSync(join(ROOT, 'references', real.file))) {
        const bytes = readFileSync(join(ROOT, 'references', real.file));
        const dec = await h.page.evaluate(async (b64) => {
          const bin = atob(b64), u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          const bmp = await createImageBitmap(new Blob([u]));
          const c = new OffscreenCanvas(bmp.width, bmp.height);
          const g = c.getContext('2d');
          g.drawImage(bmp, 0, 0);
          const d = g.getImageData(0, 0, bmp.width, bmp.height);
          let s = '';
          for (let i = 0; i < d.data.length; i += 0x8000) s += String.fromCharCode.apply(null, d.data.subarray(i, i + 0x8000));
          return { w: bmp.width, h: bmp.height, b64: btoa(s) };
        }, bytes.toString('base64'));
        const raw = Buffer.from(dec.b64, 'base64');
        const photo = { w: dec.w, h: dec.h, data: new Uint8ClampedArray(raw) };
        const mmPerRenderPx8 = 1 / (8 * 300 / 25.4);
        const cropReal = (mmWin) => {
          const px = Math.max(8, Math.round(mmWin / real.mmPx));
          const x = Math.max(0, Math.round((photo.w - px) / 2)), y = Math.max(0, Math.round((photo.h - px) / 2));
          const c = crop(photo, x, y, Math.min(px, photo.w - x), Math.min(px, photo.h - y));
          return resize(c, WIN, WIN, true);
        };
        realA = cropReal(WIN * mmPerRenderPx8); // same physical size as the S=8 render (2.7 mm)
        realB = cropReal(WIN * mmPerRenderPx8 / 2); // as the S=16 render (1.35 mm)
      }
      const blank = { w: WIN, h: WIN, data: new Uint8ClampedArray(WIN * WIN * 4).fill(128) };
      const cells = [realA ?? blank, per[8].base, per[8].comp, realB ?? blank, per[16].base, per[16].comp];
      const sh = sheet(cells, 3, WIN, WIN);
      const tag = real ? `REAL-${real.est ? 'scale-est' : 'scale-known'}` : 'REAL-none';
      writeFileSync(join(dir, `${id}__${tag}__left_RENDERED-S8-base_RENDERED-S8-detail__row2-S16.png`), encodePng(sh.w, sh.h, sh.data));
      const lad = sheet([...ladder.map((S) => per[S].base), ...ladder.map((S) => per[S].comp)], ladder.length, WIN, WIN);
      writeFileSync(join(dir, `${id}__RENDERED__ladder-S1-2-4-8-16__row1-base_row2-detail.png`), encodePng(lad.w, lad.h, lad.data));
    }
    // ---- loose edge hairs: card edge on the table, torn and scissored, zoom 4 and 8
    for (const id of PAPERS.filter((p) => ['construction', 'kraft', 'printer', 'cardstock', 'newspaper'].includes(p))) {
      for (const tool of ['torn', 'scissors']) {
        const cells = [];
        for (const [S, c] of [[4, [10, 1000]], [8, [14, 1000]]]) {
          const r = await pairShot(h.page, { id, S, SPOT: c, WIN, edge: tool, table: true });
          const { flipped, comp } = compose(r, WIN);
          cells.push({ w: WIN, h: WIN, data: flipped }, { w: WIN, h: WIN, data: comp });
        }
        const sh = sheet(cells, 4, WIN, WIN);
        writeFileSync(join(dir, `${id}__${tool}__RENDERED__edge-on-table__S4-base_S4-detail_S8-base_S8-detail.png`), encodePng(sh.w, sh.h, sh.data));
      }
    }
    writeFileSync(join(OUT, 'sheet-index.json'), JSON.stringify({ papers: PAPERS, dir }, null, 1));
    log(`sheets written to ${dir}`);
  } finally {
    await h.close();
  }
}

function crop(img, x, y, w, h) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) out.set(img.data.subarray(((y + j) * img.w + x) * 4, ((y + j) * img.w + x + w) * 4), j * w * 4);
  return { w, h, data: out };
}

main().catch((e) => { console.error(e); process.exitCode = 2; });








