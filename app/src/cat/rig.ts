/** The paper cat: a pose -> which pieces go where, and how they are laid down with their shadows. */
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
}

export type PoseName = 'walk' | 'sit' | 'sleep';

export interface Pose {
  name: PoseName;
  /** Walk cycle, radians. 0 and still = standing. */
  phase: number;
  moving: boolean;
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
  name: 'sit', phase: 0, moving: false, t: 0, look: [0, 0], sniff: 0, tilt: 0, swat: 0, eyesShut: false, purr: 0, ...over,
});

/** Where the cat is: the ground point under its middle, +1 = facing right, size. */
export interface Place {
  x: number;
  y: number;
  face: 1 | -1;
  size: number;
  /** Lift off the ground (a hop), px. */
  up: number;
}

export function catItems(b: Body, p: Pose, at: Place): Item[] {
  const out: Item[] = [];
  const { clumsy: c, grace: g } = b.style;
  const swell = 1 + p.purr * (0.06 + 0.02 * Math.sin(p.t * 26));
  const k = at.size * swell;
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
    const swing = p.moving ? 0.42 : 0;
    const bob = p.moving ? -Math.abs(Math.sin(p.phase)) * (5 + 5 * c) : 0;
    const lean = p.moving ? Math.sin(p.phase) * 0.07 * c : 0;
    const L = b.bodyLen / 2, hipY = -b.legLen - 8;
    const bodyY = hipY - 14 + bob;
    const leg = (i: number, x: number, off: number, z: number, front: boolean) => {
      let a = Math.sin(p.phase + off) * swing;
      if (front && i === 1 && p.swat !== 0) a = -Math.abs(p.swat) * (p.swat > 0 ? 1.2 : 2.3);
      const lift = p.moving ? -Math.max(0, Math.cos(p.phase + off)) * 8 : 0;
      put(`leg${i}`, x, hipY + bob * 0.6 + lift, a, z);
      put(`paw${i}`, x, hipY + bob * 0.6 + lift, a, 0.5);
      pin(x, hipY + bob * 0.6 + lift);
    };
    tail(-L * 0.9, bodyY - 14, -2.45 - 0.15 * g, 0.28 + 0.16 * g, 0.16);
    leg(0, -L * 0.52, Math.PI, 0.8, false);
    leg(2, L * 0.62, 0, 0.8, true);
    put('torso', 0, bodyY, lean - p.sniff * -0.06, 2.6);
    put('belly', 4, bodyY + 27 - 4 * g, lean, 0.4);
    for (let i = 0; i < 3; i++) put(`stripeB${i}`, -42 + i * 30, bodyY - 36 + 4 * g, lean + (i - 1) * 0.1, 0.4);
    leg(3, -L * 0.72, 0, 1.8, false);
    if (!p.swat) leg(1, L * 0.42, Math.PI, 1.8, true);
    head(L * 0.95 + p.sniff * 26, bodyY - 36 + p.sniff * 70 + bob * 0.4 + p.sniff * Math.sin(p.t * 14) * 4, p.tilt + p.sniff * 0.2);
    // the batting paw comes round in front of the face
    if (p.swat) leg(1, L * 0.62, 0, 3.5, true);
  } else if (p.name === 'sit') {
    const sh = 142 + 10 * g, kx = (62 - 9 * g + 4 * c) / 58, ky = sh / 148;
    put('sit', 0, 0, 0, 2.6);
    put('bib', 0, 0, 0, 0.5);
    put('haunch', 0, 0, 0, 1.3);
    for (let i = 0; i < 3; i++) put(`stripeS${i}`, 0, 0, 0, 0.3);
    put('foot', 0, 0, 0, 0.9);
    for (let i = 0; i < 2; i++) {
      // the front paw that bats turns at the shoulder
      const a = i === 1 ? -1.2 * Math.abs(p.swat) : 0;
      const sx = 30 * kx, sy = -86 * ky;
      const dx = a ? sx - (sx * Math.cos(a) - sy * Math.sin(a)) : 0, dy = a ? sy - (sx * Math.sin(a) + sy * Math.cos(a)) : 0;
      put(`fore${i}`, dx, dy, a, 1.4);
      put(`foreP${i}`, dx, dy, a, 0.6);
    }
    put('curl', 0, 0, 0, 1.3);
    for (let i = 0; i < 2; i++) put(`band${i}`, 0, 0, 0, 0.25);
    put('curlTip', 62 * kx, -2 * ky, -0.22 * Math.max(0, Math.sin(p.t * 2.3)) * Math.max(0, Math.sin(p.t * 0.7)), 1.5);
    head(8, -sh - b.headR * 0.42 + Math.sin(p.t * 2) * 1.5, p.tilt);
  } else {
    const breath = 1 + Math.sin(p.t * 2.2) * 0.035;
    put('loaf', 0, 0, 0, 2.6, 1, breath);
    for (let i = 0; i < 3; i++) put(`stripeB${i}`, -52 + i * 34, -90 * breath + Math.abs(i - 1) * 6, (i - 1) * 0.25, 0.4);
    head(66, -46 * breath, 0.16);
    put('paw1', 60 - b.legLen, -b.legLen - 2, -0.15, 1.2);
    tail(-98, -18, 0.45, -0.2, 0.012, 2.4);
  }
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
    g.translate(it.x, it.y);
    g.rotate(it.r);
    g.scale(it.sx, it.sy);
    g.drawImage(s.img, -s.ax, -s.ay);
    g.restore();
  }
}

