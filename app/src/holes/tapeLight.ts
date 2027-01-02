/**
 * Light and shade of the dents in a strip of tape that was poked through (docs/HOLES.md, holes of version 2), painted over the strip right after it: the
 * same pictures as the paper round a hole gets, of the tape's own form (tapeForm.ts). Used by the pass that paints tape for every view, so they agree.
 */
import { LIGHT } from '../burn/look';
import type { Poke } from '../model/pokes';
import type { TapeKind, TapeLayer } from '../model/types';
import type { PassContext, RenderLayer } from '../render/contracts';
import type { GLKit } from '../render/glkit';
import { pictureOf } from './sheetOf';
import { gleamOf, tapeShape } from './tapeForm';

const VS = `#version 300 es
layout(location=0) in vec4 a_at;     // canvas px, texel
layout(location=1) in vec2 a_on;     // mm on the strip, from its middle
uniform mat3 u_view;
uniform vec2 u_atlas;
out vec2 v_uv, v_on;
void main() { v_uv = a_at.zw / u_atlas; v_on = a_on; vec3 p = u_view * vec3(a_at.xy, 1.0); gl_Position = vec4(p.xy, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
in vec2 v_uv, v_on;
uniform sampler2D u_pic;     // r: half of how it is lit, g: how much of it is the torn edge, b: the light on its lip
uniform vec2 u_half;
uniform vec3 u_edge;
uniform float u_opacity;
uniform int u_pass;          // 0 multiply (twice), 1 the torn edge, 2 the lip
layout(location=0) out vec4 o;
void main() {
  if (abs(v_on.y) > u_half.y) discard;
  // (the ends of a strip are torn: it is not known here just where, so it fades out before them)
  float on = u_opacity * (1.0 - smoothstep(u_half.x - 0.9, u_half.x - 0.1, abs(v_on.x)));
  vec4 t = texture(u_pic, v_uv);
  if (u_pass == 0) {
    float m = 0.5 + (t.r * 255.0 / 256.0 - 0.5) * on;
    if (abs(m - 0.5) < 0.003) discard;
    o = vec4(vec3(m), 1.0);
  } else if (u_pass == 1) {
    if (t.g < 0.004) discard;
    o = vec4(u_edge * min(1.0, t.r * 2.0), 1.0) * t.g * on;
  } else {
    if (t.b < 0.004) discard;
    o = vec4(vec3(t.b * on), 0.0);
  }
}`;
/** Only some cards need it: render/rarePrograms.ts. */
export const HOLE_TAPE = ['hole-tape', VS, FS] as const;

/** Texels a mm at the best, a side at the most, and for all holes of a strip. */
const BEST = 36, SIDE = 230, ROOM = 3_000_000, WIDE = 2048;

interface Made { layer: TapeLayer; key: string; tex: WebGLTexture; vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number; size: [number, number] }

const young = (l: TapeLayer): Poke[] => l.pokes?.list.filter((q) => q.f === 2) ?? [];

export class TapeLight {
  private made = new Map<string, Made>();
  constructor(private readonly kit: GLKit) {}

