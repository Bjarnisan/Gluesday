/**
 * How a picture is printed, in a photo: the dots of a screen, the spots of a risograph, the toner of a copier. All of it is Standard's own rule
 * (render/shaders/paper.ts screenT, inkT, photocopyT), number for number and with the same noise (render/resources.ts createNoiseTexture), in the
 * piece's own mm: so a piece has the same dots, blotches and specks in both, and they turn with it.
 *
 * Two things are different, because here light goes its way through the paper. Under the dots it spreads by itself (body.ts bodyWalk: in through one
 * dot, out through the next), so the ink is given bare; only what the noise filter is told about the colour has the spread by Standard's formula.
 * And a pixel is the mean of many rays, so dots need no soft edges as wide as a pixel.
 */
import { mulberry32 } from '../../util/random';

/** Side of the noise, and where it starts in the table of the walk (walkTex), below the walk itself. */
export const NOISE_SIDE = 256;
/** Standard's white noise, the first of its four channels, 0..1. */
export function printNoise(): Float32Array<ArrayBuffer> {
  const r = mulberry32(0x5eed1234), out = new Float32Array(NOISE_SIDE * NOISE_SIDE);
  for (let i = 0; i < 4 * out.length; i++) { const v = Math.floor(r() * 256); if (i % 4 === 0) out[i / 4] = v / 255; }
  return out;
}

