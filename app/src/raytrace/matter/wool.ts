/**
 * Cotton wool in photo quality: a cloud, not a skin. The mesh only says how far it reaches. Light goes in, is turned round from fibre to
 * fibre and comes out somewhere else, so it has no hard side in shade; near its outside the fibres lie so far apart that what is below
 * shows through, so thin tips and its outline are haze.
 */
import { mulberry32 } from '../../util/random';
import type { RtMesh, RtTexture } from '../scene';

/** How often light is turned per mm where the wool is thickest, and how deep below its outside that is, mm. */
const DENSE = 5;
const LOOSE_MM = 1.7;
/** How far a bent card may stand up into it, mm. */
const CARD_RISES = 5;
/** Texels of the map of its heights, each way. */
const MAP = 192;
/** Of that, what a shadow under it feels: light that was turned still arrives. */
const SHADES = 0.16;

/** What the shader wants to know at a corner of the mesh instead of a place in a picture: how thick the wool is there, mm. */
export function woolThickness(positions: Float32Array): Float32Array {
  const low = new Map<string, number>(), high = new Map<string, number>(), at = (i: number): string => `${positions[i]},${positions[i + 1]}`;
  for (let i = 0; i < positions.length; i += 3) {
    const k = at(i), z = positions[i + 2];
    low.set(k, Math.min(low.get(k) ?? Infinity, z));
    high.set(k, Math.max(high.get(k) ?? -Infinity, z));
  }
  const uv = new Float32Array((positions.length / 3) * 2);
  for (let i = 0, j = 0; i < positions.length; i += 3, j += 2) uv[j] = high.get(at(i))! - low.get(at(i))!;
  return uv;
}

/** The top of the wool as a picture (alpha: from `low`, `high` mm in all), and the place on the card it covers: x, y, width, height. */
export function woolMap(m: Pick<RtMesh, 'positions' | 'indices'>, topCount: number): { tex: RtTexture; box: [number, number, number, number]; low: number; high: number } {
  const { positions: P, indices: I } = m, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  const w = hi[0] - lo[0] + 0.4, h = hi[1] - lo[1] + 0.4, x0 = lo[0] - 0.2, y0 = lo[1] - 0.2, high = Math.max(0.1, hi[2] - lo[2]);
  const data = new Uint8Array(4 * MAP * MAP);
  for (let t = 0; t < topCount; t += 3) {
    const v = [0, 1, 2].map((k) => { const i = 3 * I[t + k]; return [((P[i] - x0) / w) * MAP - 0.5, ((P[i + 1] - y0) / h) * MAP - 0.5, (P[i + 2] - lo[2]) / high]; });
    const [a, b, c] = v, det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(det) < 1e-9) continue;
    const x1 = Math.min(MAP - 1, Math.floor(Math.max(a[0], b[0], c[0]))), y1 = Math.min(MAP - 1, Math.floor(Math.max(a[1], b[1], c[1])));
    for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); y <= y1; y++) for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); x <= x1; x++) {
      const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det, q = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det;
      if (u < -1e-6 || q < -1e-6 || u + q > 1 + 1e-6) continue;
      const i = 4 * (y * MAP + x) + 3;
      data[i] = Math.max(data[i], Math.round(255 * Math.min(1, Math.max(0, a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * q))));
    }
  }
  return { tex: { width: MAP, height: MAP, data }, box: [x0, y0, w, h], low: lo[2], high };
}

/** Loose fibres on the outside of the wool: how many per square mm, how long and how thick (mm; a little thicker than cotton is, or no picture would show them). */
const HAIRS = 1.5, HAIR_MM = [2, 7.5] as const, HAIR_R = 0.011, PARTS = 14;

