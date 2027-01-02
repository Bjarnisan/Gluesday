/**
 * How a hand presses paper down over a cord or a strand of wool (CraftLayer.underV 2, craftbox/underPaper.ts). It does not rub evenly along it, as the mark before
 * took it: then the paper lay over it as a cloth over a tube. A few fingertips go down one after another beside the strand. There the paper comes down close
 * to it and the strand is pressed flattest; between two of them the paper stands off as a hollow tent, on one side more than on the other; where the glue
 * did not take, and mostly where the strand comes out from under the sheet, it lies loose in a wide, shallow bulge; and where a thumb went along thick paper it is creased.
 * All by the seeds of the sheet and the strand, and by the hand that laid the sheet. 3D paper and photos lay their sheet on the same shape (three/scene3d/build.ts). Pure; millimetres of the card, y up.
 */
import type { Grid } from '../three/scene3d/heightfield';
import { hashSeed, mulberry32 } from '../util/random';
import { closeKnots, closeLook, fanned, fansOf, offInBends, straightFoot, tautAt } from './pressClose';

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
  /** Pressed close along most of it (underV 3, pressClose.ts): how much of the twist shows through, how thick the sheet is, and creases that run out from its foot, five numbers each: from x, y to x, y, and how high. */
  close?: { thin: number; thick: number; fans: Float32Array };
}

export const STEP_MM = 1;
/** A fingertip is some 12 mm broad: presses are about so far apart, mm, by a sure hand and by a small child's. */
const APART = [9, 17] as const;
/** From where it lies loose at the edge it comes down over at least so much, mm. */
const RAMP_MM = 5;
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const soft = (t: number): number => t * t * (3 - 2 * t);

export interface Hand {
  /** Of the sheet and of the strand. */
  seed: number;
  /** As stored: 0 Daycare, 1 God-like. */
  skill: number;
  /** PaperType.stiffness. */
  stiff: number;
  /** ... and how thick it is, mm: it cannot turn in less. */
  thick: number;
  /** Half the width of the strand as it lies there, mm. */
  half: number;
  /** CraftLayer.underV 3. */
  close?: boolean;
}

export interface Knot { s: number; reach: [number, number]; loose: [number, number]; much: number }
/** From s to s, on that side. */
interface Thumb { from: number; to: number; side: number }

/** What happens along `long` mm under the sheet. `cut`: does the strand end there (else it comes out from under the edge), at its start and at its end. */
function knots(long: number, { seed, skill, stiff, thick, half }: Hand, cut: readonly [boolean, boolean]): { all: Knot[]; thumbs: Thumb[] } {
  const poor = Math.min(1, Math.max(0, 1 - skill)), rough = mix(0.12, 1, Math.min(1, 1.7 * poor) * (0.85 + 0.15 * poor)), rnd = mulberry32(seed), two = (f: () => number): [number, number] => [f(), f()];
  // (how near it comes down where a finger was, and how far off between two: thick felt is soft, but spans nearly as far as card)
  const near = mix(0.3, 1.1, stiff) + 0.6 * thick, spans = Math.min(1, Math.max(stiff, 0.65 * thick)), far = mix(4, 11, spans), wide = mix(7, 16, spans), out: Knot[] = [];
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
    const more = rnd() < 0.5 ? 0 : 1, open = [0, 1].map((e) => (e === more ? 0.6 + 0.4 * rnd() : 0.8 * rnd() ** 1.5)), failed = two(() => (rnd() < 0.45 * poor ** 0.6 ? 0.5 + 0.5 * rnd() : 0));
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
    const cut = [from === 0, to === pts.length - 1] as const, many = to - from + 1, one = { ...hand, seed: hashSeed(hand.seed, n++) }, { all, thumbs } = hand.close ? closeKnots((many - 1) * STEP_MM, one, cut) : knots((many - 1) * STEP_MM, one, cut), stiff = Math.min(1, Math.max(0, hand.stiff));
    // (a mm or two more beside the edge, or the sheet would sink in right before it)
    const p: Press = { name: [...(hand.close ? ['close', hand.thick] : []), hand.seed, hand.skill, hand.stiff, hand.half, many, ...pts[from], ...pts[to]].join(), line: new Float32Array(2 * many), reach: [new Float32Array(many), new Float32Array(many)], loose: [new Float32Array(many), new Float32Array(many)], crease: [new Float32Array(many), new Float32Array(many)], much: new Float32Array(many), top: 0.55 * hand.half, stiff };
    for (let i = 0, k = 0; i < many; i++) {
      const s = i * STEP_MM;
      while (k < all.length - 2 && all[k + 1].s < s) k++;
      const [a, b] = [all[k], all[Math.min(all.length - 1, k + 1)]], t = Math.min(1, Math.max(0, (s - a.s) / Math.max(1e-3, b.s - a.s))), u = hand.close ? t : mix(soft(t), t, 0.8 * stiff);
      p.line.set(pts[from + i], 2 * i);
      for (const e of [0, 1]) p.reach[e][i] = mix(a.reach[e], b.reach[e], u), p.loose[e][i] = mix(a.loose[e], b.loose[e], u);
      for (const { from: s0, to: s1, side } of thumbs) {
        // (it comes on within 3 mm, and the foot of it is straighter than the strand)
        const c = soft(Math.min(1, Math.max(0, Math.min(s - s0, s1 - s) / 3)));
        if (c > p.crease[side][i]) p.crease[side][i] = c, p.reach[side][i] = mix(p.reach[side][i], hand.half + mix(0.5, 1.2, stiff) + 0.6 * hand.thick, c), p.loose[side][i] *= 1 - c;
      }
      p.much[i] = mix(a.much, b.much, soft(t));
    }
    if (hand.close) offInBends(p);
    if (hand.close) p.close = { ...closeLook(hand), fans: fansOf(p, one, [straightFoot(p, 0, hand.half), straightFoot(p, 1, hand.half)]) };
    if (many > 2) out.push(p);
    from = to;
  }
  return out;
}

