/**
 * Hot glue laid over cut-outs of different height (GLU-162): takes the strokes' own shapes, as they were laid on a level
 * card, and lays them over the steps under them. PURE (typed arrays; no clock, no chance beyond the seed), so it runs in
 * the worker as on the page.
 *
 * How it goes, for each stroke:
 *  1. The hand at an edge (`edgesOf`, `amounts`). Going up, a hand that does not look ahead stops against the edge and
 *     leaves a lump there, then hurries on; going down it draws the glue out and it heaps up where it lands. The less skill,
 *     the more. God-like does neither. The glue of the stroke stays the same: what is missing in one place is in another.
 *  2. The way through the air (`strand`). A step that is about as high as the bead or higher is not followed: the soft
 *     thread goes on from the edge and comes down further out, with air under it, and it climbs to a raised edge before it
 *     gets there. How far: a thread of melt that sags under its own weight over a length L for a time t comes down by
 *     sag^3 = 3 rho g L^4 t / (128 mu) (Trouton's tension; exp/glue-cross, docs/research/GLUE_SIM_CROSS.md), which for a
 *     hand at 22 mm/s gives 4.9 mm for a step of 3.3 mm and goes with the 0.6th power of the step.
 *  3. The warm glue settles (`settle`). The surface over a step is not a step: it levels out over about the bead's own
 *     width while the glue is warm. Only what the STEPS did to the surface levels out, so glue away from any edge keeps
 *     exactly the shape it has on a level card. It runs down over an edge and out over the paper until it stands no steeper
 *     than glue does on paper, and fills the corner under the edge. Glue goes from cell to cell: none is made or lost.
 */
import type { PressPiece } from '../hotPress';
import { markNumbers, recall } from './memo';
import { shapeAt, type PlacedShape } from './apply';
import { meetAt, TAN_CARD, type MeetOn } from './meet';
import type { PressedGroup } from './pressed';
import { pressOver, type PiecesOn } from './pressOver';
import { HOT_SIM_CELL, type StrokeJob, type StrokeShape } from './stroke';

/** Bump when a change here changes a shape. */
export const OVER_VERSION = 1;
/** Steps lower than this (mm) are no step: thin paper glued flat. */
const LEAST_STEP = 0.05;
/** Air under a piece from this much on (mm): it stands up from what is below it. */
const AIR = 0.25;

export interface OverStroke { pts: [number, number][]; widthMm: number; skill: number }
/** All in the group's own field: mm from its corner, which lies at ox, oy in the pieces' millimetres. */
export interface OverJob {
  over: true;
  /** One per stroke, in the same order. */
  parts: PlacedShape[];
  strokes: OverStroke[];
  pieces: PressPiece[];
  ox: number;
  oy: number;
  wMm: number;
  hMm: number;
  /** What the glue lies on, for glue whose foot goes by it (meet.ts MeetOn.foot). */
  paper?: MeetOn;
  /** Pieces that lie ON this glue (GlueLayer.laid.bridge): pressed onto it where it lies over the edges (pressOver.ts). */
  above?: PiecesOn;
}

/** The same before the strokes' shapes are there: their jobs, and where each path's own corner lies in the field (mm). */
export type OverAsk = Omit<OverJob, 'parts'> & { jobs: StrokeJob[]; at: [number, number][] };
export function overJob(ask: OverAsk, shapes: readonly StrokeShape[]): OverJob {
  const { jobs: _j, at, ...rest } = ask;
  return { ...rest, parts: shapes.map((shape, i) => ({ shape, x: at[i][0] + shape.x0, y: at[i][1] + shape.y0 })) };
}

