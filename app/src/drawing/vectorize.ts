/**
 * EXPERIMENT (drawing becomes paper): a photo of a child's drawing -> the things it is made of. Pure (pixels in,
 * outlines out; no AI, no downloads). The outlines are the child's own: nothing is straightened, rounded or counted.
 *
 * Steps: find the sheet, divide out its own uneven light, sort ink pixels by colour, close small gaps per colour, then
 * per connected stroke group decide: dot, filled scribble, closed shape (with its faces) and the thin lines that stick
 * out of it.
 */
import { components, dilate, dist2, erode, fillHoles, maskOf, paths, skeleton, type Mask } from './morph';
import { traceMask } from '../fonts/geom';

export type Pt = [number, number];
export const INKS = ['black', 'grey', 'red', 'orange', 'brown', 'yellow', 'green', 'blue', 'purple', 'pink'] as const;
export type Ink = (typeof INKS)[number];

export interface Item {
  kind: 'fill' | 'line' | 'dot';
  ink: Ink;
  /** The child's own colour, as paper. */
  color: string;
  /** Closed outline (fill, dot) or open path (line), work px. */
  pts: Pt[];
  /** Pen width, work px. */
  width: number;
  /** A fill that was scribbled in rather than drawn around. */
  scribble?: boolean;
  area: number;
  /** Items of one stroke group share this. */
  group: number;
}

export interface Drawing {
  w: number;
  h: number;
  /** The sheet in the photo, work px. */
  sheet: { x0: number; y0: number; x1: number; y1: number };
  items: Item[];
}

/** The largest connected bright, colourless area, holes filled: the sheet of paper. */
function findSheet(data: Uint8ClampedArray, w: number, h: number): Mask {
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    m[i] = mx > 110 && (mx - mn) / mx < 0.17 ? 1 : 0;
  }
  const big = components(m, w, h, 1000).sort((a, b) => b.px.length - a.px.length)[0];
  if (!big) return new Uint8Array(w * h).fill(1);
  return erode(fillHoles(maskOf(big, w * h), w, h), w, h, 5);
}

