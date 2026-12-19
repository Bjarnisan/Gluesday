#!/usr/bin/env node
/**
 * Desk shader harness (lane N3; docs/ZOOM_TEXTURES.md 3.7, gates G6, G7, G11, G12, G17).
 *
 *   node tests/zoom/desk-harness.mjs [--out <dir>] [--look kraft,construction,...] [--only sheets,geometry,alias,luma,compile,determinism,precision]
 *                                    [--quick] [--base http://localhost:5173] [--headed] [--runs 5]
 *
 * Headless Edge, a PRIVATE WebGL2 context (nothing of the app is loaded, nothing is registered): the real shader strings
 * DESK_VS / DESK_FS of src/render/shaders/desk.ts are compiled and drawn over a full-screen quad, once per look pairing
 * of workSurface.ts (kraft, construction, newsprint, holiday, midnight, corkboard) at zoom 0.03, 0.1, 0.3, 1, 4, 8, 32 and dpr 1
 * and 2 at 1440 x 900. The Vite dev server must already run (it serves the TypeScript modules; nothing is started here).
 *
 * Writes (under --out, default <tmp>/gluesday-zoom/desk): sheet-<look>-dpr1.png (the seven zooms of one look), crops at 1:1
 * device pixels for dpr 2, desk-harness.json (every measured number). Every picture is RENDERED (the shader), never a photo.
 * The card interior (early-out, alpha 0) is filled with a flat paper tone so the shadow and the mat read; it is NOT the card.
 *
 * Measures (PASS / FAIL lines, exit 1 on a FAIL):
 *   geometry   10 mm grid spacing +-1 % and fine line width +-15 % at zoom 1, 4, 8; 50 mm bold line width +-15 %; mat outer size
 *              +-0.5 mm; corner radius 8 mm +-0.5; bevel band 0.6 mm +-20 %; mat edge 10-90 % width <= 1.5 device px; ruler
 *              digit height 4 mm +-10 % and legible at >= 3 px; whole mat and table visible at zoom 0.15 in all six looks
 *   alias      half-pixel alias index (G6) of the mat and of the table at zoom 0.03 .. 0.25 (<= 0.12)
 *   luma       mean linear luma of a fixed mat window and a fixed table window across zoom 0.03 .. 0.7 within +-2 %
 *   compile    cold compile of DESK_FS as the median of >= 5 runs against render-table (<= 0.50 x, amendment Z17) and the translated HLSL length (informational)
 *   shadow     T1: the card's shadow on the mat and the mat's shadow on the table fall AWAY from the lamp by height x light slope (the
 *              extra darkening that the height causes, on all four sides, for the lamp upper left and mirrored lower right)
 *   determinism   the same render twice, and in a freshly compiled program: identical SHA-256
 *   precision  G17: zoom 32, dpr 2, a point 700 mm from the origin: mat- and table-local mm against double precision (<= 0.1 px)
 */
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { decodePng, savePng, sheet, crop, resize } from './img.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const { chromium } = createRequire(join(APP, 'package.json'))('playwright-core');
const argv = process.argv.slice(2);
const opt = (k, d = null) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? d : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true;
};
const has = (k) => argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://localhost:5173')).replace(/\/$/, '');
const OUT = resolve(String(opt('out', join(tmpdir(), 'gluesday-zoom'))), 'desk');
mkdirSync(OUT, { recursive: true });
const LOOKS = String(opt('look', 'kraft,construction,newsprint,holiday,midnight,corkboard')).split(',');
const ONLY = opt('only') ? String(opt('only')).split(',') : null;
const want = (k) => !ONLY || ONLY.includes(k);
const QUICK = has('quick');
const RUNS = Number(opt('runs', 5));

const rows = [];
let failed = 0;
const fmt = (n) => (n == null ? '' : '  ' + Object.entries(n).map(([k, v]) => `${k}=${typeof v === 'number' ? +v.toFixed(4) : JSON.stringify(v)}`).join(' '));
function row(status, name, numbers) {
  rows.push({ status, name, numbers: numbers ?? null });
  if (status === 'FAIL') failed++;
  console.log(`${status.padEnd(4)} ${name}${fmt(numbers)}`);
}
const check = (name, ok, numbers) => row(ok ? 'PASS' : 'FAIL', name, numbers);
const info = (name, numbers) => row('info', name, numbers);

