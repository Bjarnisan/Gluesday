/**
 * EXPERIMENT (craft box): draws the glued-on things of `project.craft` over what is already composited: a soft
 * shadow marched through each thing's relief, the thing itself lit by the card's light rig (shadePaper), and its
 * height, so pieces glued later cast and receive correctly. Sprites are built once per item (sprites.ts).
 */
import { HEADER, COLOR } from '../render/shaders/common';
import { LIGHT_UNIFORMS } from '../render/shaders/paper';
import { RIG } from '../render/shaders/rig';
import type { GLKit, Program } from '../render/glkit';
import type { RigGpu } from '../render/contracts';
import { craftTopMm, type CraftItem } from './model';
import { buildSprite, type Sprite } from './sprites';

const VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;
uniform vec4 u_quad;          // canvas px
out vec2 v_canvas;
void main() {
  v_canvas = mix(u_quad.xy, u_quad.zw, a_unit);
  gl_Position = vec4((u_view * vec3(v_canvas, 1.0)).xy, 0.0, 1.0);
}`;

/** Shared: reading the sprite and marching its relief towards a light. */
const RELIEF = /* glsl */ `
uniform sampler2D u_geo;      // top mm, underside mm, gloss, roughness
uniform sampler2D u_ext;      // spec normal xy, shadow opacity, wrap
uniform sampler2D u_hread;    // the height of what lies under
uniform vec4 u_rect;          // the sprite: canvas x, y, w, h
uniform vec2 u_targetSize;
uniform vec2 u_org;           // canvas px of the target's pixel (0,0)
uniform float u_scale;        // target px per canvas px
uniform vec3 u_rest;          // a rigid thing rests on the highest paper under its middle: canvas x, y, reach
uniform float u_drape;
uniform float u_topMm;
uniform float u_pxPerMm;
float underAt(vec2 c) {
  vec4 hb = texture(u_hread, (c - u_org) * u_scale / u_targetSize);
  return hb.r / max(hb.a, 1e-3);
}
float restMm() {
  float h = underAt(u_rest.xy);
  for (int k = 0; k < 4; k++) {
    float a = float(k) * 1.5708 + 0.7854;
    h = max(h, underAt(u_rest.xy + vec2(cos(a), sin(a)) * u_rest.z));
  }
  return h;
}
/** 0..1: how much of the thing the ray from (c, z) towards a light (shift: canvas px per mm up) runs into. */
float march(vec2 c, float z, vec2 shift, float base, float lod, float jit) {
  float zTop = base + u_topMm;
  if (z >= zTop) return 0.0;
  float dz = (zTop - z) / 24.0;
  float s = 0.0;
  for (int i = 0; i < 24; i++) {
    float h = (float(i) + jit) * dz;
    vec2 p = c + shift * h;
    vec2 uv = (p - u_rect.xy) / u_rect.zw;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
    vec4 g = textureLod(u_geo, uv, lod);
    float op = textureLod(u_ext, uv, lod).b;
    float b = mix(base, underAt(p), u_drape);
    float zr = z + h;
    float inside = step(b + g.y - 0.04, zr) * step(zr, b + g.x + 0.02) * step(0.03, g.x);
    s = max(s, inside * op);
  }
  return s;
}
vec2 toLight(vec4 lp, vec2 pmm, float z) {
  vec3 d = lp.xyz - vec3(pmm, z) * lp.w;
  return d.xy / max(d.z, 0.12 * length(d)) * u_pxPerMm;
}
float hashc(vec2 c) { return fract(52.9829189 * fract(dot(floor(c * u_scale), vec2(0.06711056, 0.00583715)))); }
`;

const SHADOW_FS = /* glsl */ `${HEADER}
in vec2 v_canvas;
out vec4 o;
uniform vec4 u_sPos[1];
uniform vec4 u_sPar[1];
uniform vec3 u_sTint[1];
uniform float u_strength;
uniform float u_contact;      // 1 on the first slot
uniform vec3 u_clip;
${RELIEF}
void main() {
  float hr = underAt(v_canvas);
  float base = mix(restMm(), hr, u_drape);
  vec2 pmm = v_canvas / u_pxPerMm;
  vec2 d = toLight(u_sPos[0], pmm, hr);
  float jit = hashc(v_canvas);
  float soft = u_sPar[0].x;
  float s = 0.0;
  // a small cone of rays: sharp at the foot, wider the higher the thing
  for (int k = 0; k < 12; k++) {
    float a = float(k) * 2.39996 + jit * 6.283;
    float r = sqrt((float(k) + 0.5) / 12.0);
    vec2 spread = vec2(cos(a), sin(a)) * r * (0.05 + soft) * u_pxPerMm;
    s += march(v_canvas, hr + 0.02, d + spread, base, min(0.5 + soft, 1.6), fract(jit + float(k) * 0.618));
  }
  s /= 12.0;
  // the light from all round is blocked a little right at the foot of the thing
  float ao = 0.0;
  if (u_contact > 0.5) {
    for (int k = 0; k < 8; k++) {
      float a = float(k) * 0.7854 + jit;
      vec2 p = v_canvas + vec2(cos(a), sin(a)) * (k < 4 ? 0.45 : 1.3) * u_pxPerMm;
      vec2 uv = (p - u_rect.xy) / u_rect.zw;
      if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
      vec4 g = textureLod(u_geo, uv, 1.5);
      ao += textureLod(u_ext, uv, 1.5).b * smoothstep(0.1, 1.6, g.x) * (1.0 - smoothstep(0.3, 2.0, g.y)) * step(hr, base + g.x);
    }
    ao = ao / 8.0 * 0.75;
  }
  if (u_clip.z > 0.5 && (v_canvas.x < 0.0 || v_canvas.y < 0.0 || v_canvas.x > u_clip.x || v_canvas.y > u_clip.y)) discard;
  vec3 f = vec3(1.0) - u_sTint[0] * min(s * 1.15, 1.0) * u_strength - (vec3(1.0) - u_sTint[0]) * ao;
  f = clamp(f, 0.0, 1.0);
  if (min(f.r, min(f.g, f.b)) > 0.998) discard;
  o = vec4(pow(f, vec3(1.0 / 2.2)), 1.0);
}`;

const LIT_FS = /* glsl */ `${HEADER}
${COLOR}
${LIGHT_UNIFORMS}
${RIG}
in vec2 v_canvas;
out vec4 o;
uniform sampler2D u_alb;
uniform sampler2D u_nrm;
uniform int u_nS;
uniform vec4 u_sPos[2];
uniform vec4 u_sPar[2];
uniform vec3 u_sTint[2];
${RELIEF}
void main() {
  vec2 uv = (v_canvas - u_rect.xy) / u_rect.zw;
  vec4 a = texture(u_alb, uv);
  if (a.a < 0.004) discard;
  vec4 nt = texture(u_nrm, uv);
  vec4 g = texture(u_geo, uv);
  vec4 e = texture(u_ext, uv);
  vec3 N = normalize(nt.rgb * 2.0 - 1.0);
  vec2 sxy = e.rg * 2.0 - 1.0;
  vec3 Ns = vec3(sxy, sqrt(max(1.0 - dot(sxy, sxy), 0.05)));
  float base = mix(restMm(), underAt(v_canvas), u_drape);
  vec2 pmm = v_canvas / u_pxPerMm;
  vec3 P = vec3(pmm, base + g.x);
  vec3 alb = toLin(a.rgb);
  float gloss = g.z, rough = g.w;
  Rig rg;
  vec3 lit = shadePaper(alb, N, N, Ns, P, gloss, rough, 0.0, 0.0, vec3(0.0), 0.0, vec2(0.0), e.a, rg);
  // shade from the thing's own relief (a clear dome does not shade what is seen through it)
  float own = gloss > 0.95 ? 0.0 : mix(0.85, 0.12, smoothstep(0.3, 1.0, e.a));
  float jit = hashc(v_canvas);
  vec3 sh = vec3(1.0);
  for (int k = 0; k < 2; k++) {
    if (k >= u_nS) break;
    float s = march(v_canvas, P.z + 0.12, toLight(u_sPos[k], pmm, P.z), base, 0.5 + e.a, jit);
    sh -= u_sTint[k] * s * own;
  }
  lit *= max(sh, vec3(0.0)) * mix(1.0, nt.a, 0.85);
  // wool scatters: it never goes as dark as a solid would
  lit = mix(lit, max(lit, alb * rg.eflat * 0.8), smoothstep(0.7, 1.0, e.a));
  // the lamps mirrored in glazed plastic (and on the wet-looking skin of dried glue, which is nearly clear)
  bool glue = gloss > 0.8 && a.a < 0.4;
  vec3 glint = vec3(0.0);
  if (gloss > 0.3) {
    vec3 R = reflect(-normalize(u_cam - P), Ns);
    float n = gloss > 0.95 ? 350.0 : 45.0;
    float k = (gloss > 0.95 ? 2.6 : 0.3) * gloss;
    for (int i = 0; i < RIG_N; i++) {
      float F;
      vec3 L = rigDir(i, P, F);
      glint += u_lCol[i].rgb * F * k * pow(max(dot(R, L), 0.0), glue ? 18.0 : n);
    }
  }
  o = glue ? vec4(toSrgb(lit) * a.a + glint * 0.22, a.a) : vec4(toSrgb(lit + glint) * a.a, a.a);
}`;

const HEIGHT_FS = /* glsl */ `${HEADER}
in vec2 v_canvas;
out vec4 o;
uniform sampler2D u_alb;
${RELIEF}
void main() {
  vec2 uv = (v_canvas - u_rect.xy) / u_rect.zw;
  float a = smoothstep(0.35, 0.65, texture(u_alb, uv).a);
  float top = texture(u_geo, uv).x;
  if (a <= 0.0 || top < 0.05) discard;
  float base = mix(restMm(), underAt(v_canvas), u_drape);
  o = vec4((base + top) * a, 0.0, 0.0, a);
}`;

interface Entry {
  s: Sprite;
  alb: WebGLTexture;
  nrm: WebGLTexture;
  geo: WebGLTexture;
  ext: WebGLTexture;
}

export interface CraftDraw {
  view: Float32Array;
  rigShadow: RigGpu['shadow'];
  target: { w: number; h: number; cx0: number; cy0: number; scale: number };
  hread: WebGLTexture;
  accDraw: () => void;
  heightBind: () => void;
  setLight: (p: Program) => void;
  pxPerMm: number;
  strength: number;
  clip: [number, number, number];
}

export class CraftPass {
  private cache = new Map<string, Entry>();
  constructor(private kit: GLKit) {}

  private entry(it: CraftItem, ppm: number): Entry {
    const key = `${ppm}|${JSON.stringify(it)}`;
    let e = this.cache.get(key);
    if (e) return e;
    if (this.cache.size > 40) this.dispose();
    const gl = this.kit.gl;
    const s = buildSprite(it, ppm);
    const tex8 = (data: Uint8Array) => this.kit.texture({ width: s.w, height: s.h, data, mipmap: true });
    e = {
      s,
      alb: tex8(s.alb),
      nrm: tex8(s.nrm),
      geo: this.kit.texture({ width: s.w, height: s.h, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, data: s.geo, mipmap: true }),
      ext: tex8(s.ext),
    };
    this.cache.set(key, e);
    return e;
  }

  /** One item: shadows, itself, its height. */
  draw(it: CraftItem, d: CraftDraw): void {
    const kit = this.kit;
    const gl = kit.gl;
    const e = this.entry(it, d.pxPerMm);
    const s = e.s;
    const top = craftTopMm(it);
    const relief = (p: Program, pad: number) =>
      p
        .mat3('u_view', d.view)
        .f('u_quad', s.x0 - pad, s.y0 - pad, s.x0 + s.w + pad, s.y0 + s.h + pad)
        .tex('u_geo', e.geo)
        .tex('u_ext', e.ext)
        .tex('u_hread', d.hread)
        .f('u_rect', s.x0, s.y0, s.w, s.h)
        .f('u_targetSize', d.target.w, d.target.h)
        .f('u_org', d.target.cx0, d.target.cy0)
        .f('u_scale', d.target.scale)
        .f('u_rest', it.x, it.y, it.kind === 'eyes' ? it.sizeMm * d.pxPerMm : it.sizeMm * 0.25 * d.pxPerMm)
        .f('u_drape', s.drape ? 1 : 0)
        .f('u_topMm', top)
        .f('u_pxPerMm', d.pxPerMm);
    const sh = d.rigShadow;
    if (d.strength > 0.001) {
      d.accDraw();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      const p = kit.program('craft-shadow', VS, SHADOW_FS).use();
      // how far a shadow can reach: a low light throws about twice the height
      relief(p, Math.ceil((top + 1) * 2.5 * d.pxPerMm)).f('u_strength', d.strength).f('u_clip', d.clip[0], d.clip[1], d.clip[2]);
      for (let k = 0; k < Math.min(2, sh.n); k++) {
        p.f4v('u_sPos', sh.pos.subarray(4 * k, 4 * k + 4)).f4v('u_sPar', sh.par.subarray(4 * k, 4 * k + 4)).f3v('u_sTint', sh.tint.subarray(3 * k, 3 * k + 3)).f('u_contact', k === 0 ? 1 : 0);
        kit.drawQuad();
      }
    }
    d.accDraw();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const lit = kit.program('craft-lit', VS, LIT_FS).use();
    d.setLight(lit);
    relief(lit, 0)
      .tex('u_alb', e.alb)
      .tex('u_nrm', e.nrm)
      .i('u_nS', Math.min(2, sh.n))
      .f4v('u_sPos', sh.pos.subarray(0, 8))
      .f4v('u_sPar', sh.par.subarray(0, 8))
      .f3v('u_sTint', sh.tint.subarray(0, 6));
    kit.drawQuad();
    d.heightBind();
    const hp = kit.program('craft-height', VS, HEIGHT_FS).use();
    relief(hp, 0).tex('u_alb', e.alb);
    kit.drawQuad();
    d.accDraw();
  }

  dispose(): void {
    const gl = this.kit.gl;
    for (const e of this.cache.values()) for (const t of [e.alb, e.nrm, e.geo, e.ext]) gl.deleteTexture(t);
    this.cache.clear();
  }
}
