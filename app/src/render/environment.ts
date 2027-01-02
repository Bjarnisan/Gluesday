/**
 * Room environment maps ("skybox"): bake, pre-filter and SH9 ambient. OWNER: ENVIRONMENT.
 *
 *  - Texture: the room around the card (render/environmentDefs.ts) baked on the GPU into a 256^2
 *    hemi-octahedral map of the upper hemisphere with 9 pre-filtered mips (level i = Gaussian blur of
 *    sigma 0.008 rad x 2^i), sqrt(L/64)-encoded, RGBA16F (RGBA8 fallback). The rig lights are painted
 *    into it (the main light as the room's linked shape: a window, the fire, a flame, the scanner tube;
 *    the others as discs / rects), plus fairy lights and the photographer. ONE reflection source: with a
 *    texture tap the lamps live in the map, so the shader adds no analytic highlight (shaders/rig.ts envRefl).
 *  - Ambient: a 64^2 bake of the room ALONE (no rig lights, linked shapes, fairy dots or photographer),
 *    read back ONCE per room id, projected on SH9, folded with the cosine lobe into the polynomial
 *    convention of the contract (EnvAmbient), the floor added analytically, rotated by the room yaw on
 *    the CPU, its directionality capped, normalised so lum(E(up)) = 1 (lightNorm promise).
 *  - Bakes are keyed by content (room, lights, yaw, fairy lights, photographer), never by view: pan,
 *    zoom, render scale and export tiles never re-bake.
 */
import type { EnvironmentId, FairyPalette, LightKind } from '../model/types';
import type { EnvAmbient, RigGpu } from './contracts';
import type { GLKit, Program, RenderTarget } from './glkit';
import { LIGHT_KIND_ORDER } from '../model/sceneData';
import { FLASH_KIND_INDEX, kelvinRgb } from './light';
import { hexToRgb } from './util';
import { ENV_AUTHOR_KEY_AZ, environmentDef, type EnvDots, type EnvElement, type EnvironmentDef, type Rad } from './environmentDefs';

export const ENV_RES = 256;
export const ENV_LEVELS = 9;
export const ENV_SH_RES = 64;
export const ENV_MAX = 64;
export const ENV_S0 = 0.008;
const D = Math.PI / 180;
/** Cosine-lobe convolution per band (l = 0, 1, 1, 1, 2, ...). */
const A = [Math.PI, (2 * Math.PI) / 3, (2 * Math.PI) / 3, (2 * Math.PI) / 3, Math.PI / 4, Math.PI / 4, Math.PI / 4, Math.PI / 4, Math.PI / 4];
/** SH basis constants (Y_i = K_i x polynomial_i). */
const K = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274];
/** l = 2 de-ringing. */
const RING = [1, 1, 1, 1, 0.85, 0.85, 0.85, 0.85, 0.85];
/** Horizontal gradient <= 0.354 E(up): the ambient on a 45 deg tilt changes <= 25 %. */
export const SH_CAP = 0.354;

type V3 = [number, number, number];
const lum = (v: ArrayLike<number>) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const norm3 = (v: readonly number[]): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// =====================================================================================================
// hemi-octahedral mapping (shaders/environment.ts envUV; the bake's inverse)
// =====================================================================================================

/** Unit direction (x right, y down, z up) -> hemi-oct uv (straight up = centre, horizon = border). */
export function envUV(d: readonly number[]): [number, number] {
  const z = Math.max(d[2], 0) + 1e-5;
  const s = Math.abs(d[0]) + Math.abs(d[1]) + z;
  const px = d[0] / s, py = d[1] / s;
  return [(px + py) * 0.5 + 0.5, (px - py) * 0.5 + 0.5];
}

/** Hemi-oct uv -> unit direction. */
export function envDir(u: number, v: number): V3 {
  const sx = u * 2 - 1, sy = v * 2 - 1;
  const px = (sx + sy) / 2, py = (sx - sy) / 2;
  return norm3([px, py, 1 - Math.abs(px) - Math.abs(py)]);
}

/** Direction of azimuth / elevation in degrees (the app convention: az 0 = right, 90 = top of the screen). */
export function dirOf(azDeg: number, elDeg: number): V3 {
  const a = azDeg * D, e = elDeg * D;
  return [Math.cos(e) * Math.cos(a), -Math.cos(e) * Math.sin(a), Math.sin(e)];
}

/** Azimuth (degrees) of a direction. */
export function azOf(d: readonly number[]): number {
  return Math.atan2(-d[1], d[0]) / D;
}

// =====================================================================================================
// SH9
// =====================================================================================================

