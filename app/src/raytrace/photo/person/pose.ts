/**
 * Whoever takes the photo: the camera at the place of the lens, the two hands that hold it, their arms and, if asked, the rest down to the
 * chest and the head. Real sizes. It follows the camera wherever it is: the hands are placed round the camera, the person stands behind it,
 * leans when the camera is far off, and the elbows bend to reach. Nothing of it can be in the picture: all that holds the camera is behind
 * the lens or far to the side of it, and the rest is further back still. Canvas mm, y down, z up. Pure.
 */
import { hash01 } from '../../../render/util';
import type { RtCamera, RtMaterial, V3 } from '../../scene';
import { linear, stuff, unit, Body } from '../things/mesh';
import { add, cross, dot, mul } from '../places/shapes';
import { along, closed, len, mix, skin, sub, type Loft, type Ring } from './loft';

export type PersonKind = 'none' | 'hands' | 'whole';
export type Held = 'phone' | 'compact' | 'dslr';

export interface PoseOf {
  camera: RtCamera;
  held: Held;
  /** The picture is higher than it is wide: a phone is held upright. */
  upright: boolean;
  whole: boolean;
  /** Where the card is: its middle and how far it reaches from there, mm. Nobody stands on it. */
  card: { mid: V3; reach: number };
  /** Whose skin, hair and sleeves. */
  id: string;
}

/** A flat slab with round corners (a phone, the body of a camera): the middle of its near face, its two half sides, and how thick it is, away from the lens. */
export interface Slab {
  name: string;
  c: V3;
  x: V3;
  y: V3;
  z: V3;
  round: number;
  look: RtMaterial;
}

export interface Person {
  lofts: Loft[];
  slabs: Slab[];
  /** For tests and the flash: where the joints are. */
  shoulders: [V3, V3];
  elbows: [V3, V3];
  wrists: [V3, V3];
  head: V3 | null;
  /** The flash beside the lens. */
  flash: V3;
}

const UPPER = 310, FORE = 265;
/** As far as a hand gets from its shoulder before the whole person leans after it. */
export const REACH = 0.96 * (UPPER + FORE);
const UP: V3 = [0, 0, 1];

const SKIN = ['#d9ab91', '#c4906f', '#e4bca5', '#9a6747', '#6e4732'];
const SLEEVES = ['#2b303c', '#3a3936', '#63302d', '#8d8a83', '#37493b', '#c6c0b3', '#44566d'];
const HAIR = ['#17110d', '#2e1e12', '#4f341f', '#8a6b45', '#6e6a66'];
const BACKS = ['#1b1c1f', '#2a3442', '#c3c3c7', '#40262f'];

const pick = <T,>(list: readonly T[], id: string, what: string): T => list[Math.floor(hash01(id, 'person', what) * list.length)];

export function looksOf(id: string) {
  return {
    skin: stuff(linear(pick(SKIN, id, 'skin')), 0.55, 0.028),
    cloth: stuff(linear(pick(SLEEVES, id, 'sleeves')), 0.95, 0.015),
    hair: stuff(linear(pick(HAIR, id, 'hair')), 0.42, 0.035),
    back: stuff(linear(pick(BACKS, id, 'phone')), 0.18, 0.045),
    black: stuff(linear('#141416'), 0.45, 0.04),
    metal: stuff(linear('#9a9a9e'), 0.3, 0.3),
    screen: stuff(linear('#0b0c0f'), 0.08, 0.045),
  };
}

type Look = ReturnType<typeof looksOf>;
/** A point beside the lens: to the right of it, below it, and back towards whoever holds it, mm. */
type P = [number, number, number];
interface Grip {
  wrist: P;
  /** From the palm out: thumb first, then index, middle, ring, little; each its joints. */
  fingers: P[][];
}
interface Camera {
  slabs: { name: string; x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; round: number; look: keyof Look }[];
  /** Round bodies along the view (the lens barrel): where it lies, how wide, from and to. */
  tubes: { x: number; y: number; r: number; z0: number; z1: number; look: keyof Look }[];
  right: Grip;
  left: Grip;
  flash: P;
}

