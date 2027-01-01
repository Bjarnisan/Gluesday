/**
 * What happens to the sheet, from the first grip to the last: two hands press it together in four presses and turn it in between,
 * one hand throws the ball, it bounces and rolls to rest, opens a little by itself, is picked up, pulled open by its corners and
 * smoothed with the palm. One sheet of paper all the way: every frame handed to `emit` is the simulation as it stands, in place and
 * with its time, so whoever shows them only has to play them. What is left at the end is the crumpled card. Pure: runs in the worker
 * (worker.ts) and in node (tests).
 *
 * The world: the desk is z = 0, the middle of the card (0, 0), x to the right, y away from whoever sits there; mm and seconds.
 */
import { feelOf } from './feel';
import { Cloth, makeSheet, mulberry, onFold, type Sheet } from './sim';
import { temperFor, temperOf, wavesOf } from './temper';
import { aim, bodyOf, fly, qAxis, qBack, qMat, qMul, qPart, type Flight, type Quat, type V3 } from './throw';

/** Side of a triangle for a 5 x 7 inch card 0.3 mm thick (mm). Thin paper takes more and finer folds, a thick board few and wide ones; a larger sheet has larger ones, though not as much larger as it is. */
export const STEP_MM = 2.95;
const CARD_THICK = 0.3, BY_THICKNESS = 0.12, BY_SIZE = 0.6;
/** Thinner than a sheet for the printer (mm) it gives way everywhere: tissue. */
const LIMP = 0.1, BY_LIMP = 0.36;
/** So many points at most while the film has to keep up, and when nobody watches. */
export const MOST_POINTS = { watched: 4000, unseen: 12000 };
export const stepFor = (w: number, h: number, thicknessMm = CARD_THICK, points = MOST_POINTS.watched, size = 1): number =>
  Math.max(size * STEP_MM * Math.sqrt((w * h) / (127 * 177.8)) ** BY_SIZE * (Math.max(0.02, thicknessMm) / CARD_THICK) ** BY_THICKNESS * Math.min(1, Math.max(0.02, thicknessMm) / LIMP) ** BY_LIMP, Math.sqrt((w * h) / (0.82 * points)));

export type Phase = 'squeeze' | 'throw' | 'lie' | 'fetch' | 'open' | 'smooth';
/** A hand, seen from above: the middle of its palm. */
export interface Hand {
  x: number;
  y: number;
  z: number;
  /** Where the fingers point: 0 = away from the person, + = to the left (rad). */
  turn: number;
  /** 0 flat .. 1 closed round a ball. */
  curl: number;
  /** 1 there, 0 out of the picture. */
  on: number;
  /** 1 = off the paper: while it is turned, and from one hold to the next (absent = 0). */
  lift?: number;
}
export interface StoryFrame {
  phase: Phase;
  /** Since the first frame, s. */
  time: number;
  pos: Float32Array;
  /** Left and right. */
  hands: [Hand, Hand];
}
export interface StoryInput {
  w: number;
  h: number;
  seed: number;
  /** Side of a triangle, mm (absent = stepFor), and what that depends on: how thick the paper is, and the most points there may be. */
  step?: number;
  thicknessMm?: number;
  points?: number;
  /** The paper's stiffness, 0..1. With it the paper's thickness and stiffness decide how it crumples (feel.ts); without, every paper crumples alike. */
  stiffness?: number;
  /** 0 plain card .. 1 a glued piece on it, at card mm. */
  solid(x: number, y: number): number;
  /** 0 bare paper .. 1 something to look at that will stay on (absent = solid). The ball likes to lie with that upwards. */
  sight?(x: number, y: number): number;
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
  /** feel.ts, where the paper was told. */
  feel?: number;
}
/** Moments of the film, s. */
export interface Marks {
  /** The end of every press. */
  presses: number[];
  /** The ball leaves the hand, hits the desk (each time), lies still, is taken hold of again. */
  release: number;
  hits: number[];
  still: number;
  taken: number;
  open: number;
  smooth: number;
}
/** Told on the way. */
export interface StoryNews {
  /** The flat sheet, before its first frame. */
  sheet?(s: Sheet): void;
  /** How sharply every hinge has been bent, after each press; `done` with the last one: the ball is made. */
  pressed?(s: Sheet, peak: Float32Array, done: boolean): void;
  /** The throw is worked out (before its first frame). */
  marks?(m: Marks): void;
  /** So much of the work is done, 0..1. */
  far?(share: number): void;
}

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** The two strokes of the palm over a 127 x 177.8 card: from, to; and where the fingers point. */
const STROKES: [number, number, number, number, number][] = [
  [-18, -125, 8, 105, 0.12],
  [-105, 40, 100, -35, 0.75],
];
const PALM = 52;

/** Radius of the finished ball (mm). */
export const ballRadius = (w: number, h: number): number => 29.5 * Math.sqrt((w * h) / (127 * 177.8));
/** How long it lies there before it is taken up again, s. */
const LIES_S = 1.45;
/** What must be in view for the throw, mm from the middle of the card to each side, for a 5 x 7 inch card. */
export const THROW_MM = { x: 186, y: 130 };
/** The eye above the desk: EYE_MM of edge.ts (importing that would bring the maps of the renderer into the worker). */
export const EYE = 620;
/** A large card is thrown higher and farther, so it is watched from higher up. */
export const eyeOver = (w: number, h: number): number => EYE * Math.max(1, Math.sqrt((w * h) / (127 * 177.8)));

/** Smoothed, and somebody is still waiting for the card: the palm goes over it again. `t`: since it began, s; null = it is done. */
export function oneMoreStroke(t: number, w: number, h: number): [Hand, Hand] | null {
  const IN = 0.4, OVER = 1.05, OUT = 0.35;
  if (t >= IN + OVER + OUT) return null;
  const [x0, y0, x1, y1, turn] = STROKES[0];
  const sx = w / 127, sy = h / 177.8;
  const come = ease(t / IN), u = ease((t - IN) / OVER), go = ease((t - IN - OVER) / OUT);
  const down = come * (1 - go);
  const none: Hand = { x: -400 * sx, y: -300 * sy, z: 90, turn: 0, curl: 0, on: 0 };
  return [none, { x: mix(mix(150, x0, come), x1, u) * sx + 60 * sx * go, y: (mix(y0 - 90 * (1 - come), y1, u) + 60 * go) * sy, z: 7 + 70 * (1 - down), turn, curl: 0, on: Math.min(1, down * 3) }];
}

