/**
 * Where a piece tears on its way off (tear.ts says whether). Worked out in the piece's own frame (not turned, not mirrored),
 * so that the animation on the card and the scrap on the desk get the very same shape.
 */
import { rasterizeCoverage, rdp } from '../geometry';
import { hashSeed, mulberry32 } from '../util/random';
import type { PaperFx } from './paperFx';
import { biteAt, ripToShare, ringBounds } from './rip';
import type { Corner, Pt } from './types';

/** A corner of the card's view as a corner of the piece's own frame. */
export const ownCorner = (corner: Corner, flipX: boolean): Corner => (flipX ? ([1, 0, 3, 2] as const)[corner] : corner);

export interface TornArgs {
  /** In the piece's own frame, mm. */
  rings: readonly (readonly Pt[])[];
  /** The corner it is pulled by, own frame. */
  corner: Corner;
  /** A small rip takes this share off at the opposite corner; 0 = it tears in half. */
  bite: number;
  grainAngle: number;
  paper: PaperFx;
  seed: number;
}

/** Narrower than this is a wisp, mm. */
export const THIN_MM = 1;
/** A thin part smaller than this is only the raggedness of the edge, mm². */
const WISP_MM2 = 0.8;

/**
 * Is a bite sound: does it leave no new part of the piece (or of the bit) thinner than THIN_MM? Worked out on a grid round
 * the bite: what a disc of that width cannot reach is thin; thin spots the piece had already (a sharp tip) do not count.
 */
export function soundBites(rings: readonly (readonly Pt[])[]): (path: readonly Pt[]) => boolean {
  const whole = ringBounds(rings);
  return (path) => {
    // only near the bite can anything have become thinner
    const q = ringBounds([path]);
    const x0 = Math.max(whole.x0, q.x0) - 5, y0 = Math.max(whole.y0, q.y0) - 5;
    const wMm = Math.min(whole.x1, q.x1) + 5 - x0, hMm = Math.min(whole.y1, q.y1) + 5 - y0;
    if (wMm <= 0 || hMm <= 0) return true;
    const cell = Math.max(0.2, Math.max(wMm, hMm) / 220);
    const w = Math.ceil(wMm / cell), h = Math.ceil(hMm / cell);
    const local = (r: readonly Pt[]): Pt[] => r.map(([x, y]) => [(x - x0) / cell, (y - y0) / cell]);
    const r = Math.max(1, Math.round(THIN_MM / 2 / cell));
    /** How far the disc reaches to either side in the row `y` from its middle; it stands on all of them or is cut by the edge in one. */
    const side = Array.from({ length: 2 * r + 1 }, (_, k) => { let x = 0; while ((x + 1) ** 2 + (k - r) ** 2 <= r * r + 0.5 * r && x < r) x++; return x; });
    /** For each spot how many of the row up to it are on (one more a row, for the start). */
    const sums = (on: Uint8Array): Int32Array => {
      const s = new Int32Array((w + 1) * h);
      for (let y = 0, k = 0, i = 0; y < h; y++) {
        let n = 0;
        s[k++] = 0;
        for (let x = 0; x < w; x++) s[k++] = n += on[i++];
      }
      return s;
    };
    /** 1 where the paper is narrower than the disc. */
    const thin = (on: Uint8Array): Uint8Array => {
      // (row by row, by counting: the disc is laid on tens of thousands of spots)
      const stands = new Uint8Array(on.length), paper = sums(on);
      for (let y = r; y < h - r; y++)
        for (let x = r; x < w - r; x++) {
          if (!on[y * w + x]) continue;
          let k = 0;
          for (; k <= 2 * r; k++) {
            const row = (y + k - r) * (w + 1) + x, a = side[k];
            if (paper[row + a + 1] - paper[row - a] !== 2 * a + 1) break;
          }
          if (k > 2 * r) stands[y * w + x] = 1;
        }
      const at = sums(stands), left = new Uint8Array(on.length);
      for (let y = 0, i = 0; y < h; y++)
        for (let x = 0; x < w; x++, i++) {
          if (!on[i]) continue;
          let near = false;
          for (let k = Math.max(0, r - y); k <= 2 * r && y + k - r < h && !near; k++) {
            const row = (y + k - r) * (w + 1), a = side[k];
            near = at[row + Math.min(w, x + a + 1)] > at[row + Math.max(0, x - a)];
          }
          if (!near) left[i] = 1;
        }
      return left;
    };
    const paper = rasterizeCoverage(rings.map(local), w, h);
    const bite = rasterizeCoverage([local(path)], w, h);
    const before = thin(Uint8Array.from(paper, (v) => (v > 0.5 ? 1 : 0)));
    // the edge of the window is not an edge of the paper
    const m = Math.round(2.5 / cell);
    const inner = (i: number): boolean => i % w >= m && i % w < w - m && i >= m * w && i < (h - m) * w;
    for (const side of [0, 1]) {
      const left = thin(Uint8Array.from(paper, (v, i) => (v > 0.5 && (bite[i] > 0.5) === !!side ? 1 : 0)));
      const fresh = (i: number): boolean => !!left[i] && !before[i] && inner(i);
      // the largest patch of new thinness (the ragged edge itself makes only specks)
      const seen = new Uint8Array(left.length);
      for (let i = 0; i < left.length; i++) {
        if (seen[i] || !fresh(i)) continue;
        const stack = [i];
        seen[i] = 1;
        let n = 0;
        while (stack.length) {
          const j = stack.pop()!;
          n++;
          for (const k of [j - 1, j + 1, j - w, j + w, j - w - 1, j - w + 1, j + w - 1, j + w + 1])
            if (!seen[k] && fresh(k)) (seen[k] = 1), stack.push(k);
        }
        if (n * cell * cell > WISP_MM2) return false;
      }
    }
    return true;
  };
}