/** Fibres that curl along the top of the wool, in it and out of it. The same every time for a seed. */
export function woolHairs(m: Pick<RtMesh, 'positions' | 'normals' | 'indices'>, topCount: number, seed: number): RtMesh {
  const { positions: P, normals: N, indices: I } = m, rnd = mulberry32(seed), p: number[] = [], n: number[] = [], index: number[] = [];
  const unit = (v: number[]): number[] => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a: number[], b: number[]): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let owed = rnd();
  for (let t = 0; t < topCount; t += 3) {
    const [a, b, c] = [3 * I[t], 3 * I[t + 1], 3 * I[t + 2]], e = [0, 1, 2].map((k) => P[b + k] - P[a + k]), f = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
    for (owed += 0.5 * Math.hypot(...cross(e, f)) * HAIRS; owed >= 1; owed--) {
      let u = rnd(), v = rnd();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const up = unit([0, 1, 2].map((k) => N[a + k])), sunk = 0.9 * rnd() - 0.15;
      let at = [0, 1, 2].map((k) => P[a + k] + e[k] * u + f[k] * v - up[k] * sunk);
      let way = unit(cross(up, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5])), bend = [0, 0, 0];
      const step = (HAIR_MM[0] + (HAIR_MM[1] - HAIR_MM[0]) * rnd() ** 2) / PARTS, lift = 0.5 * (rnd() - 0.35), first = p.length / 3;
      for (let i = 0; i <= PARTS; i++) {
        const side = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), over = cross(side, way), r = HAIR_R * (i === PARTS ? 0.3 : 1);
        for (let k = 0; k < 3; k++) {
          const q = (k * 2 * Math.PI) / 3, d = [0, 1, 2].map((x) => side[x] * Math.cos(q) + over[x] * Math.sin(q));
          for (let x = 0; x < 3; x++) { p.push(at[x] + d[x] * r); n.push(d[x]); }
          if (i) { const s = first + 3 * i, j = (k + 1) % 3; index.push(s - 3 + k, s - 3 + j, s + j, s - 3 + k, s + j, s + k); }
        }
        bend = bend.map((x) => 0.8 * x + 0.75 * (rnd() - 0.5));
        way = unit(way.map((x, k) => x + bend[k] + (0.16 * lift) * up[k]));
        at = at.map((x, k) => x + way[k] * step);
      }
    }
  }
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array((p.length / 3) * 2), indices: new Uint32Array(index), material: 0 };
}

/** How thick the loose fibres are said to be, mm: body.ts knows them by it. */
export const WOOL_FIBRE = 0.0187;

export const WOOL_DIMS = /* wgsl */ `/*?wool*/  if (matter[tris[i].mat & MAT_IX].kind == 8.0) { return vec4f(0.0, 0.0, 0.0, 1.0 - exp(-${SHADES} * max(0.0, A.u0 * (1.0 - u - v) + A.u1 * u + A.u2 * v))); }/*!*/
`;

