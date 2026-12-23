/**
 * Pieces pressed onto the hot glue of a layer: takes the group's shape as it was laid (whichever solver laid it: all that
 * is read is its thickness per cell), presses each piece on it in the order they were put down (./press.ts), and hands
 * back one shape for the whole group, with what the pressing did.
 */
import type { PressPiece } from '../hotPress';
import { shapesAt, type PlacedShape } from './apply';
import { pressPiece, type Pressed } from './press';
import { HOT_SIM_CELL, type StrokeShape } from './stroke';

/** Room (mm) round a piece that the press looks at: squeezed-out glue stays within it. */
const ROOM = 6;
/** Thinner than this (mm) free glue beside a pressed piece does not stay as a film. */
const THIN = 0.04;

export interface PressedGroup {
  part: PlacedShape;
  /** The cells of the part's grid that lie under a pressed piece. */
  under: { w: number; h: number; cell: number; mask: Uint8Array };
  /** Per piece that met glue: where it came to rest and the volumes (mm, mm3), in the order of `pieces`. */
  rests: (Pick<Pressed, 'plate' | 'gapLow' | 'gapHigh' | 'volumeIn' | 'volumeOut' | 'squeezed' | 'onTop' | 'force' | 'seconds'> & { x0: number; y0: number } | null)[];
  /** mm3 of the whole group before and after, and what lies on the pieces (not in `part`: it is on top of them). */
  volumeIn: number;
  volumeOut: number;
  onTop: number;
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

/**
 * `parts` lie in a field of `wMm` x `hMm` whose corner is at `ox, oy` in the rings' millimetres.
 */
export function pressGroup(parts: readonly PlacedShape[], pieces: readonly PressPiece[], ox: number, oy: number, wMm: number, hMm: number, skill: number, seed: number): PressedGroup {
  const cell = HOT_SIM_CELL, w = Math.ceil(wMm / cell), h = Math.ceil(hMm / cell), n = w * h;
  const height = new Float32Array(n);
  let volumeIn = 0;
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) volumeIn += height[k] = shapesAt(parts, (i + 0.5) * cell, (j + 0.5) * cell);
  let onTop = 0;
  /** Cells under any piece: a bubble or the root of a thread there is under paper. */
  const covered = new Uint8Array(n);
  const free = (x: number, y: number): boolean => { const i = Math.floor(x / cell), j = Math.floor(y / cell); return i < 0 || j < 0 || i >= w || j >= h || !covered[j * w + i]; };
  const rests = pieces.map((piece, at): PressedGroup['rests'][number] => {
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const r of piece.rings) for (const [x, y] of r) { bx0 = Math.min(bx0, x - ox); by0 = Math.min(by0, y - oy); bx1 = Math.max(bx1, x - ox); by1 = Math.max(by1, y - oy); }
    const i0 = Math.max(0, Math.floor((bx0 - ROOM) / cell)), j0 = Math.max(0, Math.floor((by0 - ROOM) / cell));
    const i1 = Math.min(w, Math.ceil((bx1 + ROOM) / cell)), j1 = Math.min(h, Math.ceil((by1 + ROOM) / cell));
    const cw = i1 - i0, ch = j1 - j0;
    if (cw < 2 || ch < 2) return null;
    const under = mask(piece.rings, ox + i0 * cell, oy + j0 * cell, cw, ch, cell), thick = new Float32Array(cw * ch);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) if (under[j * cw + i]) covered[(j0 + j) * w + i0 + i] = 1;
    let any = false;
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { const v = (thick[j * cw + i] = height[(j0 + j) * w + i0 + i]); if (v > 0 && under[j * cw + i]) any = true; }
    if (!any) return null;
    const r = pressPiece(cw, ch, cell, thick, under, { paperMm: piece.mm ?? 0.3, pressing: piece.pressing, skill, seed: seed + 31 * at });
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
    return { plate: r.plate, gapLow: r.gapLow, gapHigh: r.gapHigh, volumeIn: r.volumeIn, volumeOut: r.volumeOut, squeezed: r.squeezed, onTop: r.onTop, force: r.force, seconds: r.seconds, x0: i0 * cell, y0: j0 * cell };
  });
  let volumeOut = 0;
  for (let k = 0; k < n; k++) volumeOut += height[k];
  const shape: StrokeShape = {
    w, h, cell, x0: 0, y0: 0, height,
    strands: parts.flatMap((p) => p.shape.strands.map((s) => ({ pts: s.pts.map(([x, y, z, r]) => [x + p.x, y + p.y, z, r] as [number, number, number, number]) }))).filter((s) => s.pts.every(([x, y]) => free(x, y))),
    bubbles: parts.flatMap((p) => p.shape.bubbles.map(([x, y, z, r]) => [x + p.x, y + p.y, z, r])).filter(([x, y]) => free(x, y)),
    by: parts.every((p) => p.shape.by === 'slow') ? 'slow' : 'quick',
  };
  const a = cell * cell;
  return { part: { shape, x: 0, y: 0 }, under: { w, h, cell, mask: covered }, rests, volumeIn: volumeIn * a, volumeOut: volumeOut * a + onTop, onTop };
}
