/**
 * Pieces pressed onto the hot glue of a layer: takes the group's shape as it was laid (whichever solver laid it: all that
 * is read is its thickness per cell), presses each piece on it in the order they were put down (./press.ts), and hands
 * back one shape for the whole group, with what the pressing did.
 */
import type { PressPiece } from '../hotPress';
import { shapesAt, type PlacedShape } from './apply';
import { gluedOn, meetAt, type MeetOn } from './meet';
import type { OverHeights } from './over';
import { pressPiece, type Pressed } from './press';
import { HOT_SIM_CELL, type StrokeShape } from './stroke';

/** Room (mm) round a piece that the press looks at: squeezed-out glue stays within it. */
const ROOM = 6;
/** Thinner than this (mm) free glue beside a pressed piece does not stay as a film. */
const THIN = 0.04;

/**
 * Section (mm2) of the roll a hand leaves along the edge where glue comes out from under a piece: Daycare lays what it
 * lays (no limit), Kindergarten about 2, Weekend crafter 0.6 (a roll 1 to 2 mm wide), Master 0.15, God-like 0.05.
 */
export function rollSection(skill: number): number {
  const T = [Infinity, 2, 0.6, 0.15, 0.05], q = Math.max(0, Math.min(1, skill)) * 4, i = Math.min(3, Math.floor(q));
  return i === 0 && q < 0.5 ? Infinity : T[Math.max(1, i)] + (T[i + 1] - T[Math.max(1, i)]) * (i === 0 ? 0 : q - i);
}

export interface PressedGroup {
  /** Kept glue of the slow shapes (cache.ts): its number, the same for the same glue however often it is unpacked. */
  mark?: number;
  part: PlacedShape;
  /** Glue laid over the edges of pieces (over.ts overGroup): the heights it lies at. Nothing is pressed then. */
  over?: OverHeights;
  /** The cells of the part's grid that lie under a pressed piece. */
  under: { w: number; h: number; cell: number; mask: Uint8Array; /** How high (mm over the ground) the piece's underside came to rest there; 0 where no piece lies or it has no glue. */ gap: Float32Array };
  /** Per piece that met glue: where it came to rest and the volumes (mm, mm3), in the order of `pieces`. */
  rests: (Pick<Pressed, 'plate' | 'gapLow' | 'gapHigh' | 'volumeIn' | 'volumeOut' | 'squeezed' | 'onTop' | 'force' | 'seconds'> & { x0: number; y0: number } | null)[];
  /** mm3 of the whole group before and after, and what lies on the pieces (not in `part`: it is on top of them). */
  volumeIn: number;
  volumeOut: number;
  onTop: number;
  /** mm3 of the drawn glue that the hand did not lay, because a piece was to be pressed there (in volumeIn, not in volumeOut). */
  spared: number;
  /** mm3 that filled the gaps between fronts that ran together (joinFronts). */
  joined: number;
}

/** Cells of a box that lie inside the rings (even-odd), by rows. */
function mask(rings: readonly (readonly (readonly [number, number])[])[], x0: number, y0: number, w: number, h: number, cell: number): Uint8Array {
  const m = new Uint8Array(w * h), xs: number[] = [];
  for (let j = 0; j < h; j++) {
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
      for (let i = i0; i <= i1; i++) m[j * w + i] = 1;
    }
  }
  return m;
}

/** Two fronts of glue nearer than this run together, mm. */
export const JOIN_MM = 0.5;
/** A cell with less glue than this is a gap, mm. */
const GAP_BELOW = 0.1;

/**
 * Two fronts of the same molten glue that come nearer than JOIN_MM run together (what was squeezed out from under a piece
 * and the roll beside it, say): the gap between them fills to a saddle of 0.8 times the lower front, and has no outline
 * any more. The glue for it comes from all the glue that lies free, each cell giving its share: the volume stays.
 * `covered`: cells under a piece. They are no front, and nothing changes under a piece or in the cells right beside one:
 * only a gap between two fronts of free glue fills. Changes `height`.
 */
