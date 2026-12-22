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
    const k = Math.min(3, i, p.length - 1 - i);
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
      const color = paint(INKS[ink], colourOf(mine));
      // this group's own pen width: one crayon draws the grass and the sun, but not with the same pressure or tip
      const own_ = mine.filter((i) => inside[i] >= inside[i - 1] && inside[i] >= inside[i + 1] && inside[i] >= inside[i - SW] && inside[i] >= inside[i + SW]).map((i) => Math.sqrt(inside[i])).sort((a, b) => a - b);
      const width = Math.max(3, Math.min(22, 2 * (own_[Math.floor(own_.length * 0.6)] ?? inkWidth / 2)));
      const toSheet = (p: Pt): Pt => [p[0] + x0, p[1] + y0];
      const g = group++;
      const add = (kind: Item['kind'], pts: Pt[], area: number, z = 1, over: Partial<Item> = {}) => {
        if (pts.length >= (kind === 'line' ? 2 : 3)) items.push({ kind, ink: INKS[ink], color, pts: pts.map(toSheet), width, area, group: g, z, ...over });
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
          } else add('fill', ring, r.room.px.length, 1, { ink: 'white', color: WHITE });
        }
        for (const l of paths(skeleton(dilate(pen, w, h, 1.5), w, h), w, h, Math.max(9, width))) add('line', easePath(l), l.length * width, 2, { pen: dark });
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
      for (const l of lines) add('line', easePath(l), l.length * width, hasBody ? 0 : 2, { pen: dark });
      if (!hasBody) continue;
      // a shape drawn in colour with several rooms (house and roof): the frame, then one paler piece per room
      const windows = rooms.filter((r) => r.room.px.length > 2.5 * width * width);
      // (real rooms take up much of the shape; the slivers left inside colouring-in do not)
      const roomy = roomArea > fa * 0.28;
      if (roomy && windows.length >= 2 && fa < SW * SH * 0.04) {
        add('fill', ringOf(body, w, h), count(body));
        const pale = hex(colourOf(mine).map((v) => (v * 0.45 + 0.55) * 240));
        for (const r of windows) add('fill', ringOf(dilate(maskOf(r.room, w * h), w, h, 2), w, h), r.room.px.length, 1, { color: pale });
      } else if (roomy && rooms.length >= 2) {
        const far = rooms.map((r) => dist2(maskOf(r.room, w * h), w, h));
        const nearest = new Float64Array(w * h).fill(1e12);
        for (const f of far) for (let i = 0; i < nearest.length; i++) nearest[i] = Math.min(nearest[i], Math.sqrt(f[i]));
        rooms.forEach((_, k) => {
          const face = mapMask(w * h, (i) => {
            const dk = Math.sqrt(far[k][i]);
            return filled[i] && dk <= nearest[i] + width * 0.8 && dk <= width * 2;
          });
          add('fill', ringOf(face, w, h), count(face));
        });
      } else add('fill', ringOf(body, w, h), count(body));
    }
  }

  let kept = joinCrossed(items).filter((i) => i.kind !== 'line' || length(i.pts) >= 20);
  dropped += items.length - kept.length;
  if (kept.length > TOO_BUSY) return { ok: false, why: 'notDrawing' };
  if (!kept.length || kept.reduce((s, i) => s + i.area, 0) < SW * SH * 0.004) return { ok: false, why: 'empty' };
  if (kept.length > MAX_PIECES) {
    const all = kept.length;
    kept = [...kept].sort((a, b) => b.area - a.area).slice(0, MAX_PIECES);
    dropped += all - kept.length;
  }
  return { ok: true, drawing: { w: SW, h: SH, items: order(kept), dropped } };
}

export const length = (p: Pt[]): number => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);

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

/** Bottom to top: lines that stick out from under a shape, then shapes (large under small), then lines and dots. */
function order(items: Item[]): Item[] {
  const rank = (i: Item) => (i.kind === 'dot' ? 3 : i.z);
  return [...items].sort((a, b) => rank(a) - rank(b) || b.area - a.area);
}
