/**
 * The few shapes the things on the table are made of. A thing is built in its own frame: it lies on z = 0, mm, z up; place.ts turns it
 * and puts it on the table. Which way is out comes from the normals alone (scene.ts), so no winding is looked after. Pure.
 */
import type { RtMaterial, RtMesh, V3 } from '../../scene';

/** Triangles collected by material: one mesh for each in the end. */
export class Body {
  private parts = new Map<RtMaterial, { p: number[]; n: number[]; t: number[]; i: number[] }>();

  /** A grid of nu x nv cells; `at` says where a knot is (u, v 0..1), `look` what the cell round (u, v) is made of (null = hole). */
  grid(nu: number, nv: number, at: (u: number, v: number) => { p: V3; n: V3; t?: [number, number] }, look: (u: number, v: number) => RtMaterial | null): void {
    const knots: { p: V3; n: V3; t?: [number, number] }[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) knots.push(at(i / nu, j / nv));
    const seen = new Map<RtMaterial, Map<number, number>>();
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const material = look((i + 0.5) / nu, (j + 0.5) / nv);
      if (!material) continue;
      const part = this.part(material);
      let index = seen.get(material);
      if (!index) seen.set(material, (index = new Map()));
      const [a, b, c, d] = [j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i, (j + 1) * (nu + 1) + i + 1].map((k) => {
        let at = index.get(k);
        if (at === undefined) {
          const q = knots[k];
          index.set(k, (at = part.p.length / 3));
          part.p.push(...q.p);
          part.n.push(...unit(q.n));
          part.t.push(...(q.t ?? [0, 0]));
        }
        return at;
      });
      part.i.push(a, b, d, a, d, c);
    }
  }

  private part(material: RtMaterial): { p: number[]; n: number[]; t: number[]; i: number[] } {
    let part = this.parts.get(material);
    if (!part) this.parts.set(material, (part = { p: [], n: [], t: [], i: [] }));
    return part;
  }

  /** The meshes, laid on the table: turned by `turn` (radians) and moved to (x, y, z). `materials`: the scene's list, added to. */
  put(materials: RtMaterial[], x: number, y: number, z: number, turn: number): RtMesh[] {
    const c = Math.cos(turn), s = Math.sin(turn);
    return [...this.parts].map(([material, { p, n, t, i }]) => {
      const positions = new Float32Array(p.length), normals = new Float32Array(n.length);
      for (let k = 0; k < p.length; k += 3) {
        positions.set([x + c * p[k] - s * p[k + 1], y + s * p[k] + c * p[k + 1], z + p[k + 2]], k);
        normals.set([c * n[k] - s * n[k + 1], s * n[k] + c * n[k + 1], n[k + 2]], k);
      }
      let at = materials.indexOf(material);
      if (at < 0) at = materials.push(material) - 1;
      return { positions, normals, uvs: new Float32Array(t), indices: new Uint32Array(i), material: at };
    });
  }
}

export const unit = ([x, y, z]: V3): V3 => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};

/** A flat coloured stuff. `rough`: GGX alpha of its shine. */
export const stuff = (color: V3, rough: number, f0 = 0.04, more: Partial<RtMaterial> = {}): RtMaterial => ({ color, transmit: 0, thicknessMm: 1, roughness: rough, f0, tooth: 0, ...more });

/** '#rrggbb' as the tracer counts colours (linear). */
export const linear = (hex: string): V3 => {
  const v = /^#?([0-9a-f]{6})/i.exec(hex)?.[1] ?? '808080';
  return [0, 2, 4].map((i) => {
    const c = parseInt(v.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as V3;
};
