/**
 * Glitter lands on the glue that is drawn (GLU-136, GLU-085): the simulation is told the glue as the drawing makes it
 * (glue/strokes.ts buildStrokeMap: the hand's walk, its dabs and blobs, the mess), not as the bare stroke, so what sticks
 * lies on drawn glue and covers it across its whole width, at every level.
 */
import { describe, expect, it, vi } from 'vitest';
import { createGlueLayer, createProject } from '../../model/factory';
import { mat3Identity } from '../../render/glkit';
import type { Project } from '../../model/types';
import { buildStrokeMap } from '../../glue/strokes';
import { glueLayerMess } from '../../glue/gluePass';
import { getStyle } from '../../model/styles';
import { hashSeed } from '../../util/random';
import { buildSimScene } from '../sceneInput';
import { sceneToFieldSpec } from '../sim/sceneField';
import { buildField } from '../sim/field';
import { pourNow } from '../sim/run';
import { emptyDeposit } from '../deposit/format';
import { fx } from './simHelpers';
import DECALS from '../../three/render/decals.ts?raw';
import FILMS from '../../raytrace/films.ts?raw';

vi.setConfig({ testTimeout: 180000 });

const LEVELS = [0, 0.25, 0.5, 0.75, 1];

/** A card with one stroke of white glue: a line across, a ring, or a dab, laid by a hand of `skill`. */
function card(kind: 'line' | 'ring' | 'dab', skill: number): Project {
  const p = createProject();
  const k = p.canvas.dpi / 25.4;
  const g = createGlueLayer(p);
  g.glue = 'pva';
  g.seed = 31;
  g.laid = { v: 1, skill };
  const pts: [number, number][] =
    kind === 'line' ? [[20, 40], [45, 41], [70, 39], [90, 40]] : kind === 'ring' ? Array.from({ length: 41 }, (_, i) => [55 + 18 * Math.cos((i / 40) * 2 * Math.PI), 50 + 18 * Math.sin((i / 40) * 2 * Math.PI)]) : [[50, 50]];
  g.strokes = [{ points: pts.map(([x, y]) => [x * k, y * k] as [number, number]), widthMm: kind === 'dab' ? 7 : 3 }];
  p.layers.push(g);
  return p;
}

/** The glue as drawn: is there glue at (x, y) card mm (half covered or more)? Built as the glue pass builds it. */
function drawnGlue(p: Project): (x: number, y: number) => boolean {
  const g = p.layers[0] as Extract<Project['layers'][0], { kind: 'glue' }>;
  const k = p.canvas.dpi / 25.4;
  const m = buildStrokeMap(g.glue, g.strokes[0], k, hashSeed(g.seed, 0), glueLayerMess({ project: p, style: getStyle(p.styleId) }, g), g.laid!.skill, g.wet)!;
  return (x, y) => {
    const u = Math.floor((x * k - m.x0) / m.cell), v = Math.floor((y * k - m.y0) / m.cell);
    return u >= 0 && v >= 0 && u < m.w && v < m.h && m.data[(v * m.w + u) * 4 + 1] >= 128;
  };
}

/** Pour all over the glue (no patches, so the rim is not thinned) and list the flakes that stuck, card mm. */
function stuck(p: Project, seed: number, skill: number): [number, number][] {
  const scene = buildSimScene(p, { latest: () => undefined, matrix: () => mat3Identity() });
  const f = buildField(sceneToFieldSpec(scene));
  const d = pourNow(emptyDeposit(f.wMm, f.hMm), f, { seed, ink: 'gold', size: 'fine', amount: 3, streamMm: 10, path: null, effects: { ...fx(skill), patchiness: 0 } }).deposit;
  const out: [number, number][] = [];
  for (const l of d.lattices)
    for (let j = 0; j < l.h; j++) for (let i = 0; i < l.w; i++) if (l.data[j * l.w + i] & 1) out.push([(i + 0.5) * l.pitchMm, (j + 0.5) * l.pitchMm]);
  return out;
}

describe('glitter sticks to the glue that is drawn', () => {
  it('at every level, for a line, a ring and a dab: at least 95 % of what sticks lies on drawn glue', () => {
    for (const kind of ['line', 'ring', 'dab'] as const)
      for (const skill of LEVELS) {
        const p = card(kind, skill);
        const on = drawnGlue(p);
        const s = stuck(p, 3, skill);
        expect(s.length, `${kind} at ${skill}`).toBeGreaterThan(50);
        expect(s.filter(([x, y]) => on(x, y)).length / s.length, `${kind} at ${skill}`).toBeGreaterThanOrEqual(0.95);
      }
  });

  it('the drawn line is covered across its whole width: the outer fifth on each side holds at least half of the middle', () => {
    for (const skill of LEVELS) {
      const p = card('line', skill);
      const on = drawnGlue(p);
      const held = new Set(stuck(p, 4, skill).map(([x, y]) => `${Math.round(x * 100)},${Math.round(y * 100)}`));
      // the slots of the fine lattice, column by column across the line: where the drawn glue starts and ends
      const pitch = 0.2; // (the fine lattice: slot centres at (i + 0.5) * pitch)
      const band = [0, 0, 0, 0, 0, 0];
      const slots = [0, 0, 0, 0, 0, 0];
      for (let i = 150; i < 400; i++) {
        const x = (i + 0.5) * pitch;
        const ys: number[] = [];
        for (let j = 150; j < 250; j++) if (on(x, (j + 0.5) * pitch)) ys.push((j + 0.5) * pitch);
        if (ys.length < 6) continue;
        const y0 = ys[0], y1 = ys[ys.length - 1];
        for (const y of ys) {
          const f = Math.min(4, Math.floor(((y - y0) / (y1 - y0 + 1e-9)) * 5)); // fifths across
          const b = f === 2 ? 2 : f === 0 ? 0 : f === 4 ? 4 : 5; // 0 and 4 the outer fifths, 2 the middle
          slots[b]++;
          if (held.has(`${Math.round(x * 100)},${Math.round(y * 100)}`)) band[b]++;
        }
      }
      const share = (b: number) => band[b] / Math.max(1, slots[b]);
      expect(share(2), `middle at ${skill}`).toBeGreaterThan(0.2);
      expect(share(0), `one side at ${skill}`).toBeGreaterThanOrEqual(0.5 * share(2));
      expect(share(4), `other side at ${skill}`).toBeGreaterThanOrEqual(0.5 * share(2));
    }
  });

  it('3D paper and the photo paint glitter with the same pass, from the same deposit', () => {
    expect(DECALS).toMatch(/l\.kind === 'glitter'\) this\.glue\.drawGlitterLayer/);
    expect(FILMS).toMatch(/DecalPainter/);
  });
});
