/**
 * A small hand-made scene (100 x 140 mm) to judge and measure the tracer without a project: a white card on wood with
 * overlapping papers, one curled corner, one piece on foam, one thin sheet that lets the print below show through.
 */
import type { RtMaterial, RtMesh, RtScene, RtTexture, V3 } from './scene';

type Lift = (x: number, y: number) => number;

/**
 * A sheet of paper as a closed solid: front, back and cut edge. `outline` is a closed polygon that is star-shaped about
 * its centre (enough for tests; real pieces come from scene3d). `z` = height of its underside.
 */
export function sheet(o: { outline: [number, number][]; z: number; thick: number; lift?: Lift; front: number; back: number; edge: number; rings?: number }): RtMesh[] {
  const n = o.outline.length;
  const rings = o.rings ?? 24;
  const cx = o.outline.reduce((s, p) => s + p[0], 0) / n;
  const cy = o.outline.reduce((s, p) => s + p[1], 0) / n;
  const lift: Lift = o.lift ?? (() => 0);
  const normal = (x: number, y: number): V3 => {
    const e = 0.05;
    const gx = (lift(x + e, y) - lift(x - e, y)) / (2 * e), gy = (lift(x, y + e) - lift(x, y - e)) / (2 * e);
    const l = Math.hypot(gx, gy, 1);
    return [-gx / l, -gy / l, 1 / l];
  };
  const count = 1 + rings * n;
  const face = (side: 1 | -1): RtMesh => {
    const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), uvs = new Float32Array(count * 2);
    const put = (i: number, x: number, y: number): void => {
      const N = normal(x, y), h = side > 0 ? o.thick : 0;
      positions.set([x + N[0] * h, y + N[1] * h, o.z + lift(x, y) + N[2] * h], i * 3);
      normals.set([N[0] * side, N[1] * side, N[2] * side], i * 3);
      uvs.set([x / 100, y / 140], i * 2);
    };
    put(0, cx, cy);
    for (let r = 1; r <= rings; r++) for (let k = 0; k < n; k++) put(1 + (r - 1) * n + k, cx + ((o.outline[k][0] - cx) * r) / rings, cy + ((o.outline[k][1] - cy) * r) / rings);
    const idx: number[] = [];
    for (let k = 0; k < n; k++) {
      const l = (k + 1) % n;
      idx.push(0, 1 + k, 1 + l);
      for (let r = 1; r < rings; r++) {
        const a = 1 + (r - 1) * n;
        idx.push(a + k, a + n + k, a + n + l, a + k, a + n + l, a + l);
      }
    }
    return { positions, normals, uvs, indices: new Uint32Array(idx), material: side > 0 ? o.front : o.back };
  };
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let k = 0; k < n; k++) {
    const p = o.outline[k], q = o.outline[(k + 1) % n];
    const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
    let nx = dy / l, ny = -dx / l;
    if (nx * ((p[0] + q[0]) / 2 - cx) + ny * ((p[1] + q[1]) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
    const b = pos.length / 3;
    for (const [x, y] of [p, q]) {
      const N = normal(x, y), z = o.z + lift(x, y);
      pos.push(x, y, z, x + N[0] * o.thick, y + N[1] * o.thick, z + N[2] * o.thick);
      nor.push(nx, ny, 0, nx, ny, 0);
    }
    idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
  }
  return [face(1), face(-1), { positions: new Float32Array(pos), normals: new Float32Array(nor), indices: new Uint32Array(idx), material: o.edge }];
}

/** Rectangle outline with points every `step` mm, turned by `deg` about its centre. */
export function rect(cx: number, cy: number, w: number, h: number, deg = 0, step = 2): [number, number][] {
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  const out: [number, number][] = [];
  const put = (x: number, y: number): void => void out.push([cx + x * c - y * s, cy + x * s + y * c]);
  const nx = Math.ceil(w / step), ny = Math.ceil(h / step);
  for (let i = 0; i < nx; i++) put(-w / 2 + (w * i) / nx, -h / 2);
  for (let i = 0; i < ny; i++) put(w / 2, -h / 2 + (h * i) / ny);
  for (let i = 0; i < nx; i++) put(w / 2 - (w * i) / nx, h / 2);
  for (let i = 0; i < ny; i++) put(-w / 2, h / 2 - (h * i) / ny);
  return out;
}

export function star(cx: number, cy: number, r0: number, r1: number, points: number, deg = 0): [number, number][] {
  const c: [number, number][] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + (deg * Math.PI) / 180, r = i % 2 ? r1 : r0;
    c.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return c.flatMap((p, i) => { const q = c[(i + 1) % c.length]; return Array.from({ length: 6 }, (_, k): [number, number] => [p[0] + ((q[0] - p[0]) * k) / 6, p[1] + ((q[1] - p[1]) * k) / 6]); });
}

const lin = (hex: string): V3 => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as V3;

/** Stripes and lines of print over 100 x 140 mm, to see print sharpness and show-through. */
function printed(): RtTexture {
  const width = 1000, height = 1400, data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const line = y % 40 < 7 && (x * 7 + Math.floor(y / 40) * 131) % 97 > 12;
    data.set(line ? [38, 36, 44, 255] : [244, 240, 230, 255], (y * width + x) * 4);
  }
  return { width, height, data };
}

