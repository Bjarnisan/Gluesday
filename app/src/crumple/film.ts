/**
 * EXPERIMENT (crumple it): the choreography. Turns the precomputed story into meshes and camera shots for the film and
 * the stills. Page: crumple.html (dev server only, not part of the app or its build).
 */
import { writeWebm, type Chunk } from '../film/webm';
import { creaseMap } from './creaseMap';
import { creaseLines, parseStory, type Story, type StoryFrame } from './data';
import { STRIDE, View, type Mesh, type Shot, type V3 } from './view';

const CW = 127;
const CH = 177.8;
export const FPS = 24;
export const DURATION = 17;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

type M3 = number[];
const rotAxis = (ax: V3, a: number): M3 => {
  const l = Math.hypot(...ax);
  const [x, y, z] = [ax[0] / l, ax[1] / l, ax[2] / l];
  const c = Math.cos(a);
  const s = Math.sin(a);
  const k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
};

interface Loose {
  /** uv centre and radius in card widths */
  disc: [number, number, number];
  /** where it still holds (card mm), how far it swings (rad) and lifts off the card (rad) */
  hinge: [number, number];
  swing: number;
  lift: number;
}
const BIG: Loose = { disc: [0.19, 0.15, 0.137], hinge: [-39.8, 74], swing: 0.85, lift: 0.34 };
const SMALL: Loose = { disc: [0.83, 0.3, 0.082], hinge: [41.5, 41], swing: -1.15, lift: 0.5 };
const BAUBLE: Loose = { disc: [0.46, 0.6, 0.0425], hinge: [-5.1, -12.6], swing: 1.0, lift: 0.28 };
const SLOTS = [BIG, SMALL, BAUBLE];
export const looseOfSkill = (skill: number): Loose[] => (skill < 0.25 ? SLOTS : skill < 0.75 ? [BIG] : []);

interface Grid {
  uv: number[];
  mm: [number, number][];
  tris: number[];
}

export class Scene {
  readonly view = new View();
  /** how much of a crease shows on this hand's paper */
  private harm = 1;
  private vertFaces: number[][];
  private boundary: [number, number][] = [];
  private pieceTris: number[] = [];
  private table: Mesh;
  private bin: Mesh;
  private loose: { spec: Loose; grid: Grid; bary: ReturnType<Scene['barycentric']>[]; frame: ReturnType<Scene['barycentric']>[] }[] = [];
  private live: Mesh[] = [];
  readonly flat: Float32Array;
  readonly squeeze: StoryFrame[];
  readonly open: StoryFrame[];
  readonly smooth: StoryFrame[];

