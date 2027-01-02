/**
 * Where the light sum of a card can change when only some of its sheets and solids do (ThreeRenderer.accumulate): what is seen there,
 * the shadows and glow they cast in every pass still to come, and the ring light's reach. Outside of it each pass gives the very same
 * value as before, so the old sum is kept there and only this part is summed again. No GL here.
 */
import type { Mesh3D, Scene3D } from '../scene3d';
import type { Spot } from './lighting';

/** World mm: x0, y0, z0, x1, y1, z1. */
export type Box = [number, number, number, number, number, number];

/**
 * As much of a card as changedBoxes reads. A sum is kept long after its card (that of another size, of the glare), and kept with all of it, it held
 * the pictures of every piece of an earlier card: up to a gigabyte on a full one.
 */
export type Seen = Pick<Scene3D, 'widthMm' | 'heightMm' | 'cardThicknessMm' | 'topMm' | 'roomMm' | 'table' | 'flatGlow' | 'leaves' | 'cracks' | 'lights' | 'ambientSh' | 'rig' | 'camera' | 'solids'> & {
  sheets: Pick<Scene3D['sheets'][number], 'id' | 'mesh' | 'meshVersion' | 'materialVersion' | 'castsShadow'>[];
  inks: (Pick<Scene3D['inks'][number], 'id' | 'sheet' | 'above' | 'toUv' | 'opacity' | 'under'> & { piece: { version: string } })[];
};
export function seenOf(s: Scene3D): Seen {
  const { widthMm, heightMm, cardThicknessMm, topMm, roomMm, table, flatGlow, leaves, cracks, lights, ambientSh, rig, camera, solids } = s;
  return {
    widthMm, heightMm, cardThicknessMm, topMm, roomMm, table, flatGlow, leaves, cracks, lights, ambientSh, rig, camera, solids,
    sheets: s.sheets.map(({ id, mesh, meshVersion, materialVersion, castsShadow }) => ({ id, mesh, meshVersion, materialVersion, castsShadow })),
    inks: s.inks.map(({ id, sheet, above, toUv, opacity, under, piece }) => ({ id, sheet, above, toUv, opacity, under, piece: { version: piece.version } })),
  };
}

const boxes = new WeakMap<ArrayLike<number> & object, Box>();
function boxOf(m: Pick<Mesh3D, 'position'>): Box | null {
  const p = m.position, had = boxes.get(p);
  if (had) return had;
  if (!p.length) return null;
  const b: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3)
    for (let c = 0; c < 3; c++) {
      if (p[i + c] < b[c]) b[c] = p[i + c];
      if (p[i + c] > b[c + 3]) b[c + 3] = p[i + c];
    }
  boxes.set(p, b);
  return b;
}

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Where mesh `a` became mesh `b`: the boxes of the triangles of each that have a vertex that changed. When the triangles are not the
 * same ones (another index), all of both. Empty: the very same mesh.
 */