/** Contact gap between sheets lying on each other, mm (paper is rough: it never touches everywhere). */
export const CONTACT_GAP = 0.02;

export function testScene(light: 'lamp' | 'raking' = 'lamp'): RtScene {
  const paper = (color: V3, transmit: number, thicknessMm: number, texture?: number): RtMaterial => ({ color, transmit, thicknessMm, texture, roughness: 0.5, f0: 0.04, tooth: 0.022 });
  const T = { card: 0.3, sheet: 0.12, thin: 0.07 };
  const mats: RtMaterial[] = [
    { color: lin('#8a6242'), transmit: 0, thicknessMm: 1, roughness: 0.35, f0: 0.04, tooth: 0.02 }, // 0 table
    paper(lin('#f3f0e8'), 0.03, T.card), // 1 white card
    paper([1, 1, 1], 0.14, T.sheet, 0), // 2 printed page
    paper(lin('#c22a2e'), 0.14, T.sheet), // 3 red paper
    paper(lin('#2f7d4a'), 0.03, T.card), // 4 green card
    paper(lin('#f6f4ee'), 0.45, T.thin), // 5 thin white tissue
    paper(lin('#f3f0e8'), 0.14, T.sheet), // 6 back of printed page
    { color: lin('#f4f1ea'), transmit: 0, thicknessMm: 1, roughness: 0.6, f0: 0.04, tooth: 0 }, // 7 white core at a cut edge
    { color: lin('#e8e6df'), transmit: 0, thicknessMm: 1, roughness: 0.8, f0: 0.04, tooth: 0 }, // 8 foam
  ];
  const meshes: RtMesh[] = [{
    positions: new Float32Array([-300, -300, 0, 400, -300, 0, 400, 440, 0, -300, 440, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), material: 0,
  }];
  const g = CONTACT_GAP;
  const top = g + T.card;
  meshes.push(...sheet({ outline: rect(50, 70, 88, 126), z: g, thick: T.card, front: 1, back: 1, edge: 7, rings: 6 }));
  // printed page with its lower right corner curling up 14 mm
  const corner: Lift = (x, y) => { const d = (x + y * 0.9 - 100) / 1.345; return d > 0 ? Math.min(40, (d * d) / 42) : 0; };
  meshes.push(...sheet({ outline: rect(42, 56, 56, 74, -4, 1), z: top + g, thick: T.sheet, lift: corner, front: 2, back: 6, edge: 7, rings: 60 }));
  meshes.push(...sheet({ outline: rect(32, 34, 34, 26, 9), z: top + 2 * g + T.sheet, thick: T.sheet, front: 3, back: 3, edge: 7, rings: 6 }));
  // green star on 1.5 mm foam
  meshes.push(...sheet({ outline: rect(68, 34, 9, 9), z: top + g, thick: 1.5, front: 8, back: 8, edge: 8, rings: 2 }));
  meshes.push(...sheet({ outline: star(68, 34, 16, 8, 5, -18), z: top + 2 * g + 1.5, thick: T.card, front: 4, back: 4, edge: 7, rings: 6 }));
  meshes.push(...sheet({ outline: rect(30, 74, 30, 22, -12, 1), z: top + 2 * g + T.sheet, thick: T.thin, lift: (x, y) => corner(x, y) * 1.03, front: 5, back: 5, edge: 7, rings: 30 }));
  // a flat stack at the bottom: three cards, each 0.3 mm
  for (let i = 0; i < 3; i++) meshes.push(...sheet({ outline: rect(34, 114, 40 - i * 11, 22 - i * 6, 6 - i * 4), z: top + g + i * (T.card + g), thick: T.card, front: 1, back: 1, edge: 7, rings: 6 }));
  const lamp = (azDeg: number, elDeg: number, dist: number, half: number, rad: V3): RtScene['lights'][number] => {
    const a = (azDeg * Math.PI) / 180, e = (elDeg * Math.PI) / 180;
    const d: V3 = [Math.cos(a) * Math.cos(e), -Math.sin(a) * Math.cos(e), Math.sin(e)];
    const u: V3 = [Math.sin(a) * half, Math.cos(a) * half, 0];
    const v: V3 = [-Math.cos(a) * Math.sin(e) * half, Math.sin(a) * Math.sin(e) * half, Math.cos(e) * half];
    return { center: [50 + d[0] * dist, 70 + d[1] * dist, d[2] * dist], u, v, dir: [-d[0], -d[1], -d[2]], radiance: rad };
  };
  return {
    meshes, materials: mats, textures: [printed()],
    lights: [light === 'lamp' ? lamp(135, 48, 600, 60, [40, 37, 32]) : lamp(65, 11, 700, 25, [900, 880, 840])],
    env: light === 'lamp' ? { zenith: [0.32, 0.33, 0.36], horizon: [0.16, 0.16, 0.17] } : { zenith: [0.07, 0.07, 0.075], horizon: [0.04, 0.04, 0.04] },
    view: { x: 0, y: 0, width: 100, height: 140 }, cameraHeightMm: 450, seed: 7,
  };
}
