/**
 * Yarn in a final picture: several plies wound round each other, each a bundle of strands that turns the other way, in a haze of loose
 * hairs on all sides. In every other view it is a picture on a relief (craftbox/sprites.ts); from there comes the line it lies along.
 * Measured in real photos (references 07, 11, 12, 18): knitting yarn on a card is about 3.4 mm thick and dull. Its twist is loose: the ridges are about 0.8 of its
 * width apart and run at some 30 degrees to it, shallow, in some wools hardly there. From where one looks at a card its outline is soft and no single hair is seen.
 * String is twisted hard, ridges 0.6 of its width apart, with few hairs, but up to several widths long.
 */
import { finish } from '../../util/steps';
import type { YarnLine } from '../../craftbox/sprites';
import { mulberry32 } from '../../util/random';
import type { V3 } from '../../ui/pages/card3d/book';
import type { RtMesh, RtTexture } from '../scene';

export interface YarnLook {
  sizeMm: number;
  /** Knitting yarn, else cord: a hard twist with fewer hairs. */
  soft: boolean;
  /** Cord made as cotton string (CraftLayer.cordV 2): absent, the hard even cord of before. */
  cotton?: true;
  /** Wool with full cut ends, and in 3D paper down that lies along it (CraftLayer.roundV 2). Absent: as in 1.1.0. */
  tuft?: true;
  seed: number;
  /** Sewing thread, in single stitches that come up out of a hole and go down into the next; its colour, linear. */
  thread?: V3;
  /** Sewn so that the thread fills its holes (CraftLayer.fitV): it stays nearly full where it goes down. */
  fit?: true;
  /** Made since thread got its own kinds (CraftLayer.sewV 2): absent, a yarn as it was in 1.0.0. */
  v?: 2;
  /** A pipe cleaner (shape/pipe.ts): 1 - the skill of who bent it. */
  pipe?: number;
  /** A pipe cleaner or tinsel stem as made since 30 Dec 2026 (CraftLayer.pipeV 2): crisp bundles; a dyed film flashes in its dye. */
  crisp?: true;
  /** A pipe cleaner with dense fur (CraftLayer.furV). */
  dense?: true;
  /** That pipe cleaner is of tinsel (shape/tinsel.ts). */
  tinsel?: true;
  /** Its strips go round what stands beside it (CraftLayer.stemV 2). */
  round?: true;
  /** 0..1: a poor, worn material in a small hand's box: it swells and thins, its twist drifts, it is furred and splits. */
  poor?: number;
}

/** How a kind of yarn is made. `ridge`: from one ply to the next, in widths; `mid`, `ply`: where the middle of a ply is and how thick it is, in half widths.
 *  `drift`: its twist gets tighter and looser by up to this share along it (by eye: spun wool is no rope), `swell`: so much a single ply grows and thins out.
 *  `hairs`, `nap`: per mm of it, those that stand off and the short ones that lie on it; `tall`, `stands`: how far those come off it at most, mm, and how
 *  few do; `hairR`: half their thickness (wool is coarser than cotton). */
const WOOL = { plies: 6, strands: 6, ridge: 0.8, mid: 0.58, ply: 0.43, groove: 0.12, wavers: 0.08, drift: 0.24, swell: 0.2, hairs: 2.5, nap: 90, tall: 0.5, stands: 1.7, hairR: 0.016, hairMm: [0.8, 3.5], off: 0.6 } as const;
const CORD = { plies: 3, strands: 8, ridge: 0.62, mid: 0.52, ply: 0.53, groove: 0.1, wavers: 0.03, drift: 0.03, swell: 0.03, hairs: 3.5, nap: 22, tall: 0.2, stands: 3, hairR: 0.011, hairMm: [0.6, 3], off: 0.6 } as const;
/** Cotton string: matt, its plies not quite alike, a short fur that gathers in places, single fibres over the twist, ends come undone (baker's and
 *  butcher's twine, references 07 and 32; with its plies clean and even it was polished plastic). */
