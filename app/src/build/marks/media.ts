/**
 * EXPERIMENT (exp/crayon): crayon, felt-tip, coloured pencil and poster paint drawn into a piece's printed surface.
 * Called from drawFillBase. Works on the CPU over the piece's texture rect.
 *
 * Per stroke: a footprint pass (coverage, across-tip position, arc length), then the medium decides how much of it
 * sticks, given the paper's height at each pixel. A last pass bakes the relief and shine of wax and paint.
 */
import { isWatercolour } from '../../model/papers';
import type { PaperType } from '../../model/types';
import { hash01 } from '../../render/util';
import { mulberry32 } from '../../util/random';
import { intoMap, layDent, takes } from './dent';
import { handStroke, noise1, type Sample } from './hand';
import { toothSampler, type ToothSample } from './tooth';
import type { Marks, MarkStroke } from './types';

export interface Ctx {
  w: number;
  h: number;
  ox: number;
  oy: number;
  pxmm: number;
  /** linear RGB working image */
  img: Float32Array;
  /** paper height 0..1 (rank-like: 0 deepest pit, 1 highest bump) */
  hgt: Float32Array;
  fib: Float32Array;
  /** wax / paint thickness (0..~1.5) */
  thick: Float32Array;
  /** felt-tip ink already soaked in */
  ink: Float32Array;
  /** shininess of the top medium */
  shine: Float32Array;
  rough: number;
  absorb: number;
  /** How much of what lay there before still shows, per dot: asked for when img begins empty (renderInk). */
  through?: Float32Array;
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lin = (c: number) => Math.pow(c / 255, 2.2);
export const hexLin = (hex: string): [number, number, number] => {
  const v = parseInt(hex.slice(1), 16);
  return [lin((v >> 16) & 255), lin((v >> 8) & 255), lin(v & 255)];
};

/** 2D value noise in mm space, 0..1. */
export function noise2(seed: number): (x: number, y: number) => number {
  const r = mulberry32(seed >>> 0);
  const v = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) v[i] = r();
  const at = (i: number, j: number) => v[(Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & 4095];
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y);
    const fx = x - i, fy = y - j;
    const u = fx * fx * (3 - 2 * fx), s = fy * fy * (3 - 2 * fy);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - s) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * s;
  };
}

/** How deep the valleys are, for dry media: smooth stock lets wax cover nearly everything. */
export const PAPER_ROUGH: Record<string, number> = { 'glossy-photo': 0.05, cardstock: 0.45, 'cardstock-ribbed': 0.5, 'cardstock-canvas': 0.55, printer: 0.4, construction: 0.85, kraft: 0.75, watercolor: 1, cardboard: 0.8, parchment: 0.6, newspaper: 0.55, recycled: 0.65, crepe: 1, washi: 0.6, laid: 0.45, linen: 0.6, greyboard: 0.7, 'watercolor-smooth': 0.5, 'watercolor-rough': 1.3 };

export interface Foot {
  x0: number;
  y0: number;
  w: number;
  h: number;
  /** strongest footprint of the current pass (0..1), x pressure */
  cur: Float32Array;
  prs: Float32Array;
  /** earlier passes of the same stroke over this pixel (a stroke crossing itself builds up) */
  prev: Float32Array;
  across: Float32Array;
  arc: Float32Array;
}

/** Stamps the tip along the path. warp() displaces the sampled pixel (ragged / wicking edges). */
export function footprint(c: Ctx, path: Sample[], radiusMm: number, soft: number, pressureWidth: number, warp: ((x: number, y: number) => [number, number]) | null, nib = 0, straight = false, firm = false): Foot | null {
  const R = radiusMm * c.pxmm;
  const pad = R + 1.5 * c.pxmm;
  let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
  for (const s of path) {
    ax = Math.min(ax, s.x);
    bx = Math.max(bx, s.x);
    ay = Math.min(ay, s.y);
    by = Math.max(by, s.y);
  }
  const x0 = Math.max(0, Math.floor(ax * c.pxmm - c.ox - pad)), y0 = Math.max(0, Math.floor(ay * c.pxmm - c.oy - pad));
  const x1 = Math.min(c.w, Math.ceil(bx * c.pxmm - c.ox + pad)), y1 = Math.min(c.h, Math.ceil(by * c.pxmm - c.oy + pad));
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return null;
  const n = w * h;
  const f: Foot = { x0, y0, w, h, cur: new Float32Array(n), prs: new Float32Array(n), prev: new Float32Array(n), across: new Float32Array(n), arc: new Float32Array(n).fill(-1e9) };
  const off = new Float32Array(n * 2);
  let maxOff = 0; // how far the warp actually pushes: the stamp need not reach further
  if (warp) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const [dx, dy] = warp((i + x0 + c.ox) / c.pxmm, (j + y0 + c.oy) / c.pxmm);
        off[(j * w + i) * 2] = dx * c.pxmm;
        off[(j * w + i) * 2 + 1] = dy * c.pxmm;
        const far = Math.abs(dx) > Math.abs(dy) ? Math.abs(dx) : Math.abs(dy);
        if (far * c.pxmm > maxOff) maxOff = far * c.pxmm;
      }
  }
  for (let q = 0; q < path.length; q++) {
    const s = path[q];
    // a broad tip: full width across the nib's edge (35 degrees), a hairline along it
    const broad = nib ? 1 - nib + nib * (0.819 * s.ty + 0.574 * s.tx) ** 2 : 1;
    const r = Math.max(0.12 * c.pxmm, R * (1 - pressureWidth + pressureWidth * s.p) * broad * (s.wide ?? 1));
    const cx = s.x * c.pxmm - c.ox - x0 - 0.5, cy = s.y * c.pxmm - c.oy - y0 - 0.5;
    // a fat tip need not be stamped at every sample (samples lie about 1.4 px apart)
    if (r > 4 && q % 2 === 1 && q < path.length - 1) continue;
    const reach = r + 1 + maxOff * 1.42;
    const out2 = (r + 0.6) * (r + 0.6);
    const lo = Math.max(0, Math.floor(cy - reach)), hi = Math.min(h - 1, Math.ceil(cy + reach));
    for (let j = lo; j <= hi; j++) {
      for (let i = Math.max(0, Math.floor(cx - reach)), e = Math.min(w - 1, Math.ceil(cx + reach)); i <= e; i++) {
        const k = j * w + i;
        const dx = i + off[k * 2] - cx, dy = j + off[k * 2 + 1] - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= out2) continue;
        const cov = 1 - smooth(r * (1 - soft) - 0.6, r + 0.6, Math.sqrt(d2));
        if (cov <= 0) continue;
        if (s.s - f.arc[k] > radiusMm * 4) {
          f.prev[k] += f.cur[k];
          f.cur[k] = 0;
        }
        f.arc[k] = s.s;
        // (firm: where the line turns back over itself, what was borne down hardest counts, not what came last)
        if (cov > f.cur[k] || (cov === f.cur[k] && (!firm || s.p > f.prs[k]))) {
          f.cur[k] = cov;
          f.prs[k] = s.p;
          // (straight: the warp roughens the outline only, not what runs along the stroke inside it)
          const ux = straight ? dx - off[k * 2] : dx, uy = straight ? dy - off[k * 2 + 1] : dy;
          f.across[k] = (-ux * s.ty + uy * s.tx) / Math.max(1, r);
        }
      }
    }
  }
  return f;
}

