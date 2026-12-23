/**
 * A height field as few flat facets: every fold becomes a straight line from one corner point to the next, coarse where the sheet is calm,
 * fine where it was squashed. Edges are merged in the order of the error that makes (quadrics, Garland and Heckbert 1997).
 */
import { cracksAlong, harmAt, nearBits, type Torn } from '../../crumple/cracks';
export interface Facets { x: Float64Array; y: Float64Array; z: Float64Array; tris: Int32Array }

/** `at`: height at mm. `step`: of the lattice it starts from. Stops when the next merge would be off by more than `off` mm, or at `least` corner points. */
export function* facetsOf(at: (x: number, y: number) => number, W: number, H: number, step: number, off: number, least: number): Generator<void, Facets> {
  const nx = Math.max(2, Math.round(W / step)) + 1, ny = Math.max(2, Math.round(H / step)) + 1, n = nx * ny;
  const X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n), Q = new Float64Array(10 * n), rim = new Uint8Array(n);
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
    X[k] = (i / (nx - 1)) * W; Y[k] = (j / (ny - 1)) * H; Z[k] = at(X[k], Y[k]);
    rim[k] = (i === 0 ? 1 : 0) | (i === nx - 1 ? 2 : 0) | (j === 0 ? 4 : 0) | (j === ny - 1 ? 8 : 0);
  }
  const T: number[] = [], of: number[][] = Array.from({ length: n }, () => []);
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    // (cut along the way that bends less)
    const one = Math.abs(Z[a] - Z[d]) < Math.abs(Z[b] - Z[c]);
    for (const t of one ? [[a, b, d], [a, d, c]] : [[a, b, c], [b, d, c]]) { for (const v of t) of[v].push(T.length / 3); T.push(...t); }
  }
  const live = new Uint8Array(T.length / 3).fill(1), gone = new Uint8Array(n), stamp = new Int32Array(n);
  const addPlane = (v: number, a: number, b: number, c: number, d: number, w: number): void => {
    const o = 10 * v;
    Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d; Q[o + 4] += w * b * b; Q[o + 5] += w * b * c; Q[o + 6] += w * b * d; Q[o + 7] += w * c * c; Q[o + 8] += w * c * d; Q[o + 9] += w * d * d;
  };
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, c] = [T[t], T[t + 1], T[t + 2]], ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[c] - X[a], vy = Y[c] - Y[a], vz = Z[c] - Z[a];
    const px = uy * vz - uz * vy, py = uz * vx - ux * vz, pz = ux * vy - uy * vx, l = Math.hypot(px, py, pz) || 1, d = -(px * X[a] + py * Y[a] + pz * Z[a]) / l;
    // (weighted by a third of the area over the whole of a corner's: the error is a mean distance in mm, squared)
    for (const v of [a, b, c]) addPlane(v, px / l, py / l, pz / l, d, l / 6);
  }
  const err = (v: number, w: number, x: number, y: number, z: number): number => {
    let s = 0;
    for (const o of [10 * v, 10 * w]) s += Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x + Q[o + 4] * y * y + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9];
    return Math.max(0, s);
  };
  // a heap of possible merges
  const heap: { e: number; v: number; w: number; x: number; y: number; z: number; s: number }[] = [];
  const push = (m: (typeof heap)[number]): void => { let i = heap.push(m) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p].e <= m.e) break; heap[i] = heap[p]; i = p; } heap[i] = m; };
  const pop = (): (typeof heap)[number] => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].e < heap[c].e) c++; if (heap[c].e >= last.e) break; heap[i] = heap[c]; i = c; } heap[i] = last; }
    return top;
  };
  const offer = (v: number, w: number): void => {
    // the rim stays the rim, a corner the corner
    const rv = rim[v], rw = rim[w];
    let spots: [number, number, number][];
    if (rv && rw) { if (!(rv & rw)) return; const all = rv | rw; if (rv === all && rw === all) spots = [[X[v], Y[v], Z[v]], [X[w], Y[w], Z[w]]]; else if (rv === all) spots = [[X[v], Y[v], Z[v]]]; else if (rw === all) spots = [[X[w], Y[w], Z[w]]]; else return; }
    else if (rv) spots = [[X[v], Y[v], Z[v]]];
    else if (rw) spots = [[X[w], Y[w], Z[w]]];
    else spots = [[X[v], Y[v], Z[v]], [X[w], Y[w], Z[w]], [(X[v] + X[w]) / 2, (Y[v] + Y[w]) / 2, (Z[v] + Z[w]) / 2]];
    let best: [number, number, number] | null = null, e = Infinity;
    for (const s of spots) { const q = err(v, w, ...s); if (q < e) (e = q), (best = s); }
    if (best) push({ e: e + 1e-9 * Math.hypot(X[v] - X[w], Y[v] - Y[w]), v, w, x: best[0], y: best[1], z: best[2], s: stamp[v] + stamp[w] });
  };
  const round = (v: number): Set<number> => { const s = new Set<number>(); for (const t of of[v]) if (live[t]) for (let k = 0; k < 3; k++) if (T[3 * t + k] !== v) s.add(T[3 * t + k]); return s; };
  for (let v = 0; v < n; v++) for (const w of round(v)) if (w > v) offer(v, w);
  let left = n, done = 0;
  // (the error is a sum over the area round a corner: per mm2 of a facet some mm wide)
  const stop = off * off;
  const fits = (v: number, other: number, x: number, y: number): boolean => {
    for (const t of of[v]) {
      if (!live[t]) continue;
      const q = [T[3 * t], T[3 * t + 1], T[3 * t + 2]];
      if (q.includes(other)) continue;
      const p = q.map((k) => (k === v ? [x, y] : [X[k], Y[k]])), area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]);
      const long = Math.max(Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]), Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]), Math.hypot(p[0][0] - p[2][0], p[0][1] - p[2][1]));
      // (never turned over, and no needle)
      if (area < 0.12 * long * long) return false;
    }
    return true;
  };
  while (heap.length && left > least) {
    if (++done % 4000 === 0) yield;
    const m = pop();
    if (m.e > stop * 60) break;
    if (gone[m.v] || gone[m.w] || stamp[m.v] + stamp[m.w] !== m.s) continue;
    const a = round(m.v), shared = [...round(m.w)].filter((k) => a.has(k)).length;
    if (shared > (rim[m.v] && rim[m.w] ? 1 : 2) || !fits(m.v, m.w, m.x, m.y) || !fits(m.w, m.v, m.x, m.y)) continue;
    const { v, w } = m;
    X[v] = m.x; Y[v] = m.y; Z[v] = m.z; rim[v] |= rim[w]; gone[w] = 1; left--;
    for (let k = 0; k < 10; k++) Q[10 * v + k] += Q[10 * w + k];
    for (const t of of[w]) {
      if (!live[t]) continue;
      if (T[3 * t] === v || T[3 * t + 1] === v || T[3 * t + 2] === v) { live[t] = 0; continue; }
      for (let k = 0; k < 3; k++) if (T[3 * t + k] === w) T[3 * t + k] = v;
      of[v].push(t);
    }
    of[v] = of[v].filter((t) => live[t]);
    of[w] = [];
    stamp[v] += 1e4;
    for (const k of round(v)) offer(v, k);
  }
  const no = new Int32Array(n).fill(-1);
  let c = 0;
  for (let v = 0; v < n; v++) if (!gone[v]) no[v] = c++;
  const out: Facets = { x: new Float64Array(c), y: new Float64Array(c), z: new Float64Array(c), tris: Int32Array.from([...live.keys()].filter((t) => live[t]).flatMap((t) => [no[T[3 * t]], no[T[3 * t + 1]], no[T[3 * t + 2]]])) };
  for (let v = 0; v < n; v++) if (no[v] >= 0) (out.x[no[v]] = X[v]), (out.y[no[v]] = Y[v]), (out.z[no[v]] = Z[v]);
  return out;
}