/** Radiance SH9 (27 floats, 9 x rgb, standard real basis) of a res^2 hemi-oct bake (sqrt(L/ENV_MAX) encoded, RGBA). */
export function projectSH9(px: ArrayLike<number>, res: number): Float64Array {
  const sh = new Float64Array(27);
  let ws = 0;
  for (let j = 0; j < res; j++)
    for (let i = 0; i < res; i++) {
      const sx = ((i + 0.5) / res) * 2 - 1, sy = ((j + 0.5) / res) * 2 - 1;
      const p0 = (sx + sy) / 2, p1 = (sx - sy) / 2, vz = 1 - Math.abs(p0) - Math.abs(p1);
      const vl = Math.hypot(p0, p1, vz);
      const x = p0 / vl, y = p1 / vl, z = vz / vl;
      const dw = 2 / (res * res) / (vl * vl * vl); // texel solid angle
      const Y = [0.282095, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)];
      const k = (j * res + i) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const L = px[k + ch] * px[k + ch] * ENV_MAX;
        for (let b = 0; b < 9; b++) sh[b * 3 + ch] += L * Y[b] * dw;
      }
      ws += dw;
    }
  const corr = (2 * Math.PI) / ws; // texel-centre quadrature (< 1 %)
  return sh.map((v) => v * corr);
}

/** Radiance SH9 -> folded polynomial irradiance / pi (the contract's convention: e(n) = c0 + c1 y + c2 z + ...). */
export function foldSH(sh: ArrayLike<number>): Float64Array {
  const c = new Float64Array(27);
  for (let i = 0; i < 27; i++) {
    const b = (i / 3) | 0;
    c[i] = (sh[i] * A[b] * K[b] * RING[b]) / Math.PI;
  }
  return c;
}

/** Evaluates a folded SH9 at the unit normal n (no clamp). */
export function evalFolded(c: ArrayLike<number>, n: readonly number[]): V3 {
  const b = [1, n[1], n[2], n[0], n[0] * n[1], n[1] * n[2], 3 * n[2] * n[2] - 1, n[0] * n[2], n[0] * n[0] - n[1] * n[1]];
  const e: V3 = [0, 0, 0];
  for (let i = 0; i < 9; i++) for (let ch = 0; ch < 3; ch++) e[ch] += c[i * 3 + ch] * b[i];
  return e;
}

/** Rotate folded (polynomial) SH coefficients by the yaw psi (rad): az_world = az_room + psi. In place. */
export function rotateYaw(c: Float64Array, psi: number): void {
  const cs = Math.cos(psi), sn = Math.sin(psi), c2 = Math.cos(2 * psi), s2 = Math.sin(2 * psi);
  for (let ch = 0; ch < 3; ch++) {
    const g = (b: number) => c[b * 3 + ch];
    const set = (b: number, v: number) => {
      c[b * 3 + ch] = v;
    };
    const x1 = g(3), y1 = g(1);
    set(3, cs * x1 + sn * y1);
    set(1, -sn * x1 + cs * y1); // (x, y)
    const xz = g(7), yz = g(5);
    set(7, cs * xz + sn * yz);
    set(5, -sn * xz + cs * yz); // (xz, yz)
    const a = g(8), b = g(4) / 2; // Q = [[a, b], [b, -a]] -> M Q M^T
    set(8, a * c2 + b * s2);
    set(4, 2 * (-a * s2 + b * c2));
  }
}

/**
 * The room's ambient for the shaders (CONTRACT EnvAmbient) from its radiance SH (room frame): the
 * floor (constant radiance below the horizon) added analytically (it adds 0 to E(up)), folded, rotated
 * by yaw, directionality capped (SH_CAP), normalised so lum(E(up)) = 1.
 */
export function ambientFromRoomSH(roomSH: ArrayLike<number>, yawRad: number, floor: readonly number[]): EnvAmbient {
  const withFloor = Float64Array.from(roomSH);
  for (let ch = 0; ch < 3; ch++) {
    withFloor[ch] += 0.282095 * 2 * Math.PI * floor[ch];
    withFloor[6 + ch] -= 0.488603 * Math.PI * floor[ch];
  }
  const c = foldSH(withFloor);
  rotateYaw(c, yawRad);
  const avg = Math.max(lum(evalFolded(c, [0, 0, 1])), 1e-4);
  const lumAt = (b: number) => lum([c[b * 3], c[b * 3 + 1], c[b * 3 + 2]]);
  const hz = Math.hypot(lumAt(1), lumAt(3));
  if (hz > SH_CAP * avg) {
    const f = (SH_CAP * avg) / hz;
    for (const b of [1, 3, 4, 5, 7, 8]) for (let ch = 0; ch < 3; ch++) c[b * 3 + ch] *= f;
  }
  return { sh9: Float32Array.from(c, (v) => v / avg), avg, floor: [floor[0], floor[1], floor[2]] };
}