/** The left hand holds as the right one does, on the other side. */
const mirrored = (g: Grip, mid: number): Grip => ({ wrist: [2 * mid - g.wrist[0], g.wrist[1], g.wrist[2]], fingers: g.fingers.map((f) => f.map(([x, y, z]): P => [2 * mid - x, y, z])) });

/** A phone, 74 x 150 x 8 mm, with its lens near one corner of the back. Upright: both hands round its lower half, thumbs on the screen, fingers behind. */
function phone(upright: boolean): Camera {
  if (upright) {
    const x1 = 14, right: Grip = {
      wrist: [x1 + 36, 188, 52],
      fingers: [
        [[x1 + 26, 160, 34], [x1 + 16, 132, 24], [x1 - 1, 112, 17], [x1 - 17, 100, 16]],
        [[x1 + 13, 98, 12], [x1 + 17, 84, -7], [x1 + 1, 78, -10], [x1 - 15, 76, -8]],
        [[x1 + 16, 118, 17], [x1 + 18, 108, -6], [x1 + 1, 103, -10], [x1 - 17, 102, -8]],
        [[x1 + 17, 138, 22], [x1 + 17, 131, -3], [x1 + 1, 127, -8], [x1 - 13, 126, -6]],
        [[x1 + 17, 156, 29], [x1 + 8, 154, 12], [x1 - 6, 148, 4], [x1 - 18, 145, 2]],
      ],
    };
    return {
      slabs: [{ name: 'phone', x0: -60, x1, y0: -14, y1: 136, z0: 1.2, z1: 9.4, round: 11, look: 'back' }, { name: 'screen', x0: -57, x1: x1 - 3, y0: -10, y1: 132, z0: 9.4, z1: 9.6, round: 8, look: 'screen' }],
      tubes: [], right, left: mirrored(right, -23), flash: [-15, 0, -0.5],
    };
  }
  const x1 = 14, right: Grip = {
    wrist: [x1 + 62, 100, 62],
    fingers: [
      [[x1 + 34, 78, 40], [x1 + 14, 66, 25], [x1 - 6, 54, 17], [x1 - 22, 46, 16]],
      [[x1 + 24, 8, 20], [x1 + 14, -20, 9], [x1 - 3, -23, 6], [x1 - 17, -22, 6]],
      [[x1 + 26, 25, 24], [x1 + 18, 21, -6], [x1, 23, -10], [x1 - 17, 26, -8]],
      [[x1 + 27, 42, 28], [x1 + 17, 40, -4], [x1 + 1, 43, -9], [x1 - 14, 45, -7]],
      [[x1 + 26, 58, 34], [x1 + 16, 66, 14], [x1 + 2, 68, 6], [x1 - 10, 68, 3]],
    ],
  };
  return {
    slabs: [{ name: 'phone', x0: -136, x1, y0: -14, y1: 60, z0: 1.2, z1: 9.4, round: 11, look: 'back' }, { name: 'screen', x0: -132, x1: x1 - 4, y0: -11, y1: 57, z0: 9.4, z1: 9.6, round: 8, look: 'screen' }],
    tubes: [], right, left: mirrored(right, -61), flash: [-15, 0, -0.5],
  };
}

/** A pocket camera: 98 x 60 x 26 mm with a short lens barrel in front. */
function compact(): Camera {
  const base = phone(false).right, x1 = 56;
  const right: Grip = {
    wrist: [x1 + 56, 92, 78],
    fingers: base.fingers.map((f, i) => f.map(([x, y, z]): P => [x - 14 + x1 - 6, y * 0.82 - (i === 1 ? 9 : 0), z + (z > 0 ? 24 : 4)])),
  };
  return {
    slabs: [{ name: 'camera', x0: -42, x1: x1, y0: -30, y1: 30, z0: 8, z1: 34, round: 9, look: 'back' }, { name: 'screen', x0: -34, x1: 36, y0: -22, y1: 22, z0: 34, z1: 34.3, round: 3, look: 'screen' }],
    tubes: [{ x: 0, y: 0, r: 17, z0: 1.2, z1: 8, look: 'metal' }], right, left: mirrored(right, 7), flash: [30, -14, 6],
  };
}

