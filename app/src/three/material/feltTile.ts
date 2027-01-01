/**
 * The face of craft felt: wool or acrylic fibres, curly, combed mostly one way and needled into a mat. They lie in loose wisps that wander,
 * cross and dive under each other; where needles went through there are small soft pits; and the mat is thinner here and thicker there. Nothing in
 * it has an outline, and no size stands out: photos of 20 real pieces (references/39-felt) have about as much light and shade at 0.3 mm as at
 * 0.7, a little less at 1.3 and 2.7. (Strokes of one length and width, evenly strong, look like a doormat.) Pure, seeded, one tile of paperTiles.ts.
 */
import { addNoise, blur, mulberry32 } from './noise';

type Rnd = () => number;
const gauss = (r: Rnd): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());

/** How much lighter its high fibres are, per standard deviation, in all three views. */
export const FELT_TONE = 0.085;
/**
 * The colour of the mat where its tile is `k` high (GLSL and WGSL alike): a thin place lies in its own shade, darker and deeper in colour, never grey.
 * The darker the felt, the more one sees of it (references/39-felt: white 2 %, red 5, dark blue 9).
 */
export const FELT_LAW = { deeper: 0.4, least: 0.2, more: 0.8 };
/** Loose fibres on top of it, in the way of someone who looks straight down (optical depth), and how much less dye they have (exponent). By eye. */
export const FELT_PILE = 0.14, FELT_PALE = 0.78;
/** What the tile is wide, mm. */
export const FELT_TILE_MM = 38.4;
/** Fibres one sees at a place, one over the other: each new one covers this share of what lies below it. */
const LAYERS = 4.5, COVERS = 0.75;
/** Of the height: what single fibres, wisps (0.3 to 0.6 mm), and the clouds of the mat (2 to 6 mm) have in it, in standard deviations; and the pits. */
const SHARES = { fibre: 1.7, wisp: 0.42, soft: 0.2, cloud: 0.5, pit: 0.35 };

/** How high the loose ones on top lie, in standard deviations. */
const HIGH = 2.3;

/** `out` brought to mean 0 and standard deviation 1. */
function unit(h: Float32Array): Float32Array {
  let s = 0, q = 0;
  for (const v of h) s += v;
  s /= h.length;
  for (const v of h) q += (v - s) ** 2;
  const k = 1 / (Math.sqrt(q / h.length) || 1);
  return h.map((v) => (v - s) * k);
}

/** One lot of fibres over the last. `wisp`: how many run together, side by side over `wide` px. */
function lay(out: Float32Array, n: number, o: { layers: number; len: readonly [number, number]; wisp: number; wide: number; spread: number; curl: number; covers: number; up: number }, way: Float32Array, r: Rnd): void {
  const m = n - 1, mean = (o.len[0] + o.len[1]) / 2, count = Math.round((o.layers * n * n) / (mean * o.wisp));
  const xs = new Float32Array(Math.ceil(o.len[1]) + 1), ys = new Float32Array(xs.length), as = new Float32Array(xs.length);
  for (let i = 0; i < count; i++) {
    let x = r() * n, y = r() * n, turn = 0;
    const steps = Math.round(o.len[0] + (o.len[1] - o.len[0]) * r()), v = gauss(r), own = r() < 0.3 ? 3.14159265 * r() : gauss(r) * o.spread;
    let wave = gauss(r) * o.curl;
    // (it dives under the others and comes up again: one sees bits of it)
    const dive = 6.2831853 / (o.up * (0.6 + 0.9 * r())), at = 6.2831853 * r();
    for (let s = 0; s < steps; s++) {
      if (s % 24 === 0) wave = 0.35 * wave + gauss(r) * o.curl;
      turn = 0.985 * turn + wave;
      const a = own + turn + way[(Math.floor(y) & m) * n + (Math.floor(x) & m)];
      xs[s] = x;
      ys[s] = y;
      as[s] = a;
      x += Math.cos(a);
      y += Math.sin(a);
    }
    for (let k = 0; k < o.wisp; k++) {
      const off = o.wisp > 1 ? gauss(r) * o.wide : 0, drift = o.wisp > 1 ? gauss(r) * o.wide * 0.7 : 0, from = k ? Math.floor(r() * 0.3 * steps) : 0, to = k ? steps - Math.floor(r() * 0.3 * steps) : steps, mine = 0.8 * v + 0.6 * gauss(r);
      for (let s = from; s < to; s++) {
        const d = off + (drift * (s - from)) / steps, px = xs[s] - Math.sin(as[s]) * d, py = ys[s] + Math.cos(as[s]) * d;
        const i0 = Math.floor(px), j0 = Math.floor(py), fx = px - i0, fy = py - j0, end = o.covers * Math.min(1, (Math.min(s - from, to - s) + 1) / 8) * Math.max(0, 0.15 + Math.sin(at + s * dive));
        const a = (j0 & m) * n, b = ((j0 + 1) & m) * n, l = i0 & m, q = (i0 + 1) & m;
        out[a + l] += (mine - out[a + l]) * end * (1 - fx) * (1 - fy);
        out[a + q] += (mine - out[a + q]) * end * fx * (1 - fy);
        out[b + l] += (mine - out[b + l]) * end * (1 - fx) * fy;
        out[b + q] += (mine - out[b + q]) * end * fx * fy;
      }
    }
  }
}