// =====================================================================================================
// colours
// =====================================================================================================

/** Linear rgb of a blackbody (the rig's kelvinRgb: 6504 K = neutral), unit luminance, no negative channel. */
export function kelvinLin(k: number): V3 {
  const c = kelvinRgb(k).map((v) => Math.max(v, 0));
  const l = lum(c) || 1;
  return [c[0] / l, c[1] / l, c[2] / l];
}

/** Radiance of a Rad in env units (linear rgb). */
export function radRgb(r: Rad): V3 {
  let c: V3;
  if (r.tint) {
    const s = hexToRgb(r.tint).map((v) => Math.pow(v, 2.2));
    const l = lum(s) || 1;
    c = [s[0] / l, s[1] / l, s[2] / l];
  } else c = kelvinLin(r.k ?? 6500);
  return [c[0] * r.L, c[1] * r.L, c[2] * r.L];
}

/** Bulb colours (linear, unit luminance) of a fairy-light palette. */
export function fairyPaletteRgb(p: FairyPalette): V3[] {
  const unit = (c: readonly number[]): V3 => {
    const l = lum(c);
    return [c[0] / l, c[1] / l, c[2] / l];
  };
  if (p === 'multi') return [unit([1, 0.05, 0.02]), unit([0.05, 1, 0.1]), unit([0.05, 0.15, 1]), unit([1, 0.45, 0.05]), unit([1, 0.1, 0.6]), kelvinLin(2400)];
  if (p === 'cool') return [6000, 6000, 6300, 5800, 6000, 6600].map((k) => kelvinLin(k));
  const w = kelvinLin(2400);
  return [1, 0.95, 1.05, 0.9, 1, 1.1].map((s) => [w[0] * s, w[1] * s, w[2] * s] as V3);
}

// =====================================================================================================
// rig lights -> lamps painted into the map
// =====================================================================================================

export interface EnvLamp {
  /** Unit direction from the card centre towards the light (world: x right, y down, z up). */
  dir: V3;
  /** Pre-camera emission, env units (RigGpu.emit rgb). */
  emit: V3;
  /** Highlight half-angle, rad (RigGpu.shape x). */
  half: number;
  /** Glow falloff k (RigGpu.shape y). */
  glowK: number;
  /** Rect highlight (window / fire kinds) and its aspect w/h. */
  rect: boolean;
  aspect: number;
  /** 'flash': a capture's on-camera flash (light.ts FLASH_KIND_INDEX): painted as a disc, never linked to a room element. */
  kind: LightKind | 'flash';
}

/** The rig's lights as seen from the card centre (canvas mm, z = card top). */
export function lampsFromRig(rig: RigGpu, centre: readonly number[]): EnvLamp[] {
  const out: EnvLamp[] = [];
  for (let i = 0; i < rig.n; i++) {
    const p = rig.pos.subarray(4 * i, 4 * i + 4);
    const dir = p[3] > 0.5 ? norm3([p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]]) : norm3([p[0], p[1], p[2]]);
    const e = rig.emit.subarray(4 * i, 4 * i + 4);
    const s = rig.shape.subarray(4 * i, 4 * i + 4);
    out.push({
      dir,
      emit: [Math.max(0, e[0]), Math.max(0, e[1]), Math.max(0, e[2])],
      half: s[0],
      glowK: s[1],
      rect: s[2] > 0.5,
      aspect: s[3] || 1,
      kind: Math.round(e[3]) === FLASH_KIND_INDEX ? 'flash' : LIGHT_KIND_ORDER[Math.round(e[3])] ?? 'lamp',
    });
  }
  return out;
}

/** Inverse of a column-major mat3 (null when singular). */
function inv3(m: ArrayLike<number>): number[] | null {
  // column-major: m[c*3 + r]
  const a = m[0], b = m[3], c = m[6], d = m[1], e = m[4], f = m[7], g = m[2], h = m[5], i = m[8];
  const A0 = e * i - f * h, B0 = -(d * i - f * g), C0 = d * h - e * g;
  const det = a * A0 + b * B0 + c * C0;
  if (Math.abs(det) < 1e-12) return null;
  const r = [A0, -(b * i - c * h), b * f - c * e, B0, a * i - c * g, -(a * f - c * d), C0, -(a * h - b * g), a * e - b * d].map((v) => v / det);
  // r is row-major [row][col]; return column-major
  return [r[0], r[3], r[6], r[1], r[4], r[7], r[2], r[5], r[8]];
}