/** The colour the bare paper would have at every pixel: a high percentile per tile, smoothed, interpolated. */
function paperLight(data: Uint8ClampedArray, sheet: Mask, w: number, h: number): (x: number, y: number) => number[] {
  const T = 48, tw = Math.ceil(w / T), th = Math.ceil(h / T);
  let tiles: (number[] | null)[] = [];
  for (let ty = 0; ty < th; ty++)
    for (let tx = 0; tx < tw; tx++) {
      const ch: number[][] = [[], [], []];
      for (let y = ty * T; y < Math.min(h, ty * T + T); y += 2)
        for (let x = tx * T; x < Math.min(w, tx * T + T); x += 2)
          if (sheet[y * w + x]) for (let c = 0; c < 3; c++) ch[c].push(data[(y * w + x) * 4 + c]);
      tiles.push(ch[0].length < 40 ? null : ch.map((v) => v.sort((a, b) => a - b)[Math.floor(v.length * 0.85)]));
    }
  const around = (i: number) => {
    const x = i % tw, y = (i / tw) | 0, r: number[][] = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const t = x + dx >= 0 && x + dx < tw && y + dy >= 0 && y + dy < th ? tiles[(y + dy) * tw + x + dx] : null;
        if (t) r.push(t);
      }
    return r;
  };
  // a tile full of scribble is darker than the paper: borrow from the neighbours
  tiles = tiles.map((t, i) => {
    const n = around(i);
    if (!n.length) return t;
    const med = [0, 1, 2].map((c) => n.map((v) => v[c]).sort((a, b) => a - b)[Math.floor(n.length * 0.6)]);
    return t && t[1] > med[1] * 0.93 ? t : med;
  });
  const smooth = tiles.map((_, i) => {
    const n = around(i);
    return n.length ? [0, 1, 2].map((c) => n.reduce((s, v) => s + v[c], 0) / n.length) : [235, 235, 235];
  });
  return (x, y) => {
    const fx = Math.max(0, Math.min(tw - 1, x / T - 0.5)), fy = Math.max(0, Math.min(th - 1, y / T - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(tw - 1, x0 + 1), y1 = Math.min(th - 1, y0 + 1);
    const u = fx - x0, v = fy - y0;
    return [0, 1, 2].map(
      (c) => (smooth[y0 * tw + x0][c] * (1 - u) + smooth[y0 * tw + x1][c] * u) * (1 - v) + (smooth[y1 * tw + x0][c] * (1 - u) + smooth[y1 * tw + x1][c] * u) * v,
    );
  };
}

/** Which pen a paper-normalised colour (0..1) is. */
export function inkOf(r: number, g: number, b: number): Ink {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const s = mx ? d / mx : 0;
  if (s < 0.24 || d < 0.06) return mx < 0.48 ? 'black' : 'grey';
  let hue = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hue *= 60;
  if (hue < 14 || hue >= 348) return mx > 0.88 && s < 0.55 ? 'pink' : 'red';
  if (hue < 40) return mx < 0.68 ? 'brown' : 'orange';
  if (hue < 68) return mx < 0.6 ? 'brown' : 'yellow';
  if (hue < 172) return 'green';
  if (hue < 252) return 'blue';
  if (hue < 300) return 'purple';
  return 'pink';
}

const hex = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

/** Ink pixels sorted by pen. Weak pixels (soft stroke edges, thin crayon) take the pen of the strong ink beside them. */
function separate(data: Uint8ClampedArray, sheet: Mask, w: number, h: number) {
  const light = paperLight(data, sheet, w, h);
  const label = new Int8Array(w * h).fill(-1);
  const weak = new Uint8Array(w * h);
  const sharp = new Float32Array(w * h * 3).fill(1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!sheet[i]) continue;
      const bg = light(x, y);
      for (let c = 0; c < 3; c++) sharp[i * 3 + c] = Math.min(1, data[i * 4 + c] / Math.max(1, bg[c]));
    }
  // wax and pencil leave the paper's grain showing: read a little softly, so a stroke is one stroke
  const norm = sharp.slice();
  for (let y = 2; y < h - 2; y++)
    for (let x = 2; x < w - 2; x++)
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) sum += sharp[((y + dy) * w + x + dx) * 3 + c];
        norm[(y * w + x) * 3 + c] = sum / 25;
      }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!sheet[i]) continue;
      const n = [norm[i * 3], norm[i * 3 + 1], norm[i * 3 + 2]];
      const depth = 1 - Math.min(...n);
      if (depth > 0.26) label[i] = INKS.indexOf(inkOf(n[0], n[1], n[2]));
      else if (depth > 0.13) weak[i] = 1;
    }
  // soft edges of a coloured or black pen read as grey: give them to the pen next door
  const grey = INKS.indexOf('grey');
  for (let it = 0; it < 4; it++) {
    const next = label.slice();
    for (let i = w; i < w * h - w; i++) {
      if (!(weak[i] && label[i] < 0) && label[i] !== grey) continue;
      for (const j of [i - 1, i + 1, i - w, i + w]) if (label[j] >= 0 && label[j] !== grey) (next[i] = label[j]), (weak[i] = 0);
    }
    label.set(next);
  }
  for (let i = 0; i < w * h; i++) if (weak[i] && label[i] < 0) label[i] = grey;
  // majority of the 3 x 3 neighbourhood: single stray pixels of another pen disappear
  const out = label.slice();
  const count = new Int8Array(INKS.length);
  for (let i = w + 1; i < w * h - w - 1; i++) {
    if (label[i] < 0) continue;
    count.fill(0);
    let best = label[i];
    for (const j of [i - w - 1, i - w, i - w + 1, i - 1, i, i + 1, i + w - 1, i + w, i + w + 1]) if (label[j] >= 0) count[label[j]]++;
    for (let k = 0; k < INKS.length; k++) if (count[k] > count[best]) best = k;
    out[i] = best;
  }
  oneCrayon(out, w, h);
  return { label: out, sharp };
}

