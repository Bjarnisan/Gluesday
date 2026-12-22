/**
 * Drawing into paper, second step: which pixels of the flat sheet are pen, and which pen. The paper's own light (lamp
 * on one side, the shadow of the phone) is divided out, the ruled lines of lined paper are taken away, and how faint a
 * stroke may be depends on how grainy the photo is. Pure.
 */
import { components, dilate, mapMask, type Mask } from './morph';

export const INKS = ['black', 'red', 'orange', 'brown', 'yellow', 'green', 'blue', 'purple', 'pink'] as const;
export type Ink = (typeof INKS)[number];

/** Which pen a paper-normalised colour (0..1) is. Pencil, black and grey are all the dark pen. */
export function inkOf(r: number, g: number, b: number): Ink {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  // colour as a share of how far below paper: the same for a pen and for its thin, paper-mixed rim
  // (but a very dark, strongly coloured pixel is a pen pressed twice, not black)
  const s = mx ? d / mx : 0;
  if (mx < 0.13 || (d < 0.06 && s < 0.3) || (d / (1.001 - mn) < 0.27 && s < 0.2)) return 'black';
  let hue = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hue *= 60;
  // (a dark, warm red is brown crayon)
  if (hue >= 7 && hue < 14 && mx < 0.55) return 'brown';
  if (hue < 14 || hue >= 348) return mx > 0.88 && s < 0.55 ? 'pink' : 'red';
  if (hue < 40) return mx < 0.73 ? 'brown' : 'orange';
  if (hue < 68) return mx < 0.6 ? 'brown' : 'yellow';
  if (hue < 172) return 'green';
  if (hue < 256) return 'blue';
  if (hue < 300) return 'purple';
  return 'pink';
}

/** Running mean over a (2r+1) square, edges clamped. */
function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const line = (from: Float32Array, to: Float32Array, start: number, step: number, n: number) => {
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += from[start + Math.max(0, Math.min(n - 1, k)) * step];
    for (let i = 0; i < n; i++) {
      to[start + i * step] = sum / (2 * r + 1);
      sum += from[start + Math.min(n - 1, i + r + 1) * step] - from[start + Math.max(0, i - r) * step];
    }
  };
  for (let y = 0; y < h; y++) line(src, tmp, y * w, 1, w);
  for (let x = 0; x < w; x++) line(tmp, out, x, w, h);
  return out;
}

/** The largest (`sign` 1) or smallest (-1) value within `r` of each pixel, along rows and then columns. */
function extreme(src: Float32Array, w: number, h: number, r: number, sign: 1 | -1): Float32Array {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const line = (from: Float32Array, to: Float32Array, start: number, step: number, n: number) => {
    // a queue of candidates, best first
    const q = new Int32Array(n);
    let head = 0, tail = 0;
    for (let i = 0; i < n + r; i++) {
      if (i < n) {
        const v = from[start + i * step] * sign;
        while (tail > head && from[start + q[tail - 1] * step] * sign <= v) tail--;
        q[tail++] = i;
      }
      const at = i - r;
      if (at < 0) continue;
      while (q[head] < at - r) head++;
      to[start + at * step] = from[start + q[head] * step];
    }
  };
  for (let y = 0; y < h; y++) line(src, tmp, y * w, 1, w);
  for (let x = 0; x < w; x++) line(tmp, out, x, w, h);
  return out;
}