interface Plate { n: V3; at: number }
/** The inside of a closing hand: flat plates all round, each a little further in or out than its neighbours. */
function grip(rnd: () => number, count: number, rough = 0.2): Plate[] {
  const turn = rnd() * 7, tilt = rnd() * 7;
  const c = Math.cos(tilt), s = Math.sin(tilt);
  return Array.from({ length: count }, (_, i) => {
    const z = 1 - (2 * i + 1) / count;
    const r = Math.sqrt(1 - z * z);
    const a = i * 2.399963 + turn + (rnd() - 0.5) * 0.5;
    const x = r * Math.cos(a), y = r * Math.sin(a);
    return { n: [x, y * c - z * s, y * s + z * c], at: 1 + (rnd() - 0.5) * rough };
  });
}

/** The room the hands leave the paper: half axes (across from hand to hand, away from the person, up). */
type Room = [number, number, number];
interface Part {
  /** Steps of the simulation, and how long they take in the film. */
  steps: number;
  seconds: number;
  /** The room at the end of it, and how high its middle is. */
  to: Room;
  up: number;
  /** The hands turn the paper: about this axis by this angle; 'roll' = over to a side where there is something to see. */
  turn?: [V3, number] | 'roll';
  /** Which press this belongs to. */
  press: number;
}

const middle = (x: ArrayLike<number>): V3 => {
  const c: V3 = [0, 0, 0];
  for (let i = 0; i < x.length; i++) c[i % 3] += x[i];
  return c.map((v) => v / (x.length / 3)) as V3;
};
const lowest = (x: ArrayLike<number>): number => {
  let low = Infinity;
  for (let i = 2; i < x.length; i += 3) low = Math.min(low, x[i]);
  return low;
};