// ------------------------------------------------------------------------------------------------ page side
/** Installs window.__dk in the blank page: imports the real modules, compiles DESK_FS, offers render + measure functions. */
async function pageSetup() {
  const D = await import('/src/render/shaders/desk.ts');
  const W = await import('/src/render/workSurface.ts');
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no WebGL2 context');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float render targets');
  const dbg = gl.getExtension('WEBGL_debug_shaders');
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const build = (fsSrc) => {
    const v = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(v, D.DESK_VS);
    gl.compileShader(v);
    const f = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(f, fsSrc);
    gl.compileShader(f);
    const p = gl.createProgram();
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.bindAttribLocation(p, 0, 'a_unit');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`link: ${gl.getShaderInfoLog(f) || ''}${gl.getShaderInfoLog(v) || ''}${gl.getProgramInfoLog(p) || ''}`);
    const loc = {};
    for (const u of D.DESK_UNIFORMS) loc[u.name] = gl.getUniformLocation(p, u.name);
    return { p, loc };
  };
  let prog = build(D.DESK_FS);
  let curFs = D.DESK_FS;
  let probeProg = null;
  const hlsl = dbg ? null : null;

  const CARD_W = 127;
  const CARD_H = 177.8;
  const PX_PER_MM = 300 / 25.4;
  const specs = {};
  const specOf = (look, hand = 'right') => (specs[look + hand] ??= W.workSurfaceFor(CARD_W, CARD_H, hand, look));

  // targets
  const tgt = { u8: null, f32: null };
  const target = (kind, w, h) => {
    let t = tgt[kind];
    if (!t || t.w !== w || t.h !== h) {
      if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, kind === 'f32' ? gl.RGBA32F : gl.RGBA8, w, h, 0, gl.RGBA, kind === 'f32' ? gl.FLOAT : gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      t = tgt[kind] = { tex, fbo, w, h };
    }
    return t;
  };

  /**
   * Draws one view. o: look, hand, zoom, dpr, w, h (device px), centre [xMm, yMm] canvas mm (or a named focus), shift [dx, dy]
   * device px (content moves by it), light (override), post (override), kind 'u8' | 'f32', probe, naive (single-float origin).
   * Returns { w, h, data } with data top row first (Uint8Array or Float32Array).
   */
  const render = (o) => {
    const spec = specOf(o.look, o.hand ?? 'right');
    const dpr = o.dpr ?? 1;
    const w = o.w;
    const h = o.h;
    const [cx, cy] = o.centre;
    const view = D.deskViewCentredOn(cx, cy, o.zoom, dpr, PX_PER_MM, w, h);
    if (o.shift) { view.panX += o.shift[0] / dpr; view.panY += o.shift[1] / dpr; }
    const light = { ...D.DESK_WORK_LIGHT, ...(o.light ?? {}) };
    const post = { ...D.DESK_POST_DEFAULT, ...(o.post ?? {}) };
    const u = D.deskUniforms(spec, view, light, post, o.cardH ?? D.DESK_CARD_HEIGHT_MM);
    if (o.matThick != null) { const mp = [...u.u_matPar]; mp[1] = o.matThick; u.u_matPar = mp; }
    if (o.naive) { u.u_originHi = [Math.fround(view.panX * dpr), Math.fround(view.panY * dpr)]; u.u_originLo = [0, 0]; }
    let pr = prog;
    if (o.probe) pr = probeProg ??= build(D.buildDeskFs({ probe: true }));
    const kind = o.kind ?? 'u8';
    const t = target(kind, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(pr.p);
    for (const d of D.DESK_UNIFORMS) {
      const l = pr.loc[d.name];
      if (!l) continue;
      const val = u[d.name];
      if (d.type === 'int') gl.uniform1i(l, val);
      else if (d.type === 'float') gl.uniform1f(l, val);
      else if (d.type === 'vec2') gl.uniform2fv(l, val);
      else if (d.type === 'vec3') gl.uniform3fv(l, val);
      else gl.uniform4fv(l, val);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    const raw = kind === 'f32' ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, kind === 'f32' ? gl.FLOAT : gl.UNSIGNED_BYTE, raw);
    const err = gl.getError();
    if (err) throw new Error(`GL error ${err}`);
    // flip to top-row-first
    const data = new raw.constructor(raw.length);
    for (let y = 0; y < h; y++) data.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    return { w, h, data, spec, view };
  };

  const focus = (look, name) => {
    const s = specOf(look);
    const m = s.mat;
    const o = m.origin;
    switch (name) {
      case 'mat': return [m.x + m.w / 2, m.y + m.h / 2];
      case 'cardBR': return [s.card.w - 14, s.card.h - 9];
      case 'matLL': return [o.x + 14, o.y - 12];
      case 'matL': return [m.x + 2, m.y + m.h / 2];
      case 'ruler': return [o.x + 100, o.y - m.h + 6];
      case 'grid': return [o.x + 380.5, o.y - 65.5];
      default: throw new Error(`focus ${name}`);
    }
  };

  const toPng = async (img) => {
    const c = new OffscreenCanvas(img.w, img.h);
    const ctx = c.getContext('2d');
    const id = ctx.createImageData(img.w, img.h);
    id.data.set(img.data);
    ctx.putImageData(id, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/png' });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  };

  const lin = (v) => Math.pow(Math.max(v, 0), 2.2);
  const lumaLin = (r, i) => 0.2126 * lin(r.data[i]) + 0.7152 * lin(r.data[i + 1]) + 0.0722 * lin(r.data[i + 2]);

  window.__dk = {
    info: () => ({ renderer: (() => { const r = gl.getExtension('WEBGL_debug_renderer_info'); return r ? gl.getParameter(r.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })(), uniforms: D.DESK_UNIFORMS.length, fsChars: D.DESK_FS.length }),
    focus,
    /** Debug: recompile DESK_FS with literal substitutions [[from, to], ...] (--hack "from=>to@@from=>to") to isolate a term. */
    hack(pairs) {
      let s = D.DESK_FS;
      for (const [a, b] of pairs) {
        if (!s.includes(a)) throw new Error(`hack: "${a}" not found`);
        s = s.split(a).join(b);
      }
      prog = build(s);
      curFs = s;
    },
    fsText: () => ({ fs: curFs, vs: D.DESK_VS }),
    spec: (look, hand) => JSON.parse(JSON.stringify(specOf(look, hand))),
    constants: () => ({ pxPerMm: PX_PER_MM, cardW: CARD_W, cardH: CARD_H, side: D.DESK_SIDE_MM, edgePx: D.DESK_EDGE_PX, arc: D.DESK_ARC_MM }),

    /** A viewport render as PNG (the card interior filled with a flat paper tone, marked by alpha 0 in the shader). */
    async png(o) {
      const r = render({ ...o, kind: 'u8' });
      const d = r.data;
      let hits = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) { d[i] = 235; d[i + 1] = 228; d[i + 2] = 214; d[i + 3] = 255; hits++; }
      }
      return { w: r.w, h: r.h, cardPx: hits, b64: await toPng(r) };
    },

    /** SHA-256 of an RGBA8 render (determinism). rebuild: compile the program again first. */
    async hash(o, rebuild) {
      if (rebuild) prog = build(D.DESK_FS);
      const r = render({ ...o, kind: 'u8' });
      const dg = await crypto.subtle.digest('SHA-256', r.data);
      return [...new Uint8Array(dg)].map((b) => b.toString(16).padStart(2, '0')).join('');
    },

    /** Row-averaged linear luma profile along x of a window (geometry of printed lines). */
    profileX(o) {
      const r = render({ ...o, kind: 'f32', post: { vignette: 0, ditherLsb: 0, ...(o.post ?? {}) } });
      const P = new Float64Array(r.w);
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) P[x] += lumaLin(r, (y * r.w + x) * 4);
      return Array.from(P, (v) => v / r.h);
    },
    /** A single row / column profile of the f32 render (luma, sRGB-encoded green channel is enough for edge shape). */
    lineY(o, row) {
      const r = render({ ...o, kind: 'f32', post: { vignette: 0, ditherLsb: 0, ...(o.post ?? {}) } });
      const out = new Array(r.w);
      for (let x = 0; x < r.w; x++) out[x] = lumaLin(r, (row * r.w + x) * 4);
      return out;
    },
    /** The whole linear-luma plane (small windows only). */
    plane(o) {
      const r = render({ ...o, kind: 'f32', post: { vignette: 0, ditherLsb: 0, ...(o.post ?? {}) } });
      const P = new Float32Array(r.w * r.h);
      for (let i = 0; i < P.length; i++) P[i] = lumaLin(r, i * 4);
      return { w: r.w, h: r.h, data: Array.from(P) };
    },

    /**
     * Half-pixel alias index of a window (shimmer.mjs definition): the picture shifted by half a device pixel against the
     * bilinear prediction 0.5 (A(x) + A(x-1)); index = RMS residual / std of the picture. Both axes; the worse one is returned.
     * Luma of the sRGB-coded floats (like the PNG luma of the other gate scripts).
     */
    alias(o) {
      const base = { ...o, kind: 'f32', post: { vignette: 0, ditherLsb: 0, ...(o.post ?? {}) } };
      const A = render(base);
      const luma = (r) => { const L = new Float64Array(r.w * r.h); for (let i = 0; i < L.length; i++) L[i] = 255 * (0.2126 * r.data[i * 4] + 0.7152 * r.data[i * 4 + 1] + 0.0722 * r.data[i * 4 + 2]); return L; };
      const LA = luma(A);
      let m = 0;
      for (const v of LA) m += v;
      m /= LA.length;
      let s = 0;
      for (const v of LA) s += (v - m) * (v - m);
      const std = Math.sqrt(s / LA.length);
      const res = {};
      for (const [axis, sh] of [['x', [0.5, 0]], ['y', [0, 0.5]]]) {
        const C = luma(render({ ...base, shift: sh }));
        let rr = 0;
        let n = 0;
        for (let y = 1; y < A.h; y++) for (let x = 1; x < A.w; x++) {
          const i = y * A.w + x;
          const pred = axis === 'x' ? 0.5 * (LA[i] + LA[i - 1]) : 0.5 * (LA[i] + LA[i - A.w]);
          rr += (C[i] - pred) ** 2;
          n++;
        }
        res[axis] = Math.sqrt(rr / n) / Math.max(1e-6, std);
      }
      return { index: Math.max(res.x, res.y), x: res.x, y: res.y, std };
    },

    /** Mean linear luma over a physical window [x0,x1) x [y0,y1) mm (canvas mm) at a zoom, fractional pixel weights at its edge. */
    lumaMean(look, zoom, dpr, win) {
      const ppm = zoom * dpr * PX_PER_MM;
      const cx = (win[0] + win[2]) / 2;
      const cy = (win[1] + win[3]) / 2;
      const w = Math.ceil((win[2] - win[0]) * ppm) + 4;
      const h = Math.ceil((win[3] - win[1]) * ppm) + 4;
      const r = render({ look, zoom, dpr, w, h, centre: [cx, cy], kind: 'f32', post: { vignette: 0, ditherLsb: 0 } });
      // pixel (i, j) covers device [i, i+1) x [j, j+1); the window in device px
      const x0 = w / 2 - ((win[2] - win[0]) * ppm) / 2;
      const x1 = w / 2 + ((win[2] - win[0]) * ppm) / 2;
      const y0 = h / 2 - ((win[3] - win[1]) * ppm) / 2;
      const y1 = h / 2 + ((win[3] - win[1]) * ppm) / 2;
      let sum = 0;
      let wt = 0;
      for (let j = Math.floor(y0); j < Math.ceil(y1); j++) {
        const wy = Math.min(j + 1, y1) - Math.max(j, y0);
        for (let i = Math.floor(x0); i < Math.ceil(x1); i++) {
          const wx = Math.min(i + 1, x1) - Math.max(i, x0);
          const k = wx * wy;
          sum += k * lumaLin(r, (j * w + i) * 4);
          wt += k;
        }
      }
      return sum / wt;
    },

    /**
     * T1, the shadow model's offset and sign. Outward profile (mm from the caster's outline) of the extra darkening that the caster's
     * HEIGHT causes: R(d) = L(height h) / L(height ~0) on the receiver, same light, so print, grain and the contact line cancel and what is
     * left is the cast shadow's offset (h x the light's horizontal slope, away from the lamp) plus the wider ambient band.
     * caster 'card' (on the mat, h = DESK_CARD_HEIGHT_MM) or 'mat' (on the table, h = its thickness); edge right | bottom | left | top;
     * light override (dir). Returns { d: [mm], R: [ratio] } sampled at zoom 16 along the middle of the edge.
     */
    shadowProfile(o) {
      const spec = specOf(o.look);
      const r = o.caster === 'card' ? spec.card : spec.mat;
      const x0 = r.x;
      const y0 = r.y;
      const x1 = r.x + r.w;
      const y1 = r.y + r.h;
      const zoom = 16;
      const ppm = zoom * PX_PER_MM;
      const reach = 4.0;
      const back = 0.5;
      const thin = 16;
      let w;
      let h;
      let centre;
      let dOf;
      const horizontal = o.edge === 'right' || o.edge === 'left';
      if (o.edge === 'right') { const xa = x1 - back; w = Math.round((reach + back) * ppm); h = thin; centre = [xa + (w / ppm) / 2, (y0 + y1) / 2]; dOf = (i) => xa + (i + 0.5) / ppm - x1; }
      else if (o.edge === 'left') { const xa = x0 - reach; w = Math.round((reach + back) * ppm); h = thin; centre = [xa + (w / ppm) / 2, (y0 + y1) / 2]; dOf = (i) => x0 - (xa + (i + 0.5) / ppm); }
      else if (o.edge === 'bottom') { const ya = y1 - back; h = Math.round((reach + back) * ppm); w = thin; centre = [(x0 + x1) / 2, ya + (h / ppm) / 2]; dOf = (j) => ya + (j + 0.5) / ppm - y1; }
      else { const ya = y0 - reach; h = Math.round((reach + back) * ppm); w = thin; centre = [(x0 + x1) / 2, ya + (h / ppm) / 2]; dOf = (j) => y0 - (ya + (j + 0.5) / ppm); }
      const base = { look: o.look, zoom, dpr: 1, w, h, centre, kind: 'f32', post: { vignette: 0, ditherLsb: 0 }, light: o.light };
      const tall = o.caster === 'card' ? { cardH: D.DESK_CARD_HEIGHT_MM } : { matThick: spec.mat.thick };
      const flat = o.caster === 'card' ? { cardH: 0.001 } : { matThick: 0.001 };
      const A = render({ ...base, ...tall });
      const B = render({ ...base, ...flat });
      const n = horizontal ? w : h;
      const dd = [];
      const RR = [];
      for (let k = 0; k < n; k++) {
        let sa = 0;
        let sb = 0;
        let cnt = 0;
        for (let t = 0; t < thin; t++) {
          const i = horizontal ? (t * w + k) * 4 : (k * w + t) * 4;
          if (A.data[i + 3] === 0 && A.data[i] === 0 && A.data[i + 1] === 0 && A.data[i + 2] === 0) continue; // under the card
          sa += lumaLin(A, i);
          sb += lumaLin(B, i);
          cnt++;
        }
        if (!cnt) continue;
        dd.push(dOf(k));
        RR.push(sa / sb);
      }
      return { d: dd, R: RR };
    },

    /** G17: mat-local and table-local mm at one pixel against double precision. */
    precision(look, zoom, dpr, targetMatLocal, naive) {
      const spec = specOf(look);
      const ppm = zoom * dpr * PX_PER_MM;
      const w = 4;
      const h = 4;
      // canvas-mm point that must land on the centre of pixel (2, 2)
      const px = spec.mat.origin.x + targetMatLocal[0];
      const py = spec.mat.origin.y - targetMatLocal[1];
      const r = render({ look, zoom, dpr, w, h, centre: [px, py], kind: 'f32', probe: true, naive: !!naive });
      const view = r.view;
      const i = (1 * w + 2) * 4; // top-first row 1 / column 2: frag (2.5, 1.5 from the top)
      const gotMat = [r.data[i], r.data[i + 1]];
      const gotTab = [r.data[i + 2], r.data[i + 3]];
      // double precision: the same formulas
      const ox = view.panX * dpr;
      const oy = view.panY * dpr;
      const fdx = 2 + 0.5;
      const fdy = 1 + 0.5;
      const pcx = (fdx - ox) / ppm;
      const pcy = (fdy - oy) / ppm;
      const expMat = [pcx - spec.mat.origin.x, spec.mat.origin.y - pcy];
      const expTab = [expMat[0] + spec.table.offset.x, expMat[1] + spec.table.offset.y];
      return {
        matErrPx: Math.max(Math.abs(gotMat[0] - expMat[0]), Math.abs(gotMat[1] - expMat[1])) * ppm,
        tabErrPx: Math.max(Math.abs(gotTab[0] - expTab[0]), Math.abs(gotTab[1] - expTab[1])) * ppm,
        gotMat, expMat, ppm,
      };
    },
    hlslLength() {
      if (!dbg) return null;
      const v = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(v, D.DESK_VS);
      gl.compileShader(v);
      const f = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(f, D.DESK_FS);
      gl.compileShader(f);
      return (dbg.getTranslatedShaderSource(f) || '').length;
    },
    hlslText() {
      if (!dbg) return null;
      const v = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(v, D.DESK_VS);
      gl.compileShader(v);
      const f = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(f, curFs);
      gl.compileShader(f);
      const p = gl.createProgram();
      gl.attachShader(p, v);
      gl.attachShader(p, f);
      gl.linkProgram(p);
      const tr = dbg.getTranslatedShaderSource(f);
      return tr && tr.length ? tr : `DIAG compile=${gl.getShaderParameter(f, gl.COMPILE_STATUS)} link=${gl.getProgramParameter(p, gl.LINK_STATUS)} log=${gl.getShaderInfoLog(f)}`;
    },
  };
  return window.__dk.info();
}

