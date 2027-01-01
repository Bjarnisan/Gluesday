/**
 * Hot-glue geometry. Hot glue is a thick, nearly clear gel with a smooth, rounded outline, so the
 * map is not a painted mask but two smooth analytic fields evaluated on the low-resolution grid:
 *
 *   D  signed distance (mm, + inside) to the outline of the glue: the smooth union of
 *        - lobes   (elliptical blobs, the squeezed-out or dripped glue),
 *        - tails   (tapered capsules: the pointed tail where the nozzle lifted off),
 *        - a band  (the thin film that oozed out from under the piece edge: its width is a smooth
 *                   noise along the arc length of the cut edge, fed by the glue blobs under the paper),
 *      each one an exact (or first-order exact) distance field, merged with a polynomial smooth max
 *      (rounded fillets where two lobes meet). Because D is sampled at cell centres and then
 *      bilinearly interpolated, the zero contour is smooth to a fraction of a cell at any zoom:
 *      none of the stair steps a binary mask or an EDT of one would give.
 *   H  thickness (mm): a paraboloid cap per primitive, T * (1 - (1 - D / Rt)^2) with a finite contact
 *      angle at the outline, merged with a smooth max.
 *
 * The map codes them in G and B (hotGlueCodec.ts); the GT == 6 shader (hotGlueShader.ts) decodes them.
 * Pure functions over typed arrays (no DOM): safe in a Web Worker. Everything is seeded.
 */
import { finish } from '../util/steps';
import { hashSeed, Rng } from '../util/random';
import type { GlueField } from './field';
import { HOT_DR, HOT_HEIGHT_MM, hotDecodeD, hotEncodeD, hotProfile } from './hotGlueCodec';
import { clamp01, hash1, lerp, noise1, noise2, smoothstep } from './noise';
import { countOf, messCountScale } from './painters';
import { beadEnds, endKind, endWidth, hotHand, nozzleDimple } from './hotEnds';
import type { PressField, StepProfile } from './hotPress';
import { beadHand, pressureFactor, type BeadHand } from './strokeHand';

const NEG = -1e3;
/** Smooth-union radius (mm) of the outlines and of the thickness. */
const K_D = 0.55;
const K_H = 0.4;
/** Wider fillets where a new bead melts into older glue (the field codes D within +-1 mm, so this stays inside the code). */
const K_MELT_D = 0.95;

/** Elliptical blob: semi-axes a (along ang) and b, thickness T (mm) at the crest. */
export interface HotLobe {
  x: number;
  y: number;
  a: number;
  b: number;
  ang: number;
  T: number;
}

/** Tapered capsule from (x0, y0) radius r0 to (x1, y1) radius r1 (< r0), thickness T at the base. */
export interface HotTail {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  r0: number;
  r1: number;
  T: number;
}

/** A blob of glue under the paper (feeds the squeeze-out band where it reaches the edge). */
export interface HotBlob {
  x: number;
  y: number;
  r: number;
}

/** Squeeze-out band along the cut edge. */
export interface HotBand {
  /** Typical maximum width (mm). */
  bw: number;
  seed: number;
  blobs: HotBlob[];
}

export interface HotAcc {
  D: Float32Array;
  H: Float32Array;
  N: Float32Array | null;
  /** Outline wobble amplitude (mm) of the low-frequency noise. */
  nz: number;
}