const COTTON = { plies: 3, strands: 8, ridge: 0.62, mid: 0.52, ply: 0.53, groove: 0.045, wavers: 0.06, drift: 0.06, swell: 0.08, hairs: 5, nap: 52, tall: 0.34, stands: 1.8, hairR: 0.01, hairMm: [0.5, 2.2], off: 0.55 } as const;
/** At a cut end of cord the plies come apart over so many widths. */
const CORD_END = 1.4;
/** Sewing cotton (references 11, 24): two plies lying close, a ridge every width and a half (closer and deeper it was rope), a little sheen and hardly a hair. As the picture of the other views it was a lump of clay. */
const THREAD = { plies: 2, strands: 3, ridge: 1.4, mid: 0.36, ply: 0.64, groove: 0.1, wavers: 0.03, drift: 0.05, swell: 0.04, hairs: 0.8, nap: 9, tall: 0.09, stands: 3, hairR: 0.006, hairMm: [0.3, 1.1], off: 0.5 } as const;
/** Thicker than sewing thread it is wool laced through (a small child's): more hairs, and longer ones. */
const WOOLLY = { ...THREAD, hairs: 2.6, nap: 30, tall: 0.3, hairR: 0.012, hairMm: [0.5, 2] as const };
/** Wool laced through by a small child: loose thick plies in a fur of curly hairs (video frames of knitting wool, the same day). */
const LACING = { plies: 3, strands: 5, ridge: 1, mid: 0.56, ply: 0.48, groove: 0.13, wavers: 0.1, drift: 0.22, swell: 0.22, hairs: 1.6, nap: 210, tall: 0.55, stands: 1.8, hairR: 0.0065, hairMm: [0.8, 3], off: 0.45 } as const;
/** Knitting yarn of today's cards: a wider halo of fine curled hairs than 1.0.0's. */
const WOOL2 = { ...WOOL, plies: 4, strands: 9, ridge: 1.05, mid: 0.54, ply: 0.51, groove: 0.07, wavers: 0.11, drift: 0.34, swell: 0.3, hairs: 2.2, nap: 420, tall: 0.7, stands: 1.8, hairR: 0.007, hairMm: [1, 4.2], off: 0.45 } as const;
/** These two wear their fibres as a soft halo: fine ones that bow off the ply and curl back, and their plies are not all one lightness. */
export const isHalo = (look: YarnLook): boolean => (look.thread ? look.sizeMm > 1.3 : look.soft && !!look.v);
/** The tuft that a cut end of wool is (YarnLook.tuft): so many fibres on a ply, from how far back and how long (widths), and over how much its plies run to a point under them. */
const TUFT = { fibres: 420, back: 0.5, long: [0.16, 0.5], parts: 6, point: 0.45 } as const;
/** Between two of its rings, mm; over so much of a stitch it gets narrow and goes down into the hole, and how deep, in half widths. */
const THREAD_STEP = 0.18, DOWN_MM = 0.45, DOWN = 1.3;
/** (fit) In a hole it fills it goes down later and less, so that the two stitches meet in it with hardly a gap. */
const FIT_MM = 0.3, FIT_DOWN = 0.5;
/** Between two rings of a ply, mm; corners per strand; so much of the yarn is pressed flat where it lies. */
const STEP_MM = 0.3, PER_STRAND = 5, SUNK = 0.1;
/** It is too stiff for a bend tighter than about its own width, and for following a step of what lies under it more steeply than this. */
const STIFF = 0.9, STEEP = 0.35;
/** At a cut end the plies come apart over so many widths. */
const LOOSE_END = 1.3;
const HAIR_R = 0.011, HAIR_PARTS = 12;
/** So much of a ply its picture of fibres covers before it turns back, mm; and that picture, px (round a ply, along it). */
const FIBRES_MM = 12, FIBRES_W = 128, FIBRES_H = 640;
/** No more short fibres than this on one yarn, however long it is. */
const MOST_NAP = 32000;

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

let fibres: Float32Array | null = null;
const fibrePictures = new Map<number, { tex: RtTexture; mean: number }>();
/** No fibre gives back more than this share of the light. */
const MOST_BACK = 0.95;
/**
 * What a ply is made of: fibres side by side, some paler, some in the shade between others, each running along for some mm. Without it the plies looked
 * like modelling clay (in real wool at a card's distance fine light and dark lines run along every ply, reference 18). How strong: by eye.
 * `mean`: how light it is on average, linear, so that the yarn keeps its colour (`bright`: the most of its three parts). In pale wool the fibres differ
 * less: none can give back more light than falls on it.
 */
export function yarnFibres(bright: number, mottled = false): { tex: RtTexture; mean: number } {
  const W = FIBRES_W, H = FIBRES_H, v = (fibres ??= strewnFibres());
  let sum = 0, most = 0;
  for (const q of v) { sum += q; most = Math.max(most, q); }
  const mean = sum / v.length, share = Math.floor(20 * Math.min(1, Math.max(0, (MOST_BACK / Math.max(0.01, bright) - 1) / (most / mean - 1)))) / 20, key = share + (mottled ? 10 : 0), had = fibrePictures.get(key);
  if (had) return had;
  const data = new Uint8Array(4 * W * H);
  // (patches of a few mm, some 10 % lighter and darker: no two plies are quite alike)
  const patch = mottled ? waver(mulberry32(13), 8 * H, 90) : null;
  v.forEach((o, i) => { const q = (mean + share * (o - mean)) * (patch ? 1 + 0.11 * share * patch((i % W >> 5) * 2 * H + Math.floor(i / W)) : 1), s = Math.round(255 * (q <= 0.0031308 ? 12.92 * q : 1.055 * q ** (1 / 2.4) - 0.055)); data.set([s, s, s, 255], 4 * i); });
  const made = { tex: { width: W, height: H, data }, mean };
  fibrePictures.set(key, made);
  return made;
}

const cordPictures = new Map<number, { tex: RtTexture; mean: number; dim: number }>();
let cotton: Float32Array | null = null;
/** What the pictures below are made from, in parts: once, and long enough to be felt. */
export function* fibresReady({ cotton: cord }: Pick<YarnLook, 'cotton'>): Generator<void, void> {
  if (!fibres) { fibres = strewnFibres(); yield; }
  if (cord && !cotton) { cotton = cottonFibres(); yield; }
}
/** What a ply of cotton cord is made of: the fibres along it, short ones lying crosswise over them, patches a few mm long that are a little greyer, and
 *  specks. Cotton is never as white as paper: a pale cord gives back a little less (`dim`), and no fibre more than falls on it. */