// ------------------------------------------------------------------------------------------------ node side
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};

/** Centroid positions (pixel units) of the peaks of a profile above a threshold fraction of its range. */
function peaks(P, minGapPx) {
  const sorted = [...P].sort((a, b) => a - b);
  const base = sorted[Math.floor(sorted.length * 0.4)];
  const top = sorted[sorted.length - 1];
  const thr = base + 0.3 * (top - base);
  const out = [];
  let i = 0;
  while (i < P.length) {
    if (P[i] > thr) {
      let j = i;
      while (j < P.length && P[j] > thr) j++;
      // extend a little for the full peak (centroid over the half-height crossing region plus margin)
      const a = Math.max(0, i - 2);
      const b = Math.min(P.length, j + 2);
      let s = 0;
      let c = 0;
      for (let k = a; k < b; k++) { const v = Math.max(0, P[k] - base); s += v; c += v * (k + 0.5); }
      let pk = a;
      for (let k = a; k < b; k++) if (P[k] > P[pk]) pk = k;
      out.push({ x: c / s, peak: P[pk] - base, i0: a, i1: b, base });
      i = j;
    } else i++;
  }
  return out;
}
/** FWHM (pixels) of a peak of a profile with linear interpolation at the half level. */
function fwhm(P, pk) {
  const half = pk.base + 0.5 * pk.peak;
  let c = Math.round(pk.x - 0.5);
  let lo = c;
  while (lo > 0 && P[lo] > half) lo--;
  let hi = c;
  while (hi < P.length - 1 && P[hi] > half) hi++;
  const xl = lo + (half - P[lo]) / (P[lo + 1] - P[lo]) + 0.5;
  const xr = hi - 1 + (P[hi - 1] - half) / (P[hi - 1] - P[hi]) + 0.5;
  return xr - xl;
}
/** 10 to 90 % width (px) of the first transition between a start plateau and an end plateau of a profile segment. */
function edgeWidth(seg) {
  const n = seg.length;
  const a = median(seg.slice(0, 4));
  const b = median(seg.slice(n - 4));
  const lo = a + 0.1 * (b - a);
  const hi = a + 0.9 * (b - a);
  const dir = Math.sign(b - a);
  const cross = (lvl) => {
    for (let i = 1; i < n; i++) if ((seg[i - 1] - lvl) * dir <= 0 && (seg[i] - lvl) * dir > 0) return i - 1 + (lvl - seg[i - 1]) / (seg[i] - seg[i - 1]);
    return NaN;
  };
  return Math.abs(cross(hi) - cross(lo));
}
const crossAt = (seg, lvl, from = 0) => {
  for (let i = Math.max(1, from); i < seg.length; i++) if ((seg[i - 1] - lvl) * (seg[i] - lvl) <= 0 && seg[i] !== seg[i - 1]) return i - 1 + (lvl - seg[i - 1]) / (seg[i] - seg[i - 1]) + 0.5;
  return NaN;
};