/** Pressed hard and pressed lightly, one pen reads as two neighbouring colours: where they are woven together, they are one. */
function oneCrayon(label: Int8Array, w: number, h: number): void {
  const pairs: [Ink, Ink][] = [['red', 'pink'], ['orange', 'yellow'], ['black', 'grey'], ['brown', 'red'], ['brown', 'orange'], ['brown', 'pink'], ['black', 'brown'], ['black', 'green'], ['black', 'blue']];
  for (const [a, b] of pairs) {
    let ia: number = INKS.indexOf(a), ib: number = INKS.indexOf(b);
    let na = 0, nb = 0;
    for (const v of label) (v === ia && na++, v === ib && nb++);
    if (!na || !nb) continue;
    if (na < nb) [ia, ib] = [ib, ia];
    const near = dilate(Uint8Array.from(label, (v) => (v === ia ? 1 : 0)), w, h, 4);
    for (const c of components(Uint8Array.from(label, (v) => (v === ib ? 1 : 0)), w, h)) {
      let n = 0;
      for (const i of c.px) n += near[i];
      if (n > c.px.length * 0.6) for (const i of c.px) label[i] = ia;
    }
  }
}

const ringOf = (m: Mask, w: number, h: number): Pt[] => {
  const data = Uint8Array.from(m, (v) => (v ? 255 : 0));
  const rings = traceMask({ width: w, height: h, data }, 127.5, 0.8) as Pt[][];
  const area = (r: Pt[]) => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0)) / 2;
  return rings.sort((a, b) => area(b) - area(a))[0] ?? [];
};

const count = (m: Mask) => m.reduce((s, v) => s + v, 0);

/** Every third skeleton pixel, lightly averaged: the pixel stairs go, the hand's wobble stays. */
function easePath(p: Pt[]): Pt[] {
  const s = p.map((_, i) => {
    const k = Math.min(3, i, p.length - 1 - i);
    let x = 0, y = 0;
    for (let j = -k; j <= k; j++) (x += p[i + j][0]), (y += p[i + j][1]);
    return [x / (2 * k + 1), y / (2 * k + 1)] as Pt;
  });
  return s.filter((_, i) => i % 4 === 0 || i === s.length - 1);
}

