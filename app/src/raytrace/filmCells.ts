/** Where a painted film has paint: a coarse grid over its uv (films.ts RtFilm.cells), and the triangles that lie in it. */
import type { RtFilm } from './films';

export const FILM_CELLS = 128;

/** The triangles (index triples from `start`, `count` indices) that have paint on them. */
export function paintedTriangles(film: RtFilm, uv: Float32Array, index: Uint32Array, start: number, count: number): Uint32Array {
  const N = FILM_CELLS, out = new Uint32Array(count);
  const cell = (v: number): number => Math.min(N - 1, Math.max(0, Math.floor(v * N)));
  let n = 0;
  for (let i = start; i < start + count; i += 3) {
    const a = 2 * index[i], b = 2 * index[i + 1], c = 2 * index[i + 2];
    const x0 = cell(Math.min(uv[a], uv[b], uv[c])), x1 = cell(Math.max(uv[a], uv[b], uv[c]));
    const y0 = cell(Math.min(uv[a + 1], uv[b + 1], uv[c + 1])), y1 = cell(Math.max(uv[a + 1], uv[b + 1], uv[c + 1]));
    let any = false;
    for (let y = y0; y <= y1 && !any; y++) for (let x = x0; x <= x1 && !any; x++) any = film.cells[y * N + x] === 1;
    if (any) { out[n++] = index[i]; out[n++] = index[i + 1]; out[n++] = index[i + 2]; }
  }
  return out.slice(0, n);
}