/** A first guess of the bare paper's colour: a high percentile per tile, dark and coloured tiles borrowed from around. */
function firstLight(data: Uint8ClampedArray, w: number, h: number): Float32Array[] {
  const T = 40, tw = Math.ceil(w / T), th = Math.ceil(h / T);
  const tiles: (number[] | null)[] = [];
  const tops: number[] = [];
  for (let ty = 0; ty < th; ty++)
    for (let tx = 0; tx < tw; tx++) {
      const ch: number[][] = [[], [], []];
      for (let y = ty * T; y < Math.min(h, ty * T + T); y += 2)
        for (let x = tx * T; x < Math.min(w, tx * T + T); x += 2) for (let c = 0; c < 3; c++) ch[c].push(data[(y * w + x) * 4 + c]);
      const v = ch.map((a) => a.sort((p, q) => p - q)[Math.floor(a.length * 0.85)] ?? 0);
      tiles.push(v);
      tops.push(Math.max(...v));
    }
  const paper = tops.sort((a, b) => a - b)[Math.floor(tops.length * 0.8)];
  // paper is light and nearly colourless; a shadow takes at most about half of it
  let good = tiles.map((v) => {
    const mx = Math.max(...v!), mn = Math.min(...v!);
    return mx > paper * 0.3 && (mx - mn) / mx < 0.2 ? v : null;
  });
  const around = (from: (number[] | null)[], i: number, r: number) => {
    const x = i % tw, y = (i / tw) | 0, out: number[][] = [];
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const t = x + dx >= 0 && x + dx < tw && y + dy >= 0 && y + dy < th ? from[(y + dy) * tw + x + dx] : null;
        if (t) out.push(t);
      }
    return out;
  };
  const at = (n: number[][], p: number) => [0, 1, 2].map((c) => n.map((v) => v[c]).sort((a, b) => a - b)[Math.floor((n.length - 1) * p)]);
  // a tile full of scribble is darker than the paper beside it
  good = good.map((t, i) => {
    const n = around(good, i, 1);
    if (!t || n.length < 3) return t;
    return t[1] > at(n, 0.6)[1] * 0.92 ? t : null;
  });
  for (let r = 1; good.some((t) => !t) && r < Math.max(tw, th); r++) good = good.map((t, i) => t ?? (around(good, i, r).length ? at(around(good, i, r), 0.7) : null));
  return [0, 1, 2].map((c) => {
    const out = new Float32Array(w * h);
    const v = (x: number, y: number) => good[y * tw + x]?.[c] ?? paper;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const fx = Math.max(0, Math.min(tw - 1, x / T - 0.5)), fy = Math.max(0, Math.min(th - 1, y / T - 0.5));
        const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(tw - 1, x0 + 1), y1 = Math.min(th - 1, y0 + 1), u = fx - x0, k = fy - y0;
        out[y * w + x] = (v(x0, y0) * (1 - u) + v(x1, y0) * u) * (1 - k) + (v(x0, y1) * (1 - u) + v(x1, y1) * u) * k;
      }
    return out;
  });
}

/** Each pixel as a share of the bare paper there (1 = paper), and how far below paper it is. */
function normalise(data: Uint8ClampedArray, light: Float32Array[], w: number, h: number) {
  const raw = [0, 1, 2].map((c) => Float32Array.from({ length: w * h }, (_, i) => Math.min(1, data[i * 4 + c] / Math.max(1, light[c][i]))));
  // wax and pencil leave the paper's grain showing: read a little softly, so a stroke is one stroke
  const soft = raw.map((a) => boxBlur(a, w, h, 2));
  const depth = Float32Array.from({ length: w * h }, (_, i) => 1 - Math.min(soft[0][i], soft[1][i], soft[2][i]));
  return { raw, soft, depth };
}

export interface Pens {
  /** Per pixel: index into INKS, or -1 for bare paper. */
  label: Int8Array;
  /** Per channel: the unsoftened share of paper, for each pen's own colour. */
  raw: Float32Array[];
  /** How much of the sheet is bare paper, 0..1. */
  paperShare: number;
  /** Ruled lines were found and taken away. */
  lined: boolean;
}

/**
 * The ruled lines of lined paper: long, thin, pale, parallel and evenly spaced. Returns their rows as `y = row + lean * x`,
 * or null when the sheet is not lined.
 */
