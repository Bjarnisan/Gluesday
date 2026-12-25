/**
 * Hot glue that brings its own shape: its threads and bubbles, which a photo draws (fromScene3d.ts), and its body (fieldMesh, for tests and
 * studies only: the program's comes from three/scene3d/glueMesh.ts).
 *
 * The glue simulation (glue/sim/joint) knows the height of the glue in every cell and where its threads and pulled tips lie.
 * For such a glue the dome of ./bead.ts must not be bulged on top: these two functions make the meshes directly.
 * uv means what it means for every bead: thickness (mm), distance to the outline (mm).
 * Units mm; `x0`, `y0` is the corner of the field on the sheet, `z0` the height of the sheet.
 */
import type { RtMesh } from '../scene';

export interface GlueField {
  height: Float32Array;
  nx: number;
  ny: number;
  /** Size of a cell (mm). */
  cell: number;
  x0: number;
  y0: number;
  z0: number;
}
/** A thread or pulled tip: points x, y, z (above the sheet), radius, all mm, in the field's own coordinates; and how much milkier than any thread (0..1, none: 0). */
export interface GlueThread { pts: number[][] }

/** uv.y of a thread: farther from an outline than any body of glue, so that it is known as one (./clear.ts CLEAR_DIMS). */
export const THREAD = 99;
/** ... and so much more for a thread that is all milk (./clear.ts). */
export const THREAD_PALE = 100;
/** Below this the glue is not there (mm). */
const DRY = 0.02;

/** The surface of the glue: one vertex per cell corner that touches glue, closed down to the sheet along the outline. */
export function fieldMesh(f: GlueField, material: number): RtMesh {
  const { nx, ny, cell, height: H } = f, vx = nx + 1;
  const at = (i: number, j: number): number => (i < 0 || j < 0 || i >= nx || j >= ny ? 0 : H[j * nx + i]);
  // height at a corner: the mean of the cells around it, and 0 as soon as one of them is dry (so the mesh ends on the sheet)
  const corner = (i: number, j: number): number => {
    const a = at(i - 1, j - 1), b = at(i, j - 1), c = at(i - 1, j), d = at(i, j);
    return a < DRY || b < DRY || c < DRY || d < DRY ? 0 : (a + b + c + d) / 4;
  };
  // distance to the outline (mm), by two sweeps over the cells
  const dist = new Float32Array(nx * ny).fill(1e6);
  for (let k = 0; k < nx * ny; k++) if (H[k] < DRY) dist[k] = 0;
  for (let pass = 0; pass < 2; pass++)
    for (let n = 0; n < nx * ny; n++) {
      const k = pass ? nx * ny - 1 - n : n, i = k % nx, j = (k - i) / nx, s = pass ? 1 : -1;
      let d = dist[k];
      if (i + s >= 0 && i + s < nx) d = Math.min(d, dist[k + s] + cell);
      if (j + s >= 0 && j + s < ny) d = Math.min(d, dist[k + s * nx] + cell);
      if (i + s >= 0 && i + s < nx && j + s >= 0 && j + s < ny) d = Math.min(d, dist[k + s + s * nx] + cell * Math.SQRT2);
      if (i - s >= 0 && i - s < nx && j + s >= 0 && j + s < ny) d = Math.min(d, dist[k - s + s * nx] + cell * Math.SQRT2);
      dist[k] = d;
    }
  const id = new Int32Array(vx * (ny + 1)).fill(-1);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const vertex = (i: number, j: number): number => {
    const k = j * vx + i;
    if (id[k] >= 0) return id[k];
    const h = corner(i, j);
    const sx = (corner(i + 1, j) - corner(i - 1, j)) / (2 * cell), sy = (corner(i, j + 1) - corner(i, j - 1)) / (2 * cell), l = 1 / Math.hypot(sx, sy, 1);
    id[k] = pos.length / 3;
    pos.push(f.x0 + i * cell, f.y0 + j * cell, f.z0 + h);
    nor.push(-sx * l, -sy * l, l);
    uv.push(h, dist[Math.min(ny - 1, j) * nx + Math.min(nx - 1, i)]);
    return id[k];
  };
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      if (H[j * nx + i] < DRY) continue;
      const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i + 1, j + 1), d = vertex(i, j + 1);
      idx.push(a, b, c, a, c, d);
    }
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), uvs: new Float32Array(uv), indices: new Uint32Array(idx), material };
}

/**
 * Threads and tips: the UPPER HALF of a tube only. The clear matter takes the depth of glue from uv.x, not from where the ray
 * leaves, so a closed tube would be met twice. uv.x = the chord through the thread at that point, uv.y = THREAD. Both functions use y DOWN, as the tracer does.
 */
export function threadMesh(threads: GlueThread[], f: Pick<GlueField, 'x0' | 'y0' | 'z0'>, material: number): RtMesh {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], SIDES = 4;
  for (const t of threads) {
    const p = t.pts, n = p.length;
    if (n < 2) continue;
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      // two directions across the thread
      let ux = -ty, uy = tx, uz = 0;
      const ul = Math.hypot(ux, uy);
      if (ul < 1e-4) { ux = 1; uy = 0; } else { ux /= ul; uy /= ul; }
      let wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
      if (wz < 0) { wx = -wx; wy = -wy; wz = -wz; }
      const r = i === 0 || i === n - 1 ? Math.min(p[i][3], 0.01) : p[i][3];
      for (let s = 0; s <= SIDES; s++) {
        const ang = (Math.PI * s) / SIDES, c = Math.cos(ang), q = Math.sin(ang), ox = ux * c + wx * q, oy = uy * c + wy * q, oz = uz * c + wz * q;
        pos.push(f.x0 + p[i][0] + ox * r, f.y0 + p[i][1] + oy * r, f.z0 + p[i][2] + oz * r);
        nor.push(ox, oy, oz);
        uv.push(2 * p[i][3] * Math.max(0.15, q), THREAD + THREAD_PALE * (p[i][4] ?? 0));
      }
      if (i > 0)
        for (let s = 0; s < SIDES; s++) {
          const a0 = base + (i - 1) * (SIDES + 1) + s, a1 = a0 + 1, b0 = a0 + SIDES + 1, b1 = b0 + 1;
          idx.push(a0, a1, b1, a0, b1, b0);
        }
    }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), uvs: new Float32Array(uv), indices: new Uint32Array(idx), material };
}

/** Bubbles in the glue (x, y, z of the middle, radius): the upper half of each, which is all one sees from above. uv: it is there, and thin. */
export function bubbleMesh(bubbles: readonly number[][], material: number): RtMesh {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], ROUND = 12, UP = 4;
  for (const [x, y, z, r] of bubbles) {
    if (!(r > 0)) continue;
    const base = pos.length / 3;
    for (let j = 0; j <= UP; j++)
      for (let i = 0; i < ROUND; i++) {
        const a = (2 * Math.PI * i) / ROUND, b = (0.5 * Math.PI * j) / UP, c = j === UP ? 0 : Math.cos(b), n = [Math.cos(a) * c, Math.sin(a) * c, Math.sin(b)];
        pos.push(x + r * n[0], y + r * n[1], z + r * n[2]);
        nor.push(...n);
        uv.push(0.01, 1);
        if (j === UP) continue;
        const k = base + j * ROUND, next = (i + 1) % ROUND;
        idx.push(k + i, k + next, k + ROUND + next);
        if (j < UP - 1) idx.push(k + i, k + ROUND + next, k + ROUND + i);
      }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), uvs: new Float32Array(uv), indices: new Uint32Array(idx), material };
}