export function joinFronts(height: Float32Array, w: number, h: number, cell: number, covered: Uint8Array): number {
  const reach = Math.max(1, Math.round(JOIN_MM / cell)), DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]], LOW = 0.05;
  const to = new Float32Array(w * h);
  let any = false;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      // (only where there is next to no glue, less than the outline's own 0.09 mm: a valley in the glue is no gap)
      if (covered[k] || height[k] >= GAP_BELOW) continue;
      // (and not right at a piece's side: the line where the glue meets the paper stays as the press left it)
      if (i > 0 && j > 0 && i < w - 1 && j < h - 1 && (covered[k - 1] || covered[k + 1] || covered[k - w] || covered[k + w] || covered[k - w - 1] || covered[k - w + 1] || covered[k + w - 1] || covered[k + w + 1])) continue;
      let best = 0;
      for (const [di, dj] of DIRS) {
        // (the nearest glue higher than this cell on each side, and how far it is)
        const side = (s: number): [number, number] => {
          for (let q = 1; q <= reach; q++) {
            const x = i + s * q * di, y = j + s * q * dj;
            if (x < 0 || y < 0 || x >= w || y >= h) break;
            const v = height[y * w + x];
            // (a piece's edge is no front: the strip of glue along the paper's side stays as the press left it)
            if (covered[y * w + x]) break;
            if (v > LOW && v > height[k]) return [v, q];
          }
          return [0, 0];
        };
        const [a, qa] = side(1), [b, qb] = side(-1);
        if (!a || !b || qa + qb > reach + 1) continue;
        best = Math.max(best, 0.8 * Math.min(a, b));
      }
      if (best > height[k]) { to[k] = best; any = true; }
    }
  if (!any) return 0;
  // (the saddle is a liquid's surface: evened out along itself, so a slanted edge leaves no step per cell)
  for (let pass = 0; pass < 3; pass++) {
    const was = Float32Array.from(to);
    for (let j = 1; j < h - 1; j++)
      for (let i = 1; i < w - 1; i++) {
        const k = j * w + i;
        if (!(was[k] > 0)) continue;
        let sum = 0, count = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const v = was[k + dj * w + di];
          if (v > 0) { sum += v; count++; }
        }
        to[k] = Math.max(height[k], sum / count);
      }
  }
  let added = 0, free = 0;
  for (let k = 0; k < to.length; k++) { if (to[k] > 0) added += to[k] - height[k]; else if (!covered[k]) free += height[k]; }
  if (!(free > added * 2)) return 0;
  const f = 1 - added / free;
  for (let k = 0; k < to.length; k++) { if (to[k] > 0) height[k] = to[k]; else if (!covered[k]) height[k] *= f; }
  return added * cell * cell;
}

/**
 * `parts` lie in a field of `wMm` x `hMm` whose corner is at `ox, oy` in the rings' millimetres. `paper`: what the glue lies
 * on, for glue whose foot goes by it (MeetOn.foot): what is squeezed out ends there as glue does on that paper.
 */