/** The torn edge, own frame. A bite is a closed ring; a tear in half runs right across the long side. */
export function tornPath(a: TornArgs): Pt[] {
  const seed = hashSeed(a.seed, 'torn', a.corner);
  const b = ringBounds(a.rings);
  const at = (k: Corner): Pt => [k === 0 || k === 3 ? b.x0 : b.x1, k < 2 ? b.y0 : b.y1];
  if (a.bite > 0) {
    // the far corner if it can be, else another corner or the middle of a side, else a smaller bite: what stays of the
    // piece (and the bit) must not hang by a wisp
    const far = ((a.corner + 2) % 4) as Corner;
    const mids: Pt[] = [[(b.x0 + b.x1) / 2, b.y0], [b.x1, (b.y0 + b.y1) / 2], [(b.x0 + b.x1) / 2, b.y1], [b.x0, (b.y0 + b.y1) / 2]];
    const places: Pt[] = [at(far), at(((far + 1) % 4) as Corner), at(((far + 3) % 4) as Corner), ...mids, at(a.corner)];
    // (cut outlines come with thousands of points; finding the place needs far fewer)
    const rings = a.rings.map((r) => (r.length > 60 ? (rdp(r as Pt[], 0.03) as Pt[]) : r));
    const sound = soundBites(rings);
    let first: Pt[] | null = null;
    for (const share of [a.bite, a.bite * 0.6]) {
      for (const p of places) {
        const path = biteAt({ rings, at: p, share, paper: a.paper, seed });
        first ??= path;
        if (sound(path)) return path;
      }
    }
    return first!; // (thin all over: nowhere is better)
  }
  // across the long side, starting at the end nearest the pulled corner
  const [x, y] = at(a.corner);
  const from: Pt = b.x1 - b.x0 >= b.y1 - b.y0 ? [x, (b.y0 + b.y1) / 2] : [(b.x0 + b.x1) / 2, y];
  return ripToShare({ rings: a.rings, from, share: 0.36 + 0.28 * mulberry32(seed)(), grainAngle: a.grainAngle, paper: a.paper, seed });
}
