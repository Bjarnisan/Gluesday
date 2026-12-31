/**
 * Where the drawn threads of a piece leave the glue (pieces.ts). A thread is drawn out of glue that is there, so its start is moved into the
 * rim of glue that came out from under the edge, or a dab of it, when some lies within NEAR_MM. Where none does, but the card is bare beside
 * the piece, the nozzle left a small drop there. One that would begin on top of the piece with nothing under it is left out. PURE; mm in the
 * piece's rect, as hotStringMap.ts.
 */
import type { BuiltPiece } from '../../build/types';
import { hashSeed, mulberry32 } from '../../util/random';
import { HOT_HEIGHT_MM, hotDecodeD } from '../hotGlueCodec';
import type { HotStringPath } from '../hotStringMap';

const NEAR_MM = 1.5, LOOK_MM = 0.2;
/** Glue a thread can come out of: so far inside its outline and so thick at least, mm; and so far outside the paper. */
const INSIDE_MM = 0.2, THICK_MM = 0.18, BESIDE_MM = 0.1;
/** Half as wide as a drop is, mm; how far it stays from the edge of the paper (a corner that stands up must not lift it), and how far on its way a thread may begin for that. */
const DROP_MM = [0.4, 0.75] as const, CLEAR_MM = 0.5, ON_MM = 4;

type Its = Pick<BuiltPiece, 'glue' | 'fields' | 'width' | 'height' | 'seed'>;

/** How far a place is from the edge of the paper, + under it; far outside where the piece has no picture. */
function underPaper(p: Its, ppm: number, x: number, y: number): number {
  const i = Math.floor(x * ppm), j = Math.floor(y * ppm);
  return i < 0 || j < 0 || i >= p.width || j >= p.height ? -1e3 : p.fields[4 * (j * p.width + i)] / ppm;
}
/** The visible glue at a place: how far inside its outline, and how high; mm. */
function glueAt(p: Its, ppm: number, x: number, y: number): [number, number] {
  const i = Math.floor(x * ppm), j = Math.floor(y * ppm), k = 4 * (j * p.width + i);
  return !p.glue || i < 0 || j < 0 || i >= p.width || j >= p.height ? [-1, 0] : [hotDecodeD(p.glue[k + 1] / 255), (p.glue[k + 2] / 255) * HOT_HEIGHT_MM];
}

export function rooted(p: Its, ppm: number, paths: readonly HotStringPath[]): HotStringPath[] {
  const rnd = mulberry32(hashSeed(p.seed, 'thread-drops')), drops: [number, number][] = [];
  return paths.flatMap((path) => {
    const [x0, y0] = path.pts[0], size = DROP_MM[0] + (DROP_MM[1] - DROP_MM[0]) * rnd() ** 1.5, n = Math.round(NEAR_MM / LOOK_MM);
    let best = Infinity, at: [number, number] | null = null;
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const x = x0 + i * LOOK_MM, y = y0 + j * LOOK_MM, far = Math.hypot(i, j) * LOOK_MM;
        if (far > NEAR_MM || underPaper(p, ppm, x, y) > -BESIDE_MM) continue;
        const [inside, high] = glueAt(p, ppm, x, y);
        // (the nearest, but rather where it is thick than at its rim)
        const cost = far - 0.8 * Math.min(0.6, inside) - 0.5 * Math.min(0.8, high);
        if (inside >= INSIDE_MM && high >= THICK_MM && cost < best) { best = cost; at = [x, y]; }
      }
    if (at) { const [dx, dy] = [at[0] - x0, at[1] - y0]; return [{ ...path, pts: path.pts.map(([x, y]): [number, number] => [x + dx, y + dy]) }]; }
    // (a drop: the first place on its way where one has room on the card)
    for (let i = 1, way = 0; i < path.pts.length && way < ON_MM; i++) {
      const [ax, ay] = path.pts[i - 1], [bx, by] = path.pts[i], l = Math.hypot(bx - ax, by - ay);
      for (let s = 0; s < l && way + s < ON_MM; s += 0.1) {
        const x = ax + ((bx - ax) * s) / l, y = ay + ((by - ay) * s) / l;
        if (underPaper(p, ppm, x, y) > -size - CLEAR_MM) continue;
        const pts: [number, number][] = [[x, y], ...path.pts.slice(i)];
        if (pts.length < 3) return [];
        // (one that begins near another's drop was pulled out of the same)
        const same = drops.find(([a, b]) => Math.hypot(a - x, b - y) < 2);
        if (same) return [{ ...path, pts: pts.map(([a, b]): [number, number] => [a + same[0] - x, b + same[1] - y]) }];
        drops.push([x, y]);
        return [{ ...path, pts, drop: size }];
      }
      way += l;
    }
    return [];
  });
}

/** Height of a drop `far` from its middle, mm: a cap that lies flat on the paper. */
export const dropHigh = (r: number, far: number): number => (far >= r ? -1.1 * (far - r) : 0.62 * r * Math.sqrt(1 - (far / r) ** 2) * Math.min(1, (r - far) / (0.12 * r)));
