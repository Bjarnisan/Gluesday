/**
 * Film grain / sensor noise texture (CAPTURE design 1.3 [R12] [RV12], contract PART 7 'render-grain-bake'). OWNER:
 * render agent.
 *
 * ONE tileable 1024 x 1024 RGBA16F texture, zero mean, unit sd per channel, mipmapped (2x2 box = Selwyn area
 * averaging: a grain field seen through bigger pixels gets an sd ~ 1 / sqrt(area) once the pixel exceeds the clump):
 *   r, g, b  fine grain: signed Gaussian blobs (sigma 0.9 texel) at one jittered point per 2 x 2 texel cell, three
 *            independent amplitudes per blob (r = luma, g / b = the dye layers' own speckle)
 *   a        coarse grain: the same at 4 x 4 texel cells (sigma 1.8): the clumps of the shadows
 * 1 texel ~ 0.5 px of a 1920 px wide 35 mm frame (1024 texels = 0.265 of the frame width): the grains are finer than
 * a 1920 px pixel, which averages 2 x 2 of them (mip 1), so at 1920 the grain is near-white per pixel with clumps of
 * 1.5-3 px (the coarse channel, the second tap), and it averages down with the viewing scale like the real scans do
 * (as built: at 1 texel per px the blob field was low-pass, its 5 x 5 high-pass sd did not fall when downsampled
 * 3.66 x while the fog GT's fell to 0.35; see the hand-off). Formats change only the texel density (120 x0.64, 110 x2.1).
 *
 * The GPU bake (GRAIN_BAKE_FS) and the CPU mirror (grainField: the [RV21] fallback without float colour buffers,
 * and the tests) evaluate the same integer hash, so both give the same texture to float precision.
 */
import { HEADER } from '../shaders/common';

export const GRAIN_N = 1024;
/** Texels per frame width for 35 mm (1024 texels span 0.265 of the frame; ~ 2 texels per px at 1920). */
export const GRAIN_TEXELS_35MM = GRAIN_N / 0.265;
/** Grain size relative to the frame, per film format (bigger negative: finer grain on the same picture). */
export const FORMAT_GRAIN: Record<'120' | '35mm' | '110', number> = { '120': 0.64, '35mm': 1, '110': 2.1 };
/**
 * [RV12] Stochastic tiling of render-capture grainTex(): the triangle-grid cell (texels) whose vertices each pick a
 * random offset into the tile; 3 taps blended variance-preserving, so the 1024 tile never repeats.
 */
export const GRAIN_CELL = 192;

/** Blob grids: cell size (texels), blob sigma (texels), hash seed. */
const FINE = { c: 2, s: 0.9, seed: 0x1234 } as const;
const COARSE = { c: 4, s: 1.8, seed: 0x9876 } as const;
/**
 * Unit-sd normalisation. Uniform signed amplitudes (E a^2 = 1/3), one blob per c^2 texels: var = pi s^2 / (3 c^2)
 * for an untruncated field; the 3 x 3 cell neighbourhood loses ~1.5 % of it. Measured on the CPU mirror (vitest
 * grain.test.ts: sd 1 +- 2 %).
 */
const NORM = 1 / Math.sqrt((Math.PI * 0.81) / 12 * 0.985);