/** All of it at once. */
export function runStory(input: StoryInput, emit: (f: StoryFrame) => void, tell: StoryNews = {}, hurry: () => boolean = () => false): StoryResult {
  const it = storyOf(input, emit, tell, hurry);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/**
 * The same in small pieces, so that whoever runs it can listen in between. As soon as `hurry` says so nobody is looking any more: no
 * more frames, no throw, and longer steps to the same end. Not in the presses: with fewer steps the first grab digs less, and the middle of
 * the sheet stayed without a fold.
 */
export function* storyOf(input: StoryInput, emit: (f: StoryFrame) => void, tell: StoryNews, hurry: () => boolean): Generator<void, StoryResult> {
  const { w, h, seed } = input;
  const sight = input.sight ?? input.solid;
  /** The next of `n` steps after `s`. */
  const next = (s: number, n: number, stride: number): number => (s >= n ? n + 1 : Math.min(n, s + (hurry() ? stride : 1)));
  const big = Math.sqrt((w * h) / (127 * 177.8));
  const feel = input.stiffness === undefined ? undefined : feelOf(input.thicknessMm ?? CARD_THICK, input.stiffness) || undefined;
  const way = temperFor(temperOf(seed, w, h), feel);
  const sheet = makeSheet(w, h, input.step ?? stepFor(w, h, input.thicknessMm, input.points, way.size), seed, way.folds);
  const cloth = new Cloth(sheet, input.solid, seed + 1);
  for (let k = 0; k < cloth.yieldAt.length; k++) cloth.yieldAt[k] *= way.stands;
  tell.sheet?.(sheet);
  const { mat, bend } = sheet;
  const n = cloth.n;
  const m = n * 3;
  const rnd = mulberry(seed + 2);
  const R = ballRadius(w, h);

  let time = 0;
  const away = (side: number): Hand => ({ x: side * 260 * big, y: -170 * big, z: 60 * big, turn: side * 0.6, curl: 0.2, on: 0 });
  const hands: [Hand, Hand] = [away(-1), away(1)];
  const snap = (phase: Phase, pos: ArrayLike<number> = cloth.x) => hurry() || emit({ phase, time, pos: Float32Array.from(pos), hands: [{ ...hands[0] }, { ...hands[1] }] });
  /** A hand on its way from where it is to `to`; call the result with 0..1. */
  const moving = (k: 0 | 1, to: Partial<Hand>) => {
    const from = { ...hands[k] };
    const goal = { ...from, ...to };
    return (u: number) => {
      const q = ease(u);
      hands[k] = { x: mix(from.x, goal.x, q), y: mix(from.y, goal.y, q), z: mix(from.z, goal.z, q), turn: mix(from.turn, goal.turn, q), curl: mix(from.curl, goal.curl, q), on: goal.on || u < 1 ? 1 : 0 };
    };
  };
  /** The palm of a hand whose finger tips are at (x, y): the tips are this far ahead of it. */
  const byTips = (x: number, y: number, z: number, turn: number, curl: number): Hand => {
    const reach = 66 * (1 - 0.5 * curl);
    return { x: x + Math.sin(turn) * reach, y: y - Math.cos(turn) * reach, z, turn, curl, on: 1 };
  };

  // ---- the hands come in and take hold of the sheet at its sides
  snap('squeeze');
  /** The hands round a room: the finger tips reach a little way over its sides. */
  const holding = (k: 0 | 1, room: Room, swing = 0, lead = 0, lift = 0): Hand => {
    const side = k ? 1 : -1;
    const curl = 0.12 + 0.75 * ease((74 * big - room[0]) / (44 * big));
    const c = Math.cos(swing), s = Math.sin(swing);
    const x = side * (room[0] - 0.34 * Math.min(room[0], 48 * big)), y = side * lead - 4 * big;
    return { ...byTips(x * c - y * s, x * s + y * c, (9 + 0.3 * room[2]) * (1 + lift), side * (1.2 - 0.25 * curl) + swing, curl), lift };
  };
  const flat: Room = [w * 0.58, h * 0.62, 13 * big];
  const START_UP = 6 * big;
  // The big folds come first, the small crinkles after. So the hands start wide enough that even the corners have room (they were shoved in at
  // once and crinkled while the sheet still lay flat), and a push reaches right through the sheet before it folds: more rounds at first.
  const WIDER = 1.2, REACH = 18, BIG_FOLDS = 0.3;
  {
    const l = moving(0, holding(0, flat)), r = moving(1, holding(1, flat));
    for (let f = 1; f <= 14; f++) {
      time += 0.42 / 14;
      l(f / 14);
      r(Math.max(0, f - 1.5) / 12.5);
      snap('squeeze');
    }
  }

  // ---- four presses. Two hands push the paper together from both sides, let it spring back a little, turn it, push again. Only the
  // way from hand to hand gets shorter: up and away from the person it gives way, so it folds in another direction each time.
  const GRIPS = 4;
  const grips = Array.from({ length: GRIPS }, () => grip(rnd, 18, way.rough));
  // the first grab: fingertips dig into the sheet from both sides, hard enough to start its folds in every direction
  const poke = new Float32Array(n);
  for (let k = 0; k < 14; k++) {
    const px = (rnd() - 0.5) * w * 0.86, py = (rnd() - 0.5) * h * 0.86;
    const r = (7 + rnd() * 6) * big;
    const push = (k % 2 ? 0.55 : 1) * (0.7 + 0.35 * rnd()) * way.grab * big * (k % 2 ? -1 : 1);
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(mat[i * 2] - px, mat[i * 2 + 1] - py) / r;
      if (d < 1) poke[i] += push * (1 - d * d);
    }
  }
  // (as round as the sheet allows: a vault from top to bottom laid the first folds straight across it, and all later ones along those)
  const dome = Float32Array.from({ length: n }, (_, i) => 0.24 * big * Math.max(0, 1 - (mat[i * 2] / (w / 2) - way.bulge[0]) ** 2 - (mat[i * 2 + 1] / (h / 2) - way.bulge[1]) ** 2));
  // where it is folded straight across: which hinges, and how sharply
  const creased: { k: number; to: number }[] = [];
  for (let k = 0; k < bend.length / 4; k++) {
    const a = bend[k * 4 + 2], e = bend[k * 4 + 3];
    for (const f of way.folds) if (onFold(f, mat[a * 2], mat[a * 2 + 1]) && onFold(f, mat[e * 2], mat[e * 2 + 1])) creased.push({ k, to: f.up * f.bend });
  }
  // (the first press takes the same share of a sheet that lies as of one that stands)
  const b = big, H = h / big / 177.8, W = w / big / 127;
  const PARTS: Part[] = [
    { press: 0, steps: 215, seconds: 0.72, to: [37 * b * W, 96 * b * H, 29 * b], up: 17 * b },
    { press: 0, steps: 34, seconds: 0.17, to: [46 * b * W, 100 * b * H, 34 * b], up: 21 * b },
    { press: 1, steps: 66, seconds: 0.36, to: [104 * b, 66 * b, 48 * b], up: 32 * b, turn: [[0.08, 0.1, 1], 1.42 + 0.2 * rnd()] },
    { press: 1, steps: 180, seconds: 0.56, to: [36 * b, 46 * b, 36 * b], up: 32 * b },
    { press: 1, steps: 32, seconds: 0.16, to: [44 * b, 50 * b, 40 * b], up: 34 * b },
    { press: 2, steps: 66, seconds: 0.36, to: [70 * b, 66 * b, 62 * b], up: 48 * b, turn: 'roll' },
    { press: 2, steps: 130, seconds: 0.4, to: [31 * b, 37 * b, 36 * b], up: 36 * b },
    { press: 2, steps: 30, seconds: 0.15, to: [37 * b, 41 * b, 40 * b], up: 37 * b },
    { press: 3, steps: 60, seconds: 0.32, to: [54 * b, 52 * b, 50 * b], up: 42 * b, turn: 'roll' },
    { press: 3, steps: 150, seconds: 0.44, to: [R * 0.94, R * 1.0, R * 1.0], up: R + 3 * b },
    { press: 3, steps: 30, seconds: 0.12, to: [R * 0.96, R * 1.0, R * 1.0], up: R + 3 * b },
  ];
  for (const part of PARTS) if (part.press > 1 && !part.turn) part.to = part.to.map((v) => v * way.room) as Room;
  // (a step in the hands takes about five times as long as one on the desk, where nothing touches itself)
  const OP = 400, SM = 170, REST = 160, ON_DESK = 0.2;
  const work = PARTS.reduce((s, p) => s + p.steps, 0) + ON_DESK * (OP + STROKES.length * SM + REST);
  let did = 0;
  const far = (steps: number) => tell.far?.(Math.min(1, (did += steps) / work));
  /** How it is turned by now, against how it lay on the desk. */
  let turned: Quat = [0, 0, 0, 1];
  const marks: Marks = { presses: [], release: 0, hits: [], still: 0, taken: 0, open: 0, smooth: 0 };
  let room: Room = [flat[0] * WIDER, flat[1] * WIDER, flat[2]], up = START_UP;
  /** The room as the hands that are drawn show it: they lie on the sheet's sides from the start. */
  let shown: Room = [...flat];
  const squeezed = (limit: Room, at: V3, plates: Plate[], tight: number, pull: number) => (x: Float64Array): void => {
    const [A, B, C] = limit;
    const most = (0.75 / Math.max(A, B, C)) * big;
    for (const { n: [nx, ny, nz], at: lim } of plates) {
      const px = nx / A, py = ny / B, pz = nz / C;
      const qx = nx * A, qy = ny * B, qz = nz * C;
      const off = lim * tight + px * at[0] + py * at[1] + pz * at[2];
      for (let i = 0; i < m; i += 3) {
        const d = x[i] * px + x[i + 1] * py + x[i + 2] * pz - off;
        if (d > 0) {
          const k = d * 0.3 < most ? d * 0.3 : most;
          x[i] -= qx * k;
          x[i + 1] -= qy * k;
          x[i + 2] -= qz * k;
        }
      }
    }
    for (let i = 2; i < m; i += 3) x[i] = Math.max(0, x[i] - pull);
  };
  for (const [index, part] of PARTS.entries()) {
    const from = room, seenFrom = shown, low = up;
    const each = Math.max(5, Math.round(part.steps / Math.max(1, part.seconds * 50)));
    const closing = !part.turn && part.to[0] < from[0];
    let before = 0;
    let turn: [V3, number] | null = part.turn === 'roll' ? null : part.turn ?? null;
    if (part.turn === 'roll') {
      const seen = views(sheet, sight, cloth.x);
      const first = rnd() * 7;
      const ways = Array.from({ length: 8 }, (_, i): [V3, number] => [[Math.cos(first + i * 0.7854), Math.sin(first + i * 0.7854), 0.45], 1.35 + 0.3 * rnd()]);
      turn = ways.map((way) => ({ way, worth: seen(qAxis(way[0], way[1])) })).reduce((p, q) => (q.worth > p.worth ? q : p)).way;
    }
    for (let s = 1; s <= part.steps; s++) {
      yield;
      far(1);
      const u = s / part.steps;
      // (a press starts hard and dies away against the paper; opening and turning start and end softly)
      const q = closing ? 1 - (1 - u) ** 1.7 : ease(u);
      room = [0, 1, 2].map((k) => mix(from[k], part.to[k], q)) as Room;
      shown = [0, 1, 2].map((k) => mix(seenFrom[k], part.to[k], q)) as Room;
      up = mix(low, part.to[2] ? part.up : low, ease(u));
      if (turn) {
        const a = turn[1] * ease(u);
        const step = qAxis(turn[0], a - before);
        before = a;
        turned = qMul(step, turned);
        const c = middle(cloth.x);
        cloth.carry(qMat(step), c, [c[0] * 0.95, c[1] * 0.95, c[2] + (up - c[2]) * 0.06]);
      }
      const digging = index === 0 && u < 0.6;
      if (index === 0) for (const { k, to } of creased) if (Math.abs(cloth.rest[k]) < Math.abs(to) * u * 0.6) (cloth.rest[k] = to * u * 0.6), (cloth.peak[k] = Math.abs(cloth.peak[k]) > Math.abs(to * u) ? cloth.peak[k] : to * u);
      const push = squeezed(room, [0, 0, up], grips[part.press], 1, index < 2 ? 0.02 : 0.004);
      cloth.step(
        (x) => {
          // (pushed from both sides on a desk it can only go up in the middle: the printed side comes to be the outside)
          if (digging) for (let i = 0; i < n; i++) x[i * 3 + 2] += poke[i] + dome[i];
          push(x);
          if (closing && index > 2 && u < 0.3 && way.nips) {
            for (const { n: [nx, ny, nz] } of grips[part.press].slice(0, way.nips)) {
              // (a finger tip digs into the ball: the paper nearest to it goes in)
              let far = -Infinity, top = 0;
              for (let i = 0; i < m; i += 3) { const d = x[i] * nx + x[i + 1] * ny + (x[i + 2] - up) * nz; if (d > far) (far = d), (top = i); }
              for (let i = 0; i < m; i += 3) { const d = Math.hypot(x[i] - x[top], x[i + 1] - x[top + 1], x[i + 2] - x[top + 2]) / (9 * big); if (d < 1) { const k = way.dig * big * (1 - d * d); x[i] -= nx * k; x[i + 1] -= ny * k; x[i + 2] -= nz * k; } }
            }
          }
        },
        { plastic: way.gives, contact: 0.8, keep: 0.8, iters: index ? 6 : Math.round(6 + REACH * (1 - ease(u / BIG_FOLDS))), max: 1.25 * big },
      );
      if (s % each === 0 || s === part.steps) {
        time += (part.seconds * (s % each || each)) / part.steps;
        // turning: the hands go along with the paper, and back for the next grip
        const about = turn ? Math.sin(Math.PI * u) : 0;
        const flatTurn = turn && Math.abs(turn[0][2]) > 0.9;
        for (const k of [0, 1] as const) hands[k] = holding(k, shown, flatTurn ? 0.55 * about : 0.12 * about, flatTurn ? 0 : 20 * big * about, about);
        snap('squeeze');
      }
    }
    if (PARTS[index + 1]?.press !== part.press) {
      marks.presses.push(time);
      tell.pressed?.(sheet, Float32Array.from(cloth.peak), index === PARTS.length - 1);
    }
  }
  const peak = Float64Array.from(cloth.peak);

  // ---- the throw: a short swing back, forward, and out of the hand
  const inHand = middle(cloth.x);
  const back: V3 = [-122 * big, -62 * big, 88 * big], out: V3 = [-88 * big, -44 * big, 112 * big];
  const { body } = bodyOf(cloth.x);
  const thrown = hurry() ? null : yield* bestThrow(cloth, sheet, body, out, big, eyeOver(w, h), rnd, sight);
  const flight: Flight = thrown?.flight ?? { poses: [{ p: out, q: [0, 0, 0, 1] }], hits: [], seconds: 0 };
  const launch: Launch = thrown?.launch ?? { v: [0, 0, 0], w: [0, 0, 0], turn: [0, 0, 0, 1] };
  const SWING = 0.3, FORWARD = 0.1;
  const swingTurn = launch.turn;
  marks.release = time + SWING + FORWARD;
  marks.hits = flight.hits.map((x) => marks.release + x.t);
  marks.still = marks.release + flight.seconds;
  marks.taken = marks.still + LIES_S;
  if (thrown) tell.marks?.(marks);
  const rigid = Float64Array.from(cloth.x, (v, i) => v - inHand[i % 3]);
  const posed = (shape: ArrayLike<number>, q: Quat, p: V3, touching: boolean): Float32Array => {
    const o = new Float32Array(m), r = qMat(q);
    for (let i = 0; i < m; i += 3) for (let k = 0; k < 3; k++) o[i + k] = r[k * 3] * shape[i] + r[k * 3 + 1] * shape[i + 1] + r[k * 3 + 2] * shape[i + 2] + p[k];
    const low = lowest(o);
    if (low < 0 || touching) for (let i = 2; i < m; i += 3) o[i] -= low;
    return o;
  };
  /** The right hand round a ball at `p`. */
  const cupped = (p: V3, turn = 0.45): Hand => ({ ...byTips(p[0] - 12 * big, p[1] + 20 * big, Math.max(12 * big, p[2] - 6 * big), turn, 0.8) });
  {
    const leave = moving(0, away(-1));
    const steps = thrown ? Math.round((SWING + FORWARD) * 60) : 0;
    const own = moving(1, cupped(inHand));
    for (let f = 1; f <= steps; f++) {
      const t = (f / steps) * (SWING + FORWARD);
      time = marks.release - (SWING + FORWARD) + t;
      let p: V3;
      if (t < SWING) {
        const u = ease(t / SWING);
        p = [0, 1, 2].map((k) => mix(inHand[k], back[k], u)) as V3;
        own(Math.min(1, (t / SWING) * 2.5));
        if (t > SWING * 0.4) hands[1] = cupped(p);
        else hands[1] = { ...hands[1], x: hands[1].x + p[0] - inHand[0], y: hands[1].y + p[1] - inHand[1] };
      } else {
        // (ends with the speed the ball leaves with)
        const u = (t - SWING) / FORWARD, u2 = u * u, u3 = u2 * u;
        p = [0, 1, 2].map((k) => back[k] * (2 * u3 - 3 * u2 + 1) + out[k] * (3 * u2 - 2 * u3) + launch.v[k] * FORWARD * (u3 - u2)) as V3;
        hands[1] = cupped(p);
      }
      leave(Math.min(1, t / 0.32));
      snap('throw', posed(rigid, qPart(swingTurn, ease(t / (SWING + FORWARD))), p, false));
    }
  }

  // ---- it flies, bounces, rolls; and as nothing presses on it any more, it opens a little by itself, a fold at a time
  const kept = (p: number, share: number) => Math.sign(p) * Math.max(0, Math.abs(p) - way.dead * share) * (1 - (1 - way.keep) * share);
  const wavy = wavesOf(way, seed, mat);
  const PATCHES = 16;
  const patch = Array.from({ length: PATCHES }, () => ({ x: (rnd() - 0.5) * w, y: (rnd() - 0.5) * h, at: rnd() ** 1.7 - 0.12, by: 0.45 + 0.45 * rnd(), rock: (0.03 + 0.05 * rnd()) * (rnd() < 0.5 ? -1 : 1), way: rnd() * Math.PI }));
  const patchOf = new Uint8Array(peak.length);
  for (let k = 0; k < peak.length; k++) {
    const e = bend[k * 4 + 2];
    let near = Infinity;
    patch.forEach((p, i) => {
      const d = Math.hypot(mat[e * 2] - p.x, mat[e * 2 + 1] - p.y);
      if (d < near) (near = d), (patchOf[k] = i);
    });
  }
  const eased = new Float32Array(PATCHES);
  /** (a ball that nobody holds is looser than its folds alone would have it) */
  const SLACK = 0.62;
  /** `t`: since it lies still, s (it is let go before that: then < 0). */
  const relax = (t: number) => {
    // each part of it slips open in a jerk of its own; under the jerks all of it creeps
    patch.forEach((p, i) => (eased[i] = 0.1 * ease((t + flight.seconds) / 1) + 0.12 * ease(t / LIES_S) + p.by * ease((t - p.at) / 0.07)));
    for (let k = 0; k < peak.length; k++) cloth.rest[k] = kept(peak[k], eased[patchOf[k]]) * (1 - SLACK * eased[patchOf[k]]);
  };
  const LOOSE = { plastic: 0, contact: 0.8, keep: 0.8, iters: 6, max: 1.2 * big };
  let last = { p: out, q: swingTurn };
  {
    const follow = moving(1, { x: hands[1].x + 46 * big, y: hands[1].y + 34 * big, z: 96 * big });
    let gone: ((u: number) => void) | null = null;
    for (const [f, pose] of flight.poses.entries()) {
      if (!f || hurry()) continue;
      yield;
      relax(f / 60 - flight.seconds);
      // (it hardly shows in the air; when it lies there it does)
      for (let k = 0; k < (f < 24 ? 1 : 2); k++) cloth.step(() => {}, LOOSE);
      const c = middle(cloth.x);
      const shape = Float64Array.from(cloth.x, (v, i) => v - c[i % 3]);
      time = marks.release + f / 60;
      if (f <= 7) follow(f / 7);
      else (gone ??= moving(1, { ...away(1), x: 150 * big, y: -260 * big }))(Math.min(1, (f - 7) / 22));
      last = { p: pose.p, q: pose.q };
      snap('throw', posed(shape, last.q, pose.p, pose.p[2] < R * 1.02 && f > flight.poses.length * 0.75));
    }
    turned = qMul(last.q, turned);
    const c = middle(cloth.x);
    cloth.carry(qMat(last.q), c, last.p);
    const low = lowest(cloth.x);
    for (let i = 2; i < m; i += 3) cloth.x[i] -= low;
    cloth.still();
  }
  const table = (x: Float64Array, fall: number) => {
    for (let i = 2; i < m; i += 3) {
      const z = x[i] - fall;
      x[i] = z < 0 ? 0 : z;
    }
  };
  // ---- it lies there and stirs; after a moment a hand comes for it
  const HAND_FROM = LIES_S - 0.4, HAND_FOR = 0.4;
  {
    const frames = Math.round((marks.taken - marks.still) * 60);
    let reach: ((u: number) => void) | null = null;
    hands[1] = { ...away(1), x: 290 * big, y: -190 * big, turn: 0.7 };
    for (let f = 1; f <= frames && !hurry(); f++) {
      yield;
      relax(f / 60);
      // (every jerk pushes it over a little: it rocks on what it lies on)
      for (const p of patch) {
        const a = ease((f / 60 - p.at) / 0.1) - ease(((f - 1) / 60 - p.at) / 0.1), b2 = ease((f / 60 - p.at - 0.1) / 0.16) - ease(((f - 1) / 60 - p.at - 0.1) / 0.16);
        const by = p.rock * (a - 0.7 * b2);
        if (!by) continue;
        const c = middle(cloth.x), foot: V3 = [c[0], c[1], 0], q = qAxis([Math.cos(p.way), Math.sin(p.way), 0], by);
        turned = qMul(q, turned);
        cloth.carry(qMat(q), foot, foot);
      }
      for (let k = 0; k < 5; k++) cloth.step((x) => table(x, 0.012), { ...LOOSE, keep: 0.76 });
      time = marks.still + f / 60;
      if (f / 60 > HAND_FROM) {
        const c = middle(cloth.x);
        reach ??= moving(1, cupped([c[0], c[1], c[2]], 0.6));
        reach((f / 60 - HAND_FROM) / HAND_FOR);
      }
      snap('lie');
    }
  }

  // ---- picked up (the fingers close on it: it gives a little), brought back and turned right side up on the way
  const HELD_UP = 10 * big;
  const FETCH = 0.62;
  {
    const c = middle(cloth.x);
    const ext = [0, 1, 2].map((k) => {
      let v = 0;
      for (let i = k; i < m; i += 3) v = Math.max(v, Math.abs(cloth.x[i] - c[k]));
      return v;
    });
    const fingers = grip(rnd, 14);
    if (hurry()) relax(LIES_S);
    for (let s = 1; s <= 24 && !hurry(); s++) {
      const t = 1.04 - 0.16 * ease(s / 24);
      cloth.step(squeezed([ext[0] * t, ext[1] * t, ext[2] * 1.05], c, fingers, 1, 0.012), LOOSE);
      if (s % 4 === 0) (time += 1 / 60), snap('lie');
    }
    const from = middle(cloth.x);
    const shape = Float64Array.from(cloth.x, (v, i) => v - from[i % 3]);
    const home = qBack(turned);
    const there = posed(shape, home, [0, 0, 0], true);
    const to: V3 = [0, 0, middle(there)[2] + HELD_UP];
    const second = moving(0, { x: -96 * big, y: -48 * big, z: 60 * big, turn: -0.9, curl: 0.5, on: 1 });
    const frames = Math.round(FETCH * 60);
    for (let f = 1; f <= frames && !hurry(); f++) {
      const u = ease(f / frames);
      const p: V3 = [mix(from[0], to[0], u), mix(from[1], to[1], u), mix(from[2], to[2], u) + 190 * big * u * (1 - u)];
      time += 1 / 60;
      hands[1] = cupped(p, mix(0.6, 0.9, u));
      if (f > frames * 0.45) second((f / frames - 0.45) / 0.55);
      snap('fetch', posed(shape, qPart(home, ease((f / frames - 0.06) / 0.9)), p, false));
    }
    cloth.carry(qMat(home), from, to);
    cloth.still();
  }

  // ---- open out: two hands hold it at two corners and pull, take hold again, pull again. Every crease keeps part of its angle, the
  // weak ones none; between the pulls it springs back.
  const edgeness = new Float32Array(n);
  for (let i = 0; i < n; i++) edgeness[i] = Math.max(Math.abs(mat[i * 2]) / (w / 2), Math.abs(mat[i * 2 + 1]) / (h / 2)) ** 4;
  // How near a hinge is to a corner (1 = at it). The fingers that pull the card open hold it by its corners and bend those up; the
  // palm that smooths it afterwards never quite reaches them, so they keep more of their bends.
  const corner = new Float32Array(peak.length);
  for (let k = 0; k < peak.length; k++) {
    const a = bend[k * 4 + 2], e = bend[k * 4 + 3];
    const cx = w / 2 - Math.abs(mat[a * 2] + mat[e * 2]) / 2, cy = h / 2 - Math.abs(mat[a * 2 + 1] + mat[e * 2 + 1]) / 2;
    corner[k] = 1 - ease(Math.hypot(cx, cy) / (46 * big));
    cloth.yieldAt[k] *= 1 - 0.85 * corner[k]; // (pinched between finger and thumb)
  }
  // (a corner that stands up needs less room on the table: nothing pulls it flat again)
  const HOLD = 0.0012;
  const hold = new Float32Array(n);
  for (let i = 0; i < n; i++) hold[i] = HOLD * ease(Math.hypot(w / 2 - Math.abs(mat[i * 2]), h / 2 - Math.abs(mat[i * 2 + 1])) / (40 * big));
  const pinch: { i: number; up: number }[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const lift = (9 + 11 * rnd()) * big, r = (16 + 14 * rnd()) * big;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(mat[i * 2] - (sx * w) / 2, mat[i * 2 + 1] - (sy * h) / 2) / r;
      if (d < 1) pinch.push({ i: i * 3 + 2, up: lift * (1 - d) });
    }
  }
  // what the pinching bends for good comes on top of what the ball left
  const extra = new Float64Array(peak.length);
  const wanted = new Float64Array(peak.length);
  const setRest = (share: (k: number) => number, more: number, now: (k: number) => number = () => 1) => {
    for (let k = 0; k < peak.length; k++) {
      if (corner[k] > 0.15) extra[k] += cloth.rest[k] - wanted[k];
      cloth.rest[k] = wanted[k] = (kept(peak[k], share(k)) + extra[k] * more) * now(k);
    }
  };
  wanted.set(cloth.rest);

  /** Each pull: when (0..1), where the hands hold (material, -1..1), how far apart they get it (share of the flat card). */
  const PULLS: { from: number; to: number; hold: [[number, number], [number, number]]; x: number; y: number }[] = [
    { from: 0, to: 0.3, hold: [[-1, 0.25], [1, -0.1]], x: 0.86, y: 0.62 },
    { from: 0.34, to: 0.64, hold: [[-0.85, -1], [0.85, 1]], x: 0.95, y: 0.93 },
    { from: 0.69, to: 1, hold: [[-0.9, 1], [0.9, -1]], x: 1, y: 1 },
  ];
  const at = (q: readonly [number, number]): number => {
    let best = 0, near = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(mat[i * 2] - (q[0] * w) / 2, mat[i * 2 + 1] - (q[1] * h) / 2);
      if (d < near) (near = d), (best = i);
    }
    return best;
  };
  const held = PULLS.map((p) => {
    const ids = p.hold.map(at);
    // how firmly a point goes along with one of the two hands
    const firm = Float32Array.from({ length: n }, (_, i) => Math.max(...ids.map((k) => Math.max(0, 1 - Math.hypot(mat[i * 2] - mat[k * 2], mat[i * 2 + 1] - mat[k * 2 + 1]) / (46 * big)) ** 2)));
    return { ids, firm };
  });
  const OPEN_S = 1.9;
  marks.open = time;
  let handed = -1;
  let grab: [(u: number) => void, (u: number) => void] | null = null;
  for (let s = 1, c = 1; s <= OP; s = next(s, OP, 3), c++) {
    yield;
    far(ON_DESK * (hurry() ? 3 : 1));
    const t = s / OP;
    const share = 0.72 * ease(t * 1.6);
    if (c % 4 === 1) setRest((k) => Math.max(share, eased[patchOf[k]]), 1, (k) => 1 - SLACK * eased[patchOf[k]] * (1 - ease(t * 2)));
    const late = ease((t - 0.45) / 0.25);
    const pinching = ease((t - 0.3) / 0.2) * ease((1 - t) / 0.12) * 0.3;
    const g = PULLS.findIndex((p) => t <= p.to + (p.to < 1 ? 0.02 : 1));
    const p = PULLS[g];
    const u = (t - p.from) / (p.to - p.from);
    // a pull: quick to grow, held, let go
    const tug = u < 0 ? 0 : ease(u / 0.7) * ease((1.04 - u) / 0.16);
    const all = 0.0004 + 0.0046 * ease((t - 0.1) / 0.6) * (0.3 + 0.7 * tug) * (1 - 0.75 * ease((t - 0.72) / 0.1));
    cloth.step(
      (x) => {
        for (let i = 0; i < n; i++) {
          const inner = 1 - late * (1 - hold[i] / HOLD);
          const k = Math.min(0.03, all * (0.35 + 2.2 * edgeness[i])) * inner + 0.07 * tug * held[g].firm[i];
          x[i * 3] += (mat[i * 2] * p.x - x[i * 3]) * k;
          x[i * 3 + 1] += (mat[i * 2 + 1] * p.y - x[i * 3 + 1]) * k;
          x[i * 3 + 2] += (8 - x[i * 3 + 2]) * k * 0.6;
        }
        if (pinching > 0) for (const q of pinch) if (x[q.i] < q.up) x[q.i] += (q.up - x[q.i]) * pinching;
        table(x, 0.02);
      },
      { plastic: pinching > 0.05 ? 0.2 : 0, contact: t < 0.4 ? 0.35 : 0, keep: 0.86, iters: 6, max: 1.6 * big },
    );
    if (s % 5 === 0 && !hurry()) {
      time += (OPEN_S * 5) / OP;
      // the hands: with the paper where they hold it, and across to the next hold in between
      const tips = (k: 0 | 1): Hand => {
        const i = held[g].ids[k] * 3;
        const side = k ? 1 : -1, high = p.hold[k][1];
        return byTips(cloth.x[i] - side * 6 * big, cloth.x[i + 1], cloth.x[i + 2] + 7, side * (1.25 + 0.5 * high), 0.35);
      };
      if (handed !== g) (handed = g), (grab = [moving(0, tips(0)), moving(1, tips(1))]);
      const near = (t - (g ? PULLS[g - 1].to + 0.02 : 0)) / 0.07;
      if (near < 1) grab!.forEach((go) => go(near));
      else (hands[0] = tips(0)), (hands[1] = tips(1));
      if (near > 0 && near < 1) hands.forEach((q) => (q.lift = Math.sin(Math.PI * near)));
      snap('open');
    }
  }

  // ---- smooth: two strokes of the palm. Where it presses the sheet lies flat on the desk, and behind it the creases come up again,
  // a little weaker than before
  const smoothed = new Float32Array(peak.length), pressed = new Float32Array(peak.length);
  const settleShare = (k: number, share: number) => share - 0.65 * corner[k] * Math.min(1, share);
  const STROKE_S = 0.98;
  // (a pleat that is still folded over is drawn out: a point of it goes back to its place)
  const pleat = new Float32Array(n);
  const { tris } = sheet;
  const unpleat = () => {
    for (let i = 0; i < n; i++) pleat[i] *= 0.9;
    const x = cloth.x;
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t] * 3, e = tris[t + 1] * 3, c = tris[t + 2] * 3;
      if ((x[e] - x[a]) * (x[c + 1] - x[a + 1]) - (x[e + 1] - x[a + 1]) * (x[c] - x[a]) < 0) pleat[tris[t]] = pleat[tris[t + 1]] = pleat[tris[t + 2]] = 0.05;
    }
  };
  marks.smooth = time;
  const palmAt = (px: number, py: number, down: number, turn: number): Hand => ({ x: px, y: py, z: 7 + 58 * (1 - down), turn, curl: 0, on: 1 });
  // (the other hand holds the card by its side as long as the first stroke lasts)
  const steady = moving(0, { x: -w / 2 - 64 * big, y: 12 * big, z: 7, turn: -1.36, curl: 0, on: 1 });
  let aside: ((u: number) => void) | null = null;
  for (const [stroke, [x0, y0, x1, y1, turn]] of STROKES.entries()) {
    const sx = w / 127, sy = h / 177.8;
    // (over to where the stroke begins)
    const over = moving(1, palmAt(x0 * sx, y0 * sy, 0, turn));
    for (let f = 1; f <= 12; f = next(f, 12, 3)) {
      yield;
      for (let q = 0; q < 2; q++)
        cloth.step((x) => {
          for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) x[i * 3 + c] += (mat[i * 2 + c] - x[i * 3 + c]) * hold[i];
          table(x, 0.0025);
        }, { plastic: 0, contact: 0, keep: 0.85, iters: 7, max: 0.8 * big });
      time += 0.2 / 12;
      over(f / 12);
      if (stroke) (aside ??= moving(0, { x: -w / 2 - 210 * big, y: -40 * big, z: 70 * big, on: 0 }))(f / 12);
      else steady(f / 12);
      snap('smooth');
    }
    for (let s = 1, c = 1; s <= SM; s = next(s, SM, 3), c++) {
      yield;
      far(ON_DESK * (hurry() ? 3 : 1));
      const u = s / SM;
      const px = mix(x0, x1, ease(u)) * sx, py = mix(y0, y1, ease(u)) * sy;
      const down = ease(u * 6) * ease((1 - u) * 6);
      const reach = PALM * big;
      if (c % 8 === 1) unpleat();
      if (c % 4 === 1) {
        for (let k = 0; k < peak.length; k++) {
          const e = bend[k * 4 + 2];
          const dx = (cloth.x[e * 3] - px) / reach, dy = (cloth.x[e * 3 + 1] - py) / reach;
          const d2 = dx * dx + dy * dy;
          if (d2 < 1) smoothed[k] = Math.min(1, smoothed[k] + 0.32 * down * (1 - d2));
          // (what is under the hand now; it fades once the hand has passed)
          pressed[k] = Math.max(d2 < 1 ? down * Math.min(1, 1.8 * (1 - d2)) : 0, pressed[k] * 0.8);
        }
        setRest((k) => settleShare(k, 0.72 + 0.28 * Math.max(smoothed[k], ((stroke + u) / 2) * 0.6)), 0.9, (k) => 1 - 0.72 * pressed[k]);
      }
      cloth.step(
        (x) => {
          for (let i = 0; i < n; i++) {
            const dx = (x[i * 3] - px) / reach, dy = (x[i * 3 + 1] - py) / reach;
            const d2 = dx * dx + dy * dy;
            if (d2 < 1) x[i * 3 + 2] *= 1 - 0.5 * down * (1 - d2 * d2);
            x[i * 3] += (mat[i * 2] - x[i * 3]) * (hold[i] + pleat[i]);
            x[i * 3 + 1] += (mat[i * 2 + 1] - x[i * 3 + 1]) * (hold[i] + pleat[i]);
          }
          table(x, 0.0025);
        },
        { plastic: 0, contact: 0, keep: 0.85, iters: 7, max: 0.8 * big },
      );
      if (s % 4 === 0) {
        time += (STROKE_S * 4) / SM;
        hands[1] = palmAt(px, py, down, turn);
        snap('smooth');
      }
    }
  }
  // ---- settle under its own weight
  setRest((k) => settleShare(k, 1), 0.85);
  const leave = moving(1, { ...away(1), z: 90 * big });
  for (let s = 1, up = 0; s <= REST; s = next(s, REST, 3)) {
    const u = ease(s / REST), more = u - up;
    up = u;
    yield;
    far(ON_DESK * (hurry() ? 3 : 1));
    cloth.step(
      (x) => {
        for (let i = 0; i < n; i++) {
          x[i * 3 + 2] += 0.2 * wavy[i] * more; // (it keeps 0.8 of its speed, so this takes it five times as far)
          x[i * 3] += (mat[i * 2] - x[i * 3]) * hold[i];
          x[i * 3 + 1] += (mat[i * 2 + 1] - x[i * 3 + 1]) * hold[i];
        }
        table(x, s < 100 ? 0.0015 : 0.0006);
      },
      { plastic: 0, contact: 0, keep: 0.8, iters: 8, max: 0.8 * big },
    );
    if (s % 8 === 0) {
      time += 0.75 / 20; // (the broad waves come up as the hand leaves: paper that relaxes, not a spring)
      leave(s / 120);
      snap('smooth');
    }
  }
  const z = new Float32Array(n), off = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    z[i] = cloth.x[i * 3 + 2];
    for (let c = 0; c < 2; c++) off[i * 2 + c] = cloth.x[i * 3 + c] - mat[i * 2 + c];
  }
  return { sheet, z, off, peak: Float32Array.from(peak), rest: Float32Array.from(cloth.rest), ...(feel === undefined ? {} : { feel }) };
}

