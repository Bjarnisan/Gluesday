/**
 * Craft box: draws one glued-on thing over what is already composited: a soft shadow marched through its relief, the
 * thing itself lit by the card's light rig (shadePaper), and its height, so what is glued later casts and receives
 * correctly. The sprite is built by the layer builder (sprites.ts); its place, turn and flip are applied here.
 */
import { HEADER, COLOR } from '../render/shaders/common';
import { LIGHT_UNIFORMS } from '../render/shaders/paper';
import { RIG } from '../render/shaders/rig';
import { mat3Invert, type GLKit, type Mat3, type Program } from '../render/glkit';
import type { RenderLayer, RigGpu } from '../render/contracts';
import { craftTopMm } from './model';
import type { Sprite } from './sprites';
import { spriteTiles, type Tile } from './tiles';

const VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;
uniform mat3 u_fwd;           // build px -> canvas px
uniform vec4 u_quad;          // build px
out vec2 v_canvas;
void main() {
  v_canvas = (u_fwd * vec3(mix(u_quad.xy, u_quad.zw, a_unit), 1.0)).xy;
  gl_Position = vec4((u_view * vec3(v_canvas, 1.0)).xy, 0.0, 1.0);
}`;

/** Shared: reading the sprite and marching its relief towards a light. */
const RELIEF = /* glsl */ `
uniform sampler2D u_geo;      // top mm, underside mm, gloss, roughness
uniform sampler2D u_ext;      // spec normal xy, shadow opacity, wrap
uniform sampler2D u_hread;    // the height of what lies under
uniform mat3 u_inv;           // canvas px -> build px
uniform vec4 u_rect;          // the sprite: build x, y, w, h
uniform vec2 u_targetSize;
uniform vec2 u_org;           // canvas px of the target's pixel (0,0)
uniform float u_scale;        // target px per canvas px
uniform vec3 u_rest;          // a rigid thing rests on the highest paper under its middle: canvas x, y, reach
uniform float u_drape;
uniform float u_hScale;       // the layer's size: a thing made bigger is also higher
uniform float u_topMm;
uniform float u_pxPerMm;
vec2 spriteUv(vec2 c) { return ((u_inv * vec3(c, 1.0)).xy - u_rect.xy) / u_rect.zw; }
bool outside(vec2 uv) { return uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0; }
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
    vec2 uv = spriteUv(p);
    if (outside(uv)) continue;
    vec4 g = textureLod(u_geo, uv, lod);
    float op = textureLod(u_ext, uv, lod).b;
    float b = mix(base, underAt(p), u_drape);
    float zr = z + h;
    float inside = step(b + g.y * u_hScale - 0.04, zr) * step(zr, b + g.x * u_hScale + 0.02) * step(0.03, g.x);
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
uniform float u_fluff;        // 1: cotton wool, which needs a wide faint shade to read on white card
uniform vec3 u_clip;
${RELIEF}
void main() {
  float hr = underAt(v_canvas);
  float base = mix(restMm(), hr, u_drape);
  vec2 pmm = v_canvas / u_pxPerMm;
  vec2 d = toLight(u_sPos[0], pmm, hr);
  float jit = hashc(v_canvas);
  float soft = max(u_sPar[0].x, u_contact > 0.5 ? 0.0 : 0.6);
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
      vec2 uv = spriteUv(v_canvas + vec2(cos(a), sin(a)) * (k < 4 ? 0.45 : 1.3) * u_pxPerMm);
      if (outside(uv)) continue;
      vec4 g = textureLod(u_geo, uv, 1.5);
      ao += textureLod(u_ext, uv, 1.5).b * smoothstep(0.1, 1.6, g.x) * (1.0 - smoothstep(0.3, 2.0, g.y)) * step(hr, base + g.x * u_hScale);
    }
    ao = ao / 8.0 * 0.75;
  }
  if (u_contact > 0.5 && u_fluff > 0.5) {
    // (white wool on white card shows by the soft grey it leaves round its foot, a little lower than itself)
    float around = 0.0;
    for (int k = 0; k < 10; k++) {
      float a = float(k) * 2.39996 + jit * 6.283;
      vec2 uv = spriteUv(v_canvas + (vec2(cos(a), sin(a)) * (k < 5 ? 0.9 : 2.4) + vec2(0.0, -0.7)) * u_pxPerMm);
      if (outside(uv)) continue;
      around += smoothstep(0.1, 1.6, textureLod(u_geo, uv, 3.0).x);
    }
    ao = max(ao, around / 10.0 * 0.44);
    // and a closer, darker line right where it touches
    float touch = 0.0;
    for (int k = 0; k < 6; k++) {
      float a = float(k) * 1.0472 + jit * 6.283;
      vec2 uv = spriteUv(v_canvas + (vec2(cos(a), sin(a)) * 0.45 + vec2(-0.2, -0.45)) * u_pxPerMm);
      if (outside(uv)) continue;
      touch += smoothstep(0.3, 2.2, textureLod(u_geo, uv, 1.5).x);
    }
    ao = max(ao, touch / 6.0 * 0.5);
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
uniform vec4 u_turn;          // sprite directions -> canvas directions (two columns)
uniform float u_wool;         // 1: cotton wool
uniform float u_metal;        // 1: gold (mirrors in its own colour; only where the sprite is glossy); 2: burnished gold powder (goldMend.ts); 3: tinsel
uniform float u_opacity;
uniform int u_nS;
uniform vec4 u_sPos[2];
uniform vec4 u_sPar[2];
uniform vec3 u_sTint[2];
${RELIEF}
void main() {
  vec2 uv = spriteUv(v_canvas);
  if (outside(uv)) discard;
  vec4 a = texture(u_alb, uv);
  if (a.a < 0.004) discard;
  vec4 nt = texture(u_nrm, uv);
  vec4 g = texture(u_geo, uv);
  vec4 e = texture(u_ext, uv);
  mat2 turn = mat2(u_turn.xy, u_turn.zw);
  vec3 N = nt.rgb * 2.0 - 1.0;
  N = normalize(vec3(turn * N.xy, N.z));
  vec2 sxy = turn * (e.rg * 2.0 - 1.0);
  vec3 Ns = vec3(sxy, sqrt(max(1.0 - dot(sxy, sxy), 0.05)));
  float base = mix(restMm(), underAt(v_canvas), u_drape);
  vec2 pmm = v_canvas / u_pxPerMm;
  vec3 P = vec3(pmm, base + g.x * u_hScale);
  vec3 alb = toLin(a.rgb);
  float gloss = g.z, rough = g.w;
  Rig rg;
  vec3 lit = shadePaper(alb, N, N, Ns, P, gloss, rough, 0.0, 0.0, vec3(0.0), 0.0, vec2(0.0), e.a, rg);
  // shade from the thing's own relief (a clear dome does not shade what is seen through it; wool scatters most of it)
  float own = gloss > 0.95 ? 0.0 : mix(mix(0.85, 0.12, smoothstep(0.3, 1.0, e.a)), 0.3, u_wool);
  float jit = hashc(v_canvas);
  vec3 sh = vec3(1.0);
  for (int k = 0; k < 2; k++) {
    if (k >= u_nS) break;
    float s = march(v_canvas, P.z + 0.12, toLight(u_sPos[k], pmm, P.z), base, 0.5 + e.a + u_wool, jit);
    sh -= u_sTint[k] * s * own;
  }
  sh = mix(sh, vec3(dot(sh, vec3(0.2126, 0.7152, 0.0722))), 0.7);
  lit *= max(sh, vec3(0.0)) * mix(1.0, nt.a, 0.85);
  // the same for the sky's cool fill on a pale rim
  float pale = smoothstep(0.45, 0.8, min(alb.r, min(alb.g, alb.b)));
  if (pale > 0.0) lit = mix(lit, alb * (dot(lit, vec3(0.2126, 0.7152, 0.0722)) / max(dot(alb, vec3(0.2126, 0.7152, 0.0722)), 1e-3)), 0.6 * pale);
  if (u_wool > 0.5) {
    // wool never goes as dark as a solid would, and its shade is grey, not the blue of the sky's fill
    lit = alb * rg.eflat * 0.52 + lit * 0.56;
    vec3 lw = vec3(0.2126, 0.7152, 0.0722);
    lit = mix(lit, alb * (dot(lit, lw) / max(dot(alb, lw), 1e-3)), 0.75);
  }
  // the lamps mirrored in glazed plastic (and on the wet-looking skin of dried glue)
  bool glue = gloss > 0.8 && gloss <= 0.95;
  vec3 glint = vec3(0.0);
  if (gloss > 0.3) {
    vec3 R = reflect(-normalize(u_cam - P), Ns);
    float n = gloss > 0.95 ? 350.0 : glue ? 55.0 : 45.0;
    float k = (gloss > 0.95 ? 2.6 : glue ? 1.3 : 0.3) * gloss;
    for (int i = 0; i < RIG_N; i++) {
      float F;
      vec3 L = rigDir(i, P, F);
      glint += u_lCol[i].rgb * F * k * pow(max(dot(R, L), 0.0), n);
    }
  }
  if (u_metal > 2.5) {
    // tinsel (the strips and wires, not the glue beside them): each strip a flat mirror in its dye. It shows what is where it
    // looks: the window above left, a second pale place below right, dim room between; and the lamps, nearly white where they hit
    if (gloss < 0.62) {
      vec3 V = normalize(u_cam - P), R = reflect(-V, Ns);
      float window = smoothstep(0.55, 0.75, -R.x * 0.6 - R.y * 0.75), wall = smoothstep(0.6, 0.8, R.x * 0.8 + R.y * 0.35);
      vec3 mirrored = vec3(0.0);
      for (int i = 0; i < RIG_N; i++) {
        float F;
        vec3 L = rigDir(i, P, F);
        float d = max(dot(R, L), 0.0);
        mirrored += u_lCol[i].rgb * F * (pow(d, 9.0) * 0.55 + pow(d, 60.0) * 2.0);
      }
      // (never more than its dye can give: a red that is pushed past itself turns pink)
      float full = 1.0 / max(max(alb.r, max(alb.g, alb.b)), 0.02);
      lit = alb * min(rg.eflat * (0.5 + 0.75 * window + 0.4 * wall), full) * mix(1.0, nt.a, 0.85);
      glint = mirrored * alb * 1.5 + alb * rg.eflat * 0.25 * window;
    }
  } else if (u_metal > 1.5 && gloss > 0.5 && gloss < 0.75) {
    // powder on lacquer: every grain mirrors its own way, so the room and the lamps come back wide and soft, in the colour of the gold
    // (from straight above, at this size, the single grains are not told apart)
    Ns = normalize(vec3(Ns.xy * 0.75, Ns.z));
    vec3 V = normalize(u_cam - P), R = reflect(-V, Ns);
    float sky = smoothstep(-0.9, 0.9, -R.x * 0.55 - R.y * 0.8);
    vec3 wide = vec3(0.0);
    for (int i = 0; i < RIG_N; i++) {
      float F;
      vec3 L = rigDir(i, P, F);
      float d = max(dot(Ns, normalize(L + V)), 0.0), nl = max(dot(Ns, L), 0.0);
      float e = mix(60.0, 14.0, smoothstep(0.3, 0.6, rough));
      wide += u_lCol[i].rgb * F * nl * (pow(d, e) * 0.9 + pow(d, e * 0.2) * 0.35);
    }
    glint = wide * alb * vec3(1.0, 1.02, 1.12) * 2.9;
    lit = alb * rg.eflat * (0.42 + 0.56 * sky) * mix(1.0, nt.a, 0.85);
  } else if (u_metal > 0.5 && gloss > 0.3) {
    // a metal: the room in it (pale window above left, dim floor) and the lamps, all in its own colour
    vec3 R = reflect(-normalize(u_cam - P), Ns);
    float sky = smoothstep(-0.55, 0.75, -R.x * 0.55 - R.y * 0.8);
    glint = vec3(0.0);
    for (int i = 0; i < RIG_N; i++) {
      float F;
      vec3 L = rigDir(i, P, F);
      float d = max(dot(R, L), 0.0);
      glint += u_lCol[i].rgb * F * (pow(d, 14.0) * 0.75 + pow(d, 120.0 * (1.2 - rough)) * 2.2);
    }
    lit = alb * rg.eflat * (0.22 + 0.85 * sky) * mix(1.0, nt.a, 0.85);
    glint *= alb * 1.25 + 0.02;
  }
  o = vec4(toSrgb(lit + glint) * a.a, a.a) * u_opacity;
}`;

const HEIGHT_FS = /* glsl */ `${HEADER}
in vec2 v_canvas;
out vec4 o;
uniform sampler2D u_alb;
${RELIEF}
void main() {
  vec2 uv = spriteUv(v_canvas);
  if (outside(uv)) discard;
  float a = smoothstep(0.35, 0.65, texture(u_alb, uv).a);
  float top = texture(u_geo, uv).x * u_hScale;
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
  /** The parts of the sprite that hold something (build px), grown by the reach of its shadow. */
  near: Tile[];
  far: Tile[];
}

export interface CraftDraw {
  view: Float32Array;
  /** The target is a small frame of a larger picture (Renderer.patchScene): that picture's view and size, and where in it the frame lies. */
  of?: { view: Float32Array; x: number; y: number; w: number; h: number };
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

  private entry(version: string, s: Sprite, topMm: number, ppm: number): Entry {
    let e = this.cache.get(version);
    if (e) return e;
    const gl = this.kit.gl;
    const tex8 = (data: Uint8Array) => this.kit.texture({ width: s.w, height: s.h, data, mipmap: true });
    e = {
      s,
      alb: tex8(s.alb),
      nrm: tex8(s.nrm),
      geo: this.kit.texture({ width: s.w, height: s.h, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, data: s.geo, mipmap: true }),
      ext: tex8(s.ext),
      // (a low lamp throws a shadow about two and a half times as far as the thing is high)
      near: spriteTiles(s, Math.ceil(1.5 * ppm)),
      far: spriteTiles(s, Math.ceil((topMm + 1) * 2.5 * ppm)),
    };
    this.cache.set(version, e);
    return e;
  }

  /** One craft layer: shadows, itself, its height. */
  draw(rl: RenderLayer, given: CraftDraw): void {
    // in a small frame every corner lies where it lies in the large picture, and only that window of it is drawn: a place on the thing then
    // comes out of the chip to the last bit as it does there. The rays of its own shade meet it or miss it by such a bit
    const { of } = given, inPlace = (bind: () => void) => () => (bind(), this.kit.gl.viewport(-of!.x, -of!.y, of!.w, of!.h));
    const d: CraftDraw = of ? { ...given, view: of.view, accDraw: inPlace(given.accDraw), heightBind: inPlace(given.heightBind) } : given;
    const layer = rl.layer;
    const built = rl.built;
    if (layer.kind !== 'craft' || !built?.craft) return;
    const kit = this.kit;
    const gl = kit.gl;
    const m: Mat3 = rl.layerMatrix;
    const size = Math.abs(layer.transform.scale);
    const top = craftTopMm(layer.craft, layer.sizeMm);
    // build px per mm at scale 1 is that of the canvas, times the build scale
    const e = this.entry(built.version, built.craft, top, d.pxPerMm * built.buildScale);
    const s = e.s;
    const inv = mat3Invert(m);
    const lx = Math.hypot(m[0], m[1]) || 1, ly = Math.hypot(m[3], m[4]) || 1;
    const turn = new Float32Array([m[0] / lx, m[1] / lx, m[3] / ly, m[4] / ly]);
    const reach = (layer.craft === 'eyes' ? layer.sizeMm : layer.sizeMm * 0.25) * size * d.pxPerMm;
    const relief = (p: Program) =>
      p
        .mat3('u_view', d.view)
        .mat3('u_fwd', m)
        .mat3('u_inv', inv)
        .tex('u_geo', e.geo)
        .tex('u_ext', e.ext)
        .tex('u_hread', d.hread)
        .f('u_rect', s.x0, s.y0, s.w, s.h)
        .f('u_targetSize', d.target.w, d.target.h)
        .f('u_org', d.target.cx0, d.target.cy0)
        .f('u_scale', d.target.scale)
        .f('u_rest', layer.transform.x, layer.transform.y, reach)
        .f('u_drape', s.drape ? 1 : 0)
        .f('u_hScale', size)
        .f('u_topMm', top * size)
        .f('u_pxPerMm', d.pxPerMm);
    const quads = (p: Program, tiles: Tile[]) => {
      for (const t of tiles) {
        p.f('u_quad', t[0], t[1], t[2], t[3]);
        kit.drawQuad();
      }
    };
    const sh = d.rigShadow;
    if (d.strength > 0.001 && layer.craft !== 'post') {
      d.accDraw();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      const p = kit.program('craft-shadow', VS, SHADOW_FS).use();
      relief(p).f('u_clip', d.clip[0], d.clip[1], d.clip[2]);
      for (let k = 0; k < Math.min(2, sh.n); k++) {
        p.f4v('u_sPos', sh.pos.subarray(4 * k, 4 * k + 4)).f4v('u_sPar', sh.par.subarray(4 * k, 4 * k + 4)).f3v('u_sTint', sh.tint.subarray(3 * k, 3 * k + 3)).f('u_contact', k === 0 ? 1 : 0).f('u_fluff', layer.craft === 'cotton' ? 1 : 0).f('u_strength', d.strength * layer.opacity * (k === 0 ? 1 : 0.4));
        quads(p, e.far);
      }
    }
    d.accDraw();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const lit = kit.program('craft-lit', VS, LIT_FS).use();
    d.setLight(lit);
    relief(lit)
      .tex('u_alb', e.alb)
      .tex('u_nrm', e.nrm)
      .f('u_turn', turn[0], turn[1], turn[2], turn[3])
      .f('u_wool', layer.craft === 'cotton' ? 1 : 0)
      .f('u_metal', layer.craft === 'gold' ? (layer.mend ? 2 : 1) : layer.craft === 'yarn' && layer.yarn === 'tinsel' ? 3 : 0)
      .f('u_opacity', layer.opacity)
      .i('u_nS', Math.min(2, sh.n))
      .f4v('u_sPos', sh.pos.subarray(0, 8))
      .f4v('u_sPar', sh.par.subarray(0, 8))
      .f3v('u_sTint', sh.tint.subarray(0, 6));
    quads(lit, e.near);
    d.heightBind();
    const hp = kit.program('craft-height', VS, HEIGHT_FS).use();
    relief(hp).tex('u_alb', e.alb);
    quads(hp, e.near);
    d.accDraw();
  }

  /** Frees the textures of sprites no layer shows any more. */
  gc(keep: Set<string>): void {
    const gl = this.kit.gl;
    for (const [v, e] of this.cache) {
      if (keep.has(v)) continue;
      for (const t of [e.alb, e.nrm, e.geo, e.ext]) gl.deleteTexture(t);
      this.cache.delete(v);
    }
  }

  dispose(): void {
    this.gc(new Set());
  }
}
