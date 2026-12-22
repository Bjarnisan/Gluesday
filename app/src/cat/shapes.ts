/**
 * The paper cat: the cut pieces of the cat as polygons, designed per skill level. Pure.
 * Units are canvas px of the sprite sheet (150 dpi: 100 px = 17 mm). Every polygon is relative to the joint it turns on.
 */
import { walkerOf } from './gait';

export type Pt = [number, number];

export interface PartDef {
  id: string;
  color: string;
  pts: Pt[];
  /** 'hand' = cut with the card's scissors at the card's skill; 'fine' = small thing, kept as drawn. */
  cut: 'hand' | 'small' | 'fine';
}

export const COL = {
  fur: '#e08a36',
  dark: '#a9561d',
  cream: '#f4e4c4',
  /** The far pair of legs, a shade darker. */
  farFur: '#b8671f',
  farCream: '#d5bf93',
  pink: '#e4868c',
  ink: '#2b2320',
  white: '#fbf8f0',
  gold: '#d3992a',
  brass: '#c9a24a',
};

/** Seeded noise in [-1, 1]. */
export function rand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

function spline(ctrl: Pt[], per = 8): Pt[] {
  const n = ctrl.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

export interface Style {
  s: number;
  /** 1 at Daycare, 0 from Master up. */
  clumsy: number;
  /** 0 below Weekend crafter .. 1 at Master: slimmer, longer, pointier. */
  grace: number;
}

export function styleOf(s: number): Style {
  return { s, clumsy: Math.max(0, 1 - s / 0.75) ** 1.3, grace: Math.max(0, Math.min(1, (s - 0.3) / 0.45)) };
}

/** A hand that cannot keep a line: control points pushed about, then smoothed (less smoothing = more corners). */
function hand(st: Style, seed: number, ctrl: Pt[], amp = 1): Pt[] {
  const r = rand(seed);
  let w = 0, h = 0;
  for (const [x, y] of ctrl) (w = Math.max(w, Math.abs(x))), (h = Math.max(h, Math.abs(y)));
  const d = (8 * st.clumsy + 0.3 * (1 - st.grace)) * amp * Math.min(1, Math.max(w, h) / 50);
  const moved = ctrl.map(([x, y]): Pt => [x + r() * d, y + r() * d]);
  return st.clumsy > 0.75 ? spline(moved, 2) : spline(moved, 9);
}

/** An ellipse as `n` control points. */
const oval = (cx: number, cy: number, rx: number, ry: number, n = 10, rot = 0): Pt[] =>
  Array.from({ length: n }, (_, i): Pt => {
    const a = (i / n) * Math.PI * 2;
    const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)];
  });

/** A round-ended strip from (0,0) to (dx,dy), `a` wide at the start and `b` at the end. */
function capsule(dx: number, dy: number, a: number, b: number): Pt[] {
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  const at = (t: number, side: number, along = 0): Pt => [ux * (t * len + along) + nx * side, uy * (t * len + along) + ny * side];
  return [
    at(0, 0, -a / 2), at(0, a / 2), at(0.5, (a + b) / 4), at(1, b / 2), at(1, b * 0.35, b * 0.38), at(1, 0, b / 2),
    at(1, -b * 0.35, b * 0.38), at(1, -b / 2), at(0.5, -(a + b) / 4), at(0, -a / 2),
  ];
}

/** Sizes the pose code needs to put the pieces together (all depend on skill). */
export interface Body {
  style: Style;
  headR: number;
  legLen: number;
  bodyLen: number;
  tailLen: number;
  tailSegs: number;
  eyeR: [number, number];
}

export function bodyOf(s: number): Body {
  const st = styleOf(s);
  const c = st.clumsy, g = st.grace;
  return {
    style: st,
    headR: 62 + 12 * c - 8 * g,
    legLen: 58 + 26 * g - 6 * c,
    bodyLen: 180 + 12 * g,
    tailLen: 36 + 8 * g - 4 * c,
    tailSegs: 4,
    eyeR: [15 + 10 * c - 1.5 * g, 15 - 3 * c - 1.5 * g],
  };
}