/** How it leaves the hand: speed, spin, and how far the wrist has turned it by then. */
interface Launch { v: V3; w: V3; turn: Quat }

/** Of a few dozen throws the one that ends well in view, soon, and with something of the card's front to see. */
function* bestThrow(cloth: Cloth, sheet: Sheet, body: ReturnType<typeof bodyOf>['body'], from: V3, big: number, eye: number, rnd: () => number, sight: StoryInput['solid']): Generator<void, { flight: Flight; launch: Launch }> {
  const seen = views(sheet, sight, cloth.x);
  let best: { flight: Flight; launch: Launch } | null = null;
  let top = -Infinity;
  const now = seen([0, 0, 0, 1]);
  for (let k = 0; k < 260; k++) {
    if (k % 8 === 7) yield;
    const seconds = (0.3 + 0.05 * rnd()) * Math.sqrt(big);
    const v = aim(from, [mix(52, 92, rnd()) * big, mix(2, 34, rnd()) * big], body.reach * 0.9, seconds);
    const spin = 5 + 11 * rnd(), skew = (rnd() - 0.5) * 1.1;
    const l = Math.hypot(v[0], v[1]);
    const w: V3 = [(-v[1] / l) * spin + skew * 3, (v[0] / l) * spin, skew * 4];
    // (the wrist turns it a little while it swings)
    const turn = qAxis([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], 0.2 + 0.8 * rnd());
    const flight = fly(body, from, v, w, turn);
    const end = flight.poses[flight.poses.length - 1];
    const x = end.p[0] / big, y = end.p[1] / big;
    // how far past the edge of the view it comes on its way (what is higher looks farther out)
    let out = 0;
    for (const { p } of flight.poses) {
      const near = 1 / (1 - p[2] / eye);
      out = Math.max(out, (Math.abs(p[0]) + body.reach) * near / big - THROW_MM.x, (Math.abs(p[1]) + body.reach) * near / big - THROW_MM.y);
    }
    // (and it grows where it lies)
    out = Math.max(out, x + (1.2 * body.reach) / big - THROW_MM.x, Math.abs(y) + (1.2 * body.reach) / big - THROW_MM.y);
    if (best && (out > 0 || x < 60)) continue;
    const shows = seen(end.q);
    const good = 4 * shows + seen(flight.poses[Math.min(flight.poses.length - 1, 26)].q)
      - 0.03 * Math.max(0, Math.abs(x - 122) - 18) - 0.03 * Math.max(0, Math.abs(y - 26) - 30)
      // (it must end where one can see it)
      - 0.2 * Math.max(0, out + 4)
      - 1.2 * Math.max(0, flight.seconds / Math.max(1, Math.sqrt(big)) - 1.25) - (flight.hits.length < 2 ? 0.4 : 0);
    if (good > top) (top = good), (best = { flight, launch: { v, w, turn } });
    // (as much to see as there was in the hand: good enough)
    if (k > 30 && shows > now * 0.9) break;
  }
  return best!;
}

