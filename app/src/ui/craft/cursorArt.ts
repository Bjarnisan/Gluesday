/**
 * The pointer drawings (SKL-62, SKL-63, SKL-64). Pure geometry on a 32 x 32 grid, one drawing per kind, shaped by skill:
 * a chunky wobbly crayon drawing at Daycare (scissors with blunt safety tips), a small crisp one at God-like.
 *
 * The hot-spot never depends on skill. Its grid coordinates are even, so it lands on a whole pixel at all three pointer
 * sizes (x1, x1.5, x2: browsers round fractions). Everything is drawn around it: the outer edge of the ink meets it, the
 * drawing shrinks towards it, and the crayon wobble fades to nothing there.
 */
import { beyondHumanScale } from '../../model/skill';
import { CURSOR_KINDS, type CursorKind } from './cursorWords';


export type Pt = readonly [number, number];
export type Fill = 'paper' | 'accent' | 'accent2' | 'halo';
/** A line, or a closed shape when it has a fill. `round`: drawn as a smooth curve through the middles of its sides. */
export interface Part {
  pts: readonly Pt[];
  fill?: Fill;
  round?: boolean;
  /** A small inner line: drawn thinner, so a thick crayon does not fill it in. */
  fine?: boolean;
}
export interface CursorArt {
  /** The click point on the 32 grid: even numbers, the same at every skill. */
  hot: Pt;
  parts: Part[];
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? (v < 0 ? 0 : v > 1 ? 1 : v) : 0);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Ink width in grid units: 3.2 (crayon) down to 1.2 (fine). */
export const inkWidth = (skill: number): number => Math.round((3.2 - 2 * clamp01(skill)) * 100) / 100;
/** How far the crayon line strays, in grid units: 1.1 at Daycare, exactly 0 at God-like. */
export const crayonWobble = (skill: number): number => 1.1 * (1 - clamp01(skill)) ** 1.5 * beyondHumanScale(clamp01(skill));
/** The drawing's size around the hot-spot: fills the image at Daycare, small and precise at God-like. */
export const artScale = (skill: number): number => 1 - 0.18 * clamp01(skill);
/** How far the colouring-in misses the outline, in grid units. */
export const fillSlip = (skill: number): number => 1.3 * Math.max(0, 1 - clamp01(skill) / 0.6);

const circle = (cx: number, cy: number, r: number, fill?: Fill): Part => ({
  // (the smooth curve through side middles runs inside the corners: these corners put it on the circle)
  pts: Array.from({ length: 8 }, (_, i): Pt => {
    const a = (i * Math.PI) / 4;
    return [cx + Math.cos(a) * r * 1.06, cy + Math.sin(a) * r * 1.06];
  }),
  fill: fill ?? 'paper',
  round: true,
});
const line = (...pts: Pt[]): Part => ({ pts });
const fine = (p: Part): Part => ({ ...p, fine: true });
const shape = (fill: Fill, ...pts: Pt[]): Part => ({ pts, fill });

/** Points along a tool lying from its tip at `hot` up to the right: a = along the tool, b = across it. */
const along = (hot: Pt, pts: readonly Pt[]): Pt[] => pts.map(([a, b]) => [hot[0] + (a + b) * Math.SQRT1_2, hot[1] + (b - a) * Math.SQRT1_2]);

const ARROW: Pt[] = [[0, 0], [0, 19.5], [4.6, 15.4], [8.2, 23.5], [12, 21.8], [8.6, 14], [14.6, 13.4]];
const arrow = (hot: Pt, k = 1): Part => shape('paper', ...ARROW.map(([x, y]): Pt => [hot[0] + x * k, hot[1] + y * k]));