/** A camera with a lens of its own: held to the eye, the right hand on the grip, the left one under the lens. */
function dslr(): Camera {
  return {
    slabs: [
      { name: 'camera', x0: -68, x1: 72, y0: -44, y1: 54, z0: 78, z1: 142, round: 18, look: 'black' },
      { name: 'finder', x0: -28, x1: 24, y0: -72, y1: -42, z0: 88, z1: 140, round: 12, look: 'black' },
    ],
    tubes: [{ x: 0, y: 0, r: 34, z0: 1.2, z1: 16, look: 'black' }, { x: 0, y: 0, r: 37, z0: 16, z1: 78, look: 'black' }],
    right: {
      wrist: [112, 82, 172],
      fingers: [
        [[94, 48, 150], [72, 26, 154], [50, 14, 150], [34, 8, 148]],
        [[88, -18, 112], [78, -47, 92], [62, -53, 80], [50, -52, 72]],
        [[92, 2, 112], [90, 0, 74], [72, 5, 66], [56, 8, 68]],
        [[93, 22, 115], [91, 24, 78], [74, 28, 69], [58, 29, 71]],
        [[92, 42, 120], [89, 47, 86], [72, 52, 77], [58, 52, 78]],
      ],
    },
    left: {
      wrist: [-78, 122, 122],
      fingers: [
        [[-62, 86, 92], [-55, 42, 52], [-46, 14, 40], [-35, -6, 36]],
        [[-26, 66, 36], [14, 60, 28], [38, 38, 28], [44, 16, 28]],
        [[-28, 68, 54], [12, 64, 46], [38, 42, 46], [45, 20, 46]],
        [[-32, 70, 72], [6, 66, 66], [30, 52, 66], [39, 34, 66]],
        [[-38, 71, 89], [-10, 69, 85], [13, 61, 85], [26, 50, 85]],
      ],
    },
    flash: [-2, -78, 88],
  };
}

const FINGER: readonly (readonly [number, number])[] = [[10.6, 10.2], [9.6, 9], [8.4, 7.8], [7, 6.2]];
const THUMB: readonly (readonly [number, number])[] = [[16, 14], [12.6, 11.4], [10.8, 9.6], [8.8, 7.4]];
/** The little finger is thinner, the middle one the thickest. */
const OF = [1, 0.98, 1.03, 0.96, 0.84];

/** One hand and its forearm: from the elbow to the finger tips, a sleeve to the wrist or so. */
function hand(name: string, at: (p: P) => V3, g: Grip, elbow: V3, look: Look, cuff: number): Loft[] {
  const wrist = at(g.wrist), fingers = g.fingers.map((f) => f.map(at)), thumb = fingers[0], knuckles = fingers.slice(1).map((f) => f[0]);
  const hub = mul(knuckles.reduce((a, b) => add(a, b), [0, 0, 0] as V3), 1 / knuckles.length), across = sub(knuckles[3], knuckles[0]), skinOf = look.skin;
  const out: Loft[] = [
    // the palm, wider at the knuckles than at the wrist, and the pad of the thumb
    { name: `${name} palm`, look: skinOf, rings: closed(along([wrist, mix(wrist, hub, 0.55), mix(wrist, hub, 0.96)], [[29, 19], [40, 18], [39, 12]], across), 0.5) },
    { name: `${name} ball`, look: skinOf, rings: closed(along([mix(wrist, thumb[0], 0.3), thumb[0], mix(thumb[0], thumb[1], 0.7)], [[19, 15], [20, 15], [12, 10]], across)) },
    // (the skin between thumb and forefinger)
    { name: `${name} web`, look: skinOf, rings: closed(along([thumb[1], mix(thumb[1], knuckles[0], 0.5), knuckles[0]], [[10, 8], [13, 7], [9, 8]], sub(wrist, hub))) },
  ];
  fingers.forEach((f, i) => {
    const wide = (i ? FINGER : THUMB).map(([a, b]): [number, number] => [a * OF[i], b * OF[i]]);
    // a knuckle in the middle of each part makes the joints show
    const pts: V3[] = [f[0]], w: [number, number][] = [wide[0]];
    for (let k = 1; k < f.length; k++) {
      pts.push(mix(f[k - 1], f[k], 0.5), f[k]);
      w.push([(wide[k - 1][0] + wide[k][0]) * 0.455, (wide[k - 1][1] + wide[k][1]) * 0.45], wide[k]);
    }
    out.push({ name: `${name} finger ${i}`, look: skinOf, rings: closed(along(pts, w, across, 3), 1) });
  });
  const on = (t: number): V3 => mix(wrist, elbow, t), from = wrist;
  out.push({ name: `${name} forearm`, look: skinOf, rings: closed(along([from, on(0.14), on(0.45), on(0.75), elbow], [[28, 19], [27, 22], [36, 31], [43, 39], [39, 38]], across), 0.6) });
  if (cuff < 1) out.push({ name: `${name} sleeve`, look: look.cloth, rings: closed(along([on(cuff), on(cuff + 0.035), on(cuff + 0.1), on(0.7), elbow], [[33, 27], [36, 31], [39, 35], [50, 47], [46, 45]], across), 0.3) });
  return out;
}