/** Polynomial smooth maximum: exactly max(a, b) when |a - b| >= k, a rounded fillet otherwise. */
function smax(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

export function newHotAcc(f: GlueField, seed: number, wobble: number): HotAcc {
  const n = f.w * f.h;
  return { D: new Float32Array(n).fill(NEG), H: new Float32Array(n), N: wobble > 0 ? f.lowNoise(0.33, seed, 2) : null, nz: wobble };
}

function put(acc: HotAcc, k: number, d: number, h: number): void {
  acc.D[k] = smax(acc.D[k], d, K_D);
  if (h > 0) acc.H[k] = acc.H[k] > 0 ? smax(acc.H[k], h, K_H) : h;
}

export function addLobe(f: GlueField, acc: HotAcc, L: HotLobe): void {
  const ca = Math.cos(L.ang), sa = Math.sin(L.ang);
  const R = Math.max(L.a, L.b) + HOT_DR * 1.1 + 0.3;
  const Rt = Math.min(L.a, L.b);
  const ia2 = 1 / (L.a * L.a), ib2 = 1 / (L.b * L.b);
  f.box(L.x - R, L.y - R, L.x + R, L.y + R, (k, x, y) => {
    const dx = x - L.x, dy = y - L.y;
    const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
    const k0 = Math.sqrt(u * u * ia2 + v * v * ib2);
    let d: number;
    if (k0 < 1e-4) d = Rt;
    else {
      // first-order exact distance to an ellipse (k0 = |p / r|, k1 = |p / r^2|)
      const k1 = Math.sqrt(u * u * ia2 * ia2 + v * v * ib2 * ib2);
      d = -(k0 * (k0 - 1)) / k1;
    }
    if (acc.N) d += (acc.N[k] - 0.5) * acc.nz;
    if (d < -HOT_DR * 1.05) return;
    put(acc, k, d, d > 0 ? L.T * hotProfile(d / Rt) : 0);
  });
}

export function addTail(f: GlueField, acc: HotAcc, t: HotTail): void {
  const ax = t.x1 - t.x0, ay = t.y1 - t.y0;
  const h = Math.hypot(ax, ay) || 1e-6;
  const ux = ax / h, uy = ay / h;
  const b = Math.min(0.95, (t.r0 - t.r1) / h);
  const a = Math.sqrt(Math.max(0, 1 - b * b));
  const R = Math.max(t.r0, t.r1) + HOT_DR * 1.1 + 0.3;
  f.box(Math.min(t.x0, t.x1) - R, Math.min(t.y0, t.y1) - R, Math.max(t.x0, t.x1) + R, Math.max(t.y0, t.y1) + R, (k, x, y) => {
    const dx = x - t.x0, dy = y - t.y0;
    const py = dx * ux + dy * uy;
    const px = Math.abs(-dx * uy + dy * ux);
    const kk = -b * px + a * py;
    let d: number;
    if (kk < 0) d = Math.hypot(px, py) - t.r0;
    else if (kk > a * h) d = Math.hypot(px, py - h) - t.r1;
    else d = a * px + b * py - t.r0;
    d = -d;
    if (acc.N) d += (acc.N[k] - 0.5) * acc.nz * 0.5;
    if (d < -HOT_DR * 1.05) return;
    put(acc, k, d, d > 0 ? t.T * hotProfile(d / t.r0) : 0);
  });
}

/** Smooth noise (0..1) of position (mm) with about `freq` features per mm (2-D value noise clusters near 0.5: stretched). */
function spatialNoise(x: number, y: number, freq: number, seed: number): number {
  return clamp01(0.5 + (noise2(x * freq + 13.7, y * freq + 5.3, seed) - 0.5) * 1.6);
}

/** Even-odd point in polygon test. */
function pointInRing(x: number, y: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * A smooth version of a closed outline: resampled at `step` mm along its arc length and averaged
 * with a gaussian of `sigma` mm. Glue wets a scissor-cut edge but its own outline is smooth (surface
 * tension), so the squeeze-out contour is measured from this, not from the facets of the cut.
 */
function smoothRing(ring: [number, number][], step: number, sigma: number): [number, number][] {
  const n = ring.length;
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const L = cum[n];
  const m = Math.max(8, Math.round(L / step));
  if (L < 1e-6) return ring;
  const ds = L / m;
  const px = new Float64Array(m), py = new Float64Array(m);
  for (let i = 0, j = 0; i < m; i++) {
    const t = i * ds;
    while (j < n - 1 && cum[j + 1] < t) j++;
    const a = ring[j], b = ring[(j + 1) % n];
    const seg = cum[j + 1] - cum[j] || 1;
    const u = (t - cum[j]) / seg;
    px[i] = a[0] + (b[0] - a[0]) * u;
    py[i] = a[1] + (b[1] - a[1]) * u;
  }
  const K = Math.max(1, Math.min(Math.floor(m / 2) - 1, Math.ceil((2.5 * sigma) / ds)));
  const w = new Float64Array(2 * K + 1);
  let ws = 0;
  for (let j = -K; j <= K; j++) {
    w[j + K] = Math.exp(-((j * ds) ** 2) / (2 * sigma * sigma));
    ws += w[j + K];
  }
  const out: [number, number][] = [];
  for (let i = 0; i < m; i++) {
    let sx = 0, sy = 0;
    for (let j = -K; j <= K; j++) {
      const q = (i + j + m) % m;
      sx += px[q] * w[j + K];
      sy += py[q] * w[j + K];
    }
    out.push([sx / ws, sy / ws]);
  }
  return out;
}

/**
 * The film that oozed out from under the piece edge. For every cell near the cut outline, the exact
 * distance dE to the (smoothed) outline, signed by the side of the outline the cell is on, gives
 * S = w(p) - dE with w(p) the local width: a smooth noise of position times the feed of the glue
 * blobs under the paper close to the cell (so it is wide where a blob reaches the edge and dies out
 * smoothly where none does). S is a distance-like field, continuous everywhere, with a smooth zero contour.
 */
export function addBand(f: GlueField, acc: HotAcc, o: HotBand): void {
  if (!f.ringsMm.length || o.bw <= 0.03) return;
  const n = f.w * f.h;
  const reach = o.bw * 1.9 + 0.5;
  const best = new Float32Array(n).fill(1e9);
  const feedReach = 1.1 + 1.6 * o.bw;
  const feedAt = (x: number, y: number, slack: number): number => {
    let feed = 0;
    for (const b of o.blobs) {
      const gap = Math.hypot(x - b.x, y - b.y) - b.r - slack;
      const t = 1 - smoothstep(-0.3 * b.r, feedReach, gap);
      if (t > feed) feed = t;
    }
    return feed;
  };
  // exact side of the (smoothed) outline: the cell's inside flag only knows the raw cut at cell
  // resolution, which would put a stair step into S wherever the band is narrower than a cell
  const bSide = new Int8Array(n);
  for (let ri = 0; ri < f.ringsMm.length; ri++) {
    const raw = f.ringsMm[ri];
    const ring = smoothRing(raw, 0.4, 0.6);
    const m = ring.length;
    // paper is on the left of the walk direction (cross > 0) for a counter-clockwise outer ring or a clockwise hole
    let area2 = 0;
    for (let i = 0; i < m; i++) {
      const a = ring[i], b = ring[(i + 1) % m];
      area2 += a[0] * b[1] - b[0] * a[1];
    }
    let nest = 0;
    for (let rj = 0; rj < f.ringsMm.length; rj++) if (rj !== ri && pointInRing(raw[0][0], raw[0][1], f.ringsMm[rj])) nest++;
    const paperLeft = (area2 > 0) !== (nest % 2 === 1);
    // outward unit normal of every segment (away from the paper)
    const onx = new Float64Array(m), ony = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      const a = ring[i], b = ring[(i + 1) % m];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const sg = paperLeft ? 1 : -1;
      onx[i] = (sg * (b[1] - a[1])) / l;
      ony[i] = (-sg * (b[0] - a[0])) / l;
    }
    for (let i = 0; i < m; i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[(i + 1) % m];
      const vx = bx - ax, vy = by - ay;
      const L = Math.hypot(vx, vy);
      if (L < 1e-9) continue;
      // normal at the foot point: the segment's, or at a vertex the mean of its two segments' (pseudo-normal),
      // so the side is right around convex tips and concave corners too
      const pi = (i + m - 1) % m, ni = (i + 1) % m;
      // no glue within `reach` of this stretch of the edge: no cell that sees glue is nearer to it than to a measured stretch
      // (a skipped stretch right next to glue would give the nearest-edge map a jump along the Voronoi border)
      if (feedAt((ax + bx) / 2, (ay + by) / 2, L / 2 + reach) <= 0) continue;
      const ux = vx / L, uy = vy / L;
      f.box(Math.min(ax, bx) - reach, Math.min(ay, by) - reach, Math.max(ax, bx) + reach, Math.max(ay, by) + reach, (k, x, y) => {
        const px = x - ax, py = y - ay;
        let t = px * ux + py * uy;
        t = t < 0 ? 0 : t > L ? L : t;
        const dx = px - ux * t, dy = py - uy * t;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < best[k]) {
          best[k] = d;
          let nx = onx[i], ny = ony[i];
          if (t <= 0) {
            nx += onx[pi];
            ny += ony[pi];
          } else if (t >= L) {
            nx += onx[ni];
            ny += ony[ni];
          }
          bSide[k] = dx * nx + dy * ny >= 0 ? 1 : -1;
        }
      });
    }
  }
  for (let k = 0; k < n; k++) {
    const d = best[k];
    if (d >= reach) continue;
    // The width is a function of the cell's position, never of its foot point on the outline: the foot (and its
    // arc length) jumps along the medial axis in front of a concave notch of the cut, and so would the width, as
    // a step across the glue. A function of position is continuous everywhere. The feed is read at the cell with
    // the cell's own distance to the edge as slack (about what it is at the foot). No cut-offs: the width just
    // runs smoothly down to 0, where the field is the plain distance to the paper edge.
    const cx = f.X(k % f.w), cy = f.Y(Math.floor(k / f.w));
    const feed = feedAt(cx, cy, d);
    // (slow enough that |grad S| stays about 1.5 or less: S must stay a distance-like field with a clean contour)
    const mod = 0.4 + 0.9 * spatialNoise(cx, cy, 0.2, o.seed) + 0.14 * spatialNoise(cx, cy, 0.55, o.seed + 3);
    const w = Math.max(0, o.bw * feed * mod);
    // + outside the paper, - under it: the pseudo-normal side is exact next to the outline, the cell flag is right (and
    // robust against a nearest *measured* segment that is not the nearest one) from a few tenths of a mm on
    const dE = (d > 0.4 ? (f.inside[k] ? -1 : 1) : bSide[k]) * d;
    let S = w - dE;
    if (acc.N) S += (acc.N[k] - 0.5) * acc.nz * 0.3;
    if (S < -HOT_DR * 1.05) continue;
    // a flat film with a rolled edge: ~0.25 mm thick at a hairline, up to ~0.7 mm where a lot oozed out
    const Tb = Math.min(0.22 + 0.5 * Math.min(1, w / 1.8), 0.5 * w + 0.08) * (0.85 + 0.3 * spatialNoise(cx, cy, 0.6, o.seed + 9));
    const Rt = Math.max(0.04, Math.min(w, 0.35 + 0.8 * Tb));
    put(acc, k, S, S > 0 ? Tb * hotProfile(S / Rt) : 0);
  }
}