/** Heights over the bare card (mm), per cell: the top of the glue, its underside, and the top of what lies there. */
export interface OverHeights { w: number; h: number; cell: number; top: Float32Array; base: Float32Array; ground: Float32Array }

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** The rows of a grid these rings can have a cell in (with one to spare): from, to; to < from when none. */
function rowsOf(rings: PressPiece['rings'], x0: number, y0: number, w: number, h: number, cell: number): [number, number] {
  let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
  for (const r of rings) for (const [x, y] of r) { if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y; }
  if (bx < x0 - cell || ax > x0 + (w + 1) * cell) return [0, -1];
  return [Math.max(0, Math.floor((ay - y0) / cell) - 1), Math.min(h - 1, Math.ceil((by - y0) / cell) + 1)];
}

/** Cells inside the rings (even-odd), by rows. */
function fill(rings: PressPiece['rings'], x0: number, y0: number, w: number, h: number, cell: number, put: (k: number) => void, rows = rowsOf(rings, x0, y0, w, h, cell)): void {
  const xs: number[] = [];
  for (let j = rows[0]; j <= rows[1]; j++) {
    const y = y0 + (j + 0.5) * cell;
    xs.length = 0;
    for (const r of rings)
      for (let i = 0, p = r.length - 1; i < r.length; p = i++) {
        const [xa, ya] = r[p], [xb, yb] = r[i];
        if (ya > y !== yb > y) xs.push(xa + ((y - ya) * (xb - xa)) / (yb - ya));
      }
    xs.sort((a, b) => a - b);
    for (let s = 0; s + 1 < xs.length; s += 2) {
      const i0 = Math.max(0, Math.ceil((xs[s] - x0) / cell - 0.5)), i1 = Math.min(w - 1, Math.floor((xs[s + 1] - x0) / cell - 0.5));
      for (let i = i0; i <= i1; i++) put(j * w + i);
    }
  }
}

/**
 * The top of the card with its pieces (mm over the bare card), and which cells belong to a piece with air under it. A piece
 * that lies over the edge of another does not step down with it: it comes down over a few millimetres, as stiff paper does.
 */
export function groundOf(pieces: readonly PressPiece[], x0: number, y0: number, w: number, h: number, cell: number): { top: Float32Array; air: Uint8Array } {
  const top = new Float32Array(w * h), air = new Uint8Array(w * h);
  // (one mark and one height for all pieces, and only the piece's own rows are gone through: a crowded card has a hundred)
  const on = new Uint8Array(w * h), lies = new Float32Array(w * h);
  for (const p of pieces) {
    const rows = rowsOf(p.rings, x0, y0, w, h, cell);
    if (rows[1] < rows[0]) continue;
    let any = false;
    fill(p.rings, x0, y0, w, h, cell, (k) => { on[k] = 1; any = true; }, rows);
    if (!any) continue;
    const raise = p.raise ?? 0, thick = p.thick ?? p.mm ?? 0.3, fall = (raise > AIR ? 0.02 : 0.09) * cell;
    const from = rows[0] * w, to = (rows[1] + 1) * w;
    for (let k = from; k < to; k++) if (on[k]) lies[k] = top[k];
    for (let pass = 0; pass < 2; pass++)
      for (let n = from; n < to; n++) {
        const k = pass ? from + to - 1 - n : n;
        if (!on[k]) continue;
        const i = k % w, s = pass ? 1 : -1, row = k + s * w;
        if ((pass ? i < w - 1 : i > 0) && on[k + s]) lies[k] = Math.max(lies[k], lies[k + s] - fall);
        if (row >= 0 && row < on.length && on[row]) lies[k] = Math.max(lies[k], lies[row] - fall);
      }
    for (let k = from; k < to; k++) if (on[k]) { top[k] = lies[k] + raise + thick; air[k] = raise > AIR ? 1 : 0; on[k] = 0; }
  }
  return { top, air };
}