export function cordFibres(bright: number): { tex: RtTexture; mean: number; dim: number } {
  const W = FIBRES_W, H = FIBRES_H, v = (cotton ??= cottonFibres());
  const dim = 1 - 0.3 * Math.max(0, bright - 0.6), key = Math.floor(20 * Math.min(2.5, MOST_BACK / Math.max(0.01, bright * dim))), had = cordPictures.get(key);
  if (had) return had;
  let mean = v.reduce((a, q) => a + q, 0) / v.length;
  // (the palest are held down to what falls on them; twice, as that lowers the mean)
  for (let k = 0; k < 2; k++) { const most = (key / 20) * mean; mean = v.reduce((a, q) => a + Math.min(q, most), 0) / v.length; }
  const most = (key / 20) * mean, data = new Uint8Array(4 * W * H);
  v.forEach((o, i) => { const q = Math.min(1, o, most), s = Math.round(255 * (q <= 0.0031308 ? 12.92 * q : 1.055 * q ** (1 / 2.4) - 0.055)); data.set([s, s, s, 255], 4 * i); });
  const made = { tex: { width: W, height: H, data }, mean, dim };
  cordPictures.set(key, made);
  return made;
}

function cottonFibres(): Float32Array {
  const W = FIBRES_W, H = FIBRES_H, v = (fibres ??= strewnFibres()).map((q) => 0.6 + 1.5 * (q - 0.62)), rnd = mulberry32(29);
  const lay = (x: number, y: number, w: number, to: number): void => { if (x >= 0 && x < W && y >= 0 && y < H) v[y * W + x] += w * (to - v[y * W + x]); };
  // (round a ply 128 px are about a millimetre, along it 53)
  for (let n = 0; n < 560; n++) {
    const long = 8 + 30 * rnd(), lean = (rnd() < 0.5 ? -1 : 1) * (0.8 + 2.4 * rnd()), light = rnd() < 0.55 ? 0.95 : 0.4, x = rnd() * W, y = Math.floor(rnd() * H);
    for (let k = 0; k < long; k++) { const at = x + lean * k + 3 * Math.sin(k / 7 + n); for (let i = 0; i < 3; i++) lay(Math.floor(at) + i, y + k, i === 1 ? 0.75 : 0.35, light); }
  }
  const patches = waver(rnd, H, 110), side = waver(rnd, H, 37);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) v[y * W + x] *= 1 + 0.1 * patches(y) + 0.06 * side((y + 5 * x) % H);
  for (let n = 0; n < 90; n++) { const x = Math.floor(rnd() * W), y = Math.floor(rnd() * H), to = 0.12 + 0.2 * rnd(); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) lay(x + i, y + j, 0.8, to); }
  return v;
}

function strewnFibres(): Float32Array {
  const W = FIBRES_W, H = FIBRES_H, v = new Float32Array(W * H).fill(0.62), rnd = mulberry32(71);
  for (let n = 0; n < 1500; n++) {
    const long = (0.15 + 0.5 * rnd()) * H, from = rnd() * (H + long) - long, wide = 0.7 + 1.1 * rnd(), light = rnd() < 0.42 ? 0.3 + 0.2 * rnd() : 0.62 + 0.38 * rnd(), lean = (rnd() - 0.5) * 0.05, sway = 1.5 * rnd(), turn = 6.28 * rnd();
    let x = rnd() * W;
    for (let y = Math.max(0, Math.floor(from)); y < Math.min(H, from + long); y++) {
      x += lean;
      const c = x + sway * Math.sin(y / 60 + turn), t = Math.min(1, 0.06 * Math.min(y - from, from + long - y));
      for (let i = Math.floor(c - wide - 1); i <= c + wide + 1; i++) { const w = 0.8 * t * Math.max(0, 1 - Math.abs(i - c) / (wide + 0.5)); if (i >= 0 && i < W && w > 0) v[y * W + i] += w * (light - v[y * W + i]); }
    }
  }
  return v;
}

/** Smooth chance along a line, -1..1, one swing in about `mm`. */
function waver(rnd: () => number, long: number, mm: number): (s: number) => number {
  const v = Array.from({ length: Math.ceil(long / mm) + 3 }, () => 2 * rnd() - 1);
  return (s) => { const f = Math.min(v.length - 1.001, Math.max(0, s / mm)), i = Math.floor(f), t = f - i, u = t * t * (3 - 2 * t); return v[i] * (1 - u) + v[i + 1] * u; };
}

/** The lines on the card, mm (`to` puts a point there), in the calm curves a stiff thing lies in; the ends stay where they are. Its bows are tied, not laid. */
export function laidLines(lines: readonly YarnLine[], sizeMm: number, to: (x: number, y: number) => [number, number]): YarnLine[] {
  return lines.map((l, q) => {
    const P = l.pts.map(([x, y]) => to(x, y)), n = P.length;
    // (of new glue `way` is a side of the line, not a direction: craftbox/seep.ts)
    const glue = l.dried ? l.glue : l.glue?.map((g) => { const [x, y] = l.pts[g.at],a = to(x + Math.cos(g.way), y + Math.sin(g.way)); return { ...g, way: Math.atan2(a[1] - P[g.at][1], a[0] - P[g.at][0]) }; });
    // (one that has come to rest takes no tight bend as it is, craftbox/rest.ts: it lies as in the other views)
    if (q || n < 4 || l.rest) return { ...l, pts: P, glue };
    const step = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) || 0.5, wide = (STIFF * sizeMm) / step, far = Math.min(n - 1, Math.ceil(3 * wide)), w = Array.from({ length: far + 1 }, (_, k) => Math.exp(-0.5 * (k / wide) ** 2)), all = 2 * w.reduce((a, v) => a + v, 0) - 1;
    const smooth = (A: readonly [number, number][]): [number, number][] => A.map((_, i) => [0, 1].map((c) => {
      let sum = 0;
      for (let k = -far; k <= far; k++) { const j = i + k, e = j < 0 ? 0 : n - 1; sum += w[Math.abs(k)] * (j < 0 || j >= n ? 2 * A[e][c] - A[2 * e - j][c] : A[j][c]); }
      return sum / all;
    }) as [number, number]);
    // (twice, so that a wide bend the user drew keeps its size: only what is tight goes)
    const once = smooth(P), rest = smooth(P.map(([x, y], i): [number, number] => [x - once[i][0], y - once[i][1]]));
    return { ...l, pts: once.map(([x, y], i): [number, number] => [x + rest[i][0], y + rest[i][1]]), glue };
  });
}