/**
 * What faces below the horizon see (EnvAmbient.floor, env units): the card's colour (linear albedo)
 * under the rig's whole light at the card centre (lights + ambient), white card = 1. From any RigGpu:
 * output of a flat white card = sum of the lights' flat irradiance + the ambient up, back through envM.
 */
export function cardFloor(rig: RigGpu, cardLin: readonly number[]): V3 {
  const out: V3 = [rig.sh[0] + rig.sh[6] + 2 * rig.sh[18], rig.sh[1] + rig.sh[7] + 2 * rig.sh[19], rig.sh[2] + rig.sh[8] + 2 * rig.sh[20]];
  for (let i = 0; i < rig.n; i++) for (let c = 0; c < 3; c++) out[c] += rig.col[i * 4 + c];
  const mi = inv3(rig.envM);
  let e: V3 = [1, 1, 1];
  if (mi) {
    e = [0, 1, 2].map((r) => mi[r] * out[0] + mi[3 + r] * out[1] + mi[6 + r] * out[2]).map((v) => Math.max(v, 0)) as V3;
    const l = lum(e);
    e = l > 1e-6 ? [e[0] / l, e[1] / l, e[2] / l] : [1, 1, 1];
  }
  return [clamp(cardLin[0], 0, 1) * e[0], clamp(cardLin[1], 0, 1) * e[1], clamp(cardLin[2], 0, 1) * e[2]];
}

// =====================================================================================================
// bake uniforms (pure: tested without a GPU)
// =====================================================================================================

export const MAX_EL = 8;
export const MAX_LAMP = 4;

export interface BakeInput {
  lamps: EnvLamp[];
  yawRad: number;
  /** rig.fairyLights (0..1.5): bulb luminance of the room's string. */
  fairyLights: number;
  palette: FairyPalette;
  /** photo finish + rig.photographer */
  photographer: boolean;
  /** The 64^2 ambient bake: room frame (yaw 0), no rig lights, linked shapes, dots or photographer. */
  forSH: boolean;
}

export interface BakeUniforms {
  el: Float32Array;
  nEl: number;
  dots: Float32Array;
  pal: Float32Array;
  lamp: Float32Array;
  nLamp: number;
  ceil: V3;
  wallHi: V3;
  wallLo: V3;
  bounce: V3;
  clutter: number;
  yaw: number;
  photo: number;
  /** Diagnostics: which rig light each linked element / the dots took (-1 none). */
  links: { element: number; lamp: number }[];
}

/** Unit horizontal "right" of a shape centred at c (cross(c, t1) is its "up"). */
function rightOf(c: readonly number[]): V3 {
  const t = cross([0, 0, 1], c);
  return Math.hypot(t[0], t[1], t[2]) < 1e-4 ? [0, 1, 0] : norm3(t);
}

const scaleV = (v: readonly number[], s: readonly number[] | number): V3 =>
  typeof s === 'number' ? [v[0] * s, v[1] * s, v[2] * s] : [v[0] * s[0], v[1] * s[1], v[2] * s[2]];

/** The 5 vec4 of one shape (ENV_BAKE_FS u_el layout) centred at c; rgb multiplied by mul. */
function packElement(out: Float32Array, slot: number, e: EnvElement, c: V3, mul: readonly number[]): void {
  const o = slot * 20;
  const put = (k: number, a: number, b: number, cc: number, d: number) => {
    out[o + k * 4] = a;
    out[o + k * 4 + 1] = b;
    out[o + k * 4 + 2] = cc;
    out[o + k * 4 + 3] = d;
  };
  if (e.kind === 'band') {
    // a lamp tube: the great circle through the horizontal axis perpendicular to c's azimuth and c
    const axis = rightOf(c);
    const n = norm3(cross(axis, c));
    const core = scaleV(radRgb(e.core), mul);
    put(0, 3, c[0], c[1], c[2]);
    put(1, n[0], n[1], n[2], (e.width / 2) * D);
    put(2, e.halo ?? 0, Math.max((e.haloW ?? 1) * D, 1e-3), 0, 0);
    put(3, core[0], core[1], core[2], 0);
    put(4, 0, 0, 0, 0);
    return;
  }
  const t1 = rightOf(c);
  if (e.kind === 'rect') {
    const top = scaleV(radRgb(e.top), mul), bot = scaleV(radRgb(e.bottom), mul);
    const bars = e.bars ?? [1, 1, 0];
    put(0, 1, c[0], c[1], c[2]);
    put(1, t1[0], t1[1], t1[2], Math.tan((e.w / 2) * D));
    put(2, Math.tan((e.h / 2) * D), e.round ?? 0, bars[2] * D, 0);
    put(3, top[0], top[1], top[2], bars[0]);
    put(4, bot[0], bot[1], bot[2], bars[1]);
    return;
  }
  const core = scaleV(radRgb(e.core), mul);
  put(0, 2, c[0], c[1], c[2]);
  put(1, t1[0], t1[1], t1[2], Math.tan(e.r * D));
  put(2, e.aspect ?? 1, e.halo ?? 0, Math.tan(Math.max(e.haloR ?? 1, 0.05) * D), 0);
  put(3, core[0], core[1], core[2], 0);
  put(4, 0, 0, 0, 0);
}

