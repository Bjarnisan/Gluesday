/**
 * WGSL of the search for what a ray meets, spliced into the tracer (shaders.ts). The tree is the one of wide.ts: four boxes are tested at
 * once from 64 bytes, whatever looks away from the ray is passed by as a whole, and the nearest comes first, a leaf like any other box.
 */
import type { Quality } from './quality';
import { LEAN, STACK } from './wide';

/** 'old': as it was until December 2026, for the speed test (raytest/) to compare with. The pictures are the same.
 *  'ahead', photos only: the new way, and light's walks inside the paper are made ahead (walks.ts): the same picture with other grains of noise. */
export type Way = 'new' | 'old' | 'ahead';
/** The way the program works; the others are for the speed test. */
export const wayOf = (quality: Quality): Way => (quality === 'photo' ? 'ahead' : 'new');

/**
 * No search takes more turns than this, and no ray goes through more films. A search ends by itself; if ever one did not (a fault in a tree, or in a driver),
 * it would hold the graphics card until Windows restarts it, and every program on the screen loses its pictures. So it is counted, and what it has found by then counts.
 */
export const MOST_TURNS = 65536, MOST_FILMS = 4096;

const HEAD = /* wgsl */ `
/** Share of the light the films on the way let through; set by traceRay(any). */
var<private> open: f32;
struct Hit { t: f32, tri: u32, u: f32, v: f32 };
`;
const NEW_WGSL = /* wgsl */ `fn four(w: u32) -> vec4f { return vec4f(unpack4xU8(w)); }
fn childOf(n: u32, k: u32) -> u32 { let r = nodes[n * 4u + 3u]; return select(select(r.x, r.y, (k & 1u) != 0u), select(r.z, r.w, (k & 1u) != 0u), (k & 2u) != 0u); }
/**
 * The nearest face between tmin and tmax, neither included; with any = true the first one found, and films only dim (see open). Films may
 * lie at the very same height: past the face (after), met at tmin, those come in the order of their numbers (Tri.rank, not where they are stored).
 */
fn traceRay(o: vec3f, d: vec3f, tmin: f32, tmax: f32, any: bool, after: u32) -> Hit {
  var h = Hit(tmax, NONE, 0.0, 0.0);
  open = 1.0;
  let inv = 1.0 / select(vec3f(1e-12), d, abs(d) > vec3f(1e-12));
  let back = inv < vec3f(0.0);
  let steep = d.z / max(length(d.xy), 1e-9) * ${(127 / LEAN).toFixed(4)};   // (against lean: a face that looks up is met from below only by a ray flatter than it is steep)
  var stack: array<u32, ${STACK}>;   // one a level: the node, which children are still to do (2 bits each, the next one lowest), and how many
  var sp = 0u;
  var cur = 0u;
  for (var turn = 0u; turn < ${MOST_TURNS}u; turn++) {
    if ((cur & 0x80000000u) == 0u) {
      let A = nodes[cur * 4u]; let B = nodes[cur * 4u + 1u]; let C = nodes[cur * 4u + 2u];
      let low = B.xyz; let high = C.xyz;
      let at = select(low, high, back); let to = select(high, low, back);
      let S = bitcast<vec3f>((vec3u(A.w, A.w >> 8u, A.w >> 16u) & vec3u(255u)) << vec3u(23u)) * inv; let O = (bitcast<vec3f>(A.xyz) - o) * inv;
      let t0 = max(max(four(at.x) * S.x + O.x, four(at.y) * S.y + O.y), max(four(at.z) * S.z + O.z, vec4f(0.0)));
      let t1 = min(min(four(to.x) * S.x + O.x, four(to.y) * S.y + O.y), min(four(to.z) * S.z + O.z, vec4f(h.t)));
      let lean = vec4f(unpack4xI8(B.w));
      // (sorted by where the ray enters, with the number of the child in the two lowest bits)
      let k = select(vec4u(NONE), (bitcast<vec4u>(t0) & vec4u(0x7ffffffcu)) | vec4u(0u, 1u, 2u, 3u), (t0 <= t1) & (lean * steep <= lean * lean));
      let a = vec4u(min(k.xz, k.yw), max(k.xz, k.yw)); let b = vec4u(min(a.xz, a.yw), max(a.xz, a.yw));
      let c2 = min(b.y, b.z); let c3 = max(b.y, b.z);
      let more = u32(c2 != NONE) + u32(c3 != NONE) + u32(b.w != NONE);
      if (more > 0u) { stack[sp] = (cur << 8u) | (more << 6u) | ((b.w & 3u) << 4u) | ((c3 & 3u) << 2u) | (c2 & 3u); sp++; }
      if (b.x != NONE) { cur = childOf(cur, b.x); continue; }
    } else {
      let first = cur & 0x0fffffffu; let end = first + ((cur >> 28u) & 7u);
      for (var i = first; i <= end; i++) {
        let e1 = tris[i].e1; let e2 = tris[i].e2;
        let p = cross(d, e2);
        let det = dot(e1, p);
        if (det < 1e-20) { continue; }    // edge-on, or the face looks away
        let k = 1.0 / det;
        let tv = o - tris[i].v0;
        let u = dot(tv, p) * k;
        if (u < 0.0 || u > 1.0) { continue; }
        let q = cross(tv, e1);
        let v = dot(d, q) * k;
        if (v < 0.0 || u + v > 1.0) { continue; }
        let t = dot(e2, q) * k;
        if (!(t >= tmin && t <= h.t)) { continue; }
        if (t == tmin) { if (after == NONE) { continue; } if (tris[i].rank <= tris[after].rank) { continue; } }
        if (t == h.t) { if (h.tri == NONE) { continue; } if (tris[i].rank >= tris[h.tri].rank) { continue; } }
        if (any) {
          let f = tris[i].mat;
          if ((f & FILM) != 0u) {
            if ((f & FILM_SHADE) != 0u) { open *= 1.0 - filmAt(i, u, v).a * (1.0 - select(0.0, scn.mats[f & MAT_IX].relief.z, scn.mats[f & MAT_IX].relief.y == 0.0)); }
            continue;
          }
        }
        h = Hit(t, i, u, v); if (any) { return h; }
      }
    }
    if (sp == 0u) { break; }
    let e = stack[sp - 1u]; let left = (e >> 6u) & 3u;
    if (left == 1u) { sp--; } else { stack[sp - 1u] = (e & 0xffffff00u) | ((left - 1u) << 6u) | ((e & 63u) >> 2u); }
    cur = childOf(e >> 8u, e);
  }
  return h;
}
`;