type Px = (k: number, fk: number, x: number, y: number) => void;
export function each(c: Ctx, f: Foot, fn: Px): void {
  for (let j = 0; j < f.h; j++)
    for (let i = 0; i < f.w; i++) {
      const fk = j * f.w + i;
      if (f.cur[fk] <= 0) continue;
      fn((j + f.y0) * c.w + i + f.x0, fk, (i + f.x0 + c.ox) / c.pxmm, (j + f.y0 + c.oy) / c.pxmm);
    }
}

function over(c: Ctx, k: number, col: [number, number, number], a: number, mul = 1): void {
  if (c.through) c.through[k] *= 1 - a;
  c.img[k * 3] += (col[0] * mul - c.img[k * 3]) * a;
  c.img[k * 3 + 1] += (col[1] * mul - c.img[k * 3 + 1]) * a;
  c.img[k * 3 + 2] += (col[2] * mul - c.img[k * 3 + 2]) * a;
}

/** How the hand did it (strokes drawn from now on): its own unsteadiness, and what the back and forth does to the tone. */
export interface Hand {
  /** 0 a flawless hand, 1 Daycare */
  rough: number;
  /** Where the line turns back, mm along it: the tip rests there. */
  turns: number[];
  /** Tone of each pass from one turn to the next, round 0. */
  tone: (s: number) => number;
  length: number;
}

export function handOf(st: MarkStroke, path: Sample[], seed: number): Hand {
  const rough = st.clean ? 0 : 1 - (st.skill ?? 0.5);
  const p = passes(path, seed), turns = p.turns.map((t) => t.s);
  // (a pass is not lighter or darker all at once: the change runs over the turn)
  const tone = (s: number): number => {
    const n = p.at(s), own = p.ink(n);
    const near = n < turns.length && turns[n] - s < 2 ? n + 1 : n > 0 && s - turns[n - 1] < 2 ? n - 1 : n;
    if (near === n) return own - 0.99;
    const d = near > n ? turns[n] - s : s - turns[n - 1];
    return own - 0.99 + (p.ink(near) - own) * 0.5 * (1 - d / 2);
  };
  return { rough, turns, tone, length: path[path.length - 1].s };
}

/** 1 where the tip was set down, lifted or turned back, 0 a tip's breadth away (s, mm along the line). */
export function resting(h: Hand, s: number, reach: number): number {
  let lo = 0, hi = h.turns.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (h.turns[m] < s) lo = m + 1; else hi = m; }
  const d = Math.min(s, h.length - s, lo < h.turns.length ? h.turns[lo] - s : 1e9, lo ? s - h.turns[lo - 1] : 1e9);
  return d >= reach ? 0 : 1 - smooth(0, reach, d);
}

/** How well a dot is covered by the line, an earlier pass of it counted: else the faint side of a later pass cuts a pale seam through the one before. */
export const covered = (f: Foot, fk: number): number => Math.max(f.cur[fk], Math.min(1, f.prev[fk]));

/** The colour laid thick: deeper and fuller, not greyer. */
export const deeper = (col: [number, number, number]): [number, number, number] => [col[0] ** 1.45 * 0.93, col[1] ** 1.45 * 0.93, col[2] ** 1.45 * 0.93];

/**
 * Crayon drawn from now on (edge 3). The wax is a little see-through. It catches on the tops of the paper's grain and leaves small specks of many
 * sizes in the hollows, drawn out across the way the hand moved, most of them with a thin tint. The worn tip presses harder along some lanes, which
 * come out deep, and barely touches along others; it rests where the line begins, turns and ends; each pass back and forth has its own tone; small
 * loose crumbs lie beside dark strokes. (from six real photos of crayon)
 */