/** How much of the press the strand gets at a spot: that of the point of its line nearest to it. */
export function muchAt(presses: readonly Press[]): (X: number, Y: number) => number {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of presses) for (let k = 0; k < p.line.length; k += 2) { x0 = Math.min(x0, p.line[k]); x1 = Math.max(x1, p.line[k]); y0 = Math.min(y0, p.line[k + 1]); y1 = Math.max(y1, p.line[k + 1]); }
  if (!(x1 >= x0)) return () => 1;
  x0 = Math.floor(x0) - NEAR_MM; y0 = Math.floor(y0) - NEAR_MM;
  const w = Math.ceil(x1) + NEAR_MM - x0 + 1, h = Math.ceil(y1) + NEAR_MM - y0 + 1, much = new Float32Array(w * h).fill(1), far = new Float32Array(w * h).fill(Infinity);
  // (every second point: it changes slowly)
  for (const p of presses) for (let k = 0; k < p.much.length; k += 2) {
    const x = p.line[2 * k] - x0, y = p.line[2 * k + 1] - y0;
    for (let j = Math.max(0, Math.floor(y) - NEAR_MM + 1); j < Math.min(h, y + NEAR_MM); j++) for (let i = Math.max(0, Math.floor(x) - NEAR_MM + 1); i < Math.min(w, x + NEAR_MM); i++) {
      const d = (i - x) ** 2 + (j - y) ** 2, q = j * w + i;
      if (d < far[q]) far[q] = d, much[q] = p.much[k];
    }
  }
  return (X, Y) => {
    const fx = X - x0, fy = Y - y0;
    if (!(fx >= 0) || !(fy >= 0) || fx >= w - 1 || fy >= h - 1) return 1;
    const i = Math.floor(fx), j = Math.floor(fy), q = j * w + i;
    return mix(mix(much[q], much[q + 1], fx - i), mix(much[q + w], much[q + w + 1], fx - i), fy - j);
  };
}
/** A strand reaches no further than this from its line, mm (a loose end, a bow's leg beside another). */
const NEAR_MM = 6;

/**
 * In a photo the ridge may sink in by so much, mm: the strand under it gives, and there its plies lie lower still (underPaper.ts SNUG). Held up to the last hair by the
 * relief of the strand, the smooth ridge had pimples where its plies cross.
 */
export const GIVES_MM = 0.12;
const GIVES_AT_MM = 0.5;
/** The tents are worked out on a lattice so far apart, mm, along every so manyth point of the line, in 3D paper (it is done at every step of a drag) and in a photo; creases, which are few and short, on a finer one. */
const TENT = { live: { mm: 1, by: 3 }, photo: { mm: 0.8, by: 2 } } as const, FINE_MM = 0.4;
/** A crease in the stiffest sheet: how high its shoulders are, and how far out they run, mm. */
const CREASE_MM = 0.2, SHOULDER_MM = 2.6;
/**
 * What the sheet lies on, with the air under it: `support` (the heights under it; only where there are any) is raised beside the strand. `lies`: the same heights on all of that lattice, also beside the sheet; `bare`: the card alone.
 * Returns where that is, for a photo, 0..1 (1 on the strand itself and wherever the air is as high as GIVES_AT_MM), and what a crease adds to the sheet when it lies there, mm.
 */