/** Does one of these strokes run over an edge? Looked at along the line and out to both sides of the bead. */
export function crossesEdge(strokes: readonly { pts: readonly (readonly [number, number])[]; widthMm: number }[], pieces: readonly PressPiece[]): boolean {
  if (!pieces.length) return false;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (const [x, y] of s.pts) { x0 = Math.min(x0, x - s.widthMm); y0 = Math.min(y0, y - s.widthMm); x1 = Math.max(x1, x + s.widthMm); y1 = Math.max(y1, y + s.widthMm); }
  const cell = 0.5, w = Math.max(2, Math.ceil((x1 - x0) / cell)), h = Math.max(2, Math.ceil((y1 - y0) / cell)), { top } = groundOf(pieces, x0, y0, w, h, cell);
  const at = (x: number, y: number): number => top[Math.max(0, Math.min(h - 1, Math.floor((y - y0) / cell))) * w + Math.max(0, Math.min(w - 1, Math.floor((x - x0) / cell)))];
  for (const s of strokes) {
    let was = NaN;
    const r = 0.45 * s.widthMm;
    const look = (x: number, y: number): boolean => {
      const here = at(x, y);
      for (let a = 0; a < 8; a++) if (Math.abs(at(x + r * Math.cos((a * Math.PI) / 4), y + r * Math.sin((a * Math.PI) / 4)) - here) > 2 * LEAST_STEP) return true;
      const step = was === was && Math.abs(here - was) > 2 * LEAST_STEP;
      was = here;
      return step;
    };
    for (let i = 0; i < s.pts.length; i++) {
      const [ax, ay] = s.pts[i], [bx, by] = s.pts[Math.min(i + 1, s.pts.length - 1)], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.5));
      for (let q = 0; q < n; q++) if (look(ax + ((bx - ax) * q) / n, ay + ((by - ay) * q) / n)) return true;
    }
  }
  return false;
}

/** Does one of these pieces lie on one of these strokes (its line, or the bead beside it)? */
export function underPieces(strokes: readonly { pts: readonly (readonly [number, number])[]; widthMm: number }[], pieces: readonly PressPiece[]): boolean {
  const inside = (rings: PressPiece['rings'], x: number, y: number): boolean => {
    let c = false;
    for (const r of rings) for (let i = 0, p = r.length - 1; i < r.length; p = i++) {
      const [xa, ya] = r[p], [xb, yb] = r[i];
      if (ya > y !== yb > y && x < xa + ((y - ya) * (xb - xa)) / (yb - ya)) c = !c;
    }
    return c;
  };
  for (const s of strokes) for (let i = 0; i < s.pts.length; i++) {
    const [ax, ay] = s.pts[i], [bx, by] = s.pts[Math.min(i + 1, s.pts.length - 1)], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay))), r = 0.6 * s.widthMm;
    for (let q = 0; q < n; q++) {
      const x = ax + ((bx - ax) * q) / n, y = ay + ((by - ay) * q) / n;
      for (const p of pieces) if (inside(p.rings, x, y) || inside(p.rings, x + r, y) || inside(p.rings, x - r, y) || inside(p.rings, x, y + r) || inside(p.rings, x, y - r)) return true;
    }
  }
  return false;
}

/** One of the heights at a point of the group's field (mm), between the cells. */
export function gridAt(o: OverHeights & { x: number; y: number }, a: Float32Array, x: number, y: number): number {
  const u = Math.max(0, Math.min(o.w - 1.001, (x - o.x) / o.cell - 0.5)), v = Math.max(0, Math.min(o.h - 1.001, (y - o.y) / o.cell - 0.5));
  const i = Math.floor(u), j = Math.floor(v), k = j * o.w + i, s = u - i, t = v - j;
  return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + o.w] * (1 - s) + a[k + o.w + 1] * s) * t;
}

/** An edge a lane of the bead runs over: where (mm along it), how high (mm, + up), and whether the high side has air under it. */
interface Edge { at: number; rise: number; air: boolean }
const DS = 0.25;

function edgesOf(g: Float32Array, air: Uint8Array): Edge[] {
  const out: Edge[] = [];
  for (let i = 1; i < g.length; i++) {
    const d = g[i] - g[i - 1];
    if (Math.abs(d) < LEAST_STEP) continue;
    const last = out[out.length - 1], here = (i - 0.5) * DS, up = d > 0;
    // (one edge caught between two samples is one edge)
    if (last && here - last.at < 0.6 && last.rise > 0 === up) { last.at = (last.at * last.rise + here * d) / (last.rise + d); last.rise += d; continue; }
    out.push({ at: here, rise: d, air: !!(up ? air[i] : air[i - 1]) });
  }
  return out;
}