async function main() {
  const browser = await chromium.launch({ channel: 'msedge', headless: !has('headed'), args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
  let page;
  try {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 300 } });
    page = await ctx.newPage();
    page.on('pageerror', (e) => console.error('[pageerror]', String(e.message).slice(0, 500)));
    await page.route(`${BASE}/__desk.html`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>desk</title><body></body>' }));
    await page.goto(`${BASE}/__desk.html`, { waitUntil: 'load', timeout: 60000 });
    const inf = await page.evaluate(pageSetup);
    console.log(`renderer: ${inf.renderer}; DESK_FS ${inf.fsChars} chars, ${inf.uniforms} uniforms; out ${OUT}`);
    const dk = (fn, ...args) => page.evaluate(([f, a]) => window.__dk[f](...a), [fn, args]);
    if (opt('hack')) {
      await dk('hack', String(opt('hack')).split('@@').map((p) => p.split('=>')));
      console.log(`hacked: ${opt('hack')}`);
    }
    const K = await dk('constants');
    const PPM = K.pxPerMm;

    // ------------------------------------------------------------------ sheets
    if (want('sheets')) {
      const ZOOMS = QUICK ? [0.1, 1, 8] : [0.03, 0.1, 0.3, 1, 4, 8, 32];
      const FOCUS = { 0.03: 'mat', 0.1: 'mat', 0.3: 'mat', 1: 'cardBR', 4: 'matLL', 8: 'matL', 32: 'grid' };
      for (const look of LOOKS) {
        for (const dpr of QUICK ? [1] : [1, 2]) {
          const tiles = [];
          for (const z of ZOOMS) {
            const centre = await dk('focus', look, FOCUS[z]);
            const w = Math.round(1440 * dpr * (dpr === 2 ? 0.5 : 1));
            const h = Math.round(900 * dpr * (dpr === 2 ? 0.5 : 1));
            const r = await dk('png', { look, zoom: z, dpr, w, h, centre });
            const buf = Buffer.from(r.b64, 'base64');
            const img = decodePng(buf);
            writeFileSync(join(OUT, `view-${look}-z${z}-dpr${dpr}.png`), buf);
            tiles.push(img);
          }
          const cw = dpr === 1 ? 480 : 400;
          const chh = dpr === 1 ? 300 : 250;
          const sh = sheet(tiles, 4, cw, chh, 4);
          savePng(join(OUT, `sheet-${look}-dpr${dpr}.png`), sh);
        }
        console.log(`sheets written for ${look}`);
      }
    }

    // ------------------------------------------------------------------ crop (debug / look review): --mx --my (mat-local mm, y up; --top: my measured down from the top edge) --zoom --dpr --w --h --name --light x,y,z
    if (ONLY && ONLY.includes('crop')) {
      for (const look of LOOKS) {
        const spec = await dk('spec', look);
        const m = spec.mat;
        const mx = Number(opt('mx', 100));
        const my = Number(opt('my', 100));
        const myUp = has('top') ? m.h - my : my;
        const dpr = Number(opt('dpr', 1));
        const light = opt('light') ? { dir: String(opt('light')).split(',').map(Number) } : undefined;
        const r = await dk('png', { look, zoom: Number(opt('zoom', 8)), dpr, w: Number(opt('w', 960)), h: Number(opt('h', 600)), centre: [m.origin.x + mx, m.origin.y - myUp], light });
        const f = join(OUT, `crop-${String(opt('name', 'x'))}-${look}.png`);
        writeFileSync(f, Buffer.from(r.b64, 'base64'));
        console.log(`wrote ${f}`);
      }
    }

    // ------------------------------------------------------------------ dumpfs (debug): write the (hacked) fs / vs sources for compilebench --snippet
    if (ONLY && ONLY.includes('dumpfs')) {
      const t = await dk('fsText');
      writeFileSync(join(OUT, 'fs.glsl'), t.fs);
      writeFileSync(join(OUT, 'vs.glsl'), t.vs);
      console.log(`wrote ${join(OUT, 'fs.glsl')}`);
    }

    if (ONLY && ONLY.includes('hlsl')) {
      const h = await dk('hlslText');
      writeFileSync(join(OUT, 'fs.hlsl.txt'), h ?? '');
      console.log(`HLSL  chars -> `);
    }

    // ------------------------------------------------------------------ colprof (debug): row-averaged luma down the table window used by the alias check (--zoom)
    if (ONLY && ONLY.includes('colprof')) {
      const look = LOOKS[0];
      const m = (await dk('spec', look)).mat;
      const zoom = Number(opt('zoom', 0.25));
      const ppm = zoom * PPM;
      const pl = await dk('plane', { look, zoom, dpr: 1, w: 240, h: 160, centre: [m.x + m.w + 40 + 120 / ppm, m.y + m.h / 2] });
      const out = [];
      for (let y = 0; y < pl.h; y++) { let s = 0; for (let x = 0; x < pl.w; x++) s += pl.data[y * pl.w + x]; out.push((s / pl.w * 255).toFixed(2)); }
      console.log(out.join(' '));
    }

    // ------------------------------------------------------------------ dump (debug): the left edge profile in mm
    if (ONLY && ONLY.includes('dump')) {
      const look = LOOKS[0];
      const spec = await dk('spec', look);
      const m = spec.mat;
      const zoom = Number(opt('zoom', 8));
      const ppm = zoom * PPM;
      const w = Math.round(5 * ppm);
      const L = await dk('lineY', { look, zoom, dpr: 1, w, h: 4, centre: [m.x + 0.5, m.y + m.h / 2], light: opt('light') ? { dir: String(opt('light')).split(',').map(Number) } : opt('overhead') ? { dir: [0, 0, 1] } : undefined }, 2);
      const x0 = m.x + 0.5 - w / ppm / 2;
      const out = [];
      for (let i = 0; i < L.length; i += Math.max(1, Math.round(0.05 * ppm))) out.push(`${(x0 + i / ppm - m.x).toFixed(2)}:${(L[i] * 1000).toFixed(0)}`);
      console.log(out.join(' '));
    }

    // ------------------------------------------------------------------ geometry
    if (want('geometry')) {
      for (const look of LOOKS) {
        const spec = await dk('spec', look);
        const m = spec.mat;
        const lane = spec.scrapLane.rect; // free mat on the scrap side
        const overhead = { dir: [0, 0, 1] };
        // 10 mm grid spacing and widths, window in the scrap lane at mat-local y 101.5 .. 103.5 (between the 100 and 105 mm lines)
        const x0mm = Math.max(lane.x + 6, m.origin.x + 330);
        const matY = m.origin.y - 102.5;
        for (const zoom of QUICK ? [4] : [1, 4, 8]) {
          const ppm = zoom * PPM;
          const wMm = Math.min(Math.floor(((m.x + m.w) - 14 - x0mm) / 10) * 10 - 2, 4090 / ppm);
          const w = Math.round(wMm * ppm);
          const cxm = x0mm + wMm / 2 + 1;
          const P = await dk('profileX', { look, zoom, dpr: 1, w, h: 20, centre: [cxm, matY], light: overhead });
          const pk = peaks(P, 5);
          // peaks that are whole (not cut by the window ends)
          const whole = pk.filter((p) => p.i0 > 3 && p.i1 < P.length - 3);
          const xs = whole.map((p) => p.x / ppm); // mm from the window's left edge
          const spacings = xs.slice(1).map((v, i) => v - xs[i]);
          const matX = (p) => (cxm - w / ppm / 2) + p.x / ppm; // canvas mm of a peak
          // classify bold lines: mat-local x multiple of 50
          const widths = { fine: [], bold: [] };
          for (const p of whole) {
            const local = matX(p) - m.origin.x;
            const isBold = Math.abs(local / 50 - Math.round(local / 50)) < 0.01;
            widths[isBold ? 'bold' : 'fine'].push(fwhm(P, p) / ppm);
          }
          const sp = median(spacings);
          const wf = median(widths.fine);
          const wb = median(widths.bold);
          check(`geometry ${look} zoom ${zoom}: 10 mm grid spacing +-1 %`, spacings.length >= 2 && Math.abs(sp / 10 - 1) <= 0.01, { spacing: sp, n: whole.length });
          check(`geometry ${look} zoom ${zoom}: fine line width ${m.lineMm} +-15 %`, Math.abs(wf / m.lineMm - 1) <= 0.15, { width: wf, n: widths.fine.length });
          if (widths.bold.length) check(`geometry ${look} zoom ${zoom}: 50 mm bold line width ${m.boldMm} +-15 %`, Math.abs(wb / m.boldMm - 1) <= 0.15, { width: wb, n: widths.bold.length });
          else info(`geometry ${look} zoom ${zoom}: no 50 mm line inside the window`, { n: whole.length });
        }

        // Edge measurements read a row of the f32 render; the row sits at mat-local y = h/2 - 0.5 (between two 1 mm ticks).
        const rowCy = m.y + m.h / 2 + 0.5;
        const maxOf = (a) => a.reduce((x, y) => (y > x ? y : x), -Infinity);
        const minOf = (a) => a.reduce((x, y) => (y < x ? y : x), Infinity);
        const argmaxAbsD = (L, i0, i1) => {
          let best = Math.max(1, i0);
          for (let i = Math.max(1, i0); i < Math.min(L.length, i1); i++) if (Math.abs(L[i] - L[i - 1]) > Math.abs(L[best] - L[best - 1])) best = i;
          return best;
        };
        /** Position (px, edge between samples) of the steepest step in [i0, i1) and its ramp width (value change over +-3 px / max slope). */
        const step = (L, i0, i1) => {
          const i = argmaxAbsD(L, i0, i1);
          const slope = Math.abs(L[i] - L[i - 1]);
          const a = L[Math.max(0, i - 4)];
          const b = L[Math.min(L.length - 1, i + 3)];
          return { x: i, width: Math.abs(b - a) / Math.max(1e-12, slope) };
        };

        // mat outline: overhead light, zoom 4, the rim -> bevel step (d = 0) at the left and right edge
        {
          const zoom = 4;
          const ppm = zoom * PPM;
          const w = Math.round(6 * ppm);
          const xs = [];
          for (const xEdge of [m.x, m.x + m.w]) {
            const left = xEdge === m.x;
            const x0 = xEdge - 3;
            const L = await dk('lineY', { look, zoom, dpr: 1, w, h: 4, centre: [x0 + 3, rowCy], light: overhead }, 2);
            // inside the mat the first strong step towards the edge is d = 0 (bevel lit, rim dark): search +-0.4 mm around the edge
            const c = Math.round(3 * ppm);
            const s = step(L, c - Math.round(0.4 * ppm), c + Math.round(0.4 * ppm));
            xs.push(x0 + s.x / ppm);
            void left;
          }
          const widthMm = xs[1] - xs[0];
          check(`geometry ${look}: mat outer size ${m.w} mm +-0.5 (rim to bevel step, overhead light)`, Math.abs(widthMm - m.w) <= 0.5, { measured: widthMm });
        }

        // corner radius: along the diagonal of the lower-left corner at zoom 4 the rim -> bevel step is r (sqrt2 - 1) from the sharp corner
        {
          const zoom = 4;
          const ppm = zoom * PPM;
          const cxm = m.x + 6;
          const cyl = m.y + m.h - 6;
          const w = Math.round(16 * ppm);
          // a low light from the lower left lights the corner's bevel and rim on every look (dark mats show almost no step under an overhead light)
          const pl = await dk('plane', { look, zoom, dpr: 1, w, h: w, centre: [cxm, cyl], light: { dir: [-0.6, 0.6, 0.52] } });
          const cornerX = w / 2 - (cxm - m.x) * ppm;
          const cornerY = w / 2 + (m.y + m.h - cyl) * ppm;
          const diag = [];
          for (let t = 0; t < 14 * ppm; t += 0.5) {
            const x = Math.round(cornerX + t * Math.SQRT1_2);
            const y = Math.round(cornerY - t * Math.SQRT1_2);
            if (x < 0 || y < 0 || x >= w || y >= w) break;
            diag.push(pl.data[y * w + x]);
          }
          // the outer silhouette (table to lip, the side face adds K.side mm of the same corner): sharp corner to arc = (sqrt2 - 1) r - side
          const t0 = (Math.SQRT2 - 1) * m.radius - K.side;
          const sOut = step(diag, Math.round((t0 - 0.6) * ppm * 2), Math.round((t0 + 0.6) * ppm * 2));
          // on a dark table the outer step can be weak: the rim -> bevel step (d = 0) at (sqrt2 - 1) r is the second witness; the stronger one wins
          const t1 = (Math.SQRT2 - 1) * m.radius;
          const sIn = step(diag, Math.round((t1 - 0.6) * ppm * 2), Math.round((t1 + 0.6) * ppm * 2));
          const mag = (s) => Math.abs(diag[s.x] - diag[s.x - 1]);
          // a wood table has hard grain lines of about the same step height as the table -> lip step: the outer witness would pick a grain line, so the
          // inner one (inside the mat, immune to the table's pattern) decides there
          const r = spec.table.kind !== 'wood' && mag(sOut) >= mag(sIn) ?((sOut.x * 0.5) / ppm + K.side) / (Math.SQRT2 - 1) : ((sIn.x * 0.5) / ppm) / (Math.SQRT2 - 1);
          check(`geometry ${look}: corner radius ${m.radius} mm +-0.5`, Math.abs(r - m.radius) <= 0.5, { radius: r });
        }

        // mat edge width (table -> lip step, light from the upper left like the default) and the bevel band 0.6 mm (low light from the left)
        for (const [zoom, dpr] of QUICK ? [[8, 1]] : [[1, 1], [4, 1], [8, 1], [8, 2], [32, 1]]) {
          const ppm = zoom * dpr * PPM;
          const w = Math.min(4000, Math.round(5 * ppm));
          const L = await dk('lineY', { look, zoom, dpr, w, h: 4, centre: [m.x + 0.5, rowCy], light: overhead }, 2);
          const iEdge = Math.round(2.0 * ppm); // the window starts 2 mm left of the mat's left edge
          // table -> lip is at d = 1 mm outside the edge: 1 mm left of iEdge
          const sEdge = step(L, iEdge - Math.round(1.4 * ppm), iEdge - Math.round(0.6 * ppm));
          check(`geometry ${look} zoom ${zoom} dpr ${dpr}: mat edge ramp (table to lip) <= 1.5 device px`, sEdge.width <= 1.5, { ramp: sEdge.width });
          if (zoom >= 8) {
            const Lb = await dk('lineY', { look, zoom, dpr, w, h: 4, centre: [m.x + 0.5, rowCy], light: { dir: [-0.8, 0, 0.6] } }, 2);
            // The mat's top edge (d = 0) is at iEdge by construction (the outer-size gate above measures it independently). Since the
            // side face became a soft gradient with a rounded lit lip (D2) the lip meets the bevel without a step, so there is no
            // rim -> bevel step to measure from: the band is taken from the true edge position to the bevel -> top step.
            const s1 = { x: iEdge, width: step(Lb, iEdge - Math.round(0.4 * ppm), iEdge + Math.round(0.3 * ppm)).width };
            // the bevel -> top step: the first step in the window that reaches half of the window's strongest (grain steps come later)
            const w0 = s1.x + Math.round(0.4 * ppm);
            const w1 = s1.x + Math.round(0.85 * ppm);
            const sMax = Math.abs(Lb[argmaxAbsD(Lb, w0, w1)] - Lb[argmaxAbsD(Lb, w0, w1) - 1]);
            let s2 = { x: w0 };
            for (let i = w0; i < w1; i++) if (Math.abs(Lb[i] - Lb[i - 1]) >= 0.5 * sMax) { s2 = { x: i }; break; }
            const bevel = (s2.x - s1.x) / ppm;
            check(`geometry ${look} zoom ${zoom} dpr ${dpr}: bevel band 0.6 mm +-20 %`, Math.abs(bevel / 0.6 - 1) <= 0.2, { bevel, ramp: s1.width, s1: (s1.x - iEdge) / ppm, s2: (s2.x - iEdge) / ppm });
          }
        }

        // ruler digit: height 4 mm +-10 % (zoom 8), legible at >= 3 px (zoom 0.1)
        {
          const zoom = 8;
          const ppm = zoom * PPM;
          // the numeral "1" of the 10 cm label is at mat-local x = 100; digits are centred 8.5 mm below the top edge. "10" has two digits: use the label "30"
          const cx = m.origin.x + 30 * 10;
          const cy = m.origin.y - m.h + 8.5;
          const w = Math.round(6 * ppm);
          const pl = await dk('plane', { look, zoom, dpr: 1, w, h: Math.round(5.6 * ppm), centre: [cx, cy], light: overhead });
          const base = median(pl.data);
          let lo = pl.h;
          let hi = 0;
          const thr = (maxOf(pl.data) + base) / 2;
          // rows carrying ink: more than 0.4 mm of bright pixels in a row (a stroke), so specks and scars do not count
          for (let y = 0; y < pl.h; y++) {
            let n = 0;
            for (let x = 0; x < pl.w; x++) if (pl.data[y * pl.w + x] > thr) n++;
            if (n > 0.8 * ppm) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
          }
          const hMm = (hi - lo + 1) / ppm;
          check(`geometry ${look}: ruler digit height 4 mm +-10 % (zoom 8)`, Math.abs(hMm / 4 - 1) <= 0.1, { height: hMm });
          // legibility: at zoom 0.1 the digit is 4.7 px tall; the label band must show ink, the gap between two labels must not
          const z2 = 0.1;
          const ppm2 = z2 * PPM;
          const bw = Math.round(6 * ppm2);
          const bh = Math.round(4.6 * ppm2);
          const band = await dk('plane', { look, zoom: z2, dpr: 1, w: bw, h: bh, centre: [cx, cy], light: overhead });
          const gap = await dk('plane', { look, zoom: z2, dpr: 1, w: bw, h: bh, centre: [cx + 5, cy], light: overhead });
          const gap2 = await dk('plane', { look, zoom: z2, dpr: 1, w: bw, h: bh, centre: [cx - 5, cy], light: overhead });
          const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
          const shift = Math.abs(mean(band.data) - 0.5 * (mean(gap.data) + mean(gap2.data))) / (0.5 * (mean(gap.data) + mean(gap2.data)));
          check(`geometry ${look}: ruler numerals legible at 3 px or more (digit ${(4 * ppm2).toFixed(1)} px at zoom 0.1: label band mean differs from the gaps by ${(shift * 100).toFixed(1)} %, needs >= 6 %)`, shift >= 0.06, { shift });
        }

        // whole mat and table visible at zoom 0.15 (1440 x 900)
        {
          const zoom = 0.15;
          const ppm = zoom * PPM;
          const cx = m.x + m.w / 2;
          const cy = m.y + m.h / 2;
          const w = 1440;
          const h = 900;
          // the picture itself (default light): find the mat's left and right edge in the middle row by the strongest step
          // within 6 px of where the spec puts them, and check the table is on screen on all four sides
          const mid = await dk('lineY', { look, zoom, dpr: 1, w, h, centre: [cx, cy], light: overhead }, Math.round(h / 2));
          const left = (w / 2) - (m.w / 2) * ppm;
          const right = (w / 2) + (m.w / 2) * ppm;
          const top = (h / 2) - (m.h / 2) * ppm;
          const bottom = (h / 2) + (m.h / 2) * ppm;
          const near = (L, x) => { const i0 = Math.round(x) - 6; let b = i0 + 1; for (let i = i0 + 1; i < i0 + 12; i++) if (Math.abs(L[i] - L[i - 1]) > Math.abs(L[b] - L[b - 1])) b = i; return b; };
          const eL = near(mid, left);
          const eR = near(mid, right);
          const tab = median(mid.slice(0, 20));
          const mat = median(mid.slice(Math.round(w / 2 - 20), Math.round(w / 2 + 20)));
          const contrast = Math.abs(tab - mat) / Math.max(tab, mat);
          const edgeErr = Math.max(Math.abs(eL - left), Math.abs(eR - right));
          check(`geometry ${look}: whole mat and table visible at zoom 0.15 (margins L ${left.toFixed(0)} R ${(w - right).toFixed(0)} T ${top.toFixed(0)} B ${(h - bottom).toFixed(0)} px; edges found within ${edgeErr.toFixed(1)} px of the spec; table/mat contrast ${(contrast * 100).toFixed(0)} %)`, Math.min(left, w - right, top, h - bottom) >= 60 && contrast > 0.03 && edgeErr <= 3, { contrast, minMargin: Math.min(left, w - right, top, h - bottom), edgeErr });
        }
      }
    }

    // ------------------------------------------------------------------ alias index
    if (want('alias')) {
      for (const look of LOOKS) {
        const spec = await dk('spec', look);
        const m = spec.mat;
        const lane = spec.scrapLane.rect;
        for (const zoom of QUICK ? [0.03, 0.1, 0.25] : [0.03, 0.06, 0.1, 0.15, 0.25]) {
          const ppm = zoom * PPM;
          // mat window: the scrap lane, inside 14 mm of every edge, at most 240 x 160 device px
          const laneX0 = lane.x + 6;
          const laneX1 = m.x + m.w - 14;
          const wMat = Math.min(240, Math.floor((laneX1 - laneX0) * ppm));
          const hMat = Math.min(160, Math.floor((m.h - 28 - 24) * ppm));
          const rm = await dk('alias', { look, zoom, dpr: 1, w: wMat & ~1, h: hMat & ~1, centre: [(laneX0 + laneX1) / 2, m.y + m.h / 2] });
          check(`alias ${look} mat at zoom ${zoom} (<= 0.12)`, rm.index <= 0.12, { index: rm.index, x: rm.x, y: rm.y, std: rm.std, window: `${wMat}x${hMat}` });
          // table window: right of the mat, 40 mm clear
          const tx = m.x + m.w + 40;
          const wTab = 240;
          const rt = await dk('alias', { look, zoom, dpr: 1, w: wTab, h: 160, centre: [tx + (wTab / ppm) / 2, m.y + m.h / 2] });
          check(`alias ${look} table at zoom ${zoom} (<= 0.12)`, rt.index <= 0.12, { index: rt.index, x: rt.x, y: rt.y, std: rt.std });
        }
      }
    }

    // ------------------------------------------------------------------ mean luma
    if (want('luma')) {
      for (const look of LOOKS) {
        const spec = await dk('spec', look);
        const m = spec.mat;
        const lane = spec.scrapLane.rect;
        const matWin = [lane.x + 40, m.y + 60, lane.x + 40 + 100, m.y + 60 + 100];
        const tabWin = [m.x + m.w + 40, m.y + m.h / 2 - 50, m.x + m.w + 40 + 100, m.y + m.h / 2 + 50];
        for (const [name, win] of [['mat', matWin], ['table', tabWin]]) {
          const ref = await dk('lumaMean', look, 1, 1, win);
          const out = [];
          for (const z of QUICK ? [0.03, 0.1, 0.3, 0.7] : [0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.7]) out.push([z, (await dk('lumaMean', look, z, 1, win)) / ref]);
          const worst = Math.max(...out.map(([, r]) => Math.abs(r - 1)));
          check(`luma ${look} ${name} mean linear luma across zoom 0.03 .. 0.7 within +-2 %`, worst <= 0.02, { worstPct: worst * 100, at: out.reduce((a, b) => (Math.abs(b[1] - 1) > Math.abs(a[1] - 1) ? b : a))[0], ref, series: out.map(([z, r]) => `${z}:${((r - 1) * 100).toFixed(1)}`).join(' ') });
        }
      }
    }

    // ------------------------------------------------------------------ shadow offset and sign (T1)
    if (want('shadow')) {
      // The cast shadow of a caster of height h falls AWAY from the lamp by h x (horizontal slope of the light): the card on the mat
      // (h 1.2 mm) and the mat on the table (h 3 mm). Measured as the extra darkening that the height causes (see shadowProfile): its
      // width past the outline on the four sides, for the default lamp (upper left) and for the mirrored lamp (lower right). A sign
      // flip of the model, a swapped axis or a lost offset all change these numbers.
      const lamp = { dir: [-0.4064, -0.4064, 0.8192] };
      const mirrored = { dir: [0.4064, 0.4064, 0.8192] };
      const slope = 0.4064 / 0.8192;
      const dir = { right: [1, 0], bottom: [0, 1], left: [-1, 0], top: [0, -1] };
      for (const look of LOOKS) {
        for (const [caster, h, d0] of [['card', 1.2, 0.0], ['mat', 3.0, 1.0]]) {
          const expect = Math.max(0.1, slope * h - d0);   // the part of the shifted edge that shows (the mat's 1 mm side face hides the first millimetre)
          const widths = {};
          for (const [lname, light] of [['lamp upper left', lamp], ['lamp lower right', mirrored]]) {
            for (const edge of ['right', 'bottom', 'left', 'top']) {
              const p = await dk('shadowProfile', { look, caster, edge, light });
              const far = median(p.R.filter((_, i) => p.d[i] > 3.0));
              let width = 0;
              for (let i = 1; i < p.d.length; i++) {
                if (p.d[i] < d0) continue;
                width += Math.max(0, 1 - p.R[i] / far) * Math.abs(p.d[i] - p.d[i - 1]);
              }
              widths[`${lname}|${edge}`] = width;
            }
          }
          const show = Object.fromEntries(Object.entries(widths).map(([k, v]) => [k.replace('lamp ', '').replace(' ', '_'), v]));
          info(`shadow ${look} ${caster}: extra darkening width (mm) per side, visible shift ${expect.toFixed(2)} mm away from the lamp (height ${h} mm x slope ${slope.toFixed(3)})`, show);
          // away from the lamp: the width is about h x slope (the ambient band adds a little on every side); toward the lamp: no shifted shadow
          for (const [lname, sgn] of [['lamp upper left', 1], ['lamp lower right', -1]]) {
            for (const edge of ['right', 'bottom', 'left', 'top']) {
              const away = (dir[edge][0] + dir[edge][1]) * sgn > 0;
              const wdt = widths[`${lname}|${edge}`];
              if (away) check(`shadow ${look} ${caster} ${edge}, ${lname}: shadow falls away from the lamp by ${expect.toFixed(2)} mm (width in ${(0.6 * expect).toFixed(2)} .. ${(1.4 * expect).toFixed(2)} mm)`, wdt >= 0.6 * expect && wdt <= 1.4 * expect, { width: wdt });
              else check(`shadow ${look} ${caster} ${edge}, ${lname}: no shifted shadow on the lamp's side (width <= ${(0.4 * expect).toFixed(2)} mm)`, wdt <= 0.4 * expect, { width: wdt });
            }
          }
        }
      }
    }

    // ------------------------------------------------------------------ determinism, precision
    if (want('determinism')) {
      for (const look of LOOKS) {
        const o = { look, zoom: 1, dpr: 1, w: 640, h: 400, centre: await dk('focus', look, 'matLL') };
        const a = await dk('hash', o, false);
        const b = await dk('hash', o, false);
        const c = await dk('hash', o, true);
        const o2 = { ...o, zoom: 0.1, centre: await dk('focus', look, 'mat') };
        const d1 = await dk('hash', o2, false);
        const d2 = await dk('hash', o2, true);
        check(`determinism ${look}: identical hashes (twice, and after a fresh compile)`, a === b && b === c && d1 === d2, { a: a.slice(0, 12), c: c.slice(0, 12) });
      }
    }
    if (want('precision')) {
      const look = LOOKS[0];
      const split = await dk('precision', look, 32, 2, [700.123, 249.777], false);
      const naive = await dk('precision', look, 32, 2, [700.123, 249.777], true);
      info('precision: naive single-float origin', { matErrPx: naive.matErrPx, tabErrPx: naive.tabErrPx });
      check(`precision (G17) zoom 32, dpr 2, mat point 700 mm from the origin: lattice phase error <= 0.1 px`, split.matErrPx <= 0.1 && split.tabErrPx <= 0.1, { matErrPx: split.matErrPx, tabErrPx: split.tabErrPx, ppm: split.ppm });
    }

    // ------------------------------------------------------------------ compile (a child process: its own browser, cold)
    if (want('compile')) {
      const json = join(OUT, 'compile.json');
      const args = [join(HERE, 'compilebench.mjs'), '--module', '/src/render/shaders/desk.ts', '--fs', 'DESK_FS', '--vs', 'DESK_VS', '--label', 'render-desk', '--versus', 'render-table,render-present', '--program', 'render-table', '--runs', String(Math.max(5, RUNS)), '--attempts', '3', '--json', json, '--base', BASE];
      console.log('compilebench:', args.slice(1).join(' '));
      const r = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 900000 });
      process.stdout.write(r.stdout ?? '');
      if (r.stderr) process.stderr.write(r.stderr);
      if (existsSync(json)) {
        const res = JSON.parse(readFileSync(json, 'utf8')).results;
        const d = res['render-desk'];
        const t = res['render-table'];
        const ratio = d.median / t.median;
        const hRatio = d.hlslFs && t.hlslFs ? d.hlslFs / t.hlslFs : null;
        check(`compile: render-desk cold compile median of ${d.runs.length} runs <= 0.50 x render-table (Z17)`, ratio <= 0.5, { ratio, deskMs: d.median, tableMs: t.median, deskMin: d.min, tableMin: t.min, hlslDesk: d.hlslFs, hlslTable: t.hlslFs, hlslRatio: hRatio });
        if (hRatio !== null) info('compile: translated HLSL length of render-desk against render-table (a proxy, informational since Z17)', { hRatio, hlslDesk: d.hlslFs, hlslTable: t.hlslFs });
      } else row('FAIL', 'compile: compilebench produced no result');
    }
  } finally {
    await browser.close();
  }
  writeFileSync(join(OUT, 'desk-harness.json'), JSON.stringify({ rows }, null, 1));
  console.log(failed ? `${failed} check(s) FAILED` : 'all checks passed');
  process.exitCode = failed ? 1 : 0;
}

main().catch((e) => {
  console.error(String(e?.stack ?? e));
  process.exit(2);
});
