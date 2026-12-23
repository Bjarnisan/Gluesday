/**
 * A pair of scissors as they lie on a table: two steel blades with thickness, a ground bevel and a rounded back, crossing under a screw,
 * and two handles of moulded plastic (oval in section, one loop larger, a seam round the side, sometimes a soft ring inside). The adult's
 * pair is the one cards get; a child's and orange handles were tried too, but beside
 * photographs they are still picked out, so cards get the black pair. The stamp says nothing anybody sells under. The pivot is at 0, 0; all on z = 0.
 */
import type { RtMaterial, RtTexture, V3 } from '../../scene';
import { Body, linear, stuff, unit } from './mesh';
import type { Bit } from './bits';

const pick = <T>(rnd: () => number, list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (s: number): number => clamp(s) * clamp(s) * (3 - 2 * clamp(s));
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A smooth 0..1 noise over a grid of values, for the patches a surface is dull in. */
function noise(rnd: () => number, nx: number, ny: number): (u: number, v: number) => number {
  const g = Array.from({ length: (nx + 1) * (ny + 1) }, () => rnd());
  return (u, v) => {
    const x = clamp(u) * (nx - 1e-6), y = clamp(v) * (ny - 1e-6), i = Math.floor(x), j = Math.floor(y), a = smooth(x - i), b = smooth(y - j);
    const at = (p: number, q: number): number => g[q * (nx + 1) + p];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}

/** Three by five dots, the few letters the stamp needs. */
const FONT: Record<string, string> = {
  S: '111100111001111', T: '111010010010010', A: '010101111101101', I: '111010010010111', N: '101111111111101',
  L: '100100100100111', E: '111100110100111', R: '110101110110101', K: '101101110101101', V: '101101101101010', O: '111101101101111', ' ': '000000000000000',
};

/** Scratches: short bright or dark lines, nearly along `lean` (radians). */
function scratch(data: Uint8Array, w: number, h: number, rnd: () => number, n: number, lean: number, spread: number, value: number): void {
  for (let k = 0; k < n; k++) {
    let x = rnd() * w, y = rnd() * h;
    const a = lean + (rnd() - 0.5) * spread, len = 6 + rnd() * rnd() * 90;
    for (let i = 0; i < len; i++, x += Math.cos(a), y += (Math.sin(a) * h) / 64) {
      const p = (Math.floor(y) * w + Math.floor(x)) * 4;
      if (x < 0 || y < 0 || x >= w || y >= h) break;
      for (let c = 0; c < 3; c++) data[p + c] = data[p + c] * 0.35 + value * 0.65;
    }
  }
}

/** A blade's face: u runs along it, v from the cutting edge to the back. Grinding lines, scratches, a dull patch, the stamp. */
function steelFace(rnd: () => number, stamp: string, glued = false, marks = 1, satin = false): RtTexture {
  const w = 512, h = 64, data = new Uint8Array(w * h * 4), lines = Array.from({ length: h }, () => rnd()), dull = noise(rnd, 14, 3), long = noise(rnd, 6, 8), ground = noise(rnd, 190, 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // (what a blade mirrors of a room: a long streak broken into darker and lighter lengths, warm here and cool there)
    const g = satin
      ? 231 - 7 * lines[y] - 5 * dull(x / w, y / h) ** 2 - 14 * rnd()
      : 238 - 5 * lines[y] - 10 * ground(x / w, 0) - 5 * dull(x / w, y / h) ** 2 - 12 * rnd() - 34 * marks * smooth((long(x / w, y / h) - 0.45) * 3);
    const tint = satin ? 0 : 20 * marks * (dull(1 - x / w, y / h) - 0.5);
    data.set([g + tint * 0.6, g, g - tint, 255].map((v) => Math.max(0, Math.min(255, v))), (y * w + x) * 4);
  }
  scratch(data, w, h, rnd, 34, 0.0, 0.5, 255);
  if (satin) scratch(data, w, h, rnd, 14, 0.6, 1.6, 150);
  else scratch(data, w, h, rnd, 4, 0.3, 1, 180);
  scratch(data, w, h, rnd, 30, 1.4, 0.8, 205);
  const print = noise(rnd, 30, 8);
  for (let k = 0; k < 3; k++) {
    const cx = w * rnd(), cy = h * rnd(), rx = 18 + 22 * rnd(), ry = 8 + 10 * rnd();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d < 1) for (let c = 0; c < 3; c++) data[(y * w + x) * 4 + c] -= 34 * marks * (1 - d) * print(x / w, y / h);
    }
  }
  // (a dab of glue dried on it: dull and a little yellow, darker where its rim dried last)
  if (glued) {
    const wob = noise(rnd, 26, 7), cx = w * (0.42 + 0.3 * rnd()), cy = h * (0.25 + 0.3 * rnd()), rx = 22 + 20 * rnd(), ry = 9 + 7 * rnd();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry) + (wob(x / w, y / h) - 0.5) * 1.5;
      if (d >= 1) continue;
      const k = 0.55 * smooth((1 - d) * 6) + (d > 0.78 ? 0.25 : 0), p = (y * w + x) * 4;
      [200, 190, 158].forEach((v, c) => (data[p + c] += (v - data[p + c]) * k));
    }
  }
  // (a letter is about 2 mm high)
  let x0 = Math.floor(w * 0.34);
  for (const ch of stamp) {
    const rows = FONT[ch];
    if (rows) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (rows[j * 3 + i] === '1') for (let b = 0; b < 2; b++) {
      const p = ((30 + j * 2 + b) * w + x0 + i) * 4;
      if (p < data.length) data.set([158, 156, 150, 255], p);
    }
    x0 += 4;
  }
  return { width: w, height: h, data };
}

