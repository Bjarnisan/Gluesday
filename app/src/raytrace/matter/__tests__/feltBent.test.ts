/** Felt that is bent over the edge of another piece is shaded in a photo as a bent face, and not lit there as its cut side is (LayerBase.bentV, pile.ts). Felt from before keeps its look. */
import { beforeAll, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Layer, PaperTypeId, Project, ShapeLayer } from '../../../model/types';
import { olderLook, toNewestLook } from '../../../project/newestLook';
import { normalizeProject } from '../../../project/zip';
import type { RenderInput } from '../../../render/contracts';
import { buildScene3D } from '../../../three/scene3d';
import { fromScene3D } from '../../fromScene3d';
import type { RtMaterial } from '../../scene';
import { LIFE } from '../../shape/life';
import { asFlat } from '../pile';

let build: (p: Project) => Promise<RenderInput>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = async (p) => (await E.engine.renderInputs([p]))[0];
}, 120_000);

const DPI = 120, MM = DPI / 25.4;
/** Two grey boards on top of each other, and a sheet glued half on them and half on the card. */
function card(paper: PaperTypeId, marked: boolean): Project {
  const made = createProject({ dpi: DPI }), p: Project = { ...made, id: 'edge', pieceDefaults: { ...made.pieceDefaults, skill: 1 }, canvas: { ...made.canvas, widthPx: Math.round(100 * MM), heightPx: Math.round(60 * MM) } };
  const rect = (id: string, x: number, w: number, h: number, type: PaperTypeId): ShapeLayer => { const s = createShapeLayer(p, 'rect', '#4a8a55'), l = { ...s, id, seed: 7, width: w * MM, height: h * MM, transform: { ...s.transform, x: x * MM, y: 30 * MM, rotation: 0 }, look: { ...s.look, cut: { ...s.look?.cut, skill: 1 }, paper: { ...s.look?.paper, type } } } as ShapeLayer; if (!marked) delete l.bentV; return l; };
  p.layers = [rect('a', 30, 40, 50, 'greyboard'), rect('b', 30, 40, 50, 'greyboard'), rect('sheet', 60, 50, 26, paper)];
  return p;
}
/** The faces of the sheet that look sideways though they are well inside its outline: how far they look up, and what they are made of. */
async function steep(paper: PaperTypeId, marked: boolean): Promise<{ nz: number; of: RtMaterial }[]> {
  const scene = buildScene3D(await build(card(paper, marked)), { photo: LIFE }), sheet = scene.sheets.find((s) => s.layerId === 'sheet' && s.kind === 'paper')!, edge = sheet.mesh.edgeMm;
  const rt = fromScene3D(scene, { quality: 'photo', seed: 1, ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: 300, height: 300 }, felt: new Set(['sheet']) }), out: { nz: number; of: RtMaterial }[] = [];
  for (const m of rt.meshes) if (m.positions.length === sheet.mesh.position.length && m.part !== 'side' && m.normals[2] > 0) for (let k = 0; k < m.indices.length; k += 3) { const i = m.indices[k]; if (edge[i] > 1.5 && m.normals[3 * i + 2] > 0 && m.normals[3 * i + 2] < 0.85) out.push({ nz: m.normals[3 * i + 2], of: rt.materials[m.material] }); }
  return out;
}

it('over a high edge it has its own shade all the way down, where it was lit in part as the flat face', async () => {
  const now = await steep('felt', true), was = await steep('felt', false), lit = (q: { nz: number; of: RtMaterial }): number => asFlat(q.nz, !q.of.bentFace);
  expect(now.length).toBeGreaterThan(50);
  expect(now.length).toBe(was.length);
  for (const q of now) { expect(q.of.matter).toBe('felted'); expect(lit(q)).toBe(0); }
  expect(was.every((q) => !q.of.bentFace)).toBe(true);
  expect(Math.max(...was.map(lit))).toBeGreaterThan(0.2);
}, 120_000);
it('no other paper knows of it', async () => {
  for (const paper of ['construction', 'cardstock'] as const) expect((await steep(paper, true)).every((q) => !q.of.bentFace), paper).toBe(true);
}, 120_000);
it('the mark is on new pieces, is read from a file, and comes to an older card with Update card, which speaks of it where there is felt', () => {
  const p = card('felt', true), marks = (q: Project): unknown[] => q.layers.map((l: Layer) => l.bentV);
  expect(marks(p)).toEqual([1, 1, 1]);
  p.layers[0].bentV = 2 as unknown as 1;
  expect(marks(normalizeProject(JSON.parse(JSON.stringify(p))))).toEqual([undefined, 1, 1]);
  expect(marks(toNewestLook(card('felt', false)))).toEqual([1, 1, 1]);
  expect(JSON.stringify(olderLook(card('felt', false)).items)).toContain('shaded all the way');
  expect(JSON.stringify(olderLook(card('kraft', false)).items)).not.toContain('shaded all the way');
});
