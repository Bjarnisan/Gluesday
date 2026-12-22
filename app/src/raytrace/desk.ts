/**
 * What lies on the desk beside the card (desk/top.ts), for the tilted view: the flat things are one painted film on the table, crumpled
 * paper is a body and casts its own shadow. Same axes as here: card mm, y down.
 */
import { besideMat, deskHeight, matLines, type DeskTop } from '../desk/top';
import type { WorkSurface } from '../render/workSurface';
import type { RtScene } from './scene';

const FLAT_Z = 0.03;
/** The picture is laid in tiles, and only where something is painted: a ray over bare table meets no film. */
const TILES = 48;

/** Tiles with paint in them, of a picture cut into `n` by `n`. */
export function paintedTiles({ width, height, data }: { width: number; height: number; data: Uint8Array }, n = TILES): Uint8Array {
  const hit = new Uint8Array(n * n), px = new Uint32Array(data.buffer, data.byteOffset, width * height);
  for (let y = 0; y < height; y++) {
    // (a pixel at a tile's edge is also read from beside it)
    const j0 = Math.floor((Math.max(0, y - 1) * n) / height), j1 = Math.floor((Math.min(height - 1, y + 1) * n) / height);
    for (let x = 0, i = y * width; x < width; x++, i++) {
      if (!px[i]) continue;
      const i0 = Math.floor((Math.max(0, x - 1) * n) / width), i1 = Math.floor((Math.min(width - 1, x + 1) * n) / width);
      hit[j0 * n + i0] = hit[j0 * n + i1] = hit[j1 * n + i0] = hit[j1 * n + i1] = 1;
    }
  }
  return hit;
}

/** `mat`: what lies beside it lies lower, on the table. */
export function layDesk(rt: RtScene, desk: DeskTop | undefined, mat?: WorkSurface | null): RtScene {
  if (!desk) return rt;
  desk = besideMat(desk, mat);
  const meshes = [...rt.meshes], materials = [...rt.materials], textures = [...rt.textures];
  if (desk.flat) {
    const { rect: [x0, y0, x1, y1], width, height, data } = desk.flat, hit = paintedTiles(desk.flat);
    const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
    // (a tile over the edge of the mat is cut there: the picture steps down)
    const lines = (a: number, b: number, axis: 'x' | 'y'): number[] => [...Array.from({ length: TILES + 1 }, (_, i) => a + ((b - a) * i) / TILES), ...matLines(mat, axis, a, b)].sort((p, q) => p - q);
    const xs = lines(x0, x1, 'x'), ys = lines(y0, y1, 'y');
    for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
      const mx = (xs[i] + xs[i + 1]) / 2, my = (ys[j] + ys[j + 1]) / 2, k = positions.length / 3, z = FLAT_Z + deskHeight(mat, mx, my);
      if (!hit[Math.floor(((my - y0) * TILES) / (y1 - y0)) * TILES + Math.floor(((mx - x0) * TILES) / (x1 - x0))]) continue;
      for (const [x, y] of [[xs[i], ys[j]], [xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]]]) {
        positions.push(x, y, z);
        uvs.push((x - x0) / (x1 - x0), (y - y0) / (y1 - y0));
      }
      indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    if (indices.length) {
      const texture = textures.push({ width, height, data }) - 1;
      const material = materials.push({ color: [1, 1, 1], texture, transmit: 0, thicknessMm: 0.1, roughness: 0.6, f0: 0, tooth: 0, film: { crop: [0, 0, 1, 1], shadow: false } }) - 1;
      meshes.push({ positions: new Float32Array(positions), normals: Float32Array.from(positions, (_v, i) => (i % 3 === 2 ? 1 : 0)), uvs: new Float32Array(uvs), indices: new Uint32Array(indices), material });
    }
  }
  for (const b of desk.bodies) {
    const material = materials.push({ color: b.color, transmit: 0, thicknessMm: 0.3, roughness: 0.6, f0: 0.02, tooth: 0 }) - 1;
    meshes.push({ positions: b.position, normals: b.normal, indices: b.index, material });
  }
  return { ...rt, meshes, materials, textures };
}