/** A Gaussian of `sigma` texels, held at the rim. */
function blurred(a: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.ceil(2.6 * sigma), k = Array.from({ length: r + 1 }, (_, i) => Math.exp((-i * i) / (2 * sigma * sigma))), sum = k.reduce((s, v, i) => s + (i ? 2 * v : v), 0);
  const pass = (s: Float32Array, n: number, len: number, step: number, next: number): Float32Array => {
    const o = new Float32Array(s.length), l = new Float32Array(len + 2 * r);
    for (let q = 0; q < n; q++) {
      const at = q * next;
      for (let i = -r; i < len + r; i++) l[i + r] = s[at + step * Math.min(len - 1, Math.max(0, i))];
      for (let i = 0; i < len; i++) { let v = l[i + r] * k[0]; for (let j = 1; j <= r; j++) v += k[j] * (l[i + r - j] + l[i + r + j]); o[at + step * i] = v / sum; }
    }
    return o;
  };
  return pass(pass(a, h, w, 1, w), w, h, w, 1);
}

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A thin sheet bends round less and keeps smaller facets: the sizes from here to `LINE_MM` are for card, and so many times as large in it. */
export const fineOf = (thicknessMm: number): number => Math.min(1, Math.max(0.02, thicknessMm) / 0.2) ** 0.37;
/** The lattice the facets start from, and how far (mm, mean) a facet may be off. */
const STEP_MM = 1, OFF_MM = 0.16;
/** Radius of a fold: where it is sharp, and where it is soft, mm. Sharp is a hard fold (from the first of `HARD` on, as a change of slope), more so close to a
 *  corner point (`POINT_MM`); paper that was only bent a little comes back as a soft bend. */