/** Moulded plastic after some use: faint clouds, fine pale scratches. The material's colour is that of a scratch. */
function scuffed(rnd: () => number): RtTexture {
  const w = 256, h = 64, data = new Uint8Array(w * h * 4), cloud = noise(rnd, 24, 6);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const g = 228 - 30 * Math.max(0, cloud(x / w, y / h) - 0.55) - 9 * rnd();
    data.set([g, g, g, 255], (y * w + x) * 4);
  }
  // (where it has knocked against things: two places, not all over)
  for (let k = 0; k < 2; k++) {
    const from = Math.floor(rnd() * 190), part = new Uint8Array(64 * h * 4);
    for (let y = 0; y < h; y++) part.set(data.subarray((y * w + from) * 4, (y * w + from + 64) * 4), y * 64 * 4);
    scratch(part, 64, h, rnd, 7, 0.3, 1.4, 255);
    for (let y = 0; y < h; y++) data.set(part.subarray(y * 64 * 4, (y + 1) * 64 * 4), (y * w + from) * 4);
  }
  // (dust and crumbs of paper that stayed on them)
  for (let k = 0; k < 110; k++) {
    const p = (Math.floor(rnd() * h) * w + Math.floor(rnd() * w)) * 4, v = 236 + 19 * rnd();
    for (let c = 0; c < 3; c++) data[p + c] = v;
  }
  scratch(data, w, h, rnd, 40, 1.2, 3, 240);
  return { width: w, height: h, data };
}

/** A superellipse's coordinate: square-ish for a large `n`, round for 2. */
const sup = (c: number, n: number): number => Math.sign(c) * Math.abs(c) ** (2 / n);

