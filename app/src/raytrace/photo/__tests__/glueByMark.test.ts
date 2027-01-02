// Dried glue that covers evenly and is glossy (raytrace/matter/clear.ts, slick) is that of the marks of hands alone (Project.markedAs). A saved card has glue, wax and tape
// too, and a photo of it must come out as it did: none of its films may say so.
import { expect, it, vi } from 'vitest';
import { engine } from '../../../engine/Engine';
import { markCard } from '../../../harness/scenes/makingMarks';
import { createGlueLayer, createTapeLayer, createTextLayer } from '../../../model/factory';
import type { Project } from '../../../model/types';
import { SceneBuilder } from '../../../three/scene3d';
import { cutFilm } from '../../films';
import { fromScene3D } from '../../fromScene3d';
import type { RtMaterial } from '../../scene';
import { LIFE } from '../../shape/life';
import { CLEAR, type ClearId } from '../../matter/table';

vi.mock('../../../build/marks/tooth', () => ({ toothSampler: () => (x: number, y: number, o: { tooth: number }) => void (o.tooth = Math.sin(40 * x) * Math.cos(40 * y)) }));
(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame ??= () => 0;
const paint = cutFilm(new Uint8Array(64).fill(200), 4, 4)!;

/** A card with all that lies on paper as a film: white glue under pieces and brushed on, crayon, and glitter tape turned so far that its angle is over 1.5 (it goes to the same place in the shader). */
function card(marked: boolean): Project {
  const p = markCard('pot', { skill: 0, before: !marked }), { widthPx: W, heightPx: H } = p.canvas;
  p.layers = p.layers.filter((l) => l.kind === 'shape').slice(0, 9);
  const text = createTextLayer(p, 'Hi'), tape = createTapeLayer(p, 0.5 * W, 0.7 * H, 2), glue = createGlueLayer(p);
  p.layers.push({ ...text, written: { tool: 'crayon', v: 1 } as never }, { ...tape, tape: 'glitter' }, { ...glue, glue: 'pva', strokes: [{ widthMm: 6, points: [[0.3 * W, 0.3 * H], [0.6 * W, 0.35 * H]] }] });
  return p;
}
async function films(p: Project): Promise<RtMaterial[]> {
  engine.builder.setWorkers(false);
  for (const l of p.layers) await engine.builder.ensure(p, l);
  engine.renderInput(p);
  await new Promise((r) => setTimeout(r, 300));
  const sc = new SceneBuilder().build(engine.renderInput(p), { photo: LIFE }), W = p.canvas.widthPx / (p.canvas.dpi / 25.4), H = p.canvas.heightPx / (p.canvas.dpi / 25.4);
  const tape = new Map(p.layers.flatMap((l) => (l.kind === 'tape' ? [[l.id, l.tape] as const] : []))), tapeTurn = new Map([...tape.keys()].map((id) => [id, 2]));
  return fromScene3D(sc, { seed: 1, quality: 'photo', ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: W, height: H }, tape, tapeTurn, films: new Map(sc.sheets.filter((q) => q.material.decal).map((q) => [q.id, paint])) } as never).materials;
}
const wax = (m: RtMaterial): boolean => !!m.matter && m.matter in CLEAR && CLEAR[m.matter as ClearId].kind === 'wax';

it('a card without the mark has glue, wax and tape, and none of it is drawn by that rule', async () => {
  const all = await films(card(false));
  expect(all.filter(wax).length, 'crayon').toBeGreaterThan(0);
  expect(all.filter((m) => wax(m) && (m.grain ?? 0) > 1.5)).toEqual([]);
}, 120000);

it('with it only the dried glue of the marks is', async () => {
  const all = (await films(card(true))).filter(wax);
  expect(all.filter((m) => m.grain === 2).length).toBeGreaterThan(0);
  expect(all.filter((m) => m.grain === 2).length).toBeLessThan(all.length);
}, 120000);
