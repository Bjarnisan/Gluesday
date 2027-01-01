/**
 * Nothing of a piece is missing where it goes over the fold in a photo (Project.crossedAs). The card is the photo's own, with the mark its fold left (foldedCard); along lines
 * across the fold there has to be something of the piece at every step, and nothing of the board over it. Seen once: the board was taken for a piece and lay over the blue strip.
 */
import { beforeAll, expect, it } from 'vitest';
import { createCraftLayer } from '../../../craftbox/model';
import { strandOf } from '../../../craftbox/strandOf';
import { createProject, createShapeLayer, createTapeLayer } from '../../../model/factory';
import { foldCard, PAGE_IDS, pageProject, switchPage, type PageId } from '../../../model/pages';
import type { Layer, Project, TapeKind } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { computeLight } from '../../../render/light';
import { finish } from '../../../util/steps';
import { fromScene3D } from '../../fromScene3d';
import type { RtMesh } from '../../scene';
import { bend, foldedCard, stand, type Pages } from '../standing';

let build: (p: Project[]) => Promise<RenderInput[]>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = (p) => E.engine.renderInputs(p);
}, 120_000);

const MM = 100 / 25.4, W = 60, H = 150, PAPERS = ['tissue', 'construction', 'cardstock', 'felt'] as const, TAPES = ['clear', 'washi'] as const, YARN = ['cord', 'wool', 'pipe'] as const;
/** So far to either side of the page's edge, mm, in steps of so much; and how wide a hole may be. */
const REACH = 9, STEP = 0.1, HOLE = 0.3;
/** Each kind over the fold of the right inside page, one under the other, all turned by `turn`. */
function card(turn: number): Project {
  const made = createProject({ dpi: 100 });
  let p: Project = { ...made, id: 'whole', canvas: { ...made.canvas, widthPx: Math.round(W * MM), heightPx: Math.round(H * MM) } };
  p = switchPage(foldCard(p, 'side'), 'inside-right');
  const c = Math.cos(turn), s = Math.sin(turn), layers: Layer[] = [];
  PAPERS.forEach((type, i) => { const q = createShapeLayer(p, 'rect', '#4f86b8'); layers.push({ ...q, id: type, seed: 3 + i, width: 36 * MM, height: 10 * MM, transform: { ...q.transform, x: 3 * MM, y: (12 + 19 * i) * MM, rotation: turn }, look: { ...q.look, paper: { ...q.look?.paper, type } } } as Layer); });
  TAPES.forEach((tape: TapeKind, i) => layers.push({ ...createTapeLayer(p, 2 * MM, (88 + 17 * i) * MM, turn), tape, id: `tape-${tape}`, lengthMm: 36, widthMm: 8 }));
  YARN.forEach((yarn, i) => { const path = Array.from({ length: 37 }, (_, k): [number, number] => [(k - 18) * c * MM, (k - 18) * s * MM]), [x, y] = path[0]; layers.push({ ...createCraftLayer('yarn', x + 2 * MM, y + (121 + 11 * i) * MM, { yarn, sizeMm: yarn === 'pipe' ? 5 : 3, color: '#b3262c', seed: 7 + i, path: path.map(([a, b]) => [a - x, b - y]) }), id: yarn }); });
  return { ...p, layers };
}
type Tri = Float64Array;
const SIZE = 9;
/** Does a ray from o along d meet any of these within `far`? */
function met(tris: readonly Tri[], o: readonly number[], d: readonly number[], far: number): boolean {
  for (const t of tris) {
    const ax = t[3] - t[0], ay = t[4] - t[1], az = t[5] - t[2], bx = t[6] - t[0], by = t[7] - t[1], bz = t[8] - t[2], hx = d[1] * bz - d[2] * by, hy = d[2] * bx - d[0] * bz, hz = d[0] * by - d[1] * bx, a = ax * hx + ay * hy + az * hz;
    if (Math.abs(a) < 1e-10) continue;
    const qx = o[0] - t[0], qy = o[1] - t[1], qz = o[2] - t[2], u = (qx * hx + qy * hy + qz * hz) / a;
    if (u < 0 || u > 1) continue;
    const wx = qy * az - qz * ay, wy = qz * ax - qx * az, wz = qx * ay - qy * ax, v = (d[0] * wx + d[1] * wy + d[2] * wz) / a, z = (bx * wx + by * wy + bz * wz) / a;
    if (v >= 0 && u + v <= 1 && z > 0 && z < far) return true;
  }
  return false;
}
const corners = (m: RtMesh, k: number): [number, number, number] => [3 * m.indices[k], 3 * m.indices[k + 1], 3 * m.indices[k + 2]];