/** How far (mm) a soft thread goes before it has come down by `drop` mm. */
export const landing = (drop: number): number => 4.9 * (drop / 3.3) ** 0.6;

/**
 * Does the bead leave this edge and hang (1), or cover the step (0)? `high`: the bead's own height (mm). Against a solid
 * wall (a thick piece, a pile) it holds on longer: it wets the side and runs down it.
 */
const hangs = (e: Edge, high: number): number => (Math.abs(e.rise) >= (e.air ? 0.85 : 1.4) * high ? 1 : 0);

/** How much glue the hand leaves along the line, by the edges (1 = as on a level card). */
function amounts(edges: readonly Edge[], n: number, high: number, skill: number): Float32Array {
  const k = new Float32Array(n).fill(1), clumsy = 1 - clamp01(skill), blind = clamp01(1 - 2.2 * skill), recover = 1.5 + 5 * clumsy;
  if (clumsy < 0.002) return k;
  for (const e of edges) {
    const size = Math.min(1, Math.abs(e.rise) / 1.5) * (0.35 + 0.65 * Math.min(1, clumsy * 2)), hung = hangs(e, high), land = hung * landing(Math.abs(e.rise));
    for (let i = 0; i < n; i++) {
      const d = (i + 0.5) * DS - e.at;
      if (d < -6 || d > 25) continue;
      if (e.rise > 0) k[i] *= (1 + size * (0.12 + 1.3 * blind) * Math.exp(-(((d + 1.6) / 1.3) ** 2))) * (1 - size * (0.18 + 0.27 * blind) * smooth(-0.6, 0.8, d) * Math.exp(-Math.max(0, d - 1.5) / recover));
      else k[i] *= (1 - size * (0.22 + 0.16 * hung + 0.2 * blind) * smooth(-1, 0.6, d) * (1 - smooth(land, land + 1.5, d))) * (1 + size * (0.16 + 0.12 * hung + 0.55 * blind) * Math.exp(-(((d - land - 1.8) / 1.5) ** 2)));
    }
  }
  return k;
}

