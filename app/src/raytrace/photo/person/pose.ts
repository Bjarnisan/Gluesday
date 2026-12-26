/**
 * Whoever takes the photo: one hand holding a phone where the lens is, and its arm. (The owner, 26 Dec: whoever takes a photo of a card with
 * anything else would be more careful than to stand in the light.) Real sizes. It follows the camera wherever it is: the person stands behind it,
 * leans when it is far off, and the elbow bends to reach. Nothing of it can be in the picture: all that holds the phone is behind the lens or
 * far to the side of it. Canvas mm, y down, z up. Pure.
 */
import { hash01 } from '../../../render/util';
import type { RtCamera, RtMaterial, V3 } from '../../scene';
import { linear, stuff, unit, Body } from '../things/mesh';
import { add, cross, dot, mul } from '../places/shapes';
import { along, closed, len, mix, skin, sub, type Loft } from './loft';

export type PersonKind = 'none' | 'phone';

export interface PoseOf {
  camera: RtCamera;
  /** The picture is higher than it is wide: a phone is held upright. */
  upright: boolean;
  /** Where the card is: its middle and how far it reaches from there, mm. Nobody stands on it. */
  card: { mid: V3; reach: number };
  /** Whose skin and sleeves. */
  id: string;
}

/** A flat slab with round corners (a phone): the middle of its near face, its two half sides, and how thick it is, away from the lens. */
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
  /** Where the joints are, and where whoever it is stands. */
  shoulder: V3;
  elbow: V3;
  wrist: V3;
  stands: V3;
  /** The flash beside the lens. */
  flash: V3;
}

const UPPER = 310, FORE = 265;
/** As far as a hand gets from its shoulder before the whole person leans after it. */
export const REACH = 0.96 * (UPPER + FORE);
const UP: V3 = [0, 0, 1];

const SKIN = ['#d9ab91', '#c4906f', '#e4bca5', '#9a6747', '#6e4732'];
const SLEEVES = ['#2b303c', '#3a3936', '#63302d', '#8d8a83', '#37493b', '#c6c0b3', '#44566d'];
const BACKS = ['#1b1c1f', '#2a3442', '#c3c3c7', '#40262f'];

const pick = <T,>(list: readonly T[], id: string, what: string): T => list[Math.floor(hash01(id, 'person', what) * list.length)];

