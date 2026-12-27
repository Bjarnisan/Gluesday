/**
 * A corner that comes up (docs/research/REALISM_GAPS.md G7, PAPER_BENDING.md 3.3): on some glued pieces the glue never reached one
 * corner, or it was not pressed, and it springs up as the glue dries. How often and how high follows the maker's skill
 * (model/skillTasks.ts 'glue.stick' liftedCorner: never at God-like), the glue, how much of it there is, and the Lifted edges
 * slider. The corner bends up from a hinge line across it. Pure and in mm: the same corner comes up at every build scale.
 */
import { pressedLift } from '../glue/contact';
import type { GlueTypeId, PaperType, PieceLook, Vec2 } from '../model/types';
import type { Ring } from './types';
import { taskSkill } from '../model/skillTasks';
import { handSkill } from '../model/tasks';
import { hashSeed } from '../util/random';

export interface CornerLift {
  /** The tip, layer-local build px. */
  tip: Vec2;
  /** Unit vector from the tip into the piece, square to the hinge line. */
  into: Vec2;
  /** Tip to hinge (mm) and height of the tip (mm). */
  reachMm: number;
  heightMm: number;
}

/** How easily a corner escapes each glue, against a glue stick. Foam pads and taped corners hold the sheet in their own way. */
const ESCAPES: Readonly<Partial<Record<GlueTypeId, number>>> = {
  'glue-stick': 1, 'hot-glue': 1.1, none: 1, 'glitter-glue': 0.8, 'rubber-cement': 0.7, pva: 0.6, spray: 0.4,
};
/** What the Lifted edges slider does to it: nothing lifts at 0, about the skill table's own amount at a style's low setting. */
const sliderScale = (l: number): number => Math.min(1, l / 0.05) * (0.8 + 1.2 * l);
const REACH_MM = [8, 15] as const;
const SECOND_CORNER = 0.3;
/** The skill table's lift is the gap that is left under the edge; the tip itself stands higher (0.3 to 0.7 mm at Weekend crafter). */
const TIP_OVER_GAP = 1.8;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const u = (seed: number, k: string): number => hashSeed(seed, `corner-${k}`) / 4294967296;

interface Corner { p: Vec2; into: Vec2; turn: number }

function area(r: Ring): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}

/** Points every `step` px along the closed ring. */
function resample(r: Ring, step: number): Vec2[] {
  let total = 0;
  for (let i = 0; i < r.length; i++) { const b = r[(i + 1) % r.length]; total += Math.hypot(b[0] - r[i][0], b[1] - r[i][1]); }
  const n = Math.max(8, Math.round(total / step));
  const out: Vec2[] = [];
  let i = 0, at = 0;
  for (let k = 0; k < n; k++) {
    const want = (k * total) / n;
    for (;;) {
      const a = r[i], b = r[(i + 1) % r.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (at + l >= want || i === r.length - 1) {
        const f = l > 0 ? clamp((want - at) / l, 0, 1) : 0;
        out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
        break;
      }
      at += l;
      i++;
    }
  }
  return out;
}

/** Convex corners of the outline, seen at the scale of `armPx` (small cutting wobble does not count). */
export function outlineCorners(ring: Ring, armPx: number): Corner[] {
  if (ring.length < 3) return [];
  const step = armPx / 5;
  const q = resample(ring, step);
  const n = q.length, s = Math.sign(area(ring)) || 1;
  const turn = q.map((p, i) => {
    const a = q[(i - 5 + n) % n], b = q[(i + 5) % n];
    const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
    return s * Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  });
  const out: Corner[] = [];
  for (let i = 0; i < n; i++) {
    if (turn[i] < 0.95) continue; // a corner of about 125 degrees or sharper
    let top = true;
    for (let k = 1; k <= 5 && top; k++) top = turn[i] >= turn[(i + k) % n] && turn[i] > turn[(i - k + n) % n];
    if (!top) continue;
    const a = q[(i - 5 + n) % n], b = q[(i + 5) % n];
    const dx = a[0] + b[0] - 2 * q[i][0], dy = a[1] + b[1] - 2 * q[i][1];
    const l = Math.hypot(dx, dy);
    if (l > 1e-6) out.push({ p: q[i], into: [dx / l, dy / l], turn: turn[i] });
  }
  return out;
}

/**
 * The lifted corners of one piece (none, one or two). `glueAt` gives the adhesive (0..1) at a layer-local build px: a corner the
 * glue did reach mostly stays down.
 */
export function cornerLifts(rings: readonly Ring[], look: PieceLook, paper: Pick<PaperType, 'stiffness'>, seed: number, pxPerMm: number, glueAt: (x: number, y: number) => number): CornerLift[] {
  const escapes = ESCAPES[look.glue.type] ?? 0;
  const slider = pressedLift(look);
  if (!(escapes > 0) || !(slider > 0)) return [];
  const fault = taskSkill(handSkill(look, 'gluing'), 'glue.stick').faults.liftedCorner;
  if (!(fault.visibleRate > 0)) return [];
  const rate = clamp(fault.visibleRate * escapes * (1.3 - 0.6 * clamp(look.glue.amount, 0, 1)) * sliderScale(slider), 0, 0.9);
  // (a piece has about four corners that a hand can miss, however many points its outline has)
  const chance = 1 - Math.pow(1 - rate, 4);
  const draw = u(seed, 'any');
  if (draw > chance) return [];

  let outer: Ring | null = null, best = 0;
  for (const r of rings) { const a = Math.abs(area(r)); if (a > best) { best = a; outer = r; } }
  if (!outer) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of outer) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const small = Math.min(x1 - x0, y1 - y0) / pxPerMm;
  const corners = outlineCorners(outer, clamp(0.14 * small, 1.2, 4) * pxPerMm);
  if (!corners.length) return [];

  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const facing = u(seed, 'side') * 2 * Math.PI;
  const out: CornerLift[] = [];
  const count = u(seed, 'two') < SECOND_CORNER ? 2 : 1;
  for (let k = 0; k < count; k++) {
    const th = facing + k * (2 + 1.5 * u(seed, 'other'));
    let pick: Corner | null = null, score = -Infinity, held = 0;
    for (const c of corners) {
      const l = Math.hypot(c.p[0] - cx, c.p[1] - cy) || 1;
      const g = clamp(glueAt(c.p[0] + c.into[0] * 1.5 * pxPerMm, c.p[1] + c.into[1] * 1.5 * pxPerMm), 0, 1);
      const v = (Math.cos(th) * (c.p[0] - cx) + Math.sin(th) * (c.p[1] - cy)) / l + 0.25 * Math.min(c.turn, 2) - 0.8 * g;
      if (v > score) { score = v; pick = c; held = g; }
    }
    if (!pick || out.some((o) => o.tip === pick!.p)) continue;
    // where the glue reached the tip only the strongest pull still lifts it
    if (draw > chance * (1 - 0.6 * held)) continue;
    const f = u(seed, `size${k}`);
    const reachMm = Math.min(REACH_MM[0] + (REACH_MM[1] - REACH_MM[0]) * u(seed, `reach${k}`), 0.38 * small);
    const heightMm = Math.min(TIP_OVER_GAP * (fault.sizeLo + (fault.sizeHi - fault.sizeLo) * f) * (0.8 + 0.6 * slider), 0.09 * reachMm);
    // the hinge is not quite square to the corner
    const a = (u(seed, `hinge${k}`) - 0.5) * 0.5;
    const [ix, iy] = pick.into;
    out.push({ tip: pick.p, into: [ix * Math.cos(a) - iy * Math.sin(a), ix * Math.sin(a) + iy * Math.cos(a)], reachMm, heightMm });
  }
  return out;
}