/** Elbow of an arm from shoulder to wrist, bent towards `pole`. */
export function bend(shoulder: V3, wrist: V3, pole: V3, upper = UPPER, fore = FORE): V3 {
  const way = sub(wrist, shoulder), d = unit(way), far = Math.min(upper + fore - 2, Math.max(Math.abs(upper - fore) + 20, len(way)));
  const on = (upper * upper - fore * fore + far * far) / (2 * far), off = Math.sqrt(Math.max(0, upper * upper - on * on));
  return add(add(shoulder, d, on), unit(add(pole, d, -dot(pole, d))), off);
}

/** Rings round the upright, for chest and head: z up the middle, half as wide, half as deep, moved to the front. */
function upright(at: V3, up: V3, side: V3, front: V3, rows: readonly (readonly [number, number, number, number])[]): Ring[] {
  return rows.map(([z, w, d, f]) => ({ c: add(add(at, up, z), front, f), a: mul(side, w), b: mul(front, d) }));
}

const flat = (v: V3): V3 => [v[0], v[1], 0];

/** Some of them would be in the picture, or before the lens. */
function shows(p: Person, c: RtCamera): boolean {
  const hx = Math.hypot(...c.right), hy = Math.hypot(...c.down), radius = (c.lens?.radius ?? 0) + 3;
  const seen = (q: V3): boolean => {
    const d = sub(q, c.eye), f = dot(d, c.forward);
    return f > 0 && Math.abs(dot(d, c.right)) < 1.1 * f * hx * hx + radius * hx && Math.abs(dot(d, c.down)) < 1.1 * f * hy * hy + radius * hy;
  };
  return p.lofts.some((l) => l.rings.some((r) => Array.from({ length: 12 }, (_, i) => i * (Math.PI / 6)).some((t) => seen(add(add(r.c, r.a, Math.cos(t) * 1.08), r.b, Math.sin(t) * 1.08)))));
}

/** Whoever takes it, no nearer to the picture than lets them stay out of it: looking straight down, they stand further back. */
export function pose(of: PoseOf): Person {
  let p = build(of, 0);
  for (let back = 25; back <= 400 && shows(p, of.camera); back += 25) p = build(of, back);
  return p;
}

