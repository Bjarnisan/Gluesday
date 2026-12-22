/**
 * The dried spill becomes part of the card, in one undo step: the card gets what reached it (not what a piece covered:
 * slide that piece and there is a clean patch), every piece gets what lay on it, in its own coordinates, and a piece
 * whose glue let go lies where it slid to. What was there before stays: of two stains the stronger shows.
 */
import { CHANNELS, SCALE, decodeSpill, emptySpill, encodeSpill, sampleSpill, type Channel, type SpillGrid, type SpillMap } from '../model/spill';
import { layerScaleXY } from '../engine/layerGeometry';
import { pxPerMm } from '../model/units';
import { useStore } from '../state/store';
import type { Project, Transform } from '../model/types';
import { noise, type Marks } from './sim';
import type { Card } from './card';

export interface Moved {
  id: string;
  dx: number;
  dy: number;
  rot: number;
}

const CELL_MM = 0.5;

/** The sim's fields, as the map's channels name them. */
const planes = (m: Marks): Record<Channel, [Float32Array, number, number]> => ({
  brown: [m.stain, 1, 0],
  tide: [m.tide, 1, 0],
  wet: [m.wetMax, 1, 0],
  pill: [m.pill, 1, 0],
  red: [m.dye, 3, 0],
  green: [m.dye, 3, 1],
  blue: [m.dye, 3, 2],
});

/** Every channel of the marks at (x, y) mm on the card, as bytes. */
function sampler(card: Card, marks: Marks): (x: number, y: number, out: Uint8Array) => boolean {
  const g = card.ground;
  const list = CHANNELS.map((c) => [...planes(marks)[c], SCALE[c]] as const);
  return (x, y, out) => {
    const u = (x - g.x0) / g.cell - 0.5, v = (y - g.y0) / g.cell - 0.5;
    const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    if (i < 0 || j < 0 || i >= g.w - 1 || j >= g.h - 1) {
      out.fill(0);
      return false;
    }
    const k = j * g.w + i;
    let any = false;
    for (let n = 0; n < list.length; n++) {
      const [f, per, at, scale] = list[n];
      const q = (c: number): number => f[c * per + at];
      const value = (q(k) * (1 - s) + q(k + 1) * s) * (1 - t) + (q(k + g.w) * (1 - s) + q(k + g.w + 1) * s) * t;
      out[n] = Math.min(255, Math.round(value * scale));
      // (the faintest film is not a stain: nothing is kept for it)
      if (out[n] > 2) any = true;
    }
    return any;
  };
}

/** Which piece lies on top at (x, y) mm: its place in card.owners, -1 = the bare card. */
const ownerAt = (card: Card, x: number, y: number): number => {
  const i = Math.floor(x * card.fine), j = Math.floor(y * card.fine);
  return i < 0 || j < 0 || i >= card.ownerW || j >= card.ownerH ? -1 : card.owner[j * card.ownerW + i] - 1;
};

/**
 * How much of the spot belongs to `who`. Cocoa creeps in under a paper's edge, further here than there, so a piece that
 * is slid aside leaves a patch with an uneven brown rim and not a pale sliver.
 */
function share(card: Card, x: number, y: number, who: number): number {
  if (ownerAt(card, x, y) === who) return 1;
  const reach = 0.3 + 3.2 * Math.max(0, noise(x / 2.6, y / 2.6, 53) - 0.2);
  let n = 0;
  for (const part of [0.5, 1])
    for (let a = 0; a < 8; a++) if (ownerAt(card, x + Math.cos(a * 0.785) * reach * part, y + Math.sin(a * 0.785) * reach * part) === who) n++;
  return Math.min(1, n / 5);
}