export interface Axis { at: V3[]; long: V3[]; side: V3[]; up: V3[]; s: number[]; r: number[]; /** How broad and how low its round section is there (YarnLine.rest). */ wide?: number[]; low?: number[]; held?: number[] }

/** The middle of the yarn, every STEP_MM: `to` puts a point of the line on the card, `ground` says how high that is. */
function axisOf(l: YarnLine, R: number, wavers: number, to: (x: number, y: number) => [number, number], ground: (x: number, y: number) => number, rnd: () => number, sewn = false, fit = false, apart = STEP_MM): Axis {
  const flat = l.pts.map(([x, y]) => to(x, y)), rise = (i: number): number => (l.wound ? l.lift[i] - l.lift[i - 1] : 0), at: V3[] = [], s: number[] = [], r: number[] = [], wide: number[] = [], low: number[] = [], high: number[] = [], rest = l.rest, held: number[] = [];
  let total = 0;
  for (let i = 1; i < flat.length; i++) total += Math.hypot(flat[i][0] - flat[i - 1][0], flat[i][1] - flat[i - 1][1], rise(i));
  const thick = waver(rnd, total, 2.6), fine = waver(rnd, total, 0.9), n = Math.max(6, Math.round(total / (sewn ? THREAD_STEP : apart))), step = total / n;
  for (let i = 1, k = 0, done = 0; i < flat.length; i++) {
    const [ax, ay] = flat[i - 1], [bx, by] = flat[i], d = Math.hypot(bx - ax, by - ay, rise(i));
    for (; k <= n && (k * step <= done + d || i === flat.length - 1); k++) {
      const t = d ? Math.min(1, (k * step - done) / d) : 0, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, rr = R * l.thin * (1 + wavers * thick(k * step) + 0.5 * wavers * fine(k * step));
      const own = l.lift[i - 1] + (l.lift[i] - l.lift[i - 1]) * t, up = ground(x, y) + (rest ? 0 : own);
      if (rest) { wide.push(rest.wide[i - 1] + (rest.wide[i] - rest.wide[i - 1]) * t); low.push(rest.low[i - 1] + (rest.low[i] - rest.low[i - 1]) * t); high.push(own); if (rest.held) held.push(rest.held[i - 1] + (rest.held[i] - rest.held[i - 1]) * t); }
      // (a stitch says where its middle is, and ends in the paper; a cut end lies on it)
      const hole = sewn ? Math.max(0, 1 - Math.min(k * step, l.fray ? Infinity : total - k * step) / (fit ? FIT_MM : DOWN_MM)) ** 2 : 0;
      at.push([x, y, sewn ? up - (fit ? FIT_DOWN : DOWN) * R * hole : up + rr * (rest ? low[low.length - 1] : 1) * (1 - SUNK)]);
      s.push(k * step);
      r.push(rr * (1 - (fit ? 0.1 : 0.35) * hole));
    }
    done += d;
  }
  // (yarn is stiffer than the steps of what lies under it)
  if (!sewn) for (let i = 1; i < at.length; i++) at[i][2] = Math.max(at[i][2], at[i - 1][2] - STEEP * step);
  if (!sewn) for (let i = at.length - 2; i >= 0; i--) at[i][2] = Math.max(at[i][2], at[i + 1][2] - STEEP * step);
  for (let q = 0; q < (sewn ? 2 : 6); q++) for (let i = 1, was = at[0][2]; i + 1 < at.length; i++) { const z = at[i][2]; at[i][2] = Math.max(sewn ? -1e9 : z, (was + z + at[i + 1][2]) / 3); was = z; }
  // (the bow it lies in over itself is worked out already: it comes on top, unsmoothed)
  if (rest) {
    at.forEach((p, i) => { p[2] += high[i]; });
    // (and its twist goes by the way along the risen line, not along the flat one: else a ply is drawn long where it climbs)
    for (let i = 1; i < at.length; i++) s[i] = s[i - 1] + Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1], at[i][2] - at[i - 1][2]);
  }
  const long = at.map((_, i) => unit(add(at[Math.min(at.length - 1, i + 1)], at[Math.max(0, i - 1)], -1))), side = long.map((t) => unit(cross([0, 0, 1], t)));
  // (wound round a knot it stands on end and comes back underneath: its sides are carried along it, or they would change places there)
  if (l.wound) for (let i = 1; i < side.length; i++) side[i] = unit(add(side[i - 1], long[i], -dot(side[i - 1], long[i])));
  const up = long.map((t, i) => cross(t, side[i]));
  return { at, long, side, up, s, r, ...(rest ? { wide, low } : {}), ...(rest?.held ? { held } : {}) };
}