/** Lays one stroke: nearest place on its path per cell, then its thickness there and the level it is carried at. */
function layStroke(o: OverStroke, part: PlacedShape, G: Float32Array, air: Uint8Array, w: number, h: number, cell: number, into: { thick: Float32Array; carry: Float32Array; hang: Float32Array }): void {
  const s = part.shape, n = w * h;
  // the path at equal steps, with its direction
  const px: number[] = [], py: number[] = [], raw = o.pts.length > 1 ? o.pts : [o.pts[0], [o.pts[0][0] + 0.01, o.pts[0][1]] as [number, number]];
  let left = 0;
  for (let i = 1; i < raw.length; i++) {
    const [ax, ay] = raw[i - 1], [bx, by] = raw[i], L = Math.hypot(bx - ax, by - ay);
    let q = left;
    for (; q < L; q += DS) { px.push(ax + ((bx - ax) * q) / L); py.push(ay + ((by - ay) * q) / L); }
    left = q - L;
  }
  if (!px.length) { px.push(raw[0][0]); py.push(raw[0][1]); }
  const m = px.length, ux = new Float32Array(m), uy = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const a = Math.max(0, i - 3), b = Math.min(m - 1, i + 3), dx = px[b] - px[a], dy = py[b] - py[a], l = Math.hypot(dx, dy);
    ux[i] = l > 1e-6 ? dx / l : 1; uy[i] = l > 1e-6 ? dy / l : 0;
  }
  const line = m > 8;
  // the bead's own height: the middle of what lies along the path
  const along: number[] = [];
  for (let i = 0; i < m; i++) along.push(shapeAt(s, px[i] - part.x, py[i] - part.y));
  const high = Math.max(0.3, along.slice().sort((a, b) => a - b)[Math.floor(m / 2)]);
  // lanes beside the line: each meets the edges where IT meets them (a slanted or a round edge)
  const reach = 0.75 * o.widthMm + 0.75, lanes = Math.max(3, 2 * Math.ceil(reach / 0.4) + 1), mid = (lanes - 1) / 2;
  const level = new Float32Array(lanes * m), hang = new Float32Array(lanes * m), round = new Float32Array(lanes * m), much = new Float32Array(m);
  const cellAt = (x: number, y: number): number => Math.max(0, Math.min(h - 1, Math.floor(y / cell))) * w + Math.max(0, Math.min(w - 1, Math.floor(x / cell)));
  let weights = 0;
  for (let q = 0; q < lanes; q++) {
    const off = ((q - mid) / mid) * reach, g = new Float32Array(m), a = new Uint8Array(m);
    for (let i = 0; i < m; i++) { const k = cellAt(px[i] - uy[i] * off, py[i] + ux[i] * off); g[i] = G[k]; a[i] = air[k]; }
    const edges = line ? edgesOf(g, a) : [], wide = Math.max(0, 1 - (off / (0.5 * o.widthMm)) ** 2);
    const k = amounts(edges, m, high, o.skill);
    for (let i = 0; i < m; i++) much[i] += wide * k[i];
    weights += wide;
    // the level the thread is carried at: the ground, and past a high edge the way down to it (or up to the next one)
    const D = g.slice();
    for (const e of edges) {
      if (!hangs(e, high)) continue;
      const H = Math.abs(e.rise), L = landing(H) * (e.rise > 0 ? 0.6 : 1), at = Math.round(e.at / DS), lift = e.rise > 0 ? g[Math.min(m - 1, at + 1)] : g[Math.max(0, at - 2)];
      for (let c = 0; c * DS < L; c++) {
        const i = e.rise > 0 ? at - 1 - c : at + c;
        if (i < 0 || i >= m) break;
        const u = ((c + 0.5) * DS) / L, v = lift - H * u * u * (3 - 2 * u);
        // (round below too once it is clear of the edge, not on it)
        if (v > D[i]) { D[i] = v; round[q * m + i] = smooth(0, 2, (c + 0.5) * DS); }
      }
    }
    for (let i = 0; i < m; i++) { level[q * m + i] = D[i]; hang[q * m + i] = Math.max(0, D[i] - g[i]); }
  }
  for (let i = 0; i < m; i++) much[i] /= Math.max(1e-6, weights);
  // (glue far out beside the line was not laid at one place of it: it goes by a stretch as long as it is far out, or a wide
  // blob is cut off straight across where a thin stretch ends)
  const sum = new Float32Array(m + 1);
  for (let i = 0; i < m; i++) sum[i + 1] = sum[i] + much[i];
  const muchAt = (i: number, off: number): number => {
    const r = Math.round((0.25 + 1.2 * Math.abs(off)) / DS), a = Math.max(0, i - r), b = Math.min(m, i + r + 1);
    return (sum[b] - sum[a]) / (b - a);
  };
  // the nearest place on the path, per cell of the shape's box
  const best = new Float32Array(n).fill(1e9), S = new Int32Array(n), side = new Float32Array(n), far = 1.2 * o.widthMm + 5;
  for (let i = 0; i < m; i++) {
    const i0 = Math.max(0, Math.floor((px[i] - far) / cell)), i1 = Math.min(w - 1, Math.ceil((px[i] + far) / cell));
    const j0 = Math.max(0, Math.floor((py[i] - far) / cell)), j1 = Math.min(h - 1, Math.ceil((py[i] + far) / cell));
    for (let j = j0; j <= j1; j++) for (let c = i0; c <= i1; c++) {
      const x = (c + 0.5) * cell - px[i], y = (j + 0.5) * cell - py[i], d = x * x + y * y, k = j * w + c;
      if (d < best[k]) { best[k] = d; S[k] = i; side[k] = -x * uy[i] + y * ux[i]; }
    }
  }
  let was = 0, now = 0;
  const T = new Float32Array(n);
  for (let j = 0, k = 0; j < h; j++) for (let c = 0; c < w; c++, k++) {
    if (best[k] > far * far) continue;
    const x = (c + 0.5) * cell, y = (j + 0.5) * cell, i = S[k], f = Math.sqrt(muchAt(i, Math.max(Math.abs(side[k]), Math.sqrt(best[k]))));
    was += shapeAt(s, x - part.x, y - part.y);
    // (more or less glue per mm: wider and higher alike, the shape of the bead stays)
    const q = 1 / f - 1, v = f * shapeAt(s, x - uy[i] * side[k] * q - part.x, y + ux[i] * side[k] * q - part.y);
    now += T[k] = v;
  }
  const even = now > 0 ? was / now : 1;
  for (let k = 0; k < n; k++) {
    const t = T[k] * even;
    if (!(t > 0)) continue;
    const i = S[k], q = Math.max(0, Math.min(lanes - 1.001, (side[k] / reach) * mid + mid)), a = Math.floor(q), b = q - a;
    const lev = level[a * m + i] * (1 - b) + level[(a + 1) * m + i] * b, air0 = hang[a * m + i] * (1 - b) + hang[(a + 1) * m + i] * b, clear = round[a * m + i] * (1 - b) + round[(a + 1) * m + i] * b;
    let carry = G[k];
    // (never lower than what is there; and where the thread hangs it is round below as well as above)
    if (air0 > 0.02 && lev > G[k] + 0.02) {
      const free = clear * smooth(0.15, 1.1, lev - G[k]), tall = Math.max(t, high * Math.sqrt(much[i]));
      carry = Math.max(G[k], lev + free * (0.5 * (tall - t) - 0.2 * tall));
    }
    into.hang[k] = Math.max(into.hang[k], carry - G[k]);
    // (two strokes in one place: as two beads that cross, apply.ts shapesAt)
    into.thick[k] = Math.cbrt(into.thick[k] ** 3 + t ** 3);
    into.carry[k] = Math.max(into.carry[k], carry);
  }
}

