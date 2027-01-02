/**
 * A sheet of paper at rest (RND-179): how a card that simply lies on a table is not flat. One description for every render mode, so
 * the light on the sheet, the shadow its edge throws and the mesh of a real sheet all tell of the same paper.
 *
 * Paper bends in one direction at a time and never bulges like cloth, so every bend has straight rulings: what is round in it reads as
 * dented plastic (found by the ray tracer's side light).
 *
 *   bow       paper curls about its grain (the machine direction): one long bend across it, middle up, or one side rising more than
 *             the other from a part that lies flat
 *   corner    one corner, sometimes two, that somebody picked it up by: rolled up over a line across it, so it rises like a page
 *   hold      where a thumb held it by the edge: a shallow fold that runs in from the edge, fans out and is gone after some 50 mm (the
 *             long soft wedges of light on the blank sheet of references 16)
 *   waves     long low ridges, more towards the edges, where the paper takes up and loses damp first
 *   cockle    4-20 mm, hardly there on stiff card, clear on thin paper
 *   cloud     the formation: how thick the pulp lies. A tone, not a height. Almost nothing on white card and copy paper
 *
 * Heights are estimates: photos show shadows and slopes of light, not millimetres (references 16: a sheet on a table changes by
 * 6-14 % from side to side, its corners bend within 30-60 mm, a card in a pile throws a shadow of 1-3 mm).
 *
 * Pure. mm; x to the right, y DOWN from the card's top left corner; heights upwards from where the sheet touches the table (>= 0).
 */
import { fbm2D, fbmAt } from '../geometry/noise';
import { hashSeed } from '../util/random';

/** What a kind of paper does when it lies there. Heights in mm for a card of about 127 x 178 mm. */
export interface SheetForm {
  bow: number;
  /** Height of a lifted corner, and how far in from its tip it starts to rise. */
  corner: number;
  cornerRun: number;
  /** Nothing of it stands higher than this: its own weight holds it down. */
  most: number;
  /** Depth of the fold a thumb left at the edge. */
  hold: number;
  waves: number;
  /** From one ridge to the next, mm. */
  waveMm: number;
  cockle: number;
  cockleMm: number;
  /** Relative tone of the clouds and their size. */
  cloud: number;
  cloudMm: number;
}

export interface SheetSpec {
  /** The same seed is the same sheet. */
  seed: string;
  w: number;
  h: number;
  /** Direction of the grain. */
  grain: 'x' | 'y';
  form: SheetForm;
  /** How bent this one is: 1 = usual, 0 = dead flat. */
  bend: number;
}

export interface SheetAtRest {
  key: string;
  w: number;
  h: number;
  /** mm over the table. */
  height(x: number, y: number): number;
  /** Rise per mm along x and y. */
  slope(x: number, y: number): [number, number];
  /** Relative brightness of the pulp, around 0. */
  tone(x: number, y: number): number;
}

const unit = (...p: (string | number)[]): number => hashSeed(...p) / 4294967296;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export const sheetKey = (s: SheetSpec): string => [s.seed, s.w, s.h, s.grain, s.bend, ...Object.values(s.form)].join('|');

/** Half a step of the difference that gives the slope: finer than anything here. */
const EPS = 0.4;

/** Points on each side at which the shadow of the edge asks how high it stands. */
export const RIM_POINTS = 4;
/** The edge comes at least this near to the table somewhere, mm. */
const EDGE_NEAR = 0.7;

/**
 * The table under a stiff shape: it settles on points with its middle between them (two opposite corners can do: then it rocks). That is the plane that touches it from
 * below and is highest under the middle; found by nested search, because that height is concave in the two tilts.
 * -> height of the plane under the middle, its rise per mm along x and y.
 */
