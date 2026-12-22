/**
 * How a bare sheet lies on a table: plain data (SheetRest) and the height it gives (restHeight). Nothing in here knows about projects,
 * meshes or a renderer, so the numbers can come from anywhere; restOf() draws them from a seed.
 *
 * Paper bends in one direction at a time and never bulges like cloth, so all three parts have straight rulings: one long bend, a corner
 * rolled up over a line across it, and faint waves that run in from the edges. Bumps that are round read as dented plastic.
 *
 * SIZES are ESTIMATED BY EYE from photos of real sheets (references 16: blank-sheet-on-wood-laminate, scattered-white-cards), then set so
 * that the light on the sheet varies as much as it does in photos of white card and copy paper: 6-14 % from side to side, 0.5-2.4 % over
 * more than 20 mm, about 1 % over 4-20 mm.
 */
import { fbm2D } from '../../geometry/noise';
import { mulberry32 } from '../../util/random';

export interface SheetRest {
  /** One long bend: its height (mm), the direction it goes up in (radians from the x axis), where its lowest line lies (-1..1 of half the
   *  sheet), and whether the ends stand up or the middle does. */
  bend: { mm: number; turn: number; at: number; ends: boolean };
  /** Corners that do not lie down. x, y: 0 or 1, left/right and top/bottom. It rises over `reachMm` from the corner; `turn` tips the line
   *  it bends over away from the sheet's diagonal (radians). */
  corners: { x: 0 | 1; y: 0 | 1; mm: number; reachMm: number; turn: number }[];
  /** Faint waves, `longMm` from crest to crest, strongest at the edges, where a sheet takes up damp first. `turn`: the way they follow each other. */
  waves: { mm: number; longMm: number; turn: number; seed: number };
}

const TAU = Math.PI * 2;

/** A sheet of W x H mm as it might lie there. stiffness 0 (tissue) .. 1 (board), as in the paper types. */
export function restOf(seed: number, W: number, H: number, stiffness: number): SheetRest {
  const rnd = mulberry32(seed), soft = 1 - stiffness, tall = H >= W;
  // (a small sheet is stiff for its size, a large one is pulled flat by its own weight)
  const size = Math.min(1.3, Math.max(0.03, (Math.min(W, H) / 127) ** 1.5));
  // paper curls about its machine direction, which runs along the long side, give or take
  const across = (tall ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.5, along = (tall ? Math.PI / 2 : 0) + (rnd() - 0.5) * 0.4;
  const first = Math.floor(rnd() * 4), next = (first + 1 + Math.floor(rnd() * 3)) % 4;
  const corner = (i: number, mm: number): SheetRest['corners'][number] => ({ x: (i & 1) as 0 | 1, y: (i >> 1) as 0 | 1, mm: mm * size, reachMm: Math.min(W, H) * (0.42 + 0.25 * rnd()), turn: (rnd() - 0.5) * 0.5 });
  return {
    bend: { mm: size * (1.7 + 1.2 * rnd() + 0.8 * soft), turn: rnd() < 0.65 ? along : across, at: (rnd() - 0.5) * 0.7, ends: rnd() < 0.6 },
    corners: [corner(first, 3 + 1.6 * rnd() + 1.4 * soft), corner(next, 0.9 + 0.9 * rnd())],
    waves: { mm: size * (0.42 + 0.3 * soft), longMm: 34 + 22 * stiffness, turn: along + (rnd() - 0.5) * 0.5, seed: Math.floor(rnd() * 0xffffffff) },
  };
}

/** Height over the table, mm, at x, y mm from the sheet's top left corner (y down). It touches the table somewhere and is never under it. */
export function restHeight(r: SheetRest, W: number, H: number): (x: number, y: number) => number {
  const bc = Math.cos(r.bend.turn), bs = Math.sin(r.bend.turn), reach = (Math.abs(bc) * W + Math.abs(bs) * H) / 2;
  const far = (1 + Math.abs(r.bend.at)) ** 2;
  const lifts = r.corners.map((c) => {
    const cx = c.x * W, cy = c.y * H, a = Math.atan2(H / 2 - cy, W / 2 - cx) + c.turn;
    return { ...c, cx, cy, ux: Math.cos(a), uy: Math.sin(a) };
  });
  const wc = Math.cos(r.waves.turn), ws = Math.sin(r.waves.turn), long = r.waves.longMm, short = Math.min(W, H);
  const raw = (x: number, y: number): number => {
    const t = ((x - W / 2) * bc + (y - H / 2) * bs) / reach - r.bend.at, p = (t * t) / far;
    let z = r.bend.mm * (r.bend.ends ? p : -p);
    for (const c of lifts) {
      const d = 1 - ((x - c.cx) * c.ux + (y - c.cy) * c.uy) / c.reachMm;
      if (d > 0) z += c.mm * d ** 2.4;
    }
    const e = Math.max(0, Math.min(x, y, W - x, H - y)) / short; // (0 at an edge, a half in the middle)
    const u = x * wc + y * ws, v = y * wc - x * ws;
    return z + r.waves.mm * (0.45 + 0.55 * Math.exp(-e * 5)) * (1.3 * fbm2D(u, v / 5, r.waves.seed, long / 2, 1) + 0.5 * Math.sin((TAU * u) / (long * 1.7) + (r.waves.seed % 628) / 100));
  };
  let low = Infinity;
  const n = Math.ceil(W / 3), m = Math.ceil(H / 3);
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) low = Math.min(low, raw((i / n) * W, (j / m) * H));
  return (x, y) => Math.max(0, raw(x, y) - low);
}
