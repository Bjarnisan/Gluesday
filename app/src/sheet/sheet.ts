/**
 * A sheet of paper at rest (RND-179): how a card that simply lies on a table is not flat. One description for every render mode, so
 * the light on the sheet, the shadow its edge throws and the mesh of a real sheet all tell of the same paper.
 *
 *   bow       paper curls about its grain (the machine direction): one long bend across it, middle up, or one side rising more than
 *             the other from a part that lies flat
 *   corner    one corner, sometimes two, that somebody picked it up by: bent about a slanting line, so it rises like a page
 *   waves     30-80 mm, more towards the edges, where the paper takes up and loses damp first
 *   cockle    4-20 mm, hardly there on stiff card, clear on thin paper
 *   cloud     the formation: how thick the pulp lies. A tone, not a height. Almost nothing on white card and copy paper
 *
 * Heights are estimates: photos show shadows and slopes of light, not millimetres (references 16: a sheet on a table changes by
 * 6-14 % from side to side, its corners bend within 30-60 mm, a card in a pile throws a shadow of 1-3 mm).
 *
 * Pure. mm; x to the right, y DOWN from the card's top left corner; heights upwards from where the sheet touches the table (>= 0).
 */
import { fbm2D } from '../geometry/noise';
import { hashSeed } from '../util/random';

/** What a kind of paper does when it lies there. Heights in mm for a card of about 127 x 178 mm. */
export interface SheetForm {
  bow: number;
  /** Height of a lifted corner, and how far in from its tip it starts to rise. */
  corner: number;
  cornerRun: number;
  /** Nothing of it stands higher than this: its own weight holds it down. */
  most: number;
  waves: number;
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
  const turn = (s.grain === 'y' ? 0 : Math.PI / 2) + 0.35 * (unit(seed, 'turn') - 0.5) * Math.PI;
  const c = Math.cos(turn), q = Math.sin(turn);
  const bow = bend * big * f.bow * (0.75 + 0.5 * unit(seed, 'bow'));
  const domed = unit(seed, 'side') < 0.6, off = 0.4 * (unit(seed, 'off') - 0.5), twist = 0.6 * (unit(seed, 'twist') - 0.5);
  const more = unit(seed, 'more') < 0.5 ? 1 : -1, less = 0.1 + 0.35 * unit(seed, 'less');

  // ---- corners: 0 top left, 1 top right, 2 bottom right, 3 bottom left
  const first = Math.min(3, Math.floor(4 * unit(seed, 'corner')));
  const lifted = [first];
  if (unit(seed, 'second') < 0.45) lifted.push((first + (unit(seed, 'which') < 0.6 ? 2 : 1)) % 4);
  const corners = lifted.map((k, i) => {
    const sx = k === 0 || k === 3 ? 1 : -1, sy = k < 2 ? 1 : -1;
    const a = Math.PI / 4 + 0.7 * (unit(seed, 'lean', k) - 0.5);
    const run = Math.min(0.9 * Math.min(w, h), f.cornerRun * (0.8 + 0.5 * unit(seed, 'run', k)));
    return {
      x: sx > 0 ? 0 : w, y: sy > 0 ? 0 : h, dx: sx * Math.cos(a), dy: sy * Math.sin(a), run,
      up: bend * Math.min(1, run / f.cornerRun) * f.corner * (i ? 0.35 + 0.35 * unit(seed, 'up', k) : 0.8 + 0.4 * unit(seed, 'up', k)),
    };
  });

  const lean = (unit(seed, 'lattice') < 0.5 ? 1 : -1) * (0.35 + 0.3 * unit(seed, 'lattice2')), tc = Math.cos(lean), ts = Math.sin(lean);
  const raw = (x: number, y: number): number => {
    const u = (x - w / 2) / R, v = (y - h / 2) / R;
    const p = u * c + v * q, t = -u * q + v * c;
    let z: number;
    if (domed) z = -bow * (2.4 * (p - off) * (p - off) + twist * p * t + 0.2 * t * t);
    else {
      const a = Math.max(0, more * p + 0.12 + 0.5 * twist * t), b = Math.max(0, 0.1 - more * p - 0.5 * twist * t);
      z = bow * (2.6 * a ** 2.2 + 2.6 * less * b ** 2.2 + 0.15 * t * t);
    }
    for (const k of corners) {
      const d = 1 - ((x - k.x) * k.dx + (y - k.y) * k.dy) / k.run;
      if (d > 0) z += k.up * d ** 2.4;
    }
    // (longer along the grain: paper gives way across it; turned, so that the lattice of the noise never shows)
    const g0 = s.grain === 'y' ? y : x, a0 = s.grain === 'y' ? x : y;
    const g = g0 * tc - a0 * ts, a = g0 * ts + a0 * tc;
    const edge = Math.max(0, Math.min(x, y, w - x, h - y)), rim = 0.5 + 0.5 * Math.exp(-((edge / 30) ** 2));
    if (f.waves > 0) z += bend * f.waves * rim * 1.6 * fbm2D(a, g * 0.75, n + 11, 58, 2, 0.3);
    if (f.cockle > 0) z += bend * f.cockle * 1.6 * fbm2D(a, g * 0.6, n + 29, f.cockleMm, 2, 0.4) * (0.7 + 0.6 * fbm2D(x, y, n + 31, 50, 1));
    return z;
  };
  const [low0, tx0, ty0] = rest(raw, w, h);
  let top = 0;
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5], [0.5, 0.5]]) top = Math.max(top, raw(i * w, j * h) - low0 - tx0 * (i - 0.5) * w - ty0 * (j - 0.5) * h);
  // (the whole shape gives way, more and more: its bends stay where they are)
  const most = f.most * Math.max(0.35, bend) * Math.min(1.4, Math.sqrt(R / 109)), give = most > 0 ? 1 / Math.sqrt(1 + (top / most) ** 2) : 0;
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

/** Points on each side at which the shadow of the edge asks how high it stands. */
export const RIM_POINTS = 4;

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

export interface SheetMap {
  width: number;
  height: number;
  /** RGBA per texel: slope x, slope y, height mm, tone. The first and last texels lie half a texel inside the edges. */
  data: Float32Array;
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
