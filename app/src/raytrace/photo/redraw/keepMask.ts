/**
 * Which pixels of a photo show a photo on the card (a face above all): those are never left to the picture generator (compose.ts).
 * The sheets of the scene are projected with the camera of the shot. What lies on top of a photo (tape, a sticker) is inside the mask
 * too: that only means it stays as it was.
 */
import { allLayers } from '../../../model/pages';
import type { Project } from '../../../model/types';
import type { RtCamera, RtMesh } from '../../scene';

/** One byte per pixel: 255 = a photo is seen here. */
export interface KeepMask {
  width: number;
  height: number;
  data: Uint8Array;
}

/** The pieces that are photos: their faces above all are never left to the picture generator. */
export function photoIds(p: Project): Set<string> {
  return new Set<string>(allLayers(p).filter((l) => (l.kind === 'image' && !l.sticker) || (l.kind === 'shape' && l.fill.kind === 'image')).map((l) => l.id));
}

/** Is a picture printed on the card itself (on any of its pages)? It is redrawn as paper, its picture kept. */
export const printedCard = (p: Project): boolean =>
  [p.background, ...Object.values(p.opening?.parked ?? {}).map((c) => (c as { background?: Project['background'] }).background)].some((b) => !!b?.imageAssetId);

/** The corners of the triangles of every sheet by itself ('card': the card), nine numbers each, where they lie in the scene. */
export function* sheetTriangles(meshes: readonly RtMesh[]): Generator<void, Map<string, Float32Array>> {
  const mine = new Map<string, RtMesh[]>();
  for (const m of meshes) {
    if (m.layerId === undefined) continue;
    if (!mine.has(m.layerId)) mine.set(m.layerId, []);
    mine.get(m.layerId)!.push(m);
  }
  const all = new Map<string, Float32Array>();
  let some = 0;
  for (const [id, list] of mine) {
    const out = new Float32Array(list.reduce((n, m) => n + m.indices.length * 3, 0));
    let at = 0;
    for (const m of list) {
      if ((some += m.indices.length) > 600000) { some = 0; yield; }
      for (const i of m.indices) for (let c = 0; c < 3; c++) out[at++] = m.positions[3 * i + c];
    }
    all.set(id, out);
  }
  return all;
}

/** The corner as the camera sees it, in pixels; null = behind it. */
function seen(cam: RtCamera, x: number, y: number, z: number, width: number, height: number): [number, number] | null {
  const d = [x - cam.eye[0], y - cam.eye[1], z - cam.eye[2]];
  const dot = (v: readonly number[]): number => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
  const f = dot(cam.forward);
  if (f <= 1e-6) return null;
  const across = (v: readonly number[]): number => dot(v) / f / (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  return [(across(cam.right) + 1) * 0.5 * width, (across(cam.down) + 1) * 0.5 * height];
}

/** A few pixels more than the pieces themselves: a photo's own border must be inside, with the soft lens and the blur beside what is sharp. */
export const grownBy = (width: number, height: number): number => Math.max(2, Math.round(0.006 * Math.max(width, height)));

/** Widest (most = true) or narrowest value within `r` along every row, then every column. */
function spread(data: Uint8Array, width: number, height: number, r: number, most: boolean): void {
  const row = new Uint8Array(Math.max(width, height));
  const line = (start: number, step: number, len: number): void => {
    for (let i = 0; i < len; i++) row[i] = data[start + i * step];
    const want = most ? 255 : 0;
    // (black and white only: how far back the wanted one was last seen, from both ends)
    for (const [from, to, by] of [[0, len, 1], [len - 1, -1, -1]]) {
      for (let i = from, since = r + 1; i !== to; i += by) {
        since = row[i] === want ? 0 : since + 1;
        if (since <= r) data[start + i * step] = want;
      }
    }
  };
  for (let y = 0; y < height; y++) line(y * width, 1, width);
  for (let x = 0; x < width; x++) line(x, width, height);
}

/** Notches and teeth in the outline are filled: grown and shrunk again. */
export function smoothOut(data: Uint8Array, width: number, height: number, r: number): void {
  spread(data, width, height, r, true);
  spread(data, width, height, r, false);
}

/** The dots that the triangles cover, and `grow` dots more; true if there is any. */
function raster(data: Uint8Array, triangles: Float32Array, cam: RtCamera, width: number, height: number, grow: number): boolean {
  let any = false;
  for (let t = 0; t + 8 < triangles.length; t += 9) {
    const p = [0, 3, 6].map((o) => seen(cam, triangles[t + o], triangles[t + o + 1], triangles[t + o + 2], width, height));
    if (p.some((q) => !q)) continue;
    const [a, b, c] = p as [number, number][];
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - grow)), x1 = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0], c[0]) + grow));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - grow)), y1 = Math.min(height - 1, Math.ceil(Math.max(a[1], b[1], c[1]) + grow));
    if (x0 > x1 || y0 > y1) continue;
    // (each side as a line with its distance; inside, or within `grow` of all three. In plain numbers, and no dot twice: the sheets of a photo have
    // hundreds of thousands of triangles, most of them smaller than `grow`, and the page stood still for half a minute over them)
    const turn = Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) || 1;
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, l3 = Math.hypot(a[0] - c[0], a[1] - c[1]) || 1;
    const nx1 = (-turn * (b[1] - a[1])) / l1, ny1 = (turn * (b[0] - a[0])) / l1, nx2 = (-turn * (c[1] - b[1])) / l2, ny2 = (turn * (c[0] - b[0])) / l2, nx3 = (-turn * (a[1] - c[1])) / l3, ny3 = (turn * (a[0] - c[0])) / l3;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0, i = y * width + x0; x <= x1; x++, i++) {
        if (data[i]) continue;
        const px = x + 0.5, py = y + 0.5;
        if ((px - a[0]) * nx1 + (py - a[1]) * ny1 >= -grow && (px - b[0]) * nx2 + (py - b[1]) * ny2 >= -grow && (px - c[0]) * nx3 + (py - c[1]) * ny3 >= -grow) {
          data[i] = 255;
          any = true;
        }
      }
    }
  }
  return any;
}