/** A grid over (x0, y0)..(x1, y1) of a thing's coordinates, filled by `at`, on top of what was there. */
function bake(x0: number, y0: number, x1: number, y1: number, cell: number, old: SpillMap | undefined, at: (u: number, v: number, out: Uint8Array) => boolean): SpillMap | undefined {
  const was = old ? decodeSpill(old) : null;
  if (was) {
    x0 = Math.min(x0, was.x0);
    y0 = Math.min(y0, was.y0);
    x1 = Math.max(x1, was.x0 + was.w * was.cell);
    y1 = Math.max(y1, was.y0 + was.h * was.cell);
  }
  const w = Math.max(1, Math.ceil((x1 - x0) / cell)), h = Math.max(1, Math.ceil((y1 - y0) / cell));
  if (w * h > 1_000_000) return old;
  const g: SpillGrid = emptySpill(x0, y0, cell, w, h);
  const out = new Uint8Array(CHANNELS.length);
  let fresh = false;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const u = x0 + (i + 0.5) * cell, v = y0 + (j + 0.5) * cell;
      const got = at(u, v, out);
      if (got) fresh = true;
      for (let c = 0; c < CHANNELS.length; c++) g.bytes[c * w * h + j * w + i] = Math.max(got ? out[c] : 0, was ? sampleSpill(was, c, u, v) : 0);
    }
  return fresh ? encodeSpill(g) : old;
}

const turned = (t: Transform, m: Moved, cx: number, cy: number, k: number): Transform => {
  const c = Math.cos(m.rot), s = Math.sin(m.rot), dx = t.x - cx * k, dy = t.y - cy * k;
  return { ...t, x: cx * k + dx * c - dy * s + m.dx * k, y: cy * k + dx * s + dy * c + m.dy * k, rotation: t.rotation + m.rot };
};

/** What the card and its layers are after this spill. Null: nothing reached them. */
export function stained(card: Card, marks: Marks, moved: readonly Moved[]): ((draft: Project) => void) | null {
  const p = card.project;
  const k = pxPerMm(p.canvas.dpi);
  const read = sampler(card, marks);
  const cardW = p.canvas.widthPx / k, cardH = p.canvas.heightPx / k;

  const spill = bake(0, 0, p.canvas.widthPx, p.canvas.heightPx, CELL_MM * k, p.spill, (u, v, out) => {
    const x = u / k, y = v / k;
    if (x > cardW || y > cardH || !read(x, y, out)) return false;
    const bare = share(card, x, y, -1);
    for (let c = 0; c < out.length; c++) out[c] *= bare;
    return bare > 0;
  });

  const layers = new Map<string, { spill?: SpillMap; transform?: Transform }>();
  card.owners.forEach((own, who) => {
    const layer = p.layers.find((l) => l.id === own.id);
    if (!layer) return;
    const change: { spill?: SpillMap; transform?: Transform } = {};
    if (own.takes) {
      const t = layer.transform;
      const [sx, sy] = layerScaleXY(t);
      const c = Math.cos(t.rotation), s = Math.sin(t.rotation), fx = t.flipX ? -sx : sx;
      const out = (u: number, v: number): [number, number] => [(t.x + u * fx * c - v * sy * s) / k, (t.y + u * fx * s + v * sy * c) / k];
      const map = bake(...own.box, (CELL_MM * k) / Math.max(0.05, Math.abs(sy)), layer.spill, (u, v, bytes) => {
        const [x, y] = out(u, v);
        const mine = share(card, x, y, who);
        if (!mine || !read(x, y, bytes)) return false;
        // (a little past the piece's edge too: the jittered sampling of the drawing must not find a clean rim)
        return true;
      });
      if (map !== layer.spill) change.spill = map;
    }
    const m = moved.find((q) => q.id === own.id);
    const piece = card.pieces.find((q) => q.id === own.id);
    if (m && piece && (Math.abs(m.dx) > 0.15 || Math.abs(m.dy) > 0.15 || Math.abs(m.rot) > 0.004)) change.transform = turned(layer.transform, m, piece.cx, piece.cy, k);
    if (change.spill || change.transform) layers.set(own.id, change);
  });

  if (spill === p.spill && !layers.size) return null;
  return (draft) => {
    if (spill) draft.spill = spill;
    for (const l of draft.layers) Object.assign(l, layers.get(l.id));
  };
}

export function keep(card: Card, marks: Marks, moved: readonly Moved[], label: string): void {
  const change = stained(card, marks, moved);
  if (change) useStore.getState().updateProject(change, { label });
}