/** In the corner under a cut edge warm glue is drawn along: it lies this much flatter there (tangent), up to this far from the side (mm). */
const CORNER_TAN = 0.42, CORNER_MM = 0.45;
/**
 * For glue whose foot goes by its paper: per cell how steep it stands there (tangent), and how high the cut side beside the cell
 * is (mm; 0: no corner). A step of a few tenths fills to its upper edge, a high one no more than half a millimetre up.
 */
function footOf(paper: MeetOn, G: Float32Array, ox: number, oy: number, w: number, h: number, cell: number): { tan: Float32Array; corner: Float32Array } {
  const tan = new Float32Array(w * h), corner = new Float32Array(w * h), R = Math.max(1, Math.round(CORNER_MM / cell));
  // (which paper: asked once per 2 x 2 cells)
  for (let j = 0; j < h; j += 2) for (let i = 0; i < w; i += 2) {
    const v = (1.2 * meetAt(paper, ox + (i + 1) * cell, oy + (j + 1) * cell).tan) / TAN_CARD;
    for (let b = j; b < Math.min(h, j + 2); b++) for (let a = i; a < Math.min(w, i + 2); a++) tan[b * w + a] = v;
  }
  for (let j = R; j < h - R; j++) for (let i = R; i < w - R; i++) {
    const k = j * w + i;
    let up = 0;
    for (let r = 1; r <= R && !(up > 0); r++) up = Math.max(G[k - r], G[k + r], G[k - r * w], G[k + r * w]) - G[k];
    if (up > 2 * LEAST_STEP) corner[k] = Math.min(up, 0.5) * meetAt(paper, ox + (i + 0.5) * cell, oy + (j + 0.5) * cell).soak;
  }
  return { tan, corner };
}