function rest(z: (x: number, y: number) => number, w: number, h: number): [number, number, number] {
  const N = 20, at: number[] = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) at.push((i / N - 0.5) * w, (j / N - 0.5) * h, z((w * i) / N, (h * j) / N));
  const under = (a: number, b: number): number => {
    let m = Infinity;
    for (let k = 0; k < at.length; k += 3) m = Math.min(m, at[k + 2] - a * at[k] - b * at[k + 1]);
    return m;
  };
  const best = (f: (v: number) => number): number => {
    let lo = -0.12, hi = 0.12;
    for (let i = 0; i < 22; i++) {
      const p = lo + (hi - lo) * 0.382, q = lo + (hi - lo) * 0.618;
      if (f(p) > f(q)) hi = q;
      else lo = p;
    }
    return (lo + hi) / 2;
  };
  const alongY = (a: number): number => best((b) => under(a, b));
  const a = best((v) => under(v, alongY(v))), b = alongY(a);
  return [under(a, b), a, b];
}

export function sheetAtRest(s: SheetSpec): SheetAtRest {
  const { w, h, form: f, seed, bend } = s;
  const n = hashSeed(seed, 'sheet'), R = 0.5 * Math.hypot(w, h);
  // a big sheet bows more, a small one less (same paper, same curl)
  const big = Math.min(2.2, Math.max(0.12, (R / 109) ** 1.5));

  // ---- the bow: the way it bends runs across the grain, give or take some degrees; a little of it along the grain as well
  const across = s.grain === 'y' ? 0 : Math.PI / 2, turn = across + 0.5 * (unit(seed, 'turn') - 0.5);
  const c = Math.cos(turn), q = Math.sin(turn), reach = (Math.abs(c) * w + Math.abs(q) * h) / 2;
  const bow = bend * big * f.bow * (0.75 + 0.5 * unit(seed, 'bow'));
  const domed = unit(seed, 'side') < 0.6, off = 0.4 * (unit(seed, 'off') - 0.5);
  const more = unit(seed, 'more') < 0.5 ? 1 : -1, less = 0.1 + 0.35 * unit(seed, 'less');

  // ---- corners: 0 top left, 1 top right, 2 bottom right, 3 bottom left
  const first = Math.min(3, Math.floor(4 * unit(seed, 'corner')));
  const lifted = [first];
  if (unit(seed, 'second') < 0.45) lifted.push((first + (unit(seed, 'which') < 0.6 ? 2 : 1)) % 4);
  const corners = lifted.map((k, i) => {
    const sx = k === 0 || k === 3 ? 1 : -1, sy = k < 2 ? 1 : -1;
    const a = Math.atan2(h, w) + 0.5 * (unit(seed, 'lean', k) - 0.5);
    const run = Math.min(Math.min(w, h) * (0.42 + 0.25 * unit(seed, 'run', k)), 1.5 * f.cornerRun);
    return {
      x: sx > 0 ? 0 : w, y: sy > 0 ? 0 : h, dx: sx * Math.cos(a), dy: sy * Math.sin(a), run,
      up: bend * Math.min(1, run / f.cornerRun) * f.corner * (i ? 0.35 + 0.35 * unit(seed, 'up', k) : 0.8 + 0.4 * unit(seed, 'up', k)),
    };
  });

  // ---- thumbs: at one or two edges, not near a corner
  const side = Math.min(3, Math.floor(4 * unit(seed, 'thumb')));
  const thumbs = (unit(seed, 'thumbs') < 0.6 ? [side, (side + 1 + Math.floor(3 * unit(seed, 'thumb2'))) % 4] : [side]).map((k, i) => {
    const at = 0.25 + 0.5 * unit(seed, 'thumb-at', k), a = [Math.PI / 2, Math.PI, -Math.PI / 2, 0][k] + 0.9 * (unit(seed, 'thumb-to', k) - 0.5);
    return {
      x: k === 1 ? w : k === 3 ? 0 : at * w, y: k === 0 ? 0 : k === 2 ? h : at * h, dx: Math.cos(a), dy: Math.sin(a),
      long: Math.min(0.55 * Math.min(w, h), 44 + 34 * unit(seed, 'thumb-long', k)),
      deep: bend * f.hold * (i ? 0.6 : 1) * (0.7 + 0.6 * unit(seed, 'thumb-deep', k)) * (unit(seed, 'thumb-up', k) < 0.5 ? 1 : -1),
    };
  });

  // ---- waves: ridges that follow each other along the sheet
  const run = across + Math.PI / 2 + 0.5 * (unit(seed, 'waves') - 0.5), tc = Math.cos(run), ts = Math.sin(run), phase = 6.283 * unit(seed, 'phase');
  // (asked for at hundreds of thousands of places, one after the other)
  const wave = fbmAt(n + 11, f.waveMm / 2, 1), cockle = fbmAt(n + 29, f.cockleMm, 2, 0.4), patch = fbmAt(n + 31, 50, 1);
  const raw = (x: number, y: number): number => {
    const p = ((x - w / 2) * c + (y - h / 2) * q) / reach;
    let z: number;
    if (domed) z = -bow * Math.abs(p - off) ** 2.5;
    else {
      const a = Math.max(0, more * p + 0.12), b = Math.max(0, 0.1 - more * p);
      z = bow * (a ** 2.2 + less * b ** 2.2);
    }
    for (const k of corners) {
      const d = 1 - ((x - k.x) * k.dx + (y - k.y) * k.dy) / k.run;
      if (d > 0) z += k.up * d ** 2.4;
    }
    for (const k of thumbs) {
      const l = (x - k.x) * k.dx + (y - k.y) * k.dy, t = (y - k.y) * k.dx - (x - k.x) * k.dy;
      const left = 1 - Math.max(0, l) / k.long;
      // (a cone: narrow at the thumb, wider and shallower inwards)
      if (left > 0) z += k.deep * left ** 3 * (left * (6 * left - 15) + 10) * Math.exp(-((t / (6.5 + 0.2 * Math.max(0, l))) ** 2));
    }
    const a = x * tc + y * ts, g = y * tc - x * ts;
    const edge = Math.max(0, Math.min(x, y, w - x, h - y)), rim = 0.45 + 0.55 * Math.exp((-5 * edge) / Math.min(w, h));
    if (f.waves > 0) z += bend * f.waves * rim * (1.3 * wave(a, g / 5) + 0.5 * Math.sin((6.283 * a) / (1.7 * f.waveMm) + phase));
    if (f.cockle > 0) z += bend * f.cockle * 1.6 * cockle(a, g * 0.4) * (0.7 + 0.6 * patch(x, y));
    return z;
  };
  const [low0, tx0, ty0] = rest(raw, w, h);
  const stands = (i: number, j: number): number => raw(i * w, j * h) - low0 - tx0 * (i - 0.5) * w - ty0 * (j - 0.5) * h;
  let top = 0, near = Infinity;
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5], [0.5, 0.5]]) top = Math.max(top, stands(i, j));
  for (let k = 0; k < 4 * RIM_POINTS; k++) {
    const t = (k % RIM_POINTS) / RIM_POINTS, m = Math.floor(k / RIM_POINTS);
    near = Math.min(near, m === 0 ? stands(t, 0) : m === 1 ? stands(1, t) : m === 2 ? stands(1 - t, 1) : stands(0, 1 - t));
  }
  // (the whole shape gives way, more and more: its bends stay where they are)
  const most = f.most * Math.max(0.35, bend) * Math.min(1.4, Math.sqrt(R / 109)), held = most > 0 ? 1 / Math.sqrt(1 + (top / most) ** 2) : 0;
  // (and its own weight brings some of its edge close to the table: it does not hover on its middle)
  const give = Math.min(held, EDGE_NEAR / Math.max(near, EDGE_NEAR));
  const own = (x: number, y: number): number => give * raw(x, y), low = give * low0, tx = give * tx0, ty = give * ty0;

  const { form } = s;
  return {
    key: sheetKey(s),
    w, h,
    height: (x, y) => Math.max(0, own(x, y) - low - tx * (x - w / 2) - ty * (y - h / 2)),
    slope: (x, y) => [(own(x + EPS, y) - own(x - EPS, y)) / (2 * EPS) - tx, (own(x, y + EPS) - own(x, y - EPS)) / (2 * EPS) - ty],
    tone: (x, y) => form.cloud * (1.1 * fbm2D(x, y * 0.85, n + 53, form.cloudMm, 2, 0.6) + 0.9 * fbm2D(x, y, n + 59, 3.2 * form.cloudMm, 1)),
  };
}