  constructor(readonly story: Story, readonly skill: number, images: Record<'full' | 'loose' | 'small' | 'masks', ImageBitmap>) {
    const { n, mat, tris } = story;
    this.view.setImage('uFull', images.full);
    this.view.setImage('uBase', images.loose);
    this.view.setImage('uBase2', images.small);
    this.view.setImage('uMask', images.masks);
    const cracking = skill < 0.25 ? 1.35 : skill < 0.75 ? 0.82 : 0;
    this.harm = skill < 0.25 ? 1 : skill < 0.75 ? 0.85 : 0.45;
    this.view.relief = skill < 0.25 ? 0.85 : skill < 0.75 ? 0.52 : 0.34;
    this.view.setImage('uCrease', { data: creaseMap(creaseLines(story), CW, CH, 1500, 2100, cracking), w: 1500, h: 2100 });
    this.vertFaces = Array.from({ length: n }, () => []);
    const seen = new Map<number, number>();
    for (let t = 0; t < tris.length / 3; t++)
      for (let e = 0; e < 3; e++) {
        const a = tris[t * 3 + e];
        const b = tris[t * 3 + ((e + 1) % 3)];
        this.vertFaces[a].push(t);
        const k = Math.min(a, b) * n + Math.max(a, b);
        if (seen.has(k)) seen.delete(k);
        else seen.set(k, t * 3 + e);
      }
    for (const at of seen.values()) this.boundary.push([tris[at], tris[at - (at % 3) + ((at + 1) % 3)]]);
    const c = new OffscreenCanvas(300, 420);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(images.masks, 0, 0, 300, 420);
    const mask = g.getImageData(0, 0, 300, 420).data;
    const inMask = (x: number, y: number) => mask[(Math.min(419, Math.max(0, Math.round((0.5 - y / CH) * 420))) * 300 + Math.min(299, Math.max(0, Math.round((x / CW + 0.5) * 300)))) * 4 + 1] > 40;
    for (let t = 0; t < tris.length / 3; t++) {
      const v = [0, 1, 2].map((e) => tris[t * 3 + e]);
      const cx = (mat[v[0] * 2] + mat[v[1] * 2] + mat[v[2] * 2]) / 3;
      const cy = (mat[v[0] * 2 + 1] + mat[v[1] * 2 + 1] + mat[v[2] * 2 + 1]) / 3;
      if (inMask(cx, cy) || v.some((i) => inMask(mat[i * 2], mat[i * 2 + 1]))) this.pieceTris.push(t);
    }
    this.flat = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.flat.set([mat[i * 2], mat[i * 2 + 1], 0.25], i * 3);
    this.squeeze = story.frames.filter((f) => f.phase === 'squeeze');
    this.open = story.frames.filter((f) => f.phase === 'open');
    this.smooth = story.frames.filter((f) => f.phase === 'smooth');
    // the solver presses on the table before it straightens the edges, so a ridge can end up a hair under it
    for (const f of [...this.open, ...this.smooth]) for (let i = 2; i < f.pos.length; i += 3) f.pos[i] = Math.max(0.15, f.pos[i]);
    this.table = quadMesh(3, -0.1, 900);
    this.bin = binMesh([152, 92], 78, 92);
    for (const spec of looseOfSkill(skill)) {
      const R = spec.disc[2] * CW;
      const cx = (spec.disc[0] - 0.5) * CW;
      const cy = (0.5 - spec.disc[1]) * CH;
      const N = 16;
      const grid: Grid = { uv: [], mm: [], tris: [] };
      for (let j = 0; j <= N; j++)
        for (let i = 0; i <= N; i++) {
          const x = cx - R + (2 * R * i) / N;
          const y = cy - R + (2 * R * j) / N;
          grid.mm.push([x, y]);
          grid.uv.push(x / CW + 0.5, 0.5 - y / CH);
          if (i < N && j < N) {
            const a = j * (N + 1) + i;
            grid.tris.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1);
          }
        }
      const [hx, hy] = spec.hinge;
      this.loose.push({
        spec,
        grid,
        bary: grid.mm.map(([x, y]) => this.barycentric(x, y)),
        frame: [this.barycentric(hx, hy), this.barycentric(hx - 3, hy), this.barycentric(hx + 3, hy), this.barycentric(hx, hy - 3), this.barycentric(hx, hy + 3)],
      });
    }
  }

  private barycentric(x: number, y: number): { v: [number, number, number]; w: [number, number, number] } {
    const { mat, tris } = this.story;
    x = Math.max(-CW / 2 + 0.01, Math.min(CW / 2 - 0.01, x));
    y = Math.max(-CH / 2 + 0.01, Math.min(CH / 2 - 0.01, y));
    let best = { v: [0, 0, 0] as [number, number, number], w: [1, 0, 0] as [number, number, number] };
    let score = -Infinity;
    for (let t = 0; t < tris.length; t += 3) {
      const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]];
      if (Math.abs(mat[a * 2] - x) > 8 || Math.abs(mat[a * 2 + 1] - y) > 8) continue;
      const d = (mat[b * 2 + 1] - mat[c * 2 + 1]) * (mat[a * 2] - mat[c * 2]) + (mat[c * 2] - mat[b * 2]) * (mat[a * 2 + 1] - mat[c * 2 + 1]);
      const u = ((mat[b * 2 + 1] - mat[c * 2 + 1]) * (x - mat[c * 2]) + (mat[c * 2] - mat[b * 2]) * (y - mat[c * 2 + 1])) / d;
      const v = ((mat[c * 2 + 1] - mat[a * 2 + 1]) * (x - mat[c * 2]) + (mat[a * 2] - mat[c * 2]) * (y - mat[c * 2 + 1])) / d;
      const s = Math.min(u, v, 1 - u - v);
      if (s > score) (score = s), (best = { v: [a, b, c], w: [u, v, 1 - u - v] });
    }
    return best;
  }

  /** The sheet, the raised pieces, the cut edge and the loose pieces for these vertex positions. */
  card(pos: Float32Array, crease: Float32Array | null, letGo: number): Mesh[] {
    this.view.drop(this.live);
    const { n, mat, tris } = this.story;
    const nt = tris.length / 3;
    const face = new Float32Array(nt * 3);
    const unit = new Float32Array(nt * 3);
    for (let t = 0; t < nt; t++) {
      const a = tris[t * 3] * 3, b = tris[t * 3 + 1] * 3, c = tris[t * 3 + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z) || 1;
      face.set([x, y, z], t * 3);
      unit.set([x / l, y / l, z / l], t * 3);
    }
    const vn = new Float32Array(n * 3);
    for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) for (let k = 0; k < 3; k++) vn[tris[t * 3 + e] * 3 + k] += face[t * 3 + k];
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(vn[i * 3], vn[i * 3 + 1], vn[i * 3 + 2]) || 1;
      for (let k = 0; k < 3; k++) vn[i * 3 + k] /= l;
    }
    // corner normals: smooth over a facet, hard over a ridge (more than ~32 degrees)
    const corner = new Float32Array(nt * 9);
    for (let t = 0; t < nt; t++)
      for (let e = 0; e < 3; e++) {
        let x = 0, y = 0, z = 0;
        for (const f of this.vertFaces[tris[t * 3 + e]]) {
          if (unit[f * 3] * unit[t * 3] + unit[f * 3 + 1] * unit[t * 3 + 1] + unit[f * 3 + 2] * unit[t * 3 + 2] < 0.85) continue;
          x += face[f * 3];
          y += face[f * 3 + 1];
          z += face[f * 3 + 2];
        }
        const l = Math.hypot(x, y, z) || 1;
        corner.set([x / l, y / l, z / l], t * 9 + e * 3);
      }
    const cr = (i: number) => (crease ? clamp((crease[i] - 0.3) / 1.0) * this.harm : 0);
    const mesh = (list: ArrayLike<number>, lift: number, kind: number): Mesh => {
      const data = new Float32Array(list.length * 3 * STRIDE);
      let o = 0;
      for (let q = 0; q < list.length; q++) {
        const t = list[q];
        for (let e = 0; e < 3; e++) {
          const i = tris[t * 3 + e];
          data[o] = pos[i * 3] + vn[i * 3] * lift;
          data[o + 1] = pos[i * 3 + 1] + vn[i * 3 + 1] * lift;
          data[o + 2] = pos[i * 3 + 2] + vn[i * 3 + 2] * lift;
          data[o + 3] = corner[t * 9 + e * 3];
          data[o + 4] = corner[t * 9 + e * 3 + 1];
          data[o + 5] = corner[t * 9 + e * 3 + 2];
          data[o + 6] = mat[i * 2] / CW + 0.5;
          data[o + 7] = 0.5 - mat[i * 2 + 1] / CH;
          data[o + 8] = cr(i);
          o += STRIDE;
        }
      }
      return { data, count: list.length * 3, kind };
    };
    const all = Array.from({ length: nt }, (_, i) => i);
    const out = [mesh(all, 0, 0), mesh(this.pieceTris, 0.5, 1)];
    // the white core where the card was cut
    const edge = new Verts();
    for (const [a, b] of this.boundary) {
      const p = (i: number, d: number): V3 => [pos[i * 3] - vn[i * 3] * d, pos[i * 3 + 1] - vn[i * 3 + 1] * d, pos[i * 3 + 2] - vn[i * 3 + 2] * d];
      const side: V3 = [pos[b * 3 + 1] - pos[a * 3 + 1], pos[a * 3] - pos[b * 3], 0];
      const l = Math.hypot(...side) || 1;
      const nr: V3 = [side[0] / l, side[1] / l, 0.3];
      edge.quad(p(a, 0), p(b, 0), p(b, 0.35), p(a, 0.35), nr);
    }
    out.push(edge.mesh(5));
    for (const L of this.loose) out.push(this.looseMesh(L, pos, vn, letGo));
    this.live = out;
    this.view.loose = SLOTS.flatMap((spec) => {
      return this.loose.some((l) => l.spec === spec) ? [...spec.disc, letGo > 0.02 ? 1 : 0] : [0, 0, 0, 0];
    });
    return out;
  }

  private looseMesh(L: Scene['loose'][number], pos: Float32Array, vn: Float32Array, letGo: number): Mesh {
    const at = (b: ReturnType<Scene['barycentric']>, src: Float32Array): V3 => [0, 1, 2].map((k) => b.v.reduce((s, i, j) => s + src[i * 3 + k] * b.w[j], 0)) as V3;
    const unit = (a: V3): V3 => {
      const l = Math.hypot(...a) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    };
    const [h, x0, x1, y0, y1] = L.frame.map((b) => at(b, pos));
    const T = unit([x1[0] - x0[0], x1[1] - x0[1], x1[2] - x0[2]]);
    const B0: V3 = [y1[0] - y0[0], y1[1] - y0[1], y1[2] - y0[2]];
    const N = unit([T[1] * B0[2] - T[2] * B0[1], T[2] * B0[0] - T[0] * B0[2], T[0] * B0[1] - T[1] * B0[0]]);
    const B: V3 = [N[1] * T[2] - N[2] * T[1], N[2] * T[0] - N[0] * T[2], N[0] * T[1] - N[1] * T[0]];
    const { spec, grid } = L;
    const R = spec.disc[2] * CW;
    const [hx, hy] = spec.hinge;
    const cx = (spec.disc[0] - 0.5) * CW - hx;
    const cy = (0.5 - spec.disc[1]) * CH - hy;
    const sw = spec.swing * letGo;
    const c = Math.cos(sw), s = Math.sin(sw);
    const dl = Math.hypot(cx, cy);
    const d: [number, number] = [(cx * c - cy * s) / dl, (cx * s + cy * c) / dl];
    const pts: V3[] = grid.mm.map(([mx, my], i) => {
      const base = at(L.bary[i], pos);
      const nb = at(L.bary[i], vn);
      const attached: V3 = [base[0] + nb[0] * 0.6, base[1] + nb[1] * 0.6, base[2] + nb[2] * 0.6];
      if (letGo <= 0) return attached;
      const qx = mx - hx, qy = my - hy;
      const rx = qx * c - qy * s, ry = qx * s + qy * c;
      const along = rx * d[0] + ry * d[1];
      const bend = spec.lift * clamp(along / (R * 1.7));
      const flat = along * Math.cos(bend) - along;
      const vx = rx + d[0] * flat, vy = ry + d[1] * flat;
      const up = 0.8 + Math.max(0, along) * Math.sin(bend);
      const p: V3 = [h[0] + T[0] * vx + B[0] * vy + N[0] * up, h[1] + T[1] * vx + B[1] * vy + N[1] * up, h[2] + T[2] * vx + B[2] * vy + N[2] * up];
      const out = lerp3(attached, p, letGo);
      out[2] = Math.max(out[2], 0.5);
      return out;
    });
    const nor: V3[] = pts.map(() => [0, 0, 0]);
    for (let t = 0; t < grid.tris.length; t += 3) {
      const [a, b, e] = [pts[grid.tris[t]], pts[grid.tris[t + 1]], pts[grid.tris[t + 2]]];
      const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v: V3 = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
      const f: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (let k = 0; k < 3; k++) for (let m = 0; m < 3; m++) nor[grid.tris[t + k]][m] += f[m];
    }
    const data = new Float32Array(grid.tris.length * STRIDE);
    grid.tris.forEach((i, o) => data.set([...pts[i], ...unit(nor[i]), grid.uv[i * 2], grid.uv[i * 2 + 1], 0], o * STRIDE));
    return { data, count: grid.tris.length, kind: 2, disc: spec.disc };
  }

  /** `pos` turned about its centre by `m` and put with its centre at `c` (and never through the table). */
  place(pos: Float32Array, m: M3, c: V3): Float32Array {
    const n = pos.length / 3;
    let mx = 0, my = 0, mz = 0;
    for (let i = 0; i < n; i++) (mx += pos[i * 3]), (my += pos[i * 3 + 1]), (mz += pos[i * 3 + 2]);
    (mx /= n), (my /= n), (mz /= n);
    const out = new Float32Array(n * 3);
    let low = Infinity;
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3] - mx, y = pos[i * 3 + 1] - my, z = pos[i * 3 + 2] - mz;
      out[i * 3] = m[0] * x + m[1] * y + m[2] * z + c[0];
      out[i * 3 + 1] = m[3] * x + m[4] * y + m[5] * z + c[1];
      out[i * 3 + 2] = m[6] * x + m[7] * y + m[8] * z + c[2];
      low = Math.min(low, out[i * 3 + 2]);
    }
    if (low < 0.3) for (let i = 0; i < n; i++) out[i * 3 + 2] += 0.3 - low;
    return out;
  }

  private sample(list: StoryFrame[], u: number): { pos: Float32Array; crease: Float32Array; a: StoryFrame } {
    const f = clamp(u) * (list.length - 1);
    const i = Math.min(list.length - 2, Math.floor(f));
    const k = f - i;
    const a = list[i], b = list[i + 1];
    const pos = new Float32Array(a.pos.length);
    for (let j = 0; j < pos.length; j++) pos[j] = a.pos[j] + (b.pos[j] - a.pos[j]) * k;
    const crease = new Float32Array(a.crease.length);
    for (let j = 0; j < crease.length; j++) crease[j] = a.crease[j] + (b.crease[j] - a.crease[j]) * k;
    return { pos, crease, a: k < 0.5 ? a : b };
  }

  private meanZ(pos: Float32Array): number {
    let z = 0, low = Infinity;
    for (let i = 2; i < pos.length; i += 3) (z += pos[i]), (low = Math.min(low, pos[i]));
    return z / (pos.length / 3) - low;
  }

  get final(): StoryFrame {
    return this.smooth[this.smooth.length - 1];
  }

  /** The shot at `t` seconds of the film. */
  shot(t: number): Shot {
    const sun: V3 = [-0.55, 0.45, 0.7];
    const base = { sun, lamp: 0.66, exposure: 0.99, fov: 0.62, hand: null as V3 | null };
    const home: V3 = [15, -22, 0];
    const held: V3 = [0, -5, 78];
    const end = this.squeeze[this.squeeze.length - 1].pos;
    const rest = this.meanZ(end);
    const ident = rotAxis([0, 0, 1], 0);
    const card = (pos: Float32Array, crease: Float32Array | null, letGo: number) => [this.table, ...this.card(pos, crease, letGo), this.bin];

    if (t < 1.5) {
      const u = ease(t / 1.5);
      return { ...base, meshes: card(this.flat, null, 0), eye: lerp3([0, -120, 385], [0, -125, 355], u), at: [12, 0, 0], focus: [20, 0, 0], radius: 230 };
    }
    if (t < 4.5) {
      // the squeeze, lifted off the table by the hand that is doing it
      const u = span(t, 1.5, 4.5);
      const q = this.sample(this.squeeze, u ** 0.85);
      const k = ease(span(t, 1.5, 1.95));
      for (let j = 0; j < q.pos.length; j++) q.pos[j] = lerp(this.flat[j], q.pos[j], k);
      let zs = 0;
      for (let j = 2; j < q.pos.length; j += 3) zs += q.pos[j];
      const lift = ease(span(u, 0.1, 0.95));
      const pos = this.place(q.pos, rotAxis([0, 0, 1], -0.5 * (1 - ease(u)) * ease(span(u, 0, 0.2))), lerp3([0, 0, zs / (q.pos.length / 3)], held, lift));
      const c = ease(span(u, 0.1, 1));
      return { ...base, meshes: card(pos, q.crease, 0), eye: lerp3([0, -125, 355], [0, -215, 260], c), at: lerp3([12, 0, 0], [2, -2, 58], c), focus: [10, 0, 30], radius: 210 };
    }
    const ball = this.squeeze[this.squeeze.length - 1];
    if (t < 6.1) {
      // held in the light and turned over
      const u = span(t, 4.5, 6.1);
      const m = rotAxis([0.25, 0.35, 0.9], -3.3 * (1 - ease(u * 1.05)));
      const bob = Math.sin(u * 5.5) * 2.5 * (1 - u);
      return { ...base, meshes: card(this.place(ball.pos, m, [held[0], held[1], held[2] + bob]), ball.crease, 0), eye: lerp3([0, -215, 260], [0, -168, 222], ease(u * 2.2)), at: lerp3([2, -2, 58], [0, -3, 76], ease(u * 2.2)), focus: [0, 0, 40], radius: 120 };
    }
    if (t < 9.1) {
      // tossed: up, off the rim of the bin, down, two small hops
      const s = t - 6.1;
      const rim: V3 = [76, 46, 92 + 29];
      const hops: [number, number, V3, V3, number][] = [
        [0, 0.55, held, rim, 26],
        [0.55, 1.2, rim, [34, -6, rest], 20],
        [1.2, 1.55, [34, -6, rest], [20, -18, rest], 17],
        [1.55, 1.75, [20, -18, rest], [home[0], home[1], rest], 4],
      ];
      let p: V3 = [home[0], home[1], rest];
      for (const [a, b, from, to, up] of hops) {
        if (s >= a && s < b) {
          const u = (s - a) / (b - a);
          p = lerp3(from, to, u);
          p[2] += up * 4 * u * (1 - u);
        }
      }
      const roll = 1 - clamp(s / 1.9);
      const m = rotAxis([0.45, 1, 0.3], s < 0.55 ? -4.2 * (s / 0.55) + 4.2 - 4.2 : -Math.PI * 4 * roll * roll);
      const early = rotAxis([0.45, 1, 0.3], -2.4 * Math.sin(Math.PI * clamp(s / 0.55)));
      const c = ease(span(t, 5.95, 6.5));
      const near: [V3, V3] = [[0, -168, 222], [0, -3, 76]];
      const d = ease(span(t, 8.3, 9.1));
      return {
        ...base,
        meshes: card(this.place(ball.pos, s < 0.55 ? early : m, p), ball.crease, 0),
        eye: lerp3(lerp3(near[0], [32, -270, 345], c), [18, -190, 235], d),
        at: lerp3(lerp3(near[1], [46, 18, 58], c), [18, -10, 30], d),
        focus: [40, 10, 40],
        radius: 190,
      };
    }
    if (t < 11.9) {
      // picked up and opened out
      const u = span(t, 9.1, 11.9);
      const q = this.sample(this.open, u);
      const back = 1 - ease(u / 0.4);
      for (let i = 0; i < q.pos.length; i += 3) {
        q.pos[i] += home[0] * back;
        q.pos[i + 1] += home[1] * back;
      }
      const c = ease(u / 0.6);
      return { ...base, meshes: card(this.place(q.pos, ident, this.centre(q.pos)), q.crease, ease(span(u, 0.55, 0.85))), eye: lerp3([18, -190, 235], [0, -125, 350], c), at: lerp3([18, -10, 30], [10, 0, 0], c), focus: [15, 0, 10], radius: 200 };
    }
    if (t < 14.5) {
      const u = span(t, 11.9, 14.5);
      const q = this.sample(this.smooth, u);
      const [px, py, down] = q.a.palm;
      const s = u * this.smooth.length;
      const leaving = span(s, 62, 68);
      const hand: V3 = leaving > 0 ? [px + 140 * leaving, py - 150 * leaving, 26 + 90 * leaving] : [px, py, 85 - 59 * down];
      return { ...base, spread: 0.17, lamp: 0.46, sun: [-0.45, -0.12, 0.62], meshes: card(q.pos, q.crease, 1), eye: [0, -125, 350], at: [10, 0, 0], focus: [15, 0, 0], radius: 210, hand };
    }
    // close, with the lamp low across the card
    const u = ease(span(t, 14.5, 17));
    const f = this.final;
    return {
      meshes: [this.table, ...this.card(f.pos, f.crease, 1)],
      sun: [-0.85, 0.3, 0.36 + 0.05 * u],
      lamp: 0.72,
      exposure: 0.97,
      fov: 0.5,
      hand: null,
      eye: lerp3([-38, -112, 215], [-30, -52, 178], u),
      at: lerp3([-12, 6, 0], [-20, 40, 0], u),
      focus: [-10, 20, 0],
      radius: 130,
    };
  }

  private centre(pos: Float32Array): V3 {
    let x = 0, y = 0, z = 0;
    const n = pos.length / 3;
    for (let i = 0; i < n; i++) (x += pos[i * 3]), (y += pos[i * 3 + 1]), (z += pos[i * 3 + 2]);
    return [x / n, y / n, z / n];
  }

  /** The finished card from straight above, as it would be printed. */
  printShot(): Shot {
    const f = this.final;
    const d = 2600;
    return { meshes: [this.table, ...this.card(f.pos, f.crease, 1)], eye: [0, 0, d], at: [0, 0, 0], up: [0, 1, 0], fov: 2 * Math.atan(86.9 / d), sun: [-0.6, 0.55, 0.5], lamp: 0.66, exposure: 0.99, focus: [0, 0, 0], radius: 115, hand: null };
  }

  closeShot(): Shot {
    const f = this.final;
    return { meshes: [this.table, ...this.card(f.pos, f.crease, 1)], eye: [-7, -34, 270], at: [-7, 29, 0], up: [0, 1, 0], fov: 0.49, sun: [-0.8, 0.45, 0.4], lamp: 0.72, exposure: 0.97, focus: [-7, 30, 0], radius: 95, hand: null };
  }
}

