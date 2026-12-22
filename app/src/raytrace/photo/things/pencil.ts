/**
 * A used pencil: six painted flats with softened edges, sharpened to a point (where the cone meets the flats the paint ends in the
 * scallops one knows), the lead, and at the other end either a metal band with its rubber or the bare wood with the lead in it.
 * A few tooth marks and chips of paint. Lies along +x from x = 0 to its length, on a flat, so its axis is `FLAT` up.
 */
import type { RtMaterial, RtTexture, V3 } from '../../scene';
import { Body, linear, stuff } from './mesh';

/** Half the width across the flats, and out to a corner. */
export const FLAT = 3.6;
const CORNER = FLAT / Math.cos(Math.PI / 6) - 0.12;
/** Half angle of the sharpened cone, and how thick the lead is. */
const CONE = (10.5 * Math.PI) / 180, LEAD = 1.05;
const PAINTS = ['#e8a317', '#b3261e', '#1f5c45', '#23508f', '#d9b23a'];

/** Bare wood of the pencil: pale cedar with a grain along it. Made once per photo, a few kB. */
export function woodTexture(rnd: () => number): RtTexture {
  const w = 128, h = 128, data = new Uint8Array(w * h * 4);
  const lines = Array.from({ length: w }, () => rnd()), drift = Array.from({ length: h }, () => rnd());
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = lines[(x + Math.floor(drift[(y >> 3) % h] * 3)) % w], shade = 1 - 0.2 * k * k - 0.06 * rnd();
    data.set([228 * shade, 184 * shade ** 1.3, 140 * shade ** 1.6, 255], (y * w + x) * 4);
  }
  return { width: w, height: h, data };
}

