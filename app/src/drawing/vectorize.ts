/**
 * A photo of a drawing -> the things it is made of. Pure (pixels in, outlines out; no AI, no downloads, no network).
 * The outlines are the drawer's own: nothing is straightened, rounded or counted.
 *
 * Steps: the sheet (sheet.ts), the pens (ink.ts), then per pen and connected stroke group: a dot, a scribbled-in
 * patch, an outline with rooms (each room a piece of paper, the outline a strip), or a shape and the thin lines that
 * stick out of it.
 */
import { components, dilate, dist2, erode, fillHoles, mapMask, maskOf, paths, skeleton, type Mask } from './morph';
import { INKS, pens, type Ink } from './ink';
import { findSheet } from './sheet';
import { traceMask } from '../fonts/geom';

export type Pt = [number, number];
export type { Ink };

export interface Item {
  kind: 'fill' | 'line' | 'dot';
  /** 'white': a shape that was outlined and left uncoloured. */
  ink: Ink | 'white';
  /** The drawer's own colour, as paper. */
  color: string;
  /** Closed outline (fill, dot) or open path (line), sheet px. */
  pts: Pt[];
  /** Pen width, sheet px. */
  width: number;
  area: number;
  /** Items of one stroke group share this. */
  group: number;
  /** A line in the dark pen (pencil or black): the person may leave these out. */
  pen?: boolean;
  /** Only used when shapes are filled, or only when they are left as their lines; unset: either way. */
  only?: 'filled' | 'lines';
  /** Height in the pile: 0 lines under shapes, 1 shapes, 2 lines on top. */
  z: number;
}

export interface Drawing {
  /** The flat sheet, px. */
  w: number;
  h: number;
  items: Item[];
  /** Marks too small to cut. */
  dropped: number;
}

export type ReadResult =
  | { ok: true; drawing: Drawing }
  /** `empty`: a page with next to nothing on it. `notDrawing`: a photograph, or something far too busy to cut. */
  | { ok: false; why: 'empty' | 'notDrawing' };

/** The most pieces a drawing is cut into; the smallest beyond it are left out. */
export const MAX_PIECES = 80;
/** More things than this and it is not a drawing. */
const TOO_BUSY = 240;
/** The longest side the reading works at, px. */
export const READ_PX = 1100;

const hex = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const WHITE = '#f4f0e6';

const ringOf = (m: Mask, w: number, h: number): Pt[] => {
  const data = Uint8Array.from(m).map((v) => v * 255);
  const rings = traceMask({ width: w, height: h, data }, 127.5, 0.8) as Pt[][];
  const area = (r: Pt[]) => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0)) / 2;
  return rings.sort((a, b) => area(b) - area(a))[0] ?? [];
};

const count = (m: Mask) => m.reduce((s, v) => s + v, 0);

/** Every third skeleton pixel, lightly averaged: the pixel stairs go, the hand's wobble stays. */
function easePath(p: Pt[]): Pt[] {
  const s = p.map((_, i) => {
    const k = Math.min(5, i, p.length - 1 - i);
    let x = 0, y = 0;
    for (let j = -k; j <= k; j++) (x += p[i + j][0]), (y += p[i + j][1]);
    return [x / (2 * k + 1), y / (2 * k + 1)] as Pt;
  });
  return s.filter((_, i) => i % 4 === 0 || i === s.length - 1);
}