/** Write the accumulated outline / thickness into the field (G = coded D, B = thickness). */
export function finishHot(f: GlueField, acc: HotAcc, o: { tuck: boolean; /** Melt into glue already in the field (strokes laid one after another) instead of replacing it. */ merge?: boolean }): void {
  const { D, H } = acc;
  const W = f.widthMm, Hm = f.heightMm;
  for (let j = 0, k = 0; j < f.h; j++) {
    const y = f.Y(j);
    const by = Math.min(y, Hm - y);
    for (let i = 0; i < f.w; i++, k++) {
      let d = D[k];
      if (d <= -HOT_DR) continue;
      const x = f.X(i);
      // never reach the rect border (it would end in a straight cut)
      d = Math.min(d, Math.min(by, x, W - x) - 0.6);
      let h = H[k];
      if (o.tuck) {
        // the part under the paper is hidden: end the glue 0.5 mm in under the edge
        const s = f.sd[k];
        if (s > 0.95) continue;
        if (s > 0) {
          d = Math.min(d, 0.5 - s);
          h *= smoothstep(0.95, 0.45, s);
        }
      }
      if (o.merge && f.surf[k] > 0) {
        // hot glue is one liquid: where a new bead meets or crosses an older one the outlines and thicknesses
        // blend with a wide fillet, so they melt into one mass (no seam, no second rope on top)
        const dOld = hotDecodeD(f.surf[k]);
        const hOld = f.height[k] * HOT_HEIGHT_MM;
        d = smax(dOld, d, K_MELT_D);
        // (thickness: a plain max, the fillet's overshoot of the smooth max would raise a bump where beads cross,
        // read as a dark box by the dome shading)
        h = Math.max(hOld, h);
      }
      f.surf[k] = hotEncodeD(d);
      f.height[k] = clamp01(h / HOT_HEIGHT_MM);
    }
  }
}

