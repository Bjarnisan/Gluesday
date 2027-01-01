/**
 * Triangles being gathered, a corner and a triangle at a time. The lists are of the kind they end up as and double when they are full: grown number
 * by number, a cut side took twice the memory while it was made and a copy of all of it at the end.
 */
import { resized } from '../memory';
import type { RtMesh } from '../scene';

export class Soup {
  /** So many corners, and so many numbers of `index` (three a triangle). */
  points = 0;
  corners = 0;
  private p = new Float32Array(192);
  private n = new Float32Array(192);
  private t = new Float32Array(128);
  private i = new Uint32Array(192);
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, v = 0): number {
    const l = Math.hypot(nx, ny, nz) || 1, k = this.points++, a = 3 * k;
    if (a + 3 > this.p.length) (this.p = resized(this.p, 2 * this.p.length)), (this.n = resized(this.n, 2 * this.n.length)), (this.t = resized(this.t, 2 * this.t.length));
    const { p, n, t } = this;
    p[a] = x; p[a + 1] = y; p[a + 2] = z;
    n[a] = nx / l; n[a + 1] = ny / l; n[a + 2] = nz / l;
    t[2 * k] = u; t[2 * k + 1] = v;
    return k;
  }
  tri(a: number, b: number, c: number): void {
    const k = this.corners;
    this.corners += 3;
    if (k + 3 > this.i.length) this.i = resized(this.i, 2 * this.i.length);
    this.i[k] = a; this.i[k + 1] = b; this.i[k + 2] = c;
  }
  /** All of it, in the memory it was gathered in: nothing can be added after that. */
  mesh(): RtMesh {
    const { points, corners } = this;
    return { positions: resized(this.p, 3 * points), normals: resized(this.n, 3 * points), uvs: resized(this.t, 2 * points), indices: resized(this.i, corners), material: 0 };
  }
}
