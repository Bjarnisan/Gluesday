/**
 * The side of a painted strip (tape) for a final picture. The strip's face is a picture on a draped sheet that ends where its paint
 * ends; seen from the side there was nothing. Here its outline is traced and gets a real side as thick as the tape, with fibres where
 * it was torn off.
 */
import { finish } from '../../util/steps';
import { marchingSquares } from '../../geometry/contour';
import type { RtFilm } from '../films';
import type { RtMesh, V3 } from '../scene';
import { edgeSteps, type EdgeLook } from './edges';

const CELL_MM = 0.08;
/** The long sides were slit by a machine: straight, with a trace of fuzz (share of the fibres of a torn end, and of their length). */
const ROLL_FUZZ = 0.4;
const lin = (v: number): number => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };

/** Height of a mesh (canvas mm) on a lattice; NaN where there is none. */
export function heightsOf(m: Pick<RtMesh, 'positions' | 'indices'>, box: readonly [number, number, number, number], cell: number): (x: number, y: number) => number {
  const w = Math.ceil((box[2] - box[0]) / cell) + 1, h = Math.ceil((box[3] - box[1]) / cell) + 1, z = new Float32Array(w * h).fill(NaN), P = m.positions;
  for (let k = 0; k < m.indices.length; k += 3) {
    const [a, b, c] = [3 * m.indices[k], 3 * m.indices[k + 1], 3 * m.indices[k + 2]];
    const ax = (P[a] - box[0]) / cell, ay = (P[a + 1] - box[1]) / cell, bx = (P[b] - box[0]) / cell, by = (P[b + 1] - box[1]) / cell, cx = (P[c] - box[0]) / cell, cy = (P[c + 1] - box[1]) / cell;
    const D = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!D) continue;
    for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 1e-6)); j <= Math.min(h - 1, Math.max(ay, by, cy) + 1e-6); j++)
      for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 1e-6)); i <= Math.min(w - 1, Math.max(ax, bx, cx) + 1e-6); i++) {
        const v = ((i - ax) * (cy - ay) - (j - ay) * (cx - ax)) / D, u = ((bx - ax) * (j - ay) - (by - ay) * (i - ax)) / D;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) z[j * w + i] = P[a + 2] + v * (P[b + 2] - P[a + 2]) + u * (P[c + 2] - P[a + 2]);
      }
  }
  return (x, y) => {
    const fx = Math.min(w - 1.001, Math.max(0, (x - box[0]) / cell)), fy = Math.min(h - 1.001, Math.max(0, (y - box[1]) / cell)), i = Math.floor(fx), j = Math.floor(fy);
    let s = 0, n = 0;
    for (const [q, t] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const v = z[(j + t) * w + i + q], k = (q ? fx - i : 1 - fx + i) * (t ? fy - j : 1 - fy + j);
      if (v === v) { s += v * k; n += k; }
    }
    return n > 0 ? s / n : NaN;
  };
}

/** Mean of 3 x 3. */
function blurred(a: Float32Array, W: number, H: number): Float32Array {
  const pass = (s: Float32Array, step: number, last: (i: number) => boolean, first: (i: number) => boolean): Float32Array => s.map((v, i) => (v + (first(i) ? v : s[i - step]) + (last(i) ? v : s[i + step])) / 3);
  return pass(pass(a, 1, (i) => i % W === W - 1, (i) => i % W === 0), W, (i) => i >= W * (H - 1), (i) => i < W);
}

/** A painted fibre is thinner than this, mm. */
const PAINTED_MM = 0.18;
const bald = new WeakMap<object, RtFilm>();

/**
 * The same strip without the loose fibres painted along its edge: seen from close by they lie there as flat pale teeth, and edgeBody() makes
 * real ones. What is thinner than PAINTED_MM goes, and the rim takes the paint from just inside. The soft rim of the picture stays: with a
 * hard yes or no per texel a strip that lies askew got steps of a texel, a fine regular saw along its straight side.
 */