export function vectorize(data: Uint8ClampedArray, W: number, H: number): ReadResult {
  const sheet = findSheet(data, W, H);
  const { w: SW, h: SH } = sheet;
  const { label, raw: share, paperShare } = pens(sheet.data, SW, SH);
  // a drawing is mostly paper
  if (paperShare < 0.42) return { ok: false, why: 'notDrawing' };

  const items: Item[] = [];
  let group = 0;
  let dropped = 0;
  const depthAt = (i: number) => 1 - Math.min(share[0][i], share[1][i], share[2][i]);
  /** The pen's own colour, from where it was pressed hardest. */
  const colourOf = (px: number[]): number[] => {
    const d = px.map(depthAt).sort((a, b) => a - b);
    const cut = d[Math.floor(d.length * 0.55)] ?? 0;
    const sum = [0, 0, 0];
    let n = 0;
    for (const i of px)
      if (depthAt(i) >= cut) {
        for (let c = 0; c < 3; c++) sum[c] += share[c][i];
        n++;
      }
    return n ? sum.map((v) => v / n) : [0.5, 0.5, 0.5];
  };
  const paint = (ink: Ink, mean: number[]) => {
    if (ink === 'black') return '#34323a';
    // a light crayon is still that colour: deepen it toward what a sheet of coloured paper would be
    const mx = Math.max(...mean), low = Math.min(...mean);
    const deepen = low > 0.3 ? 1.3 : 1;
    return hex(mean.map((v) => (mx - (mx - v) * deepen) * 236 + 6));
  };

  // where the dark pen lies, and a few px round it: the soft edge between it and a colour reads as a dark colour of its own
  let byDark: Mask | null = null;
  const hugsDark = (px: number[]) => {
    byDark ??= dilate(mapMask(label.length, (i) => label[i] === 0), SW, SH, 5);
    return px.reduce((s, i) => s + byDark![i], 0) > px.length * 0.75;
  };

  // the dark pen first (it is first in INKS): what it outlines takes the colour inside it
  for (let ink = 0; ink < INKS.length; ink++) {
    const raw = mapMask(label.length, (i) => label[i] === ink);
    if (count(raw) < 60) continue;
    const dark = INKS[ink] === 'black';
    // pen width from the ridge of the distance transform
    const inside = dist2(mapMask(raw.length, (i) => !raw[i]), SW, SH);
    const ridge: number[] = [];
    for (let i = SW; i < raw.length - SW; i++)
      if (raw[i] && inside[i] >= inside[i - 1] && inside[i] >= inside[i + 1] && inside[i] >= inside[i - SW] && inside[i] >= inside[i + SW]) ridge.push(Math.sqrt(inside[i]));
    ridge.sort((a, b) => a - b);
    const inkWidth = Math.max(3, Math.min(22, 2 * (ridge[Math.floor(ridge.length * 0.6)] ?? 2)));
    const rc = Math.max(6, Math.min(15, inkWidth));
    const closed = erode(dilate(raw, SW, SH, rc), SW, SH, rc);
    for (let i = 0; i < raw.length; i++) closed[i] |= raw[i];

    for (const comp of components(closed, SW, SH, 30)) {
      // work in the component's own box (with room for the morphology)
      const pad = 24;
      const x0 = comp.x0 - pad, y0 = comp.y0 - pad, w = comp.x1 - comp.x0 + 1 + 2 * pad, h = comp.y1 - comp.y0 + 1 + 2 * pad;
      const own = new Uint8Array(w * h), pen = new Uint8Array(w * h);
      const mine: number[] = [];
      for (const i of comp.px) {
        const x = i % SW, y = (i / SW) | 0, j = (y - y0) * w + (x - x0);
        own[j] = 1;
        if (raw[i]) (pen[j] = 1), mine.push(i);
      }
      const bw = comp.x1 - comp.x0 + 1, bh = comp.y1 - comp.y0 + 1;
      // a speck: a crumb, a fold, dust on the lens
      if (mine.length < 70 || Math.max(bw, bh) < 14) {
        dropped++;
        continue;
      }
      // that edge, filled like an outline, would cut the whole shape inside the line a second time, in dark paper
      // (seen 24 Dec: a yellow sun with a thick black outline came out as one dark grey piece)
      if (!dark && hugsDark(mine)) continue;
      const mean = colourOf(mine);
      // too dark to be any colour of paper: a black pen read through warm light
      const nearBlack = !dark && Math.max(...mean) < 0.2 && Math.max(...mean) - Math.min(...mean) < 0.07;
      const penInk: Ink = nearBlack ? 'black' : INKS[ink];
      const color = paint(penInk, mean);
      const atEdge = comp.x0 < 16 || comp.y0 < 16 || comp.x1 >= SW - 16 || comp.y1 >= SH - 16;
      if (dark) {
        const depths = mine.map(depthAt).sort((a, b) => a - b);
        const typical = depths[depths.length >> 1];
        // a faint grey crumb (a crease, a shadow's corner), or a soft dark line along the sheet's edge (a folded corner)
        if ((Math.max(bw, bh) < 55 && typical < 0.36) || (atEdge && typical < 0.5)) {
          dropped++;
          continue;
        }
      }
      // the thumb that holds the sheet: a solid, skin-coloured thing coming in over the edge
      if (atEdge && ['red', 'orange', 'brown', 'pink'].includes(INKS[ink]) && comp.px.length > SW * SH * 0.004 && mine.length > comp.px.length * 0.75) {
        const [r, g, b] = mean;
        if (r > 0.4 && r > g && g > b * 0.95 && (r - b) / r > 0.15 && (r - b) / r < 0.62) continue;
      }
      // (a sliver: thinner than any pen)
      if (mine.length < 7 * Math.max(bw, bh) && Math.max(bw, bh) < 70 && Math.min(bw, bh) < 9) {
        dropped++;
        continue;
      }
      // this group's own pen width: one crayon draws the grass and the sun, but not with the same pressure or tip
      const own_ = mine.filter((i) => inside[i] >= inside[i - 1] && inside[i] >= inside[i + 1] && inside[i] >= inside[i - SW] && inside[i] >= inside[i + SW]).map((i) => Math.sqrt(inside[i])).sort((a, b) => a - b);
      const width = Math.max(3, Math.min(22, 2 * (own_[Math.floor(own_.length * 0.6)] ?? inkWidth / 2)));
      const toSheet = (p: Pt): Pt => [p[0] + x0, p[1] + y0];
      const g = group++;
      const add = (kind: Item['kind'], pts: Pt[], area: number, z = 1, over: Partial<Item> = {}) => {
        if (pts.length >= (kind === 'line' ? 2 : 3)) items.push({ kind, ink: penInk, color, pts: pts.map(toSheet), width, area, group: g, z, ...over });
      };
      const filled = fillHoles(own, w, h);
      const fa = count(filled);
      if (Math.max(bw, bh) < Math.max(3.6 * width, 34) && fa / (bw * bh) > 0.5 && Math.min(bw, bh) / Math.max(bw, bh) > 0.55) {
        add('dot', ringOf(filled, w, h), fa);
        continue;
      }
      // a small solid blob (a hub, an eye gone over and over) is one piece, pinholes and all
      if (fa < 100 * width * width && count(pen) > fa * 0.75 && fa > bw * bh * 0.45 && Math.min(bw, bh) > Math.max(bw, bh) * 0.4) {
        add('fill', ringOf(filled, w, h), fa);
        continue;
      }
      // scribbled in: the inside is mostly pen
      const inner = erode(filled, w, h, width * 1.3);
      let ia = 0, ip = 0;
      for (let i = 0; i < inner.length; i++) if (inner[i]) (ia++, (ip += pen[i]));
      if (ia > 4 * width * width && ip / ia > 0.5) {
        add('fill', ringOf(filled, w, h), fa);
        continue;
      }
      // rooms: closed-off areas inside the outline, and how much of each another pen has coloured
      const rooms = components(mapMask(w * h, (i) => filled[i] && !own[i]), w, h, Math.max(150, 3 * width * width)).map((room) => {
        const colours = new Map<number, number[]>();
        for (const j of room.px) {
          const i = (((j / w) | 0) + y0) * SW + ((j % w) + x0);
          const v = label[i];
          if (v > 0 && v !== ink) (colours.get(v) ?? colours.set(v, []).get(v)!).push(i);
        }
        const top = [...colours.entries()].sort((a, b) => b[1].length - a[1].length)[0];
        // wax leaves gaps between its strokes: measure the area it reaches, not the pixels it covers
        let reach = 0;
        if (top) {
          const m = new Uint8Array(w * h);
          for (const i of top[1]) m[(((i / SW) | 0) - y0) * w + ((i % SW) - x0)] = 1;
          const covered = erode(dilate(m, w, h, 10), w, h, 10);
          for (const j of room.px) reach += covered[j] | m[j];
        }
        return { room, share: reach / room.px.length, top };
      });
      // an outline: dark, or coloured in with another pen
      const roomArea = rooms.reduce((s, r) => s + r.room.px.length, 0);
      // (rooms only when they are worth calling rooms; else it is a tangle of lines)
      if (roomArea > count(own) * 0.25 && (dark || rooms.some((r) => r.share > 0.3 && r.room.px.length > 25 * width * width))) {
        for (const r of rooms) {
          const m = dilate(maskOf(r.room, w * h), w, h, width / 2 + 1);
          const ring = ringOf(m, w, h);
          if (r.share > 0.75 && r.top) {
            add('fill', ring, r.room.px.length, 1, { ink: INKS[r.top[0]], color: paint(INKS[r.top[0]], colourOf(r.top[1])) });
            // that colour is now paper: it is not cut a second time
            const reach = dilate(m, w, h, 9);
            for (let j = 0; j < reach.length; j++)
              if (reach[j]) {
                const i = (((j / w) | 0) + y0) * SW + ((j % w) + x0);
                if (i >= 0 && i < label.length && label[i] === r.top[0]) label[i] = -1;
              }
          } else add('fill', ring, r.room.px.length, 1, { ink: 'white', color: WHITE, only: 'filled' });
        }
        for (const l of whole(paths(skeleton(dilate(pen, w, h, 1.5), w, h), w, h, Math.max(9, width)))) add('line', easePath(l), l.length * width, 2, { pen: dark });
        // what is much thicker than the line (a hub or an eye that touches it) is a piece of its own, on top
        const thick = width * 0.9 + 2;
        for (const blob of components(dilate(erode(pen, w, h, thick), w, h, thick), w, h, Math.ceil(4 * width * width))) add('dot', ringOf(maskOf(blob, w * h), w, h), blob.px.length);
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
      const rest = mapMask(w * h, (i) => filled[i] && !near[i]);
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
      // an outline, not a patch: it can be a filled shape, or stay its lines
      let covered = 0;
      for (let i = 0; i < body.length; i++) covered += body[i] & pen[i];
      // (the gaps left in colouring-in are slivers, the inside of an outline is one large room or a few)
      const outlined = hasBody && covered < count(body) * 0.55 && roomArea > count(body) * 0.5;
      const only = outlined ? ('filled' as const) : undefined;
      // (the dark pen always lies on top; a colour that sticks out from under its own shape starts under it)
      for (const l of hasBody ? lines : whole(lines)) add('line', easePath(l), l.length * width, hasBody && !dark ? 0 : 2, { pen: dark, only });
      if (outlined)
        for (const l of whole(paths(skeleton(dilate(pen, w, h, 1.5), w, h), w, h, Math.max(9, width)))) add('line', easePath(l), l.length * width, 2, { pen: dark, only: 'lines' });
      if (!hasBody) continue;
      // a shape drawn in colour with several rooms (house and roof): the frame, then one paler piece per room
      const windows = rooms.filter((r) => r.room.px.length > 2.5 * width * width);
      // (real rooms take up much of the shape; the slivers left inside colouring-in do not)
      const roomy = roomArea > fa * 0.28;
      if (roomy && windows.length >= 2 && fa < SW * SH * 0.04) {
        add('fill', ringOf(body, w, h), count(body), 1, { only });
        const pale = hex(colourOf(mine).map((v) => (v * 0.45 + 0.55) * 240));
        for (const r of windows) add('fill', ringOf(dilate(maskOf(r.room, w * h), w, h, 2), w, h), r.room.px.length, 1, { color: pale, only });
      } else if (roomy && rooms.length >= 2) {
        const far = rooms.map((r) => dist2(maskOf(r.room, w * h), w, h));
        const nearest = new Float64Array(w * h).fill(1e12);
        for (const f of far) for (let i = 0; i < nearest.length; i++) nearest[i] = Math.min(nearest[i], Math.sqrt(f[i]));
        rooms.forEach((_, k) => {
          const face = mapMask(w * h, (i) => {
            const dk = Math.sqrt(far[k][i]);
            return filled[i] && dk <= nearest[i] + width * 0.8 && dk <= width * 2;
          });
          add('fill', ringOf(face, w, h), count(face), 1, { only });
        });
      } else add('fill', ringOf(body, w, h), count(body), 1, { only });
    }
  }

  const joined = joinCrossed(items, (a, b) => {
    // the dark pen drawn over a colour (pencil on wax) cannot be told from it: colour lies all along the gap
    let inked = 0;
    for (let k = 1; k < 20; k++) {
      const x = Math.round(a[0] + ((b[0] - a[0]) * k) / 20), y = Math.round(a[1] + ((b[1] - a[1]) * k) / 20);
      const i = y * SW + x;
      // (colour, not another dark line: a bridge along a black line would draw it twice)
      if (depthAt(i) > 0.3 && Math.max(share[0][i], share[1][i], share[2][i]) - Math.min(share[0][i], share[1][i], share[2][i]) > 0.12) inked++;
    }
    return inked >= 12;
  }).filter((i) => i.kind !== 'line' || length(i.pts) >= 20);
  dropped += items.length - joined.length;
  // a short dark dash that touches no other line is a crumb (a bit of a ruled line, a crease), not a stroke
  const lone = (i: Item) =>
    i.kind === 'line' && i.pen === true && length(i.pts) < 34 &&
    !joined.some((o) => o !== i && o.kind === 'line' && o.only === i.only && o.pts.some((p) => [i.pts[0], i.pts[i.pts.length - 1]].some((e) => Math.hypot(p[0] - e[0], p[1] - e[1]) < 14)));
  for (let k = joined.length - 1; k >= 0; k--) if (lone(joined[k])) joined.splice(k, 1), dropped++;
  // the two ways of showing outlines are counted and limited each by itself
  const filledWay = joined.filter((i) => i.only !== 'lines');
  if (filledWay.length > TOO_BUSY) return { ok: false, why: 'notDrawing' };
  if (!filledWay.length || filledWay.reduce((s, i) => s + i.area, 0) < SW * SH * 0.004) return { ok: false, why: 'empty' };
  const largest = (list: Item[]) => (list.length > MAX_PIECES ? [...list].sort((a, b) => b.area - a.area).slice(0, MAX_PIECES) : list);
  const first = largest(filledWay);
  dropped += filledWay.length - first.length;
  const extra = largest(joined.filter((i) => i.only !== 'filled')).filter((i) => i.only === 'lines');
  return { ok: true, drawing: { w: SW, h: SH, items: order([...first, ...extra]), dropped } };
}

/** Where one stroke branches off another the skeleton leaves a small gap: the branch is brought up to the stroke. */
function whole(lines: Pt[][]): Pt[][] {
  return lines.map((l, k) => {
    const reach = (at: Pt): Pt | null => {
      let best: Pt | null = null, far = 6;
      for (let j = 0; j < k; j++)
        for (const p of lines[j]) {
          const d = Math.hypot(p[0] - at[0], p[1] - at[1]);
          if (d < far) (far = d), (best = p);
        }
      return best;
    };
    const a = reach(l[0]), b = reach(l[l.length - 1]);
    return [...(a ? [a] : []), ...l, ...(b ? [b] : [])];
  });
}

export const length = (p: Pt[]): number => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);

