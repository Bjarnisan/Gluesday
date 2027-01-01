/**
 * The sheets of a photo made side by side (fromScene3d.ts): those that take long are put in a row at the start, and workers and page take from it whoever
 * is free (crew.ts). What was made goes where the page keeps such things, so that the rest of the work finds it there and puts the sheets together
 * in the order of the card: the scene is the same whoever made what.
 */
import { memoryOf, ownCopy } from '../memory';
import { battery } from '../../util/battery';
import { littleMemory } from '../../util/littleMemory';
import { keepThin, thinKept } from '../../three/scene3d/burntSheet';
import type { EdgeFire } from '../../three/scene3d/edgeFire';
import type { Mesh3D, Scene3D, Sheet3D } from '../../three/scene3d/types';
import { faceKept, type facePlan } from '../materials';
import type { RtMesh, V3 } from '../scene';
import { sheetMeshes } from '../sheetMeshes';
import { liftKey, type Parted } from './charred';
import { crew, type Crew, type Turn } from './crew';
import type { EdgeBody } from './edges';
import { dearFace } from './face';
import { askedOf, sheetWork, type SheetAsk, type SheetGot } from './sheetWork';

export type SheetsBeside = Crew<SheetAsk, SheetGot>;
/** One, and on a computer with more than four cores two: the page makes sheets as well, and each has a heap of its own. On four cores a second one saved a twentieth of the time. */
export const makers = (cores: number, onBattery: boolean, little = false): number => (cores > 4 && !onBattery && !little ? 2 : 1);
export const sheetsBeside = (count = makers((globalThis as { navigator?: { hardwareConcurrency?: number } }).navigator?.hardwareConcurrency ?? 4, battery().on(), littleMemory()), make = (i: number): Worker => new Worker(new URL('./sheets.worker.ts', import.meta.url), { type: 'module', name: `photo-sheets-${i}` })): SheetsBeside => crew(count, make);

/** The cut sides, kept as long as the mesh of the sheet they are on; and as they are where fire took the paper. */
export const edges = new WeakMap<object, EdgeBody>(), unbrokenEdges = new WeakMap<object, EdgeBody>();

/** The cut side by itself, for a worker: its own corners only. */
function apart({ positions, normals, uvs, indices }: RtMesh): RtMesh {
  let lo = Infinity, hi = -1;
  for (const i of indices) { if (i < lo) lo = i; if (i > hi) hi = i; }
  if (hi < 0) lo = 0;
  return { positions: positions.subarray(3 * lo, 3 * hi + 3), normals: normals.subarray(3 * lo, 3 * hi + 3), uvs: uvs?.subarray(2 * lo, 2 * hi + 2), indices: indices.map((i) => i - lo), material: 0 };
}

export interface Row {
  /** Until this sheet is made, if it is in the row; its mesh, thinned, where fire ate into it. */
  made(s: Sheet3D): Generator<void, Mesh3D | null>;
  /** The marks along its edge, of a mesh that made() gave (null: none; undefined: it was not in the row). */
  rim(mesh: Mesh3D): SheetGot['rim'];
  /** Which triangles lie at the fire, of the bodies of such a sheet. */
  parted: Parted;
}

/** A mm of cut side takes as long as so many texels of a torn face, and to thin and char a burnt sheet as long as so many more (measured on the packed card, roughly). */
const TEXELS_PER_MM = 120, BURNT = 150000;
/** How long the cut side of a mesh is, mm. */
function lengthOf({ position: P, index, groups }: Mesh3D): number {
  const g = groups.find((q) => q.part === 'wall');
  let mm = 0;
  for (let k = g?.start ?? 0, end = k + (g?.count ?? 0); k < end; k += 6) {
    const a = 3 * index[k], b = 3 * index[k + 2];
    mm += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1]);
  }
  return mm;
}