/** How much one sees from above of the printed side when the paper `x` is turned by a `q`: pieces count for more than bare paper. */
function views({ mat, tris }: Sheet, sight: StoryInput['solid'], x: ArrayLike<number>): (q: Quat) => number {
  const c = middle(x);
  let far = 1;
  for (let i = 0; i < x.length; i += 3) far = Math.max(far, Math.hypot(x[i] - c[0], x[i + 1] - c[1], x[i + 2] - c[2]));
  return (q) => {
    const r = qMat(q);
    const N = 22, cell = (far * 2.1) / N;
    const top = new Float32Array(N * N).fill(-Infinity), worth = new Float32Array(N * N);
    for (let t = 0; t < tris.length; t += 3) {
      const [i, j, k] = [tris[t], tris[t + 1], tris[t + 2]];
      const p = [0, 1, 2].map((e) => (x[i * 3 + e] + x[j * 3 + e] + x[k * 3 + e]) / 3 - c[e]);
      const u = [0, 1, 2].map((e) => x[j * 3 + e] - x[i * 3 + e]), v = [0, 1, 2].map((e) => x[k * 3 + e] - x[i * 3 + e]);
      const X = Math.floor((r[0] * p[0] + r[1] * p[1] + r[2] * p[2]) / cell + N / 2), Y = Math.floor((r[3] * p[0] + r[4] * p[1] + r[5] * p[2]) / cell + N / 2);
      const z = r[6] * p[0] + r[7] * p[1] + r[8] * p[2];
      if (X < 0 || Y < 0 || X >= N || Y >= N || z <= top[Y * N + X]) continue;
      top[Y * N + X] = z;
      const up = r[6] * (u[1] * v[2] - u[2] * v[1]) + r[7] * (u[2] * v[0] - u[0] * v[2]) + r[8] * (u[0] * v[1] - u[1] * v[0]);
      worth[Y * N + X] = up > 0 ? 0.4 + sight(mat[i * 2], mat[i * 2 + 1]) : 0;
    }
    let sum = 0, count = 0;
    worth.forEach((x, i) => top[i] > -Infinity && ((sum += x), count++));
    return sum / Math.max(1, count);
  };
}