/** A point of its round section where it is pressed broad and low. */
export function pressedAt(ax: Axis, i: number, v: V3): V3 {
  if (!ax.wide) return v;
  const d = add(v, ax.at[i], -1), a = dot(d, ax.side[i]) * (ax.wide[i] - 1), b = dot(d, ax.up[i]) * (ax.low![i] - 1);
  return add(add(v, ax.side[i], a), ax.up[i], b);
}

/** A round thing along a line of points: three-sided, thin. */
function hairs(p: number[], n: number[], index: number[], line: readonly V3[], r: number): void {
  const first = p.length / 3;
  line.forEach((at, i) => {
    const way = unit(add(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)], -1)), a = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), b = cross(a, way), thin = r * (i + 1 === line.length ? 0.3 : 1);
    for (let k = 0; k < 3; k++) {
      const q = (k * 2 * Math.PI) / 3, d = add(mul(a, Math.cos(q)), b, Math.sin(q)), v = add(at, d, thin);
      p.push(...v);
      n.push(...d);
      if (i) { const c = first + 3 * i, j = (k + 1) % 3; index.push(c - 3 + k, c - 3 + j, c + j, c - 3 + k, c + j, c + k); }
    }
  });
}

/** What a yarn of this look is made of: its kind with what a poor one has worse, half its thickness, mm, and whether it is sewn, or cotton string. */
export function makeOf(look: YarnLook) {
  const sewn = !!look.thread, poor = look.poor ?? 0, base = sewn ? (look.sizeMm > 1.3 ? LACING : THREAD) : look.soft ? (look.v ? WOOL2 : WOOL) : look.cotton ? COTTON : CORD;
  const Y = { ...base, drift: base.drift * (1 + 1.2 * poor), swell: base.swell * (1 + 1.2 * poor), wavers: base.wavers * (1 + poor), hairs: base.hairs * (1 + 0.8 * poor), nap: base.nap * (1 + 0.4 * poor) };
  return { Y, R: (look.sizeMm / 2) * (look.soft ? 1.12 : 1), sewn, poor, cord: !sewn && !look.soft && !!look.cotton };
}

/** A line of yarn as it is twisted: the middle of it, and the middle of every ply round that. What 3D paper (three/scene3d/strand.ts) and photos have in common. */
export interface Twist {
  ax: Axis;
  /** Its length, mm, and over how much of it its plies come apart at a cut end. */
  long: number;
  loose: number;
  start: number;
  mids: V3[][];
  /** How thick ply q is against the others at s mm, and how far it has come apart there, 0..1. */
  big(q: number, s: number): number;
  coming(s: number): number;
  /** This end is inside a knot and not cut (YarnLine.shut). */
  shut?: [boolean, boolean];
  wound?: true;
  /** Cotton string: where its fur is thick and where thin. */
  gather: ((s: number) => number) | null;
}
export function twistOf(l: YarnLine, look: YarnLook, { Y, R, sewn, poor, cord }: ReturnType<typeof makeOf>, to: (x: number, y: number) => [number, number], ground: (x: number, y: number) => number, rnd: () => number, apart = STEP_MM): Twist {
  const turns = (2 * Math.PI) / (Y.plies * Y.ridge * look.sizeMm);
  const ax = axisOf(l, R, Y.wavers, to, ground, rnd, sewn, look.fit, apart), n = ax.at.length, long = ax.s[n - 1], pull = waver(rnd, long, 9), start = rnd() * 2 * Math.PI, loose = (cord ? CORD_END : LOOSE_END) * look.sizeMm, gather = cord ? waver(rnd, long, 1.7) : null;
  // (how far it has turned at each ring)
  const wound = [start];
  for (let i = 1; i < n; i++) wound.push(wound[i - 1] + turns * (1 + Y.drift * pull(ax.s[i])) * (ax.s[i] - ax.s[i - 1]));
  const grows = Array.from({ length: Y.plies }, () => waver(rnd, long, 6)), big = (q: number, s: number): number => 1 + Y.swell * grows[q](s);
  const mids: V3[][] = [];
  const coming = (s: number): number => (sewn && !l.fray ? 0 : Math.max(0, 1 - (sewn ? long - s : Math.min(l.shut?.[0] ? Infinity : s, l.shut?.[1] ? Infinity : long - s)) / (sewn && look.sizeMm > 1.3 ? (2 + 2 * poor) * loose : loose)) ** 2);
  for (let q = 0; q < Y.plies; q++) {
    // (each ply gives way in its own direction where the yarn was cut)
    const lean = 0.5 + rnd(), own = cord ? waver(rnd, long, 4) : null;
    mids.push(ax.at.map((c, i) => { const f = (q * 2 * Math.PI) / Y.plies + wound[i], off = Y.mid * ax.r[i] * (1 + (cord ? 0.7 : 0.9) * lean * coming(ax.s[i])) * (own ? 1 + 0.1 * own(ax.s[i]) : 1); // (a ply that has worked loose of a poor thread bows out on its own)
      // (not where paper is pressed close over it)
      const astray = q === 0 ? 1 + 1.6 * poor * (ax.held ? 1 - ax.held[i] : 1) * Math.max(0, Math.sin(ax.s[i] / 1.9 + start)) ** 6 : 1;
      return add(add(c, ax.side[i], astray * off * Math.cos(f)), ax.up[i], astray * off * Math.sin(f)); }));
  }
  return { ax, long, loose, start, mids, big, coming, gather, ...(l.shut && { shut: l.shut }), ...(l.wound && { wound: l.wound }) };
}

