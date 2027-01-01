/**
 * How a hand presses paper down over a cord or a strand of wool (CraftLayer.underV 2, craftbox/underPaper.ts). It does not rub evenly along it, as the mark before
 * took it: then the paper lay over it as a cloth over a tube. A few fingertips go down one after another beside the strand. There the paper comes down close
 * to it and the strand is pressed flattest; between two of them the paper stands off as a hollow tent, on one side more than on the other; where the glue
 * did not take, and mostly where the strand comes out from under the sheet, it lies loose in a wide, shallow bulge; and where a thumb went along thick paper it is creased.
 * All by the seeds of the sheet and the strand, and by the hand that laid the sheet. 3D paper and photos lay their sheet on the same shape (three/scene3d/build.ts). Pure; millimetres of the card, y up.
 */
import type { Grid } from '../three/scene3d/heightfield';
import { hashSeed, mulberry32 } from '../util/random';

/** What is pressed: a strand under one sheet, as numbers only (a worker gets it as well). Per point of its line, STEP_MM apart. */
export interface Press {
  /** Another one, another name. */
  name: string;
  /** x, y of each point. */
  line: Float32Array;
  /** How far from the middle of the strand the paper comes down to the card, to the left and to the right of the way it runs, mm. */
  reach: [Float32Array, Float32Array];
  /** How loose it lies there, 0..1: a bulge and no slope. */
  loose: [Float32Array, Float32Array];
  /** Where a thumb went along thick paper, 0..1: one straight face, with a crease at its foot. */
  crease: [Float32Array, Float32Array];
  /** How much of the press the strand got: 1 = as much as by the mark before. */
  much: Float32Array;
  /** Half of what the paper lies flat on, mm. */
  top: number;
  /** How stiff the sheet is, 0..1: in straight faces, or close and round. */
  stiff: number;
}

const STEP_MM = 1;
/** A fingertip is some 12 mm broad: presses are about so far apart, mm, by a sure hand and by a small child's. */
const APART = [9, 17] as const;
/** From where it lies loose at the edge it comes down over at least so much, mm. */
const RAMP_MM = 5;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const soft = (t: number): number => t * t * (3 - 2 * t);

export interface Hand {
  /** Of the sheet and of the strand. */
  seed: number;
  /** As stored: 0 Daycare, 1 God-like. */
  skill: number;
  /** PaperType.stiffness. */
  stiff: number;
  /** Half the width of the strand as it lies there, mm. */
  half: number;
}

interface Knot { s: number; reach: [number, number]; loose: [number, number]; much: number }
/** From s to s, on that side. */
interface Thumb { from: number; to: number; side: number }

