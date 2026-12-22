/**
 * What lies on the desk beside the card (desk/top.ts), for the tilted view: the flat things are one painted film on the table, crumpled
 * paper is a body and casts its own shadow. Same axes as here: card mm, y down.
 */
import type { DeskTop } from '../desk/top';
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

export function layDesk(rt: RtScene, desk: DeskTop | undefined): RtScene {
  if (!desk) return rt;
  const meshes = [...rt.meshes], materials = [...rt.materials], textures = [...rt.textures];
  if (desk.flat) {
    const { rect: [x0, y0, x1, y1], width, height, data } = desk.flat, hit = paintedTiles(desk.flat);
    const N = TILES + 1, positions = new Float32Array(3 * N * N), normals = new Float32Array(3 * N * N), uvs = new Float32Array(2 * N * N), indices: number[] = [];
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
      positions.set([x0 + ((x1 - x0) * i) / TILES, y0 + ((y1 - y0) * j) / TILES, FLAT_Z], 3 * k);
      normals[3 * k + 2] = 1;
      uvs.set([i / TILES, j / TILES], 2 * k);
      if (i < TILES && j < TILES && hit[j * TILES + i]) indices.push(k, k + 1, k + N + 1, k, k + N + 1, k + N);
    }
    if (indices.length) {
      const texture = textures.push({ width, height, data }) - 1;
      const material = materials.push({ color: [1, 1, 1], texture, transmit: 0, thicknessMm: 0.1, roughness: 0.6, f0: 0, tooth: 0, film: { crop: [0, 0, 1, 1], shadow: false } }) - 1;
      meshes.push({ positions, normals, uvs, indices: new Uint32Array(indices), material });
    }
  }
  for (const b of desk.bodies) {
    const material = materials.push({ color: b.color, transmit: 0, thicknessMm: 0.3, roughness: 0.6, f0: 0.02, tooth: 0 }) - 1;
    meshes.push({ positions: b.position, normals: b.normal, indices: b.index, material });
  }
  return { ...rt, meshes, materials, textures };
}