export function catParts(s: number): PartDef[] {
  const b = bodyOf(s);
  const st = b.style;
  const c = st.clumsy, g = st.grace, R = b.headR;
  const out: PartDef[] = [];
  const add = (id: string, color: string, pts: Pt[], cut: PartDef['cut'] = 'hand') => out.push({ id, color, pts, cut });
  const h = (seed: number, ctrl: Pt[], amp = 1) => hand(st, seed, ctrl, amp);

  // head (origin = its middle)
  add('head', COL.fur, h(1, [
    [0, -R * 0.86], [R * 0.6, -R * 0.72], [R * 0.95, -R * 0.2], [R * (1.12 - 0.08 * g), R * 0.28], [R * 0.6, R * (0.72 + 0.04 * g)],
    [0, R * (0.82 + 0.06 * g)], [-R * 0.6, R * 0.72], [-R * (1.12 - 0.08 * g), R * 0.28], [-R * 0.95, -R * 0.2], [-R * 0.6, -R * 0.72],
  ], 1.2));
  const earH = R * (0.78 + 0.3 * g);
  for (const [id, seed, k] of [['earL', 2, 1], ['earR', 3, 1 - 0.3 * c]] as const) {
    const eh = earH * k, ew = R * (0.36 - 0.05 * g);
    add(id, COL.fur, h(seed, [[-ew, 6], [-ew * 0.55, -eh * 0.55], [0, -eh], [0, -eh], [ew * 0.6, -eh * 0.5], [ew, 6], [0, 14]]));
    add(`${id}In`, COL.pink, h(seed + 10, [[-ew * 0.55, -4], [0, -eh * 0.68], [0, -eh * 0.68], [ew * 0.55, -4], [0, 2]], 0.6), 'small');
  }
  add('muzzle', COL.cream, h(4, [[0, -13], [22, -15], [34, 0], [24, 15], [6, 12], [0, 18], [-6, 12], [-24, 15], [-34, 0], [-22, -15]], 0.8));
  add('nose', COL.pink, spline([[-9, -5], [0, -7], [9, -5], [2, 6], [-2, 6]], 4), 'fine');
  add('mouth', COL.ink, spline([[-14, 0], [-7, 6], [0, -1], [0, -6], [2, -1], [7, 6], [14, 0], [8, 10], [0, 5], [-8, 10]], 4), 'fine');
  const god = s > 0.9;
  const wn = c > 0.6 ? 2 : god ? 5 : 3;
  for (const [id, side] of [['whiskL', -1], ['whiskR', 1]] as const) {
    for (let i = 0; i < wn; i++) {
      const ang = (i - (wn - 1) / 2) * (god ? 0.17 : 0.26) + rand(20 + i + side)() * 0.2 * c;
      const len = R * (0.75 + 0.3 * g + (god ? 0.25 : 0)) * (1 + rand(40 + i)() * 0.25 * c);
      const th = god ? 1 : 1.6 + 3 * c;
      const x = Math.cos(ang) * len * side, y = Math.sin(ang) * len;
      add(`${id}${i}`, c > 0.5 ? COL.ink : COL.white, [[0, -th], [x * 0.55, y * 0.55 - th * 0.8 - 3], [x, y], [x * 0.55, y * 0.55 + th * 0.4 - 3], [0, th]], 'fine');
    }
  }
  b.eyeR.forEach((r, i) => {
    const almond = 1 - 0.18 * g;
    add(`eye${i}`, COL.white, h(30 + i, oval(0, 0, r * (1 + 0.12 * g), r * almond, 9), 0.5), 'small');
    // God-like cuts the green of the eye too
    if (god) add(`iris${i}`, '#7fae4a', spline(oval(0, 0, r * 0.7, r * 0.74, 8), 5), 'fine');
    add(`pupil${i}`, COL.ink, spline(oval(0, 0, r * (0.55 - 0.18 * g), r * (0.55 + 0.2 * g) * almond, 8), 5), 'fine');
    add(`lid${i}`, COL.ink, spline([[-r, -1], [0, 6], [r, -1], [r * 0.9, 4], [0, 12], [-r * 0.9, 4]], 5), 'fine');
  });
  for (let i = -1; i <= 1; i++) add(`stripeH${i + 1}`, COL.dark, h(50 + i, [[-7 + Math.abs(i), 0], [0, -3], [7 - Math.abs(i), 0], [1, 26 - 7 * Math.abs(i)], [-1, 26 - 7 * Math.abs(i)]], 0.5), 'small');

  // walking body (origin = its middle)
  const L = b.bodyLen / 2, bh = 42 - 7 * g + 5 * c;
  add('torso', COL.fur, h(5, [
    [-L, -bh * 0.2], [-L * 0.75, -bh * 0.95], [-L * 0.2, -bh * (0.85 - 0.15 * g)], [L * 0.45, -bh * 0.95], [L * 0.9, -bh * 0.6], [L, bh * 0.1],
    [L * 0.7, bh * 0.85], [L * 0.1, bh * (0.95 - 0.3 * g)], [-L * 0.5, bh * (0.9 - 0.25 * g)], [-L * 0.92, bh * 0.55],
  ], 1.3));
  add('belly', COL.cream, h(6, [[-L * 0.5, 0], [0, -8], [L * 0.55, -2], [L * 0.35, 12], [-L * 0.25, 14]]));
  for (let i = 0; i < 3; i++) add(`stripeB${i}`, COL.dark, h(60 + i, [[-11, 0], [0, -4], [11, 0], [4, 34 - i * 4], [0, 38 - i * 4]], 0.7), 'small');

  // legs, in pieces that turn on one another (origin = the upper joint; the paw's: its middle). Each end is round and as wide
  // as the piece it meets, so a bent joint shows no gap and no corner
  const w = walkerOf(b);
  /** A tapered piece from the joint straight down, round at both ends. */
  const limb = (seed: number, len: number, top: number, end: number, k: number): Pt[] => {
    const r = rand(seed);
    const cap = (cy: number, rad: number, from: number): Pt[] =>
      Array.from({ length: 5 }, (_, i): Pt => {
        const a = from + (i / 4) * Math.PI;
        return [Math.cos(a) * rad, cy + Math.sin(a) * rad];
      });
    const belly = (0.5 * (top + end)) / 2 + 1;
    const pts: Pt[] = [...cap(len, (end / 2) * k, 0), [-belly * k, len * 0.5], ...cap(0, (top / 2) * k, Math.PI), [belly * k, len * 0.5]];
    // (a wobbly hand, but the joints stay round)
    return spline(pts.map(([x, y]): Pt => [x + r() * 3 * c, y + r() * 2 * c]), 5);
  };
  const [px, py] = w.paw;
  const paw: Pt[] = spline([[-px, py * 0.2], [-px * 0.75, -py * 0.75], [0, -py], [px * 0.75, -py * 0.8], [px + 3, py * 0.15], [px * 0.7, py * 0.8], [0, py * 0.8], [-px * 0.75, py * 0.8]], 6);
  const wide = { arm: 36 - 8 * g, elbow: 25 - 5 * g, wrist: 19 - 3 * g, thigh: 50 - 12 * g, knee: 27 - 5 * g, hock: 18 - 3 * g, toe: 19 - 3 * g };
  for (const [side, fur, cream, k] of [['F', COL.farFur, COL.farCream, 1 - 0.1 * c], ['N', COL.fur, COL.cream, 1 + 0.08 * c]] as const) {
    const n = side === 'F' ? 170 : 180;
    add(`arm${side}`, fur, limb(n, w.bone.arm, wide.arm, wide.elbow, k), 'small');
    add(`fore${side}`, fur, limb(n + 1, w.bone.fore, wide.elbow, wide.wrist, k), 'small');
    add(`thigh${side}`, fur, limb(n + 2, w.bone.thigh, wide.thigh, wide.knee, k), 'small');
    add(`shank${side}`, fur, limb(n + 3, w.bone.shank, wide.knee, wide.hock, k), 'small');
    add(`meta${side}`, fur, limb(n + 4, w.bone.meta, wide.hock, wide.toe * 0.85, k), 'small');
    add(`paw${side}`, cream, paw, 'fine');
  }

  // tail (origin = the joint it hangs on)
  for (let i = 0; i < b.tailSegs; i++) {
    const wa = (30 - i * 3.5) * (1 - 0.3 * g), wb = (30 - (i + 1) * 3.5) * (1 - 0.3 * g);
    add(`tail${i}`, i === b.tailSegs - 1 ? COL.cream : i % 2 ? COL.dark : COL.fur, h(90 + i, capsule(b.tailLen, 0, wa, wb), 0.5), 'small');
  }

  // sitting (every piece's origin = the ground under the cat, facing right): a pear of a body, one round thigh with a hind
  // foot poking out in front of it, two slim front legs close together, a chest ruff, and the tail wrapped round the feet
  const kx = (62 - 9 * g + 4 * c) / 58, ky = (142 + 10 * g) / 148;
  const at = (ctrl: Pt[]): Pt[] => ctrl.map(([x, y]): Pt => [x * kx, y * ky]);
  add('sit', COL.fur, h(7, at([
    [-16, -152], [14, -150], [34, -124], [44, -88], [40, -44], [34, -8], [0, -2], [-46, -2], [-70, -20], [-72, -50], [-58, -82], [-38, -108], [-28, -134],
  ]), 1));
  add('bib', COL.cream, spline(at([[-16, -134], [10, -142], [33, -122], [34, -100], [26, -78], [20, -90], [13, -62], [5, -84], [-6, -68], [-8, -92], [-20, -108]]), st.clumsy > 0.75 ? 1 : 3), 'small');
  add('haunch', COL.fur, h(9, at([[-44, -84], [-18, -74], [-2, -48], [-4, -22], [-22, -4], [-52, -2], [-76, -18], [-80, -46], [-68, -72]]), 0.8));
  add('foot', COL.cream, h(12, oval(-20 * kx, -8, 21 - 3 * g, 10 - g, 9), 0.5), 'small');
  // the tabby marks run in from the back, shortest last
  [[-78, -52, 0.12, 28], [-73, -31, -0.3, 24], [-68, -71, 0.55, 22]].forEach(([x, y, a, len], i) => {
    const turn = (p: Pt): Pt => [x * kx + p[0] * Math.cos(a) - p[1] * Math.sin(a), y * ky + p[0] * Math.sin(a) + p[1] * Math.cos(a)];
    add(`stripeS${i}`, COL.dark, h(120 + i, [[0, -7], [len * 0.5, -5], [len, 0], [len * 0.5, 3], [0, 6]], 0.3).map(turn), 'small');
  });
  for (let i = 0; i < 2; i++) {
    const fx = (i ? 30 : 4) * kx;
    const w = (i ? 1 : 0.94) * (1 - 0.1 * g);
    add(`sitFore${i}`, COL.fur, h(130 + i, [[-8, -6], [-9, -44], [-14, -84], [-7, -100], [7, -98], [13, -80], [9, -42], [9, -6], [0, -2]].map(([x, y]): Pt => [fx + x * w * (1 + 0.15 * c), y * ky]), 0.5));
    add(`sitPaw${i}`, COL.cream, h(140 + i, oval(fx + 2, -7, 15 - 2 * g + 2 * c, 9 - g, 9), 0.5), 'small');
  }
  // one long curl of tail round the feet (two pieces so that the tip can flick)
  const curl: Pt[] = [[-66, -30], [-65, -4], [-36, 13], [6, 16], [42, 10], [62, -2]];
  const ribbon = (line: Pt[], wide: (t: number) => number): Pt[] => {
    const up: Pt[] = [], down: Pt[] = [];
    line.forEach(([x, y], i) => {
      const [ax, ay] = line[Math.max(0, i - 1)], [bx, by] = line[Math.min(line.length - 1, i + 1)];
      const len = Math.hypot(bx - ax, by - ay) || 1, w = wide(i / (line.length - 1)) / 2;
      up.push([x - ((by - ay) / len) * w, y + ((bx - ax) / len) * w]);
      down.push([x + ((by - ay) / len) * w, y - ((bx - ax) / len) * w]);
    });
    return [...up, ...down.reverse()];
  };
  const thick = 1 - 0.18 * g + 0.1 * c;
  add('curl', COL.fur, h(150, ribbon(at(curl), (t) => (26 - 8 * t) * thick), 0.35), 'small');
  // (the tip starts where the curl ends; its own origin is that joint)
  add('curlTip', COL.cream, h(151, ribbon([[-4, 1], [10, -5], [19, -15], [23, -27]], (t) => (19 - 7 * t) * thick), 0.3), 'small');
  for (const [i, x, y, a] of [[0, -48, 7.5, 0.55], [1, 14, 16, -0.07]] as const) {
    const cos = Math.cos(a), sin = Math.sin(a), half = 11.5 * thick;
    add(`band${i}`, COL.dark, ([[-5, -half], [5, -half], [3, half], [-3, half]] as Pt[]).map(([px, py]): Pt => [x * kx + px * cos - py * sin, y * ky + px * sin + py * cos]), 'small');
  }

  // lying loaf (origin = the ground under it)
  add('loaf', COL.fur, h(11, [
    [-108, -28], [-82, -76], [-20, -96], [52, -84], [96, -52], [104, -14], [70, 0], [0, 3], [-70, 0], [-102, -8],
  ], 1.4));

  // brass split pins at the joints: the Daycare cat shows big ones, a Master hides them
  if (g < 0.9) add('pin', COL.brass, spline(oval(0, 0, 8 - 4 * g, 8 - 4 * g, 8), 4), 'fine');
  return out;
}

/** Things on the desk that are not the cat. (The paper ball is drawn by ball.ts.) */
export function propParts(): PartDef[] {
  const st = styleOf(0.5);
  const h = (seed: number, ctrl: Pt[], amp = 1) => hand(st, seed, ctrl, amp);
  const out: PartDef[] = [];
  out.push({ id: 'heart', color: '#d23a4c', pts: spline([[0, 16], [-18, -2], [-14, -18], [0, -9], [14, -18], [18, -2]], 8), cut: 'fine' });
  out.push({ id: 'zed', color: '#f4efe2', pts: [[-14, -16], [14, -16], [14, -9], [-3, 9], [14, 9], [14, 16], [-14, 16], [-14, 9], [3, -9], [-14, -9]], cut: 'fine' });
  return out;
}

/** Where the four toes sit around the pad. */
export const TOES: Pt[] = [[-17, -6], [-7, -16], [7, -16], [17, -6]];