/** Height (mm) of the edge, clockwise from the top left corner, RIM_POINTS per side: what throws the shadow on the table. */
export function rimOf(s: SheetAtRest): number[] {
  const out: number[] = [];
  const at = [[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]];
  for (let k = 0; k < 4; k++) {
    const [a, b] = [at[k], at[(k + 1) % 4]];
    for (let i = 0; i < RIM_POINTS; i++) out.push(s.height(a[0] + ((b[0] - a[0]) * i) / RIM_POINTS, a[1] + ((b[1] - a[1]) * i) / RIM_POINTS));
  }
  return out;
}

/** How far the outline draws back at a corner that stands up, of its height: we look down a little from the near side, and what bends up gets shorter. */
const DRAW_BACK = 0.16, DRAW_BACK_MOST = 0.8;

/** The outline at the corner that stands highest: where (mm), how far along the sides it is felt (mm), and how far it lies inside the flat one (mm). */
export interface LiftedCorner { x: number; y: number; run: number; inMm: number }

export function liftedCorner(s: SheetAtRest): LiftedCorner {
  let best = { x: 0, y: 0, z: -1 };
  for (const [x, y] of [[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]]) {
    const z = s.height(x, y);
    if (z > best.z) best = { x, y, z };
  }
  return { x: best.x, y: best.y, run: 0.5 * Math.min(s.w, s.h), inMm: Math.min(DRAW_BACK_MOST, DRAW_BACK * best.z) };
}