/** The tree of bvh.ts: two children a node. */
const OLD_WGSL = /* wgsl */ `struct Node { a: vec4u, b: vec4u, c: vec4u, d: vec4u };   // lowest corner and reference, highest and count; and again
fn boxHit(lo: vec3f, hi: vec3f, o: vec3f, inv: vec3f, tmax: f32) -> f32 {
  let a = (lo - o) * inv; let b = (hi - o) * inv;
  let mn = min(a, b); let mx = max(a, b);
  let t0 = max(max(mn.x, mn.y), max(mn.z, 0.0));
  let t1 = min(min(mx.x, mx.y), mx.z) * 1.0000005;
  return select(1e30, t0, t0 <= t1 && t0 <= tmax);
}
/**
 * The nearest face between tmin and tmax, neither included; with any = true the first one found, and films only dim (see open). Films may
 * lie at the very same height: past the face (after), met at tmin, those come in the order of their numbers.
 */
fn traceRay(o: vec3f, d: vec3f, tmin: f32, tmax: f32, any: bool, after: u32) -> Hit {
  var h = Hit(tmax, NONE, 0.0, 0.0);
  open = 1.0;
  let sd = select(vec3f(1e-12), d, abs(d) > vec3f(1e-12));
  let inv = 1.0 / sd;
  var stack: array<u32, 48>;
  var sp = 0u;
  var cur = 0u;
  for (var turn = 0u; turn < ${MOST_TURNS}u; turn++) {
    let n = Node(nodes[cur * 4u], nodes[cur * 4u + 1u], nodes[cur * 4u + 2u], nodes[cur * 4u + 3u]);
    var t0 = boxHit(bitcast<vec3f>(n.a.xyz), bitcast<vec3f>(n.b.xyz), o, inv, h.t);
    var t1 = boxHit(bitcast<vec3f>(n.c.xyz), bitcast<vec3f>(n.d.xyz), o, inv, h.t);
    for (var s = 0u; s < 2u; s++) {
      let cnt = select(n.d.w, n.b.w, s == 0u);
      if (cnt == 0u) { continue; }
      if (select(t1, t0, s == 0u) >= 1e30) { continue; }
      let first = select(n.c.w, n.a.w, s == 0u);
      for (var i = first; i < first + cnt; i++) {
        let e1 = tris[i].e1; let e2 = tris[i].e2;
        let p = cross(d, e2);
        let det = dot(e1, p);
        if (det < 1e-20) { continue; }    // edge-on, or the face looks away
        let k = 1.0 / det;
        let tv = o - tris[i].v0;
        let u = dot(tv, p) * k;
        if (u < 0.0 || u > 1.0) { continue; }
        let q = cross(tv, e1);
        let v = dot(d, q) * k;
        if (v < 0.0 || u + v > 1.0) { continue; }
        let t = dot(e2, q) * k;
        if ((t > tmin || (t == tmin && i > after)) && (t < h.t || (t == h.t && i < h.tri && h.tri != NONE))) {
          if (any) {
            let f = tris[i].mat;
            if ((f & FILM) != 0u) {
              if ((f & FILM_SHADE) != 0u) { open *= 1.0 - filmAt(i, u, v).a * (1.0 - select(0.0, scn.mats[f & MAT_IX].relief.z, scn.mats[f & MAT_IX].relief.y == 0.0)); }
              continue;
            }
          }
          h = Hit(t, i, u, v); if (any) { return h; }
        }
      }
      if (s == 0u) { t0 = 1e30; } else { t1 = 1e30; }
    }
    if (n.b.w != 0u) { t0 = 1e30; }
    if (n.d.w != 0u) { t1 = 1e30; }
    if (t0 < 1e30 && t1 < 1e30) {
      let nearFirst = t0 <= t1;
      stack[sp] = select(n.a.w, n.c.w, nearFirst); sp++;
      cur = select(n.c.w, n.a.w, nearFirst);
    } else if (t0 < 1e30) { cur = n.a.w; }
    else if (t1 < 1e30) { cur = n.c.w; }
    else { if (sp == 0u) { break; } sp--; cur = stack[sp]; }
  }
  return h;
}
`;

export const searchWgsl = (way: Way): string => HEAD + (way === 'old' ? OLD_WGSL : NEW_WGSL);