function waxGrain(c: Ctx, st: MarkStroke, path: Sample[], f: Foot, seed: number): void {
  const col = hexLin(st.color), deep = deeper(col);
  const speck = noise2(seed + 2), clump = noise2(seed + 3), lanes = noise1(seed + 4), fine = noise2(seed + 6), slow = noise1(seed + 5);
  const hand = handOf(st, path, seed), rough = hand.rough, half = st.widthMm / 2;
  // (edge 4: this stick's end, as it is turned in the hand, leaves coarser or finer specks than the last stroke did, and the paper's own bumps,
  //  the same for every stroke, count for more beside them)
  const own = st.edge === 4, grain = own ? 0.78 + 0.5 * mulberry32(seed + 43)() : 1, bumps = own ? 0.56 : 0.46;
  const unsteady = 0.45 + 1.1 * rough; // (a flawless hand keeps a little of the lanes: they are the tip's, not the hand's)
  // (on very rough stock its big bumps alone would leave white patches, not specks)
  const coarse = 0.2 * Math.max(0, c.rough - 0.6);
  each(c, f, (k, fk, x, y) => {
    const u = f.across[fk], s = f.arc[fk], mm = u * half;
    // (a lane comes and goes along the line: whole ones look like poured stripes)
    const lane = (0.65 * lanes(mm * 1.7 + 9 + s / 13) + 0.35 * lanes(mm * 4.1 + 40 + s / 5)) * (0.65 + 0.7 * clump(s / 3.2 + 50, mm * 0.9));
    // (turned against the dots, so that its own lattice does not show as little squares)
    const grit = fine((x * 0.8 + y * 0.6) * 3.4 + 61, (y * 0.8 - x * 0.6) * 3.4);
    const rest = resting(hand, s, st.widthMm);
    const full = covered(f, fk);
    const press = f.prs[fk] * Math.min(1, full * 1.4) * (1 + 0.2 * rough)
      + 0.19 * lane * unsteady + 0.14 * hand.tone(s) * (0.2 + 1.8 * rough) + 0.1 * rest + 0.34 * rough * rough * slow(s / 5 + 7);
    // how high this dot of paper stands: its own tooth, and finer hollows that the drag draws out across the way the hand went
    const H = (bumps - coarse) * c.hgt[k] + (0.84 - bumps + coarse) * speck(s * 3.3 * grain, mm * 1.7 * grain + 31) + 0.16 * fine((x * 0.6 - y * 0.8) * 7.3, (x * 0.8 + y * 0.6) * 7.3);
    // the wax reaches down as far as the pressure and what is already there let it; smooth stock has little to skip, rough card much
    const th = 0.8 - 0.56 * press - 0.07 * Math.min(1, f.prev[fk]) - 0.1 * Math.min(1, c.thick[k]) - 0.3 * Math.max(0, 0.6 - c.rough)
      + 0.14 * Math.max(0, c.rough - 0.6) + 0.14 * (clump(x * 0.8, y * 0.8) - 0.5);
    // (however hard one presses, the deepest hollows keep only a tint: more of them on rough stock)
    const floor = 0.16 + 0.14 * c.rough;
    const on = Math.min(1, full * 1.6);
    const contact = smooth(Math.max(th, floor) - 0.09, Math.max(th, floor) + 0.09, H) * on;
    // (deep where much wax caught: in small clumps)
    const dense = clamp01(press - 0.5 + 0.22 * lane + 0.5 * Math.min(1, c.thick[k]) + 0.8 * (grit - 0.5));
    // the hollows are not bare: wax is smeared thinly over most of them
    const film = full * Math.max(0, press - 0.12) * (0.08 + 0.55 * fine((x * 0.28 + y * 0.96) * 2.9 + 17, (y * 0.28 - x * 0.96) * 2.9)) * (1.25 - 0.45 * c.rough);
    const laid = Math.min(0.96, (0.5 + 0.34 * press + 0.11 * lane + 0.12 * Math.min(1, c.thick[k] * 2)) * (0.82 + 0.36 * grit));
    const a = Math.max(contact * laid, film);
    if (a <= 0.003) return;
    const t = clump(x * 1.6 + 11, y * 1.6), d = dense * contact;
    over(c, k, [col[0] + (deep[0] - col[0]) * d, col[1] + (deep[1] - col[1]) * d, col[2] + (deep[2] - col[2]) * d], a, 0.95 + 0.1 * t);
    c.thick[k] = Math.min(1.5, c.thick[k] + contact * (0.08 + 0.18 * press));
    c.shine[k] = Math.max(c.shine[k] * (1 - a), contact * clamp01(press) * (0.14 + 0.18 * Math.min(1, c.thick[k] * 2)));
  });
  if (st.clean) return;
  // loose crumbs beside the line: more of them from a dark stick, a hard hand and rough paper
  const r = mulberry32(seed + 9);
  const count = Math.round(hand.length * 0.09 * (0.4 + c.rough) * (0.25 + 1.5 * rough) * (0.35 + penDepth(st.color)));
  for (let n = 0; n < count; n++) {
    const q = path[Math.floor(r() * path.length)];
    const d = st.widthMm * (0.52 + 0.45 * r() * r()) * (r() < 0.5 ? -1 : 1);
    const rad = (0.06 + 0.17 * r() * r()) * q.p, stretch = 0.5 + r() * 0.7;
    const px = (q.x - q.ty * d) * c.pxmm - c.ox, py = (q.y + q.tx * d) * c.pxmm - c.oy, pr = rad * c.pxmm;
    for (let j = Math.floor(py - pr - 1); j <= py + pr + 1; j++)
      for (let i = Math.floor(px - pr * 2 - 1); i <= px + pr * 2 + 1; i++) {
        if (i < 0 || j < 0 || i >= c.w || j >= c.h) continue;
        const cov = 1 - smooth(pr - 0.7, pr + 0.7, Math.hypot((i + 0.5 - px) * stretch, j + 0.5 - py));
        if (cov <= 0) continue;
        const k = j * c.w + i;
        over(c, k, deep, cov * 0.85);
        c.thick[k] = Math.max(c.thick[k], cov * 0.6);
        c.shine[k] = Math.max(c.shine[k], cov * 0.4);
      }
  }
}

/**
 * Coloured pencil drawn from now on (edge 3): a waxy core worn to a rounded point. It colours the tops of the paper's tooth and leaves small light
 * cells between, many where the hand is light and hardly any where it presses; it presses more in the middle of the point, so strokes side by side
 * run into one field; what is drawn over again gets deeper. (from one real colour chart)
 */
function pencilGrain(c: Ctx, st: MarkStroke, path: Sample[], f: Foot, seed: number): void {
  const col = hexLin(st.color), deep = deeper(col);
  const tooth = noise2(seed + 2), clump = noise2(seed + 3), lanes = noise1(seed + 4), slow = noise1(seed + 5);
  const hand = handOf(st, path, seed), rough = hand.rough, coarse = 0.2 * Math.max(0, c.rough - 0.6);
  each(c, f, (k, fk, x, y) => {
    const u = f.across[fk], s = f.arc[fk];
    const press = f.prs[fk] * (1 + 0.14 * rough) + 0.05 * lanes(u * 2.6 + 7 + s / 13) + 0.04 * hand.tone(s) * (0.2 + 1.8 * rough)
      + 0.03 * resting(hand, s, st.widthMm) + (0.03 + 0.2 * rough) * slow(s / 7 + 3) - 0.06 * u * u * (1 - Math.min(1, f.prev[fk]));
    const H = (0.55 - coarse) * c.hgt[k] + (0.45 + coarse) * tooth((x * 0.8 + y * 0.6) * 4.6, (y * 0.8 - x * 0.6) * 4.6);
    const th = 0.76 - 0.66 * press - 0.02 * Math.min(1, f.prev[fk]) - 0.1 * Math.min(1, c.thick[k] * 6) - 0.2 * Math.max(0, 0.6 - c.rough)
      + 0.12 * Math.max(0, c.rough - 0.6) + 0.1 * (clump(x * 0.9, y * 0.9) - 0.5);
    const floor = 0.18 + 0.14 * c.rough;
    const on = Math.min(1, covered(f, fk) * 1.5);
    const contact = smooth(Math.max(th, floor) - 0.14, Math.max(th, floor) + 0.18, H) * on;
    const film = 0.28 * on * clamp01(press - 0.12);
    const a = Math.max(contact * clamp01(0.3 + 0.62 * press), film);
    if (a <= 0.003) return;
    const d = clamp01(press - 0.45) * contact;
    over(c, k, [col[0] + (deep[0] - col[0]) * d, col[1] + (deep[1] - col[1]) * d, col[2] + (deep[2] - col[2]) * d], a, 0.96 + 0.08 * clump(x * 2 + 5, y * 2));
    c.shine[k] = Math.max(c.shine[k], a * contact * 0.18);
    c.thick[k] = Math.min(1.5, c.thick[k] + a * 0.04);
  });
}