export function scissors(rnd: () => number, textures: RtTexture[], kind: 'adult' | 'child' = 'adult'): Bit {
  const child = kind === 'child';
  const tex = (t: RtTexture): number => textures.push(t) - 1;
  const name = pick(rnd, ['', 'TIRVO STAINLESS', 'STAINLESS STEEL', '']), face = tex(steelFace(rnd, name, false, child ? 0 : 0.5, child)), plain = tex(steelFace(rnd, '', rnd() < 0.6, child ? 0 : 0.5, child)), scuff = tex(scuffed(rnd));
  const steel = stuff([0.52, 0.5, 0.47], child ? 0.1 : 0.06, 0.04, { metal: 1, texture: face }), bevelled = stuff([0.46, 0.45, 0.43], child ? 0.16 : 0.09, 0.04, { metal: 1, texture: face });
  const under = [{ ...steel, texture: plain }, { ...bevelled, texture: plain }] as const;
  const edge = stuff([0.3, 0.3, 0.3], 0.3, 0.04, { metal: 1 }), worn = stuff([0.34, 0.33, 0.31], 0.34, 0.04, { metal: 1 });
  const colours = child ? pick(rnd, [['#c4211f', '#e8b51e'], ['#1457b8', '#e8b51e'], ['#1f8a46', '#e86a1c'], ['#d9481a', '#17726c']]) : pick(rnd, [['#202225', '#53575c']]);
  const soft = child || colours[0] !== colours[1];
  // (a little lighter than the colour: the texture darkens all but the scratches)
  const plastic = (hex: string, rough: number): RtMaterial => stuff(linear(hex).map((c) => Math.min(1, c * 1.3 + 0.004)) as V3, rough, 0.045, { texture: scuff });
  const grip = plastic(colours[0], 0.12), half_dull = plastic(colours[0], 0.16), dull = plastic(colours[0], 0.22), ring = plastic(colours[1], 0.34);

  const L = child ? 55 : 86, W = child ? 12.5 : 15, T = child ? 1.6 : 2.2, shank = child ? 22 : 30;
  const open = 0.09 + 0.2 * rnd(), body = new Body();
  const cover: [number, number, number][] = [[0, 0, child ? 9 : 11]];
  /** The top of the steel at the pivot: the screw sits on it. */
  let top = 0;

  // where fingers have been the mirror is duller, in two steps so that a smear has no hard rim
  const prints = new Map<string, RtMaterial>(), fingered = (m: RtMaterial, s: number): RtMaterial => {
    if (s <= 0.55) return m;
    const rough = s > 0.68 ? 0.11 : 0.07, key = `${rough} ${m.roughness} ${m.texture}`;
    return prints.get(key) ?? prints.set(key, { ...m, roughness: Math.max(m.roughness, rough) }).get(key)!;
  };
  for (const way of [-1, 1]) {
    const c = Math.cos(way * open), s = Math.sin(way * open);
    // (its own side is +y before mirroring; then it is turned open)
    const turned = (x: number, y: number, z: number): V3 => [c * x - s * way * y, s * x + c * way * y, z];
    const tipW = child ? 6.4 : 2.4;
    /** The child's point is round: the width closes like a circle over the last of it. */
    const tipL = child ? 4 : 2.2, cap = (x: number): number => (x > L - tipL ? Math.sqrt(Math.max(0, 1 - ((x - L + tipL) / tipL) ** 2)) : 1);
    // the cutting edge and the back, on its own side of the middle line; behind the pivot the shank crosses over to the other side
    const e = (x: number): number => (x >= 0 ? -0.7 + (tipW / 2) * (1 - cap(x)) : -0.7 - (child ? 8 * smooth(-x / shank) : 8 * smooth(-x / 14)));
    const b = (x: number): number => {
      const bulge = 1.6 * Math.exp(-((x / 9) ** 2));
      if (x < 0) return -0.7 + W + bulge - (W + 1.5) * smooth(-x / (child ? shank : 12));
      const f = x / L;
      return -0.7 + tipW + (W - tipW) * (1 - f ** (child ? 2.6 : 1.7)) + bulge - (tipW / 2) * (1 - cap(x));
    };
    const bevelW = (x: number): number => Math.min(child ? 3.6 : 4, 0.46 * (b(x) - e(x))) * smooth((x + 6) / 10) ;
    // the upper blade lies on the lower at the pivot; open, both come down to the table at their points
    const low = (x: number): number => (way > 0 ? 3.4 + T + 0.2 : 3.4) - (child ? 1.6 : way > 0 ? 3.45 + T : 3.25) * clamp(x / L);
    const thick = (x: number): number => T * (1 - 0.4 * clamp(x / L));
    /** The steel goes back into the plastic and no further. */
    const x0 = -shank + (child ? 8 : 12);
    const back = child ? 0.5 : 0.9;
    const waves = noise(rnd, 7, 1), lean = noise(rnd, 1, 26), along = noise(rnd, 4, 1), ground = noise(rnd, 150, 1);
    if (way > 0) top = low(0) + T;
    /** A knot `d` mm from the edge; `h` 0..1 of the thickness. */
    const at = (x: number, d: number, h: number): V3 => turned(x, e(x) + d, low(x) + h * thick(x));
    const height = (x: number, d: number): number => {
      const bw = bevelW(x), width = b(x) - e(x);
      if (bw > 0.05 && d < bw) return (child ? 0.34 : 0.22) + (child ? 0.66 : 0.78) * (d / bw);
      const r = back * Math.min(1, width / 3), in_ = d - (width - r);
      return in_ > 0 ? 1 - 0.55 * (1 - Math.sqrt(Math.max(0, 1 - (in_ / r) ** 2))) : 1;
    };
    const smear = noise(rnd, 9, 3);
    type Strip = [from: (x: number) => number, to: (x: number) => number, look: RtMaterial, cells: number];
    const width = (x: number): number => b(x) - e(x), flatEnd = (x: number): number => width(x) - back * Math.min(1, width(x) / 3);
    const flat = way > 0 ? steel : under[0];
    const strips: Strip[] = [[() => 0, bevelW, way > 0 ? bevelled : under[1], 6], [bevelW, flatEnd, flat, 18], [flatEnd, width, flat, 5]];
    for (const [from, to, look, cells] of strips) {
      const point = (u: number, v: number): V3 => {
        const x = x0 + (L - x0) * u, d = from(x) + (to(x) - from(x)) * v;
        return at(x, d, height(x, d));
      };
      body.grid(Math.round((L - x0) * (child ? 0.9 : 2.8)), cells, (u, v) => {
        const x = x0 + (L - x0) * u, d = from(x) + (to(x) - from(x)) * v;
        const du = 0.004, p = sub(point(Math.min(1, u + du), v), point(Math.max(0, u - du), v)), q = sub(point(u, Math.min(1, v + 0.02)), point(u, Math.max(0, v - 0.02)));
        let n = unit(cross(p, q));
        if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
        // The wheel's lines tilt the surface across the blade, finely; along it the steel only waves. No blade is flat either: it is
        // crowned across, bent along and rolled its own way, so a window shows in it as a streak with an edge and the rest mirrors the room.
        const over = d / Math.max(1, b(x) - e(x)) - 0.5, calm = child ? 0.3 : 0.6;
        const across = (lean(0, d / W) - 0.5) * 0.035 + (waves(u, 0) - 0.5) * 0.1 * calm + over * (child ? 0.3 * calm * way : 0.75) + (child ? 0 : 0.09 * way + 0.16 * (u - 0.5) * way);
        // (the wheel ran across the blade: fine lines from edge to back, seen where the light grazes)
        const length = (along(u, 0) - 0.5) * 0.14 * calm + (child ? 0 : 0.5 * (u - 0.45) + 0.05 * (ground(u, 0) - 0.5));
        const t = turned(1, 0, 0), y = turned(0, 1, 0);
        n = unit([n[0] + y[0] * across + t[0] * length, n[1] + y[1] * across + t[1] * length, n[2]]);
        const vv = clamp(d / (W + 1.6));
        return { p: point(u, v), n, t: [u, way > 0 ? vv : 1 - vv] };
      }, (u, v) => {
        const x = x0 + (L - x0) * u, d = from(x) + (to(x) - from(x)) * v;
        return child ? look : fingered(look, smear(u, v));
      });
    }
    // the two sides of the plate: the edge (very low) and the back
    for (const [d, h, sign] of [[() => 0, 0.22, -1], [width, 0.45, 1]] as [(x: number) => number, number, number][]) {
      body.grid(Math.round((L - x0) * 0.6), 1, (u, v) => {
        const x = x0 + (L - x0) * u;
        const n = turned(0, sign, 0.25);
        return { p: at(x, d(x), h * v), n, t: [u, v] };
      }, () => edge);
    }
    // (the point's own end)
    body.grid(8, 1, (u, v) => ({ p: at(L, width(L) * u, (0.22 + 0.5 * Math.sin(Math.PI * u)) * v), n: turned(1, 0, 0.3), t: [u, v] }), () => edge);
    for (let x = 8; x < L; x += 11) cover.push([...turned(x, e(x) + width(x) / 2, 0).slice(0, 2), width(x) / 2 + 2] as [number, number, number]);
    cover.push([...turned(L, 0, 0).slice(0, 2), 3] as [number, number, number]);

    // ---- the handle: on the other side of the middle line
    const finger = way > 0; // (the loop for the fingers is the long one)
    const a = child ? (finger ? 21 : 17) : finger ? 33 : 23, bb = child ? (finger ? 15 : 14.5) : finger ? 22 : 19.5;
    const inA = a - (child ? 7 : 9), inB = bb - (child ? 6.5 : 7.5);
    const cx = -shank - a - (child ? 8 : 13), cy = -(child ? 17 : 22) - (finger ? (child ? 2 : 5) : 0);
    const tilt = finger ? 0.3 : 0.12, ct = Math.cos(tilt), st = Math.sin(tilt);
    const loop = (u: number, rx: number, ry: number, n: number, dx: number): [number, number] => {
      const q = u * 2 * Math.PI, x = sup(Math.cos(q), n) * rx + dx, y = sup(Math.sin(q), n) * ry;
      return [cx + ct * x - st * y, cy + st * x + ct * y];
    };
    const thickness = child ? 7.4 : 8.8, mid = thickness / 2 + 0.05;
    const from: [number, number] = [-shank + (child ? 14 : 18.2), -(child ? 3.4 : 4.4)];
    const to = loop(0, (a + inA) / 2, 0, 2, 0), end: [number, number] = [to[0] - 2, to[1] + (finger ? 3 : 2)];
    const ctrl: [number, number] = [-shank, -(child ? 8 : 10.5)];
    const neck = Array.from({ length: 33 }, (_, i): [number, number, number] => {
      const u = i / 32, at_ = (k: 0 | 1): number => (1 - u) ** 2 * from[k] + 2 * u * (1 - u) * ctrl[k] + u * u * end[k];
      return [at_(0), at_(1), (child ? 4.8 : 6) + (child ? 1.2 : 2) * smooth((u - 0.55) / 0.45) - 0.5 * Math.sin(Math.PI * clamp((u - 0.2) * 1.8)) - (child ? 0 : 0.25 * smooth(1 - u * 4))];
    });
    const swell = rnd() * 6.3;
    /** How far outside a loop's outline: an oval a little out of true, as a moulded one that fits a hand is. */
    const oval = (x: number, y: number, rx: number, ry: number, n: number, dx: number): number => {
      const px = ct * (x - cx) + st * (y - cy) - dx, py = -st * (x - cx) + ct * (y - cy);
      const f = (Math.abs(px / rx) ** n + Math.abs(py / ry) ** n) ** (1 / n), q = Math.atan2(py, px);
      return (f - 1) * Math.min(rx, ry) * (1 + 0.16 * Math.abs(Math.sin(q)) * (rx / ry - 1)) - (finger ? 1.1 : 0.7) * Math.sin(2 * q + swell) * 0.8;
    };
    const smin = (p: number, q: number, k: number): number => {
      const h = clamp(0.5 + (q - p) / (2 * k));
      return q + (p - q) * h - k * h * (1 - h);
    };
    const hole = (x: number, y: number): number => oval(x, y, inA, inB, finger ? 2.7 : 2.05, finger ? -1.6 : -1.2);
    /** Below 0 inside the plastic. */
    const sdf = (x: number, y: number): number => {
      let n = 1e9;
      for (const [nx, ny, r] of neck) n = Math.min(n, Math.hypot(x - nx, y - ny) - r);
      const cut = x - (from[0] + (child ? 2.2 : -0.6)) - 0.35 * (y - from[1]);
      const body_ = -smin(-smin(oval(x, y, a, bb, finger ? 2.5 : 2.15, 0), n, 7), hole(x, y), 1.2);
      return child ? -smin(-body_, -cut, 0.8) : body_; // (an adult's neck ends round, as its last circle does)
    };
    const x1 = from[0] + 7, x0h = cx - a - 4, y0h = cy - a - 4, y1h = from[1] + 9;
    const wave = noise(rnd, 17, 13), used = noise(rnd, 11, 9), cell = 0.6;
    const nu = Math.ceil((x1 - x0h) / cell), nv = Math.ceil((y1h - y0h) / cell);
    const grad = (x: number, y: number): [number, number] => {
      const gx = sdf(x + 0.1, y) - sdf(x - 0.1, y), gy = sdf(x, y + 0.1) - sdf(x, y - 0.1), l = Math.hypot(gx, gy) || 1;
      return [gx / l, gy / l];
    };
    /** Half the plastic's height, and where its middle is. */
    const rise = (x: number): number => smooth((from[0] - x) / 7);
    const half = (x: number, d: number): number => {
      const H = (T + 3.6 + (thickness - T - 3.6) * rise(x)) / 2, R = H * 1.15;
      return H * Math.sqrt(1 - (1 - clamp(d / R)) ** 2)
        + clamp(d / 1.2) * (child ? 0 : 0.2) * Math.exp(-(((x - from[0] + 2.4) / 1.6) ** 2));
    };
    const zMid = (x: number): number => (low(from[0]) + T / 2) * (1 - rise(x)) + mid * rise(x);
    interface Knot {
      x: number;
      y: number;
      /** The plain grid point is outside the outline. */
      out: boolean;
      /** How far inside, and the way out from the nearest edge. */
      d: number;
      g: [number, number];
    }
    // (both faces of the moulding share their knots: the outline is costly to measure)
    const knots = new Array<Knot | undefined>((nu + 1) * (nv + 1));
    const knot = (i: number, j: number): Knot => {
      const key = j * (nu + 1) + i;
      let k = knots[key];
      if (!k) {
        let x = x0h + ((x1 - x0h) * i) / nu, y = y0h + ((y1h - y0h) * j) / nv;
        let f = sdf(x, y);
        const out = f >= 0;
        // (the way out matters near the edge only: further in the face is level)
        const g: [number, number] = f > -6 && f < 2 ? grad(x, y) : [0, 0];
        // (a knot just outside is drawn onto the outline, so that it is smooth)
        if (f > 0 && f < 2) (x -= g[0] * f), (y -= g[1] * f), (f = 0);
        // (and one by the soft ring's border is drawn onto that: two colours meet in a clean line)
        const off = soft && f < 0 ? hole(x, y) - 3.6 : 1;
        if (Math.abs(off) < 0.4) {
          const hx = hole(x + 0.1, y) - hole(x - 0.1, y), hy = hole(x, y + 0.1) - hole(x, y - 0.1), l = Math.hypot(hx, hy) || 1;
          (x -= (hx / l) * off), (y -= (hy / l) * off), (f = sdf(x, y));
        }
        knots[key] = k = { x, y, out, d: -f, g };
      }
      return k;
    };
    const four = (u: number, v: number): Knot[] => {
      const i = Math.floor(u * nu), j = Math.floor(v * nv);
      return [knot(i, j), knot(i + 1, j), knot(i, j + 1), knot(i + 1, j + 1)];
    };
    for (const side of [1, -1]) {
      body.grid(nu, nv, (u, v) => {
        const k = knot(Math.round(u * nu), Math.round(v * nv)), d = Math.max(0, k.d);
        let n: V3;
        if (d < 0.06) n = [k.g[0], k.g[1], side * 0.05];
        else {
          const slope = (half(k.x, d + 0.15) - half(k.x, Math.max(0, d - 0.15))) / (d + 0.15 - Math.max(0, d - 0.15));
          n = unit([slope * k.g[0], slope * k.g[1], 1]);
          n = unit([n[0] - ((half(k.x + 0.2, d) - half(k.x - 0.2, d)) / 0.4) * n[2], n[1], n[2]]);
          n = unit([n[0] + 0.022 * (wave(u, v) - 0.5), n[1] + 0.022 * (wave(1 - u, v) - 0.5), n[2]]);
          n = [n[0], n[1], side * n[2]];
        }
        const nt = turned(n[0], n[1], 0);
        return { p: turned(k.x, k.y, zMid(k.x) + side * half(k.x, d)), n: unit([nt[0], nt[1], n[2]]), t: [u, v] };
      }, (u, v) => {
        // (a cell is in if a corner of it is: its knots outside sit on the outline, so no teeth)
        const c = four(u, v);
        if (c.every((k) => k.out)) return null;
        if (soft && hole(c.reduce((t, k) => t + k.x, 0) / 4, c.reduce((t, k) => t + k.y, 0) / 4) < 3.6) return ring;
        const wear = used(u, v);
        return wear > 0.68 ? dull : wear > 0.58 ? half_dull : grip;
      });
    }
    // (the loop is longer than wide: two circles hug it better than one)
    for (const k of [-1, 1]) cover.push([...turned(cx + k * ct * (a - bb), cy + k * st * (a - bb), 0).slice(0, 2), bb + 1.5] as [number, number, number]);
    for (const [nx, ny, r] of [neck[0], neck[16]]) cover.push([...turned(nx, ny, 0).slice(0, 2), r + 2] as [number, number, number]);
    cover.push([...turned(-shank / 2, e(-shank / 2) + 4, 0).slice(0, 2), 7] as [number, number, number]);
  }

  // ---- the screw: a washer's rim, a low dome, a slot cut into it
  const R = child ? 3.8 : 5.2;
  const round = (profile: [r: number, z: number][], look: RtMaterial): void => {
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, z0] = profile[i], [r1, z1] = profile[i + 1], l = Math.hypot(r1 - r0, z1 - z0) || 1, nr = (z0 - z1) / l, nz = (r1 - r0) / l;
      body.grid(48, 1, (u, v) => {
        const q = u * 2 * Math.PI, r = r0 + (r1 - r0) * v;
        return { p: [r * Math.cos(q), r * Math.sin(q), z0 + (z1 - z0) * v], n: [nr * Math.cos(q), nr * Math.sin(q), Math.abs(nz)], t: [u, v] };
      }, () => look);
    }
  };
  const chrome = stuff([0.55, 0.53, 0.49], 0.2, 0.04, { metal: 1 });
  round([[R + 0.9, top], [R + 0.7, top + 0.45], [R, top + 0.5]], worn);
  round([[R, top + 0.3], [R - 0.15, top + 1.1], [R - 0.9, top + 1.45]], chrome);
  if (child) round([[R - 0.9, top + 1.45], [1.6, top + 1.9], [0, top + 2]], chrome);
  else {
    const turn = rnd() * 3.14, ct = Math.cos(turn), st = Math.sin(turn), D = R - 0.9;
    body.grid(40, 40, (u, v) => {
      let x = (u * 2 - 1) * D, y = (v * 2 - 1) * D;
      const l = Math.hypot(x, y);
      if (l > D) (x *= D / l), (y *= D / l);
      const across = x * -st + y * ct, k = Math.min(1, Math.hypot(x, y) / D), slot = Math.abs(across) < 0.55;
      const z = top + 1.45 + 0.35 * (1 - k * k) - (slot ? 0.8 : 0);
      return { p: [x, y, z], n: unit([(x / D) * 0.22, (y / D) * 0.22, 1]), t: [u, v] };
    }, (u, v) => (Math.abs((u * 2 - 1) * D * -st + (v * 2 - 1) * D * ct) < 0.45 ? edge : chrome));
  }
  // (an adult's pair is about 180 mm long, not more: it has to find room beside a card)
  const size = child ? 1 : 0.88;
  body.scale(size);
  return { body, cover: cover.map(([x, y, r]): [number, number, number] => [x * size, y * size, r * size]), high: child ? 10 : 11 };
}
