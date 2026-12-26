/**
 * "Make a card from a photo": which parts of the photo are worth cutting out and gluing back on, and in which order
 * (docs/AUTO_CARD.md). Pure: the AI only finds the parts (backend/ai/parts.py), what is made of them is decided here.
 *
 * The order is what the slider walks along: every step to the right adds one piece and never swaps one, so a card with
 * eight pieces holds the card with five. A part is taken when its score is the best of what is left, given what was taken.
 *
 * Things that stand one before the other count for more, together (owner, 26 Dec: "Overlap is super important when determining
 * priority of cutting something out"): the photo is taken apart from the front to the back (apart.ts), so each is whole and the one in
 * front bends over the one behind it. That is what makes a card of layers and not a flat picture with cuts in it.
 */

export interface PhotoPart {
  /** 0..255, w x h of the photo handed over. */
  mask: Uint8Array;
  /** What the AI calls it ('' = nothing), and how sure it is of the word. */
  name: string;
  named: number;
  /** How sure the AI is of the outline. */
  iou: number;
}

export interface SmallPhoto {
  width: number;
  height: number;
  /** RGB, w x h x 3. */
  rgb: Uint8Array;
  /** The main subject (0..255), or null when it is not known. */
  subject: Uint8Array | null;
  /** The card's long side in mm (how small a thing becomes on the card). */
  longMm: number;
}

/** What makes up a score, each 0..1 (kept for the "why" in tests and debugging). */
export interface Why {
  interest: number;
  size: number;
  whole: number;
  cuttable: number;
  edge: number;
  /** How much of it meets something else worth cutting out. */
  overlap: number;
}

export interface Pick {
  /** Which part. */
  i: number;
  score: number;
  why: Why;
  /** Share of the photo. */
  area: number;
}

type Kind = 'being' | 'worn' | 'thing' | 'plant' | 'place' | 'none';

/** Word -> what sort of thing, and how much people like to see it cut out. */
const WORDS: [RegExp, Kind, number][] = [
  [/person|child|baby|man|woman|girl|boy/, 'being', 1],
  [/dog|cat|bird|horse|animal/, 'being', 1],
  [/snowman|teddy/, 'being', 0.95],
  [/hat|scarf/, 'worn', 0.7],
  [/gift|cake|balloon|toy|ball|star|candle|lantern/, 'thing', 0.85],
  [/boat|car|bicycle|sled/, 'thing', 0.85],
  [/flower/, 'plant', 0.75],
  [/tree/, 'plant', 0.7],
  [/basket|cup/, 'thing', 0.6],
  [/house/, 'place', 0.62],
  [/chair/, 'thing', 0.55],
];

export function kindOf(name: string): { kind: Kind; like: number } {
  for (const [re, kind, like] of WORDS) if (re.test(name)) return { kind, like };
  return { kind: 'none', like: 0 };
}

const step = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Shape {
  on: Uint8Array;
  count: number;
  /** Pixels just inside its outline. */
  rim: Int32Array;
  /** Share of its outline that is the photo's own border. */
  border: number;
  /** Share that is left when everything thinner than scissors can follow is gone. */
  solid: number;
  /** How wide it is on the card where it is widest, mm. */
  thickMm: number;
  /** Share of it that is its largest piece of paper (the rest are scraps lying apart). */
  main: number;
}

/** Distance (px, city-block-ish 3-4 chamfer / 3) to the nearest pixel outside; the photo's border does not count as outside. */
function depthOf(on: Uint8Array, w: number, h: number): Float32Array {
  const d = new Float32Array(w * h);
  const far = 1e6;
  for (let i = 0; i < d.length; i++) d[i] = on[i] ? far : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? far : d[y * w + x]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.34, at(x + 1, y - 1) + 1.34);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.34, at(x - 1, y + 1) + 1.34);
    }
  return d;
}