function crayon(c: Ctx, st: MarkStroke, path: Sample[], seed: number): void {
  const edge = noise2(seed + 1);
  const grainy = st.edge === 3 || st.edge === 4;
  const f = footprint(c, path, st.widthMm / 2, 0.3, 0.3, (x, y) => [(edge(x * 2.3, y * 2.3) - 0.5) * 0.45, (edge(y * 2.3 + 40, x * 2.3) - 0.5) * 0.45], st.nib, grainy);
  if (!f) return;
  const col = hexLin(st.color);
  const fine = noise2(seed + 2), clump = noise2(seed + 3), facet = noise1(seed + 4), drag = noise1(seed + 5);
  if (grainy) waxGrain(c, st, path, f, seed);
  else each(c, f, (k, fk, x, y) => {
    const u = f.across[fk], s = f.arc[fk];
    // the worn flat of the tip leaves lanes along the stroke: some touch hard, some barely
    const lane = 0.2 * facet(u * 3.6 + 9 + 0.5 * drag(s / 7)) + 0.13 * facet(u * 9 + 40 + s / 25);
    // grooves ploughed by grit on the tip: thin lines along the drag, broken every few mm
    const groove = 1.3 * smooth(0.25, 0.75, facet(u * 6.5 + 120 + 0.7 * drag(s / 4 + 33))) * smooth(-0.5, 0.3, drag(s / 5 + u * 2.3));
    const passes = f.cur[fk] + 0.6 * f.prev[fk];
    const P = 0.03 - 0.24 * groove + f.prs[fk] * Math.min(1, f.cur[fk] * 1.4) + lane + 0.14 * Math.min(1, f.prev[fk]) + 0.1 * Math.min(1, c.thick[k]);
    // the wax is dragged, not dabbed: what sticks is drawn out into streaks along the stroke (long ones with finer
    // ones inside them), and the paper's tooth only breaks those up
    const smear = 0.7 * fine((s / 9) % 512, u * st.widthMm * 2.6 + 17) + 0.3 * fine((s / 3) % 512, u * st.widthMm * 6.5 + 63);
    const tw = 0.2 + 0.24 * c.rough; // how much the paper's tooth (not the tip's drag) decides
    const H = c.hgt[k] * tw + (0.86 - tw) * (0.5 + (smear - 0.5) * 2.6) + 0.01 + 0.06 * fine(x * 7, y * 7) + 0.08 * clump(x * 2.2, y * 2.2);
    // wax reaches down as far as the pressure lets it; smooth paper has nothing to skip
    const th = 0.5 + (0.98 - P - 0.5) * (0.45 + 0.55 * c.rough) - 0.26 * (1 - c.rough);
    const contact = smooth(th - 0.11, th + 0.13, H) * Math.min(1, passes * 1.6);
    const film = 0.1 * f.cur[fk] * f.prs[fk] * fine(x * 3, y * 3); // faint greasy smear in the valleys
    const a = Math.min(0.96, contact * (0.82 + 0.14 * f.prs[fk]) + film);
    if (a <= 0.003) return;
    // thicker wax = deeper colour
    const deep = 1.06 - 0.46 * clamp01(0.7 * c.thick[k] + contact * (f.prs[fk] - 0.55) + 0.25 * Math.max(0, lane * 3));
    over(c, k, col, a, deep * (0.93 + 0.14 * clump(x * 1.3 + 11, y * 1.3)));
    c.thick[k] = Math.min(1.5, c.thick[k] + contact * (0.35 + 0.5 * f.prs[fk]));
    c.shine[k] = Math.max(c.shine[k] * (1 - a), contact * (0.4 + 0.6 * f.prs[fk] * clamp01(c.hgt[k] + 0.25)));
  });
  // crumbs: little flakes of wax shed beside the stroke
  const r = mulberry32(seed + 9);
  const L = path[path.length - 1].s;
  const count = Math.round(L * 0.22 * (0.4 + c.rough));
  for (let n = 0; n < count; n++) {
    const s = path[Math.floor(r() * path.length)];
    const side = r() < 0.5 ? -1 : 1;
    const d = st.widthMm * (0.3 + 0.4 * r() * r());
    const cx = s.x - s.ty * side * d, cy = s.y + s.tx * side * d;
    const rad = (0.06 + 0.2 * r() * r() * r()) * s.p;
    const px = cx * c.pxmm - c.ox, py = cy * c.pxmm - c.oy, pr = rad * c.pxmm;
    const stretch = 0.5 + r();
    for (let j = Math.floor(py - pr - 1); j <= py + pr + 1; j++)
      for (let i = Math.floor(px - pr * 2); i <= px + pr * 2; i++) {
        if (i < 0 || j < 0 || i >= c.w || j >= c.h) continue;
        const cov = 1 - smooth(pr - 0.7, pr + 0.7, Math.hypot((i + 0.5 - px) * stretch, j + 0.5 - py));
        if (cov <= 0) continue;
        const k = j * c.w + i;
        over(c, k, col, cov * 0.95, 0.92);
        c.thick[k] = Math.max(c.thick[k], cov * 1.3);
        c.shine[k] = Math.max(c.shine[k], cov * 0.7);
      }
  }
}

function pencil(c: Ctx, st: MarkStroke, path: Sample[], seed: number): void {
  const edge = noise2(seed + 1);
  const grainy = st.edge === 3 || st.edge === 4;
  const rag = grainy ? 0.28 : 0.15;
  const f = footprint(c, path, st.widthMm / 2 + (grainy ? 0.08 : 0), grainy ? 0.5 : 0.75, grainy ? 0.25 : 0.35, (x, y) => [(edge(x * 4, y * 4) - 0.5) * rag, (edge(y * 4 + 9, x * 4) - 0.5) * rag], st.nib, grainy);
  if (!f) return;
  if (grainy) return pencilGrain(c, st, path, f, seed);
  const col = hexLin(st.color);
  const fine = noise2(seed + 2), lanes = noise1(seed + 4);
  each(c, f, (k, fk, x, y) => {
    const P = 0.05 + f.prs[fk] * (0.82 + 0.3 * lanes(f.across[fk] * 5 + 7)) + 0.12 * Math.min(1, f.prev[fk]);
    const H = c.hgt[k] * 0.55 + 0.45 * fine(x * 11, y * 11);
    const th = 0.5 + (0.92 - P - 0.5) * (0.5 + 0.5 * c.rough) - 0.14 * (1 - c.rough);
    const contact = smooth(th - 0.16, th + 0.3, H);
    const a = Math.min(0.93, (contact * 0.95 + 0.09 * P) * Math.min(1, f.cur[fk] * 1.5 + 0.5 * f.prev[fk]) * (0.55 + 0.45 * P));
    over(c, k, col, a);
    c.shine[k] = Math.max(c.shine[k], a * contact * 0.18);
    c.thick[k] = Math.min(1.5, c.thick[k] + a * 0.04);
  });
}

