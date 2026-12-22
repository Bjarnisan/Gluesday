/** No kind of layer may vanish in 3D: each one on the card with everything becomes a sheet, a solid, a film or ink, where it is. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { everyKind, KINDS } from '../../../harness/scenes/everyKind';
import type { GlueLayer } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { effectiveDefault } from '../../../state/pieceDefaults';
import { buildScene3D, type Scene3D } from '..';
import type { GlueMesh } from '../glueMesh';

// (the grain of the paper under the pens is baked on a canvas, which node has none of)
vi.mock('../../../build/marks/tooth', () => ({ toothSampler: () => (x: number, y: number, o: { tooth: number }) => void (o.tooth = Math.sin(40 * x) * Math.cos(40 * y)) }));

let input: RenderInput;
let scene: Scene3D;

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  const p = await everyKind(false);
  for (const l of p.layers) await E.engine.builder.ensure(p, l);
  input = E.engine.renderInput(p);
  scene = buildScene3D(input);
}, 120_000);

/** World boxes (mm, y down) of what a layer became. */
function boxesOf(s: Scene3D, id: string): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const box = (p: Float32Array) => {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < p.length; k += 3) {
      x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, -p[k + 1]); y1 = Math.max(y1, -p[k + 1]);
    }
    out.push([x0, y0, x1, y1]);
  };
  for (const q of s.sheets) if (q.layerId === id) box(q.mesh.position);
  for (const q of s.solids) if (q.layerId === id) box(q.mesh.position);
  for (const q of s.inks)
    if (q.layerId === id) {
      // where the picture's corners lie in the world
      const [a, b, c, d, e, f] = q.toUv, det = a * d - b * c;
      box(Float32Array.from([[0, 0], [1, 0], [0, 1], [1, 1]].flatMap(([u, v]) => [(d * (u - e) - c * (v - f)) / det, (a * (v - f) - b * (u - e)) / det, 0])));
    }
  return out;
}

describe('every kind of thing in 3D', () => {
  for (const [kind, all] of Object.entries(KINDS))
    for (const { id, box: b } of all)
      it(`${kind}: ${id}`, () => {
        const made = boxesOf(scene, id);
        expect(made.length).toBeGreaterThan(0);
        const at = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
        expect(made.some((q) => q[0] < at[0] + 6 && q[2] > at[0] - 6 && q[1] < at[1] + 6 && q[3] > at[1] - 6), JSON.stringify(made)).toBe(true);
      });

  it('a kind of layer this scene has never seen is a flat picture over the card', () => {
    const odd = { ...input.layers.find((l) => l.layer.id === 'craft-button')! };
    odd.layer = { ...odd.layer, id: 'odd', kind: 'sequins' } as never;
    odd.built = { ...odd.built!, craft: undefined };
    const s = buildScene3D({ ...input, layers: [odd] });
    expect(s.sheets.map((q) => [q.id, q.material.decal?.what])).toEqual([['card', undefined], ['odd', 'flat']]);
  });

  it('a line drawn from the card up on a piece is on both, and goes with the piece', () => {
    const on = (s: Scene3D) => s.inks.filter((q) => q.layerId === 'drawing-over');
    const sheets = on(scene).map((q) => q.sheet);
    expect(sheets).toContain('card');
    expect(sheets.some((q) => q.startsWith('host/'))).toBe(true);
    const moved = buildScene3D({ ...input, layers: input.layers.map((l) => (l.layer.id === 'host' ? { ...l, layerMatrix: Float32Array.from(l.layerMatrix, (v, k) => (k === 6 ? v + 59 : v)) } : l)) });
    const u = (s: Scene3D, sheet: RegExp) => on(s).find((q) => sheet.test(q.sheet) && !!q.piece.ink!.on === sheet.test('host'))!.toUv;
    // 59 canvas px = 5 mm to the right
    const [a, b] = [u(scene, /^host/), u(moved, /^host/)];
    expect((a[4] - b[4]) / a[0]).toBeCloseTo(59 / (300 / 25.4), 2);
    expect(u(moved, /^card/)).toEqual(u(scene, /^card/));
  });

  it('one sees whether white glue is wet or dried, and it sinks as it dries', () => {
    const rl = input.layers.find((l) => l.layer.id === 'glue-wet')!;
    const made = (wet: boolean) => {
      const layer = { ...(rl.layer as GlueLayer), wet, strokes: [...(rl.layer as GlueLayer).strokes] };
      const m = buildScene3D({ ...input, layers: [{ ...rl, layer }] }).solids[0].mesh as GlueMesh;
      const thick = m.glue.filter((_, k) => k % 4 === 0);
      return { look: m.look, mean: thick.reduce((a, b) => a + b, 0) / thick.length };
    };
    const wet = made(true), dry = made(false);
    expect([wet.look, dry.look]).toEqual(['milk', 'pva']);
    expect(wet.mean / dry.mean).toBeGreaterThan(1.3);
  });

  it('hot glue has a hair where the painted one has', async () => {
    const { buildHotLayerMap } = await import('../../../glue/strokes');
    const rl = input.layers.find((l) => l.layer.id === 'glue-hot')!;
    const l = rl.layer as GlueLayer;
    let hairs = 0;
    for (let seed = 1; seed < 16; seed++) {
      const layer = { ...l, seed, strokes: [...l.strokes] };
      const project = { ...input.project, layers: [layer] };
      const s = buildScene3D({ ...input, project, layers: [{ ...rl, layer }] });
      const drawn = buildHotLayerMap(l.strokes, input.project.canvas.dpi / 25.4, seed, effectiveDefault(project, 'skill'))!.hairs.length;
      hairs += drawn;
      expect(s.solids.filter((q) => (q.mesh as { look?: string }).look === 'thread').length, `seed ${seed}`).toBe(drawn ? 1 : 0);
    }
    expect(hairs).toBeGreaterThan(0);
  });

  it('the picture on a sheet is where the standard renderer draws it', () => {
    const q = scene.inks.find((i) => i.layerId === 'hand-felt')!;
    const rl = input.layers.find((l) => l.layer.id === 'hand-felt')!, m = rl.layerMatrix, k = 25.4 / 300;
    for (const [tx, ty] of [[0, 0], [q.piece.width, 0], [30, q.piece.height]]) {
      const x = tx + q.piece.x, y = ty + q.piece.y;
      const X = (m[0] * x + m[3] * y + m[6]) * k, Y = -(m[1] * x + m[4] * y + m[7]) * k;
      expect(q.toUv[0] * X + q.toUv[2] * Y + q.toUv[4]).toBeCloseTo(tx / q.piece.width, 4);
      expect(q.toUv[1] * X + q.toUv[3] * Y + q.toUv[5]).toBeCloseTo(ty / q.piece.height, 4);
    }
  });
});
