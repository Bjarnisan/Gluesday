// The map painted off the page (hotMap.worker.ts) is the map painted on it, byte for byte: the plan goes through a
// copy (as a message does) into another instance of strokes.ts, with nothing of the first one's kept maps.
import { describe, expect, it, vi } from 'vitest';
import { getPaperType } from '../../model/papers';
import { meetOf } from '../hotSim/meet';
import { pressGroup } from '../hotSim/pressed';
import { solveStrokeQuick, strokeJob } from '../hotSim/stroke';
import type { PressInput, PressPiece } from '../hotPress';
import type { GlueLayer } from '../../model/types';
import type { LaidGlue } from '../../three/scene3d/glueField';
import type { HandedMap, HotStroke, MapWork } from '../strokes';

const PPM = 8;
const bead = (pts: [number, number][], widthMm: number): HotStroke => ({ points: pts.map(([x, y]) => [x * PPM, y * PPM] as [number, number]), widthMm });
const LINE = bead([[12, 16], [30, 15], [52, 18], [70, 15]], 4), CROSS = bead([[30, 6], [34, 18], [31, 30]], 3);
const rect = (x0: number, y0: number, x1: number, y1: number, thick = 0.3, raise = 0): PressPiece => ({ rings: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], pressing: 0.5, mm: thick + raise, thick, raise });
const UNDER = [rect(40, 4, 80, 30)], OVER = [rect(20, 10, 34, 24, 0.3, 0.9)];
const paper = () => ({ base: meetOf(getPaperType('watercolor')), pieces: [], foot: true as const, shade: true as const });

const CASES: { name: string; skill: number; seed: number; press?: PressInput; beads?: HotStroke[] }[] = [
  { name: 'bare card, shaky hand', skill: 0.1, seed: 3 },
  { name: 'bare card, two beads crossing, fair hand', skill: 0.5, seed: 11, beads: [LINE, CROSS] },
  { name: 'taking up its paper, fine hand', skill: 0.9, seed: 7, press: { above: [], below: [], meet: paper() } },
  { name: 'a piece on it', skill: 0.5, seed: 5, press: { above: OVER, below: [] } },
  { name: 'over a piece under it', skill: 0.5, seed: 5, press: { above: [], below: UNDER, over: true, meet: paper() } },
  { name: 'older glue with a piece under it', skill: 0.3, seed: 9, press: { above: [], below: UNDER } },
  { name: 'over one piece with another on it', skill: 0.7, seed: 7, press: { above: OVER, below: UNDER, over: true, bridge: true } },
];

/** strokes.ts of its own: nothing kept from another. */
async function fresh() {
  vi.resetModules();
  return import('../strokes');
}

/** 3D paper's side of the same, of its own too: the page's glue, the plan for it, and the worker's job. */
async function fresh3d() {
  vi.resetModules();
  return { ...(await import('../../three/scene3d/glueField')), ...(await import('../strokes')) };
}
const layerOf = (seed: number): GlueLayer => ({ id: 'g', kind: 'glue', glue: 'hot-glue', seed, strokes: [] }) as unknown as GlueLayer;
/** Every number of the heights, and all that goes with them. */
const laidBytes = (l: LaidGlue) => ({
  ...l,
  fields: l.fields.map((f) => ({ ...f, d: Array.from(f.d), z: Array.from(f.z), extra: Array.from(f.extra), over: f.over && { top: Array.from(f.over.top), base: Array.from(f.over.base), ground: Array.from(f.over.ground) } })),
});

const bytes = (m: HandedMap): number[][] => [Array.from(m.data), Array.from(m.dome ?? []), Array.from(m.steps ?? []), [m.w, m.h, m.cell, m.x0, m.y0, m.pending ?? 0]];