  private make(ctx: PassContext, l: TapeLayer, rl: RenderLayer): Made {
    const L = rl.layerMatrix, ppm = ctx.pxPerMm, bg = ctx.project.background.paper;
    // (which sheet lies under it, and what that is, decides its shape)
    const list = young(l), shapes = list.map((q) => tapeShape(ctx.project, l, q)), key = `${Array.from(L).map((v) => v.toFixed(4)).join()}|${ppm}|${bg.type}|${bg.thicknessMm ?? ''}|${shapes.map((s) => s.form.reach.toFixed(4)).join()}`;
    const had = this.made.get(l.id);
    if (had?.layer === l && had.key === key) return had;
    if (had) this.free(had);
    const far = list.map((q, i) => { const m = q.m ?? [1, 0, 0, 1]; return shapes[i].form.reach * Math.max(Math.hypot(L[0] * m[0] + L[3] * m[2], L[0] * m[1] + L[3] * m[3]), Math.hypot(L[1] * m[0] + L[4] * m[2], L[1] * m[1] + L[4] * m[3])); });
    const best = Math.min(BEST, Math.sqrt(ROOM / Math.max(1e-6, far.reduce((n, r) => n + 4 * r * r, 0))));
    let x = 2, y = 2, row = 0;
    const pics = list.map((q, i) => {
      const k = Math.min(best, SIDE / (2 * far[i])), n = Math.max(8, 2 * Math.ceil(far[i] * k)), m = q.m ?? [1, 0, 0, 1];
      // (drawn as it lies on the card, for that is how the light falls)
      const s = pictureOf(q, shapes[i], { thickMm: 0.1 }, n, n, n / 2, n / 2, [(L[0] * m[0] + L[3] * m[2]) * k, (L[0] * m[1] + L[3] * m[3]) * k, (L[1] * m[0] + L[4] * m[2]) * k, (L[1] * m[1] + L[4] * m[3]) * k]);
      if (x + n + 2 > WIDE) { x = 2; y += row + 2; row = 0; }
      const at = [x, y] as const;
      x += n + 2; row = Math.max(row, n);
      return { q, k, n, s, at, gleam: gleamOf(s, l.tape, k, n / 2, n / 2, LIGHT) };
    });
    const height = Math.max(4, y + row + 2), data = new Uint8Array(4 * WIDE * height), corners: number[] = [], det = L[0] * L[4] - L[3] * L[1];
    for (let i = 0; i < data.length; i += 4) data[i] = 128;
    for (const { q, k, n, s, at: [ax, ay], gleam } of pics) {
      for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
        const f = v * n + u, o = 4 * ((ay + v) * WIDE + ax + u);
        // (light goes through clear tape: the paper under it has this shade already)
        data[o] = l.tape === 'clear' ? 128 : Math.min(255, 128 * s.lit[f]);
        data[o + 1] = l.tape === 'clear' ? 0 : 255 * s.core[f] * (1 - s.open[f]);
        data[o + 2] = gleam ? 255 * gleam[f] : 0;
      }
      const half = (n / 2 / k) * ppm, X = L[0] * q.x + L[3] * q.y + L[6], Y = L[1] * q.x + L[4] * q.y + L[7];
      const c = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => { const dx = a * half, dy = b * half; return [X + dx, Y + dy, ax + (a > 0 ? n : 0), ay + (b > 0 ? n : 0), (q.x + (L[4] * dx - L[3] * dy) / det) / ppm, (q.y + (L[0] * dy - L[1] * dx) / det) / ppm]; });
      for (const i of [0, 1, 2, 2, 1, 3]) corners.push(...c[i]);
    }
    const gl = this.kit.gl, vao = gl.createVertexArray()!, buffer = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const out: Made = { layer: l, key, tex: this.kit.texture({ width: WIDE, height, data, mipmap: true }), vao, buffer, count: corners.length / 6, size: [WIDE, height] };
    this.made.set(l.id, out);
    while (this.made.size > 12) { const [id, e] = this.made.entries().next().value as [string, Made]; this.free(e); this.made.delete(id); }
    return out;
  }

  /** Over the strip just painted. Leaves the blend function at premultiplied over. */
  draw(ctx: PassContext, l: TapeLayer, rl: RenderLayer, color: readonly [number, number, number]): void {
    if (ctx.mirror === 'map' || !young(l).length) return;
    const gl = this.kit.gl, m = this.make(ctx, l, rl), kind: TapeKind = l.tape;
    ctx.target.bindDrawBuffers([true, false]);
    gl.enable(gl.BLEND);
    const p = this.kit.program(...HOLE_TAPE);
    p.use().tex('u_pic', m.tex).mat3('u_view', ctx.view).f('u_atlas', ...m.size).f('u_half', l.lengthMm / 2, l.widthMm / 2 - 0.02).f('u_opacity', l.opacity ?? 1).f('u_edge', ...(color.map((v) => v + 0.35 * (1 - v)) as [number, number, number]));
    gl.bindVertexArray(m.vao);
    for (const pass of kind === 'clear' ? [2] : kind === 'masking' || kind === 'washi' || kind === 'glitter' ? [0, 1] : [0, 2]) {
      if (pass === 0) gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE);
      else if (pass === 1) gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      else gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
      p.i('u_pass', pass);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
    }
    gl.bindVertexArray(null);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private free(e: Made): void {
    const gl = this.kit.gl;
    gl.deleteTexture(e.tex);
    gl.deleteBuffer(e.buffer);
    gl.deleteVertexArray(e.vao);
  }
  dispose(): void {
    for (const e of this.made.values()) this.free(e);
    this.made.clear();
  }
}