export function pressGroup(parts: readonly PlacedShape[], pieces: readonly PressPiece[], ox: number, oy: number, wMm: number, hMm: number, skill: number, seed: number, join = false, paper?: MeetOn): PressedGroup {
  const cell = HOT_SIM_CELL, w = Math.ceil(wMm / cell), h = Math.ceil(hMm / cell), n = w * h;
  const height = new Float32Array(n);
  let volumeIn = 0;
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) volumeIn += height[k] = shapesAt(parts, (i + 0.5) * cell, (j + 0.5) * cell);
  let onTop = 0, spared = 0;
  /** Cells under any piece: a bubble or the root of a thread there is under paper. */
  const covered = new Uint8Array(n), gap = new Float32Array(n);
  const free = (x: number, y: number): boolean => { const i = Math.floor(x / cell), j = Math.floor(y / cell); return i < 0 || j < 0 || i >= w || j >= h || !covered[j * w + i]; };
  const rests = pieces.map((piece, at): PressedGroup['rests'][number] => {
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const r of piece.rings) for (const [x, y] of r) { bx0 = Math.min(bx0, x - ox); by0 = Math.min(by0, y - oy); bx1 = Math.max(bx1, x - ox); by1 = Math.max(by1, y - oy); }
    const i0 = Math.max(0, Math.floor((bx0 - ROOM) / cell)), j0 = Math.max(0, Math.floor((by0 - ROOM) / cell));
    const i1 = Math.min(w, Math.ceil((bx1 + ROOM) / cell)), j1 = Math.min(h, Math.ceil((by1 + ROOM) / cell));
    const cw = i1 - i0, ch = j1 - j0;
    if (cw < 2 || ch < 2) return null;
    const under = mask(piece.rings, ox + i0 * cell, oy + j0 * cell, cw, ch, cell), thick = new Float32Array(cw * ch);
    // (a piece that lies partly on one pressed before it is carried by that one: it is not pressed into the glue, and the
    // roll it crosses stays as it is and carries it too)
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) if (under[j * cw + i] && covered[(j0 + j) * w + i0 + i]) return null;
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) if (under[j * cw + i]) covered[(j0 + j) * w + i0 + i] = 1;
    let any = false;
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { const v = (thick[j * cw + i] = height[(j0 + j) * w + i0 + i]); if (v > 0 && under[j * cw + i]) any = true; }
    if (!any) return null;
    const opt = { paperMm: piece.mm ?? 0.3, pressing: piece.pressing, skill, seed: seed + 31 * at, ...(paper?.foot ? { on: gluedOn(meetAt(paper, ox + (bx0 + bx1) / 2, oy + (by0 + by1) / 2)), ...(piece.meet ? { piece: gluedOn(piece.meet) } : {}) } : {}) };
    let r = pressPiece(cw, ch, cell, thick, under, opt);
    // A hand that knows a piece is coming lays less under it: about what fills the gap and leaves a roll of ROLL_MM2 along
    // the edge where it comes out. The stroke is the owner's; the amount under the piece is the hand's.
    const want = rollSection(skill);
    if (Number.isFinite(want)) {
      // (judged at the fattest place of the roll, not on the average along the edge: one lake beside a dry stretch is too
      // much glue just as well. A roll that leans on the paper's side has a section of about 0.8 times its height squared.)
      let high = 0;
      for (let j = 1; j < ch - 1; j++) for (let i = 1; i < cw - 1; i++) {
        const k = j * cw + i;
        if (!under[k] && r.thick[k] > high && (under[k - 1] || under[k + 1] || under[k - cw] || under[k + cw])) high = r.thick[k];
      }
      // (and by how far it ran out from the edge: a low wide pool is too much as well. A roll is about twice as wide as high.)
      const ringOf = new Uint8Array(cw * ch);
      let wide = 0;
      for (let ring = 1; ring <= 20; ring++)
        for (let j = 1; j < ch - 1; j++) for (let i = 1; i < cw - 1; i++) {
          const k = j * cw + i;
          if (under[k] || ringOf[k]) continue;
          const by = (m: number): boolean => (ring === 1 ? !!under[m] : ringOf[m] === ring - 1);
          if (!(by(k - 1) || by(k + 1) || by(k - cw) || by(k + cw))) continue;
          ringOf[k] = ring;
          if (r.thick[k] > thick[k] + 0.02) wide = ring * cell;
        }
      const highWant = Math.sqrt(want / 0.8), target = r.squeezed * Math.min(1, (highWant / Math.max(high, 1e-3)) ** 2, ((2 * highWant) / Math.max(wide, 1e-3)) ** 2);
      if (r.squeezed > 1.3 * target) {
        // (the share falls off over 1.5 mm beside the piece, so the bead that runs on from under it has no step)
        const share = new Float32Array(cw * ch);
        for (let k = 0; k < share.length; k++) share[k] = under[k];
        for (let ring = 0; ring < 6; ring++) {
          const was = Float32Array.from(share);
          for (let j = 1; j < ch - 1; j++) for (let i = 1; i < cw - 1; i++) {
            const k = j * cw + i;
            if (was[k] > 0) continue;
            const m = Math.max(was[k - 1], was[k + 1], was[k - cw], was[k + cw]);
            if (m > 0) share[k] = Math.max(0, m - 1 / 6);
          }
        }
        let laid = 0;
        for (let k = 0; k < share.length; k++) laid += thick[k] * share[k];
        laid *= cell * cell;
        const f = laid > 0 ? Math.max(0.2, Math.min(1, (laid - (r.squeezed - target)) / laid)) : 1;
        for (let k = 0; k < share.length; k++) { const less = thick[k] * share[k] * (1 - f); thick[k] -= less; spared += less * cell * cell; }
        r = pressPiece(cw, ch, cell, thick, under, opt);
      }
    }
    // (glue does not lie as a film of hundredths of a millimetre round what was squeezed out: it draws back into the roll)
    for (let pass = 0; pass < 3; pass++)
      for (let j = 1; j < ch - 1; j++) for (let i = 1; i < cw - 1; i++) {
        const k = j * cw + i, v = r.thick[k];
        if (under[k] || !(v > 0) || v >= THIN) continue;
        let to = -1, most = v;
        for (const m of [k - 1, k + 1, k - cw, k + cw]) if (!under[m] && r.thick[m] > most) { most = r.thick[m]; to = m; }
        if (to >= 0) { r.thick[to] += v; r.thick[k] = 0; }
      }
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) height[(j0 + j) * w + i0 + i] = r.thick[j * cw + i];
    onTop += r.onTop;
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) if (under[j * cw + i]) gap[(j0 + j) * w + i0 + i] = Math.max(0, r.plate.z + r.plate.ax * ((i + 0.5) * cell - r.plate.cx) + r.plate.ay * ((j + 0.5) * cell - r.plate.cy));
    return { plate: r.plate, gapLow: r.gapLow, gapHigh: r.gapHigh, volumeIn: r.volumeIn, volumeOut: r.volumeOut, squeezed: r.squeezed, onTop: r.onTop, force: r.force, seconds: r.seconds, x0: i0 * cell, y0: j0 * cell };
  });
  const joined = join ? joinFronts(height, w, h, cell, covered) : 0;
  let volumeOut = 0;
  for (let k = 0; k < n; k++) volumeOut += height[k];
  const shape: StrokeShape = {
    w, h, cell, x0: 0, y0: 0, height,
    strands: parts.flatMap((p) => p.shape.strands.map((s) => ({ pts: s.pts.map(([x, y, z, r]) => [x + p.x, y + p.y, z, r] as [number, number, number, number]) }))).filter((s) => s.pts.every(([x, y]) => free(x, y))),
    bubbles: parts.flatMap((p) => p.shape.bubbles.map(([x, y, z, r]) => [x + p.x, y + p.y, z, r])).filter(([x, y]) => free(x, y)),
    by: parts.every((p) => p.shape.by === 'slow') ? 'slow' : 'quick',
  };
  const a = cell * cell;
  return { part: { shape, x: 0, y: 0 }, under: { w, h, cell, mask: covered, gap }, rests, volumeIn: volumeIn * a, volumeOut: volumeOut * a + onTop, onTop, spared, joined };
}