/** A mask of the triangles, with no teeth along its sides; null: nothing of them is in the picture. */
export function keepMask(triangles: Float32Array, cam: RtCamera, width: number, height: number, grow = grownBy(width, height)): KeepMask | null {
  const data = new Uint8Array(width * height);
  if (!raster(data, triangles, cam, width, height, grow)) return null;
  smoothOut(data, width, height, Math.round(0.012 * Math.max(width, height)));
  return { width, height, data };
}

/** Half the width of the band along every outline in which the exact picture wins, dots. */
export const bandOf = (width: number, height: number): number => Math.max(2, Math.round(0.004 * Math.max(width, height)));

/** A narrow band along the outline of the card and of every piece on it. */
export function outlineBand(sheets: ReadonlyMap<string, Float32Array>, cam: RtCamera, width: number, height: number, r = bandOf(width, height)): KeepMask | null {
  const data = new Uint8Array(width * height), one = new Uint8Array(width * height);
  let any = false;
  for (const triangles of sheets.values()) {
    one.fill(0);
    if (!raster(one, triangles, cam, width, height, 0.5)) continue;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1, p = y * width + 1; x < width - 1; x++, p++) {
        if (one[p] && !(one[p - 1] && one[p + 1] && one[p - width] && one[p + width])) {
          data[p] = 255;
          any = true;
        }
      }
    }
  }
  if (!any) return null;
  spread(data, width, height, r, true);
  return { width, height, data };
}

/** What the photo is put together by (compose.ts), all in the dots of the photo. */
export interface Masks {
  /** Photos on the card. */
  keep: KeepMask | null;
  /** The card and all on it. */
  card: KeepMask | null;
  /** Along the outlines. */
  edges: KeepMask | null;
  /** A card with a picture printed on it. */
  print: KeepMask | null;
}

export function masksOf(sheets: ReadonlyMap<string, Float32Array>, project: Project, cam: RtCamera, width: number, height: number): Masks {
  const of = (ids: (id: string) => boolean): KeepMask | null => {
    const list = [...sheets].filter(([id]) => ids(id)).map(([, v]) => v), all = new Float32Array(list.reduce((n, v) => n + v.length, 0));
    list.reduce((at, v) => (all.set(v, at), at + v.length), 0);
    return all.length ? keepMask(all, cam, width, height) : null;
  };
  const photos = photoIds(project), printed = printedCard(project);
  return { keep: of((id) => photos.has(id)), card: of(() => true), edges: outlineBand(sheets, cam, width, height), print: printed ? of((id) => id === 'card') : null };
}