export function pencil(rnd: () => number, wood: number): { length: number; paint: RtMaterial; body: Body } {
  const length = 112 + 55 * rnd(), rubber = rnd() < 0.55;
  const paint = stuff(linear(PAINTS[Math.floor(rnd() * PAINTS.length)]), 0.16, 0.045);
  const bare = stuff([1, 1, 1], 0.55, 0.03, { texture: wood }), lead = stuff([0.075, 0.075, 0.082], 0.34, 0.04, { metal: 0.55 });
  const band = stuff([0.62, 0.63, 0.65], 0.3, 0.04, { metal: 1 }), gum = stuff(linear('#d98b86'), 0.6, 0.035);
  const body = new Body(), tan = Math.tan(CONE), start = rubber ? 16 : 0, end = length;

  // tooth marks near the far end of the handle, and where the paint came off
  const bites = Array.from({ length: rnd() < 0.7 ? 5 + Math.floor(rnd() * 7) : 0 }, () => ({ x: start + 4 + 22 * rnd(), a: rnd() * 2 * Math.PI, deep: 0.2 + 0.35 * rnd(), wide: 0.7 + rnd() }));
  const chips = Array.from({ length: 7 }, () => ({ x: start + rnd() * (length - start - 30), a: rnd() * 2 * Math.PI, long: 0.3 + 1.8 * rnd(), wide: 0.06 + 0.12 * rnd() }));
  const around = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  // where the sharpener tore the paint off a little further back: a few notches and a fine raggedness
  const notches = Array.from({ length: 6 + Math.floor(rnd() * 6) }, () => ({ a: rnd() * 2 * Math.PI, wide: 0.04 + 0.1 * rnd(), deep: 0.1 + 0.3 * rnd() }));
  const fine = Array.from({ length: 96 }, () => rnd());
  const nick = (a: number): number => notches.reduce((d, n) => Math.max(d, n.deep * Math.max(0, 1 - Math.abs(around(a, n.a)) / n.wide)), 0.07 * fine[Math.floor((a / (2 * Math.PI)) * 96) % 96]);
  const dent = (x: number, a: number): number => bites.reduce((d, b) => Math.max(d, b.deep * Math.exp(-(((x - b.x) / b.wide) ** 2) - (around(a, b.a) / 0.35) ** 2)), 0);

  /** The six flats: radius and the way out at the angle `a` (0 = +y, a quarter turn = up; one flat lies down). */
  const hex = (a: number): { r: number; out: number } => {
    const k = Math.round((a + Math.PI / 2) / (Math.PI / 3)), flat = k * (Math.PI / 3) - Math.PI / 2;
    const r = FLAT / Math.cos(a - flat);
    return { r: Math.min(r, CORNER), out: r > CORNER - 0.12 ? a : flat };
  };
  // rings along the pencil, close together where something happens
  const xs: number[] = [];
  const cone = end - CORNER / tan;
  for (let x = start; x < cone - 1; x += x < start + 30 ? 0.6 : 5) xs.push(x);
  for (let x = cone - 1; x < end - 0.35 / tan; x += x < cone + 4 ? 0.22 : 0.9) xs.push(x);
  xs.push(end - 0.35 / tan, end - 0.05 / tan);
  const N = 144, ringAt = (v: number): number => xs[Math.min(xs.length - 1, Math.round(v * (xs.length - 1)))];
  const radius = (x: number, a: number): number => Math.min(hex(a).r - dent(x, a), (end - x) * tan);
  const at = (u: number, v: number): { p: V3; n: V3; t: [number, number] } => {
    const a = u * 2 * Math.PI, x = ringAt(v), h = hex(a), r = radius(x, a), sharp = (end - x) * tan < h.r;
    // (the lean of a dent, taken from its neighbours)
    const dx = (dent(x + 0.2, a) - dent(x - 0.2, a)) / 0.4, da = (dent(x, a + 0.05) - dent(x, a - 0.05)) / 0.1 / FLAT;
    const out = sharp ? a : h.out;
    const n: V3 = [sharp ? Math.sin(CONE) : dx, Math.cos(out) * (sharp ? Math.cos(CONE) : 1) - Math.sin(a) * da, Math.sin(out) * (sharp ? Math.cos(CONE) : 1) + Math.cos(a) * da];
    // (a picture's place in the atlas ends at 0 and 1: beyond them it is black)
    return { p: [x, r * Math.cos(a), FLAT + r * Math.sin(a)], n, t: [u, x / length] };
  };
  body.grid(N, xs.length - 1, at, (u, v) => {
    const a = u * 2 * Math.PI, i = Math.min(xs.length - 2, Math.floor(v * (xs.length - 1))), x = (xs[i] + xs[i + 1]) / 2;
    const conical = (end - x) * tan;
    if (conical < LEAD) return lead;
    if (conical < hex(a).r - 0.02 + nick(a) || dent(x, a) > 0.24) return bare;
    return chips.some((c) => Math.abs(x - c.x) < c.long && Math.abs(around(a, c.a)) < c.wide) ? bare : paint;
  });

  const disc = (x: number, way: number, r: (a: number) => number, look: (share: number) => RtMaterial): void =>
    body.grid(N, 8, (u, v) => {
      const a = u * 2 * Math.PI, q = r(a) * v;
      return { p: [x, q * Math.cos(a), FLAT + q * Math.sin(a)], n: [way, 0, 0], t: [0.5 + (q * Math.cos(a)) / 9, 0.5 + (q * Math.sin(a)) / 9] };
    }, (_, v) => look(v));
  disc(end - 0.05 / tan, 1, () => 0.05, () => lead);
  if (!rubber) disc(0, -1, (a) => radius(0, a), (v) => (v < 0.26 ? lead : bare));
  else {
    // the band: a little narrower than the pencil is wide, with two pressed rings; the rubber worn round
    const tube = (from: number, to: number, r: (s: number) => number, look: RtMaterial): void =>
      body.grid(48, 40, (u, v) => {
        const a = u * 2 * Math.PI, x = from + (to - from) * v, q = r(v), lean = (r(Math.min(1, v + 0.01)) - r(Math.max(0, v - 0.01))) / (0.02 * (to - from));
        return { p: [x, q * Math.cos(a), FLAT + q * Math.sin(a)], n: [-lean, Math.cos(a), Math.sin(a)] };
      }, () => look);
    const ridge = (v: number): number => FLAT + 0.12 - 0.22 * (Math.exp(-(((v - 0.25) / 0.05) ** 2)) + Math.exp(-(((v - 0.75) / 0.05) ** 2)));
    tube(5.5, start + 0.3, ridge, band);
    const worn = 1 + rnd() * 2;
    tube(0, 5.6, (v) => (FLAT - 0.18) * Math.min(1, Math.sqrt(1 - (1 - Math.min(1, (v * 5.6) / worn)) ** 2) * 0.55 + 0.45), gum);
    disc(0, -1, () => (FLAT - 0.18) * 0.45, () => gum);
    disc(start + 0.3, 1, () => FLAT + 0.1, () => band);
  }
  return { length, paint, body };
}