function ruledLines(depth: Float32Array, w: number, h: number, faint: number): { rows: number[]; lean: number } | null {
  const thin: number[] = [];
  for (let y = 6; y < h - 6; y++)
    for (let x = 0; x < w; x += 2) {
      const i = y * w + x, d = depth[i];
      if (d > faint * 0.8 && d - Math.max(depth[i - 6 * w], depth[i + 6 * w]) > faint * 0.6) thin.push(i);
    }
  let best: { rows: number[]; lean: number; score: number } | null = null;
  for (let lean = -0.03; lean <= 0.0301; lean += 0.002) {
    const hist = new Int32Array(h + 80);
    for (const i of thin) hist[Math.round(((i / w) | 0) - lean * (i % w)) + 40]++;
    const rows: number[] = [];
    let score = 0;
    for (let y = 1; y < hist.length - 1; y++) {
      const n = hist[y - 1] + hist[y] + hist[y + 1];
      // half of every second column: the line crosses most of the page
      if (n > w * 0.25 && hist[y] >= hist[y - 1] && hist[y] >= hist[y + 1] && (!rows.length || y - 40 - rows[rows.length - 1] > 8)) rows.push(y - 40), (score += n);
    }
    if (!best || score > best.score) best = { rows, lean, score };
  }
  if (!best || best.rows.length < 5) return null;
  const gaps = best.rows.slice(1).map((r, i) => r - best!.rows[i]).sort((a, b) => a - b);
  const g = gaps[gaps.length >> 1];
  const even = gaps.filter((v) => Math.abs(v / g - Math.round(v / g)) < 0.15).length;
  return g > 14 && even > gaps.length * 0.7 ? best : null;
}