const SHARP_MM = 0.17, SOFT_MM = 1.3, POINT_MM = 4;
const HARD = [0.12, 0.5], REACH_MM = 2.2;
/** The facets are not quite flat: so much of what they left out comes back, in waves of this size and longer. */
const WAVES = 0.3, WAVES_MM = 3;
/** The line a fold keeps. */
const LINE = 0.7, LINE_MM = 0.5;
/**
 * Where folds meet, and here and there in between, the sheet was pinched at a point. Paper that is pushed in at one point becomes a cone: straight
 * lines from the tip, so its height is the way from the tip times a function of the direction. Each has one to three such arms, sharp at the tip and
 * gone after some mm. `PER_CM2`: so many of them where nothing else is.
 */
const ARM_MM = [1.5, 8], ARM_SLOPE = [0.08, 0.3], ARM_WIDE = [0.16, 0.42], APART_MM = 8, PER_CM2 = 0.02;
/** The pinches leave the sheet as high as it was over anything longer than the first; the second: how softly it comes down on the table, mm. */
const STAND_MM = 3.5, REST_MM = 0.12;
interface Tip { x: number; y: number; by: number }
function pinches(z: Float32Array, w: number, h: number, mm: number, tips: readonly Tip[], rnd: () => number): void {
  const mix = ([a, b]: readonly number[], t: number): number => a + (b - a) * t;
  for (const { x, y, by } of tips) {
    const first = 2 * Math.PI * rnd(), up = rnd() < 0.5 ? 1 : -1;
    const arms = Array.from({ length: 1 + Math.floor(2.6 * rnd()) }, (_, i) => ({
      a: first + (i ? (i === 1 ? 1 : -1) * (0.9 + 1.5 * rnd()) : 0), l: mix(ARM_MM, rnd() ** 2) * (0.6 + 0.4 * by), s: (i % 2 ? -up : up) * mix(ARM_SLOPE, rnd()) * by, w: mix(ARM_WIDE, rnd()), bow: 0.05 * (rnd() - 0.5),
    }));
    const R = 5 * Math.max(...arms.map((q) => q.l));
    for (let j = Math.max(0, Math.floor((y - R) / mm)); j <= Math.min(h - 1, (y + R) / mm); j++) for (let i = Math.max(0, Math.floor((x - R) / mm)); i <= Math.min(w - 1, (x + R) / mm); i++) {
      const dx = (i + 0.5) * mm - x, dy = (j + 0.5) * mm - y, r = Math.hypot(dx, dy);
      if (r > R || r < 1e-6) continue;
      const at = Math.atan2(dy, dx);
      let s = 0;
      for (const q of arms) {
        let d = at - q.a - q.bow * r;
        d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
        // (a ridge with an edge along its back and a shallow trough on both sides: the sheet is as long as before)
        const v = Math.abs(d) / q.w;
        if (v < 5) s += q.s * (1.25 * Math.exp(-v * v * 0.5 - 0.6 * v) - 0.25 * Math.exp(-v * v * 0.12)) * Math.exp(-((r / (1.7 * q.l)) ** 1.6));
      }
      z[j * w + i] += r * s;
    }
  }
}

/** Print that cracked so near to a straight fold cracked along that fold, mm. */
const CRACK_MM = 1.6;

