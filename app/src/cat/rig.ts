/** The paper cat: a pose -> which pieces go where, and how they are laid down with their shadows. */
import { DUTY, footAt, LEGS, SHOULDER, walkerOf, type Leg } from './gait';
import type { Body } from './shapes';
import type { Sprites } from './sprites';

export interface Item {
  id: string;
  x: number;
  y: number;
  r: number;
  sx: number;
  sy: number;
  /** Height above whatever is below it (drives the shadow). */
  z: number;
  /** A leg's piece: it is not nudged about, as a planted paw must stay where it is. */
  still?: boolean;
  /** A paw on the ground: which footfall this is (it must not move as long as this stays the same). */
  stance?: string;
  /** Turning round: the whole cut-out is squeezed about this upright line, by `thin`. */
  axis?: number;
  thin?: number;
}

export type PoseName = 'walk' | 'sit' | 'sleep';

export interface Pose {
  name: PoseName;
  /** Place in the walk, in cycles (from the distance walked). */
  u: number;
  /** The way it walks: x along the body, y down the desk; unit length. */
  dir: [number, number];
  /** 0 striding .. 1 standing. */
  settle: number;
  /** Walking drawing, standing still: 0 up .. 1 nearly sat down. */
  down: number;
  /** Sitting drawing: still leaning forward, radians, on the way down or up. */
  lean: number;
  /** Seconds, for tail and breathing. */
  t: number;
  /** Where the pupils look, each -1..1 (in screen directions). */
  look: [number, number];
  /** Head pushed down (sniffing) 0..1, tilted (radians). */
  sniff: number;
  tilt: number;
  /** A front paw lifted to bat, 0..1. */
  swat: number;
  eyesShut: boolean;
  /** 0..1: petted, the cat swells a little. */
  purr: number;
}

export const restPose = (over: Partial<Pose> = {}): Pose => ({
  name: 'sit', u: 0, dir: [1, 0], settle: 0, down: 0, lean: 0, t: 0, look: [0, 0], sniff: 0, tilt: 0, swat: 0, eyesShut: false, purr: 0, ...over,
});

/** Where the cat is: the ground point under its middle, +1 = facing right, size. */
export interface Place {
  x: number;
  y: number;
  face: 1 | -1;
  size: number;
  /** Lift off the ground (a hop), px. */
  up: number;
  /** Turning round: the cut-out seen more and more edge on, 1 = flat to the eye. */
  narrow?: number;
}

type V = [number, number];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]];
const turn = ([x, y]: V, r: number): V => [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];

/** The middle joint of a two-piece limb from `a` to `b`; `side` -1 = it points back, 1 = forward. */
function joint(a: V, b: V, l1: number, l2: number, side: 1 | -1): V {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const d = Math.max(Math.abs(l1 - l2) + 1, Math.min(l1 + l2 - 0.5, Math.hypot(dx, dy)));
  const open = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const base = Math.atan2(dy, dx);
  const one: V = [a[0] + Math.cos(base + open) * l1, a[1] + Math.sin(base + open) * l1];
  const two: V = [a[0] + Math.cos(base - open) * l1, a[1] + Math.sin(base - open) * l1];
  return (one[0] - two[0]) * side > 0 ? one : two;
}