/** Height (mm) of a lifted corner at (x, y): a plane for stiff card, a roll for thin paper; only the corner itself, not its neighbours. */
export function cornerHeightAt(c: CornerLift, x: number, y: number, pxPerMm: number, stiffness: number): number {
  const dx = (x - c.tip[0]) / pxPerMm, dy = (y - c.tip[1]) / pxPerMm;
  const t = 1 - (dx * c.into[0] + dy * c.into[1]) / c.reachMm;
  if (t <= 0) return 0;
  const far = clamp((Math.hypot(dx, dy) / c.reachMm - 0.7) / 1, 0, 1);
  if (far >= 1) return 0;
  return c.heightMm * Math.pow(Math.min(t, 1.1), 2 - 0.7 * clamp(stiffness, 0, 1)) * (1 - far * far * (3 - 2 * far));
}

/** Raises the lift field (rasterize.ts fields A, 1 = 3 mm for limp paper, the renderer's LIFT_MM) at the lifted corners. */
export function stampCornerLifts(F: Float32Array, glue: Uint8ClampedArray | null, w: number, h: number, ox: number, oy: number, mm: number, look: PieceLook, paper: Pick<PaperType, 'stiffness'>, seed: number, rings: readonly Ring[]): void {
  const stiff = clamp(paper.stiffness, 0, 1);
  const unitMm = 3 * (0.7 + 0.3 * (1 - stiff));
  const glueAt = (x: number, y: number): number => {
    const i = Math.floor(x - ox), j = Math.floor(y - oy);
    return glue && i >= 0 && j >= 0 && i < w && j < h ? glue[(j * w + i) * 4] / 255 : 0;
  };
  for (const c of cornerLifts(rings, look, paper, seed, mm, glueAt)) {
    const r = 1.75 * c.reachMm * mm;
    const x0 = Math.max(0, Math.floor(c.tip[0] - r - ox)), x1 = Math.min(w - 1, Math.ceil(c.tip[0] + r - ox));
    const y0 = Math.max(0, Math.floor(c.tip[1] - r - oy)), y1 = Math.min(h - 1, Math.ceil(c.tip[1] + r - oy));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const v = Math.min(1, cornerHeightAt(c, x + 0.5 + ox, y + 0.5 + oy, mm, stiff) / unitMm);
        const k = (y * w + x) * 4 + 3;
        if (v > F[k]) F[k] = v;
      }
  }
}