export function vectorize(data: Uint8ClampedArray, W: number, H: number): Drawing {
  const sheet = findSheet(data, W, H);
  const sheetBox = components(sheet, W, H, 1000).sort((a, b) => b.px.length - a.px.length)[0] ?? { x0: 0, y0: 0, x1: W - 1, y1: H - 1 };
  const { label, sharp } = separate(data, sheet, W, H);
  const items: Item[] = [];
  let group = 0;

  for (let ink = 0; ink < INKS.length; ink++) {
    const raw = Uint8Array.from(label, (v) => (v === ink ? 1 : 0));
    const inkPx = count(raw);
    if (inkPx < 40) continue;
    // pen width from the ridge of the distance transform
    const inside = dist2(Uint8Array.from(raw, (v) => (v ? 0 : 1)), W, H);
    const ridge: number[] = [];
    for (let i = W; i < raw.length - W; i++)
      if (raw[i] && inside[i] >= inside[i - 1] && inside[i] >= inside[i + 1] && inside[i] >= inside[i - W] && inside[i] >= inside[i + W]) ridge.push(Math.sqrt(inside[i]));
    ridge.sort((a, b) => a - b);
    const width = Math.max(3, Math.min(22, 2 * (ridge[Math.floor(ridge.length * 0.6)] ?? 2)));
    const rc = Math.max(6, Math.min(15, width));
    const closed = erode(dilate(raw, W, H, rc), W, H, rc);
    for (let i = 0; i < raw.length; i++) closed[i] |= raw[i];

    for (const comp of components(closed, W, H, 30)) {
      // work in the component's own box (with room for the morphology)
      const pad = 24;
      const x0 = comp.x0 - pad, y0 = comp.y0 - pad, w = comp.x1 - comp.x0 + 1 + 2 * pad, h = comp.y1 - comp.y0 + 1 + 2 * pad;
      const own = new Uint8Array(w * h), pen = new Uint8Array(w * h);
      const sum = [0, 0, 0];
      let n = 0;
      for (const i of comp.px) {
        const x = i % W, y = (i / W) | 0, j = (y - y0) * w + (x - x0);
        own[j] = 1;
        if (raw[i]) {
          pen[j] = 1;
          if (1 - Math.min(sharp[i * 3], sharp[i * 3 + 1], sharp[i * 3 + 2]) > 0.45) {
            for (let c = 0; c < 3; c++) sum[c] += sharp[i * 3 + c];
            n++;
          }
        }
      }
      if (count(pen) < 30) continue;
      const mean = n ? sum.map((v) => v / n) : [0.5, 0.5, 0.5];
      const color = hex(mean.map((v) => v * 236 + 6));
      const toWork = (p: Pt): Pt => [p[0] + x0, p[1] + y0];
      const g = group++;
      const add = (kind: Item['kind'], pts: Pt[], area: number, scribble?: boolean) => {
        if (pts.length >= (kind === 'line' ? 2 : 3)) items.push({ kind, ink: INKS[ink], color, pts: pts.map(toWork), width, area, group: g, ...(scribble ? { scribble } : {}) });
      };
      const filled = fillHoles(own, w, h);
      const fa = count(filled);
      const bw = comp.x1 - comp.x0 + 1, bh = comp.y1 - comp.y0 + 1;
      if (Math.max(bw, bh) < Math.max(3.6 * width, 34) && fa / (bw * bh) > 0.5 && Math.min(bw, bh) / Math.max(bw, bh) > 0.55) {
        add('dot', ringOf(filled, w, h), fa);
        continue;
      }
      // scribbled in: the inside is mostly pen
      const inner = erode(filled, w, h, width * 1.3);
      let ia = 0, ip = 0;
      for (let i = 0; i < inner.length; i++) if (inner[i]) (ia++, (ip += pen[i]));
      if (ia > 4 * width * width && ip / ia > 0.5) {
        add('fill', ringOf(filled, w, h), fa, true);
        continue;
      }
      const ro = width * 0.75 + 3;
      const body = dilate(erode(filled, w, h, ro), w, h, ro);
      for (let i = 0; i < body.length; i++) body[i] &= filled[i];
      // only large patches are paper: where strokes crowd (the root of a hand's fingers) they stay strokes
      for (const c of components(body, w, h)) if (c.px.length <= 22 * width * width) for (const i of c.px) body[i] = 0;
      const hasBody = count(body) > 0;
      // what sticks out of the body: long and thin is a line of its own, short is part of the outline
      const near = dilate(body, w, h, 1.5);
      const rest = Uint8Array.from(filled, (v, i) => (v && !near[i] ? 1 : 0));
      const min = hasBody ? Math.max(14, 2.6 * width) : Math.max(8, 1.2 * width);
      // strings follow the pen itself, not the closed gaps: two strokes that nearly touch stay two
      const rm = hasBody ? dilate(rest, w, h, 1.5) : rest.slice();
      const ink2 = dilate(pen, w, h, 1.5);
      for (let i = 0; i < rm.length; i++) rm[i] &= filled[i] & ink2[i];
      const lines: Pt[][] = paths(skeleton(rm, w, h), w, h, min);
      if (hasBody) {
        // too short to be a line of its own: it stays part of the outline
        const used = new Uint8Array(w * h);
        for (const l of lines) for (const [x, y] of l) used[y * w + x] = 1;
        const reach = dilate(used, w, h, width);
        for (const r of components(rest, w, h, 4)) if (!r.px.some((i) => reach[i])) for (const i of r.px) body[i] = 1;
      }
      for (const l of lines) add('line', easePath(l), l.length * width);
      if (!hasBody) continue;
      // a closed outline with several rooms (house and roof, window panes): one piece of paper per room
      const holes = components(Uint8Array.from(filled, (v, i) => (v && !own[i] ? 1 : 0)), w, h, Math.max(120, 3 * width * width));
      const sheetArea = (sheetBox.x1 - sheetBox.x0) * (sheetBox.y1 - sheetBox.y0);
      if (holes.length >= 2 && fa < sheetArea * 0.04) {
        add('fill', ringOf(body, w, h), count(body));
        const pale = hex(mean.map((v) => (v * 0.45 + 0.55) * 240));
        for (const hole of holes) {
          add('fill', ringOf(dilate(maskOf(hole, w * h), w, h, 2), w, h), hole.px.length);
          items[items.length - 1].color = pale;
        }
      } else if (holes.length >= 2) {
        const far = holes.map((hole) => dist2(maskOf(hole, w * h), w, h));
        const near = new Float64Array(w * h).fill(1e12);
        for (const f of far) for (let i = 0; i < near.length; i++) near[i] = Math.min(near[i], Math.sqrt(f[i]));
        holes.forEach((_, k) => {
          const face = Uint8Array.from(filled, (v, i) => {
            const dk = Math.sqrt(far[k][i]);
            return v && dk <= near[i] + width * 0.8 && dk <= width * 2 ? 1 : 0;
          });
          add('fill', ringOf(face, w, h), count(face));
        });
      } else add('fill', ringOf(body, w, h), count(body));
    }
  }
  return { w: W, h: H, sheet: { x0: sheetBox.x0, y0: sheetBox.y0, x1: sheetBox.x1, y1: sheetBox.y1 }, items: order(joinCrossed(items)) };
}

