/**
 * Meshes for the pop-up's picture (scene.ts): flat strips of card, and the placing of flat paper (x, y in its own plane,
 * h above it) into the world.
 */
import type { Mesh3D } from '../three/scene3d';
import type { V3 } from './solver';

type P2 = [number, number];

/** A flat plane in the world: origin, the plane's x and y, its face. */
export interface Frame {
  o: V3;
  ex: V3;
  ey: V3;
  n: V3;
}

/** A rectangle of card from x0..x1, y0..y1, between the heights h0 and h1, cut in `nx` pieces along x. */
export function slab(x0: number, x1: number, y0: number, y1: number, h0: number, h1: number, uv: (x: number, y: number) => P2 = () => [0.4, 0.4], nx = 4): Mesh3D {
  const position: number[] = [], normal: number[] = [], uvs: number[] = [], paper: number[] = [], edge: number[] = [];
  const front: number[] = [], back: number[] = [], wall: number[] = [];
  const put = (x: number, y: number, z: number, n: V3, e: number, pm: P2) => {
    position.push(x, y, z);
    normal.push(...n);
    uvs.push(...uv(x, y));
    paper.push(...pm);
    edge.push(e);
    return position.length / 3 - 1;
  };
  for (const [z, nz, list] of [[h1, 1, front], [h0, -1, back]] as const) {
    const at = position.length / 3;
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx;
      put(x, y0, z, [0, 0, nz], 3, [x, y0]);
      put(x, y1, z, [0, 0, nz], 3, [x, y1]);
    }
    for (let i = 0; i < nx; i++) {
      const b0 = at + 2 * i, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
      if (nz > 0) list.push(b0, b1, t1, b0, t1, t0);
      else list.push(b0, t1, b1, b0, t0, t1);
    }
  }
  const loop: P2[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  let run = 0;
  loop.forEach(([x, y], k) => {
    const [u, v] = loop[(k + 1) % 4];
    const len = Math.hypot(u - x, v - y);
    const n: V3 = [(v - y) / len, -(u - x) / len, 0];
    const a = put(x, y, h1, n, 0, [run, 0]), c = put(x, y, h0, n, 0, [run, h1 - h0]);
    const d = put(u, v, h0, n, 0, [run + len, h1 - h0]), e = put(u, v, h1, n, 0, [run + len, 0]);
    wall.push(a, c, d, a, d, e);
    run += len;
  });
  return {
    position: new Float32Array(position), normal: new Float32Array(normal), uv: new Float32Array(uvs), paperMm: new Float32Array(paper), edgeMm: new Float32Array(edge),
    index: new Uint32Array([...front, ...back, ...wall]),
    groups: [{ part: 'front', start: 0, count: front.length }, { part: 'back', start: front.length, count: back.length }, { part: 'wall', start: front.length + back.length, count: wall.length }],
  };
}

/**
 * Lays a sheet into a plane. `flat` gives each vertex's place in that plane (x, y, height) from where the builder put it;
 * `turn` turns its normals the same way in the plane. Handwriting keeps finding its spot (inkXY).
 */
export function place(mesh: Mesh3D, f: Frame, flat: (x: number, y: number, z: number) => V3 = (x, y, z) => [x, y, z], turn: (x: number, y: number, z: number) => V3 = (x, y, z) => [x, y, z]): Mesh3D {
  const dir = (x: number, y: number, z: number): V3 => [f.ex[0] * x + f.ey[0] * y + f.n[0] * z, f.ex[1] * x + f.ey[1] * y + f.n[1] * z, f.ex[2] * x + f.ey[2] * y + f.n[2] * z];
  const position = new Float32Array(mesh.position.length), normal = new Float32Array(mesh.normal.length);
  const inkXY = new Float32Array((mesh.position.length / 3) * 2);
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, z] = [mesh.position[i], mesh.position[i + 1], mesh.position[i + 2]];
    const p = dir(...flat(x, y, z));
    position.set([f.o[0] + p[0], f.o[1] + p[1], f.o[2] + p[2]], i);
    normal.set(dir(...turn(mesh.normal[i], mesh.normal[i + 1], mesh.normal[i + 2])), i);
    inkXY.set([x, y], (i / 3) * 2);
  }
  return { ...mesh, position, normal, inkXY };
}
