/**
 * Where the flakes are in new glitter glue (GlueLayer.laid.gel 2), for all views: flakes suspended in the glue at three depths, strewn
 * evenly at random (chance alone decides each place: no patches, nothing gathered). A thick bead holds all three layers, its thin
 * edge only the top one. Each layer is a grid of GLITTER_GLUE.flakeMm with one six-sided flake at a jittered spot in a share
 * GLITTER_GLUE.few of the places. The same law is written in GLSL (Standard, 3D paper), WGSL (Ray traced, photos) and here, where
 * it is tested.
 */
export const STREW = {
  layers: 3,
  /** A flake's half width, as a share of the grid: from, and how much more at most. */
  size: [0.3, 0.16],
  /** Depth under the top of the glue of the layers, as shares of its thickness. */
  depth: [0.12, 0.42, 0.72],
  /** A layer is there where the glue is thicker than this (mm), softly. */
  from: [0.02, 0.16, 0.3],
  /** What is left of the light of a flake that deep, how much the gel tints it, how much of what is below it still shows. */
  dim: [1, 0.78, 0.6],
  tint: [0, 0.35, 0.6],
  solid: [1, 0.92, 0.82],
  /** Where the grids of the layers lie against each other. */
  shift: [17.31, 41.77],
} as const;

const num = (x: number) => x.toFixed(4);
const list = (a: readonly number[]) => a.map(num).join(', ');

/**
 * strewFlake(q, layer, fill, soft): the flake at q (in grid steps) in one layer. xyz: its three random numbers, w: how much of the
 * pixel it covers (soft: the width of its edge, in grid steps). strewThere(layer, thick): how much of a layer is there.
 */
export const STREW_GLSL = /* glsl */ `
vec3 strewHash(vec2 q) { vec3 p = fract(vec3(q.xyx) * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
vec4 strewFlake(vec2 q, int layer, float fill, float soft) {
  q += float(layer) * vec2(${list(STREW.shift)});
  // (a flake lies within the four places nearest the point)
  vec2 c = floor(q - 0.5);
  vec4 best = vec4(0.0);
  for (int j = 0; j <= 1; j++) for (int i = 0; i <= 1; i++) {
    vec2 o = c + vec2(float(i), float(j));
    vec3 h = strewHash(o + 71.7);
    if (h.z >= fill) continue;
    vec2 d = q - (o + 0.15 + 0.7 * strewHash(o + 0.37).xy);
    float a = h.y * 6.2831;
    vec2 r = vec2(cos(a) * d.x + sin(a) * d.y, cos(a) * d.y - sin(a) * d.x);
    float hex = max(abs(r.x), max(abs(0.5 * r.x + 0.866 * r.y), abs(0.5 * r.x - 0.866 * r.y)));
    float cov = clamp((${num(STREW.size[0])} + ${num(STREW.size[1])} * fract(h.x * 7.31) - hex) / max(soft, 1e-3) + 0.5, 0.0, 1.0);
    if (cov > best.w) best = vec4(h, cov);
  }
  return best;
}
float strewThere(int layer, float thick) {
  float from = layer == 0 ? ${num(STREW.from[0])} : layer == 1 ? ${num(STREW.from[1])} : ${num(STREW.from[2])};
  return smoothstep(from - 0.02, from + 0.08, thick);
}
`;

export const STREW_WGSL = /* wgsl */ `
fn strewHash(q: vec2f) -> vec3f { var p = fract(vec3f(q.xyx) * vec3f(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
fn strewFlake(at: vec2f, layer: i32, fill: f32, soft: f32) -> vec4f {
  let q = at + f32(layer) * vec2f(${list(STREW.shift)});
  let c = floor(q - vec2f(0.5));
  var best = vec4f(0.0);
  for (var j = 0; j <= 1; j++) { for (var i = 0; i <= 1; i++) {
    let o = c + vec2f(f32(i), f32(j));
    let h = strewHash(o + 71.7);
    if (h.z >= fill) { continue; }
    let d = q - (o + 0.15 + 0.7 * strewHash(o + 0.37).xy);
    let a = h.y * 6.2831;
    let r = vec2f(cos(a) * d.x + sin(a) * d.y, cos(a) * d.y - sin(a) * d.x);
    let hex = max(abs(r.x), max(abs(0.5 * r.x + 0.866 * r.y), abs(0.5 * r.x - 0.866 * r.y)));
    let cov = clamp((${num(STREW.size[0])} + ${num(STREW.size[1])} * fract(h.x * 7.31) - hex) / max(soft, 1e-3) + 0.5, 0.0, 1.0);
    if (cov > best.w) { best = vec4f(h, cov); }
  } }
  return best;
}
fn strewThere(layer: i32, thick: f32) -> f32 {
  let from_ = select(select(${num(STREW.from[2])}, ${num(STREW.from[1])}, layer == 1), ${num(STREW.from[0])}, layer == 0);
  return smoothstep(from_ - 0.02, from_ + 0.08, thick);
}
`;

const fract = (x: number) => x - Math.floor(x);
function hash(x: number, y: number): [number, number, number] {
  let a = fract(x * 0.1031), b = fract(y * 0.103), c = fract(x * 0.0973);
  const d = a * (b + 33.33) + b * (a + 33.33) + c * (c + 33.33);
  a += d; b += d; c += d;
  return [fract((a + a) * c), fract((a + b) * b), fract((b + c) * a)];
}

/** Is a flake of this layer over the point (in grid steps)? As strewFlake, with a sharp edge. */
export function strewAt(x: number, y: number, layer: number, fill: number): boolean {
  const qx = x + layer * STREW.shift[0], qy = y + layer * STREW.shift[1];
  const cx = Math.floor(qx - 0.5), cy = Math.floor(qy - 0.5);
  for (let j = 0; j <= 1; j++)
    for (let i = 0; i <= 1; i++) {
      const ox = cx + i, oy = cy + j, h = hash(ox + 71.7, oy + 71.7);
      if (h[2] >= fill) continue;
      const m = hash(ox + 0.37, oy + 0.37), dx = qx - (ox + 0.15 + 0.7 * m[0]), dy = qy - (oy + 0.15 + 0.7 * m[1]);
      const a = h[1] * 6.2831, rx = Math.cos(a) * dx + Math.sin(a) * dy, ry = Math.cos(a) * dy - Math.sin(a) * dx;
      const hex = Math.max(Math.abs(rx), Math.abs(0.5 * rx + 0.866 * ry), Math.abs(0.5 * rx - 0.866 * ry));
      if (hex < STREW.size[0] + STREW.size[1] * fract(h[0] * 7.31)) return true;
    }
  return false;
}
