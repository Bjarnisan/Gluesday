/**
 * Triangles being gathered, a corner and a triangle at a time. The lists are of the kind they end up as and double when they are full: grown number
 * by number, a cut side took twice the memory while it was made and a copy of all of it at the end.
 */
import type { RtMesh } from '../scene';

const larger = <T extends Float32Array | Uint32Array>(a: T): T => {
  const b = new (a.constructor as new (n: number) => T)(2 * a.length);
  b.set(a);
  return b;
};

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
    if (a + 3 > this.p.length) (this.p = larger(this.p)), (this.n = larger(this.n)), (this.t = larger(this.t));
    const { p, n, t } = this;
    p[a] = x; p[a + 1] = y; p[a + 2] = z;
    n[a] = nx / l; n[a + 1] = ny / l; n[a + 2] = nz / l;
    t[2 * k] = u; t[2 * k + 1] = v;
    return k;
  }
  tri(a: number, b: number, c: number): void {
    const k = this.corners;
    this.corners += 3;
    if (k + 3 > this.i.length) this.i = larger(this.i);
    this.i[k] = a; this.i[k + 1] = b; this.i[k + 2] = c;
  }
  mesh(): RtMesh {
    const { points, corners } = this;
    return { positions: this.p.slice(0, 3 * points), normals: this.n.slice(0, 3 * points), uvs: this.t.slice(0, 2 * points), indices: this.i.slice(0, corners), material: 0 };
  }
}