/** The mask's separate islands, largest first (pixel lists). */
function islands(mask: Uint8Array, w: number): Int32Array[] {
  const seen = new Uint8Array(mask.length), out: Int32Array[] = [];
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || mask[s] <= 127) continue;
    const list = [s];
    seen[s] = 1;
    for (let k = 0; k < list.length; k++) {
      const i = list[k], x = i % w;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < seen.length && !seen[j] && mask[j] > 127) (seen[j] = 1), list.push(j);
    }
    out.push(Int32Array.from(list));
  }
  return out.sort((a, b) => b.length - a.length);
}

/** Islands smaller than this share of the largest are left on the photo (a scrap of paper of their own is no use). */
export const SCRAP = 0.2;

function shapeOf(mask: Uint8Array, w: number, h: number, mmPerPx: number): Shape {
  const on = new Uint8Array(w * h);
  let count = 0;
  const all = islands(mask, w), every = all.reduce((n, l) => n + l.length, 0);
  for (const l of all) if (l.length >= SCRAP * all[0].length) for (const i of l) (on[i] = 1), count++;
  const rim: number[] = [];
  let border = 0, line = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!on[i]) continue;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border++, line++;
      else if (!on[i - 1] || !on[i + 1] || !on[i - w] || !on[i + w]) rim.push(i), line++;
    }
  const depth = depthOf(on, w, h);
  // opened with a disc of 1.5 mm: what is within that of a place at least that deep
  const r = 1.5 / mmPerPx;
  let deepest = 0;
  const core = new Uint8Array(w * h);
  for (let i = 0; i < depth.length; i++) {
    if (depth[i] < 1e5) deepest = Math.max(deepest, depth[i]);
    if (depth[i] >= r) core[i] = 1;
  }
  const back = depthOf(core.map((v) => 1 - v) as Uint8Array, w, h);
  let left = 0;
  for (let i = 0; i < on.length; i++) if (on[i] && (core[i] || back[i] <= r)) left++;
  return { on, count, rim: Int32Array.from(rim), border: line ? border / line : 1, solid: count ? left / count : 0, thickMm: 2 * deepest * mmPerPx, main: every ? all[0].length / every : 0 };
}

/** How clear the picture's own edges are, per pixel (0..~1 = as clear as the clearest in this photo). */
function edgesOf(rgb: Uint8Array, w: number, h: number): Float32Array {
  const g = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      let s = 0;
      for (let c = 0; c < 3; c++) {
        const i = (y * w + x) * 3 + c;
        const dx = rgb[i + 3] - rgb[i - 3], dy = rgb[i + w * 3] - rgb[i - w * 3];
        s += dx * dx + dy * dy;
      }
      g[y * w + x] = Math.sqrt(s);
    }
  const sorted = Float32Array.from(g).sort();
  const top = Math.max(30, sorted[Math.floor(sorted.length * 0.93)]);
  for (let i = 0; i < g.length; i++) g[i] /= top;
  return g;
}

/**
 * How sharp a part's outline is, 0..1: how much of the step from inside to outside happens at the line itself. A blurred
 * background blob can stand out clearly and still be no thing: its step is many pixels wide.
 */
function sharpOf(rgb: Uint8Array, rim: Int32Array, w: number, h: number): number {
  let sum = 0, n = 0;
  const lum = (x: number, y: number, c: number) => rgb[(y * w + x) * 3 + c];
  for (let k = 0; k < rim.length; k += 2) {
    const x = rim[k] % w, y = (rim[k] / w) | 0;
    if (x < 5 || y < 5 || x >= w - 5 || y >= h - 5) continue;
    let best = 0, at = 0;
    for (let c = 0; c < 3; c++)
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const wide = Math.abs(lum(x + 5 * dx, y + 5 * dy, c) - lum(x - 5 * dx, y - 5 * dy, c));
        if (wide <= best) continue;
        best = wide;
        // (the line may lie a pixel beside the mask's)
        at = Math.max(...[-1, 0, 1].map((o) => Math.abs(lum(x + (o + 1) * dx, y + (o + 1) * dy, c) - lum(x + (o - 1) * dx, y + (o - 1) * dy, c))));
      }
    if (best < 18) continue;
    sum += Math.min(1, at / best);
    n++;
  }
  return n > 6 ? sum / n : 0;
}