/**
 * A stroke drawn across another colour comes out in two halves (the crossing reads as the other pen). Two line ends of
 * one pen that are near and carry straight on into each other are one stroke again.
 */
function joinCrossed(items: Item[], underColour: (a: Pt, b: Pt) => boolean): Item[] {
  const lines = items.filter((i) => i.kind === 'line');
  const dir = (a: Pt, b: Pt): Pt => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  for (let again = true; again; ) {
    again = false;
    for (const a of lines) {
      for (const b of lines) {
        if (a === b || a.ink !== b.ink || a.only !== b.only || !a.pts.length || !b.pts.length) continue;
        for (const [ra, rb] of [[false, false], [false, true], [true, false], [true, true]]) {
          const p = ra ? [...a.pts].reverse() : a.pts, q = rb ? [...b.pts].reverse() : b.pts;
          const end = p[p.length - 1], start = q[0];
          const gap = Math.hypot(start[0] - end[0], start[1] - end[1]);
          const hidden = gap > 3.2 * a.width;
          if (hidden && !(a.pen && gap <= 90 && underColour(end, start))) continue;
          const u = dir(p[Math.max(0, p.length - 4)], end), v = dir(start, q[Math.min(3, q.length - 1)]), j = gap > 3 ? dir(end, start) : u;
          // (under a colour a corner or a curve may be hidden too: the ends need only head roughly for each other)
          if (hidden ? u[0] * j[0] + u[1] * j[1] < 0.4 || v[0] * j[0] + v[1] * j[1] < 0.4 : u[0] * v[0] + u[1] * v[1] < 0.8 || u[0] * j[0] + u[1] * j[1] < 0.8) continue;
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

/** Bottom to top: lines that stick out from under a shape, then shapes (large under small), then lines and dots. */
function order(items: Item[]): Item[] {
  const rank = (i: Item) => (i.kind === 'dot' ? 3 : i.z);
  return [...items].sort((a, b) => rank(a) - rank(b) || b.area - a.area);
}
