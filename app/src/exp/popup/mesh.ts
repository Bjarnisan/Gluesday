/**
 * EXPERIMENT (pop-up): meshes. Cut card strips (pages, struts, tabs, the arch), a clip for the centre crease of a V-fold, a
 * finger, and the placing of flat paper (x, y in its own plane, h above it) into the world.
 */
import type { Mesh3D } from '../../three/scene3d';
import type { V3 } from './solver';

export type P2 = [number, number];

/** A flat plane in the world: origin, the plane's x and y, its face. */
export interface Frame { o: V3; ex: V3; ey: V3; n: V3 }

/** A strip of card between two lines of points running left to right (`top` on the left of the way), from h0 to h1. */
export function strip(top: readonly P2[], bot: readonly P2[], h0: number, h1: number, uv: (x: number, y: number) => P2): Mesh3D {
  const n = top.length;
  const position: number[] = [], normal: number[] = [], uvs: number[] = [], paper: number[] = [], edge: number[] = [];
  const front: number[] = [], back: number[] = [], wall: number[] = [];
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, e: number, pm: P2) => {
    position.push(x, y, z);
    normal.push(nx, ny, nz);
    uvs.push(...uv(x, y));
    paper.push(...pm);
    edge.push(e);
    return position.length / 3 - 1;
  };
  for (const [z, nz, list] of [[h1, 1, front], [h0, -1, back]] as const) {
    const at = position.length / 3;
    for (let i = 0; i < n; i++) {
      put(bot[i][0], bot[i][1], z, 0, 0, nz, 3, [bot[i][0], bot[i][1]]);
      put(top[i][0], top[i][1], z, 0, 0, nz, 3, [top[i][0], top[i][1]]);
    }
    for (let i = 0; i < n - 1; i++) {
      const b0 = at + 2 * i, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
      const tri = [[b0, b1, t1], [b0, t1, t0]];
      for (const [a, b, c] of tri) {
        // (a strip that comes to a point gives no triangle there)
        const ax = position[3 * a], ay = position[3 * a + 1];
        const area = (position[3 * b] - ax) * (position[3 * c + 1] - ay) - (position[3 * b + 1] - ay) * (position[3 * c] - ax);
        if (Math.abs(area) > 1e-6) list.push(...(nz > 0 ? [a, b, c] : [a, c, b]));
      }
    }
  }
  const loop: P2[] = [...bot, ...[...top].reverse()];
  let run = 0;
  loop.forEach(([x, y], k) => {
    const [x1, y1] = loop[(k + 1) % loop.length];
    const len = Math.hypot(x1 - x, y1 - y);
    if (len < 1e-6) return;
    const nx = (y1 - y) / len, ny = -(x1 - x) / len;
    const a = put(x, y, h1, nx, ny, 0, 0, [run, 0]), c = put(x, y, h0, nx, ny, 0, 0, [run, h1 - h0]);
    const d = put(x1, y1, h0, nx, ny, 0, 0, [run + len, h1 - h0]), e = put(x1, y1, h1, nx, ny, 0, 0, [run + len, 0]);
    wall.push(a, c, d, a, d, e);
    run += len;
  });
  return {
    position: new Float32Array(position), normal: new Float32Array(normal), uv: new Float32Array(uvs), paperMm: new Float32Array(paper), edgeMm: new Float32Array(edge),
    index: new Uint32Array([...front, ...back, ...wall]),
    groups: [{ part: 'front', start: 0, count: front.length }, { part: 'back', start: front.length, count: back.length }, { part: 'wall', start: front.length + back.length, count: wall.length }],
  };
}

/** A rectangle of card, cut in `nx` by 1 pieces. */
export function rectStrip(x0: number, x1: number, y0: number, y1: number, h0: number, h1: number, uv: (x: number, y: number) => P2, nx = 8): Mesh3D {
  const xs = Array.from({ length: nx + 1 }, (_, i) => x0 + ((x1 - x0) * i) / nx);
  return strip(xs.map((x) => [x, y1]), xs.map((x) => [x, y0]), h0, h1, uv);
}

/** Every vertex through `f` (flat paper stays flat: normals turn with it). */
export function mapped(mesh: Mesh3D, f: (x: number, y: number, z: number) => V3, turn: (x: number, y: number, z: number) => V3): Mesh3D {
  const position = new Float32Array(mesh.position.length), normal = new Float32Array(mesh.normal.length);
  for (let i = 0; i < position.length; i += 3) {
    position.set(f(mesh.position[i], mesh.position[i + 1], mesh.position[i + 2]), i);
    normal.set(turn(mesh.normal[i], mesh.normal[i + 1], mesh.normal[i + 2]), i);
  }
  return { ...mesh, position, normal };
}