/** How much there is to see in a part, 0..1: colour and detail (a bright window or a bare wall has neither). */
function richOf(rgb: Uint8Array, on: Uint8Array): number {
  let n = 0, colour = 0, m = 0, q = 0;
  for (let i = 0; i < on.length; i++) {
    if (!on[i]) continue;
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2], l = (r + g + b) / 3;
    colour += Math.max(r, g, b) - Math.min(r, g, b);
    m += l;
    q += l * l;
    n++;
  }
  return Math.min(1, colour / n / 70 + Math.sqrt(Math.max(0, q / n - (m / n) ** 2)) / 55);
}

/** The main subject as parts of its own, where the AI had no word for it (a portrait: "the person" was never found). */
function subjectParts(photo: SmallPhoto, shapes: Shape[]): PhotoPart[] {
  const { subject, width: w, height: h } = photo;
  if (!subject) return [];
  const out: PhotoPart[] = [];
  for (const list of islands(subject, w)) {
    if (list.length < 0.02 * w * h) continue;
    // (found already, or several things that were found one by one: a family with its dogs)
    let known = 0;
    for (const i of list) known += shapes.some((p) => p.on[i]) ? 1 : 0;
    if (known > 0.4 * list.length) continue;
    const mask = new Uint8Array(w * h);
    for (const i of list) mask[i] = 255;
    out.push({ mask, name: 'subject', named: 1, iou: 1 });
  }
  return out;
}

export interface Ranked {
  /** All parts, the given ones first, then those made of the subject here. */
  parts: PhotoPart[];
  /** In the order they are cut out. */
  order: Pick[];
  /** How many a new card starts with. */
  start: number;
}

/** Below this a part is not offered at all. */
export const FLOOR = 0.12;
const MOST = 40;
/** What meeting others is worth: before anything is taken, and beside what is taken already (both x the share that meets). */
const MEETS = 0.3, LAYERED = 0.6;
/** Less sharp than this is a blur in the background. */
const SHARP = 0.5;