export interface HotShapes {
  lobes: HotLobe[];
  tails: HotTail[];
  band?: HotBand;
  seed: number;
  /** Outline wobble (mm), default 0.4. */
  wobble?: number;
  /** Underlay: hide the glue under the paper (default false). */
  tuck?: boolean;
}

export function renderHot(f: GlueField, s: HotShapes): void {
  const acc = newHotAcc(f, s.seed, s.wobble ?? 0.4);
  for (const L of s.lobes) addLobe(f, acc, L);
  for (const t of s.tails) addTail(f, acc, t);
  if (s.band) addBand(f, acc, s.band);
  finishHot(f, acc, { tuck: s.tuck ?? false });
}

/**
 * The blobs of a glued piece that rose over its cut edge. One source for both maps: the mass beside the piece
 * (painters.paintHotGlue, merged with the rest of the squeeze-out) and the part lying on the paper (overlay.ts),
 * so the two are one piece of glue. `rings` in mm over the piece's texture rect.
 */
export function climbLobes(
  rings: readonly (readonly [number, number][])[],
  o: { seed: number; mess: number; amount: number; over: number },
): { lobes: HotLobe[]; tails: HotTail[] } {
  const lobes: HotLobe[] = [];
  const tails: HotTail[] = [];
  const total = rings.reduce((s, r) => s + r.length, 0);
  if (!total) return { lobes, tails };
  const rng = new Rng(hashSeed(o.seed, 'glue-climb'));
  let area2 = 0;
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  const inside = (x: number, y: number): boolean => {
    let c = false;
    for (const r of rings) if (pointInRing(x, y, r as [number, number][])) c = !c;
    return c;
  };
  const n0 = countOf(rng, (o.mess * rng.range(1, 5) + (o.mess > 0.3 ? 1 : 0)) * messCountScale(Math.abs(area2) / 2) * Math.max(0, o.over - 0.6));
  for (let b = 0; b < n0; b++) {
    // ring weighted by vertex count, then a random start vertex
    let start = rng.int(0, total - 1), ring = rings[0];
    for (const r of rings) {
      if (start < r.length) {
        ring = r;
        break;
      }
      start -= r.length;
    }
    const n = ring.length;
    if (n < 4) continue;
    const [x, y] = ring[start];
    const p0 = ring[(start - 2 + n) % n], p1 = ring[(start + 2) % n];
    const tl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
    let nx = -(p1[1] - p0[1]) / tl, ny = (p1[0] - p0[0]) / tl;
    // outward = away from the paper (even-odd test a little way along the normal)
    if (inside(x + nx * 0.4, y + ny * 0.4)) {
      nx = -nx;
      ny = -ny;
    }
    const r = rng.range(1.1, 2.4) * lerp(0.85, 1.15, o.amount);
    const off = r * rng.range(0.1, 0.45);
    const L: HotLobe = {
      x: x + nx * off,
      y: y + ny * off,
      a: r * rng.range(1.3, 2.6),
      b: r * rng.range(0.6, 0.9),
      ang: Math.atan2(ny, nx) + Math.PI / 2 + rng.gauss() * 0.3,
      T: Math.min(2, Math.max(0.55, r * rng.range(0.4, 0.7))),
    };
    lobes.push(L);
    if (rng.chance(0.35)) tails.push(lobeTail(rng, L, Math.atan2(ny, nx) + rng.gauss(), 1).tail);
  }
  return { lobes, tails };
}

