/**
 * Reference (CPU) side of noiseH.ts: the integer hash in JS (Math.imul, bit-exact to the GLSL), the value noise and
 * the band fbm in double precision, the cell fraction and float32 lattice coordinate for the float-precision gate G17,
 * and small GLSL source analysers for the structure tests of every program built from noiseH (Z3: one call site per
 * heavy helper, constant loop bounds). Pure, no DOM, no WebGL; used by tests and by the zoom harnesses (through Vite).
 */

const U32 = 0x100000000;
const f32 = Math.fround;
/** 2.3283064e-10 as the GLSL float literal (float32). */
const HASH_SCALE = f32(2.3283064e-10);
/** The cell offset of cellU (keeps negative cells positive before the uint conversion). */
const CELL_BIAS = 1048576;

/** uhash2(uvec2) of shaders/common.ts and noiseH.ts, bit-exact (inputs and result are uint32). */
export function uhash2(x: number, y: number): number {
  let h = (Math.imul(x >>> 0, 0x8da6b343) ^ Math.imul(y >>> 0, 0xd8163841)) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h;
}

/** cellU(p): the uint cell of a point (floor, +1048576). */
export function cellU(px: number, py: number): [number, number] {
  return [(Math.floor(px) + CELL_BIAS) >>> 0, (Math.floor(py) + CELL_BIAS) >>> 0];
}

/** hash12(p) in [0, 1): float32 arithmetic like the shader (float(uint) rounds to 24 bits first). */
export function hash12(px: number, py: number): number {
  const [x, y] = cellU(px, py);
  return f32(f32(uhash2(x, y)) * HASH_SCALE);
}

/** hash22(p): two 16-bit halves in [0, 1]. */
export function hash22(px: number, py: number): [number, number] {
  const [x, y] = cellU(px, py);
  const h = uhash2(x, y);
  return [f32((h & 0xffff) * f32(1 / 65535)), f32((h >>> 16) * f32(1 / 65535))];
}

/** hash42(p): four 16-bit values in [0, 1] (the second pair from a re-mixed hash). */
export function hash42(px: number, py: number): [number, number, number, number] {
  const [x, y] = cellU(px, py);
  const h = uhash2(x, y);
  let g = (Math.imul(h, 0x9e3779b9) + 0x7f4a7c15) >>> 0;
  g = (g ^ (g >>> 15)) >>> 0;
  g = Math.imul(g, 0x2c1b3c6d) >>> 0;
  g = (g ^ (g >>> 12)) >>> 0;
  g = Math.imul(g, 0x297a2d39) >>> 0;
  g = (g ^ (g >>> 15)) >>> 0;
  const s = f32(1 / 65535);
  return [f32((h & 0xffff) * s), f32((h >>> 16) * s), f32((g & 0xffff) * s), f32((g >>> 16) * s)];
}

/** Quintic value noise with analytic gradient, double precision (the design core vnH): [value, d/dx, d/dy]. */
export function vnH(px: number, py: number): [number, number, number] {
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const dux = 30 * fx * fx * (fx * (fx - 2) + 1);
  const duy = 30 * fy * fy * (fy * (fy - 2) + 1);
  const a = hash12(ix, iy);
  const b = hash12(ix + 1, iy);
  const c = hash12(ix, iy + 1);
  const d = hash12(ix + 1, iy + 1);
  const k1 = b - a;
  const k2 = c - a;
  const k4 = a - b - c + d;
  return [a + k1 * ux + k2 * uy + k4 * ux * uy, dux * (k1 + k4 * uy), duy * (k2 + k4 * ux)];
}

/** vis(lam, pix): 1 over 4 px, 0 under 2 px (smoothstep of pix / lam between 0.25 and 0.5, inverted). */
export function visRef(lam: number, pix: number): number {
  const t = Math.min(1, Math.max(0, (pix / lam - 0.25) / 0.25));
  return 1 - t * t * (3 - 2 * t);
}

/** The scalar design core of bandFbm (octave loop, octave k rotated by R^k), double precision: [height, gx, gy]. */
export function bandFbmRef(px: number, py: number, lam0: number, pixMm: number, gain: number, seed: number, octaves = 4): [number, number, number] {
  let h = 0;
  let gx = 0;
  let gy = 0;
  let amp = 1;
  let lam = lam0;
  // R = mat2(0.8, 0.6, -0.6, 0.8) (column major): R v = (0.8 x - 0.6 y, 0.6 x + 0.8 y); M_k = R^k, built iteratively
  let m00 = 1;
  let m01 = 0;
  let m10 = 0;
  let m11 = 1;
  for (let k = 0; k < octaves; k++) {
    const v = visRef(lam, pixMm);
    if (v > 0) {
      const qx = (m00 * px + m01 * py) / lam + seed + k * 17.3;
      const qy = (m10 * px + m11 * py) / lam + seed + k * 17.3;
      const [n, dx, dy] = vnH(qx, qy);
      h += amp * v * (n - 0.5);
      gx += (amp * v * (m00 * dx + m10 * dy)) / lam;
      gy += (amp * v * (m01 * dx + m11 * dy)) / lam;
    }
    // M <- R M
    const n00 = 0.8 * m00 - 0.6 * m10;
    const n01 = 0.8 * m01 - 0.6 * m11;
    const n10 = 0.6 * m00 + 0.8 * m10;
    const n11 = 0.6 * m01 + 0.8 * m11;
    m00 = n00;
    m01 = n01;
    m10 = n10;
    m11 = n11;
    lam *= 0.5;
    amp *= gain;
  }
  return [h, gx, gy];
}