/** How deep a felt pen's ink is, 0 (pale or bright) to 1 (dark brown, navy, black). */
export function penDepth(color: string): number {
  const c = hexLin(color);
  return smooth(1.2, 2.8, -Math.log(Math.max(0.012, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])));
}
/** How much less of the same ink paper takes where a stroke has been: with this share off, a bright pen is about a third deeper there, a dark one hardly. */
export const soaking = (depth: number): number => 0.6 + 0.3 * depth;

/** As soaking(), for a line of edge 2: felt-tip ink stays a little transparent, so where a stroke goes over another one it is seen. */
export const soakingFine = (dark: number): number => 0.45 + 0.3 * dark;

/** Where the line turns sharply: the tip stops there for a moment. A dozen at most. */
export function corners(path: Sample[]): Sample[] {
  const span = 8, turn = path.map((p, i) => {
    const a = path[i - span], b = path[i + span];
    return a && b ? Math.acos(Math.max(-1, Math.min(1, a.tx * b.tx + a.ty * b.ty))) : 0;
  });
  const out: Sample[] = [];
  for (let i = span; i < path.length - span && out.length < 12; i++)
    if (turn[i] > 1.1 && turn.slice(i - span, i).every((t) => t < turn[i]) && turn.slice(i + 1, i + span + 1).every((t) => t <= turn[i])) out.push(path[i]);
  return out;
}

/**
 * The passes of a hand that colours in: from one turn round to the next (a sharp turn within a few mm). Each gets its own breadth, wandering a little along it (the tip is tilted
 * now this way, now that: neighbouring passes overlap unevenly and leave slivers of paper), and its own load of ink. at(s): which pass so far along.
 */
function passes(path: Sample[], seed: number): { path: Sample[]; turns: Sample[]; at: (s: number) => number; ink: (n: number) => number } {
  const span = 12, turn = path.map((p, i) => {
    const a = path[i - span] ?? path[0], b = path[i + span] ?? path[path.length - 1];
    return Math.acos(Math.max(-1, Math.min(1, a.tx * b.tx + a.ty * b.ty)));
  });
  const turns: Sample[] = [];
  for (let i = 1; i < path.length - 1; i++)
    if (turn[i] > 1.9 && (!turns.length || path[i].s - turns[turns.length - 1].s > 3) && turn.slice(Math.max(0, i - span), i).every((t) => t < turn[i]) && turn.slice(i + 1, i + span + 1).every((t) => t <= turn[i])) turns.push(path[i]);
  const r = mulberry32(seed + 31), of = Array.from({ length: turns.length + 1 }, () => [r(), r()]), wander = noise1(seed + 32);
  const at = (s: number): number => {
    let lo = 0, hi = turns.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (turns[m].s < s) lo = m + 1; else hi = m; }
    return lo;
  };
  return {
    path: path.map((p) => ({ ...p, wide: 0.8 + 0.27 * of[at(p.s)][0] + 0.09 * wander(p.s / 5.5) })),
    turns,
    at,
    ink: (n) => 0.68 + 0.62 * of[n][1],
  };
}

