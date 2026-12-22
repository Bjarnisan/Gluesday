/**
 * What happens to the sheet: squeezed into a ball, opened out, smoothed twice with a palm, left to settle. Every frame handed to
 * `emit` is a copy of the simulation as it stands, in order, so whoever shows them shows the calculation itself. Pure: runs in the
 * worker (worker.ts) and in node (tests).
 */
import { Cloth, makeSheet, mulberry, type Sheet } from './sim';

/** How much of a crease the paper keeps once it is opened (`keep`), and how soft a bend it forgets altogether (`dead`, rad). */
const KEEP = 0.68;
const DEAD = 0.18;
/** Side of a triangle for a 5 x 7 inch card (mm); a larger card gets larger ones, so the time stays the same. */
export const STEP_MM = 2.95;
export const stepFor = (w: number, h: number): number => STEP_MM * Math.sqrt((w * h) / (127 * 177.8));

export type Phase = 'squeeze' | 'open' | 'smooth';
export interface StoryFrame {
  phase: Phase;
  /** 0..1 within the phase */
  t: number;
  pos: Float32Array;
  crease: Float32Array;
  /** where the palm is (card mm) and how hard it is down, while smoothing */
  palm: [number, number, number];
}
export interface StoryInput {
  w: number;
  h: number;
  seed: number;
  /** Side of a triangle, mm (absent = stepFor). */
  step?: number;
  /** 0 plain card .. 1 a glued piece on it, at card mm. */
  solid(x: number, y: number): number;
}
export interface StoryResult {
  sheet: Sheet;
  /** Height over the table of the settled card, per point (mm). */
  z: Float32Array;
  /** How far it has moved in the plane, per point (x, y; mm). */
  off: Float32Array;
  /** Per hinge: the sharpest it was bent in the ball, and what is left of it (rad, + = a ridge towards the printed side). */
  peak: Float32Array;
  rest: Float32Array;
}

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The two strokes of the palm over a 127 x 177.8 card: from, to. */
const STROKES: [number, number, number, number][] = [
  [-18, -125, 8, 105],
  [-105, 40, 100, -35],
];
const PALM = 52;

/** Radius of the finished ball (mm). */
export const ballRadius = (w: number, h: number): number => 29.5 * Math.sqrt((w * h) / (127 * 177.8));

interface Plate { n: [number, number, number]; at: number }
/** The inside of a closing hand: flat plates all round, each a little further in or out than its neighbours. */
function grip(rnd: () => number, count: number): Plate[] {
  const turn = rnd() * 7, tilt = rnd() * 7;
  const c = Math.cos(tilt), s = Math.sin(tilt);
  return Array.from({ length: count }, (_, i) => {
    const z = 1 - (2 * i + 1) / count;
    const r = Math.sqrt(1 - z * z);
    const a = i * 2.399963 + turn + (rnd() - 0.5) * 0.5;
    const x = r * Math.cos(a), y = r * Math.sin(a);
    return { n: [x, y * c - z * s, y * s + z * c], at: 0.9 + rnd() * 0.2 };
  });
}

/** Told on the way: the flat sheet before its first frame, and how sharply each hinge was bent once the ball is made. */
export interface StoryNews {
  sheet?(s: Sheet): void;
  ball?(s: Sheet, peak: Float32Array): void;
}