/**
 * Surface tension over a finished hot map: beads that touch end in one outline and one skin, with a waist where they
 * met, instead of a heap of separate domes.
 */
export const meltTogether = (f: GlueField, rMm: number): void => finish(meltSteps(f, rMm));
/** meltTogether() in small parts. */
export function* meltSteps(f: GlueField, rMm: number): Generator<void, void> {
  const w = f.w, h = f.h, n = w * h;
  const r = Math.max(1, Math.round(rMm / f.mm));
  const soft = function* (src: Float32Array): Generator<void, Float32Array> {
    let a = src;
    for (let pass = 0; pass < 2; pass++) {
      yield;
      const t = new Float32Array(n), out = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let s = 0;
        for (let i = -r; i <= r; i++) s += a[y * w + Math.min(w - 1, Math.max(0, x + i))];
        t[y * w + x] = s / (2 * r + 1);
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let s = 0;
        for (let i = -r; i <= r; i++) s += t[Math.min(h - 1, Math.max(0, y + i)) * w + x];
        out[y * w + x] = s / (2 * r + 1);
      }
      a = out;
    }
    return a;
  };
  const d = yield* soft(f.surf), ht = yield* soft(f.height);
  for (let k = 0; k < n; k++) {
    // (0.5 = the outline, 0.57 = 0.14 mm inside it: a fine hair or tail tip must not be averaged away)
    f.surf[k] = f.surf[k] > 0.5 && d[k] < 0.57 ? Math.max(d[k], Math.min(f.surf[k], 0.57)) : d[k];
    f.height[k] = ht[k];
  }
}

/** Tail pointing along `dir` (radians) from the rim of a lobe; returns the tip (x, y, heading). */
export function lobeTail(rng: Rng, L: HotLobe, dir: number, lenScale: number): { tail: HotTail; tip: [number, number, number] } {
  const base = Math.min(L.a, L.b);
  const ca = Math.cos(dir), sa = Math.sin(dir);
  const x0 = L.x + ca * base * 0.35;
  const y0 = L.y + sa * base * 0.35;
  const r0 = base * rng.range(0.42, 0.6);
  const len = Math.max(r0 * 1.8, rng.range(1.8, 4.6) * lenScale + base * 0.8);
  const tail: HotTail = { x0, y0, x1: x0 + ca * len, y1: y0 + sa * len, r0, r1: 0.1, T: L.T * rng.range(0.45, 0.65) };
  return { tail, tip: [tail.x1, tail.y1, dir] };
}

