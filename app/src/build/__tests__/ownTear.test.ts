/**
 * CUT-199: a piece across the card's torn edge tears along a line of its own, as its own paper, the same in every view
 * (build/ownTear.ts, engine/Engine.ts ownEdge). "The letters tear shouldn't align perfectly with the tear in the card as it's
 * a different element and often a different material."
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { cardOutline } from '../../cut/cardOutline';
import { cardEdgeAt } from '../cardEdgeAt';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import { sticksOut } from '../../model/cardShapes';
import type { PaperTypeId, Project, ShapeLayer, TapeKind } from '../../model/types';
import { mat3Apply } from '../../render/glkit';
import { LIFE } from '../../raytrace/shape/life';
import { setSeededRandom } from '../../util/random';
import { SceneBuilder } from '../../three/scene3d';
import { rimOf } from '../../three/scene3d/rim';
import { ownEdgeAt, ownLine } from '../ownTear';
import { keptPieces } from '../keptPiece';
import { createPieceHandler } from '../worker/handler';
import { keptFromWire, keptToWire, type FromWorker } from '../worker/protocol';

let E: typeof import('../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

let made = 0;
/** The same card for the tests that only look at one: laid, cut and torn once. */
const shared = new Map<string, Promise<Project>>();
const sameCard = (skill: number, o: Parameters<typeof card>[1] = {}): Promise<Project> => {
  const key = `${skill} ${JSON.stringify(o)}`, p = shared.get(key) ?? card(skill, o);
  shared.set(key, p);
  return p;
};
/** A torn card with a strip of `paper` across its bottom edge, wider than the card, laid by a hand of `skill`. */
async function card(skill: number, o: { paper?: PaperTypeId; y?: number; w?: number; h?: number; edge?: 'torn' | 'scissors'; out?: boolean; seed?: number; bare?: boolean } = {}): Promise<Project> {
  setSeededRandom(1);
  const p = createProject({ dpi: 150 }), { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'own-tear';
  p.background = { ...p.background, edge: o.edge ?? 'torn' };
  // (on the table, unless `bare`)
  p.finish = { ...p.finish, showSurface: !o.bare };
  const l = createShapeLayer(p, 'rect', '#2a5cc0') as ShapeLayer;
  p.layers = [
    {
      ...l,
      id: `strip${made++}`,
      seed: o.seed ?? 11,
      width: (o.w ?? 1.2) * W,
      height: (o.h ?? 0.16) * H,
      ...(o.out ? { overEdge: 'out' as const } : {}),
      transform: { ...l.transform, x: 0.5 * W, y: (o.y ?? 1) * H, scale: 1, rotation: 0 },
      look: { ...l.look, cut: { ...l.look.cut, skill, marginMm: 0 }, paper: { ...l.look.paper, type: o.paper ?? 'printer' } },
    },
  ];
  setSeededRandom(null);
  for (const q of p.layers) await E.engine.builder.ensure(p, q);
  return p;
}

/** The piece's outline along the card's bottom edge: how far each point lies inside the card's own line, mm (+ on the card). */
function offsets(p: Project): number[] {
  const rl = E.engine.renderInput(p).layers.find((r) => r.layer.id === p.layers[0].id)!, o = cardOutline(p)!, at = cardEdgeAt(o), ppm = o.pxPerMm;
  const { widthPx: W, heightPx: H } = p.canvas, out: number[] = [];
  for (const piece of rl.built!.pieces)
    for (const ring of piece.rings)
      for (const [x, y] of ring) {
        const [X, Y] = mat3Apply(rl.layerMatrix, x, y);
        if (Y > H - 6 * ppm && X > 12 * ppm && X < W - 12 * ppm) out.push(at(0, X, Y) / ppm);
      }
  return out;
}
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

describe('CUT-199: a piece across the torn edge tears on a line of its own', { timeout: 180000 }, () => {
  it('its line strays from the card\'s, both ways: more than 0.3 mm on average at Weekend crafter, a few tenths at God-like', async () => {
    const weekend = offsets(await sameCard(0.5));
    expect(weekend.length).toBeGreaterThan(100);
    expect(mean(weekend.map(Math.abs))).toBeGreaterThan(0.3);
    expect(weekend.filter((d) => d > 0.15).length).toBeGreaterThan(0.1 * weekend.length);
    expect(weekend.filter((d) => d < -0.15).length).toBeGreaterThan(0.1 * weekend.length);
    const god = offsets(await card(1));
    expect(mean(god.map(Math.abs))).toBeLessThan(0.5);
    expect(mean(god.map(Math.abs))).toBeLessThan(mean(weekend.map(Math.abs)));
  });

  it('a card from before (no edgeSeen) with no table around it is drawn straight in Standard: what lies across is not torn there', async () => {
    const p = await card(0.5, { bare: true });
    delete p.edgeSeen;
    const rl = E.engine.renderInput(p).layers.find((r) => r.layer.id === p.layers[0].id)!;
    expect(rl.layer).toBe(p.layers[0]);
    expect(rl.built).toBe(E.engine.builder.latest(p.layers[0].id));
  });

  it('a new card with no table: the same pieces as on one, torn on their own line', async () => {
    const bare = await card(0.5, { bare: true }), of = (p: Project) => E.engine.renderInput(p).layers.find((r) => r.layer.id === p.layers[0].id)!;
    const off = of(bare), on = of({ ...bare, finish: { ...bare.finish, showSurface: true } });
    expect(off.layer.fromDesk?.torn?.length).toBeGreaterThan(0);
    expect(off.built!.pieces.map((q) => q.rings)).toEqual(on.built!.pieces.map((q) => q.rings));
  });

  it('it never takes more than 1.5 mm beyond the card\'s line, even at Daycare: letters stay readable', async () => {
    for (const seed of [11, 12, 13]) {
      const most = Math.max(...offsets(await card(0, { seed })));
      expect(most).toBeLessThan(1.5);
    }
  });

  it('torn as its own paper: the band, the fibres and the colour of its tear are its paper\'s, not the card\'s', async () => {
    const band: number[] = [];
    for (const paper of ['tissue', 'cardstock'] as const) {
      const p = await sameCard(0.5, { paper }), input = E.engine.renderInput(p), rl = input.layers.find((r) => r.layer.id === p.layers[0].id)!;
      // Standard: its pieces are its paper (the hairs of the torn run, u_efRip, take their length from it)
      expect(rl.built!.pieces.every((q) => q.paper.id === paper)).toBe(true);
      const sheet = new SceneBuilder().build(input, { photo: LIFE }).sheets.find((q) => q.id.startsWith(`${p.layers[0].id}/`) && q.kind === 'paper')!;
      // 3D paper and the photo: the band of its torn core is its paper's (the photo's fibres read the sheet's paper too)
      expect(sheet.piece!.paper.id).toBe(paper);
      expect(sheet.material.tornBandMm).toBeCloseTo(Math.max(0.3, sheet.piece!.paper.tearCoreMm), 6);
      band.push(sheet.material.tornBandMm);
    }
    expect(band[0]).not.toBe(band[1]);
  });

  it('Standard, 3D paper and the photo draw the same line: none of them trims it at the card\'s, all show it torn', async () => {
    const p = await sameCard(0.5), input = E.engine.renderInput(p), rl = input.layers.find((r) => r.layer.id === p.layers[0].id)!;
    // Standard: it trims itself (sticks out, so u_clip leaves it alone) and is torn along its runs (u_efRip, the band from G)
    expect(sticksOut(p, rl.layer)).toBe(true);
    expect(rl.layer.fromDesk?.torn?.length).toBeGreaterThan(0);
    expect(rl.built!.pieces.some((q) => Array.from(q.fields).some((v, i) => i % 4 === 1 && v < -0.5))).toBe(true);
    const rim = rimOf(p)!;
    for (const photo of [false, true]) {
      const s = new SceneBuilder().build(input, photo ? { photo: LIFE } : {}), sheet = s.sheets.find((q) => q.id.startsWith(`${p.layers[0].id}/`) && q.kind === 'paper')!;
      expect(sheet.material.tornBandMm).toBeGreaterThan(0);
      const { position: v } = sheet.mesh;
      let outside = 0;
      for (let k = 0; k < v.length; k += 3) if (rim.inside(v[k], v[k + 1]) < -0.2) outside++;
      expect(outside, photo ? 'photo' : '3D paper').toBeGreaterThan(0);
    }
  });

  it('a card that was cut, a piece that does not reach the edge, and one let stick out are left exactly as they were', async () => {
    for (const [name, p] of [['cut', await card(0.5, { edge: 'scissors' })], ['inside', await card(0.5, { y: 0.5, w: 0.5 })], ['out', await card(0.5, { out: true })]] as const) {
      const rl = E.engine.renderInput(p).layers.find((r) => r.layer.id === p.layers[0].id)!;
      expect(rl.layer === p.layers[0], name).toBe(true);
      expect(rl.built).toBe(E.engine.builder.latest(p.layers[0].id));
    }
  });

  it('a narrow piece keeps the sides the scissors cut: the torn band lies along the tear only, however close the tear runs', async () => {
    for (const skill of [0, 0.5, 0.75]) {
      // a strip 4 mm high across the bottom edge: what is left of it is about 2 mm high, its cut top side close to the tear
      const p = await card(skill, { h: 4 / 177.8 }), l = p.layers[0], built = E.engine.builder.latest(l.id)!;
      const m = E.engine.renderInput(p).layers.find((r) => r.layer.id === l.id)!.layerMatrix;
      const line = ownLine(p, l, built, m)!;
      const ppm = line.opts.pxPerMm;
      let bySide = 0, bandOnSide = 0, byTear = 0;
      for (const kept of keptPieces(line.near, line.opts)) {
        const was = line.near.find((q) => q.key === kept.key)!;
        for (let k = 0; k < kept.fields.length; k += 4) {
          const r = was.fields[k], cutNearer = kept.fields[k] === r;
          if (r > 0.05 * ppm && r < 0.4 * ppm && cutNearer) {
            bySide++;
            if (kept.fields[k + 1] !== was.fields[k + 1]) bandOnSide++;
          }
          if (kept.fields[k] > 0 && kept.fields[k] < r - 0.3 * ppm && kept.fields[k + 1] !== was.fields[k + 1]) byTear++;
        }
      }
      expect(bySide, `skill ${skill}: pixels by the cut side`).toBeGreaterThan(50);
      expect(bandOnSide, `skill ${skill}: torn band on the cut side`).toBe(0);
      expect(byTear, `skill ${skill}: the band along the tear`).toBeGreaterThan(50);
    }
  });

  it('on screen it is torn in a piece worker, to the very same pieces as here', async () => {
    const p = await sameCard(0.5, { paper: 'tissue' }), l = p.layers[0], built = E.engine.builder.latest(l.id)!;
    const m = E.engine.renderInput(p).layers.find((r) => r.layer.id === l.id)!.layerMatrix;
    const line = ownLine(p, l, built, m)!;
    expect(line.near.length).toBeGreaterThan(0);
    const here = keptPieces(line.near, line.opts);
    const reply = await new Promise<FromWorker>((done) => createPieceHandler((r) => done(structuredClone(r)))(structuredClone({ type: 'kept', id: 1, pieces: line.near.map(keptToWire), opts: line.opts })));
    if (reply.type !== 'kept') throw new Error(JSON.stringify(reply).slice(0, 300));
    const there = reply.pieces.map((w) => keptFromWire(w, line.near.find((q) => q.key === w.key)!));
    expect(there.map((q) => q.key)).toEqual(here.map((q) => q.key));
    there.forEach((q, i) => {
      expect(q.version).toBe(here[i].version);
      expect(q.paper).toBe(here[i].paper);
      expect(q.rings).toEqual(here[i].rings);
      expect(q.fields).toEqual(here[i].fields);
      expect(q.albedo.data).toEqual(here[i].albedo.data);
    });
  });
});

/** A torn card with a strip of `tape` laid across its bottom edge (along the strip, over the edge), by a hand of `skill`. */
function taped(tape: TapeKind, skill: number, o: { seed?: number; y?: number; heart?: boolean } = {}): Project {
  setSeededRandom(1);
  const p = createProject({ dpi: 150 }), { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'own-tape';
  p.background = { ...p.background, edge: 'torn', ...(o.heart ? { shape: { v: 1, kind: 'heart' } as const } : {}) };
  p.finish = { ...p.finish, showSurface: true };
  const l = createTapeLayer(p, 0.5 * W, (o.y ?? 1) * H, Math.PI / 2);
  p.layers = [{ ...l, id: `tape${made++}`, seed: o.seed ?? 21, tape, lengthMm: 50, widthMm: 40, laid: { v: 2, skill } }];
  setSeededRandom(null);
  return p;
}

describe('CUT-199: tape across the torn edge', { timeout: 180000 }, () => {
  /** Where the strip ends on the card's side: how far its own line lies from the card's, mm, across the strip (not its sides). */
  const strays = (p: Project): number[] => {
    const rl = E.engine.renderInput(p).layers[0], own = rl.ownEdge!, o = cardOutline(p)!, at = cardEdgeAt(o), ppm = o.pxPerMm, W = p.canvas.widthPx;
    return own.keep.flat().filter(([X, Y]) => Math.abs(X - 0.5 * W) < 17 * ppm && Y > p.canvas.heightPx - 8 * ppm).map(([X, Y]) => at(0, X, Y) / ppm);
  };

  it('masking tape tears on a line of its own, short and ragged, close to the card\'s; washi strays further', () => {
    let masking = 0, washi = 0;
    for (const seed of [21, 22, 23]) {
      const m = strays(taped('masking', 0.5, { seed })), w = strays(taped('washi', 0.5, { seed }));
      expect(m.length).toBeGreaterThan(50);
      expect(mean(m.map(Math.abs))).toBeGreaterThan(0.1);
      expect(Math.max(...m.map(Math.abs))).toBeLessThan(1.5);
      masking += mean(m.map(Math.abs)), washi += mean(w.map(Math.abs));
    }
    expect(masking).toBeLessThan(washi);
  });

  it('3D paper and the photo end the strip on that line, not on the card\'s', () => {
    const p = taped('masking', 0), input = E.engine.renderInput(p), own = input.layers[0].ownEdge!, rim = rimOf(p)!, ppm = p.canvas.dpi / 25.4;
    expect(own).toBeTruthy();
    for (const photo of [false, true]) {
      const s = new SceneBuilder().build(input, photo ? { photo: LIFE } : {}), sheet = s.sheets.find((q) => q.id === p.layers[0].id)!, v = sheet.mesh.position;
      let beyondOwn = 0, beyondCard = 0;
      for (let k = 0; k < v.length; k += 3) {
        if (ownEdgeAt(own, v[k] * ppm, -v[k + 1] * ppm) < -0.3) beyondOwn++;
        if (rim.inside(v[k], v[k + 1]) < -0.2) beyondCard++;
      }
      expect(beyondOwn, photo ? 'photo' : '3D paper').toBe(0);
      expect(beyondCard, photo ? 'photo' : '3D paper').toBeGreaterThan(0);
    }
  });

  it.each([false, true])('clear tape does not tear: it stays whole and hangs on over the table, in every view (a heart: %s)', (heart) => {
    const p = taped('clear', 0.5, { heart }), input = E.engine.renderInput(p), rl = input.layers[0], rim = rimOf(p)!;
    expect(sticksOut(p, rl.layer)).toBe(true);
    for (const photo of [false, true]) {
      const s = new SceneBuilder().build(input, photo ? { photo: LIFE } : {}), v = s.sheets.find((q) => q.id === p.layers[0].id)!.mesh.position;
      let far = Infinity;
      for (let k = 0; k < v.length; k += 3) far = Math.min(far, rim.inside(v[k], v[k + 1]));
      expect(far, photo ? 'photo' : '3D paper').toBeLessThan(-15);
    }
  });

  it('tape that lies on the card, and tape on a card that was cut, are left exactly as they were', () => {
    for (const p of [taped('masking', 0.5, { y: 0.5 }), taped('clear', 0.5, { y: 0.5 }), { ...taped('masking', 0.5), background: { ...taped('masking', 0.5).background, edge: 'scissors' as const } }]) {
      const rl = E.engine.renderInput(p).layers[0];
      expect(rl.layer).toBe(p.layers[0]);
      expect(rl.ownEdge).toBeUndefined();
    }
  });
});