function felt(c: Ctx, st: MarkStroke, path: Sample[], seed: number): void {
  const wick = noise2(seed + 1);
  const reach = 0.04 + 0.42 * Math.max(0, c.absorb - 0.3);
  // (edge 2: the warp of the older line, at 3 and 9 to the mm with dots at 12, came out as a saw edge or a string of beads. Its edge only wanders
  //  slowly; what is fine about it comes from the fibres, below)
  const fine = !!st.edge;
  // (edge 3: each pass of the hand on its own, see passes())
  const hand = (st.edge === 3 || st.edge === 4) && !st.clean ? passes(path, seed) : null;
  if (hand) path = hand.path;
  const f = footprint(c, path, st.widthMm / 2 + (st.clean ? 0 : (fine ? 0.14 : 0.18) * c.absorb), (st.clean ? 0.08 : fine ? 0.16 : 0.2) + (fine ? 0.22 : 0.45) * c.absorb, 0.1, st.clean ? null : fine ? (x, y) => [
    (wick(x * 1.1, y * 1.1) - 0.5) * reach * 0.45,
    (wick(y * 1.1 + 60, x * 1.1) - 0.5) * reach * 0.45,
  ] : (x, y) => [
    (wick(x * 3.1, y * 3.1) - 0.5) * reach + (wick(x * 9, y * 9 + 5) - 0.5) * reach * 0.8,
    (wick(y * 3.1 + 60, x * 3.1) - 0.5) * reach + (wick(y * 9 + 30, x * 9) - 0.5) * reach * 0.8,
  ], st.nib);
  if (!f) return;
  const col = hexLin(st.color);
  const od = col.map((v) => -Math.log(Math.max(0.012, v))); // optical density of one pass
  // a dark pen gives the paper all it can hold in one pass: strokes that cross hardly darken, and its lanes run full (photo: brown marker on sticky
  // notes, references 24 craft-rough__adult-scissor-cut-star-with-notes). Pale and bright pens still show where they went twice
  const dark = penDepth(st.color);
  const lanes = noise1(seed + 4), blot = noise2(seed + 6);
  const L = path[path.length - 1].s;
  const first = path[0], last = path[path.length - 1];
  const pool = (x: number, y: number, p: Sample) => 1 - smooth(st.widthMm * 0.2, st.widthMm * 0.62, Math.hypot(x - p.x, y - p.y));
  const turns = fine && !st.clean ? hand ? hand.turns : corners(path) : [];
  const own = noise2(seed + 8), gap = noise2(seed + 9);
  each(c, f, (k, fk, x, y) => {
    const u = f.across[fk], s = f.arc[fk];
    const under = Math.min(1, f.prev[fk]);
    // (edge 2: ink creeps along single fibres, so where the tip only half touched the paper, the fibres decide)
    const cur = !fine || st.clean ? f.cur[fk] : clamp01(f.cur[fk] + 1.6 * f.cur[fk] * (1 - f.cur[fk]) * Math.min(0.45, c.fib[k] - 0.15) * (0.4 + c.absorb));
    let d = Math.max(cur, under) * (fine ? 0.82 * (1 + 0.05 * lanes(u * 2.1 + 3 + s / 9) + 0.03 * lanes(s / 3 + 90)) : 0.88 + 0.1 * lanes(u * 4.2 + 3 + s / 40) + 0.05 * lanes(s / 3 + 90));
    d += (fine ? 0.34 : 0.3) * (1 - (fine ? 0.6 : 0.85) * dark) * Math.min(cur, under);       // overlap soaks in more
    if (!st.clean) d += cur * ((fine ? 0.1 : 0.08) * pool(x, y, first) + (fine ? 0.17 : 0.16) * pool(x, y, last)); // the tip rests at both ends
    for (const p of turns) d += cur * (hand ? 0.26 * (1 - 0.5 * dark) : 0.08) * pool(x, y, p); // and where it turns
    d += cur * (fine ? 0.07 : 0.1) * smooth(0.55, 0.95, Math.abs(u));            // the meniscus leaves a darker rim
    // ink soaks unevenly: fibres drink more, the sheet's tooth shows as a mottle
    d *= 1 + c.absorb * ((fine ? 0.6 : 1) * (0.5 * (c.fib[k] - 0.1) + 0.35 * (0.5 - c.hgt[k]) + 0.3 * (blot(x * 1.8, y * 1.8) - 0.5)) + (st.clean ? 0 : 0.35 * (blot(x * 0.45 + 40, y * 0.45) - 0.5)));
    // a fast, light stroke on rough stock skips the deepest pits
    d *= 1 - 0.55 * c.rough * smooth(0.22, 0.02, c.hgt[k]) * (1 - f.prs[fk] * 0.6) * (s / L > 0.02 ? 1 : 0);
    // the fibre tip is not evenly wet: lighter lanes run along the drag
    d *= 1 + (fine ? 0.04 : 0.14) * lanes(u * 9 + 31 + s / 60) - (st.clean ? 0.15 : (fine ? 0.08 : 0.3) * (1 - 0.5 * dark)) * smooth(0.0, 0.55, lanes(u * 5.5 + 140 + s / 40)) * smooth(-0.7, 0.3, lanes(s / 17 + 200));
    // a bright pen lays a wash: more where it was wet or slow, less where it ran on (photo: references 08 dad card, the cup)
    if (!st.clean) d *= 1 + (1 - dark) * 0.34 * (lanes(s / 9 + 300) - 0.5);
    if (hand) {
      // the pass this dot belongs to was laid with more or less ink; where the tip is tilted or runs on fast its side does not touch: dry streaks along the drag
      const n = hand.at(s), side = smooth(0.45, 0.95, Math.abs(u)), dry = smooth(0.56, 0.74, gap(s / 4.5 + 17 * n, u * 2.4 + 5 * n));
      d *= (1 + (hand.ink(n) - 1) * (1 - 0.5 * dark)) * (1 + 0.14 * (1 - 0.6 * dark) * (own(s / 5, u * 2.3 + n * 3) - 0.5));
      d *= 1 - (0.5 * side + 0.22) * dry * (1 - 0.35 * dark);
    }
    if (st.flow) d *= 0.25 + 1.02 * f.prs[fk]; // (a hand that writes: more ink where it goes slowly and bears down)
    d *= 0.95 * (1 - 0.8 * Math.min(1, c.thick[k])); // wax resists water-based ink
    // the sheet is already full where ink was laid before: an overlap is only somewhat darker
    const had = c.ink[k];
    c.ink[k] = had + d;
    d *= 1 - (st.clean ? 0.97 : fine ? soakingFine(dark) : soaking(dark)) * Math.min(1, had); // (a flawless hand shows no joins)
    for (let q = 0; q < 3; q++) c.img[k * 3 + q] *= Math.exp(-od[q] * d);
    c.shine[k] *= 1 - 0.5 * f.cur[fk];
  });
}

/**
 * Poster paint drawn from now on (edge 3): a flat coat whose tone lives. It lies thin where a bundle of the brush's hairs pressed it away, so the
 * paper tints through; rich where the brush was set down and turned, and along the rim where it dried; and a brush running dry leaves bundles of fine
 * broken streaks. (from three real gouache paintings, and references 11 kid letter K)
 */
function paintFlat(c: Ctx, st: MarkStroke, path: Sample[], f: Foot, seed: number): void {
  const col = hexLin(st.color), deep = deeper(col);
  const hair = noise1(seed + 4), grain = noise2(seed + 2), tone = noise2(seed + 3), split = noise2(seed + 6), pool = noise2(seed + 7);
  const hand = handOf(st, path, seed), half = st.widthMm / 2, r = Math.max(1, Math.round(0.45 * c.pxmm));
  const L = Math.max(1, hand.length);
  const bare = (i: number, j: number) => i < 0 || j < 0 || i >= f.w || j >= f.h || covered(f, j * f.w + i) < 0.5;
  each(c, f, (k, fk, x, y) => {
    const u = f.across[fk], s = f.arc[fk], mm = u * half;
    // bundles of hairs, and the single hairs in them
    const bundle = hair(mm * 1.5 + 20 + s / 55), one = hair(mm * 4.6 + 70 + s / 21);
    // (a hair's mark comes and goes along the stroke)
    const streak = (0.62 * bundle + 0.38 * one) * (0.3 + 1.4 * split(s / 4.5 + 70, mm * 2.2));
    // (a flawless hand dips the brush again before it runs dry)
    const load = 1.15 - (st.clean ? 0 : (0.4 + 0.75 * hand.rough) * Math.pow(s / Math.max(L, 22), 2)) - 0.1 * smooth(0.6, 1, Math.abs(u));
    const dry = clamp01(1.08 - load);
    // (running dry, the hairs part: fine streaks that break off, on the tops of the paper's bumps)
    const broken = dry > 0 ? split(s / 2.2, mm * 5.5) - 0.5 : 0;
    const body = load + (0.2 + 0.9 * dry) * streak + 2.6 * dry * broken + (c.hgt[k] - 0.5) * (0.3 * c.rough + 0.7 * dry) + 0.08 * (grain(x * 5, y * 5) - 0.5);
    const full = covered(f, fk);
    // (over paint of the same line already there, the dry hairs leave nothing bare)
    const cover = Math.max(smooth(0.42, 0.6, body) * full, Math.min(1, f.prev[fk]) * full);
    if (cover <= 0.003) return;
    const i = fk % f.w, j = Math.floor(fk / f.w);
    const rim = bare(i - r, j) || bare(i + r, j) || bare(i, j - r) || bare(i, j + r) ? 1 : 0;
    // how much paint lies here: less where the hairs pressed, more where it was set down or turned, and in slow pools
    const rest = resting(hand, s, st.widthMm * 1.4);
    const patch = 0.6 * pool(s / 3.4, mm / 1.3) + 0.4 * pool(s / 1.3 + 40, mm * 1.6) - 0.5;
    const much = clamp01(0.6 + (st.clean ? 0.08 : 0.2) * streak + 0.3 * rest + (st.clean ? 0.2 : 0.2 + 0.5 * hand.rough) * patch + 0.3 * rim - 0.25 * dry);
    const a = cover * clamp01(0.79 + 0.27 * much + 0.1 * Math.max(0, 0.6 - c.rough));
    const d = clamp01((much - 0.55) * 1.2);
    over(c, k, [col[0] + (deep[0] - col[0]) * d, col[1] + (deep[1] - col[1]) * d, col[2] + (deep[2] - col[2]) * d], a, 0.96 + 0.08 * tone(x / 2.5, y / 2.5) + 0.05 * (0.55 - much));
    c.thick[k] = Math.min(1.5, c.thick[k] + a * clamp01(load) * (0.09 + 0.02 * streak + 0.04 * rim));
    c.shine[k] = c.shine[k] * (1 - a) + a * 0.05;
  });
}