/**
 * Hot-glue strings ("angel hair"): very thin hairs that curl and lie on the card, written as
 * 'hotstring' stamps. They start at a tail tip or an edge point; some start on an earlier string
 * with a different heading, so a few cross. Count and length come from the caller (scaled by mess
 * and piece size); at most `count` strings.
 */
export function hotStrings(
  f: GlueField,
  rng: Rng,
  o: { count: number; starts: [number, number, number][]; lenScale: number; margin?: number },
): void {
  const margin = o.margin ?? 1.5;
  const paths: [number, number][][] = [];
  for (let i = 0; i < o.count; i++) {
    let x: number, y: number, ang: number;
    const cross = paths.length > 0 && rng.chance(0.4);
    if (cross) {
      const p = paths[rng.int(0, paths.length - 1)];
      const j = rng.int(Math.floor(p.length * 0.2), Math.max(Math.floor(p.length * 0.2), p.length - 2));
      const q = p[j], q2 = p[Math.min(p.length - 1, j + 1)];
      x = q[0];
      y = q[1];
      ang = Math.atan2(q2[1] - q[1], q2[0] - q[0]) + (rng.chance(0.5) ? 1 : -1) * rng.range(0.7, 1.4);
    } else if (o.starts.length) {
      const st = o.starts[rng.int(0, o.starts.length - 1)];
      x = st[0];
      y = st[1];
      ang = st[2] + rng.gauss() * 0.5;
    } else continue;
    let curv = rng.gauss() * 0.05;
    const len = rng.range(9, 30) * o.lenScale;
    const step = 0.5;
    const pts: [number, number][] = [[x, y]];
    for (let t = 0; t < len; t += step) {
      curv = curv * 0.94 + rng.gauss() * 0.04;
      ang += curv;
      x += Math.cos(ang) * step;
      y += Math.sin(ang) * step;
      if (x < margin || y < margin || x > f.widthMm - margin || y > f.heightMm - margin) break;
      pts.push([x, y]);
    }
    if (pts.length < 6) continue;
    paths.push(pts);
    f.stamps.push({ kind: 'hotstring', pts, widthMm: rng.range(0.045, 0.09) });
  }
}

/** Parametrisation of a stroke over the cells (see strokes.ts): distance to the polyline, arc length. */
export interface HotStrokeParam {
  /** Its threads are drawn out of the melt (GlueLayer.laid.thread). */
  threads?: boolean;
  best: Float32Array;
  S: Float32Array;
  total: number;
  halfW: number;
  seed: number;
  /** The hand's table (default: Weekend crafter, the plain look). */
  hand?: BeadHand;
  /** The centre line in field mm: given, the bead gets its pooled start and seeded ending (hotEnds.ts). */
  pts?: readonly (readonly [number, number])[];
  /** Signed offset (mm) of each cell from the centre line: given, the ridge wanders from side to side. */
  T?: Float32Array;
  /** Pieces lying on this glue (hotPress.ts). */
  press?: PressField | null;
  /** The steps of the pieces under this bead, along it (hotPress.stepProfile). */
  step?: StepProfile | null;
  /** Coils and second passes beside the bead (handPath.ts), field mm from the drawn points' origin. */
  extra?: [number, number][][];
}

/**
 * A bead of hot glue squeezed along a stroke: a rope of lumpy width with a bigger blob where the
 * nozzle touched down and a thinning, pointed tail where it lifted off.
 */