/** What happens along `long` mm under the sheet. `cut`: does the strand end there (else it comes out from under the edge), at its start and at its end. */
function knots(long: number, { seed, skill, stiff, half }: Hand, cut: readonly [boolean, boolean]): { all: Knot[]; thumbs: Thumb[] } {
  const poor = Math.min(1, Math.max(0, 1 - skill)), rough = mix(0.12, 1, Math.min(1, 1.7 * poor) * (0.85 + 0.15 * poor)), rnd = mulberry32(seed), two = (f: () => number): [number, number] => [f(), f()];
  // (how near it comes down where a finger was, and how far off between two)
  const near = mix(0.3, 1.1, stiff), far = mix(4, 11, stiff), wide = mix(7, 16, stiff), out: Knot[] = [];
  /** At an end: where it comes out it is loose as a rule; over a cut end the sheet runs on a little as a fold. */
  const end = (s: number, at: 0 | 1): Knot => {
    const r = mulberry32(seed ^ (at ? 0x3a1f : 0x71c5)), up = two(() => (r() < (cut[at] ? 0.5 : 0.2 + 0.6 * poor ** 0.6) ? 0.45 + 0.55 * r() : 0.15 * r()));
    return { s, reach: [0, 1].map((e) => half + near + (wide * up[e] + 0.5 * far * r()) * rough) as [number, number], loose: up.map((v) => v * Math.min(1, 1.3 * rough)) as [number, number], much: 1 - 0.6 * rough * Math.max(...up) };
  };
  out.push(end(0, 0));
  const first = mix(7, 12, poor * rnd());
  for (let s = first; s < long - 5; ) {
    // (a finger comes down on one side more than on the other, now and then beside the spot)
    const lean = two(() => near * (1 + 0.5 * rough * rnd()) + (rnd() < 0.3 * poor ? far * 0.6 * rnd() : 0)), hard = 1 + rough * 0.3 * (rnd() - 0.2), held = 1.5 + 2.5 * rnd();
    out.push({ s: Math.max(RAMP_MM, s - held), reach: [half + lean[0], half + lean[1]], loose: [0, 0], much: hard }, { s: Math.min(Math.max(s, long - RAMP_MM), s + held), reach: [half + lean[1 - 1] * (1 + 0.2 * rough * rnd()), half + lean[1]], loose: [0, 0], much: hard });
    const on = mix(APART[0], APART[1], poor) * (1 + 0.5 * (rnd() - 0.5) * Math.max(0.4, rough)), mid = s + on * (0.38 + 0.24 * rnd());
    // (between two: a tent, and where the glue did not take a wide one)
    const open = two(() => 0.1 + 0.9 * rnd()), failed = two(() => (rnd() < 0.45 * poor ** 0.6 ? 0.5 + 0.5 * rnd() : 0));
    if (mid < long - RAMP_MM) out.push({ s: mid, reach: [0, 1].map((e) => half + near + (far * open[e] + 0.8 * wide * failed[e]) * rough) as [number, number], loose: failed, much: 1 - rough * (0.45 + 0.5 * rnd()) });
    s += on;
  }
  out.push(end(long, 1));
  out.sort((a, b) => a.s - b.s);
  // a thumb that went along it: one side, close and straight, for a few presses' length
  const thumb = mulberry32(seed ^ 0x5e2d), thumbs: Thumb[] = [];
  for (let n = 0, most = stiff > 0.4 && poor > 0.1 ? Math.max(1, Math.round(long / 40)) : 0; n < most; n++) {
    const goes = thumb() < 0.45 + 0.3 * poor, at = (n + mix(0.3, 0.7, thumb())) * (long / most), on = 4.5 + 4.5 * thumb(), side = thumb() < 0.5 ? 0 : 1;
    if (!goes || long < 14) continue;
    thumbs.push({ from: at - on, to: at + on, side });
  }
  return { all: out, thumbs };
}

/** `line`: the strand, points close together; `under`: how far in under the sheet a place is, mm, + inside. Null: it does not lie under it. */
export function pressOf(line: readonly (readonly [number, number])[], under: (X: number, Y: number) => number, hand: Hand): Press[] {
  // (evenly apart, and each part that lies under the sheet by itself)
  const pts: [number, number][] = [];
  for (let k = 0, left = 0; k + 1 < line.length; k++) {
    const [a, b] = [line[k], line[k + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; left < l; left += STEP_MM) pts.push([mix(a[0], b[0], left / l), mix(a[1], b[1], left / l)]);
    left -= l;
  }
  if (line.length > 1) pts.push([...line[line.length - 1]] as [number, number]);
  const out: Press[] = [], inside = pts.map(([x, y]) => under(x, y) > 0);
  for (let from = 0, n = 0; from < pts.length; from++) {
    if (!inside[from]) continue;
    let to = from;
    while (to + 1 < pts.length && inside[to + 1]) to++;
    const cut = [from === 0, to === pts.length - 1] as const, many = to - from + 1, { all, thumbs } = knots((many - 1) * STEP_MM, { ...hand, seed: hashSeed(hand.seed, n++) }, cut), stiff = Math.min(1, Math.max(0, hand.stiff));
    // (a mm or two more beside the edge, or the sheet would sink in right before it)
    const p: Press = { name: [hand.seed, hand.skill, hand.stiff, hand.half, many, ...pts[from], ...pts[to]].join(), line: new Float32Array(2 * many), reach: [new Float32Array(many), new Float32Array(many)], loose: [new Float32Array(many), new Float32Array(many)], crease: [new Float32Array(many), new Float32Array(many)], much: new Float32Array(many), top: 0.55 * hand.half, stiff };
    for (let i = 0, k = 0; i < many; i++) {
      const s = i * STEP_MM;
      while (k < all.length - 2 && all[k + 1].s < s) k++;
      const [a, b] = [all[k], all[Math.min(all.length - 1, k + 1)]], t = Math.min(1, Math.max(0, (s - a.s) / Math.max(1e-3, b.s - a.s))), u = mix(soft(t), t, 0.8 * stiff);
      p.line.set(pts[from + i], 2 * i);
      for (const e of [0, 1]) p.reach[e][i] = mix(a.reach[e], b.reach[e], u), p.loose[e][i] = mix(a.loose[e], b.loose[e], u);
      for (const { from: s0, to: s1, side } of thumbs) {
        // (it comes on within 3 mm, and the foot of it is straighter than the strand)
        const c = soft(Math.min(1, Math.max(0, Math.min(s - s0, s1 - s) / 3)));
        if (c > p.crease[side][i]) p.crease[side][i] = c, p.reach[side][i] = mix(p.reach[side][i], hand.half + mix(0.5, 1.2, stiff), c), p.loose[side][i] *= 1 - c;
      }
      p.much[i] = mix(a.much, b.much, soft(t));
    }
    if (many > 2) out.push(p);
    from = to;
  }
  return out;
}

/** How much of the press the strand gets at a spot: that of the point of its line nearest to it. */
export function muchAt(presses: readonly Press[]): (X: number, Y: number) => number {
  const cells = new Map<number, [number, number]>(), name = (i: number, j: number): number => i * 8192 + j;
  for (const p of presses) for (let k = 0; k < p.much.length; k++) {
    const x = p.line[2 * k], y = p.line[2 * k + 1];
    for (let j = Math.floor(y) - 6; j <= y + 7; j++) for (let i = Math.floor(x) - 6; i <= x + 7; i++) {
      const d = Math.hypot(i - x, j - y), was = cells.get(name(i, j));
      if (!was || d < was[0]) cells.set(name(i, j), [d, p.much[k]]);
    }
  }
  const at = (i: number, j: number): number => cells.get(name(i, j))?.[1] ?? 1;
  return (X, Y) => { const i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j; return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v); };
}