/** Solid angle (sr) of a disc of angular radius r (rad). */
const discOmega = (r: number) => 2 * Math.PI * (1 - Math.cos(r));

/** Radiance multiplier of a rig light painted as a disc / rect of solid angle omega (design: 4.5 at 0.196 sr). */
const lampL = (omega: number) => 4.5 * Math.sqrt(0.196 / Math.max(omega, 1e-5));

/**
 * Uniforms of ENV_BAKE_FS for one room. Room elements sit at AUTHOR_KEY_AZ + az (+ yaw for the texture);
 * linked elements at their rig light; other rig lights as discs (rects for window / fire kinds).
 */
export function packBake(def: EnvironmentDef, inp: BakeInput): BakeUniforms {
  const el = new Float32Array(MAX_EL * 20);
  const dots = new Float32Array(20);
  const pal = new Float32Array(18);
  const lamp = new Float32Array(MAX_LAMP * 12);
  const links: { element: number; lamp: number }[] = [];
  const yawDeg = inp.forSH ? 0 : inp.yawRad / D;
  const lamps = inp.forSH ? [] : inp.lamps;
  const used = new Set<number>();
  let nEl = 0;

  // ---- room elements (linked ones take the first unused rig light of a matching kind, key first)
  def.elements.forEach((e, ei) => {
    if (nEl >= MAX_EL) return;
    if (e.link) {
      if (inp.forSH) return;
      const li = lamps.findIndex((l, i) => !used.has(i) && l.kind !== 'flash' && e.link!.includes(l.kind));
      links.push({ element: ei, lamp: li });
      if (li < 0) return;
      used.add(li);
      const L = lamps[li];
      const le = lum(L.emit);
      const s = clamp(le / Math.max(def.linkEmit, 1e-3), 0, 4);
      const ref = kelvinLin(def.linkK);
      const col = le > 1e-6 ? L.emit.map((v, k) => clamp(v / le / ref[k], 0, 4) * s) : [0, 0, 0];
      packElement(el, nEl++, e, L.dir, col);
      return;
    }
    packElement(el, nEl++, e, dirOf(ENV_AUTHOR_KEY_AZ + e.az + yawDeg, e.el), [1, 1, 1]);
  });

  // ---- fairy lights: the room's string (follows the first 'fairy' rig light's azimuth), or a garland
  // at a fairy rig light in a room without one
  if (!inp.forSH) {
    const fi = lamps.findIndex((l, i) => !used.has(i) && l.kind === 'fairy');
    let d: EnvDots | null = def.dots ?? null;
    let c: V3 | null = null;
    let L = 0;
    if (d) {
      c = fi >= 0 ? dirOf(azOf(lamps[fi].dir), d.el) : dirOf(ENV_AUTHOR_KEY_AZ + d.az + yawDeg, d.el);
      L = d.L * clamp(inp.fairyLights, 0, 1.5);
    } else if (fi >= 0) {
      d = { shape: 'garland', az: 0, el: 0, w: 40, h: 6, cell: 1.6, bulb: 0.22, L: 35, density: 0.7, glow: 0, seed: 31 };
      c = lamps[fi].dir;
      L = d.L * clamp(lum(lamps[fi].emit) / 0.2, 0.25, 2) * clamp(inp.fairyLights, 0, 1.5);
    }
    if (fi >= 0 && d) {
      used.add(fi);
      links.push({ element: -1, lamp: fi });
    }
    if (d && c) {
      const t1 = rightOf(c);
      const bk = d.backing ? radRgb(d.backing) : ([0, 0, 0] as V3);
      dots.set([c[0], c[1], c[2], 1, t1[0], t1[1], t1[2], Math.tan(d.cell * D)], 0);
      dots.set([Math.tan((d.w / 2) * D), Math.tan((d.h / 2) * D), d.shape === 'tree' ? 1 : 0, Math.tan(d.bulb * D)], 8);
      dots.set([bk[0], bk[1], bk[2], L], 12);
      dots.set([clamp(d.density, 0, 1), d.seed, d.glow ?? 0, 0], 16);
    }
    fairyPaletteRgb(inp.palette).forEach((p, i) => pal.set(p, i * 3));
  }

  // ---- the other rig lights: discs (rect shapes for window / fire kinds); every light keeps the
  // soft glow of the walls around it (also the linked ones)
  let nLamp = 0;
  lamps.forEach((L, i) => {
    if (nLamp >= MAX_LAMP) return;
    const isFairyLinked = links.some((k) => k.element < 0 && k.lamp === i);
    if (isFairyLinked) return;
    const linked = used.has(i);
    let r = 0;
    let core: V3 = [0, 0, 0];
    if (!linked) {
      if (L.rect && nEl < MAX_EL) {
        const hh = Math.max(L.half, 0.02), hw = Math.max(L.half * L.aspect, 0.02);
        const m = lampL(4 * hh * hw);
        const fire = L.kind === 'fire';
        const e: EnvElement = fire
          ? { kind: 'rect', az: 0, el: 0, w: (2 * hw) / D, h: (2 * hh) / D, round: 0.35, top: { L: 0.35 * m }, bottom: { L: 1.3 * m } }
          : { kind: 'rect', az: 0, el: 0, w: (2 * hw) / D, h: (2 * hh) / D, bars: [2, 2, 1.4], top: { L: 1.1 * m }, bottom: { L: 0.9 * m } };
        // (Rad k 6500 = neutral: the light's own colour comes in through mul)
        packElement(el, nEl++, e, L.dir, L.emit);
      } else {
        r = Math.max(L.half, 0.01);
        core = scaleV(L.emit, lampL(discOmega(r)));
      }
    }
    const g = scaleV(L.emit, def.lampGlow ?? 0.45);
    lamp.set([L.dir[0], L.dir[1], L.dir[2], r, core[0], core[1], core[2], L.glowK, g[0], g[1], g[2], 0], nLamp * 12);
    nLamp++;
  });

  return {
    el,
    nEl,
    dots,
    pal,
    lamp,
    nLamp,
    ceil: radRgb(def.room.ceiling),
    wallHi: radRgb(def.room.wallHi),
    wallLo: radRgb(def.room.wallLo),
    bounce: [def.room.bounce, Math.cos(ENV_AUTHOR_KEY_AZ * D), -Math.sin(ENV_AUTHOR_KEY_AZ * D)],
    clutter: def.room.clutter,
    yaw: inp.forSH ? 0 : inp.yawRad,
    photo: !inp.forSH && inp.photographer ? def.photographer : 0,
    links,
  };
}