export function paintHotStroke(f: GlueField, P: HotStrokeParam): void {
  const { best, S, total, halfW, seed } = P;
  // the hand that squeezed it (strokeHand.ts; the ladder value 0.5 hand is the plain look)
  const hand = P.hand ?? beadHand(0.5);
  const acc = newHotAcc(f, seed, 0.25 * hand.wobble);
  const tailLen = Math.min(4.5, total * 0.35);
  const Tm = Math.min(2.1, Math.max(0.55, halfW * 0.95));
  // a dab (the gun did not move): a round dome, not a stroke of no length
  if (total < halfW) {
    addDab(f, acc, P, hand, Tm);
    finishHot(f, acc, { tuck: false, merge: true });
    return;
  }
  const rt = Math.max(halfW * 1.7, 1) + 1.2;
  const { pts, T, press: flat, step } = P;
  const kind = pts && total >= halfW * 3 ? endKind(hand, seed) : null;
  const ridge = hotHand(hand.skill);
  const pullMm = 15 + 25 * hash1(130, seed);
  const thinOnly: BeadHand = { ...hand, blob: 0 };
  for (let k = 0; k < best.length; k++) {
    let widen = flat ? flat.widen[k] : 1;
    if (best[k] > rt * 1.4 * Math.max(1, widen) * (step ? 1.8 : 1)) continue;
    const s = S[k];
    const at = step ? Math.max(0, Math.min(step.widen.length - 1, Math.round(s / step.ds))) : 0;
    if (step) widen *= step.widen[at];
    // (with a centre line the start pool is its own lopsided lumps, not a swelling of the rope)
    const startBlob = pts ? 1 : 1 + 0.4 * hand.start * Math.exp(-(s * s) / 4);
    const tailT = clamp01((total - s) / tailLen);
    const least = kind ? endWidth[kind] : hand.tailMin;
    let taper = least + (1 - least) * smoothstep(0, 1, tailT);
    // a clumsy hand's tail wanders: ragged width over the last stretch
    if (hand.rag > 0 && tailT < 1) taper *= 1 + hand.rag * 1.1 * (noise1(s * 0.55, seed + 31) - 0.5) * (1 - tailT);
    // the pulse of the trigger and the hand's speed: swells and waists a few mm long. Surface tension smooths away anything
    // finer, so next to no short ripple (it read as a screw thread)
    let lump = 0.72 + 0.46 * noise1(s * 0.17, seed) + 0.1 * noise1(s * 0.42 + 3, seed + 5);
    if (hand.wobble !== 1) lump = 1 + (lump - 1) * hand.wobble;
    // uneven pressure: thin spots where the squeeze let up (the blobs where too much came out are round lobes, below)
    const press = pressureFactor(thinOnly, noise1(s * BLOB_FREQ, seed + 21));
    const w = halfW * lump * startBlob * taper * press * widen;
    let d = w - best[k];
    if (acc.N) d += (acc.N[k] - 0.5) * acc.nz;
    if (d < -HOT_DR * 1.05) continue;
    if (d <= 0) {
      put(acc, k, d, 0);
      continue;
    }
    // the ridge: tall and fat where the trigger was just pulled or the hand was slow, thin between pulls; the crest wanders
    // from one side to the other (nozzle held at an angle), so the glint weaves and breaks up (docs/SKILL_MODEL.md C.14)
    const u = ((T && T[k] < 0 ? -1 : 1) * best[k]) / Math.max(w, 0.2);
    const c = Math.max(-0.7, Math.min(0.7, ridge.wander * (4.2 * (noise1(s / 9, seed + 41) - 0.5) + 1.2 * (noise1(s / 2.6, seed + 43) - 0.5)) + 0.08 * (noise1(s / 6, seed + 44) - 0.5)));
    const q = Math.min(1, Math.abs(u - c) / (u > c ? 1 - c : 1 + c));
    // one swell per trigger pull (the pull length differs from bead to bead and wavers along it)
    const pull = Math.sin((2 * Math.PI * s) / pullMm + 3.2 * noise1(s / pullMm, seed + 45) + seed);
    const swell = 1 + ridge.ridgeCv * (1.1 * pull + 1.2 * (noise1(s / 4, seed + 47) - 0.5)) + 0.05 * (noise2(s * 0.7, u * 1.6, seed + 49) - 0.5);
    const round = flat ? flat.round[k] : 1;
    // (base below the thickness the map can code, so that the swells are not clipped flat)
    let h = Tm * 0.8 * Math.min(1, 0.35 + (w / widen / Math.max(halfW, 0.3)) * 0.65) * (step ? Math.max(0.25, swell) + (1 - Math.max(0.25, swell)) * 0.85 * step.calm[at] : Math.max(0.25, swell)) * (1 - q * q) * round;
    if (step) {
      // squashed or stretched by the step, with the nozzle's furrow (the paper's own height is not part of the glue's)
      h *= step.thick[at] * (1 - 0.3 * step.groove[at] * Math.exp(-u * u * 12));
    }
    put(acc, k, d, Math.min(HOT_HEIGHT_MM * 0.95, h));
  }
  if (hand.blob > 0) addPressureBlobs(f, acc, P, hand.blob, Tm);
  for (const chain of P.extra ?? [])
    for (let i = 1; i < chain.length; i++)
      addTail(f, acc, { x0: chain[i - 1][0], y0: chain[i - 1][1], x1: chain[i][0], y1: chain[i][1], r0: halfW * 0.55, r1: halfW * 0.52, T: Tm * 0.55 });
  if (pts) {
    const ends = beadEnds(f, pts, halfW, total, Tm, hand, seed, P.threads);
    for (const L of ends.lobes) addLobe(f, acc, L);
    for (const t of ends.tails) addTail(f, acc, t);
  }
  finishHot(f, acc, { tuck: false, merge: true });
  if (pts) nozzleDimple(f, pts, halfW, hand, seed);
}