/** Height (mean 0, standard deviation 1), and what is darker (pits) than the mat, 0..1; nothing in it is of another colour. `px`: per mm. */
export function feltTile(n: number, px: number): { h: Float32Array; pale: Float32Array; dark: Float32Array } {
  const r = mulberry32(149), size = n * n, field = (): Float32Array => new Float32Array(size);
  // the way the card combed them, which wanders over some millimetres
  const way = field();
  addNoise(way, n, 3, 5, 1, r);
  addNoise(way, n, 9, 12, 0.7, r);
  const lie = unit(way).map((v) => 0.22 * v);
  const fine = field(), wisps = field();
  lay(wisps, n, { layers: LAYERS * 0.5, len: [1 * px, 3.5 * px], wisp: 5, wide: 0.07 * px, spread: 0.5, curl: 0.012, covers: 0.5, up: 2.4 * px }, lie, r);
  lay(fine, n, { layers: LAYERS, len: [0.8 * px, 3 * px], wisp: 1, wide: 0, spread: 0.75, curl: 0.03, covers: COVERS, up: 1.3 * px }, lie, r);
  const wisp = unit(blur(wisps, n, Math.max(1, Math.round(0.06 * px)))), soft = unit(blur(wisps, n, Math.round(0.22 * px)));
  const cloud = field(), cells = n / px;
  for (const [mm, a] of [[6.4, 1], [3.5, 0.9], [2, 0.7]] as const) addNoise(cloud, n, Math.round(cells / mm), Math.round((1.35 * cells) / mm), a, r);
  const clouds = unit(cloud), single = unit(fine);
  // where the needles went in: some two in three square mm, no two alike deep
  const pits = field(), m = n - 1;
  for (let i = 0, count = Math.round(0.65 * cells * cells); i < count; i++) {
    const x = r() * n, y = r() * n, rad = (0.13 + 0.2 * r()) * px, k = 0.65 + 0.35 * r(), t = 3.14159265 * r(), c = Math.cos(t), s = Math.sin(t), deep = (0.15 + 0.85 * r() * r()), R = Math.ceil(2.2 * rad);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const u = (dx * c + dy * s) / rad, v = (dy * c - dx * s) / (k * rad), q = ((Math.round(y) + dy) & m) * n + ((Math.round(x) + dx) & m);
      pits[q] = Math.max(pits[q], deep * Math.exp(-(u * u + v * v)));
    }
  }
  const pit = unit(pits), h = field(), pale = field(), loose = field(), dark = field();
  for (let i = 0; i < size; i++) {
    h[i] = SHARES.fibre * single[i] + SHARES.wisp * wisp[i] + SHARES.soft * soft[i] + SHARES.cloud * clouds[i] - SHARES.pit * pit[i];
    dark[i] = Math.min(1, 0.8 * pits[i]);
  }
  // a few loose ones on top, long and thin
  for (let i = 0, count = Math.round(0.03 * cells * cells); i < count; i++) {
    let x = r() * n, y = r() * n, a = 6.2831853 * r(), bend = gauss(r) * 0.012;
    const steps = Math.round((1.5 + 5 * r() * r()) * px), al = 0.15 + 0.6 * r() * r();
    for (let s = 0; s < steps; s++) {
      if (s % 30 === 0) bend = 0.5 * bend + gauss(r) * 0.012;
      a += bend;
      x += Math.cos(a);
      y += Math.sin(a);
      const i0 = Math.floor(x), j0 = Math.floor(y), fx = x - i0, fy = y - j0, v = al * Math.min(1, (Math.min(s, steps - s) + 1) / 20);
      for (const [dx, dy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]] as const) {
        const q = ((j0 + dy) & m) * n + ((i0 + dx) & m);
        loose[q] = Math.max(loose[q], v * w);
      }
    }
  }
  const out = unit(h);
  for (let i = 0; i < size; i++) out[i] += (HIGH - out[i]) * loose[i];
  return { h: unit(out), pale, dark };
}