/**
 * In a photo the ridge may sink in by so much, mm: the strand under it gives, and there its plies lie lower still (underPaper.ts SNUG). Held up to the last hair by the
 * relief of the strand, the smooth ridge had pimples where its plies cross.
 */
export const GIVES_MM = 0.12;
const GIVES_AT_MM = 0.5;
/** The tents are worked out on a lattice so far apart, mm. */
const COARSE_MM = 0.6, FINE_MM = 0.4;
/** A crease in the stiffest sheet: how high its shoulders are, and how far out they run, mm. */
const CREASE_MM = 0.2, SHOULDER_MM = 2.6;
/**
 * What the sheet lies on, with the air under it: `support` (the heights under it; only where there are any) is raised beside the strand. `lies`: the same heights on all of that lattice, also beside the sheet; `bare`: the card alone.
 * Returns where that is, 0..1 (1 on the strand itself and wherever the air is as high as GIVES_AT_MM), and what a crease adds to the sheet when it lies there, mm.
 */
export function tentsOn(support: Grid, lies: Float32Array, bare: Float32Array, presses: readonly Press[]): { where: Float32Array; creased: Float32Array | null } {
  const { x0, y0, w, h, cell } = support, where = new Float32Array(w * h), creased = presses.some((p) => p.crease.some((c) => c.some((v) => v > 0))) ? new Float32Array(w * h) : null;
  const step = creased ? FINE_MM : COARSE_MM;
  for (const p of presses) {
    const n = p.much.length, high = new Float32Array(n), most = Math.max(...p.reach[0], ...p.reach[1]) + (creased ? 3 : 0), about = Math.max(1, Math.round((1.4 * p.top) / cell));
    for (let k = 0; k < n; k++) {
      const i = Math.round((p.line[2 * k] - x0) / cell), j = Math.round((p.line[2 * k + 1] - y0) / cell);
      // (its highest spot about there: its plies stand highest now on one side of its middle, now on the other)
      let top = 0;
      for (let b = -about; b <= about; b++) for (let a = -about; a <= about; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < w && y < h) { const q = y * w + x, v = lies[q] - bare[q]; if (v > top && v < 50) top = v; } }
      high[k] = top;
    }
    // (over the grooves between its plies the sheet goes straight on, from one high spot to the next, and a single thick spot does not stick up through it)
    const crest = high.map((_, k) => Math.max(...high.subarray(Math.max(0, k - 2), k + 3)));
    const even = crest.map((_, k) => { const near = crest.subarray(Math.max(0, k - 3), k + 4); return near.reduce((a, v) => a + v, 0) / near.length; });
    let [X0, Y0, X1, Y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < n; k++) { X0 = Math.min(X0, p.line[2 * k]); X1 = Math.max(X1, p.line[2 * k]); Y0 = Math.min(Y0, p.line[2 * k + 1]); Y1 = Math.max(Y1, p.line[2 * k + 1]); }
    X0 = Math.max(x0, X0 - most); Y0 = Math.max(y0, Y0 - most); X1 = Math.min(x0 + (w - 1) * cell, X1 + most); Y1 = Math.min(y0 + (h - 1) * cell, Y1 + most);
    if (!(X1 > X0) || !(Y1 > Y0)) continue;
    const W = Math.ceil((X1 - X0) / step) + 2, H = Math.ceil((Y1 - Y0) / step) + 2, air = new Float32Array(W * H), fold = new Float32Array(creased ? W * H : 0), nearest = new Float32Array(creased ? W * H : 0).fill(Infinity);
    for (let k = 0; k + 1 < n; k++) {
      const ax = p.line[2 * k], ay = p.line[2 * k + 1], bx = p.line[2 * k + 2] - ax, by = p.line[2 * k + 3] - ay, l2 = bx * bx + by * by || 1e-9, far = Math.max(p.reach[0][k], p.reach[1][k], p.reach[0][k + 1], p.reach[1][k + 1]), room = far + (creased ? 3 : 0), l = Math.sqrt(l2);
      const i0 = Math.max(0, Math.floor((Math.min(ax, ax + bx) - room - X0) / step)), i1 = Math.min(W - 1, (Math.max(ax, ax + bx) + room - X0) / step), j0 = Math.max(0, Math.floor((Math.min(ay, ay + by) - room - Y0) / step)), j1 = Math.min(H - 1, (Math.max(ay, ay + by) + room - Y0) / step);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = X0 + i * step - ax, dy = Y0 + j * step - ay, t = Math.min(1, Math.max(0, (dx * bx + dy * by) / l2)), r = Math.hypot(dx - t * bx, dy - t * by);
        if (r >= room) continue;
        // (left of the way it runs, right of it, and round its end from the one to the other)
        const side = r > 1e-6 ? 0.5 + (0.5 * (dx * by - dy * bx)) / (l * r) : 0.5, reach = mix(mix(p.reach[0][k], p.reach[0][k + 1], t), mix(p.reach[1][k], p.reach[1][k + 1], t), side), x = (r - p.top) / Math.max(0.3, reach - p.top);
        const crease = creased ? mix(mix(p.crease[0][k], p.crease[0][k + 1], t), mix(p.crease[1][k], p.crease[1][k + 1], t), side) : 0;
        // (its foot: a groove between two low shoulders, as the fibres gave way there)
        if (creased && r < nearest[j * W + i]) {
          const d = Math.abs(r - reach);
          nearest[j * W + i] = r;
          fold[j * W + i] = crease * p.stiff * CREASE_MM * Math.min(1, d / 0.7) * Math.max(0, 1 - d / SHOULDER_MM) * Math.min(1, Math.abs(4 * side - 2));
        }
        if (x >= 1) continue;
        const loose = mix(mix(p.loose[0][k], p.loose[0][k + 1], t), mix(p.loose[1][k], p.loose[1][k + 1], t), side), q = 1 - Math.max(0, x);
        // (stiff paper goes down in a straight face, thin paper and felt close in and then run out; what is loose stands in a bow)
        const v = mix(even[k], even[k + 1], t) * mix(mix(mix(q * q, q ** 1.15, p.stiff), q, crease), q * (2 - q) * (1 - 0.25 * (1 - q)), 0.55 * loose), at = j * W + i;
        if (v > air[at]) air[at] = v;
      }
    }
    for (let j = Math.max(0, Math.ceil((Y0 - y0) / cell)); j < h && y0 + j * cell <= Y1; j++) for (let i = Math.max(0, Math.ceil((X0 - x0) / cell)); i < w && x0 + i * cell <= X1; i++) {
      const k = j * w + i;
      if (!(support.z[k] > -5e8)) continue;
      const fx = (x0 + i * cell - X0) / step, fy = (y0 + j * cell - Y0) / step, a = Math.min(W - 2, Math.floor(fx)), b = Math.min(H - 2, Math.floor(fy)), u = fx - a, v = fy - b, q = b * W + a;
      const up = mix(mix(air[q], air[q + 1], u), mix(air[q + W], air[q + W + 1], u), v);
      if (up > 0) support.z[k] = Math.max(support.z[k], bare[k] + up), where[k] = Math.max(where[k], Math.min(1, up / GIVES_AT_MM));
      if (creased) creased[k] = Math.max(creased[k], mix(mix(fold[q], fold[q + 1], u), mix(fold[q + W], fold[q + W + 1], u), v));
    }
  }
  return { where, creased };
}