export interface SheetMap {
  width: number;
  height: number;
  /** RGBA per texel: slope x, slope y, height mm, tone. The first and last texels lie half a texel inside the edges. */
  data: Float32Array;
}

/** Where the light on the sheet is asked for (render/sheetDraw.ts sheetLight), across and down: the slopes there, one after another. */
export const LIGHT_AT = [9, 11] as const;
export function lightSlopes(s: Pick<SheetAtRest, 'w' | 'h' | 'slope'>): number[] {
  const [nx, ny] = LIGHT_AT, out: number[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push(...s.slope(((i + 0.5) / nx) * s.w, ((j + 0.5) / ny) * s.h));
  return out;
}

/** Texels per mm: the finest thing in it is a cockle of some 4 mm. */
export const SHEET_PX_PER_MM = 1;

export function bakeSheetMap(s: SheetAtRest, perMm = SHEET_PX_PER_MM): SheetMap {
  const width = Math.max(8, Math.round(s.w * perMm)), height = Math.max(8, Math.round(s.h * perMm));
  // the heights once, with a rim of one texel around them, and the slopes from those
  const sx = s.w / width, sy = s.h / height, W = width + 2, z = new Float32Array(W * (height + 2));
  for (let j = 0; j < height + 2; j++) for (let i = 0; i < W; i++) z[j * W + i] = s.height((i - 0.5) * sx, (j - 0.5) * sy);
  const data = new Float32Array(4 * width * height);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const k = (j + 1) * W + i + 1, o = 4 * (j * width + i);
      data[o] = (z[k + 1] - z[k - 1]) / (2 * sx);
      data[o + 1] = (z[k + W] - z[k - W]) / (2 * sy);
      data[o + 2] = z[k];
      data[o + 3] = s.tone((i + 0.5) * sx, (j + 0.5) * sy);
    }
  return { width, height, data };
}

/** How bent the sheets of a hand of this level are (0 Daycare .. 1 God-like). A perfect hand still works with real paper. */
export function bendOf(skill: number): number {
  const by = [1.35, 1.2, 1, 0.7, 0.45], at = 4 * clamp01(skill), i = Math.min(3, Math.floor(at));
  return by[i] + (by[i + 1] - by[i]) * (at - i);
}