/** A cut end of wool is a full tuft: its plies go apart only a little, and come together again at its very end. */
export function closed({ ax, mids, coming }: Pick<Twist, 'ax' | 'mids' | 'coming'>, mid: number): void {
  for (const m of mids) for (let i = 0; i < m.length; i++) {
    const end = coming(ax.s[i]);
    if (end <= 0) continue;
    const off = add(m[i], ax.at[i], -1), apart = Math.hypot(...off) / (mid * ax.r[i]);
    m[i] = add(ax.at[i], off, ((1 + 0.3 * (apart - 1)) * (1 - 0.22 * end)) / apart);
  }
}

/** Its plies as one body, and its hairs as another. The same every time for a seed. */
export const yarnMeshes = (...a: Parameters<typeof yarnMeshesSteps>): { body: RtMesh; hairs: RtMesh } => finish(yarnMeshesSteps(...a));
/** yarnMeshes() in small parts. */
export function* yarnMeshesSteps(lines: readonly YarnLine[], look: YarnLook, to: (x: number, y: number) => [number, number], ground: (x: number, y: number) => number, material: number, under?: (x: number, y: number) => boolean): Generator<void, { body: RtMesh; hairs: RtMesh }> {
  const make = makeOf(look), { Y, sewn, poor, cord } = make, floor = sewn ? (): number => -1e9 : ground, rnd = mulberry32(look.seed);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = [], hp: number[] = [], hn: number[] = [], hi: number[] = [];
  const halo = isHalo(look);
  // (`under`: where paper was glued on over it. A hair any part of which lies there was pressed flat with it, and is not seen)
  const stand = (line: readonly V3[], r: number): void => { if (!under || !line.some(([x, y]) => under(x, y))) hairs(hp, hn, hi, line, r); };
  let some = 0;
  const M = Y.strands * (sewn ? 3 : PER_STRAND);
  for (const l of lines) {
    if (l.pts.length < 2) continue;
    const { ax, long, start, mids, big, coming, gather } = twistOf(l, look, make, to, ground, rnd), n = ax.at.length;
    if (look.tuft) closed({ ax, mids, coming }, Y.mid);
    // (a cord's fur is thick here and thin there)
    const furred = (s: number): boolean => !gather || rnd() < 1.6 * (0.55 + 0.55 * gather(s)) ** 2;
    for (let q = 0; q < Y.plies; q++) {
      const fat = cord ? 1 + 0.3 * (rnd() - 0.5) : 1, mid = mids[q], own = Array.from({ length: Y.strands }, () => ({ big: 1 + 0.5 * (rnd() - 0.5), at: 0.35 * (rnd() - 0.5), w: waver(rnd, long, 3.5) })), first = pos.length / 3;
      // the height of the strands at a place round the ply, 0 in the groove between two of them
      const bulge = (a: number, s: number): number => {
        const f = ((a / (2 * Math.PI)) * Y.strands + 1000 * Y.strands), i = Math.floor(f), o = own[i % Y.strands], t = f - i;
        return Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * o.big * (1 + 0.3 * o.w(s)) + o.at * Math.sin(Math.PI * t) ** 2;
      };
      let turned = 0;
      const turns: number[] = [];
      yield;
      for (let i = 0; i < n; i++) {
        if (i % 100 === 99) yield;
        const t = unit(add(mid[Math.min(n - 1, i + 1)], mid[Math.max(0, i - 1)], -1)), away = add(mid[i], ax.at[i], -1), e1 = unit(add(away, t, -dot(away, t))), e2 = cross(t, e1), s = ax.s[i], end = coming(s);
        // (sewn: drawn thin where the hole takes it in, so the hole shows round it)
        // (pulled thin and tight where the hole takes it, and slack and full between the holes)
        const into = sewn && !l.fray ? Math.max(0, 1 - Math.min(s, long - s) / (1.6 * DOWN_MM)) : 0, full = sewn && look.sizeMm > 1.3 && !l.fray ? 1 + 0.14 * Math.sin((Math.PI * s) / long) : 1;
        const b = Y.ply * ax.r[i] * fat * big(q, s) * (1 - (cord ? 0.4 : 0.25) * end) * (1 - (look.fit ? 0.05 : 0.2) * into) * full * (i === 0 || i === n - 1 ? (cord ? 0.6 : look.fit ? 0.95 : 0.8) : 1) * (look.tuft ? 1 - 0.4 * Math.max(0, 1 - Math.min(s, long - s) / (TUFT.point * look.sizeMm)) ** 2 : 1);
        // (the strands turn against the plies: on the outside they run along the yarn)
        if (i) turned += ((dot(ax.long[i], e2) / Math.max(0.3, dot(ax.long[i], t)) / (Y.ply * ax.r[i])) * Math.hypot(...add(mid[i], mid[i - 1], -1)));
        turns.push(turned);
        for (let k = 0; k < M; k++) {
          const a = (k * 2 * Math.PI) / M, e = 0.03, g = (x: number): number => b * (1 + Y.groove * (bulge(x - turned, s) - 1)), r = g(a), dr = (g(a + e) - g(a - e)) / (2 * e);
          const out = add(mul(e1, Math.cos(a)), e2, Math.sin(a)), round = add(mul(e2, Math.cos(a)), e1, -Math.sin(a)), v = pressedAt(ax, i, add(mid[i], out, r)), low = floor(v[0], v[1]) + 0.005;
          pos.push(v[0], v[1], Math.max(low, v[2]));
          nor.push(...unit(add(mul(out, r), round, -dr)));
          // (its fibres turn with the strands; there and back again, so that the picture has no seam)
          const u = (a - turned) / Math.PI, w = s / (sewn ? 0.3 * FIBRES_MM : FIBRES_MM) + 0.37 * q + (sewn ? start : 0);
          uv.push(Math.abs((((u % 2) + 2) % 2) - 1), Math.abs((w % 2) - 1));
        }
        if (!i) continue;
        // (what lies deep in the next ply is never seen)
        const hid = (j: number): boolean => { const v: V3 = [pos[3 * j], pos[3 * j + 1], pos[3 * j + 2]], at = Math.floor((j - first) / M); return mids.some((m, o) => { if (o === q) return false; const d = add(v, m[at], -1); return Math.hypot(...add(d, ax.long[at], -dot(d, ax.long[at]))) < 0.7 * Y.ply * ax.r[at]; }); };
        for (let k = 0; k < M; k++) {
          const c = first + i * M + k, d = first + i * M + ((k + 1) % M), u = c - M, w = d - M;
          if (end < 0.01 && hid(c) && hid(d) && hid(u) && hid(w)) continue;
          index.push(u, w, d, u, d, c);
        }
      }
      // the nap: short fibres that lie along the strands and come off at one end
      for (let owed = Math.min(MOST_NAP, long * Y.nap * l.thin) / Y.plies; owed > 1 && n > 12; owed--) {
        if (++some % 1500 === 0) yield;
        const parts = (halo ? 4 : 3) + Math.floor(rnd() * 3), i = Math.floor(rnd() * (n - parts)), k = rnd() * M, drift = (rnd() - 0.5) * (cord && rnd() < 0.12 ? 22 : 3.2), tall = (halo ? 0.04 : 0.015) + Y.tall * rnd() ** Y.stands, line: V3[] = [];
        for (let j = 0; j <= parts; j++) {
          const v = first + (i + j) * M + ((Math.round(k + ((turns[i + j] - turns[i]) * M) / (2 * Math.PI) + drift * j + (halo ? 2.4 * (rnd() - 0.5) : 0)) % M) + M) % M, p: V3 = [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]];
          const [x, y, z] = add(p, [nor[3 * v], nor[3 * v + 1], nor[3 * v + 2]], Y.hairR + tall * (halo ? Math.max(0, Math.sin(2.8 * (j / parts)) + 0.5 * (rnd() - 0.5) * (j / parts)) : (j / parts) ** 2));
          line.push([x, y, Math.max(ground(x, y) + 1.45 * Y.hairR, z)]);
        }
        // (none where it lies against the next ply)
        const c = ax.at[i], d = add(line[0], c, -1);
        if (Math.hypot(...add(d, ax.long[i], -dot(d, ax.long[i]))) > 0.72 * ax.r[i] && furred(ax.s[i])) stand(line, Y.hairR * (0.7 + 0.7 * rnd()));
      }
    }
    yield;
    // where it was cut the plies are closed, and what lies between them
    const caps = pos.length / 3 - Y.plies * n * M;
    // (under paper the middle of a cut ply is pressed down with its rim)
    const down = (i: number, v: V3): V3 => (under ? pressedAt(ax, i, v) : v);
    for (const [i, back] of [[0, -1], [n - 1, 1]] as const) {
      const face = mul(ax.long[i], back), close = (centre: V3, ring: readonly number[]): void => {
        const c = pos.length / 3;
        pos.push(centre[0], centre[1], Math.max(centre[2], floor(centre[0], centre[1]) + 0.005));
        nor.push(...face);
        uv.push(0.5, 0.5);
        ring.forEach((a, k) => { const b = ring[(k + 1) % ring.length]; if (back > 0) index.push(c, a, b); else index.push(c, b, a); });
      };
      for (let q = 0; q < Y.plies; q++) close(down(i, add(mids[q][i], face, 0.12 * ax.r[i])), Array.from({ length: M }, (_, k) => caps + (q * n + i) * M + k));
      if (cord) continue; // (its plies are undone there: nothing closes between them)
      const core = pos.length / 3;
      for (let k = 0; k < 12; k++) { const a = (k * Math.PI) / 6, [x, y, z] = down(i, add(add(add(ax.at[i], ax.side[i], 0.62 * ax.r[i] * Math.cos(a)), ax.up[i], 0.62 * ax.r[i] * Math.sin(a)), face, -0.25 * ax.r[i])); pos.push(x, y, Math.max(z, floor(x, y) + 0.005)); nor.push(...face); uv.push(k / 11, 0.3); }
      close(add(ax.at[i], face, -0.25 * ax.r[i]), Array.from({ length: 12 }, (_, k) => core + k));
    }
    // hairs: they start in the yarn, run along it for a while, come off it and turn back
    const strew = (i: number, way: V3, from: V3, up: V3, mm: number, off: number): void => {
      const onCard = (p: V3): V3 => [p[0], p[1], Math.max(ground(p[0], p[1]) + 1.3 * HAIR_R, p[2])];
      let at = onCard(from), w = way, bend: V3 = [0, 0, 0];
      const line: V3[] = [at], step = mm / HAIR_PARTS;
      for (let k = 0; k < HAIR_PARTS; k++) {
        bend = add(mul(bend, 0.75), [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], halo ? 1.7 : 0.75);
        // (what is far from the yarn is held back by where it is stuck)
        const gone = Math.hypot(...add(at, ax.at[i], -1)) - ax.r[i];
        w = unit(add(add(w, bend, 0.6), up, (k < 4 ? 0.22 : -0.1) * off - 0.12 * Math.max(0, gone)));
        at = onCard(add(at, w, step));
        line.push(at);
      }
      stand(line, (sewn || halo || cord ? Y.hairR : HAIR_R) * (0.7 + 0.6 * rnd()));
    };
    const mix = ([a, b]: readonly [number, number] | readonly number[], t: number): number => a + (b - a) * t;
    for (let owed = long * Y.hairs * l.thin; owed > 1; owed--) {
      if (++some % 400 === 0) yield;
      const i = Math.min(n - 1, Math.floor(rnd() * n));
      if (!furred(ax.s[i])) continue;
      const a = rnd() * 2 * Math.PI, up = unit(add(mul(ax.side[i], Math.cos(a)), ax.up[i], Math.sin(a))), back = rnd() < 0.5 ? -1 : 1;
      strew(i, unit(add(add(mul(ax.long[i], back), up, 0.5 * rnd()), cross(ax.long[i], up), rnd() - 0.5)), add(ax.at[i], up, ax.r[i] * (0.86 + 0.1 * rnd())), up, mix(Y.hairMm, rnd() ** 2.2), Y.off * (0.3 + 1.4 * rnd()));
    }
    for (const [i, back] of [[0, -1], [n - 1, 1]] as const) if (!l.shut?.[i ? 1 : 0] && (!sewn || (l.fray && i))) for (const mid of mids) for (let k = 0; k < (cord ? 46 : look.soft ? 26 : 14); k++) {
      const a = rnd() * 2 * Math.PI, up = unit(add(mul(ax.side[i], Math.cos(a)), ax.up[i], Math.sin(a)));
      // (a cord's brush comes out from a little way inside it)
      const j = cord ? i - back * Math.floor(rnd() * 4) : i;
      strew(j, unit(add(mul(ax.long[i], back), up, (cord ? 0.55 : 0.6) * rnd())), add(mid[j], up, 0.8 * Y.ply * ax.r[i] * Math.sqrt(rnd())), up, look.sizeMm * (cord ? 0.5 + 0.9 * rnd() : 0.4 + 0.9 * rnd()), 0.3 * rnd());
    }
    if (!look.tuft) continue;
    // a cut end of wool is a tuft: short fibres close together, a quarter of them from its middle, that go on the way their ply went and spread a little
    const own = mulberry32(look.seed ^ 0x7af7), per = (n - 1) / Math.max(0.1, long), some_ = (): number => own() - 0.5;
    for (const [i, back] of [[0, -1], [n - 1, 1]] as const) if (!l.shut?.[i ? 1 : 0]) for (const mid of mids) {
      yield;
      for (let k = 0; k < TUFT.fibres; k++) {
        const j = Math.min(n - 1, Math.max(0, i - back * Math.floor(TUFT.back * look.sizeMm * own() ** 1.5 * per))), heart = k % 4 === 0, a = own() * 2 * Math.PI, up = unit(add(mul(ax.side[j], Math.cos(a)), ax.up[j], Math.sin(a)));
        const along = unit(add(mul(ax.long[i], back), unit(add(mid[Math.min(n - 1, j + 1)], mid[Math.max(0, j - 1)], -1)), 0.5 * back)), bow: V3 = [some_(), some_(), some_()], step = (look.sizeMm * mix(TUFT.long, own() ** 1.4)) / TUFT.parts;
        let at = pressedAt(ax, j, heart ? add(ax.at[j], up, 0.5 * ax.r[j] * Math.sqrt(own())) : add(mid[j], up, 0.85 * Y.ply * ax.r[j] * Math.sqrt(own()))), way = unit(add(along, up, (heart ? 0.35 : 0.7) * own()));
        const line: V3[] = [];
        for (let q = 0; q <= TUFT.parts; q++) {
          line.push((at = [at[0], at[1], Math.max(ground(at[0], at[1]) + 1.45 * Y.hairR, at[2])]));
          way = unit(add(add(way, bow, 0.35), [some_(), some_(), some_()], 0.55)); at = add(at, way, step);
        }
        stand(line, Y.hairR * (1 + 0.8 * own()));
      }
    }
  }
  const mesh = (p: number[], q: number[], i: number[], m: number, t?: number[]): RtMesh => ({ positions: Float32Array.from(p), normals: Float32Array.from(q), uvs: t ? Float32Array.from(t) : new Float32Array((p.length / 3) * 2), indices: Uint32Array.from(i), material: m });
  yield;
  const body = mesh(pos, nor, index, material, uv);
  yield;
  return { body, hairs: mesh(hp, hn, hi, material + 1) };
}