describe('the hot map painted off the page', () => {
  for (const c of CASES) {
    it(`is the one painted on it: ${c.name}`, async () => {
      const beads = c.beads ?? [LINE];
      const look = { sim: 'wait' as const };
      const page = await fresh();
      const direct = page.buildHotLayerMap(beads, PPM, c.seed, c.skill, c.press, look)!;
      const planner = await fresh();
      const plan = planner.planHotLayerMap(beads, PPM, c.seed, c.skill, c.press, look)!;
      const work: MapWork = structuredClone({ plans: [plan] });
      const worker = await fresh();
      const off = structuredClone(worker.paintWork(work)!);
      expect(direct.data.some((v) => v > 0)).toBe(true);
      expect(bytes(off)).toEqual(bytes(direct));
      // (again, from what the worker kept)
      expect(bytes(worker.paintWork(structuredClone(work))!)).toEqual(bytes(direct));
    });
  }

  it('is the one painted on it with the pressed glue from the background', async () => {
    const { job, ox, oy } = strokeJob(LINE.points.map(([x, y]) => [x / PPM, y / PPM] as [number, number]), 4, 0.5, 5);
    const shape = solveStrokeQuick(job);
    const pressed = pressGroup([{ shape, x: ox + shape.x0, y: oy + shape.y0 }], OVER, 0, 0, 84, 30, 0.5, 5, false);
    const press = { above: OVER, below: [] }, look = { sim: 'live' as const, pressed };
    const page = await fresh();
    const direct = page.buildHotLayerMap([LINE], PPM, 5, 0.5, press, look)!;
    const plan = page.planHotLayerMap([LINE], PPM, 5, 0.5, press, look)!;
    const worker = await fresh();
    expect(direct.data.some((v) => v > 0)).toBe(true);
    expect(bytes(worker.paintWork(structuredClone({ plans: [plan] }))!)).toEqual(bytes(direct));
  });

  for (const c of CASES) {
    it(`gives 3D paper the heights the page makes: ${c.name}`, async () => {
      const beads = c.beads ?? [LINE], hand = { skill: c.skill, mess: 0, beads, press: c.press };
      const page = await fresh3d();
      const direct = page.laidOf(page.hotLayer(layerOf(c.seed), PPM, hand));
      const planner = await fresh3d();
      const plan = planner.planHotLayerMap(beads, PPM, c.seed, c.skill, c.press, { sim: 'wait', owner: 'g', end: 'from' })!;
      const work: MapWork = structuredClone({ plans: [plan], field: { glue: 'hot-glue' as const, pxPerMm: PPM } });
      const worker = await fresh3d();
      expect(direct.fields[0].z.some((v) => v > 0)).toBe(true);
      expect(laidBytes(structuredClone(worker.laidGlue(work)))).toEqual(laidBytes(direct));
      expect(laidBytes(structuredClone(worker.laidGlue(structuredClone(work))))).toEqual(laidBytes(direct));
    });
  }

  it('blends the heights of two ends as the page does', async () => {
    const page = await fresh3d(), t = 0.4, press = { above: OVER, below: UNDER, over: true, bridge: true };
    const end = (skill: number) => page.laidOf(page.hotLayer(layerOf(3), PPM, { skill, mess: 0, beads: [LINE], press }));
    const a = end(0.2), b = end(0.8);
    const plan = (e: 'from' | 'to') => page.planHotLayerMap([LINE], PPM, 3, e === 'from' ? 0.2 : 0.8, press, { sim: 'wait' });
    const work = structuredClone({ ...page.settledHotWork(plan, t)!, field: { glue: 'hot-glue' as const, pxPerMm: PPM } });
    const worker = await fresh3d();
    expect(laidBytes(worker.laidGlue(work))).toEqual(laidBytes({ ...b, fields: [page.blendFields(a.fields[0], b.fields[0], t)] }));
  });

  it('blends two ends as the page does', async () => {
    const page = await fresh();
    const build = (end: 'from' | 'to') => page.buildHotLayerMap([LINE], PPM, 3, end === 'from' ? 0.2 : 0.8, undefined, { sim: 'wait' });
    const direct = page.settledHotMap(build, 0.4)!;
    const plan = (end: 'from' | 'to') => page.planHotLayerMap([LINE], PPM, 3, end === 'from' ? 0.2 : 0.8, undefined, { sim: 'wait' });
    const work = structuredClone(page.settledHotWork(plan, 0.4)!);
    const worker = await fresh();
    expect(bytes(worker.paintWork(work)!)).toEqual(bytes(direct));
  });
});
