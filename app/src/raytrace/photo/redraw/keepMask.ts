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

/** The sheets that carry a picture: photo pieces, shapes filled with a picture, and a card with a picture printed on it. */
export function photoIds(p: Project): Set<string> {
  const ids = new Set<string>(allLayers(p).filter((l) => (l.kind === 'image' && !l.sticker) || (l.kind === 'shape' && l.fill.kind === 'image')).map((l) => l.id));
  const printed = [p.background, ...Object.values(p.opening?.parked ?? {}).map((c) => (c as { background?: Project['background'] }).background)];
  if (printed.some((b) => b?.imageAssetId)) ids.add('card');
  return ids;
}

/** The corners of their triangles, nine numbers each, where they lie in the scene. null: of every sheet, the whole card. */
export function photoTriangles(meshes: readonly RtMesh[], ids: ReadonlySet<string> | null): Float32Array {
  const mine = meshes.filter((m) => m.layerId !== undefined && (!ids || ids.has(m.layerId)));
  const out = new Float32Array(mine.reduce((n, m) => n + m.indices.length * 3, 0));
  let at = 0;
  for (const m of mine) for (const i of m.indices) for (let c = 0; c < 3; c++) out[at++] = m.positions[3 * i + c];
  return out;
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

/** null: no photo is in the picture. */
export function keepMask(triangles: Float32Array, cam: RtCamera, width: number, height: number, grow = grownBy(width, height)): KeepMask | null {
  const data = new Uint8Array(width * height);
  let any = false;
  for (let t = 0; t + 8 < triangles.length; t += 9) {
    const p = [0, 3, 6].map((o) => seen(cam, triangles[t + o], triangles[t + o + 1], triangles[t + o + 2], width, height));
    if (p.some((q) => !q)) continue;
    const [a, b, c] = p as [number, number][];
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - grow)), x1 = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0], c[0]) + grow));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - grow)), y1 = Math.min(height - 1, Math.ceil(Math.max(a[1], b[1], c[1]) + grow));
    if (x0 > x1 || y0 > y1) continue;
    // (each side as a line with its distance; inside, or within `grow` of all three)
    const turn = Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) || 1;
    const sides = [[a, b], [b, c], [c, a]].map(([u, v]) => {
      const len = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
      return [(-turn * (v[1] - u[1])) / len, (turn * (v[0] - u[0])) / len, u[0], u[1]];
    });
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (sides.every(([nx, ny, ux, uy]) => (x + 0.5 - ux) * nx + (y + 0.5 - uy) * ny >= -grow)) {
          data[y * width + x] = 255;
          any = true;
        }
      }
    }
  }
  if (!any) return null;
  smoothOut(data, width, height, Math.round(0.012 * Math.max(width, height)));
  return { width, height, data };
}
