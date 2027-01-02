/** No kind of layer may vanish in 3D: each one on the card with everything becomes a sheet, a solid, a film or ink, where it is. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { everyKind, KINDS } from '../../../harness/scenes/everyKind';
import type { GlueLayer } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { effectiveDefault } from '../../../state/pieceDefaults';
import { cardSheet } from '../../../sheet/card';
import { buildScene3D, type Scene3D } from '..';
import type { GlueMesh } from '../glueMesh';

// (the grain of the paper under the pens is baked on a canvas, which node has none of)
vi.mock('../../../build/marks/tooth', () => ({ paperData: () => ({ tile: Uint8Array.from({ length: 4 << 20 }, (_, i) => 128 + 90 * Math.sin(i / 23) * Math.cos(i / 9001)), warp: new Uint8Array(1024).fill(128) }), toothSampler: () => (x: number, y: number, o: { tooth: number }) => void (o.tooth = Math.sin(40 * x) * Math.cos(40 * y)) }));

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

  it('marks of lifted pieces are a film on the card, under everything else', () => {
    const mark = { x: 40, y: 50, w: 20, h: 10, rotation: 30, kind: 'residue', strength: 0.6, seed: 3, glue: 'pva', layerId: 'gone', skill: 0.2 } as const;
    const s = buildScene3D({ ...input, project: { ...input.project, peels: [mark, { ...mark, x: 60, seed: 4 }] } });
    expect(s.sheets[1]).toMatchObject({ id: 'card#peels', layerId: null, kind: 'film', castsShadow: false });
    const [x0, y0, x1, y1] = s.sheets[1].material.decal!.rect;
    expect([x0 < 30, y0 < 45, x1 > 70, y1 > 55]).toEqual([true, true, true, true]);
    expect(s.sheets.length).toBe(scene.sheets.length + 1);
    // nothing else moves
    expect(s.sheets[2].meshVersion).toBe(scene.sheets[1].meshVersion);
    expect(s.version).not.toBe(scene.version);
  });
  it('on a card that is bent every thing lies as close as on a flat one', () => {
    const lies = cardSheet(input.project)!.sheet, flat = buildScene3D(input, { flat: true });
    const off: Record<string, number> = {};
    const all = (s: Scene3D) => [...s.sheets.slice(1), ...s.solids];
    expect(Math.max(...[0, 1].flatMap((i) => [0, 1].map((j) => lies.height(i * lies.w, j * lies.h))))).toBeGreaterThan(1.5);
    all(scene).forEach((q, i) => {
      const a = q.mesh.position, b = all(flat)[i].mesh.position;
      expect([q.id, a.length]).toEqual([all(flat)[i].id, b.length]);
      let most = 0;
      for (let k = 0; k < a.length; k += 3) if (a[k] >= 0 && a[k] <= lies.w && a[k + 1] <= 0 && -a[k + 1] <= lies.h) most = Math.max(most, Math.abs(a[k + 2] - lies.height(a[k], -a[k + 1]) - b[k + 2]));
      off[q.id] = +most.toFixed(3);
    });
    console.log(JSON.stringify(off));
    // (a button does not bend: it stands on what is highest under it)
    for (const [id, mm] of Object.entries(off)) expect(mm, id).toBeLessThan(/^craft.*body/.test(id) ? 0.4 : 0.05);
  });

  describe('craft box things have real thickness', () => {
    const body = (s: Scene3D, id: string) => s.solids.find((q) => q.id === `${id}#body`)!;
    const range = (p: Float32Array, k: number) => {
      let lo = Infinity, hi = -Infinity;
      for (let i = k; i < p.length; i += 3) (lo = Math.min(lo, p[i])), (hi = Math.max(hi, p[i]));
      return [lo, hi];
    };
    /** Volume by the divergence theorem, and the edges whose two triangles do not meet. */
    const closed = (m: { position: Float32Array; index: Uint32Array }) => {
      const at = new Map<string, number>(), id = (k: number) => [0, 1, 2].map((o) => m.position[3 * k + o]).join();
      let volume = 0;
      for (let t = 0; t < m.index.length; t += 3) {
        const v = [0, 1, 2].map((o) => m.index[t + o]);
        const [a, b, c] = v.map((k) => m.position.subarray(3 * k, 3 * k + 3));
        volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
        for (let o = 0; o < 3; o++) {
          const p = id(v[o]), q = id(v[(o + 1) % 3]);
          at.set(`${p}|${q}`, (at.get(`${p}|${q}`) ?? 0) + 1);
          at.set(`${q}|${p}`, (at.get(`${q}|${p}`) ?? 0) - 1);
        }
      }
      return { volume, open: [...at.values()].filter((v) => v).length };
    };
    const card = () => scene.cardThicknessMm;

    // button 14 mm: a fifth of that thick and a little askew; eyes 9 mm: a dome; yarn 2.4 mm; wool
    for (const [id, lo, hi] of [['craft-button', 2, 5.5], ['craft-eyes', 1.8, 4.5], ['craft-yarn', 1.8, 8], ['craft-cotton', 2, 10]] as const)
      it(id, () => {
        const q = body(scene, id);
        expect(q.kind).toBe('craft');
        const m = closed(q.mesh);
        expect(m.open).toBe(0);
        expect(m.volume).toBeGreaterThan(0);
        const [z0, z1] = range(q.mesh.position, 2);
        expect(z0).toBeGreaterThanOrEqual(card());
        expect(z1 - card()).toBeGreaterThan(lo);
        expect(z1 - card()).toBeLessThan(hi);
        // (new cotton wool is a wad with fibres, as a pom-pom is: no skin with a relief)
        if (id === 'craft-cotton') expect([q.pom!.wool, q.skin]).toEqual([true, undefined]);
        // (and new yarn is round plies, strand.ts)
        else if (id === 'craft-yarn') expect([q.strand!.part, q.skin]).toEqual(['body', undefined]);
        else expect(q.skin!.topZ).toBeGreaterThanOrEqual(z1 - 1e-3);
      });
    it('cotton wool of an older card is still a relief', () => {
      const q = body(buildScene3D(withLayer('craft-cotton', (l) => ({ ...l, layer: { ...l.layer, cottonV: undefined } as typeof l.layer }))), 'craft-cotton'), m = closed(q.mesh), [z0, z1] = range(q.mesh.position, 2);
      expect([m.open, q.skin!.wool, q.pom]).toEqual([0, true, undefined]);
      expect(m.volume).toBeGreaterThan(0);
      expect(z0).toBeGreaterThanOrEqual(card());
      expect(z1 - card()).toBeGreaterThan(2);
      expect(z1 - card()).toBeLessThan(10);
      expect(q.skin!.topZ).toBeGreaterThanOrEqual(z1 - 1e-3);
    });

    it('yarn of an older card is still a relief', () => {
      const q = body(buildScene3D(withLayer('craft-yarn', (l) => ({ ...l, layer: { ...l.layer, roundV: undefined } as typeof l.layer }))), 'craft-yarn'), m = closed(q.mesh), [z0, z1] = range(q.mesh.position, 2);
      expect([m.open, q.strand]).toEqual([0, undefined]);
      expect(m.volume).toBeGreaterThan(0);
      expect(z0).toBeGreaterThanOrEqual(card());
      expect(z1 - card()).toBeGreaterThan(1.8);
      expect(z1 - card()).toBeLessThan(8);
      expect(q.skin!.topZ).toBeGreaterThanOrEqual(z1 - 1e-3);
    });

    const withLayer = (id: string, f: (l: RenderInput['layers'][number]) => RenderInput['layers'][number]) => ({ ...input, layers: input.layers.map((l) => (l.layer.id === id ? f(l) : l)) });

    it('turned over it is the same thing, still closed; bigger it is also higher', () => {
      const flip = (l: RenderInput['layers'][number], k: number) => ({ ...l, layer: { ...l.layer, transform: { ...l.layer.transform, scale: Math.abs(k) } }, layerMatrix: Float32Array.from(l.layerMatrix, (v, i) => (i < 3 ? v * k : i < 6 ? v * Math.abs(k) : v)) });
      const one = closed(body(scene, 'craft-button').mesh);
      const back = closed(body(buildScene3D(withLayer('craft-button', (l) => flip(l, -1))), 'craft-button').mesh);
      expect(back.open).toBe(0);
      expect(back.volume).toBeCloseTo(one.volume, 0);
      const big = closed(body(buildScene3D(withLayer('craft-button', (l) => flip(l, 1.5))), 'craft-button').mesh);
      expect(big.volume / one.volume).toBeCloseTo(1.5 ** 3, 1);
    });

    it('a paper glued on afterwards lies over it; yarn climbs over a paper, a button stands on it', () => {
      const star = input.layers.find((l) => l.layer.id === 'star')!;
      const over = (id: string): RenderInput['layers'][number] => {
        const to = input.layers.find((l) => l.layer.id === id)!.layerMatrix;
        return { ...star, layerMatrix: Float32Array.from(star.layerMatrix, (v, k) => (k === 6 || k === 7 ? to[k] : v)) };
      };
      const thing = (id: string) => input.layers.find((l) => l.layer.id === id)!;
      const top = buildScene3D({ ...input, layers: [thing('craft-button'), over('craft-button')] });
      const paper = top.sheets.find((q) => q.layerId === 'star')!;
      expect(range(paper.mesh.position, 2)[1]).toBeGreaterThan(range(body(top, 'craft-button').mesh.position, 2)[1] - 0.6);
      const heights = (s: Scene3D, id: string) => {
        const p = body(s, id).mesh.position;
        return [...range(p, 2), p.reduce((a, v, k) => a + (k % 3 === 2 ? v : 0), 0) / (p.length / 3)];
      };
      for (const [id, whole] of [['craft-yarn', false], ['craft-button', true]] as const) {
        const alone = heights(buildScene3D({ ...input, layers: [thing(id)] }), id);
        const on = heights(buildScene3D({ ...input, layers: [over(id), thing(id)] }), id);
        if (whole) expect(on[0]).toBeGreaterThan(alone[0] + 0.05);
        else expect(on[0]).toBeCloseTo(alone[0], 1);
        expect(on[2]).toBeGreaterThan(alone[2] + 0.02);
      }
    });

    it('nothing is made again while nothing changes', () => {
      const again = buildScene3D(input);
      expect(body(again, 'craft-yarn').mesh).toBe(body(buildScene3D(input), 'craft-yarn').mesh);
    });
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