export function* tentsOn(support: Grid, lies: Float32Array, bare: Float32Array, presses: readonly Press[], photo: boolean): Generator<void, { where: Float32Array | null; creased: Float32Array | null }> {
  const { x0, y0, w, h, cell } = support, where = photo ? new Float32Array(w * h) : null, tent = photo ? TENT.photo : TENT.live;
  let creased: Float32Array | null = null;
  for (const p of presses) {
    const n = p.much.length, high = new Float32Array(n), about = Math.max(1, Math.round((1.4 * p.top) / cell));
    for (let k = 0; k < n; k++) {
      const i = Math.round((p.line[2 * k] - x0) / cell), j = Math.round((p.line[2 * k + 1] - y0) / cell);
      // (its highest spot about there: its plies stand highest now on one side of its middle, now on the other)
      let top = 0;
      for (let y = Math.max(0, j - about); y <= Math.min(h - 1, j + about); y++) for (let x = Math.max(0, i - about); x <= Math.min(w - 1, i + about); x++) { const q = y * w + x, v = lies[q] - bare[q]; if (v > top && v < 50) top = v; }
      high[k] = top;
    }
    // (over the grooves between its plies the sheet goes straight on, from one high spot to the next, and a single thick spot does not stick up through it)
    const { close } = p, crest = high.map((_, k) => Math.max(...high.subarray(Math.max(0, k - 2), k + 3)));
    const even = crest.map((_, k) => { const near = crest.subarray(Math.max(0, k - 3), k + 4); return near.reduce((a, v) => a + v, 0) / near.length; });
    // (thin paper follows the plies a little)
    if (close?.thin) for (let k = 0; k < n; k++) even[k] = mix(even[k], high[k], close.thin);
    // (and thick or stiff paper lies on the highest of them alone: nothing of the twist shows)
    else if (close) { const top = even.map((_, k) => Math.max(...crest.subarray(Math.max(0, k - 5), k + 6))); for (let k = 0; k < n; k++) { const near = top.subarray(Math.max(0, k - 4), k + 5); even[k] = near.reduce((a, v) => a + v, 0) / near.length + 0.08; } }
    yield;
    yield* along(p, support, 0, close ? 0.4 * tent.mm : tent.mm, tent.by, (k, k1, t, side, r, was) => {
      const reach = mix(mix(p.reach[0][k], p.reach[0][k1], t), mix(p.reach[1][k], p.reach[1][k1], t), side), x = (r - p.top) / Math.max(0.3, reach - p.top);
      if (x >= 1) return was;
      const loose = mix(mix(p.loose[0][k], p.loose[0][k1], t), mix(p.loose[1][k], p.loose[1][k1], t), side), crease = mix(mix(p.crease[0][k], p.crease[0][k1], t), mix(p.crease[1][k], p.crease[1][k1], t), side), q = 1 - Math.max(0, x);
      // (stiff paper goes down in a straight face, thin paper and felt close in and then run out; what is loose stands in a bow)
      if (close) return Math.max(was, mix(even[k], even[k1], t) * tautAt(r, p.top / 0.55, reach));
      return Math.max(was, mix(even[k], even[k1], t) * mix(mix(mix(q * q, q * (0.86 + 0.14 * q), p.stiff), q, crease), q * (2 - q) * (0.75 + 0.25 * q), 0.55 * loose));
    }, null, (k, up) => {
      support.z[k] = Math.max(support.z[k], bare[k] + up);
      if (where) where[k] = Math.max(where[k], Math.min(1, up / GIVES_AT_MM));
    });
    for (const e of [0, 1] as const) {
      const c = p.crease[e];
      if (!c.some((v) => v > 0)) continue;
      const on = (creased ??= new Float32Array(w * h));
      // (its foot: a groove between two low shoulders, as the fibres gave way there)
      yield* along(p, support, SHOULDER_MM, FINE_MM, 1, (k, k1, t, side, r) => {
        const d = Math.abs(r - mix(p.reach[e][k], p.reach[e][k1], t)), own = e ? 2 * side - 1 : 1 - 2 * side;
        return own <= 0 || d >= SHOULDER_MM ? 0 : mix(c[k], c[k1], t) * p.stiff * CREASE_MM * Math.min(1, d / 0.7) * (1 - d / SHOULDER_MM) * Math.min(1, 2 * own);
      }, c, (k, up) => { on[k] = Math.max(on[k], up); });
    }
  }
  for (const p of presses) if (p.close?.fans.length) fanned(support, p.close.fans, (creased ??= new Float32Array(w * h)));
  return { where, creased };
}