/** The surface levels out over the steps while the glue is warm, and the glue runs out where it would stand too steep. */
function settle(T0: Float32Array, base: Float32Array, G: Float32Array, hang: Float32Array, w: number, h: number, cell: number, foot?: ReturnType<typeof footOf>): Float32Array {
  const n = w * h, T = T0.slice(), REACH = 2.6, D = 0.2, rounds = Math.round((REACH * REACH) / (D * cell * cell)), TAN = 1.2;
  // cells within reach of a step under the glue: nothing else can change
  // (through the glue, and up to 1.5 mm out over the paper beside it)
  const SIDES = [1, -1, w, -w], inner = (k: number): boolean => { const i = k % w; return i > 0 && i < w - 2 && k >= w && k < n - 2 * w; };
  const far = new Int16Array(n).fill(-1), dry = new Uint8Array(n), OUT = Math.ceil(1.5 / cell), ALL = Math.ceil((3.2 * REACH) / cell);
  let ring: number[] = [];
  const list: number[] = [];
  for (let k = 0; k < n; k++) if (T0[k] > 0 && inner(k) && SIDES.some((q) => Math.abs(base[k] - base[k + q]) > 0.02)) { far[k] = 0; ring.push(k); }
  if (!ring.length) return T;
  for (let r = 1; ring.length; r++) {
    const next: number[] = [];
    for (const k of ring) {
      list.push(k);
      if (r > ALL) continue;
      for (const q of SIDES) {
        const m = k + q;
        if (far[m] >= 0 || !inner(m)) continue;
        const out = T0[m] > 0 ? 0 : dry[k] + 1;
        if (out > OUT) continue;
        far[m] = r; dry[m] = out; next.push(m);
      }
    }
    ring = next;
  }
  list.sort((a, b) => a - b);
  // the level the glue is carried at (what the steps make of the surface): this is what evens out
  const R = new Float32Array(n), dT = new Float32Array(n);
  for (let k = 0; k < n; k++) R[k] = T0[k] > 0 ? base[k] : G[k];
  const free = (k: number): boolean => hang[k] < 0.06;
  // Cells that pass glue to one another are one group; no glue goes from one group to another, so each is worked out by
  // itself (the same numbers as all together), and one that is as it was before is not worked out again (memo.ts).
  const head = new Int32Array(n);
  for (let k = 0; k < n; k++) head[k] = k;
  const of = (k: number): number => { while (head[k] !== k) k = head[k] = head[head[k]]; return k; };
  for (const k of list) for (const q of [k + 1, k + w]) head[of(q)] = of(k);
  const groups = new Map<number, number[]>();
  for (const k of list) { const h = of(k), g = groups.get(h); if (g) g.push(k); else groups.set(h, [k]); }
  const level = (cells: readonly number[], touched: readonly number[]): void => { for (let r = 0; r < rounds; r++) {
    for (const k of cells) for (let two = 0; two < 2; two++) {
      const q = two ? k + w : k + 1, tk = T[k], tq = T[q];
      if ((tk <= 0 && tq <= 0) || !free(k) || !free(q)) continue;
      const sk = (tk > 0 ? base[k] : G[k]) + tk, sq = (tq > 0 ? base[q] : G[q]) + tq;
      let go = 0;
      if (tk > 0 && tq > 0) {
        const thin = (tk + tq) / 2.2, much = Math.min(1, thin * thin * thin);
        go = D * much * (R[k] - R[q]);
      }
      // (steeper than glue stands on paper, and steeper than it was laid: it runs down)
      // (and along the corner under a cut edge it is drawn out into a thin tongue)
      const lean = !foot ? TAN : foot.corner[k] > 0 && foot.corner[q] > 0 && Math.max(tk, tq) < 1.25 * foot.corner[k] ? CORNER_TAN : 0.5 * (foot.tan[k] + foot.tan[q]);
      const down = sk - sq, may = Math.max(lean * cell, down > 0 ? T0[k] - T0[q] : T0[q] - T0[k]);
      if (Math.abs(down) > may) go += Math.sign(down) * 0.18 * (Math.abs(down) - may);
      if (go > 0) go = Math.min(go, 0.2 * tk); else go = -Math.min(-go, 0.2 * tq);
      if (go) { dT[k] -= go; dT[q] += go; }
    }
    for (const k of touched) if (dT[k]) { T[k] += dT[k]; R[k] += dT[k]; dT[k] = 0; }
  } };
  for (const cells of groups.values()) {
    const touched = [...new Set(cells.flatMap((k) => [k, k + 1, k + w]))];
    const after = recall(() => {
      // (all the group is worked out from: its cells, and of those they touch every number that is read)
      const m = touched.length, in1 = new Float32Array(6 * m);
      for (let i = 0; i < m; i++) { const k = touched[i]; in1.set([T0[k], base[k], G[k], hang[k], foot ? foot.corner[k] : 0, foot ? foot.tan[k] : 0], 6 * i); }
      return `level|${markNumbers(w, cell, rounds, foot ? 1 : 0, Int32Array.from(cells), Int32Array.from(touched), in1)}`;
    }, () => {
      level(cells, touched);
      return Float32Array.from(touched, (k) => T[k]);
    });
    for (let i = 0; i < touched.length; i++) T[touched[i]] = after[i];
  }
  return T;
}