export function withoutPaintedHairs(film: RtFilm, widthMm: number, plain = false): RtFilm {
  const old = bald.get(film.tex);
  if (old) return old;
  const { width: W, height: H, data } = film.tex, r = Math.min(6, Math.floor((PAINTED_MM / widthMm) * W / 2));
  if (r < 1) return film;
  // (how far the paint reaches in all four directions: rows, then columns)
  const inner = new Uint8Array(W * H), row = new Uint8Array(W * H);
  // (not the most opaque point of all: on clear tape that is a bubble, and the faint strip itself would count as fibres)
  const top = 2 * rimOf(data, 3, 4, plain);
  const run = (from: (k: number) => boolean, to: Uint8Array, n: number, m: number, a: number, b: number): void => {
    for (let j = 0; j < m; j++) for (let i = 0, s = 0; i < n + r; i++) {
      s = i < n && from(j * b + i * a) ? s + 1 : 0;
      if (i >= r && s > 2 * r) to[j * b + (i - r) * a] = 1;
    }
  };
  run((k) => data[4 * k + 3] > top / 2, row, W, H, 1, W);
  run((k) => row[k] === 1, inner, H, W, W, 1);
  onlyWhole(inner, W, H);
  const out = new Uint8Array(data.length), skin = film.skin && Uint8Array.from(film.skin.data);
  const from = new Int32Array(W * H).fill(-1), cover = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let at = inner[y * W + x] ? y * W + x : -1;
    for (let q = 1, best = 1e9; at < 0 && q <= r + 2; q++) for (let b = -q; b <= q; b++) for (let a = -q; a <= q; a++) {
      const X = x + a, Y = y + b, d = a * a + b * b;
      if (Math.max(Math.abs(a), Math.abs(b)) === q && X >= 0 && Y >= 0 && X < W && Y < H && d < best && inner[Y * W + X]) { best = d; at = Y * W + X; }
    }
    from[y * W + x] = at;
    if (at >= 0 && Math.max(Math.abs((at % W) - x), Math.abs(Math.floor(at / W) - y)) <= r + 1) cover[y * W + x] = Math.min(1, data[4 * (y * W + x) + 3] / top);
  }
  // (evened out along the rim, then as steep as before)
  const soft = blurred(blurred(cover, W, H), W, H);
  for (let i = 0; i < from.length; i++) {
    // (what the picture covers itself stays covered as much: corners are not rounded off)
    const at = from[i], k = 4 * i, near = at >= 0 && Math.max(Math.abs((at % W) - (i % W)), Math.abs(Math.floor(at / W) - Math.floor(i / W))) <= r;
    const share = inner[i] ? 1 : Math.max(near ? cover[i] : 0, Math.min(1, Math.max(0, 2.2 * (soft[i] - 0.5) + 0.5)));
    if (at >= 0 && share > 0) {
      for (let c = 0; c < 4; c++) out[k + c] = data[4 * at + c] * (c === 3 ? share : 1);
      if (skin) for (let c = 0; c < 4; c++) skin[k + c] = film.skin!.data[4 * at + c];
    }
    if (skin && share < 0.5) skin[k + 2] = 0; // (nothing there that mirrors either: skin.ts)
  }
  const made = { ...film, tex: { ...film.tex, data: out }, ...(skin ? { skin: { ...film.skin!, data: skin } } : {}) };
  bald.set(film.tex, made);
  return made;
}

/** Takes out what hangs on nothing: a thread painted at a torn end is thin here and thick there, and its thick places stayed behind as crumbs. */
function onlyWhole(on: Uint8Array, W: number, H: number): void {
  const of = new Int32Array(W * H), stack: number[] = [], size = [0];
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || of[i]) continue;
    const id = size.length;
    let n = 0;
    of[i] = id;
    stack.push(i);
    while (stack.length) {
      const k = stack.pop()!, x = k % W;
      n++;
      for (const q of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (q >= 0 && q < on.length && on[q] && !of[q]) { of[q] = id; stack.push(q); }
    }
    size.push(n);
  }
  // (a strip may lie in two large parts, with something else over its middle)
  const least = 0.02 * Math.max(...size);
  for (let i = 0; i < on.length; i++) if (on[i] && size[of[i]] < least) on[i] = 0;
}

/**
 * Where a strip ends: half of how opaque its body is, 0..255 (a faint strip has a faint rim). `plain`: clear tape, milky in places. Its body
 * is then not much more than what its plainest film reaches: else the milk set the measure, and the film between was taken for nothing at
 * all (holes in the strip, in a photo).
 */
export function rimOf(alpha: ArrayLike<number>, from = 0, step = 1, plain = false): number {
  const hist = new Uint32Array(256);
  let all = 0, n = 0, full = 255;
  for (let i = from; i < alpha.length; i += step) if (alpha[i] >= 8) { hist[Math.round(alpha[i])]++; all++; }
  for (let v = 255; v > 0 && n < 0.3 * all; v--) { n += hist[v]; full = v; }
  if (plain) { let least = 8; for (let k = hist[8]; k < 0.05 * all && least < full; k += hist[++least]); full = Math.min(full, 1.6 * least); }
  return full / 2;
}

/** A closed line with every point moved half way to the middle of its neighbours. */
const eased = (r: readonly (readonly [number, number])[]): [number, number][] => r.map((p, i) => { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length]; return [p[0] / 2 + (a[0] + b[0]) / 4, p[1] / 2 + (a[1] + b[1]) / 4]; });