/** lineCov of noiseH.ts in double precision (printed line, box-filtered, fades to the mean w / period). */
export function lineCovRef(x: number, period: number, w: number, pixMm: number): number {
  const t = x / period + 0.5;
  const d = Math.abs(t - Math.floor(t) - 0.5) * period;
  const we = Math.max(w, pixMm);
  const cov = Math.min(1, Math.max(0, (0.5 * we - d) / pixMm + 0.5)) * (w / we);
  const s = Math.min(1, Math.max(0, (pixMm / period - 0.2) / 0.2));
  return cov + (w / period - cov) * (s * s * (3 - 2 * s));
}

// ---------------------------------------------------------------------------------------------- float precision (G17)

/** Cell and fraction of a lattice coordinate x / lam in DOUBLE precision (the reference of gate G17). */
export function cellFraction(x: number, lam: number): { cell: number; frac: number } {
  const u = x / lam;
  const cell = Math.floor(u);
  return { cell, frac: u - cell };
}

/**
 * What the packed noise computes for the lattice coordinate of octave `k` along one axis, with every operation rounded
 * to float32 like the shader: ((cs * px - sn * py) / lam + seed + k * 17.3). Inputs are rounded to float32 first
 * (they arrive as float varyings or uniforms).
 */
export function latticeCoord32(px: number, py: number, lam: number, cs: number, sn: number, sd: number): number {
  const x = f32(px);
  const y = f32(py);
  const num = f32(f32(f32(cs) * x) - f32(f32(sn) * y));
  return f32(f32(num / f32(lam)) + f32(sd));
}

/** The same coordinate in double precision (no rounding anywhere). */
export function latticeCoord64(px: number, py: number, lam: number, cs: number, sn: number, sd: number): number {
  return (cs * px - sn * py) / lam + sd;
}

/**
 * Phase error of one octave's lattice, in device pixels: |float32 - double| (in cells) x lam / pixMm. Gate G17
 * (zoom 32, dpr 2: a point 700 mm from the origin must stay under 0.1 px).
 */
export function phaseErrorPx(px: number, py: number, lam: number, pixMm: number, cs: number, sn: number, sd: number): number {
  return (Math.abs(latticeCoord32(px, py, lam, cs, sn, sd) - latticeCoord64(px, py, lam, cs, sn, sd)) * lam) / pixMm;
}

// ---------------------------------------------------------------------------------------------- source analysis

/** GLSL source without // and block comments (blanked with spaces: newlines and every index are kept). */
export function stripGlslComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
}

const TYPE_BEFORE_DEF = /(?:\b(?:float|void|int|uint|bool|[iub]?vec[234]|mat[234])\s+)$/;

/**
 * Number of CALL sites of the GLSL function `fn` in `src` (comments ignored): every `fn(` that is not the head of a
 * definition (a return type right before it). `from` restricts the count to the text after that index.
 */
export function countCallSites(src: string, fn: string, from = 0): number {
  const text = stripGlslComments(src);
  const re = new RegExp(`(?<![\\w.])${fn}\\s*\\(`, 'g');
  let n = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index < from) continue;
    if (!TYPE_BEFORE_DEF.test(text.slice(Math.max(0, m.index - 24), m.index))) n++;
  }
  return n;
}

/** The upper bound expression of every for loop (`for (int i = a; i < BOUND; ...)`), comments ignored. */
export function loopBounds(src: string): string[] {
  const text = stripGlslComments(src);
  const out: string[] = [];
  for (const m of text.matchAll(/for\s*\(\s*int\s+\w+\s*=\s*[^;]+;\s*\w+\s*(?:<=?|>=?)\s*([^;]+);/g)) out.push(m[1].trim());
  return out;
}

/** Number of for loops (a for whose header the bound regex missed shows up as a difference to loopBounds). */
export function loopCount(src: string): number {
  return (stripGlslComments(src).match(/\bfor\s*\(/g) ?? []).length;
}

/** Global `out` declarations (colour outputs); function parameters called out are not counted. */
export function colourOutputs(src: string): number {
  return (stripGlslComments(src).match(/^\s*(?:layout\s*\([^)]*\)\s*)?out\s+\w+\s+\w+\s*;/gm) ?? []).length;
}

/** Opening minus closing braces and parentheses (0 when balanced); also fails on a negative running depth. */
export function bracketBalance(src: string): { braces: number; parens: number; ok: boolean } {
  let b = 0;
  let p = 0;
  let ok = true;
  for (const ch of stripGlslComments(src)) {
    if (ch === '{') b++;
    else if (ch === '}') b--;
    else if (ch === '(') p++;
    else if (ch === ')') p--;
    if (b < 0 || p < 0) ok = false;
  }
  return { braces: b, parens: p, ok: ok && b === 0 && p === 0 };
}

/** Names of every function DEFINED (with a body) in the source, in order; a duplicate shows up twice (GLSL redefinition). */
export function definedFunctions(src: string): string[] {
  const text = stripGlslComments(src);
  const out: string[] = [];
  for (const m of text.matchAll(/\b(?:float|void|int|uint|bool|[iub]?vec[234]|mat[234])\s+(\w+)\s*\([^)]*\)\s*\{/g)) out.push(m[1]);
  return out;
}

/** Whitespace-normalised text of the GLSL function definition `name` (from its return type to the closing brace), or null. */
export function functionText(src: string, name: string): string | null {
  const text = stripGlslComments(src);
  const m = new RegExp(`\\b(?:float|void|int|uint|bool|[iub]?vec[234]|mat[234])\\s+${name}\\s*\\(`).exec(text);
  if (!m) return null;
  const open = text.indexOf('{', m.index);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(m.index, i + 1).replace(/\s+/g, ' ').trim();
  }
  return null;
}