export function changedParts(a: Mesh3D, b: Mesh3D): Box[] {
  const all = known.get(b) ?? [], had = all.find((q) => q.of.deref() === a);
  if (had) return had.parts;
  const parts = partsOf(a, b);
  known.set(b, [...all.filter((q) => q.of.deref()), { of: new WeakRef(a), parts }]);
  return parts;
}
/** What was found between two meshes, by the later one: looked for ahead (changedAhead), it is there when the picture asks. (Neither mesh is ever written to.) */
const known = new WeakMap<Mesh3D, { of: WeakRef<Mesh3D>; parts: Box[] }[]>();
/** What changedBoxes will look through mesh by mesh, one a step, for a card that is not in the picture yet. */
export function* changedAhead(was: Seen, now: Scene3D): Generator<void, void> {
  const before = new Map<string, Seen['sheets'][number] | Seen['solids'][number]>([...was.sheets, ...was.solids].map((q) => [q.id, q]));
  for (const b of [...now.sheets, ...now.solids]) {
    const a = before.get(b.id);
    if (!a || a.mesh === b.mesh) continue;
    // (what was painted anew counts with all of it)
    if ('materialVersion' in a && 'materialVersion' in b && a.materialVersion !== b.materialVersion) yield void (boxOf(a.mesh), boxOf(b.mesh));
    else if (a.meshVersion !== b.meshVersion) yield void changedParts(a.mesh as Mesh3D, b.mesh as Mesh3D);
  }
}
function partsOf(a: Mesh3D, b: Mesh3D): Box[] {
  if (sameMesh(a, b)) return [];
  const whole = [boxOf(a), boxOf(b)].filter((x): x is Box => !!x);
  const nv = a.position.length / 3;
  if (b.position.length !== a.position.length || !a.index || !b.index || a.index.length !== b.index.length) return whole;
  for (let i = 0; i < a.index.length; i++) if (a.index[i] !== b.index[i]) return whole;
  const x = a as unknown as Record<string, unknown>, y = b as unknown as Record<string, unknown>;
  const moved = new Uint8Array(nv);
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (k === 'index') continue;
    const u = x[k], v = y[k];
    if (u === v) continue;
    if (!ArrayBuffer.isView(u) || !ArrayBuffer.isView(v)) {
      if (!same(u, v)) return whole;
      continue;
    }
    const p = u as unknown as ArrayLike<number>, q = v as unknown as ArrayLike<number>, n = p.length / nv;
    // (an array not per vertex: all of it)
    if (p.length !== q.length || !Number.isInteger(n) || n < 1) return whole;
    for (let i = 0; i < p.length; i++) if (p[i] !== q[i] && !(p[i] !== p[i] && q[i] !== q[i])) moved[Math.floor(i / n)] = 1;
  }
  const out: Box[] = [];
  for (const m of [a, b]) {
    const box: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], P = m.position, I = m.index!;
    for (let t = 0; t + 2 < I.length; t += 3) {
      if (!moved[I[t]] && !moved[I[t + 1]] && !moved[I[t + 2]]) continue;
      for (let c = 0; c < 3; c++) {
        const j = 3 * I[t + c];
        for (let d = 0; d < 3; d++) (box[d] = Math.min(box[d], P[j + d])), (box[d + 3] = Math.max(box[d + 3], P[j + d]));
      }
    }
    if (box[0] <= box[3]) out.push(box);
  }
  return out;
}

/** The very same values: typed arrays element by element, the rest as JSON. (A mesh made again behind a new version is often the same.) */
export function sameMesh(a: object, b: object): boolean {
  if (a === b) return true;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  for (const k of keys) {
    const u = x[k], v = y[k];
    if (u === v) continue;
    if (ArrayBuffer.isView(u) && ArrayBuffer.isView(v)) {
      const p = u as unknown as ArrayLike<number>, q = v as unknown as ArrayLike<number>;
      if (p.length !== q.length || u.constructor !== v.constructor) return false;
      for (let i = 0; i < p.length; i++) if (p[i] !== q[i] && !(p[i] !== p[i] && q[i] !== q[i])) return false;
    } else if (!same(u, v)) return false;
  }
  return true;
}

/**
 * The boxes of what differs between `was` and `now` (as it was and as it is), with how far each casts its shadow out beyond itself
 * (glue moves its own a little). Null: more than that differs (the lights, the card, the order of what is drawn), and the whole
 * sum is drawn again.
 */