function build({ camera: c, held, upright: tall, whole, card, id }: PoseOf, stepBack: number): Person {
  const R = unit(c.right), D = unit(c.down), B = mul(unit(c.forward), -1), look = looksOf(id);
  const rig = held === 'phone' ? phone(tall) : held === 'compact' ? compact() : dslr();
  // near the table a phone is turned about, its lens at the lower end, as one does to get close
  const low = Math.min(...[rig.right, rig.left].map((g) => c.eye[2] + D[2] * g.wrist[1] + B[2] * g.wrist[2])), turned = held !== 'dslr' && low < 15;
  const at = ([x, y, z]: P): V3 => add(add(add(c.eye, R, turned ? -x : x), D, turned ? -y : y), B, z);
  // (turned about, the hand that was the right one is on the left)
  const right = turned ? rig.left : rig.right, left = turned ? rig.right : rig.left, grips = [right, left] as const;
  const wrists = grips.map((g) => at(g.wrist)) as [V3, V3];
  // which way the person looks, along the table; straight down, towards the top of the picture
  const ahead = flat(mul(B, -1)), upward = unit(flat(mul(D, -1))), facing = unit(add(ahead, upward, Math.max(0, 0.35 - len(ahead)) * 3));
  const side = unit(cross(UP, facing));
  const slab = (s: (typeof rig.slabs)[number]): Slab => {
    const w = (s.x1 - s.x0) / 2, h = (s.y1 - s.y0) / 2;
    return { name: s.name, c: at([(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, s.z0]), x: mul(R, w), y: mul(D, h), z: mul(B, s.z1 - s.z0), round: s.round, look: look[s.look] };
  };
  const middle = slab(rig.slabs[0]).c;
  // the head: behind the camera, looking at it (a camera with a finder is at the eye)
  let head = held === 'dslr' ? add(add(at([-2, -56, 145]), B, 92), UP, -12) : add(middle, unit(add(add(B, UP, 0.2), facing, -0.15)), 330);
  head = [head[0], head[1], Math.max(held === 'dslr' ? 250 : 370, head[2])];
  const back = -dot(sub(head, middle), facing), least = held === 'dslr' ? 70 : 130;
  if (back < least) head = add(head, facing, back - least);
  // nobody's chest is over the card: back until it is clear of it
  const clearOf = -dot(sub(head, card.mid), facing) - 110 - card.reach;
  if (clearOf < 0) head = add(head, facing, clearOf);
  // and all of it stays behind the lens
  const beyond = 170 + dot(sub(head, c.eye), mul(B, -1));
  if (beyond > 0) head = add(head, B, beyond);
  head = add(head, facing, -stepBack);
  let neck = add(add(head, UP, -150), facing, -38);
  const shoulderAt = (k: number): V3 => add(add(neck, UP, -78), side, k * 182);
  // lean after the camera, as far as the arms need
  for (let n = 0; n < 6; n++) for (const k of [1, -1]) {
    const s = shoulderAt(k), w = wrists[k > 0 ? 0 : 1], far = len(sub(w, s));
    if (far > REACH) {
      const move = mul(sub(w, s), 1 - REACH / far + 1e-3);
      neck = add(neck, move);
      head = add(head, move);
    }
  }
  const shoulders: [V3, V3] = [shoulderAt(1), shoulderAt(-1)];
  const elbows = shoulders.map((s, i) => {
    const out = i ? -1 : 1;
    let elbow = bend(s, wrists[i], add(add(mul(side, 0.75 * out), UP, -1), facing, -0.25));
    // an elbow does not go into the table: it goes out to the side instead
    for (let k = 1; k <= 8 && elbow[2] < 35; k++) elbow = bend(s, wrists[i], add(add(mul(side, out), UP, -1 + 0.2 * k), facing, -0.25));
    return elbow;
  }) as [V3, V3];
  const cuff = hash01(id, 'person', 'cuff') < 0.2 ? 0.75 : 0.1 + 0.1 * hash01(id, 'person', 'cuff at');
  const lofts: Loft[] = [...hand('right', at, right, elbows[0], look, cuff), ...hand('left', at, left, elbows[1], look, cuff)];
  // the upper arms (without the rest of the person: only a little of them)
  shoulders.forEach((s, i) => {
    const e = elbows[i], top = whole ? s : mix(e, s, 0.35);
    lofts.push({ name: `${i ? 'left' : 'right'} arm`, look: look.cloth, rings: closed(along([e, mix(e, top, 0.5), top], whole ? [[45, 44], [50, 49], [60, 55]] : [[45, 44], [48, 47], [46, 45]], side), 0.7) });
  });
  for (const t of rig.tubes) {
    const ring = (z: number, r: number): Ring => ({ c: at([t.x, t.y, z]), a: mul(R, r), b: mul(D, r) });
    lofts.push({ name: 'lens', look: look[t.look], rings: [ring(t.z0, t.r * 0.45), ring(t.z0, t.r), ring(t.z1, t.r), ring(t.z1, t.r * 0.45)] });
  }
  if (whole) {
    const chest = (rows: readonly (readonly [number, number, number])[]): Ring[] => upright(neck, UP, side, facing, rows.map(([z, w, d]) => [z, w, d, 0]));
    lofts.push({ name: 'chest', look: look.cloth, rings: closed(chest([[4, 62, 58], [-22, 96, 68], [-45, 150, 82], [-70, 196, 92], [-105, 212, 106], [-190, 188, 116], [-300, 160, 106], [-420, 148, 100]].filter(([z]) => neck[2] + z > 40) as [number, number, number][]), 0.2) });
    // the head leans forward over the camera
    const up = unit(add(UP, facing, 0.3)), front = unit(cross(up, side)), face = dot(front, facing) < 0 ? mul(front, -1) : front;
    lofts.push({ name: 'neck', look: look.skin, rings: along([add(neck, UP, -20), add(head, up, -55)], [[56, 56], [52, 54]], side) });
    lofts.push({ name: 'head', look: look.skin, rings: closed(upright(head, up, side, face, [[-108, 24, 30, 36], [-94, 46, 56, 22], [-70, 60, 74, 10], [-40, 70, 86, 4], [0, 76, 94, 0], [40, 77, 95, -2], [72, 68, 86, -4], [96, 50, 66, -5]]), 0.55) });
    for (const k of [1, -1]) lofts.push({ name: 'ear', look: look.skin, rings: closed(upright(add(head, side, 76 * k), up, side, face, [[-30, 6, 9, -6], [-12, 9, 15, -8], [14, 10, 18, -12], [28, 6, 12, -14]]), 0.6) });
    lofts.push({ name: 'nose', look: look.skin, rings: closed(along([add(add(head, face, 88), up, 12), add(add(head, face, 108), up, -28)], [[8, 7], [15, 11]], side), 0.8) });
    const long = hash01(id, 'person', 'long hair') < 0.45;
    lofts.push({ name: 'hair', look: look.hair, wild: 0.075, rings: closed(upright(head, up, side, face, [[-20, 72, 66, -34], [8, 84, 92, -16], [40, 88, 104, -9], [72, 80, 98, -9], [96, 64, 80, -10], [110, 42, 52, -10]]), 0.5) });
    if (long) lofts.push({ name: 'long hair', look: look.hair, wild: 0.09, rings: closed(upright(head, up, side, face, [[-230, 72, 24, -68], [-180, 108, 40, -60], [-110, 112, 52, -46], [-40, 96, 58, -36], [30, 84, 74, -26]]), 0.3) });
    else lofts.push({ name: 'nape', look: look.hair, wild: 0.08, rings: closed(upright(head, up, side, face, [[-66, 40, 30, -50], [-40, 68, 52, -34], [0, 80, 72, -24]]), 0.4) });
  }
  return { lofts, slabs: rig.slabs.map(slab), shoulders, elbows, wrists, head: whole ? head : null, flash: at(rig.flash) };
}

/** A slab as triangles: two faces and the rim between them. */
function slabInto(body: Body, s: Slab, round = 6): void {
  const X = unit(s.x), Y = unit(s.y), Z = unit(s.z), w = len(s.x), h = len(s.y), r = Math.min(s.round, w, h);
  const rim: { p: V3; n: V3 }[] = [];
  for (const [cx, cy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= round; i++) {
    const t = ((from + i / round) * Math.PI) / 2, n = add(mul(X, Math.cos(t)), Y, Math.sin(t));
    rim.push({ p: add(add(add(s.c, X, cx * (w - r)), Y, cy * (h - r)), n, r), n });
  }
  const nu = rim.length;
  body.grid(nu, 1, (u, v) => { const k = rim[Math.round(u * nu) % nu]; return { p: add(k.p, s.z, v), n: k.n }; }, () => s.look);
  for (const [v, n] of [[0, mul(Z, -1)], [1, Z]] as const) {
    body.grid(nu, 1, (u, t) => ({ p: mix(add(s.c, s.z, v), add(rim[Math.round(u * nu) % nu].p, s.z, v), t), n }), () => s.look);
  }
}

/** The person as triangles. `nu`: points round a ring (few: enough to work out where the shadow falls). */
export function meshOf(p: Person, nu = 24): Body {
  const body = new Body();
  for (const l of p.lofts) skin(body, l, nu);
  for (const s of p.slabs) slabInto(body, s, nu > 12 ? 6 : 2);
  return body;
}