/** from: the row of walkTex where the noise starts. M.print: width and height of the piece's picture, and where it starts in the noise, mm. */
export const PRINT_WGSL = (from: number): string => /* wgsl */ `
fn cellHash(p: vec2f) -> f32 {
  let q = vec2u(vec2i(floor(p)) + 1048576); var h = (q.x * 0x8da6b343u) ^ (q.y * 0xd8163841u);
  h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u; return f32(h) * 2.3283064e-10;
}
fn whiteAtCell(i: vec2i) -> f32 { return textureLoad(walkTex, (i & vec2i(${NOISE_SIDE - 1})) + vec2i(0, ${from}), 0).x; }
fn printNoise(p: vec2f) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(whiteAtCell(i), whiteAtCell(i + vec2i(1, 0)), u.x), mix(whiteAtCell(i + vec2i(0, 1)), whiteAtCell(i + vec2i(1, 1)), u.x), u.y);
}
/*?dots*/
/** One screen: how much ink there is here. a: the tint. The rays of a pixel make the mean over it, so a screen gets fainter by itself the finer it is;
 * it is only faded out before its dots come near to one a pixel, where that would make moire. */
fn screenAt(mm: vec2f, cell: f32, ang: f32, a: f32, px: f32) -> f32 {
  let s = sin(ang); let c = cos(ang); let q = mat2x2f(c, s, -s, c) * mm / cell;
  let spot = 0.5 + 0.25 * (cos(6.2831853 * q.x) + cos(6.2831853 * q.y));
  let lo = min(a, 1.0 - a); let v0 = lo * (1.52 - 1.04 * lo); let aa = max(0.5 * px, 0.015) / cell * 1.8;
  // (the ends move out by the softness of the edge: no ink prints no dots, a solid has no pinholes)
  let v = select(1.0 - v0, v0, a <= 0.5) + aa * (smoothstep(0.94, 1.0, a) + smoothstep(0.0, 0.06, a) - 1.0);
  return mix(smoothstep(-aa, aa, spot - 1.0 + v), a, smoothstep(0.6, 0.85, px / cell));
}
fn inksOver(ink: mat4x3f, c: vec4f) -> vec3f {
  return mix(vec3f(1.0), ink[0], c.x) * mix(vec3f(1.0), ink[1], c.y) * mix(vec3f(1.0), ink[2], c.z) * mix(vec3f(1.0), ink[3], c.w);
}
/** t: the picture, linear. What the inks on it let through; seen: with the light that spreads between the dots. */
fn screened(t: vec3f, mm: vec2f, px: f32, how: vec4f, riso: bool, seen: bool) -> vec3f {
  var d: vec4f; var ang = vec4f(0.2618, 1.309, 0.0, 0.7854); var cell = how.z; var ink: mat4x3f; var w = 0.0; let news = how.w > 0.2; var absorb = how.x;
  if (riso) {
    d = clamp((clamp(vec4f(1.0 - pow(t.g, 0.7) * 1.05, 1.0 - pow(t.r, 0.7) * 1.05, 1.0 - pow(t.b, 0.7) * 1.02, 0.0), vec4f(0.0), vec4f(1.0)) - 0.06) * 1.12, vec4f(0.0), vec4f(1.0));
    ang = vec4f(0.2618, 1.309, 0.7854, 0.0); cell = 25.4 / 55.0;
    ink = mat4x3f(vec3f(1.0, 0.07, 0.33), vec3f(0.0, 0.20, 0.52), vec3f(1.0, 0.80, 0.0), vec3f(1.0));   // pink, blue, yellow
  } else {
    if (news) { absorb = max(absorb, 0.75); }
    let k = 1.0 - max(max(t.r, t.g), t.b); d = clamp(vec4f((1.0 - t - k) / max(1.0 - k, 1e-3), k), vec4f(0.0), vec4f(1.0));
    d = clamp(d + select(0.28 + 0.2 * how.x, 0.3, news) * d * (1.0 - d), vec4f(0.0), vec4f(1.0));
    d = clamp(d + (printNoise(mm / 0.03) - 0.5) * 0.12 * (1.0 - smoothstep(0.03, 0.08, px)) * vec4f(1.0, -1.0, 1.0, -1.0), vec4f(0.0), vec4f(1.0));   // (ragged edges)
    // (measured inks over their paper: offset, and newsprint, whose black is a soft dark grey)
    w = smoothstep(0.1, 0.75, absorb);
    ink = mat4x3f(mix(vec3f(0.0, 0.354, 0.772), vec3f(0.026, 0.501, 0.852), w), mix(vec3f(0.798, 0.004, 0.216), vec3f(0.882, 0.175, 0.399), w), mix(vec3f(1.0, 0.851, 0.0), vec3f(1.0, 0.861, 0.124), w), mix(vec3f(0.024), vec3f(0.150, 0.140, 0.132), w));
  }
  var c = vec4f(screenAt(mm, cell, ang.x, d.x, px), screenAt(mm, cell, ang.y, d.y, px), screenAt(mm, cell, ang.z, d.z, px), screenAt(mm, cell, ang.w, d.w, px));
  if (riso) {
    // (each ink lies unevenly and leaves small white skips)
    for (var i = 0; i < 3; i++) {
      let o = 41.0 * f32(i); let skip = smoothstep(0.78, 0.9, printNoise(mm / 0.07 + 9.0 + o)) * (1.0 - smoothstep(0.05, 0.14, px));
      let k = (0.82 + 0.18 * (0.6 * printNoise(mm / 0.35 + 3.0 + o) + 0.4 * printNoise(mm / 1.4 + 6.0 + o))) * (1.0 - 0.7 * skip); c[i] *= k; d[i] *= k;
    }
  }
  var T = inksOver(ink, c);
  if (seen) {
    let rt = mat4x3f(sqrt(ink[0]), sqrt(ink[1]), sqrt(ink[2]), sqrt(ink[3])); let q = 6.2831853 * mix(0.041, 0.083, smoothstep(0.1, 0.4, absorb)) / cell;
    T = mix(inksOver(rt, c) * inksOver(rt, d), T, 1.0 / sqrt(1.0 + q * q));
  }
  return T + max(0.0, 0.12 * w - dot(T, vec3f(0.2126, 0.7152, 0.0722)));
}
/*!*/
/** A copier's toner: hard in tone, blotched, gritty, with specks where there should be none, and never a clean white. */
fn copied(t: vec3f, mm: vec2f, px: f32) -> vec3f {
  let l = pow(max(0.0, dot(t, vec3f(0.2126, 0.7152, 0.0722))), 1.0 / 2.2);
  var toner = 1.0 - smoothstep(0.30, 0.62, l + (printNoise(mm / 0.7) - 0.5) * 0.1);
  // (grit: as coarse as Standard draws it at this size, in steps, or it would crawl over a card seen at a slant)
  let gp = 0.045 * exp2(round(log2(max(px, 0.045) / 0.045))); let grit = cellHash(mm / gp + 3.0); let ga = 0.45 * (1.0 - smoothstep(0.05, 0.2, px));
  toner = clamp(toner * (1.0 - ga * 0.5 + ga * grit) - ga * 0.12 * (1.0 - toner) * step(0.75, grit), 0.0, 1.0);
  toner = max(toner, 0.85 * step(0.9975, cellHash(mm / 0.11 + 7.0)));
  toner = max(toner, 0.035 + 0.03 * printNoise(mm / 5.0) + 0.06 * smoothstep(0.75, 1.0, printNoise(vec2f(mm.x / 1.7, 3.0))));
  return mix(vec3f(1.0), vec3f(0.045, 0.045, 0.05), toner);
}
/** col: the even tone of the picture on its sheet (materials.ts). The same place as it is printed. uv: on the picture. high: of the fibre here. */
fn printAt(m: Mat, M: Matter, col: vec3f, uv: vec2f, px: f32, high: f32, seen: bool) -> vec3f {
  let was = clamp(col / max(m.sheet.rgb, vec3f(1e-3)), vec3f(max(m.ink.y, 1e-3)), vec3f(1.0));
  let t = clamp((was - m.ink.y) / (1.0 - m.ink.y), vec3f(0.0), vec3f(1.0)); let mm = uv * M.print.xy + M.print.zw;
  var T: vec3f;
  if (m.sheet.w < 2.5) { T = copied(t, mm, px); }
  /*?dots*/else { T = pow(max(screened(t, mm, px, m.ink, m.sheet.w > 3.5, seen), vec3f(1e-4)), vec3f(1.0 - 0.08 * m.ink.x * high)); }/*!*/
  return col * T / was;
}
`;
