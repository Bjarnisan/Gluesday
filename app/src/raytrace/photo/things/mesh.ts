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

  /** Another body's triangles, taken into this one (in the same frame). */
  add(other: Body): void {
    for (const [material, q] of other.parts) {
      const part = this.part(material), from = part.p.length / 3;
      for (const x of q.p) part.p.push(x);
      for (const x of q.n) part.n.push(x);
      for (const x of q.t) part.t.push(x);
      for (const x of q.i) part.i.push(x + from);
    }
  }

  /** Made larger or smaller about its own origin (normals stay as they are). */
  scale(k: number): void {
    for (const q of this.parts.values()) for (let i = 0; i < q.p.length; i++) q.p[i] *= k;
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

/** The way up of a sheet given as at(u, v). */
export function upOf(at: (u: number, v: number) => V3, u: number, v: number): V3 {
  const e = 0.01, a = at(Math.min(1, u + e), v), b = at(Math.max(0, u - e), v), p = at(u, Math.min(1, v + e)), q = at(u, Math.max(0, v - e));
  const x = [0, 1, 2].map((k) => a[k] - b[k]), y = [0, 1, 2].map((k) => p[k] - q[k]);
  const n = unit([x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]);
  return n[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
}

/** A round body lying along +x, its axis zc up: the profile is a list of [x, radius]; every step keeps its own sharp edges. */
export function lathe(body: Body, profile: readonly [number, number][], zc: number, look: (step: number) => RtMaterial, nu = 48): void {
  for (let i = 0; i + 1 < profile.length; i++) {
    const [x0, r0] = profile[i], [x1, r1] = profile[i + 1], l = Math.hypot(x1 - x0, r1 - r0) || 1;
    const nx = -(r1 - r0) / l, nr = (x1 - x0) / l;
    body.grid(nu, 1, (u, v) => {
      const a = u * 2 * Math.PI, r = r0 + (r1 - r0) * v;
      return { p: [x0 + (x1 - x0) * v, r * Math.cos(a), zc + r * Math.sin(a)], n: [nx, nr * Math.cos(a), nr * Math.sin(a)] };
    }, () => look(i));
  }
}

/** A tube along a path that runs more or less level; `section`: half its width and half its height at s. */
export function sweep(body: Body, path: (s: number) => V3, section: (s: number) => [number, number], nu: number, nv: number, look: (s: number) => RtMaterial): void {
  body.grid(nu, nv, (u, v) => {
    const c = path(v), a = path(Math.max(0, v - 0.005)), b = path(Math.min(1, v + 0.005)), d = unit([b[0] - a[0], b[1] - a[1], 0]);
    const [rs, ru] = section(v), t = u * 2 * Math.PI, co = Math.cos(t), si = Math.sin(t);
    return { p: [c[0] - d[1] * co * rs, c[1] + d[0] * co * rs, c[2] + si * ru], n: [(-d[1] * co) / (rs || 1), (d[0] * co) / (rs || 1), si / (ru || 1)] };
  }, (_, v) => look(v));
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