class Verts {
  private a: number[] = [];
  quad(p: V3, q: V3, r: V3, s: V3, n: V3): void {
    for (const v of [p, q, r, p, r, s]) this.a.push(...v, ...n, 0, 0, 0);
  }
  tri(p: V3[], n: V3[]): void {
    p.forEach((v, i) => this.a.push(...v, ...n[i], 0, 0, 0));
  }
  mesh(kind: number): Mesh {
    return { data: new Float32Array(this.a), count: this.a.length / STRIDE, kind };
  }
}

function quadMesh(kind: number, z: number, r: number): Mesh {
  const v = new Verts();
  v.quad([-r, -r, z], [r, -r, z], [r, r, z], [-r, r, z], [0, 0, 1]);
  return v.mesh(kind);
}

/** A small sheet-metal waste bin: wall, inside, rolled rim. */
function binMesh(at: [number, number], r: number, h: number): Mesh {
  const v = new Verts();
  const K = 96;
  const ring = (i: number) => (i / K) * Math.PI * 2;
  const p = (a: number, rr: number, z: number): V3 => [at[0] + Math.cos(a) * rr, at[1] + Math.sin(a) * rr, z];
  const out = (a: number, s = 1): V3 => [Math.cos(a) * s, Math.sin(a) * s, 0];
  for (let i = 0; i < K; i++) {
    const a = ring(i), b = ring(i + 1);
    for (const [rr, z0, z1, s] of [[r, 0, h, 1], [r - 1.2, 1, h, -1]]) {
      v.tri([p(a, rr, z0), p(b, rr, z0), p(b, rr, z1)], [out(a, s), out(b, s), out(b, s)]);
      v.tri([p(a, rr, z0), p(b, rr, z1), p(a, rr, z1)], [out(a, s), out(b, s), out(a, s)]);
    }
    v.tri([p(a, 0, 1), p(a, r - 1, 1), p(b, r - 1, 1)], [[0, 0, 1], [0, 0, 1], [0, 0, 1]]);
    const M = 12;
    for (let j = 0; j < M; j++) {
      const c = (j / M) * Math.PI * 2, d = ((j + 1) / M) * Math.PI * 2;
      const q = (th: number, ph: number): [V3, V3] => [p(th, r - 0.6 + Math.cos(ph) * 3.2, h + Math.sin(ph) * 3.2), [Math.cos(th) * Math.cos(ph), Math.sin(th) * Math.cos(ph), Math.sin(ph)]];
      const [q0, q1, q2, q3] = [q(a, c), q(b, c), q(b, d), q(a, d)];
      v.tri([q0[0], q1[0], q2[0]], [q0[1], q1[1], q2[1]]);
      v.tri([q0[0], q2[0], q3[0]], [q0[1], q2[1], q3[1]]);
    }
  }
  return v.mesh(4);
}