function poster(c: Ctx, st: MarkStroke, path: Sample[], seed: number): void {
  const edge = noise2(seed + 1);
  const flat = st.edge === 3 || st.edge === 4;
  const rag = (flat ? 0.3 : 0.7) * Math.min(1, st.widthMm / 4.5); // a small brush has a finer edge
  const f = footprint(c, path, st.widthMm / 2, 0.12, 0.35, st.clean ? null : (x, y) => [(edge(x * 1.1, y * 1.1) - 0.5) * rag, (edge(y * 1.1 + 4, x * 1.1) - 0.5) * rag], st.nib, flat);
  if (!f) return;
  if (flat) return paintFlat(c, st, path, f, seed);
  const col = hexLin(st.color);
  const hair = noise1(seed + 4), grain = noise2(seed + 2), tone = noise2(seed + 3);
  const L = Math.max(1, path[path.length - 1].s);
  each(c, f, (k, fk, x, y) => {
    const u = f.across[fk], s = f.arc[fk];
    const bristle = 0.6 * hair(u * 11 + 20 + s / 60) + 0.4 * hair(u * 27 + 70 + s / 25);
    // the brush runs dry towards the end: hairs separate and only the bumps get paint
    const load = 1.15 - 0.75 * Math.pow(s / Math.max(L, 22), 2) - 0.12 * smooth(0.6, 1, Math.abs(u));
    const body = load + 0.36 * bristle + 0.45 * (c.hgt[k] - 0.5) * c.rough + 0.1 * (grain(x * 5, y * 5) - 0.5);
    const a = smooth(0.38, 0.62, body) * f.cur[fk];
    if (a <= 0.003) return;
    over(c, k, col, a * 0.97, 0.94 + 0.12 * tone(x / 2.5, y / 2.5) + 0.05 * bristle);
    const ridge = 0.5 * smooth(0.55, 0.9, Math.abs(u)) + 0.22 * bristle;
    c.thick[k] = Math.min(1.5, c.thick[k] + a * clamp01(load) * (0.55 + ridge));
    c.shine[k] = c.shine[k] * (1 - a) + a * 0.12;
  });
}

/** (a ballpoint only writes with a bite, bite.ts; a thin felt pen where one comes without) */
const MEDIA = { crayon, felt, pencil, poster, ballpoint: felt };

/**
 * No two strokes weigh the same (edge 4): a hand bears down more on one than on the next, and eases and leans along each. Only for wax and
 * pencil, and not where a pen told its own pressure. A flawless hand keeps a little of it: no one presses like a machine.
 */
export function weigh(path: Sample[], st: MarkStroke, seed: number): Sample[] {
  if (st.edge !== 4 || (st.tool !== 'crayon' && st.tool !== 'pencil') || (st.drawn && st.points[0]?.length > 2)) return path;
  const rough = st.clean ? 0 : 1 - (st.skill ?? 0.5), r = mulberry32(seed + 41), slow = noise1(seed + 42);
  const stroke = 1 + (r() * 2 - 1) * (st.clean ? 0.04 : 0.09 + 0.09 * rough);
  return path.map((p) => ({ ...p, p: Math.max(0.05, Math.min(1, p.p * stroke * (1 + (0.04 + 0.1 * rough) * slow(p.s / 13)))) }));
}

/** The paper's heights under a w x h rect (and its character), for running strokes over it. */
function prepare(w: number, h: number, ox: number, oy: number, pxPerMm: number, paper: PaperType, spot: readonly [number, number], grainAngle: number): Ctx {
  const n = w * h;
  const c: Ctx = {
    w, h, ox, oy, pxmm: pxPerMm,
    img: new Float32Array(n * 3),
    hgt: new Float32Array(n),
    fib: new Float32Array(n),
    thick: new Float32Array(n),
    shine: new Float32Array(n),
    ink: new Float32Array(n),
    rough: PAPER_ROUGH[paper.id] ?? 0.5,
    absorb: paper.inkAbsorption,
  };
  // the paper position of a texel, as render-piece computes it (v_tex * mmPerTex + u_seedOff)
  const [offx, offy] = spot;
  const sample = toothSampler(paper.fiberScaleMm, [Math.cos(grainAngle), Math.sin(grainAngle)]);
  const t: ToothSample = { tooth: 0, fib: 0, cell: 0 };
  const cellW = isWatercolour(paper.id) ? 0.6 : 0.15;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      sample((i + 0.5) / pxPerMm + offx, (j + 0.5) / pxPerMm + offy, t);
      const k = j * w + i;
      c.hgt[k] = (1 - cellW) * t.tooth * 1.4 + cellW * (t.cell - 0.45) * 1.3;
      c.fib[k] = t.fib;
    }
  // spread the heights evenly over 0..1 so "pressure reaches the top x %" means the same on every paper
  let mean = 0, sq = 0;
  for (let i = 0; i < n; i++) {
    mean += c.hgt[i];
    sq += c.hgt[i] * c.hgt[i];
  }
  mean /= n;
  const sd = Math.sqrt(Math.max(1e-8, sq / n - mean * mean));
  for (let i = 0; i < n; i++) c.hgt[i] = 1 / (1 + Math.exp((-1.8 * (c.hgt[i] - mean)) / sd));
  return c;
}