/** `rect`: what the picture's uv 0..1 covers, canvas mm (Decal.rect). */
export const filmSide = (...a: Parameters<typeof filmSideSteps>): FilmSide | null => finish(filmSideSteps(...a));
type FilmSide = { side: RtMesh; hairs: RtMesh | null; color: V3 };
/** filmSide() in small parts. */
export function* filmSideSteps(front: RtMesh, film: RtFilm, rect: readonly [number, number, number, number], thicknessMm: number, look: EdgeLook): Generator<void, FilmSide | null> {
  const { width: W, height: H, data } = film.tex, [cx, cy, cw, ch] = film.crop, rw = rect[2] - rect[0], rh = rect[3] - rect[1];
  const mm = (cw * rw) / W, f = Math.max(1, Math.round(CELL_MM / mm)), w = Math.floor(W / f), h = Math.floor(H / f);
  if (w < 3 || h < 3) return null;
  const a = new Float32Array(w * h), sum = [0, 0, 0];
  let weight = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let s = 0;
    for (let y = 0; y < f; y++) for (let x = 0; x < f; x++) s += data[4 * ((j * f + y) * W + i * f + x) + 3];
    s /= f * f;
    a[j * w + i] = s;
    if (s < 8) continue;
    const k = 4 * (j * f * W + i * f);
    for (let c = 0; c < 3; c++) sum[c] += lin(data[k + c]);
    weight += data[k + 3] / 255;
  }
  const full = 2 * rimOf(a);
  if (!(weight > 0)) return null;
  yield;
  const ox = rect[0] + cx * rw, oy = rect[1] + cy * rh, size = mm * f;
  const z = heightsOf(front, [ox - 1, oy - 1, ox + cw * rw + 1, oy + ch * rh + 1], 0.2);
  const pos: number[] = [], nor: number[] = [], ix: number[] = [];
  // the long way of the strip: only its ends were torn
  let mx = 0, my = 0, xx = 0, yy = 0, xy = 0, m = 0;
  for (let j = 0; j < h; j += 4) for (let i = 0; i < w; i += 4) if (a[j * w + i] > full / 2) { m++; mx += i; my += j; }
  mx /= m || 1; my /= m || 1;
  for (let j = 0; j < h; j += 4) for (let i = 0; i < w; i += 4) if (a[j * w + i] > full / 2) { xx += (i - mx) ** 2; yy += (j - my) ** 2; xy += (i - mx) * (j - my); }
  const turn = 0.5 * Math.atan2(2 * xy, xx - yy), lx = Math.cos(turn), ly = Math.sin(turn);
  for (const traced of marchingSquares(a, w, h, full / 2, { minVertices: 24 })) {
    // (a trace has a small kink at every cell, and edges.ts lets nothing stand out at a kink: the straight side came out scalloped)
    const r = eased(eased(eased(traced)));
    const N = r.length, nx = new Float32Array(N), ny = new Float32Array(N);
    let area = 0;
    for (let i = 0; i < N; i++) { const p = r[i], q = r[(i + 1) % N]; area += p[0] * q[1] - q[0] * p[1]; }
    // (marchingSquares turns holes the other way round, so one sign serves both: paper on the same side everywhere)
    const at = (x: number, y: number): number => a[Math.min(h - 1, Math.max(0, Math.round(y - 0.5))) * w + Math.min(w - 1, Math.max(0, Math.round(x - 0.5)))];
    let vote = 0;
    for (let i = 0; i < N; i++) {
      const p = r[(i + N - 2) % N], q = r[(i + 2) % N], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
      nx[i] = dy / l;
      ny[i] = -dx / l;
      vote += at(r[i][0] - 2 * nx[i], r[i][1] - 2 * ny[i]) - at(r[i][0] + 2 * nx[i], r[i][1] + 2 * ny[i]);
    }
    const s = vote < 0 ? -1 : 1;
    if (Math.abs(area) < 60) continue;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, q = pos.length / 3, ends: number[] = [];
      for (const k of [i, j]) {
        // the paint fades over a texel or two: a hair inside the line it is still full
        const x = ox + r[k][0] * size - 0.02 * s * nx[k], y = oy + r[k][1] * size - 0.02 * s * ny[k];
        ends.push(x, y, z(x, y));
      }
      if (!(ends[2] === ends[2] && ends[5] === ends[5])) continue;
      const [ax, ay, az, bx, by, bz] = ends;
      pos.push(ax, ay, az, ax, ay, az - thicknessMm, bx, by, bz - thicknessMm, bx, by, bz);
      for (const k of [i, i, j, j]) nor.push(s * nx[k], s * ny[k], 0);
      ix.push(q, q + 1, q + 2, q, q + 2, q + 3);
    }
  }
  if (!ix.length) return null;
  const wall: RtMesh = { positions: new Float32Array(pos), normals: new Float32Array(nor), indices: new Uint32Array(ix), material: 0 };
  yield;
  return { ...(yield* edgeSteps(wall, look, (x, y) => (Math.abs(x * lx + y * ly) > 0.8 ? 1 : ROLL_FUZZ))), color: sum.map((v) => v / weight) as V3 };
}