// ---- the page --------------------------------------------------------------------------------------------------------
async function image(url: string): Promise<ImageBitmap> {
  return createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none' });
}
const b64 = (u: Uint8Array) => {
  let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
};

async function load(skill: string): Promise<Scene> {
  const story = parseStory(await (await fetch(`/crumple-data/story_${skill}.bin`)).arrayBuffer());
  const [full, loose, small, masks] = await Promise.all(['card_full', 'card_loose', 'card_small', 'masks'].map((n) => image(`/crumple-data/${n}.png`)));
  return new Scene(story, Number(skill), { full, loose, small, masks });
}

async function film(scene: Scene, W: number, H: number, bitrate: number, log: (s: string) => void): Promise<string> {
  const chunks: Chunk[] = [];
  const enc = new VideoEncoder({
    output: (c) => {
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
    },
    error: (e) => log(e.message),
  });
  enc.configure({ codec: 'vp09.00.10.08', width: W, height: H, bitrate, framerate: FPS });
  const n = Math.round(DURATION * FPS);
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    scene.view.render(scene.shot(i / FPS), W, H, 2, 48);
    const f = new VideoFrame(scene.view.canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    enc.encode(f, { keyFrame: i % 48 === 0 });
    f.close();
    if (i % 48 === 0) log(`frame ${i}/${n}, ${((performance.now() - t0) / (i + 1)).toFixed(0)} ms a frame`);
    await new Promise((r) => setTimeout(r, 0));
  }
  await enc.flush();
  return b64(writeWebm(chunks, { width: W, height: H, codec: 'V_VP9', durationMs: (n * 1000) / FPS }));
}

declare global {
  interface Window {
    crumple?: {
      frame(t: number, w?: number, h?: number): string;
      print(w: number, h: number): string;
      close(w: number, h: number): string;
      film(w: number, h: number, bitrate: number): Promise<string>;
      timing: () => number;
    };
  }
}

const skill = new URLSearchParams(location.search).get('skill') ?? '0.5';
load(skill).then((scene) => {
  document.body.appendChild(scene.view.canvas);
  const png = () => scene.view.canvas.toDataURL('image/png').split(',')[1];
  let ms = 0;
  const run = (s: Shot, w: number, h: number, ss: number, samples: number) => {
    const t0 = performance.now();
    scene.view.render(s, w, h, ss, samples);
    ms = performance.now() - t0;
    return png();
  };
  window.crumple = {
    frame: (t, w = 1280, h = 720) => run(scene.shot(t), w, h, 2, 48),
    print: (w, h) => run(scene.printShot(), w, h, 2, 96),
    close: (w, h) => run(scene.closeShot(), w, h, 2, 96),
    film: (w, h, bitrate) => film(scene, w, h, bitrate, (s) => console.log(s)),
    timing: () => ms,
  };
});