it.each([0, 5, 15])('turned %i degrees: no kind has a hole at the fold, at its upper edge, in its middle or at its lower edge', async (degrees) => {
  const turn = (degrees * Math.PI) / 180, p = card(turn), list = await build(PAGE_IDS.map((q) => pageProject(p, q))), inputs = Object.fromEntries(PAGE_IDS.map((q, i) => [q, list[i]])) as Pages<RenderInput>;
  const whole = finish(foldedCard(p, inputs, computeLight(p, { cardThickMm: 0.3 })));
  const bodies = (page: PageId) => { const { layers } = whole.inputs[page]; return fromScene3D(whole.scenes[page], { quality: 'photo', seed: 1, ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: 300, height: 300 }, tape: new Map(layers.flatMap(({ layer: l }) => (l.kind === 'tape' ? [[l.id, l.tape] as const] : []))), yarn: new Map(layers.flatMap((rl) => { const q = strandOf(whole.inputs[page], rl); return q ? [[rl.layer.id, q] as const] : []; })) }); };
  for (const pose of ['standing', 'open'] as const) {
    const at = stand(p, whole, { pose, fold: 'side' }, 2), right = bodies('inside-right'), left = bodies('inside-left'), flat = new Map(right.meshes.map((m) => [m, m.positions] as const)), ids = right.meshes.map((m) => m.layerId ?? m.body);
    finish(bend(right, whole, at, 'inside-right'));
    finish(bend(left, whole, at, 'inside-left'));
    // (what is past the fold has the very axes of the page it lies on, as the board there: with others the left half of a strip of clear tape looked like another tape)
    const beyond = right.meshes.filter((m) => !flat.has(m)), axes = left.materials[left.meshes.find((m) => m.layerId === 'card')!.material].leaf;
    expect(beyond.length).toBeGreaterThan(8);
    for (const m of beyond) expect(right.materials[m.material].leaf).toBe(axes);
    // (a part past the fold shares its points with the part before it)
    const from = (m: RtMesh): Float32Array => flat.get(m) ?? flat.get(right.meshes.find((o) => flat.has(o) && o.positions === m.positions)!)!;
    const pieces = right.meshes.map((m, i) => ({ m, P: from(m), id: ids[i] ?? m.layerId ?? m.body }));
    // the boards, near the fold
    const boards = [right, left].flatMap(({ meshes }) => meshes.filter((m) => m.layerId === 'card')).flatMap((m) => { const out: Tri[] = []; for (let k = 0; k < m.indices.length; k += 3) { const t = new Float64Array(SIZE); corners(m, k).forEach((v, c) => t.set(m.positions.subarray(v, v + 3), 3 * c)); out.push(t); } return out; });
    const band = (o: readonly number[]): Tri[] => boards.filter((t) => [0, 1, 2].every((c) => Math.min(t[c], t[c + 3], t[c + 6]) < o[c] + 14 && Math.max(t[c], t[c + 3], t[c + 6]) > o[c] - 14));
    for (const [i, id] of [...PAPERS, ...TAPES.map((t) => `tape-${t}`), ...YARN].entries()) {
      const papers = i < PAPERS.length, mid = papers ? 12 + 19 * i : i < 6 ? 88 + 17 * (i - 4) : 121 + 11 * (i - 6), half = papers ? 5 : i < 6 ? 4 : 0.35; // (further out a strand has waists between the turns of its twist)
      const own = pieces.filter((q) => q.id === id && q.m.part !== 'side' && !right.materials[q.m.material].film).flatMap(({ m, P }) => { const out: { c: [number, number, number]; m: RtMesh; P: Float32Array }[] = []; for (let k = 0; k < m.indices.length; k += 3) { const c = corners(m, k); if (Math.min(P[c[0]], P[c[1]], P[c[2]]) < REACH + 1 && Math.max(P[c[0]], P[c[1]], P[c[2]]) > -REACH - 1) out.push({ c, m, P }); } return out; });
      expect(own.length, id).toBeGreaterThan(50);
      for (const high of [-0.85, 0, 0.85]) {
        let hole = 0, widest = 0, where = 0, near: Tri[] | null = null;
        for (let x = -REACH; x <= REACH; x += STEP) {
          // (along the piece, which is turned about a point 2 or 3 mm before the page's edge)
          const y = mid + (x - (papers ? 3 : 2)) * Math.tan(turn) + (high * half) / Math.cos(turn);
          const seen = own.some(({ c: [a, b, c], m, P }) => {
            const d = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1]);
            if (Math.abs(d) < 1e-9) return false;
            const u = ((P[b] - x) * (P[c + 1] - y) - (P[c] - x) * (P[b + 1] - y)) / d, v = ((P[c] - x) * (P[a + 1] - y) - (P[a] - x) * (P[c + 1] - y)) / d, w = 1 - u - v;
            if (u < 0 || v < 0 || w < 0) return false;
            const mix = (A: Float32Array, e: number): number => u * A[a + e] + v * A[b + e] + w * A[c + e], n = [0, 1, 2].map((e) => mix(m.normals, e)), o = [0, 1, 2].map((e) => mix(m.positions, e) + 0.002 * n[e]);
            near ??= band(o);
            return !met(near, o, n, 5);
          });
          hole = seen ? 0 : hole + STEP;
          if (hole > widest) (widest = hole), (where = x);
        }
        expect(widest, `${id}, ${pose}, ${high < 0 ? 'upper edge' : high ? 'lower edge' : 'middle'}: a hole up to ${where.toFixed(1)} mm from the page's edge`).toBeLessThanOrEqual(HOLE + 1e-6);
      }
    }
  }
}, 240_000);
