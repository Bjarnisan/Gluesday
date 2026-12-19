#!/usr/bin/env node
/**
 * App-independent repro of the driver-state dependence: two tiny programs of our own (no Renderer, no project).
 *   P  writes a deterministic pattern into a half-float colour target T (a full-screen draw, optionally with blending);
 *   Q  reads T by texelFetch (2 x 2 block), applies pow(x, 2.2) per tap, averages, writes a half-float target L
 *      (the shape of the capture stage's 'lin' pass).
 * The loop is  P -> Q -> read L  (and the same with P drawn into ANOTHER target, or with no P at all). If L's hash changes
 * between iterations although T's content never does, the GPU / ANGLE / driver changed what Q computes.
 *
 *   node tests/diag/gpu-variant.mjs [--runs 4] [--iters 8] [--mode rewrite|other|none|blit] [--size 1792x2432] [--blend]
 */
import { flag, has, log, withDemo } from '../zoom/lib.mjs';

const RUNS = Number(flag('runs', 4)), ITERS = Number(flag('iters', 8)), MODE = String(flag('mode', 'rewrite'));
const [SW, SH] = String(flag('size', '1792x2432')).split('x').map(Number);

async function pageSide(spec) {
  const e = window.__engine, r = e.renderer, kit = r.kit, gl = kit.gl;
  await e.whenWarm();
  await e.whenIdle();
  const fin = await import('/src/render/shaders/finish.ts');
  const com = await import('/src/render/shaders/common.ts');
  const VS = fin.FULLSCREEN_VS;
  const PFS = `${com.HEADER}
out vec4 o;
uniform vec2 u_size;
void main() {
  vec2 p = gl_FragCoord.xy / u_size;
  // a smooth pattern with sub-half-float detail, like a lit paper: values 0.35..0.95, so pow(x, 2.2) is non-trivial
  float v = 0.65 + 0.3 * sin(p.x * 91.7 + p.y * 37.3) * cos(p.y * 53.1 - p.x * 11.9) + 0.0007 * sin(gl_FragCoord.x * 1.37 + gl_FragCoord.y * 0.91);
  o = vec4(v, v * 0.97 + 0.02, v * 0.9 + 0.05, 1.0);
}`;
  const QFS = `${com.HEADER}
out vec4 o;
uniform sampler2D u_src;
${com.COLOR}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) * 2;
  vec3 s = vec3(0.0);
  for (int i = 0; i < 4; i++) s += toLin(texelFetch(u_src, p + ivec2(i & 1, i >> 1), 0).rgb);
  o = vec4(min(s * 0.25, vec3(16.0)), 1.0);
}`;
  const f16 = { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
  const T = kit.target(spec.w, spec.h, [f16]);
  const T2 = kit.target(spec.w, spec.h, [f16]);
  const L = kit.target(spec.w >> 1, spec.h >> 1, [f16]);
  const P = kit.program('diag-p', VS, PFS), Q = kit.program('diag-q', VS, QFS);
  const hex = async (u8) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', u8)), (b) => b.toString(16).padStart(2, '0')).join('');
  const readF = (t, w, h) => { t.bind(); const b = new Float32Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, b); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return new Uint8Array(b.buffer); };
  const drawP = (t) => { t.bind(); gl.viewport(0, 0, spec.w, spec.h); gl.disable(gl.SCISSOR_TEST); if (spec.blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ZERO); } else gl.disable(gl.BLEND); P.use().f('u_size', spec.w, spec.h); kit.drawQuad(); gl.disable(gl.BLEND); };
  const drawQ = (src) => { L.bind(); gl.viewport(0, 0, spec.w >> 1, spec.h >> 1); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); Q.use().tex('u_src', src); kit.drawQuad(); };
  drawP(T);
  const tHash0 = (await hex(readF(T, spec.w, spec.h))).slice(0, 8);
  const out = [];
  for (let k = 0; k < spec.iters; k++) {
    if (spec.mode === 'rewrite') drawP(T);
    else if (spec.mode === 'other') drawP(T2);
    else if (spec.mode === 'blit') { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T2.fbo); gl.blitFramebuffer(0, 0, spec.w, spec.h, 0, 0, spec.w, spec.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); }
    drawQ(T.textures[0]);
    const l = readF(L, spec.w >> 1, spec.h >> 1);
    const t = spec.mode === 'rewrite' ? readF(T, spec.w, spec.h) : null;
    out.push({ l, t });
  }
  const rows = [];
  for (const o of out) rows.push(`${(await hex(o.l)).slice(0, 6)}${o.t ? '/' + (await hex(o.t)).slice(0, 4) : ''}`);
  e.requestRender();
  return { tHash0, rows };
}

let flips = 0;
for (let run = 0; run < RUNS; run++) {
  const d = await withDemo({ width: 1920, height: 1200, dpr: 1 }, (h) => h.page.evaluate(pageSide, { w: SW, h: SH, iters: ITERS, mode: MODE, blend: has('blend') }));
  const changed = new Set(d.rows.map((x) => x.split('/')[0])).size > 1;
  if (changed) flips++;
  log(`run ${run}${changed ? ' CHANGED' : ''}: T ${d.tHash0} | L ${d.rows.join(' ')}`);
}
console.log(`mode ${MODE}: ${flips} of ${RUNS} fresh pages changed the Q output between iterations (T never changed)`);
process.exitCode = flips ? 1 : 0;