/** One squeeze without moving: a round dome with the short pointed pip the nozzle pulled up (none from a flawless hand). */
function addDab(f: GlueField, acc: HotAcc, P: HotStrokeParam, hand: BeadHand, Tm: number): void {
  const { best, halfW, seed } = P;
  let at = 0;
  for (let k = 1; k < best.length; k++) if (best[k] < best[at]) at = k;
  const x = f.X(at % f.w), y = f.Y(Math.floor(at / f.w));
  const r = halfW * (1.2 + 0.5 * hand.blob);
  const ang = hash1(7, seed) * Math.PI * 2;
  const oval = hand.perfect ? 1 : 1 + 0.12 * hand.wobble * hash1(8, seed);
  addLobe(f, acc, { x, y, a: r * oval, b: r, ang, T: Math.min(HOT_HEIGHT_MM * 0.92, Tm * 1.1) });
  if (hand.perfect) return;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  addTail(f, acc, { x0: x + ca * r * 0.5, y0: y + sa * r * 0.5, x1: x + ca * r * 1.75, y1: y + sa * r * 1.75, r0: r * 0.42, r1: 0.1, T: Tm * 0.55 });
}

/** Features per mm of the squeeze pressure along a bead: one possible blob or thin spot every ~9 mm. */
const BLOB_FREQ = 0.11;

/**
 * The blobs of a clumsy squeeze: where the pressure noise peaks, too much glue came out and settled into a round dome
 * sitting on the bead (surface tension: a puddle, never a kinked swelling of the outline). At the noise's knots, so they
 * alternate with the thin spots of the same noise.
 */
function addPressureBlobs(f: GlueField, acc: HotAcc, P: HotStrokeParam, amount: number, Tm: number): void {
  const { best, S, total, halfW, seed } = P;
  for (let i = 1; i < total * BLOB_FREQ - 0.3; i++) {
    const up = (noise1(i, seed + 21) - 0.62) / 0.38;
    if (up <= 0) continue;
    const s0 = i / BLOB_FREQ;
    // the cell on the stroke's centre line nearest this arc length
    let at = -1;
    for (let k = 0; k < best.length; k++) if (Math.abs(S[k] - s0) < 0.4 && best[k] < 0.6 && (at < 0 || best[k] < best[at])) at = k;
    if (at < 0) continue;
    const x = f.X(at % f.w), y = f.Y(Math.floor(at / f.w));
    // long axis along the bead: the direction to a centre-line cell a little further on
    let next = -1;
    for (let k = 0; k < best.length; k++) if (Math.abs(S[k] - s0 - 1.5) < 0.4 && best[k] < 0.6 && (next < 0 || best[k] < best[next])) next = k;
    const ang = next < 0 ? 0 : Math.atan2(f.Y(Math.floor(next / f.w)) - y, f.X(next % f.w) - x);
    const r = halfW * (1 + 1.4 * amount * Math.min(1, up));
    // (below the thickness the map can code: a clipped dome would have a flat white top)
    addLobe(f, acc, { x, y, a: r * 1.2, b: r, ang, T: Math.min(HOT_HEIGHT_MM * 0.92, Tm * (1 + 0.25 * Math.min(1, up))) });
  }
}

/**
 * Where one bead is laid across another, the glue has nowhere to go but out: a small round puddle fills the four sharp
 * inner corners and settles into one mass. Call after the beads are in the field; `at` = the crossing points (mm).
 */
export function addCrossingPools(f: GlueField, at: readonly { x: number; y: number; halfW: number }[], seed: number): void {
  if (!at.length) return;
  const acc = newHotAcc(f, seed, 0.12);
  for (const c of at) {
    const r = c.halfW * 1.5;
    // (no thicker than the beads themselves: a taller dome would read as a blob dropped on the crossing)
    addLobe(f, acc, { x: c.x, y: c.y, a: r, b: r, ang: 0, T: Math.min(2, Math.max(0.55, c.halfW * 0.85)) });
  }
  finishHot(f, acc, { tuck: false, merge: true });
}