/** A two-headed arrow through `c`, `r` long each way, turned by `deg`. */
function arrows(c: Pt, r: number, deg: number): Part[] {
  const t = (deg * Math.PI) / 180;
  const at = (x: number, y: number): Pt => [c[0] + x * Math.cos(t) - y * Math.sin(t), c[1] + x * Math.sin(t) + y * Math.cos(t)];
  return [line(at(-r, 0), at(0, 0), at(r, 0)), line(at(-r + 4, -4), at(-r, 0), at(-r + 4, 4)), line(at(r - 4, -4), at(r, 0), at(r - 4, 4))];
}

/** A crosshair at `c` with something small beside it: precise to place, and it says what will be placed. */
const cross = (c: Pt, r: number): Part[] => [line([c[0] - r, c[1]], c, [c[0] + r, c[1]]), line([c[0], c[1] - r], c, [c[0], c[1] + r])];
const BADGE_CROSS: Pt = [12, 12];

/** The kinds whose click point is the very tip of the drawing, and the way the drawing runs from it. */
const TIP: Partial<Record<CursorKind, Pt>> = {
  arrow: [0.42, 0.91],
  help: [0.42, 0.91],
  progress: [0.42, 0.91],
  hand: [0, 1],
  scissors: [Math.SQRT1_2, Math.SQRT1_2],
  knife: [Math.SQRT1_2, -Math.SQRT1_2],
  glue: [Math.SQRT1_2, -Math.SQRT1_2],
  eraser: [Math.SQRT1_2, -Math.SQRT1_2],
  eyedropper: [Math.SQRT1_2, -Math.SQRT1_2],
};