/**
 * Diagnostics: cosine-weighted irradiance / pi at an upward normal (env units) of one room element
 * (numeric, CPU; rect / disc coverage only). Used for the "cool share" readout (dusk window vs ambient).
 */
export function elementUpIrradiance(e: EnvElement, res = 160): V3 {
  if (e.kind === 'band') return [0, 0, 0];
  const c = dirOf(ENV_AUTHOR_KEY_AZ + e.az, e.el);
  const t1 = rightOf(c);
  const up = cross(c, t1);
  const acc: V3 = [0, 0, 0];
  for (let j = 0; j < res; j++)
    for (let i = 0; i < res; i++) {
      const d = envDir((i + 0.5) / res, (j + 0.5) / res);
      const sx = ((i + 0.5) / res) * 2 - 1, sy = ((j + 0.5) / res) * 2 - 1;
      const p0 = (sx + sy) / 2, p1 = (sx - sy) / 2, vz = 1 - Math.abs(p0) - Math.abs(p1);
      const vl = Math.hypot(p0, p1, vz);
      const dw = 2 / (res * res) / (vl * vl * vl);
      const front = d[0] * c[0] + d[1] * c[1] + d[2] * c[2];
      if (front < 0.05) continue;
      const qx = (d[0] * t1[0] + d[1] * t1[1] + d[2] * t1[2]) / front;
      const qy = (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / front;
      let L: V3 | null = null;
      if (e.kind === 'rect') {
        const hw = Math.tan((e.w / 2) * D), hh = Math.tan((e.h / 2) * D);
        if (Math.abs(qx) <= hw && Math.abs(qy) <= hh) {
          const t = clamp(qy / (2 * hh) + 0.5, 0, 1);
          const a = radRgb(e.bottom), b = radRgb(e.top);
          L = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        }
      } else if (Math.hypot(qx, qy / (e.aspect ?? 1)) <= Math.tan(e.r * D)) L = radRgb(e.core);
      if (L) for (let k = 0; k < 3; k++) acc[k] += (L[k] * Math.max(d[2], 0) * dw) / Math.PI;
    }
  return acc;
}

// =====================================================================================================
// GPU
// =====================================================================================================

/** Bake timing / counters (diagnostics, harness). */
export interface EnvStats {
  texBakes: number;
  shReads: number;
  /** CPU submit time of the last texture bake (ms). */
  lastTexMs: number;
  /** Time of the last SH bake + synchronous readback (ms). */
  lastShMs: number;
}

export class EnvironmentMaps {
  private tex: WebGLTexture | null = null;
  private fbo: WebGLFramebuffer | null = null;
  private shRT: RenderTarget | null = null;
  private texKey = '';
  /** Radiance SH9 of each room alone (room frame), read back once per room id. */
  private roomSH = new Map<string, Float64Array>();
  private amb = new Map<string, EnvAmbient>();
  readonly stats: EnvStats = { texBakes: 0, shReads: 0, lastTexMs: 0, lastShMs: 0 };

  constructor(
    private kit: GLKit,
    private prog: (name: string) => Program,
  ) {}

  /**
   * Bakes the map of room `id` with the rig's lights painted in, if anything that shows changed (the
   * key is content only: never per view / tile). Call before any pass state is set up: it binds its
   * own framebuffer, program and viewport.
   */
  update(id: EnvironmentId, lamps: EnvLamp[], yawRad: number, fairyLights: number, palette: FairyPalette, photographer: boolean): void {
    const def = environmentDef(id);
    if (!def) return;
    const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
    const key = JSON.stringify([
      id,
      r4(yawRad),
      r4(fairyLights),
      palette,
      photographer,
      lamps.map((l) => [...l.dir, ...l.emit, l.half, l.glowK, l.aspect].map(r4).concat(l.rect ? 1 : 0).join(',') + l.kind),
      this.kit.colorBufferFloat,
    ]);
    if (key === this.texKey && this.tex) return;
    this.bakeTex(def, { lamps, yawRad, fairyLights, palette, photographer, forSH: false });
    this.texKey = key;
  }

  /** The baked map (null before the first update). */
  texture(): WebGLTexture | null {
    return this.tex;
  }

  /**
   * The room's ambient (CONTRACT EnvAmbient) at this yaw, with `floor` = the radiance below the horizon
   * in env units (the card under the room's light: cardFloor). Cached: the same object comes back while
   * nothing changes (computeLight memoises on it).
   */
  ambient(id: EnvironmentId, yawRad: number, floor: readonly number[] = [0.5, 0.5, 0.5]): EnvAmbient {
    const fl = [0, 1, 2].map((k) => Math.round(clamp(floor[k], 0, 2) * 1e4) / 1e4);
    const key = `${id}|${yawRad.toFixed(5)}|${fl.join(',')}`;
    const hit = this.amb.get(key);
    if (hit) return hit;
    const a = ambientFromRoomSH(this.roomSHOf(id), yawRad, fl);
    if (this.amb.size > 32) this.amb.clear();
    this.amb.set(key, a);
    return a;
  }

  /** Radiance SH of the room alone (bake + readback once per room id). */
  roomSHOf(id: EnvironmentId): Float64Array {
    let sh = this.roomSH.get(id);
    if (!sh) {
      const def = environmentDef(id);
      sh = def ? this.bakeSH(def) : new Float64Array(27);
      this.roomSH.set(id, sh);
    }
    return sh;
  }

  private asked: { id: EnvironmentId; sync: WebGLSync; buf: WebGLBuffer; n: number } | null = null;
  /**
   * The same, asked for before a picture needs it: the page waits at the reading back until the graphics process is through with all that was sent before, and the first picture
   * of a card did so in the middle of being drawn. Here the numbers are fetched when they lie ready. (A picture that comes first reads them itself.)
   */
  ahead(id: EnvironmentId): void {
    const gl = this.kit.gl, def = environmentDef(id);
    if (!def || this.roomSH.has(id) || this.asked?.id === id || gl.isContextLost()) return;
    this.drop();
    this.drawSH(def);
    const buf = gl.createBuffer(), n = ENV_SH_RES * ENV_SH_RES * 4, fl = this.kit.colorBufferFloat;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, fl ? n * 4 : n, gl.STREAM_READ);
    gl.readPixels(0, 0, ENV_SH_RES, ENV_SH_RES, gl.RGBA, fl ? gl.FLOAT : gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync || !buf) return void (buf && gl.deleteBuffer(buf));
    const mine = (this.asked = { id, sync, buf, n }), from = performance.now();
    const look = (): void => {
      if (this.asked !== mine) return;
      if (gl.isContextLost() || this.roomSH.has(id) || performance.now() - from > 5000) return this.drop();
      // (nor while something heavier has been sent since: fetching them is a question like any other)
      if (gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED || !this.kit.through()) return void setTimeout(look, 4);
      const raw = fl ? new Float32Array(n) : new Uint8Array(n);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, raw);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      this.drop();
      this.stats.shReads++;
      this.roomSH.set(id, projectSH9(raw instanceof Float32Array ? raw : Float32Array.from(raw, (v) => v / 255), ENV_SH_RES));
    };
    setTimeout(look, 0);
  }
  private drop(): void {
    const a = this.asked, gl = this.kit.gl;
    this.asked = null;
    if (!a || gl.isContextLost()) return;
    gl.deleteSync(a.sync);
    gl.deleteBuffer(a.buf);
  }

  dispose(): void {
    const gl = this.kit.gl;
    this.drop();
    if (this.tex) gl.deleteTexture(this.tex);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    this.shRT?.dispose();
    this.tex = null;
    this.fbo = null;
    this.shRT = null;
    this.texKey = '';
    this.roomSH.clear();
    this.amb.clear();
  }

  private setBake(p: Program, u: BakeUniforms, res: number): void {
    p.use()
      .f4v('u_el', u.el)
      .i('u_nEl', u.nEl)
      .f4v('u_dots', u.dots)
      .f3v('u_pal', u.pal)
      .f4v('u_lamp', u.lamp)
      .i('u_nLamp', u.nLamp)
      .f('u_ceil', ...u.ceil)
      .f('u_wallHi', ...u.wallHi)
      .f('u_wallLo', ...u.wallLo)
      .f('u_bounce', ...u.bounce)
      .f('u_clutter', u.clutter)
      .f('u_yaw', u.yaw)
      .f('u_photo', u.photo)
      .f('u_res', res);
  }

  private prepState(): void {
    const gl = this.kit.gl;
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, true);
  }

  private bakeTex(def: EnvironmentDef, inp: BakeInput): void {
    const t0 = performance.now();
    const gl = this.kit.gl;
    if (!this.tex) {
      this.tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texStorage2D(gl.TEXTURE_2D, ENV_LEVELS, this.kit.colorBufferFloat ? gl.RGBA16F : gl.RGBA8, ENV_RES, ENV_RES);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.fbo = gl.createFramebuffer()!;
    }
    this.prepState();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, ENV_RES, ENV_RES);
    this.setBake(this.prog('render-env-bake'), packBake(def, inp), ENV_RES);
    this.kit.drawQuad();
    const fp = this.prog('render-env-filter');
    for (let i = 1; i < ENV_LEVELS; i++) {
      // sample only level i-1 while drawing level i: no feedback loop
      const r = ENV_RES >> i;
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, i - 1);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, i - 1);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, i);
      gl.viewport(0, 0, r, r);
      fp.use()
        .tex('u_src', this.tex)
        .f('u_res', r)
        .f('u_sigma', 0.866 * ENV_S0 * 2 ** i);
      this.kit.drawQuad();
    }
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, ENV_LEVELS - 1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.stats.texBakes++;
    this.stats.lastTexMs = performance.now() - t0;
  }

  /** The room as the numbers are taken from it: drawn, and bound for reading. */
  private drawSH(def: EnvironmentDef): void {
    const gl = this.kit.gl, fl = this.kit.colorBufferFloat;
    this.shRT ??= this.kit.target(ENV_SH_RES, ENV_SH_RES, [
      fl ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE },
    ]);
    this.prepState();
    this.shRT.bind();
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    this.setBake(this.prog('render-env-bake'), packBake(def, { lamps: [], yawRad: 0, fairyLights: 0, palette: 'warm', photographer: false, forSH: true }), ENV_SH_RES);
    this.kit.drawQuad();
  }

  private bakeSH(def: EnvironmentDef): Float64Array {
    const t0 = performance.now();
    const gl = this.kit.gl;
    const fl = this.kit.colorBufferFloat;
    this.drawSH(def);
    const n = ENV_SH_RES * ENV_SH_RES * 4;
    let px: Float32Array;
    if (fl) {
      px = new Float32Array(n);
      gl.readPixels(0, 0, ENV_SH_RES, ENV_SH_RES, gl.RGBA, gl.FLOAT, px);
    } else {
      const u = new Uint8Array(n);
      gl.readPixels(0, 0, ENV_SH_RES, ENV_SH_RES, gl.RGBA, gl.UNSIGNED_BYTE, u);
      px = Float32Array.from(u, (v) => v / 255);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.stats.shReads++;
    this.stats.lastShMs = performance.now() - t0;
    return projectSH9(px, ENV_SH_RES);
  }
}