export function pens(data: Uint8ClampedArray, w: number, h: number): Pens {
  // two passes: the second takes the paper's light from the pixels the first found bare
  let light = firstLight(data, w, h);
  let n = normalise(data, light, w, h);
  const bare = Float32Array.from(n.depth, (d) => (d < 0.09 ? 1 : 0));
  const R = 24;
  const share = boxBlur(bare, w, h, R);
  light = light.map((l, c) => {
    const sum = boxBlur(Float32Array.from(bare, (b, i) => b * data[i * 4 + c]), w, h, R);
    return Float32Array.from(l, (v, i) => (share[i] > 0.12 ? sum[i] / share[i] : v));
  });
  n = normalise(data, light, w, h);
  const { raw, soft, depth } = n;

  // how grainy the bare paper is decides how faint a stroke can still be told from it
  const quiet: number[] = [];
  for (let i = 0; i < w * h; i += 11) if (depth[i] < 0.12) quiet.push(depth[i]);
  quiet.sort((a, b) => a - b);
  const mid = quiet[quiet.length >> 1] ?? 0.01, high = quiet[Math.floor(quiet.length * 0.9)] ?? 0.03;
  const strong = Math.max(0.1, Math.min(0.24, mid + 2.6 * Math.max(0.008, high - mid) + 0.03));
  const faint = strong * 0.62;

  const BLACK = INKS.indexOf('black');
  const label = new Int8Array(w * h).fill(-1);
  const weak = new Uint8Array(w * h);
  // A grey that is only as dark as what lies all round it is a shadow, not a pen: a pen's line is narrow and stands
  // out from the paper on both sides (closing takes away exactly such lines and follows a shadow's edge).
  const lum = Float32Array.from({ length: w * h }, (_, i) => (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 765);
  const smooth = boxBlur(lum, w, h, 2);
  const around = extreme(extreme(smooth, w, h, 13, 1), w, h, 13, -1);
  const stands = (i: number) => depth[i] > 0.62 || 1 - smooth[i] / Math.max(0.01, around[i]) > Math.max(0.07, strong * 0.65);
  for (let i = 0; i < w * h; i++) {
    if (depth[i] <= faint) continue;
    const v = INKS.indexOf(inkOf(soft[0][i], soft[1][i], soft[2][i]));
    if (v === BLACK && !stands(i)) continue;
    if (depth[i] > strong) label[i] = v;
    else weak[i] = 1;
  }

  const rules = ruledLines(depth, w, h, faint);
  if (rules) {
    const pale: number[] = [];
    for (const r of rules.rows) for (let x = 0; x < w; x += 9) pale.push(depth[Math.max(0, Math.min(h - 1, Math.round(r + rules.lean * x))) * w + x]);
    pale.sort((a, b) => a - b);
    const lineDepth = pale[pale.length >> 1];
    const inked = (x: number, y: number) => y >= 0 && y < h && depth[y * w + x] > faint;
    for (const r of rules.rows)
      for (let x = 0; x < w; x++) {
        const c = Math.round(r + rules.lean * x);
        // a stroke crossing the line goes on above and below it, and a much darker one lies along it: both stay
        if ((inked(x, c - 7) && inked(x, c + 7)) || (c >= 0 && c < h && depth[c * w + x] > lineDepth + 0.3)) continue;
        for (let y = Math.max(0, c - 5); y <= Math.min(h - 1, c + 5); y++) (label[y * w + x] = -1), (weak[y * w + x] = 0);
      }
  }
  // the red margin line down the side
  // (narrow: bare paper 8 px to each side; a few columns together, because the line is never quite upright)
  for (let x = 8; x < w * 0.22; x += 3) {
    const at: number[] = [];
    let red = 0;
    for (let y = 0; y < h; y++)
      for (let dx = -3; dx <= 3; dx++) {
        const i = y * w + x + dx;
        if (depth[i] > faint * 0.35 && depth[i] - Math.max(depth[i - 8], depth[i + 8]) > faint * 0.2) {
          at.push(y);
          if (soft[0][i] - soft[2][i] > 0.015) red++;
          break;
        }
      }
    // (a long straight drawn line is left alone: the margin is a little red even through a camera)
    if (at.length > h * 0.3 && red > at.length * 0.5)
      for (let y = 0; y < h; y++) {
        // (a stroke crossing it stays)
        if (x >= 9 && depth[y * w + x - 9] > faint && depth[y * w + x + 9] > faint) continue;
        for (let dx = -4; dx <= 4; dx++) if (x + dx >= 0) (label[y * w + x + dx] = -1), (weak[y * w + x + dx] = 0);
      }
  }

  // the rim of the sheet: the table's edge and the paper's own shadow are not pen
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (x < 9 || y < 9 || x >= w - 9 || y >= h - 9) (label[y * w + x] = -1), (weak[y * w + x] = 0);

  // A black stroke drawn over a colour reads as that colour, very dark: the black goes on across it for a short way.
  // (only from real black strokes, not from the dark crumbs in pressed-hard wax)
  const from: Mask = new Uint8Array(w * h);
  for (const c of components(mapMask(w * h, (i) => label[i] === BLACK), w, h, 350)) for (const i of c.px) from[i] = 1;
  for (let it = 0; it < 70; it++) {
    const next = from.slice();
    let grew = false;
    for (let i = w; i < w * h - w; i++) {
      if (from[i] || label[i] <= BLACK) continue;
      // (black felt over blue wax stays a little blue: cool, and far darker than blue alone; a warm dark is a brown)
      const r = soft[0][i], g = soft[1][i], b = soft[2][i];
      if (Math.max(r, g, b) > 0.18 && !(r < b && r <= 0.2 && g <= 0.22 && b <= 0.34)) continue;
      if (from[i - 1] || from[i + 1] || from[i - w] || from[i + w]) (next[i] = 1), (label[i] = BLACK), (grew = true);
    }
    from.set(next);
    if (!grew) break;
  }

  // A dark line has a body; the soft rim of a coloured stroke reads dark too but has none, and belongs to the colour.
  const dark: Mask = mapMask(w * h, (i) => label[i] === BLACK && depth[i] > Math.max(strong * 1.6, 0.3));
  const core: Mask = new Uint8Array(w * h);
  for (const c of components(dark, w, h, 60)) for (const i of c.px) core[i] = 1;
  const nearCore = dilate(core, w, h, 2.5);
  for (let it = 0; it < 4; it++) {
    const next = label.slice();
    for (let i = w; i < w * h - w; i++) {
      if (!(weak[i] && label[i] < 0) && !(label[i] === BLACK && !nearCore[i])) continue;
      for (const j of [i - 1, i + 1, i - w, i + w]) if (label[j] >= 0 && label[j] !== BLACK) (next[i] = label[j]), (weak[i] = 0);
    }
    label.set(next);
  }
  // what is left faint is faint pencil
  for (let i = 0; i < w * h; i++) if (weak[i] && label[i] < 0) label[i] = BLACK;
  // but what reads dark without a body right beside a colour is that colour's own rim, not a pen
  const nearColour = dilate(mapMask(w * h, (i) => label[i] > BLACK), w, h, 4);
  for (let i = 0; i < w * h; i++) if (label[i] === BLACK && !nearCore[i] && nearColour[i]) label[i] = -1;

  // majority of the 3 x 3 neighbourhood: single stray pixels of another pen disappear
  const out = label.slice();
  const count = new Int8Array(INKS.length);
  const near = [-w - 1, -w, -w + 1, -1, 0, 1, w - 1, w, w + 1];
  for (let i = w + 1; i < w * h - w - 1; i++) {
    const own = label[i];
    if (own < 0 || (label[i - 1] === own && label[i + 1] === own && label[i - w] === own && label[i + w] === own)) continue;
    count.fill(0);
    let best = own;
    for (let k = 0; k < 9; k++) {
      const v = label[i + near[k]];
      if (v >= 0) count[v]++;
    }
    for (let k = 0; k < INKS.length; k++) if (count[k] > count[best]) best = k;
    out[i] = best;
  }
  oneCrayon(out, w, h);
  pressedTwice(out, w, h);

  let empty = 0;
  for (let i = 0; i < w * h; i++) if (out[i] < 0) empty++;
  return { label: out, raw, paperShare: empty / (w * h), lined: !!rules };
}

/**
 * One colour pressed over another (a red apple on green leaves) is nearly black where the strokes cross. A small dark
 * patch with colour, not paper, all round it is that crossing: it takes the colour beside it.
 */
function pressedTwice(label: Int8Array, w: number, h: number): void {
  const BLACK = INKS.indexOf('black');
  for (const c of components(mapMask(w * h, (i) => label[i] === BLACK), w, h)) {
    if (c.px.length > 600) continue;
    const near = new Int32Array(INKS.length);
    let all = 0, coloured = 0;
    for (const i of c.px)
      for (const j of [i - 3, i + 3, i - 3 * w, i + 3 * w]) {
        const v = label[j] ?? -1;
        if (v === BLACK) continue;
        all++;
        if (v >= 0) coloured++, near[v]++;
      }
    if (!all || coloured < all * 0.45) continue;
    const to = near.indexOf(Math.max(...near));
    for (const i of c.px) label[i] = to;
  }
}

/** Pressed hard and pressed lightly, one pen reads as two neighbouring colours: where they are woven together, they are one. */
function oneCrayon(label: Int8Array, w: number, h: number): void {
  // never the dark pen with a colour: an outline that is coloured in must stay an outline
  const pairs: [Ink, Ink][] = [['red', 'pink'], ['orange', 'yellow'], ['brown', 'red'], ['brown', 'orange'], ['brown', 'pink']];
  for (const [a, b] of pairs) {
    let ia: number = INKS.indexOf(a), ib: number = INKS.indexOf(b);
    let na = 0, nb = 0;
    for (const v of label) (v === ia && na++, v === ib && nb++);
    if (!na || !nb) continue;
    if (na < nb) [ia, ib] = [ib, ia];
    // the rarer pen's patches that lie against the commoner one, then the commoner's small flecks inside the rarer
    for (const [from, to, thinOnly] of [[ib, ia, 0], [ia, ib, 1]]) {
      const near = dilate(mapMask(w * h, (i) => label[i] === to), w, h, 4);
      for (const c of components(mapMask(w * h, (i) => label[i] === from), w, h)) {
        let n = 0, body = 0;
        for (const i of c.px) {
          n += near[i];
          if (label[i - 3] === from && label[i + 3] === from && label[i - 3 * w] === from && label[i + 3 * w] === from) body++;
        }
        // (the second way round only for thin rims and flecks: a whole shape never changes its colour)
        if (n > c.px.length * 0.6 && (!thinOnly || body < c.px.length * 0.12)) for (const i of c.px) label[i] = to;
      }
    }
  }
}