function draw(kind: CursorKind, s: number): CursorArt {
  const mid: Pt = [16, 16];
  switch (kind) {
    case 'arrow':
      return { hot: [2, 2], parts: [arrow([2, 2])] };
    case 'help':
      return { hot: [2, 2], parts: [arrow([2, 2], 0.9), line([19.5, 8.5], [21, 5], [25, 4.5], [27, 7.5], [25.5, 10.5], [23, 12.5], [23, 15]), line([23, 19.4], [23, 19.6])] };
    case 'progress':
      return { hot: [2, 2], parts: [arrow([2, 2], 0.9), fine(shape('accent', [19, 5], [27.5, 5], [23.2, 12], [27.5, 19], [19, 19], [23.2, 12]))] };
    case 'hand':
      return {
        hot: [10, 2],
        parts: [
          shape('paper', [10, 2], [12.2, 4], [12.4, 11.5], [15, 10.6], [16.8, 12.2], [19.4, 11.6], [21, 13.4], [23.4, 13.4], [24.8, 15.6], [24.2, 21.5], [21.4, 27], [11.6, 27], [6.6, 20.4], [4.4, 16.4], [6, 15], [8, 16.6], [7.8, 4]),
          fine(line([12.4, 11.5], [12.4, 15.5])),
          fine(line([16.8, 12.2], [16.8, 16])),
          fine(line([21, 13.4], [21, 16.6])),
        ],
      };
    case 'grab':
      return {
        hot: mid,
        parts: [
          shape('paper', [9.4, 18.4], [5.4, 14], [7.2, 11.8], [10.6, 14], [10, 6.6], [12.4, 5.6], [14.2, 11.4], [14.8, 4.2], [17.4, 4.2], [18.2, 11.4], [20.4, 5.8], [22.8, 6.8], [22, 13], [24.8, 10.6], [26.8, 12.4], [25, 19.6], [21.4, 27], [13, 27]),
          line([13.6, 16.4], mid, [18.6, 16.4]),
        ],
      };
    case 'grabbing':
      return {
        hot: mid,
        parts: [
          shape('paper', [8, 14.4], [10, 11], [13, 11.6], [14.6, 9.8], [17.4, 10.8], [19.2, 9.8], [21.4, 11.4], [23.8, 11.2], [25.6, 14], [25, 20], [21.6, 26.4], [12.8, 26.4], [8.4, 20.6]),
          line([13.6, 16.4], mid, [18.6, 16.4]),
        ],
      };
    case 'move':
      return { hot: mid, parts: [...arrows(mid, 11.5, 0), ...arrows(mid, 11.5, 90)] };
    case 'text':
      return { hot: mid, parts: [line([16, 6.5], mid, [16, 25.5]), line([12, 5], [16, 6.5], [20, 5]), line([12, 27], [16, 25.5], [20, 27])] };
    case 'crosshair':
      return { hot: mid, parts: cross(mid, 11.5) };
    case 'cell':
      return { hot: mid, parts: [shape('paper', [12, 5], [20, 5], [20, 12], [27, 12], [27, 20], [20, 20], [20, 27], [12, 27], [12, 20], [5, 20], [5, 12], [12, 12]), ...cross(mid, 2.5)] };
    case 'ew-resize':
      return { hot: mid, parts: arrows(mid, 11.5, 0) };
    case 'ns-resize':
      return { hot: mid, parts: arrows(mid, 11.5, 90) };
    case 'nwse-resize':
      return { hot: mid, parts: arrows(mid, 11.5, 45) };
    case 'nesw-resize':
      return { hot: mid, parts: arrows(mid, 11.5, -45) };
    case 'row-resize':
      return { hot: mid, parts: [...arrows(mid, 11.5, 90), line([6, 16], [26, 16])] };
    case 'col-resize':
      return { hot: mid, parts: [...arrows(mid, 11.5, 0), line([16, 6], [16, 26])] };
    case 'rotate': {
      const at = (deg: number, r = 10): Pt => [16 + r * Math.cos((deg * Math.PI) / 180), 16 + r * Math.sin((deg * Math.PI) / 180)];
      // the head points on along the ring at its end (225 degrees: up and to the right)
      const end = at(225);
      return { hot: mid, parts: [{ pts: [-50, -20, 10, 40, 75, 110, 145, 180, 205, 225].map((d) => at(d)) }, line([end[0] - 5.6, end[1] + 0.6], end, [end[0] + 0.2, end[1] + 5.8]), line([15.9, 16], [16.1, 16])] };
    }
    case 'zoom-in':
      return { hot: [14, 14], parts: [line([20.6, 20.6], [27, 27]), circle(14, 14, 9.4), ...cross([14, 14], 4.4)] };
    case 'not-allowed':
      return { hot: mid, parts: [circle(16, 16, 10.6), line([8.6, 8.6], mid, [23.4, 23.4])] };
    case 'tape':
      return { hot: BADGE_CROSS, parts: [...cross(BADGE_CROSS, 8), fine(circle(22.6, 22.6, 5.8, 'accent2')), fine(circle(22.6, 22.6, 1.9))] };
    case 'shape':
      return { hot: BADGE_CROSS, parts: [...cross(BADGE_CROSS, 8), fine(shape('accent', [22.8, 15.8], [28.6, 27.8], [16.8, 27.8]))] };
    case 'glitter': {
      const spark = (x: number, y: number, r: number, f: Fill): Part => shape(f, [x, y - r], [x + r * 0.32, y - r * 0.32], [x + r, y], [x + r * 0.32, y + r * 0.32], [x, y + r], [x - r * 0.32, y + r * 0.32], [x - r, y], [x - r * 0.32, y - r * 0.32]);
      return { hot: BADGE_CROSS, parts: [...cross(BADGE_CROSS, 8), fine(spark(22.4, 23, 6, 'accent2')), fine(spark(26, 11.6, 3.6, 'accent'))] };
    }
    case 'scissors': {
      // blunt, wide safety scissors in small hands; long thin points in practised ones
      const hot: Pt = [4, 4];
      const w = mix(4.4, 1.9, s);
      const blunt = Math.max(0, 0.5 - s * 0.7);
      const blade = (end: Pt): Part => {
        const dx = end[0] - hot[0];
        const dy = end[1] - hot[1];
        const l = Math.hypot(dx, dy);
        const n: Pt = [(-dy / l) * w, (dx / l) * w];
        const p = (e: Pt, k: number): Pt => [e[0] + n[0] * k, e[1] + n[1] * k];
        return blunt > 0.02 ? shape('paper', hot, p(hot, blunt), p(end, 0.5), p(end, -0.5), p(hot, -blunt)) : shape('paper', hot, p(end, 0.5), p(end, -0.5));
      };
      return { hot, parts: [blade([20.6, 13.4]), blade([13.4, 20.6]), fine(circle(23.8, 14.2, 4.8, 'accent')), fine(circle(14.2, 23.8, 4.8, 'accent')), fine(circle(23.8, 14.2, 2.1, 'halo')), fine(circle(14.2, 23.8, 2.1, 'halo'))] };
    }
    case 'knife': {
      const hot: Pt = [4, 28];
      return { hot, parts: [shape('paper', ...along(hot, [[0, 0], [12, -3.4], [12, 3.2]])), shape('accent', ...along(hot, [[12, -3.4], [29, -3.4], [29, 3.2], [12, 3.2]])), fine(line(...along(hot, [[16.5, -3.4], [16.5, 3.2]])))] };
    }
    case 'glue': {
      const hot: Pt = [4, 28];
      return { hot, parts: [shape('accent', ...along(hot, [[0, 0], [8, -2.8], [8, 2.8]])), shape('paper', ...along(hot, [[8, -5], [26, -5], [26, 5], [8, 5]])), fine(line(...along(hot, [[14, -5], [14, 5]]))), fine(line(...along(hot, [[21, -5], [21, 5]])))] };
    }
    case 'eraser': {
      const hot: Pt = [4, 28];
      return { hot, parts: [shape('accent', ...along(hot, [[0, 0], [4.6, -5], [11, -5], [11, 5], [4.6, 5]])), shape('paper', ...along(hot, [[11, -5], [25.5, -5], [25.5, 5], [11, 5]]))] };
    }
    case 'eyedropper': {
      const hot: Pt = [4, 28];
      return { hot, parts: [shape('paper', ...along(hot, [[0, 0], [4, -1.9], [15, -2.1], [15, 2.1], [4, 1.9]])), fine(shape('accent', ...along(hot, [[18, -3.4], [24, -4], [28.6, 0], [24, 4], [18, 3.4]]))), fine(shape('accent2', ...along(hot, [[15, -5], [18.4, -5], [18.4, 5], [15, 5]])))] };
    }
  }
}