/** `z`: heights of a crumpled sheet above the table, w x h texels of `mm`; `crack`: distance to a crack there, mm; `pale`: to a line that is only paler; `fine`: `fineOf`. All as straight folds between flat facets. */
export function* refolded(z: Float32Array, crack: Float32Array, w: number, h: number, mm: number, noise: (x: number, y: number) => number, rnd: () => number, pale?: Float32Array, fine = 1): Generator<void, { z: Float32Array; crack: Float32Array; pale?: Float32Array }> {
  const W = w * mm, H = h * mm, n = w * h;
  const tap = (a: Float32Array, x: number, y: number): number => { const p = Math.min(w - 1.001, Math.max(0, x / mm - 0.5)), q = Math.min(h - 1.001, Math.max(0, y / mm - 0.5)), i = Math.floor(p), j = Math.floor(q), s = p - i, t = q - j, k = j * w + i; return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + w] * (1 - s) + a[k + w + 1] * s) * t; };
  const f = yield* facetsOf((x, y) => tap(z, x, y), W, H, STEP_MM * Math.max(0.7, fine), OFF_MM * fine * fine, 40), flat = z.slice(), edges = new Map<string, { a: number; b: number; gx: number; gy: number; bend: number }>();
  for (let t = 0; t < f.tris.length; t += 3) {
    if (t % 3000 === 0) yield;
    const [a, b, c] = f.tris.subarray(t, t + 3), D = (f.x[b] - f.x[a]) * (f.y[c] - f.y[a]) - (f.y[b] - f.y[a]) * (f.x[c] - f.x[a]);
    if (!D) continue;
    const zb = f.z[b] - f.z[a], zc = f.z[c] - f.z[a], gx = (zb * (f.y[c] - f.y[a]) - zc * (f.y[b] - f.y[a])) / D, gy = (zc * (f.x[b] - f.x[a]) - zb * (f.x[c] - f.x[a])) / D;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const id = p < q ? `${p},${q}` : `${q},${p}`, e = edges.get(id);
      if (e) e.bend = Math.hypot(gx - e.gx, gy - e.gy); else edges.set(id, { a: p, b: q, gx, gy, bend: 0 });
    }
    const x0 = Math.max(0, Math.floor(Math.min(f.x[a], f.x[b], f.x[c]) / mm - 1)), x1 = Math.min(w - 1, Math.ceil(Math.max(f.x[a], f.x[b], f.x[c]) / mm)), y0 = Math.max(0, Math.floor(Math.min(f.y[a], f.y[b], f.y[c]) / mm - 1)), y1 = Math.min(h - 1, Math.ceil(Math.max(f.y[a], f.y[b], f.y[c]) / mm));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const px = (i + 0.5) * mm - f.x[a], py = (j + 0.5) * mm - f.y[a], v = (px * (f.y[c] - f.y[a]) - py * (f.x[c] - f.x[a])) / D, u = ((f.x[b] - f.x[a]) * py - (f.y[b] - f.y[a]) * px) / D;
      if (v >= -1e-6 && u >= -1e-6 && u + v <= 1 + 1e-6) flat[j * w + i] = f.z[a] + gx * px + gy * py;
    }
  }
  const hard = new Float32Array(n);
  for (const { a, b, bend } of edges.values()) {
    const by = smooth(HARD[0], HARD[1], bend), dx = f.x[b] - f.x[a], dy = f.y[b] - f.y[a], l2 = dx * dx + dy * dy;
    if (!(by > 0)) continue;
    for (let j = Math.max(0, Math.floor((Math.min(f.y[a], f.y[b]) - REACH_MM) / mm)); j <= Math.min(h - 1, (Math.max(f.y[a], f.y[b]) + REACH_MM) / mm); j++) for (let i = Math.max(0, Math.floor((Math.min(f.x[a], f.x[b]) - REACH_MM) / mm)); i <= Math.min(w - 1, (Math.max(f.x[a], f.x[b]) + REACH_MM) / mm); i++) {
      const px = (i + 0.5) * mm - f.x[a], py = (j + 0.5) * mm - f.y[a], s = Math.min(1, Math.max(0, (px * dx + py * dy) / l2)), d = Math.hypot(px - s * dx, py - s * dy), k = j * w + i;
      if (d < REACH_MM) hard[k] = Math.max(hard[k], by * (1 - smooth(0.4 * REACH_MM, REACH_MM, d)));
    }
  }
  yield;
  const near = new Float32Array(n), far = 2 * POINT_MM;
  for (let v = 0; v < f.x.length; v++) {
    for (let j = Math.max(0, Math.floor((f.y[v] - far) / mm)); j <= Math.min(h - 1, (f.y[v] + far) / mm); j++) for (let i = Math.max(0, Math.floor((f.x[v] - far) / mm)); i <= Math.min(w - 1, (f.x[v] + far) / mm); i++) {
      const d = (((i + 0.5) * mm - f.x[v]) ** 2 + ((j + 0.5) * mm - f.y[v]) ** 2) / (POINT_MM * POINT_MM), k = j * w + i;
      if (d < 4) near[k] = Math.max(near[k], Math.exp(-d));
    }
  }
  yield;
  const sharp = blurred(flat, w, h, (SHARP_MM * fine) / mm), wide = blurred(flat, w, h, (LINE_MM * fine) / mm);
  yield;
  const soft = blurred(flat, w, h, (SOFT_MM * fine) / mm);
  yield;
  const rest = blurred(z.map((v, k) => v - flat[k]), w, h, (WAVES_MM * fine) / mm), out = new Float32Array(n);
  yield;
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    const s = Math.min(1, Math.max(0, 0.08 + hard[k] * (0.75 + 0.4 * near[k]) + 0.8 * noise((i + 0.5) * mm, (j + 0.5) * mm)));
    out[k] = s * sharp[k] + (1 - s) * soft[k] + WAVES * rest[k] + LINE * s * (sharp[k] - wide[k]);
  }
  // the hard corner points first, and never two tips in one place
  const tips: Tip[] = [], hot = new Float64Array(f.x.length);
  const put = (x: number, y: number, by: number): void => { if (tips.every((q) => Math.hypot(q.x - x, q.y - y) > APART_MM)) tips.push({ x, y, by }); };
  for (const { a, b, bend } of edges.values()) { hot[a] = Math.max(hot[a], bend); hot[b] = Math.max(hot[b], bend); }
  for (const v of [...hot.keys()].sort((a, b) => hot[b] - hot[a])) if (hot[v] > 0.22 && rnd() < 0.25) put(f.x[v], f.y[v], 0.55 + 0.45 * smooth(0.2, 0.8, hot[v]));
  for (let i = Math.round((PER_CM2 * W * H) / 100); i > 0; i--) put(rnd() * W, rnd() * H, 0.25 + 0.4 * rnd());
  // (they change the shape close by, not how high the sheet stands; and paper that comes down to the table lies on it)
  const add = new Float32Array(n);
  pinches(add, w, h, mm, tips, rnd);
  yield;
  // (the heights were fitted to the slopes and may dip under 0: that is where the table is, not the lowest dip)
  const long = blurred(add, w, h, STAND_MM / mm), low = Math.max(0, z.reduce((m, v) => Math.min(m, v), Infinity));
  yield;
  for (let k = 0; k < n; k++) {
    const up = out[k] + add[k] - long[k] - low;
    out[k] = low + 0.5 * (up + Math.hypot(up, REST_MM));
  }
  yield;
  // the cracks go along: what broke beside a straight fold broke along that fold; all others stay where they are
  const onFolds = (crack: Float32Array): Float32Array => {
    const moved = crack.slice(), most = crack.reduce((m, v) => Math.max(m, v), 0), torn: Torn[] = [];
    for (const { a, b, bend } of edges.values()) {
      if (bend < 0.12) continue;
      const dx = f.x[b] - f.x[a], dy = f.y[b] - f.y[a], l = Math.hypot(dx, dy), parts = Math.max(1, Math.round(l / 1.2)), pts: number[][] = [], harm: number[] = [];
      for (let i = 0; i <= parts; i++) {
        const x = f.x[a] + (dx * i) / parts, y = f.y[a] + (dy * i) / parts;
        let d = most;
        for (let q = -CRACK_MM; q <= CRACK_MM; q += 0.5 * mm) d = Math.min(d, tap(crack, x + (dy / l) * q, y - (dx / l) * q));
        pts.push([x, y]); harm.push(harmAt(d - 0.3 * mm)); // (between two texels a hair looks farther off than it is)
      }
      if (Math.max(...harm) > 0) torn.push({ pts, harm: harm.map((v, i) => Math.max(v, 0.6 * (harm[i - 1] ?? 0), 0.6 * (harm[i + 1] ?? 0))) });
    }
    // (what lay beside such a fold is on it now)
    for (const { pts } of torn) nearBits(pts.slice(1).map((p, i) => [pts[i][0], pts[i][1], 0, p[0], p[1], 0] as const), w, h, 1 / mm, 1 / mm, (k) => { moved[k] = most; }, 0.45 * CRACK_MM);
    nearBits(cracksAlong(torn, 7, false), w, h, 1 / mm, 1 / mm, (k, d) => { if (d < moved[k]) moved[k] = d; });
    return moved;
  };
  return { z: out, crack: onFolds(crack), ...(pale ? { pale: onFolds(pale) } : {}) };
}