export function catItems(b: Body, p: Pose, at: Place): Item[] {
  const out: Item[] = [];
  const { clumsy: c, grace: g } = b.style;
  const swell = 1 + p.purr * (0.06 + 0.02 * Math.sin(p.t * 26));
  const k = at.size * swell;
  const thin = at.narrow ?? 1;
  /** cat-local (facing right) -> desk */
  const put = (id: string, lx: number, ly: number, r = 0, z = 1.6, sx = 1, sy = 1) =>
    out.push({ id, x: at.x + at.face * lx * k, y: at.y - at.up + ly * k, r: at.face * r, sx: at.face * sx * k, sy: sy * k, z });
  const pin = (lx: number, ly: number) => put('pin', lx, ly, 0, 0.8);

  const tail = (bx: number, by: number, base: number, curl: number, wag: number, z = 1.4) => {
    let x = bx, y = by, a = base;
    for (let i = 0; i < b.tailSegs; i++) {
      a += i ? curl : 0;
      const ang = a + Math.sin(p.t * 3.1 - i * 0.8) * wag * (0.4 + i * 0.35);
      put(`tail${i}`, x, y, ang, z);
      if (i) pin(x, y);
      x += Math.cos(ang) * b.tailLen * 0.92;
      y += Math.sin(ang) * b.tailLen * 0.92;
    }
  };

  const head = (hx: number, hy: number, tilt: number) => {
    const R = b.headR;
    const cos = Math.cos(tilt), sin = Math.sin(tilt);
    const on = (id: string, x: number, y: number, r = 0, z = 0.7, sx = 1, sy = 1) => put(id, hx + x * cos - y * sin, hy + x * sin + y * cos, tilt + r, z, sx, sy);
    const earA = 0.42 - 0.12 * g;
    const flick = Math.sin(p.t * 1.7) > 0.93 ? 0.16 : 0;
    on('earL', -R * 0.62, -R * 0.55, -earA - 0.25 * c - flick);
    on('earLIn', -R * 0.62, -R * 0.55, -earA - 0.25 * c - flick, 0.3);
    on('earR', R * 0.62, -R * 0.55, earA - 0.1 * c);
    on('earRIn', R * 0.62, -R * 0.55, earA - 0.1 * c, 0.3);
    on('head', 0, 0, 0, 2.2);
    for (let i = 0; i < 3; i++) on(`stripeH${i}`, (i - 1) * 19, -R * 0.78, (i - 1) * 0.22, 0.3);
    on('muzzle', 2 * c, R * 0.33);
    on('nose', 2 * c, R * 0.33 - 8, 0.25 * c);
    on('mouth', 2 * c, R * 0.33 + 6, -0.12 * c);
    for (let i = 0; i < 5; i++) {
      on(`whiskL${i}`, -22, R * 0.3 + i * 3, 0, 1.4);
      on(`whiskR${i}`, 22, R * 0.3 + i * 3, 0, 1.4);
    }
    [-1, 1].forEach((side, i) => {
      const ex = side * R * 0.4, ey = -R * 0.12 + (i ? 9 * c : -3 * c);
      if (p.eyesShut) on(`lid${i}`, ex, ey);
      else {
        const rr = b.eyeR[i];
        on(`eye${i}`, ex, ey, 0, 1);
        on(`iris${i}`, ex + at.face * p.look[0] * rr * 0.4, ey + (p.look[1] * 0.4) * rr, 0, 0.3);
        // googly: the pupil hangs a little low when nothing is looked at
        on(`pupil${i}`, ex + at.face * p.look[0] * rr * 0.4, ey + (p.look[1] * 0.4 + 0.08 * c) * rr, 0, 0.9);
      }
    });
  };

  if (p.name === 'walk') {
    const w = walkerOf(b);
    const d = p.down;
    const mix = (a: number, z: number): number => a + (z - a) * d;
    const stepping = 1 - p.settle;
    // shoulders and hips rise and fall twice in a cycle, a quarter apart; the head hardly at all
    const beat = p.u * Math.PI * 4;
    const rise = (2.5 + 2.5 * c) * stepping;
    const hipUp = Math.sin(beat) * rise, shUp = Math.cos(beat) * rise;
    const hip: V = [mix(w.home.hindNear, w.home.hindNear + 20), -(mix(w.height, w.height * 0.42) + hipUp)];
    const sho: V = [mix(w.home.foreNear, w.home.foreNear - 14), -(mix(w.height, w.height * 1.06) + shUp)];
    const angle = Math.atan2(sho[1] - hip[1], sho[0] - hip[0]) + p.sniff * 0.06;
    const mid: V = [(hip[0] + sho[0]) / 2, (hip[1] + sho[1]) / 2 - 16];
    const cos = Math.cos(angle), sin = Math.sin(angle), squash = mix(1, 0.8);
    const onBody = (id: string, x: number, y: number, r: number, z: number): void => {
      put(id, mid[0] + x * squash * cos - y * sin, mid[1] + x * squash * sin + y * cos, angle + r, z, squash);
    };

    /** A leg piece from one joint to the next, stretched the little it takes to meet it. */
    const bone = (id: string, from: V, to: V, len: number, z: number): void => {
      const dx = to[0] - from[0], dy = to[1] - from[1];
      put(id, from[0], from[1], Math.atan2(-dx, dy), z, 1, Math.hypot(dx, dy) / len);
      out[out.length - 1].still = true;
    };
    const legs = (leg: Leg): void => {
      const side = leg.far ? 'F' : 'N';
      let f = footAt(b, leg, p.u, p.dir, p.settle);
      // (the pat at the ball: the near front paw comes up and out)
      const pat = p.swat !== 0 && leg.name === 'foreNear';
      if (pat) f = { x: w.home.foreNear + (p.swat < 0 ? 30 : 44), y: p.swat < 0 ? -44 : -20, air: p.swat < 0 ? 0.7 : 0.2, down: false };
      // (the far paws stand a little further up the desk)
      const paw: V = [f.x, f.y - w.paw[1] * 0.8 - (leg.far ? 5 : 0)];
      const toes = f.air * (leg.front ? 1.1 : 0.8);
      const shift = w.home[leg.name] - w.home[leg.front ? 'foreNear' : 'hindNear'];
      const root: V = leg.front ? [sho[0] + shift * 0.6, sho[1] - SHOULDER - (leg.far ? 5 : 0)] : [hip[0] + shift * 0.6, hip[1] - (leg.far ? 5 : 0)];
      const z = leg.far ? 0.5 : 0.6;
      if (leg.front) {
        const wrist = add(paw, turn([-4, -13], toes));
        // the elbow points back
        const elbow = joint(root, wrist, w.bone.arm, w.bone.fore, -1);
        bone(`arm${side}`, root, elbow, w.bone.arm, z);
        bone(`fore${side}`, elbow, wrist, w.bone.fore, z * 0.6);
        if (!leg.far && g < 0.9) pin(root[0], root[1] + 4), pin(elbow[0], elbow[1]);
      } else {
        // the long foot stands nearly upright and lies down as the cat sits; the hock points back, the knee forward
        const hock = add(paw, turn([mix(-0.3, -0.98) * w.bone.meta, mix(-0.95, -0.08) * w.bone.meta], toes));
        const knee = joint(root, hock, w.bone.thigh, w.bone.shank, 1);
        bone(`shank${side}`, knee, hock, w.bone.shank, z * 0.7);
        bone(`thigh${side}`, root, knee, w.bone.thigh, z);
        bone(`meta${side}`, hock, paw, w.bone.meta, z * 0.5);
        if (!leg.far && g < 0.9) pin(root[0], root[1]), pin(hock[0], hock[1]);
      }
      put(`paw${side}`, paw[0], paw[1], toes, 0.5);
      out[out.length - 1].still = true;
      if (f.down && d === 0 && thin === 1) out[out.length - 1].stance = `${Math.floor(p.u - leg.at)}${(((p.u - leg.at) % 1) + 1) % 1 < DUTY ? '' : 's'}`;
    };

    tail(hip[0] - 22, hip[1] - 30, mix(-2.45 - 0.15 * g, -3.35) + Math.sin(p.u * Math.PI * 2) * 0.14 * stepping, 0.28 + 0.16 * g, 0.16);
    LEGS.filter((l) => l.far).forEach(legs);
    onBody('torso', 0, 0, 0, 2.4);
    onBody('belly', 4, 24 - 4 * g, 0, 0.4);
    for (let i = 0; i < 3; i++) onBody(`stripeB${i}`, -42 + i * 30, -32 + 4 * g, (i - 1) * 0.1, 0.4);
    LEGS.filter((l) => !l.far).forEach(legs);
    // (nearly sat: the round thigh and the hind foot of the sitting drawing come down over the folded leg)
    if (d > 0.7) put('haunch', w.sitOff, 0, 0, 1.3), put('foot', w.sitOff, 0, 0, 0.9);
    const up: V = [sho[0] + 30, -(w.height + 20 + b.headR * 0.7) - shUp * 0.25];
    const sat: V = [w.sitOff + 8, -(142 + 10 * g) - b.headR * 0.42];
    head(mix(up[0], sat[0]) + p.sniff * 26, mix(up[1], sat[1]) + p.sniff * 70 + p.sniff * Math.sin(p.t * 14) * 4, p.tilt + p.sniff * 0.2);
  } else if (p.name === 'sit') {
    const sh = 142 + 10 * g, kx = (62 - 9 * g + 4 * c) / 58, ky = sh / 148;
    // on the way down or up the body still leans forward, over its haunches
    const pivot: V = [-50, -8];
    const leaned = (v: V): V => add(pivot, turn([v[0] - pivot[0], v[1] - pivot[1]], p.lean));
    const body = (id: string, z: number): void => {
      const o = leaned([0, 0]);
      put(id, o[0], o[1], p.lean, z);
    };
    body('sit', 2.6);
    body('bib', 0.5);
    put('haunch', 0, 0, 0, 1.3);
    for (let i = 0; i < 3; i++) body(`stripeS${i}`, 0.3);
    put('foot', 0, 0, 0, 0.9);
    for (let i = 0; i < 2; i++) {
      // the front paw that bats turns at the shoulder
      const a = i === 1 ? -1.2 * Math.abs(p.swat) : 0;
      const sx = 30 * kx, sy = -86 * ky;
      const dx = a ? sx - (sx * Math.cos(a) - sy * Math.sin(a)) : 0, dy = a ? sy - (sx * Math.sin(a) + sy * Math.cos(a)) : 0;
      put(`sitFore${i}`, dx, dy, a, 1.4);
      put(`sitPaw${i}`, dx, dy, a, 0.6);
    }
    put('curl', 0, 0, 0, 1.3);
    for (let i = 0; i < 2; i++) put(`band${i}`, 0, 0, 0, 0.25);
    put('curlTip', 62 * kx, -2 * ky, -0.22 * Math.max(0, Math.sin(p.t * 2.3)) * Math.max(0, Math.sin(p.t * 0.7)), 1.5);
    const at8 = leaned([8, -sh - b.headR * 0.42 + Math.sin(p.t * 2) * 1.5]);
    head(at8[0], at8[1], p.tilt + p.lean * 0.3);
  } else {
    const breath = 1 + Math.sin(p.t * 2.2) * 0.035;
    put('loaf', 0, 0, 0, 2.6, 1, breath);
    for (let i = 0; i < 3; i++) put(`stripeB${i}`, -52 + i * 34, -90 * breath + Math.abs(i - 1) * 6, (i - 1) * 0.25, 0.4);
    head(66, -46 * breath, 0.16);
    put('pawN', 74, -8, 0, 1.2);
    tail(-98, -18, 0.45, -0.2, 0.012, 2.4);
  }
  if (thin < 1) for (const it of out) (it.axis = at.x), (it.thin = thin);
  return out;
}

/** The light comes from the top left, as on the card. */
export function drawItems(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, sprites: Sprites, items: Item[], shadow = true): void {
  for (const it of items) {
    const s = sprites.get(it.id);
    if (!s) continue;
    g.save();
    if (shadow) {
      const d = it.z * Math.abs(it.sy);
      g.shadowColor = 'rgba(30,18,8,0.42)';
      g.shadowBlur = 1.5 + d * 1.3;
      // (shadow offsets ignore the transform)
      g.shadowOffsetX = d * 1.5;
      g.shadowOffsetY = d * 2.1;
    }
    if (it.thin !== undefined) g.translate(it.axis!, 0), g.scale(it.thin, 1), g.translate(-it.axis!, 0);
    g.translate(it.x, it.y);
    g.rotate(it.r);
    g.scale(it.sx, it.sy);
    g.drawImage(s.img, -s.ax, -s.ay);
    g.restore();
  }
}