/** Repeatable -1..1 noise. */
const noise = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};

/**
 * The finished drawing: scaled around the hot-spot, nudged so the OUTER edge of the ink meets it (a round pen of width w
 * drawn from the tip reaches w/2 past it), and wobbled. Points on the hot-spot itself never wobble.
 */
export function cursorArt(kind: CursorKind, skill: number): CursorArt {
  const s = clamp01(skill);
  const { hot, parts } = draw(kind, s);
  const k = artScale(s);
  const w = inkWidth(s) / 2;
  const tip = TIP[kind];
  const dx = (tip?.[0] ?? 0) * w;
  const dy = (tip?.[1] ?? 0) * w;
  const amp = crayonWobble(s);
  let n = CURSOR_KINDS.indexOf(kind) * 97;
  const place = ([x, y]: Pt): Pt => {
    const ox = (x - hot[0]) * k;
    const oy = (y - hot[1]) * k;
    const a = amp * clamp01((Math.hypot(ox, oy) - 3) / 6);
    n += 2;
    return [hot[0] + dx + ox + noise(n) * a, hot[1] + dy + oy + noise(n + 1) * a];
  };
  return {
    hot,
    parts: parts.map((p) => {
      const pts: Pt[] = [];
      p.pts.forEach((a, i) => {
        pts.push(place(a));
        const b = p.pts[i + 1] ?? (p.fill ? p.pts[0] : undefined);
        // a wobbly hand cannot rule a long straight line: bend it in the middle
        if (b && !p.round && amp > 0.15 && Math.hypot(b[0] - a[0], b[1] - a[1]) > 7) pts.push(place([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]));
      });
      return { ...p, pts };
    }),
  };
}