export function changedBoxes(was: Seen, now: Seen, wasLooks?: ReadonlyMap<string, string>, looks?: ReadonlyMap<string, string>): { box: Box; out: number }[] | null {
  for (const k of ['widthMm', 'heightMm', 'cardThicknessMm', 'topMm', 'roomMm', 'table', 'flatGlow'] as const) if (was[k] !== now[k]) return null;
  if (was.leaves || now.leaves || was.cracks || now.cracks) return null;
  if (!same(was.lights, now.lights) || !same([...was.ambientSh], [...now.ambientSh]) || !same(was.rig, now.rig) || !same(was.camera, now.camera)) return null;
  // (what is drawn keeps its order: a sheet or solid more or less, or another order, and the sum starts again)
  const ids = (q: { id: string }[]) => q.map((x) => x.id).join('\n');
  if (ids(was.sheets) !== ids(now.sheets) || ids(was.solids) !== ids(now.solids)) return null;
  const out: { box: Box; out: number }[] = [];
  const put = (b: Box | null, glue: boolean) => b && out.push({ box: b, out: glue ? 1.6 * (b[5] - b[2]) : 0 });
  const add = (m: Pick<Mesh3D, 'position'>, glue: boolean) => put(boxOf(m), glue);
  // (where only the mesh changed: only the part of it that did)
  const part = (a: Mesh3D, b: Mesh3D, glue: boolean) => changedParts(a, b).forEach((x) => put(x, glue));
  const sheet = new Map(now.sheets.map((q) => [q.id, q])), wasSheet = new Map(was.sheets.map((q) => [q.id, q]));
  was.sheets.forEach((a, i) => {
    const b = now.sheets[i];
    // (`looks`: what it was painted with, its film too)
    if (a.materialVersion !== b.materialVersion || a.castsShadow !== b.castsShadow || wasLooks?.get(a.id) !== looks?.get(b.id)) add(a.mesh, false), add(b.mesh, false);
    else if (a.meshVersion !== b.meshVersion) part(a.mesh, b.mesh, false);
  });
  was.solids.forEach((a, i) => {
    const b = now.solids[i];
    if (a.above !== b.above || a.kind !== b.kind || !same([a.color, a.opacity, a.roughness, a.ior], [b.color, b.opacity, b.roughness, b.ior])) add(a.mesh, true), add(b.mesh, true);
    else if (a.meshVersion !== b.meshVersion) part(a.mesh as Mesh3D, b.mesh as Mesh3D, true);
  });
  // (what is drawn on a sheet: where that sheet is, then and now)
  const inks = (s: Seen) => new Map(s.inks.map((q) => [q.id, JSON.stringify([q.sheet, q.above, q.piece.version, q.toUv, q.opacity, q.under])]));
  const a = inks(was), b = inks(now);
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    if (a.get(id) === b.get(id)) continue;
    for (const [m, s] of [[a, wasSheet], [b, sheet]] as const) {
      const host = m.get(id) && s.get(JSON.parse(m.get(id)!)[0]);
      if (host) add(host.mesh, false);
    }
  }
  return out;
}

/** The convex hull of points (x, y), counter-clockwise. */
export function hull(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], hi: [number, number][] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop();
    hi.push(q);
  }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

/**
 * Where `box` (grown by `m` mm sideways) shades what lies under it, down to `zlow`, lit from `spot`: the box's own footprint and
 * all of its shadow. Null: the light is not above it (a lamp lower than the box), and its shadow has no bound.
 */
export function shadowOf(box: Box, m: number, spot: Spot | [number, number, number], zlow: number): [number, number][] | null {
  const [x0, y0, z0, x1, y1, z1] = box, X0 = x0 - m, Y0 = y0 - m, X1 = x1 + m, Y1 = y1 + m;
  const foot: [number, number][] = [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]];
  const [lx, ly, lz] = spot, point = spot.length === 4 && spot[3] === 1;
  if (!point) {
    if (!(lz > 0)) return null;
    const t = (z1 - zlow) / lz;
    return hull([...foot, ...foot.map(([x, y]) => [x - lx * t, y - ly * t] as [number, number])]);
  }
  if (!(lz > z1 + 1e-3)) return null;
  const pts: [number, number][] = [...foot];
  for (const [x, y] of foot) for (const z of [z0, z1]) {
    const k = (lz - zlow) / (lz - z);
    pts.push([lx + (x - lx) * k, ly + (y - ly) * k]);
  }
  return hull(pts);
}

/** A rectangle as a polygon. */
export const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/**
 * Which sum a picture goes on with: `s`, the one of its very key, or else `was`, the one of its size to start again in (or to keep in
 * part). `strict` (a file, an export, a photo): no sum that was kept in part from another card is taken, nor started again from, though
 * it has the very key. The hand's pictures have sums of their own (`held`).
 */
export function sumFor<S extends { key: string; w: number; h: number; held?: boolean; masked?: boolean }>(sums: readonly S[], key: string, w: number, h: number, held: boolean, strict: boolean): { s?: S; was?: S } {
  const mine = (x: S) => !!x.held === held;
  const s = sums.find((x) => x.key === key && mine(x) && !(strict && x.masked));
  return s ? { s } : { was: sums.find((x) => x.w === w && x.h === h && mine(x)) };
}
