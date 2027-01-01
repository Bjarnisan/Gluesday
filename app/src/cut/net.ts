/**
 * The safety net under every cutting tool: whatever a tool does, each point of the cut is a real number and lies no further from the line the
 * hand meant to cut than the worst slip of that tool at that level. A point that does not is put on that line. This never happens in a sound
 * tool, so it is counted, and the tests fail on it: it protects the app from a fault, it is no way to shape a cut.
 */
import type { CutResult } from '../build/types';
import type { CutToolId, Vec2 } from '../model/types';
import type { Ring } from '../geometry/polygon';

export const netCaught = { cuts: 0, points: 0, last: '' };

type Rings = readonly (readonly Vec2[])[];

/** The nearest place on some rings, found through a grid. Units as the rings. */
export class NearestOn {
  private readonly cells = new Map<number, number[]>();
  private readonly seg: Float64Array;
  private readonly x0: number;
  private readonly y0: number;
  private readonly w: number;
  private readonly h: number;
  readonly count: number;

  constructor(private readonly rings: Rings, private readonly cell: number) {
    let n = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rings) for (const p of r) { n++; x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    this.count = n;
    this.x0 = x0;
    this.y0 = y0;
    this.w = Math.max(1, Math.floor((x1 - x0) / cell) + 1);
    this.h = Math.max(1, Math.floor((y1 - y0) / cell) + 1);
    this.seg = new Float64Array(4 * n);
    let s = 0;
    for (const r of rings)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++, s++) {
        this.seg.set([r[j][0], r[j][1], r[i][0], r[i][1]], 4 * s);
        // every cell the segment passes, by steps of half a cell and their neighbours' own share of the search below
        const steps = Math.ceil((2 * Math.hypot(r[i][0] - r[j][0], r[i][1] - r[j][1])) / cell) || 1;
        let last = -1;
        for (let k = 0; k <= steps; k++) {
          const key = this.key(this.col(r[j][0] + ((r[i][0] - r[j][0]) * k) / steps), this.row(r[j][1] + ((r[i][1] - r[j][1]) * k) / steps));
          if (key === last) continue;
          last = key;
          const c = this.cells.get(key);
          if (c) c.push(s);
          else this.cells.set(key, [s]);
        }
      }
  }
  private col(x: number): number { return Math.min(this.w - 1, Math.max(0, Math.floor((x - this.x0) / this.cell))); }
  private row(y: number): number { return Math.min(this.h - 1, Math.max(0, Math.floor((y - this.y0) / this.cell))); }
  private key(c: number, r: number): number { return r * this.w + c; }

  /** [x, y, distance]; exact. */
  at(x: number, y: number): [number, number, number] {
    const c0 = this.col(x), r0 = this.row(y), out: [number, number, number] = [x, y, Infinity];
    // (a point outside the grid starts from the nearest cell: what is k cells away from that one is at least that far from the point)
    for (let k = 0; k <= Math.max(this.w, this.h); k++) {
      for (let r = r0 - k; r <= r0 + k; r++) {
        if (r < 0 || r >= this.h) continue;
        const edge = r === r0 - k || r === r0 + k;
        for (let c = c0 - k; c <= c0 + k; c += edge || k === 0 ? 1 : 2 * k) {
          if (c < 0 || c >= this.w) continue;
          for (const s of this.cells.get(this.key(c, r)) ?? []) {
            const ax = this.seg[4 * s], ay = this.seg[4 * s + 1], dx = this.seg[4 * s + 2] - ax, dy = this.seg[4 * s + 3] - ay;
            const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
            const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
            if (d < out[2]) { out[0] = ax + t * dx; out[1] = ay + t * dy; out[2] = d; }
          }
        }
      }
      // (a segment may miss a cell it only nicks: one cell more than strictly needed)
      if (out[2] <= (k - 1) * this.cell) break;
    }
    return out;
  }

  /**
   * Whether the nearest place is surely no further than `limit`: any piece of the rings that is, near by, says so, and it need not be the
   * nearest. `false`: not known, ask at(). (Both rounds of cells looked at here are always looked at by at(), so what is found here it finds as
   * well, or something nearer; the hair's breadth taken off the limit is for the rounding of the two ways to work out a distance.)
   */
  surelyWithin(x: number, y: number, limit: number): boolean {
    const c0 = this.col(x), r0 = this.row(y), seg = this.seg, most = limit * limit * (1 - 1e-9);
    for (let k = 0; k <= 1; k++)
      for (let r = Math.max(0, r0 - k); r <= r0 + k && r < this.h; r++)
        for (let c = Math.max(0, c0 - k); c <= c0 + k && c < this.w; c++) {
          if (k && r === r0 && c === c0) continue;
          const there = this.cells.get(this.key(c, r));
          if (!there) continue;
          for (let i = 0; i < there.length; i++) {
            const s = 4 * there[i], ax = seg[s], ay = seg[s + 1], dx = seg[s + 2] - ax, dy = seg[s + 3] - ay;
            const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), ex = x - ax - t * dx, ey = y - ay - t * dy;
            if (ex * ex + ey * ey <= most) return true;
          }
        }
    return false;
  }

  inside(x: number, y: number): boolean {
    let ins = false;
    for (const r of this.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < r[j][0] + ((y - r[j][1]) / (r[i][1] - r[j][1])) * (r[i][0] - r[j][0])) ins = !ins;
    return ins;
  }
}