export function looksOf(id: string) {
  return {
    skin: stuff(linear(pick(SKIN, id, 'skin')), 0.55, 0.028),
    cloth: stuff(linear(pick(SLEEVES, id, 'sleeves')), 0.95, 0.015),
    back: stuff(linear(pick(BACKS, id, 'phone')), 0.18, 0.045),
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
interface Phone {
  slabs: { name: string; x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; round: number; look: keyof Look }[];
  grip: Grip;
  flash: P;
}

/** The same hand on the other side of the phone. */
const mirrored = (g: Grip, mid: number): Grip => ({ wrist: [2 * mid - g.wrist[0], g.wrist[1], g.wrist[2]], fingers: g.fingers.map((f) => f.map(([x, y, z]): P => [2 * mid - x, y, z])) });

/**
 * A phone, 74 x 150 x 8 mm, with its lens near one corner of the back, in one hand. Upright: it lies across the fingers, their tips come round its
 * far edge, the thumb is on the screen. On its side: the hand has the end away from the lens, a finger over the top edge, the thumb under it.
 */
function phone(upright: boolean): Phone {
  if (upright) {
    const x1 = 14;
    return {
      slabs: [{ name: 'phone', x0: -60, x1, y0: -14, y1: 136, z0: 1.2, z1: 9.4, round: 11, look: 'back' }, { name: 'screen', x0: -57, x1: x1 - 3, y0: -10, y1: 132, z0: 9.4, z1: 9.6, round: 8, look: 'screen' }],
      flash: [-15, 0, -0.5],
      grip: {
        wrist: [x1 + 40, 194, 26],
        fingers: [
          [[x1 + 26, 146, 22], [x1 + 17, 116, 22], [x1 + 7, 91, 19], [x1 - 6, 72, 16]],
          [[x1 + 9, 94, -4], [x1 - 28, 80, -11], [x1 - 57, 76, -10], [x1 - 81, 77, 3]],
          [[x1 + 11, 113, -4], [x1 - 29, 104, -12], [x1 - 61, 101, -11], [x1 - 84, 102, 4]],
          [[x1 + 10, 132, -3], [x1 - 27, 127, -11], [x1 - 58, 125, -10], [x1 - 82, 126, 4]],
          [[x1 + 7, 149, 2], [x1 - 22, 148, -6], [x1 - 45, 147, -4], [x1 - 62, 145, 3]],
        ],
      },
    };
  }
  const x1 = 136;
  return {
    slabs: [{ name: 'phone', x0: -14, x1, y0: -14, y1: 60, z0: 1.2, z1: 9.4, round: 11, look: 'back' }, { name: 'screen', x0: -10, x1: x1 - 4, y0: -11, y1: 57, z0: 9.4, z1: 9.6, round: 8, look: 'screen' }],
    flash: [15, 0, -0.5],
    grip: {
      wrist: [x1 + 62, 100, 62],
      fingers: [
        [[x1 + 34, 78, 40], [x1 + 12, 66, 26], [x1 - 12, 55, 17], [x1 - 30, 47, 16]],
        [[x1 + 24, 8, 20], [x1 + 10, -20, 9], [x1 - 14, -23, 6], [x1 - 33, -21, 6]],
        [[x1 + 26, 25, 24], [x1 + 14, 19, -6], [x1 - 14, 20, -10], [x1 - 36, 24, -8]],
        [[x1 + 27, 42, 28], [x1 + 14, 39, -5], [x1 - 12, 41, -9], [x1 - 32, 44, -7]],
        [[x1 + 26, 58, 34], [x1 + 14, 64, 14], [x1 - 6, 66, 5], [x1 - 22, 66, 2]],
      ],
    },
  };
}

const FINGER: readonly (readonly [number, number])[] = [[10.6, 10.2], [9.6, 9], [8.4, 7.8], [7, 6.2]];
const THUMB: readonly (readonly [number, number])[] = [[16, 14], [12.6, 11.4], [10.8, 9.6], [8.8, 7.4]];
/** The little finger is thinner, the middle one the thickest. */
const OF = [1, 0.98, 1.03, 0.96, 0.84];

/** The hand and its forearm: from the elbow to the finger tips, a sleeve to the wrist or so. */
function hand(at: (p: P) => V3, g: Grip, elbow: V3, look: Look, cuff: number): Loft[] {
  const wrist = at(g.wrist), fingers = g.fingers.map((f) => f.map(at)), thumb = fingers[0], knuckles = fingers.slice(1).map((f) => f[0]);
  const hub = mul(knuckles.reduce((a, b) => add(a, b), [0, 0, 0] as V3), 1 / knuckles.length), across = sub(knuckles[3], knuckles[0]), skinOf = look.skin;
  const out: Loft[] = [
    // the palm, wider at the knuckles than at the wrist, and the pad of the thumb
    { name: 'palm', look: skinOf, rings: closed(along([wrist, mix(wrist, hub, 0.55), mix(wrist, hub, 0.96)], [[29, 19], [40, 18], [39, 12]], across), 0.5) },
    { name: 'ball', look: skinOf, rings: closed(along([mix(wrist, thumb[0], 0.3), thumb[0], mix(thumb[0], thumb[1], 0.7)], [[19, 15], [20, 15], [12, 10]], across)) },
    // (the skin between thumb and forefinger)
    { name: 'web', look: skinOf, rings: closed(along([thumb[1], mix(thumb[1], knuckles[0], 0.5), knuckles[0]], [[10, 8], [13, 7], [9, 8]], sub(wrist, hub))) },
  ];
  // the flesh inside the fingers, pressed to the edge of what is held: without it light came through beside the phone, and its shadow had an eye
  const inner = fingers.slice(1).map((f) => add(mix(f[0], f[1], 0.5), unit(sub(f[2], f[1])), 7));
  const first = add(inner[0], unit(sub(inner[0], inner[1])), 8), last = add(inner[3], unit(sub(inner[3], inner[2])), 6);
  out.push({ name: 'palm inside', look: skinOf, rings: closed(along([first, ...inner.slice(1, 3), last], [[15, 7], [16, 7], [16, 7], [14, 7]], sub(fingers[2][2], fingers[2][1])), 0.7) });
  fingers.forEach((f, i) => {
    const wide = (i ? FINGER : THUMB).map(([a, b]): [number, number] => [a * OF[i], b * OF[i]]);
    // a knuckle in the middle of each part makes the joints show
    const pts: V3[] = [f[0]], w: [number, number][] = [wide[0]];
    for (let k = 1; k < f.length; k++) {
      pts.push(mix(f[k - 1], f[k], 0.5), f[k]);
      w.push([(wide[k - 1][0] + wide[k][0]) * 0.455, (wide[k - 1][1] + wide[k][1]) * 0.45], wide[k]);
    }
    out.push({ name: `finger ${i}`, look: skinOf, rings: closed(along(pts, w, across, 3), 1) });
  });
  const on = (t: number): V3 => mix(wrist, elbow, t), from = wrist;
  out.push({ name: 'forearm', look: skinOf, rings: closed(along([from, on(0.14), on(0.45), on(0.75), elbow], [[28, 19], [27, 22], [36, 31], [43, 39], [39, 38]], across), 0.6) });
  if (cuff < 1) out.push({ name: 'sleeve', look: look.cloth, rings: closed(along([on(cuff), on(cuff + 0.035), on(cuff + 0.1), on(0.7), elbow], [[33, 27], [36, 31], [39, 35], [50, 47], [46, 45]], across), 0.3) });
  return out;
}

/** Elbow of an arm from shoulder to wrist, bent towards `pole`. */
export function bend(shoulder: V3, wrist: V3, pole: V3, upper = UPPER, fore = FORE): V3 {
  const way = sub(wrist, shoulder), d = unit(way), far = Math.min(upper + fore - 2, Math.max(Math.abs(upper - fore) + 20, len(way)));
  const on = (upper * upper - fore * fore + far * far) / (2 * far), off = Math.sqrt(Math.max(0, upper * upper - on * on));
  return add(add(shoulder, d, on), unit(add(pole, d, -dot(pole, d))), off);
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

/** With the size of the shadow at 0..1: how large phone and hand are, against life size. */
export const sizeFor = (amount: number): number => 0.4 + 0.6 * Math.min(1, Math.max(0, amount));

/**
 * The same person k times as large, as seen from the camera at `eye` (so what was out of the picture stays out of it). A real phone is nearly as long as a card,
 * and its shadow covers half of one; the owner found that too large (26 Dec). A smaller one is still told for a phone in a hand.
 */
export function sized(p: Person, eye: V3, k: number): Person {
  const at = (q: V3): V3 => add(eye, sub(q, eye), k);
  return {
    ...p,
    lofts: p.lofts.map((l) => ({ ...l, rings: l.rings.map((r) => ({ c: at(r.c), a: mul(r.a, k), b: mul(r.b, k) })) })),
    slabs: p.slabs.map((s) => ({ ...s, c: at(s.c), x: mul(s.x, k), y: mul(s.y, k), z: mul(s.z, k), round: s.round * k })),
    shoulder: at(p.shoulder), elbow: at(p.elbow), wrist: at(p.wrist), stands: at(p.stands),
  };
}

/** Whoever takes it, no nearer to the picture than lets them stay out of it: looking straight down, they stand further back. */
export function pose(of: PoseOf): Person {
  let p = build(of, 0);
  for (let back = 25; back <= 400 && shows(p, of.camera); back += 25) p = build(of, back);
  return p;
}

function build({ camera: c, upright, card, id }: PoseOf, stepBack: number): Person {
  const R = unit(c.right), D = unit(c.down), B = mul(unit(c.forward), -1), look = looksOf(id), rig = phone(upright);
  // near the table a phone is turned about, its lens at the lower end, as one does to get close
  const turned = c.eye[2] + D[2] * rig.grip.wrist[1] + B[2] * rig.grip.wrist[2] < 15;
  const at = ([x, y, z]: P): V3 => add(add(add(c.eye, R, turned ? -x : x), D, turned ? -y : y), B, z);
  const body = rig.slabs[0], grip = turned ? mirrored(rig.grip, (body.x0 + body.x1) / 2) : rig.grip, wrist = at(grip.wrist);
  // which way the person looks, along the table; straight down, towards the top of the picture
  const ahead = flat(mul(B, -1)), upward = unit(flat(mul(D, -1))), facing = unit(add(ahead, upward, Math.max(0, 0.35 - len(ahead)) * 3));
  const side = unit(cross(UP, facing));
  const slab = (s: (typeof rig.slabs)[number]): Slab => {
    const w = (s.x1 - s.x0) / 2, h = (s.y1 - s.y0) / 2;
    return { name: s.name, c: at([(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, s.z0]), x: mul(R, w), y: mul(D, h), z: mul(B, s.z1 - s.z0), round: s.round, look: look[s.look] };
  };
  const middle = slab(body).c;
  // where the head is, behind the phone, looking at it: the shoulder hangs from there (they themselves are not shown and cast no shadow)
  let head = add(middle, unit(add(add(B, UP, 0.2), facing, -0.15)), 330);
  head = [head[0], head[1], Math.max(370, head[2])];
  const back = -dot(sub(head, middle), facing), least = 130;
  if (back < least) head = add(head, facing, back - least);
  // nobody's chest is over the card: back until it is clear of it
  const clearOf = -dot(sub(head, card.mid), facing) - 110 - card.reach;
  if (clearOf < 0) head = add(head, facing, clearOf);
  // and all of it stays behind the lens
  const beyond = 170 + dot(sub(head, c.eye), mul(B, -1));
  if (beyond > 0) head = add(head, B, beyond);
  head = add(head, facing, -stepBack);
  let stands = add(add(head, UP, -150), facing, -38), shoulder = add(add(stands, UP, -78), side, 182);
  // lean after the phone, as far as the arm needs
  const far = len(sub(wrist, shoulder));
  if (far > REACH) {
    const move = mul(sub(wrist, shoulder), 1 - REACH / far + 1e-3);
    stands = add(stands, move);
    shoulder = add(shoulder, move);
  }
  let elbow = bend(shoulder, wrist, add(add(mul(side, 0.75), UP, -1), facing, -0.25));
  // an elbow does not go into the table: it goes out to the side instead
  for (let k = 1; k <= 8 && elbow[2] < 35; k++) elbow = bend(shoulder, wrist, add(add(side, UP, -1 + 0.2 * k), facing, -0.25));
  const cuff = hash01(id, 'person', 'cuff') < 0.2 ? 0.75 : 0.1 + 0.1 * hash01(id, 'person', 'cuff at'), top = mix(elbow, shoulder, 0.35);
  const lofts: Loft[] = [...hand(at, grip, elbow, look, cuff), { name: 'arm', look: look.cloth, rings: closed(along([elbow, mix(elbow, top, 0.5), top], [[45, 44], [48, 47], [46, 45]], side), 0.7) }];
  return { lofts, slabs: rig.slabs.map(slab), shoulder, elbow, wrist, stands, flash: at(rig.flash) };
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