export function runStory(input: StoryInput, emit: (f: StoryFrame) => void, tell: StoryNews = {}): StoryResult {
  const { w, h, seed } = input;
  const big = Math.sqrt((w * h) / (127 * 177.8));
  const sheet = makeSheet(w, h, input.step ?? stepFor(w, h), seed);
  const cloth = new Cloth(sheet, input.solid, seed + 1);
  tell.sheet?.(sheet);
  const { mat, bend } = sheet;
  const n = cloth.n;
  const m = n * 3;
  const snap = (phase: Phase, t: number, palm: [number, number, number] = [0, 0, 0]) => emit({ phase, t, pos: Float32Array.from(cloth.x), crease: cloth.vertexCrease(), palm });
  snap('squeeze', 0);

  // ---- squeeze. First the hands push the sheet together from its edges while they keep it from flying off sideways, so it has to
  // fold in several places; then they close round it, let go a little, turn it and squeeze again.
  const rnd = mulberry(seed + 2);
  const R = ballRadius(w, h);
  const GRIPS = 5;
  const grips = Array.from({ length: GRIPS }, () => grip(rnd, 18));
  // the first grab: fingertips dig into the sheet from both sides
  const poke = new Float32Array(n);
  for (let k = 0; k < 14; k++) {
    const px = (rnd() - 0.5) * w * 0.86, py = (rnd() - 0.5) * h * 0.86;
    const r = (7 + rnd() * 6) * big;
    const push = (k % 2 ? 1 : -1) * (0.3 + 0.15 * rnd()) * big;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(mat[i * 2] - px, mat[i * 2 + 1] - py) / r;
      if (d < 1) poke[i] += push * (1 - d * d);
    }
  }
  const SQ = 880;
  const phase1 = rnd() * 6, phase2 = rnd() * 6;
  for (let s = 1; s <= SQ; s++) {
    const t = s / SQ;
    // half axes of the room the hands leave
    const c1 = ease(t / 0.55), c2 = ease((t - 0.45) / 0.4);
    const ax = (w * 0.62) * (1 - c1) + 46 * big * c1, ay = (h * 0.6) * (1 - c1) + 50 * big * c1;
    const slab = (15 + 17 * ease(t / 0.4)) * big;
    const A = ax + (R - ax) * c2, B = ay + (R - ay) * c2, C = slab + (R - slab) * c2;
    const g = t < 0.45 ? 0 : Math.min(GRIPS - 1, 1 + Math.floor(((t - 0.45) / 0.55) * (GRIPS - 1)));
    const since = t < 0.45 ? t / 0.45 : (((t - 0.45) / 0.55) * (GRIPS - 1)) % 1;
    // (each new grip starts a little open and closes)
    const open = 1 + (g > 0 ? 0.16 * (1 - ease(since / 0.7)) : 0);
    const plates = grips[g];
    const away = 1 - ease(t / 0.7);
    const ox = away * 20 * big * Math.sin(t * 15 + phase1), oy = away * 26 * big * Math.sin(t * 11 + phase2);
    const dig = t < 0.22 ? 1 : 0;
    cloth.step(
      (x) => {
        if (dig) for (let i = 0; i < n; i++) x[i * 3 + 2] += poke[i];
        for (const { n: [nx, ny, nz], at } of plates) {
          const lim = at * open;
          const px = nx / A, py = ny / B, pz = nz / C;
          const qx = nx * A, qy = ny * B, qz = nz * C;
          const cap = 0.75 / Math.max(A, B, C) * big;
          const off = lim + px * ox + py * oy;
          for (let i = 0; i < m; i += 3) {
            const d = x[i] * px + x[i + 1] * py + x[i + 2] * pz - off;
            if (d > 0) {
              const k = d * 0.3 < cap ? d * 0.3 : cap;
              x[i] -= qx * k;
              x[i + 1] -= qy * k;
              x[i + 2] -= qz * k;
            }
          }
        }
      },
      { plastic: 0.25, contact: 0.8, keep: 0.8, iters: 6, max: 1.2 * big },
    );
    if (s % 7 === 0) snap('squeeze', t);
  }
  const peak = Float64Array.from(cloth.peak);
  tell.ball?.(sheet, Float32Array.from(peak));

  // ---- open out: pulled by the edges; every crease keeps part of its angle, the weak ones none
  const kept = (p: number, share: number) => Math.sign(p) * Math.max(0, Math.abs(p) - DEAD * share) * (1 - (1 - KEEP) * share);
  const edgeness = new Float32Array(n);
  for (let i = 0; i < n; i++) edgeness[i] = Math.max(Math.abs(mat[i * 2]) / (w / 2), Math.abs(mat[i * 2 + 1]) / (h / 2)) ** 4;
  const table = (x: Float64Array, fall: number) => {
    for (let i = 2; i < m; i += 3) {
      const z = x[i] - fall;
      x[i] = z < 0 ? 0 : z;
    }
  };
  let low = Infinity;
  for (let i = 2; i < m; i += 3) low = Math.min(low, cloth.x[i]);
  for (let i = 2; i < m; i += 3) cloth.x[i] -= low;
  cloth.still();
  // How near a hinge is to a corner (1 = at it). The fingers that pull the card open hold it by its corners and bend those up; the
  // palm that smooths it afterwards never quite reaches them, so they keep more of their bends.
  const corner = new Float32Array(peak.length);
  for (let k = 0; k < peak.length; k++) {
    const a = bend[k * 4 + 2], b = bend[k * 4 + 3];
    const cx = w / 2 - Math.abs(mat[a * 2] + mat[b * 2]) / 2, cy = h / 2 - Math.abs(mat[a * 2 + 1] + mat[b * 2 + 1]) / 2;
    corner[k] = 1 - ease(Math.hypot(cx, cy) / (46 * big));
    cloth.yieldAt[k] *= 1 - 0.85 * corner[k]; // (pinched between finger and thumb)
  }
  // (a corner that stands up needs less room on the table: nothing pulls it flat again)
  const HOLD = 0.0012;
  const hold = new Float32Array(n);
  for (let i = 0; i < n; i++) hold[i] = HOLD * ease(Math.hypot(w / 2 - Math.abs(mat[i * 2]), h / 2 - Math.abs(mat[i * 2 + 1])) / (40 * big));
  const pinch: { i: number; up: number }[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const up = (18 + 20 * rnd()) * big, r = (16 + 14 * rnd()) * big;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(mat[i * 2] - (sx * w) / 2, mat[i * 2 + 1] - (sy * h) / 2) / r;
      if (d < 1) pinch.push({ i: i * 3 + 2, up: up * (1 - d) });
    }
  }
  // what the pinching bends for good comes on top of what the ball left
  const extra = new Float64Array(peak.length);
  const wanted = new Float64Array(peak.length);
  const setRest = (share: (k: number) => number, more: number) => {
    for (let k = 0; k < peak.length; k++) {
      if (corner[k] > 0.15) extra[k] += cloth.rest[k] - wanted[k];
      cloth.rest[k] = wanted[k] = kept(peak[k], share(k)) + extra[k] * more;
    }
  };
  wanted.set(cloth.rest);
  const OP = 400;
  for (let s = 1; s <= OP; s++) {
    const t = s / OP;
    const share = 0.72 * ease(t * 1.6);
    if (s % 4 === 1) setRest(() => share, 1);
    const late = ease((t - 0.45) / 0.25);
    const pinching = ease((t - 0.3) / 0.2) * ease((1 - t) / 0.12) * 0.3;
    const pull = 0.0005 + 0.013 * ease((t - 0.08) / 0.8) ** 2;
    cloth.step(
      (x) => {
        for (let i = 0; i < n; i++) {
          // (the upper half opens first, the lower half follows)
          const lead = mat[i * 2 + 1] > 0 ? 1.35 : 0.75;
          const k = Math.min(0.05, pull * (0.25 + 2.4 * edgeness[i]) * lead * (t < 0.5 && edgeness[i] < 0.3 ? 0.2 : 1)) * (1 - late * (1 - hold[i] / HOLD));
          x[i * 3] += (mat[i * 2] - x[i * 3]) * k;
          x[i * 3 + 1] += (mat[i * 2 + 1] - x[i * 3 + 1]) * k;
          x[i * 3 + 2] += (8 - x[i * 3 + 2]) * k * 0.8;
        }
        if (pinching > 0) for (const p of pinch) if (x[p.i] < p.up) x[p.i] += (p.up - x[p.i]) * pinching;
        table(x, 0.02);
      },
      { plastic: pinching > 0.05 ? 0.2 : 0, contact: t < 0.4 ? 0.35 : 0, keep: 0.86, iters: 6, max: 1.6 * big },
    );
    if (s % 8 === 0) snap('open', t);
  }

  // ---- smooth: two strokes of the palm; under it the sheet is pressed down and the creases give a little
  const smoothed = new Float32Array(peak.length);
  const settleShare = (k: number, share: number) => share - 0.65 * corner[k] * Math.min(1, share);
  const SM = 170;
  STROKES.forEach(([x0, y0, x1, y1], stroke) => {
    for (let s = 1; s <= SM; s++) {
      const u = s / SM;
      const px = (x0 + (x1 - x0) * ease(u)) * (w / 127), py = (y0 + (y1 - y0) * ease(u)) * (h / 177.8);
      const down = ease(u * 5) * ease((1 - u) * 5);
      const reach = PALM * big;
      if (s % 4 === 1) {
        for (let k = 0; k < peak.length; k++) {
        const e = bend[k * 4 + 2];
        const dx = (cloth.x[e * 3] - px) / reach, dy = (cloth.x[e * 3 + 1] - py) / reach;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1) smoothed[k] = Math.min(1, smoothed[k] + 0.32 * down * (1 - d2));
        }
        setRest((k) => settleShare(k, 0.72 + 0.28 * Math.max(smoothed[k], ((stroke + u) / 2) * 0.6)), 0.9);
      }
      cloth.step(
        (x) => {
          for (let i = 0; i < n; i++) {
            const dx = (x[i * 3] - px) / reach, dy = (x[i * 3 + 1] - py) / reach;
            const d2 = dx * dx + dy * dy;
            if (d2 < 1) x[i * 3 + 2] *= 1 - 0.12 * down * (1 - d2);
            x[i * 3] += (mat[i * 2] - x[i * 3]) * hold[i];
            x[i * 3 + 1] += (mat[i * 2 + 1] - x[i * 3 + 1]) * hold[i];
          }
          table(x, 0.0025);
        },
        { plastic: 0, contact: 0, keep: 0.85, iters: 7, max: 0.8 * big },
      );
      if (s % 7 === 0) snap('smooth', (stroke + u) / 2, [px, py, down]);
    }
  });
  // ---- settle under its own weight
  setRest((k) => settleShare(k, 1), 0.85);
  for (let s = 1; s <= 160; s++) {
    cloth.step(
      (x) => {
        for (let i = 0; i < n; i++) {
          x[i * 3] += (mat[i * 2] - x[i * 3]) * hold[i];
          x[i * 3 + 1] += (mat[i * 2 + 1] - x[i * 3 + 1]) * hold[i];
        }
        table(x, s < 100 ? 0.0015 : 0.0006);
      },
      { plastic: 0, contact: 0, keep: 0.8, iters: 8, max: 0.8 * big },
    );
    if (s % 16 === 0) snap('smooth', 1);
  }
  const z = new Float32Array(n), off = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    z[i] = cloth.x[i * 3 + 2];
    for (let c = 0; c < 2; c++) off[i * 2 + c] = cloth.x[i * 3 + c] - mat[i * 2 + c];
  }
  return { sheet, z, off, peak: Float32Array.from(peak), rest: Float32Array.from(cloth.rest) };
}