export function rankParts(photo: SmallPhoto, given: PhotoPart[]): Ranked {
  const { width: w, height: h } = photo;
  const mmPerPx = photo.longMm / Math.max(w, h);
  const named = given.map((p) => shapeOf(p.mask, w, h, mmPerPx));
  const own = subjectParts(photo, named.filter((_, i) => kindOf(given[i].name).kind !== 'none'));
  const parts = [...given, ...own];
  const shapes = [...named, ...own.map((p) => shapeOf(p.mask, w, h, mmPerPx))];
  const edges = edgesOf(photo.rgb, w, h);
  const total = w * h;
  const kinds = parts.map((p) => (p.name === 'subject' ? { kind: 'being' as Kind, like: 1 } : kindOf(p.name)));

  const inside = (a: number, b: number): number => {
    let both = 0;
    const A = shapes[a].on, B = shapes[b].on;
    for (let i = 0; i < total; i++) both += A[i] & B[i];
    return both;
  };
  const share = new Map<number, number>();
  const both = (a: number, b: number) => {
    const k = a < b ? a * 4096 + b : b * 4096 + a;
    let v = share.get(k);
    if (v === undefined) share.set(k, (v = inside(a, b)));
    return v;
  };
  /** May a piece lie on top of another it is part of? A hat on a child, a present before a tree; never an ear, a face, a sleeve. */
  const mayLieOn = (small: number, big: number) => {
    const s = kinds[small], b = kinds[big];
    if (s.kind === 'none') return false;
    if (s.kind === 'worn') return b.kind === 'being';
    return s.kind !== b.kind && shapes[small].count < 0.6 * shapes[big].count;
  };

  /**
   * The layers of real 3D decoupage: a large, plain part of a being (its hair, a jumper) once more on top of it. Never the
   * small ones (an ear, a nose, a paw), never a face (it lies in the middle: the layer must share much of the being's own
   * outline), and not what is most of it already.
   */
  const shared = (small: number, big: number) => {
    const B = shapes[big].on, rim = shapes[small].rim, R = Math.max(2, Math.round(1.4 / mmPerPx));
    let n = 0;
    for (const i of rim) {
      const x = i % w, y = (i / w) | 0;
      if (x < R || y < R || x >= w - R || y >= h - R || !B[i - R] || !B[i + R] || !B[i - R * w] || !B[i + R * w]) n++;
    }
    return rim.length ? n / rim.length : 0;
  };
  const mayLayer = (small: number, big: number) =>
    kinds[small].kind === 'none' && kinds[big].kind === 'being' && shapes[small].thickMm > 11 && shapes[small].count > 0.06 * shapes[big].count && shapes[small].count < 0.6 * shapes[big].count && shapes[small].main > 0.9 && parts[small].iou > 0.85 && shared(small, big) > 0.42;

  // one word for two things that hug (a child and a snowman): not cut out as one when both were found by themselves
  const several = parts.map((_, i) => {
    if (kinds[i].kind !== 'being') return false;
    const held = parts.map((_, j) => j).filter((j) => j !== i && kinds[j].kind === 'being' && shapes[j].count < 0.8 * shapes[i].count && both(i, j) > 0.85 * shapes[j].count && shapes[j].count > 0.15 * shapes[i].count);
    if (held.length < 2) return false;
    let n = 0;
    for (let x = 0; x < total; x++) n += shapes[i].on[x] && held.some((j) => shapes[j].on[x]) ? 1 : 0;
    return n > 0.6 * shapes[i].count;
  });

  /** 0..1: how much two parts meet, by the outline of the one that has the shorter one. A quarter of it is already much. */
  const R = Math.max(1, Math.round(1.6 / mmPerPx));
  const beside = new Map<number, Uint8Array>();
  const besideOf = (q: number) => {
    let m = beside.get(q);
    if (m) return m;
    beside.set(q, (m = new Uint8Array(total)));
    for (const i of shapes[q].rim) {
      const x = i % w, y = (i / w) | 0;
      for (let v = Math.max(0, y - R); v <= Math.min(h - 1, y + R); v++) for (let u = Math.max(0, x - R); u <= Math.min(w - 1, x + R); u++) m[v * w + u] = 1;
    }
    return m;
  };
  const meets = (p: number, q: number) => {
    if (both(p, q) > 0.8 * Math.max(shapes[p].count, shapes[q].count)) return 0; // (the same thing, found twice)
    const [a, b] = shapes[p].rim.length <= shapes[q].rim.length ? [p, q] : [q, p], m = besideOf(b), rim = shapes[a].rim;
    let n = 0;
    for (const i of rim) n += m[i] | (shapes[b].on[i] ? 1 : 0);
    return rim.length ? step(0.04, 0.3, n / rim.length) : 0;
  };

  /** The being a layer lies on (-1: a thing of its own). It is only cut out when that one is. */
  const on: number[] = [];
  const first = parts.map((p, i): Pick | null => {
    const s = shapes[i], k = kinds[i], area = s.count / total;
    if (!s.count || several[i]) return null;
    let layer = 1;
    on[i] = -1;
    // a detail of something that was found whole is not a thing of its own
    for (let j = 0; j < parts.length; j++)
      if (j !== i && !several[j] && shapes[j].count > s.count && kinds[j].kind !== 'none' && kinds[j].kind !== 'place' && both(i, j) > 0.8 * s.count && !mayLieOn(i, j)) {
        if (!mayLayer(i, j)) return null;
        layer = 0.55;
        on[i] = j;
      }
    let sub = 0;
    if (photo.subject) for (let y = 0; y < total; y++) if (s.on[y]) sub += photo.subject[y];
    sub /= 255 * s.count;
    let e = 0;
    for (const x of s.rim) e += Math.min(1, edges[x]);
    e = s.rim.length ? e / s.rim.length : 0;
    const word = k.like * (0.62 + 0.38 * Math.min(1, p.named / 0.5));
    // nothing the AI has a word for: only when its outline is sharp (not a blur in the background) and it is no wall or sky
    if (k.kind === 'none' && (e < 0.3 || s.border > 0.05 + 0.2 * sub || area > 0.3 || sharpOf(photo.rgb, s.rim, w, h) < SHARP)) return null;
    const rich = k.kind === 'none' ? 0.3 + 0.7 * step(0.25, 0.7, richOf(photo.rgb, s.on)) : 1;
    const interest = layer * rich * Math.min(1, Math.max(word, 0.28 + 0.27 * sub) + 0.15 * sub * (k.like > 0 ? 1 : 0));
    const small = step(3, 11, s.thickMm) * (0.45 + 0.55 * step(0.002, 0.03, area));
    // (a portrait fills its photo and runs out of it below: that is how a portrait is)
    const size = small * (1 - (k.kind === 'being' ? 0.3 : 0.75) * step(0.38, 0.65, area));
    const whole = 1 - step(0.1, 0.42, s.border) * (k.kind === 'being' ? 0.25 : k.kind === 'none' ? 0.95 : 0.7);
    const cuttable = (0.25 + 0.75 * step(0.45, 0.92, s.solid)) * (0.3 + 0.7 * step(0.55, 0.95, s.main));
    const edge = 0.3 + 0.7 * step(0.12, 0.5, e);
    return { i, area, score: interest * size * whole * cuttable * edge * (0.7 + 0.3 * Math.min(1, p.iou)), why: { interest, size, whole, cuttable, edge, overlap: 0 } };
  });

  const left = first.filter((p): p is Pick => !!p && p.score >= 0.7 * FLOOR);
  // worth more when it stands before or behind something else that is worth cutting out
  const top = Math.max(...left.map((p) => p.score), 1e-6), alone = left.map((p) => p.score);
  left.forEach((p, k) => {
    left.forEach((q, j) => {
      if (j !== k && on[p.i] !== q.i && on[q.i] !== p.i) p.why.overlap = Math.max(p.why.overlap, meets(p.i, q.i) * Math.min(1, (1.5 * alone[j]) / top));
    });
    // (a notch or a gap where the other one stands before it is not its own: it is cut out whole)
    const own = p.why.cuttable, better = own + (1 - own) * 0.5 * p.why.overlap;
    p.score *= (better / own) * (1 + MEETS * p.why.overlap);
  });
  const order: Pick[] = [];
  while (left.length && order.length < MOST) {
    let best = -1, bestScore = FLOOR;
    left.forEach((p, k) => {
      const s = shapes[p.i];
      let v = p.score;
      if (on[p.i] >= 0 && !order.some((q) => q.i === on[p.i])) return;
      for (const q of order) {
        const small = s.count < shapes[q.i].count ? p.i : q.i, big = small === p.i ? q.i : p.i;
        const over = both(p.i, q.i) / shapes[small].count;
        if (over < 0.12) continue;
        if (over < 0.8 || !(mayLieOn(small, big) || mayLayer(small, big))) return;
        // (what lies on top comes after what it lies on)
        if (small === q.i) return;
        v *= 0.75;
      }
      // one more of the same is worth a little less, so a card gets a mix first
      if (parts[p.i].name) v *= Math.pow(0.93, order.filter((q) => kinds[q.i].kind === kinds[p.i].kind && parts[q.i].name === parts[p.i].name).length);
      // it lies on one that is taken, or under it: one more layer
      v *= 1 + LAYERED * Math.max(0, ...order.map((q) => (on[p.i] === q.i ? 0 : meets(p.i, q.i))));
      if (v > bestScore) (best = k), (bestScore = v);
    });
    if (best < 0) break;
    const [p] = left.splice(best, 1);
    order.push({ ...p, score: bestScore });
  }
  return { parts, order, start: startCount(order) };
}

/** A new card starts with what is clearly worth it (over 0.4 of the best score, at most 8), and with three when there are three fair ones. */
export function startCount(order: Pick[]): number {
  if (!order.length) return 0;
  const best = Math.max(...order.map((p) => p.score));
  let n = 0;
  while (n < order.length && n < 8 && (order[n].score >= Math.max(0.3, 0.4 * best) || (n < 3 && order[n].score >= 0.2))) n++;
  return Math.max(1, n);
}