/**
 * Something beside the line of a strand, worked out on a lattice of its own, `step` mm apart, and given to the cells of the sheet's (`put`). `f`: what it is at a spot, that
 * is `r` mm from the line between its points k and k1 (`t` of the way), on this `side` (0 left, 1 right); `was`: what another part of the line gave it. `only`: just the
 * parts of the line where this is more than nothing, and then of each spot only the part nearest to it.
 */
function* along(p: Press, { x0, y0, w, h, cell, z }: Grid, more: number, step: number, by: number, f: (k: number, k1: number, t: number, side: number, r: number, was: number) => number, only: Float32Array | null, put: (k: number, v: number) => void): Generator<void, void> {
  const n = p.much.length, parts: [number, number, number][] = [];
  let [X0, Y0, X1, Y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k + 1 < n; k += by) {
    const k1 = Math.min(n - 1, k + by);
    if (only && !(only[k] > 0) && !(only[k1] > 0)) continue;
    const room = Math.max(p.reach[0][k], p.reach[1][k], p.reach[0][k1], p.reach[1][k1]) + more;
    parts.push([k, k1, room]);
    for (const q of [k, k1]) { X0 = Math.min(X0, p.line[2 * q] - room); X1 = Math.max(X1, p.line[2 * q] + room); Y0 = Math.min(Y0, p.line[2 * q + 1] - room); Y1 = Math.max(Y1, p.line[2 * q + 1] + room); }
  }
  X0 = Math.max(x0, X0); Y0 = Math.max(y0, Y0); X1 = Math.min(x0 + (w - 1) * cell, X1); Y1 = Math.min(y0 + (h - 1) * cell, Y1);
  if (!(X1 > X0) || !(Y1 > Y0)) return;
  const W = Math.ceil((X1 - X0) / step) + 2, H = Math.ceil((Y1 - Y0) / step) + 2, got = new Float32Array(W * H), nearest = only && new Float32Array(W * H).fill(Infinity);
  for (const [m, [k, k1, room]] of parts.entries()) {
    if (m % 12 === 11) yield;
    const ax = p.line[2 * k], ay = p.line[2 * k + 1], bx = p.line[2 * k1] - ax, by_ = p.line[2 * k1 + 1] - ay, l2 = bx * bx + by_ * by_ || 1e-9, l = Math.sqrt(l2), room2 = room * room;
    const i0 = Math.max(0, Math.floor((Math.min(ax, ax + bx) - room - X0) / step)), i1 = Math.min(W - 1, (Math.max(ax, ax + bx) + room - X0) / step), j0 = Math.max(0, Math.floor((Math.min(ay, ay + by_) - room - Y0) / step)), j1 = Math.min(H - 1, (Math.max(ay, ay + by_) + room - Y0) / step);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = X0 + i * step - ax, dy = Y0 + j * step - ay, t = Math.min(1, Math.max(0, (dx * bx + dy * by_) / l2)), ex = dx - t * bx, ey = dy - t * by_, r2 = ex * ex + ey * ey;
      if (r2 >= room2) continue;
      const at = j * W + i, r = Math.sqrt(r2);
      if (nearest) { if (r >= nearest[at]) continue; nearest[at] = r; }
      got[at] = f(k, k1, t, r > 1e-6 ? 0.5 + (0.5 * (dx * by_ - dy * bx)) / (l * r) : 0.5, r, got[at]);
    }
  }
  yield;
  for (let j = Math.max(0, Math.ceil((Y0 - y0) / cell)); j < h && y0 + j * cell <= Y1; j++) for (let i = Math.max(0, Math.ceil((X0 - x0) / cell)); i < w && x0 + i * cell <= X1; i++) {
    const k = j * w + i;
    if (!(z[k] > -5e8)) continue;
    const fx = (x0 + i * cell - X0) / step, fy = (y0 + j * cell - Y0) / step, a = Math.min(W - 2, Math.floor(fx)), b = Math.min(H - 2, Math.floor(fy)), u = fx - a, v = fy - b, q = b * W + a, up = mix(mix(got[q], got[q + 1], u), mix(got[q + W], got[q + W + 1], u), v);
    if (up > 0) put(k, up);
  }
}