export function place(mesh: Mesh3D, f: Frame): Mesh3D {
  const d = (x: number, y: number, z: number): V3 => [f.ex[0] * x + f.ey[0] * y + f.n[0] * z, f.ex[1] * x + f.ey[1] * y + f.n[1] * z, f.ex[2] * x + f.ey[2] * y + f.n[2] * z];
  return mapped(mesh, (x, y, z) => {
    const p = d(x, y, z);
    return [f.o[0] + p[0], f.o[1] + p[1], f.o[2] + p[2]];
  }, d);
}

/** Turned by `a` (radians) about (px, py) in its own plane, then moved. */
export function turned(mesh: Mesh3D, a: number, px: number, py: number, dx = 0, dy = 0, k = 1, dz = 0): Mesh3D {
  const c = Math.cos(a), s = Math.sin(a);
  return mapped(mesh, (x, y, z) => {
    const u = (x - px) * k, v = (y - py) * k;
    return [px + dx + c * u - s * v, py + dy + s * u + c * v, z + dz];
  }, (x, y, z) => [c * x - s * y, s * x + c * y, z]);
}

/** The part of a mesh with side * x >= 0: a piece is scored down its middle. */
export function half(mesh: Mesh3D, side: -1 | 1): Mesh3D {
  const attrs = [[mesh.position, 3], [mesh.normal, 3], [mesh.uv, 2], [mesh.paperMm, 2], [mesh.edgeMm, 1]] as const;
  const out: number[][] = attrs.map(() => []);
  const index: number[] = [];
  const vertex = (i: number) => attrs.map(([a, n]) => Array.from(a.subarray(i * n, i * n + n)));
  const groups = mesh.groups.map((g) => {
    const start = index.length;
    for (let t = g.start; t < g.start + g.count; t += 3) {
      const tri = [0, 1, 2].map((k) => vertex(mesh.index[t + k]));
      const poly: number[][][] = [];
      for (let k = 0; k < 3; k++) {
        const a = tri[k], b = tri[(k + 1) % 3];
        const da = a[0][0] * side, db = b[0][0] * side;
        if (da >= 0) poly.push(a);
        if (da >= 0 !== db >= 0) {
          const w = da / (da - db);
          poly.push(a.map((v, j) => v.map((x, m) => x + (b[j][m] - x) * w)));
        }
      }
      if (poly.length < 3) continue;
      const at = out[0].length / 3;
      for (const p of poly) p.forEach((v, j) => out[j].push(...v));
      for (let k = 1; k < poly.length - 1; k++) index.push(at, at + k, at + k + 1);
    }
    return { part: g.part, start, count: index.length - start };
  });
  return {
    position: new Float32Array(out[0]), normal: new Float32Array(out[1]), uv: new Float32Array(out[2]), paperMm: new Float32Array(out[3]), edgeMm: new Float32Array(out[4]),
    index: new Uint32Array(index), groups,
  };
}

/** A finger from its tip `a` to the hand `b`: a solid, for the renderer's glue material. */
export function finger(a: V3, b: V3, r0: number, r1: number): { position: Float32Array; normal: Float32Array; index: Uint32Array } {
  const sub = (p: V3, q: V3): V3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const unit = (p: V3): V3 => { const l = Math.hypot(...p) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };
  const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const d = unit(sub(b, a)), s = unit(cross(d, [0.3, 0.2, 0.93])), t = cross(d, s);
  const len = Math.hypot(...sub(b, a));
  const N = 28, position: number[] = [], normal: number[] = [], index: number[] = [];
  const rows: [number, number][] = [];
  // (along, radius): a round tip, a slight knuckle, then thicker towards the hand
  for (let i = 0; i <= 8; i++) { const g = (i / 8) * (Math.PI / 2); rows.push([r0 * (1 - Math.cos(g)), Math.max(0.05, r0 * Math.sin(g))]); }
  for (let i = 1; i <= 24; i++) {
    const u = i / 24;
    rows.push([r0 + (len - r0) * u, r0 + (r1 - r0) * u + 0.9 * Math.exp(-(((u - 0.34) / 0.06) ** 2)) - 0.35 * Math.exp(-(((u - 0.22) / 0.07) ** 2))]);
  }
  rows.forEach(([x, r], j) => {
    for (let i = 0; i <= N; i++) {
      const g = (i / N) * Math.PI * 2, c = Math.cos(g), sn = Math.sin(g);
      const out: V3 = [s[0] * c + t[0] * sn, s[1] * c + t[1] * sn, s[2] * c + t[2] * sn];
      position.push(a[0] + d[0] * x + out[0] * r, a[1] + d[1] * x + out[1] * r, a[2] + d[2] * x + out[2] * r);
      const lean = j < 8 ? 1 - j / 8 : 0;
      normal.push(...unit([out[0] * (1 - lean) - d[0] * lean, out[1] * (1 - lean) - d[1] * lean, out[2] * (1 - lean) - d[2] * lean]));
      if (j && i) {
        const q = j * (N + 1) + i, p = q - (N + 1);
        index.push(p - 1, p, q, p - 1, q, q - 1);
      }
    }
  });
  return { position: new Float32Array(position), normal: new Float32Array(normal), index: new Uint32Array(index) };
}