/** Puts the sheets that take long in the row, the longest first. `faceOf`: materials.ts faceAsk. */
export function* rowOf(sc: Scene3D, faceOf: (s: Sheet3D) => ReturnType<typeof facePlan>, beside: SheetsBeside): Generator<void, Row> {
  const cardMm: [number, number] = [sc.widthMm, sc.heightMm], rims = new Map<Mesh3D, SheetGot['rim']>(), parted: Parted = new Map(), jobs: { cost: number; put(): void }[] = [];
  const row = new Map<Sheet3D, { turn: Turn<SheetGot>; ask(away: boolean): SheetAsk; face: ReturnType<typeof facePlan>; /** Made by the page before it was wanted. */ here?: SheetGot }>();
  const put = (s: Sheet3D): void => {
    const m = s.material, rings = (m.burntEdge as EdgeFire | undefined)?.rings;
    // (what a worker cannot be told: the card's own holes and tear, and a piece with a hole burnt in it)
    if (s.kind === 'film' || s.kind === 'tape' || s.tear || (m.charred && (s.kind !== 'paper' || m.charred !== m.burntEdge || !rings))) return;
    const burnt = m.charred && rings ? { mesh: s.mesh, rings, plain: [...m.faceColor] as V3 } : undefined;
    if (burnt && thinKept(s.mesh, m.thicknessMm, m.freshEdge ? liftKey(s) : undefined)) return;
    const face = faceOf(s), paint = !!face && (!!burnt || (dearFace(face.plan) && !faceKept(face))), side = !burnt && !edges.has(s.mesh);
    if (!burnt && !paint && !side) return;
    const p = s.piece, lines = m.cut === 'torn' || m.tornBandMm > 0;
    const { paper, thicknessMm, cut, seed, tornBandMm, mmPerTexel, coreColor, faceColor, rims: uneven, freshEdge } = m;
    const ask = (away: boolean): SheetAsk => ({
      sheet: { id: s.id, kind: s.kind, layerId: s.layerId, meshVersion: s.meshVersion, material: { paper, thicknessMm, cut, seed, tornBandMm, mmPerTexel, coreColor, faceColor, rims: uneven, freshEdge },
        piece: p && { width: p.width, height: p.height, fields: lines ? p.fields : new Float32Array(0), look: { cut: p.look.cut } } },
      cardMm, ...(paint && { face: face.plan }), ...(burnt && { burnt }), ...(side && { wall: away ? apart(sheetMeshes(s)[2]) : sheetMeshes(s)[2] }),
    });
    const bytes = (paint ? 20 * face.plan.width * face.plan.height : lines && p ? p.fields.byteLength : 0) + 2 * s.mesh.position.byteLength;
    jobs.push({ cost: (paint ? face.plan.width * face.plan.height : 0) + TEXELS_PER_MM * lengthOf(s.mesh) * (lines ? 2 : 1) + (burnt ? BURNT : 0), put: () => void row.set(s, { ask, face, turn: beside.add(() => { const job = ownCopy(ask(true)); return { job, give: memoryOf(job) }; }, bytes) }) });
  };
  for (const [i, s] of sc.sheets.entries()) { if (i % 20 === 19) yield; put(s); }
  yield;
  for (const j of jobs.sort((a, b) => b.cost - a.cost)) j.put();
  // (the page goes on alone for a while after the last of them, and holds the most at its end)
  beside.noMore();
  yield;
  return {
    *made(s) {
      const q = row.get(s);
      if (!q) return null;
      row.delete(s);
      let got = q.here ?? null;
      if (!got && !beside.take(q.turn)) {
        while (!q.turn.done) {
          // (while a worker has this one the page makes another, the last of those that nobody has begun)
          const other = [...row.values()].reverse().find((r) => !r.here && beside.take(r.turn));
          if (other) other.here = yield* sheetWork(other.ask(false));
          else { beside.waits = q.turn; yield; }
        }
        beside.waits = null;
        got = q.turn.got;
      }
      got ??= yield* sheetWork(q.ask(false));
      if (got.face && q.face && !faceKept(q.face)) faceKept(q.face, got.face);
      const mesh = got.mesh ?? s.mesh;
      if (got.mesh) keepThin(s.mesh, s.material.thicknessMm, s.material.freshEdge ? liftKey(s) : undefined, got.mesh), rims.set(got.mesh, got.rim);
      if (got.edge) edges.set(mesh, got.edge);
      if (got.whole) unbrokenEdges.set(mesh, got.whole);
      if (got.fired) askedOf(sheetMeshes({ mesh }), got).forEach(([m], i) => parted.set(m.indices as Uint32Array, got!.fired![i]));
      return got.mesh ?? null;
    },
    rim: (mesh) => rims.get(mesh),
    parted,
  };
}