export const GRAIN_BAKE_FS = /* glsl */ `${HEADER}
out vec4 o;
const float N = ${GRAIN_N.toFixed(1)};
uint gh(uvec2 v, uint s) {
  uint h = v.x * 0x8da6b343u ^ v.y * 0xd8163841u ^ s;
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return h;
}
/** Signed Gaussian blobs of one periodic grid (cells of c texels): three independent amplitudes per blob. */
vec3 field(vec2 p, float c, float s, uint seed) {
  float cells = N / c;
  vec2 i0 = floor(p / c);
  vec3 acc = vec3(0.0);
  for (int k = 0; k < 9; k++) {
    vec2 cell = i0 + vec2(float(k % 3) - 1.0, float(k / 3) - 1.0);
    uvec2 w = uvec2(mod(cell, cells));
    uint h = gh(w, seed);
    uint h2 = gh(w, seed ^ 0x5bd1e995u);
    vec2 jit = vec2(float(h & 0xffffu), float(h >> 16)) * (1.0 / 65535.0);
    vec2 d = (cell + jit) * c - p;
    float g = exp(-dot(d, d) / (2.0 * s * s));
    vec3 a = vec3(float(h2 & 0x3ffu), float((h2 >> 10) & 0x3ffu), float((h2 >> 20) & 0x3ffu)) * (2.0 / 1023.0) - 1.0;
    acc += a * g;
  }
  return acc;
}
void main() {
  vec2 p = gl_FragCoord.xy;
  vec3 f = field(p, ${FINE.c.toFixed(1)}, ${FINE.s.toFixed(2)}, ${FINE.seed}u);
  float a = field(p, ${COARSE.c.toFixed(1)}, ${COARSE.s.toFixed(2)}, ${COARSE.seed}u).x;
  o = vec4(f, a) * ${NORM.toFixed(6)};
}`;

// ---------------------------------------------------------------------------------------------- CPU mirror

function gh(x: number, y: number, s: number): number {
  let h = (Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ s) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function field(px: number, py: number, g: { c: number; s: number; seed: number }, out: number[]): void {
  const cells = GRAIN_N / g.c;
  const ix = Math.floor(px / g.c);
  const iy = Math.floor(py / g.c);
  out[0] = out[1] = out[2] = 0;
  for (let k = 0; k < 9; k++) {
    const cx = ix + (k % 3) - 1;
    const cy = iy + Math.floor(k / 3) - 1;
    const wx = ((cx % cells) + cells) % cells;
    const wy = ((cy % cells) + cells) % cells;
    const h = gh(wx, wy, g.seed);
    const h2 = gh(wx, wy, (g.seed ^ 0x5bd1e995) >>> 0);
    const jx = (h & 0xffff) / 65535;
    const jy = (h >>> 16) / 65535;
    const dx = (cx + jx) * g.c - px;
    const dy = (cy + jy) * g.c - py;
    const w = Math.exp(-(dx * dx + dy * dy) / (2 * g.s * g.s));
    out[0] += (((h2 & 0x3ff) * 2) / 1023 - 1) * w;
    out[1] += ((((h2 >>> 10) & 0x3ff) * 2) / 1023 - 1) * w;
    out[2] += ((((h2 >>> 20) & 0x3ff) * 2) / 1023 - 1) * w;
  }
}

/** Texel (x, y) of the grain texture (texel centre at x + 0.5), RGBA. */
export function grainTexel(x: number, y: number): [number, number, number, number] {
  const f = [0, 0, 0];
  const c = [0, 0, 0];
  field(x + 0.5, y + 0.5, FINE, f);
  field(x + 0.5, y + 0.5, COARSE, c);
  return [f[0] * NORM, f[1] * NORM, f[2] * NORM, c[0] * NORM];
}

/** The whole level 0 (RGBA float32, row 0 = texel row 0) of an n x n corner (n <= GRAIN_N). */
export function grainField(n = GRAIN_N): Float32Array {
  const d = new Float32Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d.set(grainTexel(x, y), (y * n + x) * 4);
  return d;
}

/** 2x2 box mip chain of an RGBA float level (the GPU's generateMipmap; CPU fallback upload). */
export function grainMips(level0: Float32Array, n: number): Float32Array[] {
  const out = [level0];
  let src = level0;
  for (let s = n >> 1; s >= 1; s >>= 1) {
    const d = new Float32Array(s * s * 4);
    const sn = s * 2;
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++)
        for (let c = 0; c < 4; c++)
          d[(y * s + x) * 4 + c] = 0.25 * (src[((2 * y) * sn + 2 * x) * 4 + c] + src[((2 * y) * sn + 2 * x + 1) * 4 + c] + src[((2 * y + 1) * sn + 2 * x) * 4 + c] + src[((2 * y + 1) * sn + 2 * x + 1) * 4 + c]);
    out.push(d);
    src = d;
  }
  return out;
}
