/** Triangles for the theatre: cut sheets with thickness, rods, capsules, ribbons. All as position, normal, uv. */
import { cross, sub, unit, type V3 } from './gl';

export type Ring = [number, number][];

export class Builder {
  data: number[] = [];
  vert(p: V3, n: V3, u = 0, v = 0): void {
    this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v);
  }
  /** a b c d round the quad; uvs in the same order. */
  quad(a: V3, b: V3, c: V3, d: V3, uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]], n?: V3): void {
    const nn = n ?? unit(cross(sub(b, a), sub(d, a)));
    const p = [a, b, c, d];
    for (const i of [0, 1, 2, 0, 2, 3]) this.vert(p[i], nn, uv[i][0], uv[i][1]);
  }
  build(): Float32Array {
    return new Float32Array(this.data);
  }
}

export interface Box2 {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Sheet {
  front: Float32Array;
  back: Float32Array;
  edge: Float32Array;
}

/**
 * A piece of card cut along `rings` (even-odd, mm, y up). The faces are the box with the outline as a see-through mask
 * (the texture's alpha), the cut edge is a wall along every outline. `bow`: how far the middle stands out, mm.
 */
export function sheet(rings: Ring[], box: Box2, thick: number, bow = 0): Sheet {
  const front = new Builder(), back = new Builder(), edge = new Builder();
  const w = box.x1 - box.x0, h = box.y1 - box.y0;
  const zAt = (x: number, y: number): number => {
    const u = (2 * (x - box.x0)) / w - 1, v = (y - box.y0) / h;
    return bow * ((1 - u * u) * 0.6 + v * v * 0.55 - 0.35);
  };
  const N = bow ? 14 : 1;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const at = (a: number, b: number, dz: number): [V3, [number, number]] => {
        const x = box.x0 + (a / N) * w, y = box.y0 + (b / N) * h;
        return [[x, y, zAt(x, y) + dz], [a / N, 1 - b / N]];
      };
      for (const [out, dz] of [[front, 0], [back, -thick]] as const) {
        const q = [at(i, j, dz), at(i + 1, j, dz), at(i + 1, j + 1, dz), at(i, j + 1, dz)];
        out.quad(q[0][0], q[1][0], q[2][0], q[3][0], q.map((c) => c[1]), bow ? undefined : [0, 0, dz ? -1 : 1]);
      }
    }
  for (const ring of rings) {
    // (short facets are joined: the eye cannot see them on a wall a millimetre deep)
    const pts: Ring = [];
    for (const p of ring) {
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.9) pts.push(p);
    }
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      const n = unit([by - ay, ax - bx, 0]);
      const a: V3 = [ax, ay, zAt(ax, ay)], b: V3 = [bx, by, zAt(bx, by)];
      edge.quad(a, b, [b[0], b[1], b[2] - thick], [a[0], a[1], a[2] - thick], undefined, n);
    }
  }
  return { front: front.build(), back: back.build(), edge: edge.build() };
}

/** A round rod or a finger: from a to b, radius r0 to r1, with rounded ends. */
export function capsule(b: Builder, a: V3, c: V3, r0: number, r1 = r0, sides = 12): void {
  const axis = unit(sub(c, a));
  const side = unit(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const up = cross(axis, side);
  const rings: { at: V3; r: number; tilt: number }[] = [];
  const cap = 4;
  for (let i = 0; i <= cap; i++) {
    const t = -Math.PI / 2 + (i / cap) * (Math.PI / 2);
    rings.push({ at: [0, 1, 2].map((k) => a[k] + axis[k] * Math.sin(t) * r0) as V3, r: Math.cos(t) * r0, tilt: t });
  }
  for (let i = 0; i <= cap; i++) {
    const t = (i / cap) * (Math.PI / 2);
    rings.push({ at: [0, 1, 2].map((k) => c[k] + axis[k] * Math.sin(t) * r1) as V3, r: Math.cos(t) * r1, tilt: t });
  }
  const point = (ring: (typeof rings)[number], j: number): [V3, V3] => {
    const an = (j / sides) * Math.PI * 2;
    const d = [0, 1, 2].map((k) => side[k] * Math.cos(an) + up[k] * Math.sin(an)) as V3;
    const p = [0, 1, 2].map((k) => ring.at[k] + d[k] * ring.r) as V3;
    const n = [0, 1, 2].map((k) => d[k] * Math.cos(ring.tilt) + axis[k] * Math.sin(ring.tilt)) as V3;
    return [p, n];
  };
  for (let i = 0; i + 1 < rings.length; i++)
    for (let j = 0; j < sides; j++) {
      const q = [point(rings[i], j), point(rings[i], j + 1), point(rings[i + 1], j + 1), point(rings[i + 1], j)];
      for (const k of [0, 1, 2, 0, 2, 3]) b.vert(q[k][0], q[k][1]);
    }
}

/** A thin strip through the points, its width turned to the viewer. */
export function ribbon(b: Builder, pts: V3[], width: number, eye: V3): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], c = pts[i + 1];
    const side = unit(cross(sub(c, a), sub(eye, a))).map((v) => (v * width) / 2) as V3;
    const n = unit(sub(eye, a));
    b.quad([a[0] - side[0], a[1] - side[1], a[2] - side[2]], [a[0] + side[0], a[1] + side[1], a[2] + side[2]], [c[0] + side[0], c[1] + side[1], c[2] + side[2]], [c[0] - side[0], c[1] - side[1], c[2] - side[2]], undefined, n);
  }
}

/** A flat board of the given size, its eight corners. */
export function slab(b: Builder, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  const p = (x: number, y: number, z: number): V3 => [x, y, z];
  b.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), undefined, [0, 0, 1]);
  b.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), undefined, [0, 0, -1]);
  b.quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), undefined, [0, 1, 0]);
  b.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), undefined, [0, -1, 0]);
  b.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), undefined, [-1, 0, 0]);
  b.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), undefined, [1, 0, 0]);
}