export const WOOL_WGSL = /* wgsl */ `/*?wool*/
fn hash3(p: vec3f) -> f32 { let q = vec3u(bitcast<u32>(i32(p.x)), bitcast<u32>(i32(p.y)), bitcast<u32>(i32(p.z))); return f32(hash((q.x * 0x9e3779b1u) ^ hash((q.y * 0x85ebca6bu) ^ hash(q.z)))) * 2.3283064e-10; }
fn noise3(p: vec3f) -> f32 {
  let i = floor(p); let f = p - i; let w = f * f * (3.0 - 2.0 * f); var c = array<f32, 8>();
  for (var k = 0; k < 8; k++) { c[k] = hash3(i + vec3f(f32(k & 1), f32((k >> 1) & 1), f32(k >> 2))); }
  let x = mix(vec4f(c[0], c[2], c[4], c[6]), vec4f(c[1], c[3], c[5], c[7]), w.x); let y = mix(x.xz, x.yw, w.y); return mix(y.x, y.y, w.z);
}
/** How close the fibres lie at a point so far below the outside, 0..1: tufts, and strands that run through them. */
fn woolAt(p: vec3f, deep: f32) -> f32 {
  if (deep > ${(LOOSE_MM + 1.4).toFixed(1)}) { return 0.4; }
  let bent = p + 1.3 * vec3f(noise3(p * 0.45 + 3.0), noise3(p * 0.45 + 31.0), noise3(p * 0.45 + 67.0));
  let tuft = noise3(bent * 0.8); let s = noise3(vec3f(dot(bent, vec3f(0.8, 0.6, 0.0)) * 0.5, dot(bent, vec3f(-0.6, 0.8, 0.0)) * 3.4, bent.z * 3.4) + 11.0);
  let strand = pow(1.0 - abs(2.0 * s - 1.0), 3.0);
  let x = clamp((deep - 1.4 * (1.0 - tuft)) / ${LOOSE_MM}, 0.0, 1.0);
  return x * x * (0.12 + 0.88 * strand * strand) + 0.05 * strand * ramp(0.0, 0.4, deep);
}
/** How far below the top of the wool a point is, mm; not above 0 = outside. (Looked up in a map of its heights: to search the card for the faces above at every turn took three times as long.) */
fn woolDeep(ix: u32, p: vec3f) -> f32 {
  let M = &scn.mats[ix]; let q = (p.xy - (*M).fibre.xy) / (*M).fibre.zw; if (any(q < vec2f(0.0)) || any(q > vec2f(1.0))) { return 0.0; }
  let a = textureSampleLevel(atlas, samp, (*M).uv.xy + q * (*M).uv.zw, (*M).layer, 0.0).a;
  return select(min((*M).behind.x + a * (*M).behind.y - p.z, 50.0), 0.0, a < 0.004 || p.z < (*M).behind.x);
}
var<private> woolP: vec3f;
var<private> woolNg: vec3f;
/** 1: it went through between the fibres. 4: it was turned round inside, and leaves at woolP. */
fn meetWool(ix: u32, h: Hit, o: ptr<function, vec3f>, d: ptr<function, vec3f>, thr: ptr<function, vec3f>) -> u32 {
  var w = *d; var q = *o + w * (h.t + 1e-3); var turns = 0; let own = scn.mats[ix].color; let floor_ = scn.mats[ix].behind.x;
  for (var i = 0; i < 200; i++) {
    // (once it has been turned a few times only the drift counts: longer steps, fewer turns)
    let s = -log(1.0 - walkRand()) / ${DENSE} * select(1.0, 2.5, turns > 6);
    // (a bent card can stand up into it: there the wool ends)
    if (w.z < 0.0 && q.z < floor_ + ${CARD_RISES}.0) { let g = solidBelow(q, w, s); if (g.tri != NONE) { *o = q + w * max(0.0, g.t - 2e-3); *d = w; return 1u; } }
    q += w * s;
    let deep = woolDeep(ix, q);
    if (deep <= 0.0) {
      // (between the fibres, or out at the bottom: on to what lies there)
      if (turns == 0 || w.z < 0.0) { *o = q; *d = w; return 1u; }
      let e = 0.4; let z = vec3f(q.xy, q.z - 1.0);
      let g = vec2f(woolDeep(ix, z + vec3f(e, 0.0, 0.0)) - woolDeep(ix, z - vec3f(e, 0.0, 0.0)), woolDeep(ix, z + vec3f(0.0, e, 0.0)) - woolDeep(ix, z - vec3f(0.0, e, 0.0))) / (2.0 * e);
      woolP = q; woolNg = normalize(vec3f(clamp(-g, vec2f(-3.0), vec2f(3.0)), 1.0)); skinN = normalize(woolNg + 0.9 * w + vec3f(0.0, 0.0, 0.35)); return 4u;
    }
    if (walkRand() >= woolAt(q, deep)) { continue; }
    turns++; *thr *= mix(vec3f(1.0), own, 0.02) * 0.999;
    let c = 2.0 * walkRand() - 1.0; let a = 2.0 * PI * walkRand(); w = vec3f(sqrt(max(0.0, 1.0 - c * c)) * vec2f(cos(a), sin(a)), c);
  }
  // (lost in it)
  *thr = vec3f(0.0); woolP = q; woolNg = vec3f(0.0, 0.0, 1.0); skinN = woolNg; return 4u;
}
/*!*/`;