/** Runs the strokes over whatever is in c.img. */
function draw(c: Ctx, strokes: MarkStroke[]): void {
  c.thick.fill(0);
  c.shine.fill(0);
  c.ink.fill(0);
  strokes.forEach((st, index) => {
    const path = handStroke(st, index);
    const seed = (st.seed ?? 1) * 977 + index * 53;
    if (path.length) MEDIA[st.tool](c, st, weigh(path, st, seed), seed);
  });
}

export interface Ink {
  /** RGBA8. multiply: rgb = what the ink lets through (sRGB), a = coverage. Else premultiplied colour + alpha. */
  rgba: Uint8ClampedArray;
  /** RGBA8 mark map: R = thickness of wax / paint, G = shine. The renderer lights it (render/inkPass.ts). */
  map: Uint8ClampedArray;
  multiply: boolean;
  /** Crayon or coloured pencil: a dry film on the paper, with next to no thickness (a photo shows it so: raytrace/films.ts). */
  dry?: boolean;
  /** The pen pressed its sheet: the map's third and fourth channel say how deep (dent.ts). */
  dent?: true;
}

/** Strokes as a transparent layer of their own, to be laid over the card or a piece. One tool per call. */
export function renderInk(w: number, h: number, ox: number, oy: number, pxPerMm: number, paper: PaperType, seed: number, strokes: MarkStroke[]): Ink {
  const n = w * h;
  const multiply = strokes[0]?.tool === 'felt' || strokes[0]?.tool === 'ballpoint';
  // (edge 4: the bumps lie where they lie on the card, not where this stroke's own rect begins, so that all strokes meet the same ones)
  const onCard = strokes.some((s) => s.edge === 4);
  const x = hash01(seed, 'ink', 'x') * 400 + (onCard ? ox / pxPerMm : 0), y = hash01(seed, 'ink', 'y') * 400 + (onCard ? oy / pxPerMm : 0);
  const c = prepare(w, h, ox, oy, pxPerMm, paper, [x, y], 0);
  const enc = (v: number) => Math.pow(clamp01(v), 1 / 2.2) * 255;
  const rgba = new Uint8ClampedArray(n * 4);
  const map = new Uint8ClampedArray(n * 4);
  // (wax, pencil and paint drawn from now on are run once, keeping account of what shows through. What was saved before is run as it was, twice,
  // so that not a byte of it moves)
  const once = !multiply && strokes.every((s) => s.edge === 3 || s.edge === 4);
  c.img.fill(once ? 0 : 1);
  if (once) c.through = new Float32Array(n).fill(1);
  draw(c, strokes);
  for (let i = 0; i < n; i++) {
    map[i * 4] = (c.thick[i] / 1.5) * 255;
    map[i * 4 + 1] = c.shine[i] * 255;
    map[i * 4 + 3] = 255;
  }
  if (multiply) {
    for (let i = 0; i < n; i++) {
      for (let q = 0; q < 3; q++) rgba[i * 4 + q] = enc(c.img[i * 3 + q]);
      rgba[i * 4 + 3] = 255 - Math.min(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    }
  } else {
    // opaque media: run once over white and once over black; the difference is how much shows through
    let white: Float32Array | null = null;
    if (!once) {
      white = c.img.slice();
      c.img.fill(0);
      draw(c, strokes);
    }
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      const a = clamp01(white ? 1 - (white[k] - c.img[k] + white[k + 1] - c.img[k + 1] + white[k + 2] - c.img[k + 2]) / 3 : 1 - c.through![i]);
      if (a < 0.004) continue;
      for (let q = 0; q < 3; q++) rgba[i * 4 + q] = enc(c.img[k + q] / a) * a;
      rgba[i * 4 + 3] = a * 255;
    }
  }
  const tool = strokes[0]?.tool, dent = layDent(w, h, ox, oy, pxPerMm, paper, strokes), press = dent ? takes(tool, paper.id) : 0;
  if (dent) intoMap(map, dent, press);
  return { rgba, map, multiply, ...(dent ? { dent: true as const } : {}), ...(tool === 'crayon' || tool === 'pencil' ? { dry: true } : {}) };
}

export function applyMarks(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  ox: number,
  oy: number,
  pxPerMm: number,
  paper: PaperType,
  /** Where on its sheet the piece lies, mm (u_seedOff: render/paperGrainAngle.ts paperSpot). */
  spot: readonly [number, number],
  grainAngle: number,
  marks: Marks,
): void {
  const n = w * h;
  const c = prepare(w, h, ox, oy, pxPerMm, paper, spot, grainAngle);
  const table = Float32Array.from({ length: 256 }, (_, i) => lin(i));
  for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) c.img[i * 3 + q] = table[data[i * 4 + q]];
  const orig = c.img.slice();
  draw(c, marks.strokes);

  // relief and shine of what lies on the paper (baked: the light direction is the card's)
  const az = ((marks.azimuthDeg ?? 125) * Math.PI) / 180;
  const lx = Math.cos(az), ly = -Math.sin(az);
  const Z = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t2 = c.thick[i];
    Z[i] = t2 > 0 ? t2 * 0.11 + c.hgt[i] * 0.05 * Math.min(1, t2 * 3) * (1 - 0.5 * Math.min(1, t2)) : 0; // mm
  }
  const zb = Z.slice();
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      zb[k] = (Z[k] * 4 + (Z[k - 1] + Z[k + 1] + Z[k - w] + Z[k + w]) * 2 + Z[k - w - 1] + Z[k - w + 1] + Z[k + w - 1] + Z[k + w + 1]) / 16;
    }
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      const gx = ((zb[k + 1] - zb[k - 1]) * pxPerMm) / 2, gy = ((zb[k + w] - zb[k - w]) * pxPerMm) / 2;
      const slope = -(gx * lx + gy * ly); // > 0: faces the light
      const m = 1 + Math.max(-0.28, Math.min(0.3, slope * 0.45));
      const s = c.shine[k];
      // waxy highlight: facets turned towards the light go pale
      const spec = s > 0 ? s * Math.pow(clamp01(1 - Math.abs(slope - 0.22) * 2.6), 3) * 0.075 : 0;
      for (let q = 0; q < 3; q++) c.img[k * 3 + q] = c.img[k * 3 + q] * m + spec;
    }

  // write back only what changed, so untouched paper stays bit-exact
  for (let i = 0; i < n; i++)
    for (let q = 0; q < 3; q++) {
      const v = c.img[i * 3 + q];
      if (Math.abs(v - orig[i * 3 + q]) > 1e-5) data[i * 4 + q] = Math.pow(clamp01(v), 1 / 2.2) * 255 + 0.5;
    }
}