/**
 * The furthest a tool may get from the wanted line, mm, at Daycare, Kindergarten, Weekend crafter, Master paper artist and God-like, however rough:
 * the most seen in a crowd of cuts up to 40 cm (8,000 with scissors: 25, 14, 4.6, 3.3 and 0.4 mm; 8,000 with the other tools; a torn trunk of 40 cm got 23 mm out) with room to
 * spare. Folding goes straight across a bend, so it may be far off the line without a fault.
 */
const WORST_MM: Record<CutToolId, readonly number[]> = {
  scissors: [33, 19, 7, 5, 1],
  knife: [16, 13, 4, 2, 1.5],
  torn: [30, 20, 14, 8, 3],
  burned: [6, 5, 4, 3, 2],
  folded: [115, 90, 20, 18, 16],
  pinking: [20, 18, 8, 7.5, 7],
  deckle: [18, 13, 6, 6, 6],
  laser: [6, 3, 1.5, 1, 1],
};
/** Round a sharp corner the line keeps its margin in an arc; a careful hand cuts on to the point, this many margins further at most. */
const POINT = 2;

export function worstMm(tool: CutToolId, ladder: number, marginMm = 0): number {
  const t = WORST_MM[tool] ?? WORST_MM.scissors;
  const x = Math.min(1, Math.max(0, ladder)) * 4, i = Math.min(3, Math.floor(x));
  return t[i] + (t[i + 1] - t[i]) * (x - i) + POINT * Math.abs(marginMm);
}

/** Fire and torn-out bits make holes of their own, anywhere in the paper. */
const HOLES_ANYWHERE: readonly CutToolId[] = ['burned', 'torn'];

export function safetyNet(res: CutResult, wanted: Rings, tool: CutToolId, ladder: number, marginMm: number, pxPerMm: number): void {
  const limit = worstMm(tool, ladder, marginMm) * pxPerMm, free = HOLES_ANYWHERE.includes(tool);
  const near = new NearestOn(wanted, 3 * pxPerMm);
  if (!near.count) return;
  let caught = 0;
  const hold = (rings: Ring[]): Ring[] =>
    rings.map((r) => {
      const before = caught;
      const out: Ring = [];
      for (const p of r) {
        if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) { caught++; continue; }
        if (near.surelyWithin(p[0], p[1], limit)) { out.push(p); continue; }
        const q = near.at(p[0], p[1]);
        if (q[2] <= limit || (free && near.inside(p[0], p[1]))) out.push(p);
        else { caught++; out.push([q[0], q[1]]); }
      }
      return caught === before ? r : out;
    }).filter((r) => r.length >= 3);
  const sound = (pts: readonly Vec2[]): boolean => pts.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && (near.surelyWithin(p[0], p[1], limit) || near.at(p[0], p[1])[2] <= limit || near.inside(p[0], p[1])));
  const had = res.rings.length;
  res.rings = hold(res.rings);
  if (had && !res.rings.length) res.rings = wanted.map((r) => r.map((p): Vec2 => [p[0], p[1]]));
  if (res.front) res.front = hold(res.front);
  const slits = res.slits.filter((s) => sound(s.points));
  caught += res.slits.length - slits.length;
  if (slits.length < res.slits.length) res.slits = slits;
  if (!caught) return;
  netCaught.cuts++;
  netCaught.points += caught;
  netCaught.last = `${tool} at ${ladder}: ${caught} points`;
}