/** The strokes of a layer over the pieces under them: one shape (its thickness per cell) with the heights it lies at. */
export function overGroup(job: OverJob): PressedGroup {
  const cell = HOT_SIM_CELL, w = Math.ceil(job.wMm / cell), h = Math.ceil(job.hMm / cell), n = w * h, a = cell * cell;
  const { top: G, air } = groundOf(job.pieces, job.ox, job.oy, w, h, cell);
  const into = { thick: new Float32Array(n), carry: G.slice(), hang: new Float32Array(n) };
  job.strokes.forEach((o, i) => layStroke(o, job.parts[i], G, air, w, h, cell, into));
  let volumeIn = 0, volumeOut = 0;
  for (let k = 0; k < n; k++) volumeIn += into.thick[k];
  const height = settle(into.thick, into.carry, G, into.hang, w, h, cell, job.paper && footOf(job.paper, G, job.ox, job.oy, w, h, cell)), base = into.carry, top = new Float32Array(n);
  for (let k = 0; k < n; k++) if (!(height[k] > 0)) base[k] = G[k];
  const { parts } = job;
  // (pieces laid on it)
  const pressed = job.above && pressOver(w, h, cell, job.ox, job.oy, height, base, G, job.above, job.paper);
  for (let k = 0; k < n; k++) { volumeOut += height[k]; top[k] = base[k] + height[k]; }
  /** A bubble or a thread under a piece is under paper. */
  const open = (x: number, y: number): boolean => { const i = Math.floor(x / cell), j = Math.floor(y / cell); return !pressed || i < 0 || j < 0 || i >= w || j >= h || !pressed.under.mask[j * w + i]; };
  const shape: StrokeShape = {
    w, h, cell, x0: 0, y0: 0, height,
    strands: parts.flatMap((p) => p.shape.strands.map((s) => ({ pts: s.pts.map(([x, y, z, r]) => [x + p.x, y + p.y, z, r] as [number, number, number, number]) }))).filter((s) => s.pts.every(([x, y]) => open(x, y))),
    bubbles: parts.flatMap((p) => p.shape.bubbles.map(([x, y, z, r]) => [x + p.x, y + p.y, z, r])).filter(([x, y]) => open(x, y)),
    by: parts.every((p) => p.shape.by === 'slow') ? 'slow' : 'quick',
  };
  return { part: { shape, x: 0, y: 0 }, over: { w, h, cell, top, base, ground: G }, under: pressed?.under ?? { w, h, cell, mask: new Uint8Array(0), gap: new Float32Array(0) }, rests: pressed?.rests ?? [], volumeIn: volumeIn * a, volumeOut: volumeOut * a, onTop: 0, spared: pressed?.spared ?? 0, joined: 0 };
}
