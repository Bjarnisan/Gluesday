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
import { handStroke, noise1, type Sample } from './hand';
import { toothSampler, type ToothSample } from './tooth';
import type { Marks, MarkStroke } from './types';

interface Ctx {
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
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lin = (c: number) => Math.pow(c / 255, 2.2);
const hexLin = (hex: string): [number, number, number] => {
  const v = parseInt(hex.slice(1), 16);
  return [lin((v >> 16) & 255), lin((v >> 8) & 255), lin(v & 255)];
};

/** 2D value noise in mm space, 0..1. */
function noise2(seed: number): (x: number, y: number) => number {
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
const PAPER_ROUGH: Record<string, number> = { 'glossy-photo': 0.05, cardstock: 0.45, printer: 0.4, construction: 0.85, kraft: 0.75, watercolor: 1, cardboard: 0.8, parchment: 0.6, newspaper: 0.55, recycled: 0.65, crepe: 1, washi: 0.6, laid: 0.45, linen: 0.6, greyboard: 0.7, 'watercolor-smooth': 0.5, 'watercolor-rough': 1.3 };

interface Foot {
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
function footprint(c: Ctx, path: Sample[], radiusMm: number, soft: number, pressureWidth: number, warp: ((x: number, y: number) => [number, number]) | null, nib = 0, straight = false): Foot | null {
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
        if (cov >= f.cur[k]) {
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
function each(c: Ctx, f: Foot, fn: Px): void {
  for (let j = 0; j < f.h; j++)
    for (let i = 0; i < f.w; i++) {
      const fk = j * f.w + i;
      if (f.cur[fk] <= 0) continue;
      fn((j + f.y0) * c.w + i + f.x0, fk, (i + f.x0 + c.ox) / c.pxmm, (j + f.y0 + c.oy) / c.pxmm);
    }
}

function over(c: Ctx, k: number, col: [number, number, number], a: number, mul = 1): void {
  c.img[k * 3] += (col[0] * mul - c.img[k * 3]) * a;
  c.img[k * 3 + 1] += (col[1] * mul - c.img[k * 3 + 1]) * a;
  c.img[k * 3 + 2] += (col[2] * mul - c.img[k * 3 + 2]) * a;
}

/**
 * Crayon drawn from now on (edge 3): the paper's grain decides where the wax sits. It lies on the bumps and leaves white specks in the hollows,
 * fewer the harder the hand presses; the tip's drag only shades it. A thin film: no thick paste, a little shine where it was pressed.
 */
function waxGrain(c: Ctx, st: MarkStroke, path: Sample[], f: Foot, seed: number): void {
  const col = hexLin(st.color);
  const grain = noise2(seed + 2), clump = noise2(seed + 3), lanes = noise1(seed + 4), fine = noise2(seed + 6);
  each(c, f, (k, fk, x, y) => {
    const u = f.across[fk], s = f.arc[fk];
    const press = f.prs[fk] * Math.min(1, f.cur[fk] * 1.4);
    const lane = 0.6 * lanes(u * 3.4 + 9 + s / 23) + 0.4 * lanes(u * 8.5 + 40 + s / 11);
    // how high this dot of paper stands: its own tooth, the finer bumps between, and a little of the tip's lanes
    const H = 0.5 * c.hgt[k] + 0.32 * grain(x * 3.1, y * 3.1) + 0.18 * fine(x * 7.3, y * 7.3) + 0.11 * lane;
    // the wax reaches down as far as the pressure and what is already there let it; smooth stock has little to skip
    const th = 0.84 - 0.62 * press - 0.07 * Math.min(1, f.prev[fk]) - 0.1 * Math.min(1, c.thick[k]) - 0.3 * Math.max(0, 0.6 - c.rough) + 0.06 * (clump(x * 0.7, y * 0.7) - 0.5);
    const contact = smooth(th - 0.07, th + 0.07, H) * Math.min(1, (f.cur[fk] + 0.6 * f.prev[fk]) * 1.6);
    const film = 0.12 * f.cur[fk] * press; // a thin greasy tint in the hollows
    const a = Math.min(0.94, contact * (0.74 + 0.2 * press) + film);
    if (a <= 0.003) return;
    const deep = 1.05 - 0.2 * clamp01(c.thick[k] + contact * (press - 0.55)) + 0.05 * lane;
    over(c, k, col, a, deep * (0.95 + 0.1 * clump(x * 1.3 + 11, y * 1.3)));
    c.thick[k] = Math.min(1.5, c.thick[k] + contact * (0.08 + 0.18 * press));
    c.shine[k] = Math.max(c.shine[k] * (1 - a), contact * press * (0.25 + 0.3 * Math.min(1, c.thick[k] * 2)));
  });
}

function crayon(c: Ctx, st: MarkStroke, path: Sample[], seed: number): void {
  const edge = noise2(seed + 1);
  const grainy = st.edge === 3;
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
  const f = footprint(c, path, st.widthMm / 2, 0.75, 0.35, (x, y) => [(edge(x * 4, y * 4) - 0.5) * 0.15, (edge(y * 4 + 9, x * 4) - 0.5) * 0.15], st.nib);
  if (!f) return;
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
function corners(path: Sample[]): Sample[] {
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
  const hand = st.edge === 3 && !st.clean ? passes(path, seed) : null;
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
 * Poster paint drawn from now on (edge 3): a flat coat with the brush's straight hairs in it, thinner along some of them so the paper tints through, a
 * darker rim where its outline dried, and a dry brush that only touches the bumps. (photo: references 11 kid letter K, painted paper)
 */
function paintFlat(c: Ctx, path: Sample[], f: Foot, col: [number, number, number], seed: number, clean?: boolean): void {
  const hair = noise1(seed + 4), grain = noise2(seed + 2), tone = noise2(seed + 3);
  const L = Math.max(1, path[path.length - 1].s), r = Math.max(1, Math.round(0.45 * c.pxmm));
  const bare = (i: number, j: number) => i < 0 || j < 0 || i >= f.w || j >= f.h || f.cur[j * f.w + i] < 0.5;
  each(c, f, (k, fk, x, y) => {
    const u = f.across[fk], s = f.arc[fk];
    const bristle = 0.6 * hair(u * 7 + 20 + s / 70) + 0.4 * hair(u * 17 + 70 + s / 30);
    // (a flawless hand dips the brush again before it runs dry)
    const load = 1.15 - (clean ? 0 : 0.75 * Math.pow(s / Math.max(L, 22), 2)) - 0.12 * smooth(0.6, 1, Math.abs(u));
    const dry = clamp01(1.05 - load);
    // (running dry, the hairs part first: streaks along the drag, broken up by the paper's bumps)
    const body = load + (0.34 + 0.8 * dry) * bristle + (c.hgt[k] - 0.5) * (0.3 * c.rough + 0.4 * dry) + 0.08 * (grain(x * 5, y * 5) - 0.5);
    const cover = smooth(0.4, 0.58, body) * f.cur[fk];
    if (cover <= 0.003) return;
    const thin = smooth(0.15, -0.55, bristle);
    const i = fk % f.w, j = Math.floor(fk / f.w);
    const rim = bare(i - r, j) || bare(i + r, j) || bare(i, j - r) || bare(i, j + r) ? 1 : 0;
    const a = cover * (0.97 - 0.18 * thin * (1 - rim));
    over(c, k, col, a, 0.95 + 0.1 * tone(x / 2.5, y / 2.5) + 0.035 * bristle - 0.08 * rim);
    c.thick[k] = Math.min(1.5, c.thick[k] + a * clamp01(load) * (0.11 + 0.04 * bristle + 0.03 * rim));
    c.shine[k] = c.shine[k] * (1 - a) + a * 0.05;
  });
}

function poster(c: Ctx, st: MarkStroke, path: Sample[], seed: number): void {
  const edge = noise2(seed + 1);
  const flat = st.edge === 3;
  const rag = (flat ? 0.3 : 0.7) * Math.min(1, st.widthMm / 4.5); // a small brush has a finer edge
  const f = footprint(c, path, st.widthMm / 2, 0.12, 0.35, st.clean ? null : (x, y) => [(edge(x * 1.1, y * 1.1) - 0.5) * rag, (edge(y * 1.1 + 4, x * 1.1) - 0.5) * rag], st.nib, flat);
  if (!f) return;
  if (flat) return paintFlat(c, path, f, hexLin(st.color), seed, st.clean);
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

const MEDIA = { crayon, felt, pencil, poster };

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
    if (path.length) MEDIA[st.tool](c, st, path, (st.seed ?? 1) * 977 + index * 53);
  });
}

export interface Ink {
  /** RGBA8. multiply: rgb = what the ink lets through (sRGB), a = coverage. Else premultiplied colour + alpha. */
  rgba: Uint8ClampedArray;
  /** RGBA8 mark map: R = thickness of wax / paint, G = shine. The renderer lights it (render/inkPass.ts). */
  map: Uint8ClampedArray;
  multiply: boolean;
}

/** Strokes as a transparent layer of their own, to be laid over the card or a piece. One tool per call. */
export function renderInk(w: number, h: number, ox: number, oy: number, pxPerMm: number, paper: PaperType, seed: number, strokes: MarkStroke[]): Ink {
  const n = w * h;
  const multiply = strokes[0]?.tool === 'felt';
  const c = prepare(w, h, ox, oy, pxPerMm, paper, [hash01(seed, 'ink', 'x') * 400, hash01(seed, 'ink', 'y') * 400], 0);
  const enc = (v: number) => Math.pow(clamp01(v), 1 / 2.2) * 255;
  const rgba = new Uint8ClampedArray(n * 4);
  const map = new Uint8ClampedArray(n * 4);
  c.img.fill(1);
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
    const white = c.img.slice();
    c.img.fill(0);
    draw(c, strokes);
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      const a = clamp01(1 - (white[k] - c.img[k] + white[k + 1] - c.img[k + 1] + white[k + 2] - c.img[k + 2]) / 3);
      if (a < 0.004) continue;
      for (let q = 0; q < 3; q++) rgba[i * 4 + q] = enc(c.img[k + q] / a) * a;
      rgba[i * 4 + 3] = a * 255;
    }
  }
  return { rgba, map, multiply };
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