/**
 * A stroke drawn across another colour comes out in two halves (the crossing reads as the other pen). Two line ends of
 * one pen that are near and carry straight on into each other are one stroke again.
 */
function joinCrossed(items: Item[]): Item[] {
  const lines = items.filter((i) => i.kind === 'line');
  const dir = (a: Pt, b: Pt): Pt => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  for (let again = true; again; ) {
    again = false;
    for (const a of lines) {
      for (const b of lines) {
        if (a === b || a.ink !== b.ink || !a.pts.length || !b.pts.length) continue;
        for (const [ra, rb] of [[false, false], [false, true], [true, false], [true, true]]) {
          const p = ra ? [...a.pts].reverse() : a.pts, q = rb ? [...b.pts].reverse() : b.pts;
          const end = p[p.length - 1], start = q[0];
          const gap = Math.hypot(start[0] - end[0], start[1] - end[1]);
          if (gap > 3.2 * a.width) continue;
          const u = dir(p[Math.max(0, p.length - 4)], end), v = dir(start, q[Math.min(3, q.length - 1)]), j = gap > 3 ? dir(end, start) : u;
          if (u[0] * v[0] + u[1] * v[1] < 0.8 || u[0] * j[0] + u[1] * j[1] < 0.8) continue;
          a.pts = [...p, ...q];
          a.area += b.area;
          b.pts = [];
          again = true;
          break;
        }
      }
    }
  }
  return items.filter((i) => i.pts.length);
}

export function inside(p: Pt, ring: Pt[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if (ay > p[1] !== by > p[1] && p[0] < ((bx - ax) * (p[1] - ay)) / (by - ay) + ax) c = !c;
  }
  return c;
}

/** The fills an item lies inside (mostly): the more of them, the higher it is glued. */
export function containers(it: Item, items: Item[]): Item[] {
  return items.filter((o) => {
    if (o === it || o.kind !== 'fill' || o.group === it.group || o.area <= it.area) return false;
    const step = Math.max(1, Math.floor(it.pts.length / 16));
    let n = 0, hit = 0;
    for (let i = 0; i < it.pts.length; i += step) (n++, inside(it.pts[i], o.pts) && hit++);
    return hit / n > 0.6;
  });
}

/** Bottom to top: by nesting, then large before small; a shape's own lines go under it, dots on top. */
function order(items: Item[]): Item[] {
  const depth = new Map(items.map((i) => [i, containers(i, items).length]));
  const groupArea = new Map<number, number>();
  for (const i of items) groupArea.set(i.group, Math.max(groupArea.get(i.group) ?? 0, i.area));
  const rank = { line: 0, fill: 1, dot: 2 };
  return [...items].sort((a, b) => depth.get(a)! - depth.get(b)! || groupArea.get(b.group)! - groupArea.get(a.group)! || a.group - b.group || rank[a.kind] - rank[b.kind] || b.area - a.area);
}
