/**
 * Paper tape burns as the thin paper it is: with the card under it, a little sooner where it hangs free, and what is cut loose falls off. Other tape, and
 * every strip made before (no TapeLayer.charV), shrinks and darkens as it always did.
 */
import { describe, expect, it } from 'vitest';
import { InProcessWorker } from '../../build/__tests__/fakeWorker';
import { bakeStripSteps } from '../../build/burnPiece';
import { ownEdgeAt } from '../../build/ownTear';
import { endsOnItsLine, tapeHoles } from '../../build/tapeHoles';
import { PieceWorkerPool } from '../../build/worker/pool';
import { engine, layerMatrix } from '../../engine/Engine';
import { tapeFS } from '../../glue/shaders';
import { decodeBurn, emptyGrid, encodeBurn, sampleBurn, type BurnMap } from '../../model/burn';
import { createProject, createTapeLayer } from '../../model/factory';
import type { Project, TapeKind, TapeLayer } from '../../model/types';
import { mat3Apply, mat3Invert } from '../../render/glkit';
import { SceneBuilder } from '../../three/scene3d';
import { finish } from '../../util/steps';
import { askFire } from '../ask';
import { singeEdges } from '../edges';
import { buildGrid, burnResult, writeBurn, type BurnResult, type Shapes } from '../grid';
import { burnsAsPaper } from '../tape';
import { differs } from './sameWays';

const shapes: Shapes = { built: () => undefined, matrix: (l, b) => layerMatrix(l, b) };
const card = (): Project => ({ ...createProject({ dpi: 100, sizeMm: { w: 100, h: 140 } }), id: 'a card with tape' });
const mm = 100 / 25.4;
function strip(p: Project, tape: TapeKind, x: number, y: number, more: Partial<TapeLayer> = {}): TapeLayer {
  return { ...createTapeLayer(p, x * mm, y * mm, 0), id: tape, seed: 5, tape, lengthMm: 40, widthMm: 15, color: '#e6d9b3', ...more };
}
function edges(p: Project, skill = 0.5): BurnResult {
  const g = buildGrid(p, shapes);
  singeEdges(g, skill, 3);
  g.sim.crumble();
  return burnResult(g, shapes);
}
function match(p: Project, x: number, y: number, held = 2): BurnResult {
  const g = buildGrid(p, shapes);
  for (let t = 0; t < 6; t += 1 / 60) {
    if (t < held) g.sim.permit(x, y, 14);
    g.sim.stepHeld(1 / 60, t < held ? [{ x, y, power: 4, radius: 3.6 }] : [], t < held ? 0 : 3.2);
  }
  g.sim.crumble();
  return burnResult(g, shapes);
}
/** How much of the strip, and of the card, is gone at a spot of the card, mm. */
const of = (l: TapeLayer, r: BurnResult) => { const g = decodeBurn(r.layers.find((c) => c.id === l.id)!.burn!), inv = mat3Invert(layerMatrix(l, null)); return (x: number, y: number, what: 'gone' | 'scorch' = 'gone') => { const [u, v] = mat3Apply(inv, x * mm, y * mm); return sampleBurn(g, g[what], u, v); }; };
const ofCard = (r: BurnResult) => { const g = decodeBurn(r.card!); return (x: number, y: number, what: 'gone' | 'scorch' = 'gone') => sampleBurn(g, g[what], x * mm, y * mm); };

/** A card with a clean round hole from before. */
function holeAt(x: number, y: number, r: number): BurnMap {
  const g = emptyGrid(0, 0, mm, 100, 140);
  for (let k = 0; k < g.gone.length; k++) if (Math.hypot((k % 100) + 0.5 - x, Math.floor(k / 100) + 0.5 - y) < r) g.gone[k] = 255;
  return encodeBurn(g);
}

describe('paper tape in a fire', () => {
  it('is masking and washi tape, on strips made since', () => {
    const p = card();
    for (const [kind, is] of [['masking', true], ['washi', true], ['clear', false], ['glitter', false], ['duct', false], ['electrical', false]] as const) {
      expect(burnsAsPaper(strip(p, kind, 50, 50)), kind).toBe(is);
      expect(burnsAsPaper(strip(p, kind, 50, 50, { charV: undefined })), `${kind} from before`).toBe(false);
    }
  });

  it('across a burnt edge it ends where the card ends, browns there, keeps its size, and nothing is left hanging beside the card', () => {
    for (const kind of ['masking', 'washi'] as const)
      for (const overEdge of ['out', 'cut'] as const) {
        const p = card(), l = strip(p, kind, 95, 70, { overEdge }); // (from 75 to 115 mm: 15 mm of it beyond the card)
        p.layers = [l];
        const r = edges(p), at = of(l, r), under = ofCard(r);
        expect(r.layers).toHaveLength(1);
        expect(r.layers[0].tape).toBeUndefined();
        let end = 0, cardEnd = 0;
        for (let y = 64; y <= 76; y += 2) {
          for (let x = 80; x < 100; x += 0.2) { if (at(x, y) < 0.5) end = Math.max(end, x); if (under(x, y) < 0.5) cardEnd = Math.max(cardEnd, x); }
          for (let x = 100; x < 116; x += 0.5) expect(at(x, y), `${kind} at ${x}, ${y}`).toBeGreaterThan(0.5);
        }
        // (the upper sheet is never beyond the lower one, and hardly further back)
        expect(end).toBeLessThanOrEqual(cardEnd + 0.4);
        expect(end).toBeGreaterThan(cardEnd - 4);
        expect(at(end - 0.6, 70, 'scorch')).toBeGreaterThan(0.2);
        expect(at(80, 70, 'scorch')).toBeLessThan(0.1);
      }
  });

  it('it scorches like the card it lies on: at least as far in as the bare card there, not twice as far, and black at its end', () => {
    for (const kind of ['masking', 'washi'] as const) {
      const p = card(), l = strip(p, kind, 95, 70, { overEdge: 'out', widthMm: 30 });
      p.layers = [l];
      const r = edges(p), at = of(l, r), bare = ofCard(edges({ ...p, layers: [] }));
      let on = 0, off = 0, rows = 0, black = 0;
      for (let y = 58; y <= 82; y += 0.5, rows++) {
        let end = 0;
        for (let x = 80; x < 100; x += 0.1) {
          if (at(x, y) < 0.5) { end = x; if (at(x, y, 'scorch') > 0.25) on += 0.1; }
          if (bare(x, y) < 0.5 && bare(x, y, 'scorch') > 0.25) off += 0.1;
        }
        if (at(end - 0.1, y, 'scorch') > 0.8) black++;
      }
      expect(on / rows, kind).toBeGreaterThan(1.05 * (off / rows));
      expect(on / rows, kind).toBeLessThan(2 * (off / rows));
      expect(black / rows, kind).toBeGreaterThan(0.8);
    }
  });

  it('a piece of it that a thing over the edge holds stays', () => {
    const p = card(), l = strip(p, 'masking', 95, 70, { overEdge: 'out' }), far = strip(p, 'duct', 112, 70, { id: 'held', overEdge: 'out' });
    l.holds = { v: 1, ids: ['held'], card: true };
    p.layers = [far, l];
    expect(of(l, edges(p))(110, 70)).toBeLessThan(0.5);
  });

  it('burns through with the card under the match, and not beside it', () => {
    const p = card(), l = strip(p, 'washi', 50, 70);
    p.layers = [l];
    const r = match(p, 50, 70), at = of(l, r), under = ofCard(r);
    expect([at(50, 70), under(50, 70)]).toEqual([1, 1]);
    let both = 0, only = 0;
    for (let x = 32; x <= 68; x += 0.5) for (let y = 64; y <= 76; y += 0.5) { if (at(x, y) > 0.5) { if (under(x, y) > 0.5) both++; else only++; } }
    expect(both).toBeGreaterThan(50);
    expect(only).toBeLessThan(0.6 * both);
    expect(at(33, 70)).toBe(0);
  });

  it('burns sooner where it hangs over a hole than where it is stuck on', () => {
    const burnt = (hole: boolean): number => {
      const p = card(), l = strip(p, 'masking', 50, 70, { lengthMm: 60 });
      if (hole) p.burn = holeAt(50, 70, 7);
      p.layers = [l];
      const g = buildGrid(p, shapes), i = Math.round(70 / g.cellMm) * g.sim.w + Math.round(50 / g.cellMm);
      for (let t = 0; t < 5; t += 1 / 60) { g.sim.permit(50, 70, 14); g.sim.stepHeld(1 / 60, [{ x: 50, y: 70, power: 4, radius: 3.6 }], 0); if (g.sim.f[g.level.get('masking')!][i] < 0.5) return t; }
      return 9;
    };
    expect(burnt(true)).toBeLessThan(burnt(false));
  });

  it('a strip that burns again goes on from where it was', () => {
    const p = card(), l = strip(p, 'masking', 80, 70);
    p.layers = [l];
    writeBurn(p, edges(p));
    const once = p.layers[0].burn!, r = match(p, 72, 70);
    const now = decodeBurn(r.layers[0].burn!), was = decodeBurn(once);
    expect([now.w, now.h]).toEqual([was.w, was.h]);
    expect(now.gone.every((v, k) => v >= was.gone[k])).toBe(true);
    expect(now.gone.reduce((n, v) => n + (v > 127 ? 1 : 0), 0)).toBeGreaterThan(was.gone.reduce((n, v) => n + (v > 127 ? 1 : 0), 0) + 40);
  });

  it('is gone with the paper when hardly any of it is left', () => {
    const p = card();
    p.layers = [strip(p, 'masking', 102, 70, { lengthMm: 8, overEdge: 'out' })];
    expect(edges(p, 0.1).layers).toEqual([{ id: 'masking', remove: true }]);
  });
});

describe('any other strip', () => {
  it('shrinks and darkens, a paper one from before too, and has no marks', () => {
    for (const [kind, charV] of [['clear', 1], ['glitter', 1], ['duct', 1], ['electrical', 1], ['masking', undefined], ['washi', undefined]] as const) {
      const p = card(), l = strip(p, kind, 60, 70, { charV });
      p.layers = [l];
      const [c] = match(p, 60, 70).layers;
      expect(c.burn, kind).toBeUndefined();
      expect(c.tape!.lengthMm, kind).toBeLessThan(40);
      expect(c.tape!.color, kind).not.toBe(l.color);
    }
  });
});

describe('burnt paper tape as every view shows it', () => {
  const burnt = (): { p: Project; l: TapeLayer; r: BurnResult } => {
    const p = card(), r = (p.layers = [strip(p, 'masking', 95, 70, { overEdge: 'out' })], edges(p));
    writeBurn(p, r);
    return { p, l: p.layers[0] as TapeLayer, r };
  };

  it('its outline ends at the fire, on the side of the card, and only a burnt strip has one', () => {
    const { p, l, r } = burnt(), m = layerMatrix(l, null), e = tapeHoles(p, l, m, null)!, gone = of(l, r);
    expect(tapeHoles(p, { ...l, burn: undefined }, m, null)).toBeNull();
    for (const [x, y] of [[78, 70], [90, 66], [90, 74]]) expect(ownEdgeAt(e, x * mm, y * mm), `${x}, ${y}`).toBeGreaterThan(0.5);
    for (const [x, y] of [[104, 70], [112, 72], [104, 60], [112, 80]]) expect(ownEdgeAt(e, x * mm, y * mm), `${x}, ${y}`).toBeLessThan(-0.5);
    let off = 0;
    for (let y = 64; y <= 76; y += 1) for (let x = 80; x < 110; x += 0.5) if (gone(x, y) > 0.5 !== ownEdgeAt(e, x * mm, y * mm) < 0) off++;
    expect(off).toBeLessThan(12);
  });

  it('3D paper and photos build the strip only as far as it is there', () => {
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    g.requestAnimationFrame ??= () => 1;
    const { p } = burnt(), area = (q: Project): number => {
      const s = new SceneBuilder().build(engine.renderInput(q)).sheets.find((v) => v.layerId === 'masking')!, { position: P, index: I } = s.mesh;
      let a = 0;
      for (let i = 0; i < I.length; i += 3) { const [u, v, w] = [I[i], I[i + 1], I[i + 2]].map((k) => 3 * k); a += Math.abs((P[v] - P[u]) * (P[w + 1] - P[u + 1]) - (P[w] - P[u]) * (P[v + 1] - P[u + 1])) / 4; }
      return a;
    };
    const whole = area({ ...p, layers: [{ ...p.layers[0], burn: undefined } as TapeLayer] });
    expect(area(p)).toBeLessThan(0.75 * whole);
    expect(area(p)).toBeGreaterThan(0.3 * whole);
  }, 30_000);

  it('over any edge of the card, Standard ends it on the line where 3D paper ends it, with a table round the card or without', () => {
    // (the drawn pictures are asked by tests/burn/tapeEnds.mjs)
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    g.requestAnimationFrame ??= () => 1;
    for (const table of [false, true]) for (const overEdge of ['out', 'cut', undefined] as const) {
      const p = card();
      p.finish = { ...p.finish, showSurface: table };
      p.layers = ([[30, 3, Math.PI / 2], [97, 40, 0], [60, 137, Math.PI / 2], [3, 90, 0]] as const).flatMap(([x, y, turn], n) => (['masking', 'washi'] as const).map((tape, k) => {
        const l = strip(p, tape, n % 2 ? x : x + 25 * k - 10, n % 2 ? y + 25 * k - 10 : y, { id: `${tape} ${n}`, overEdge, lengthMm: 30, widthMm: 13 });
        return { ...l, transform: { ...l.transform, rotation: turn } };
      }));
      writeBurn(p, edges(p));
      const input = engine.renderInput(p), scene = new SceneBuilder().build(input);
      expect(input.layers).toHaveLength(8);
      for (const rl of input.layers) {
        const name = `${rl.layer.id} ${overEdge} ${table}`;
        // (what lies beyond that line is given back by Standard: Renderer.holdCorner)
        expect(endsOnItsLine(rl), name).toBe(true);
        const { mesh } = scene.sheets.find((q) => q.layerId === rl.layer.id)!, P = mesh.position;
        let there = 0;
        for (const k of mesh.index) { const d = ownEdgeAt(rl.ownEdge!, P[3 * k] * mm, -P[3 * k + 1] * mm); if (!(d > -0.5)) expect(d, name).toBeGreaterThan(-0.5); if (d > 1) there++; }
        expect(there, name).toBeGreaterThan(10);
        // (and of what hung out over the edge nothing is on the right side of it)
        const inv = mat3Invert(rl.layerMatrix);
        let over = 0;
        for (let x = -12; x <= 112; x++) for (let y = -12; y <= 152; y++) {
          const [u, v] = mat3Apply(inv, x * mm, y * mm);
          if ((x > 0 && x < 100 && y > 0 && y < 140) || Math.abs(u) > 15 * mm || Math.abs(v) > 6.5 * mm) continue;
          over++;
          expect(ownEdgeAt(rl.ownEdge!, x * mm, y * mm), `${name} at ${x}, ${y}`).toBeLessThan(0.05);
        }
        expect(over, name).toBeGreaterThan(50);
      }
    }
  }, 60_000);

  it('is no matter of a strip that is whole, or that only tore with the card', () => {
    const p = card(), l = strip(p, 'masking', 95, 70), line = tapeHoles(p, { ...l, burn: holeAt(50, 70, 7) }, layerMatrix(l, null), null)!;
    expect([endsOnItsLine({ layer: l }), endsOnItsLine({ layer: l, ownEdge: line }), endsOnItsLine({ layer: { ...l, burn: holeAt(50, 70, 7) } as TapeLayer })]).toEqual([false, false, false]);
  });

  it('is browned and charred at the rim and left alone away from it, the same from a worker', async () => {
    const { l } = burnt(), own = [227, 211, 164], b = finish(bakeStripSteps(l.burn!, own, mm)), at = (x: number, y: number) => { const [u, v] = mat3Apply(mat3Invert(layerMatrix(l, null)), x * mm, y * mm), i = Math.floor(((u - b.rect[0]) / b.rect[2]) * b.w), j = Math.floor(((v - b.rect[1]) / b.rect[3]) * b.h), q = 4 * (j * b.w + i); return own.map((c, k) => (c * b.mul[q + k]) / 255 + b.add[q + k]); };
    expect(at(78, 70)).toEqual(own);
    let dark = 0, brown = 0;
    for (let y = 64; y <= 76; y += 0.2) for (let x = 85; x < 100; x += 0.2) { const [R, G, B] = at(x, y); if (R < 70) dark++; else if (R > 90 && R < 200 && R > B + 40 && G < R) brown++; }
    expect(dark).toBeGreaterThan(20);
    expect(brown).toBeGreaterThan(40);
    const pool = new PieceWorkerPool(1, () => new InProcessWorker() as unknown as Worker);
    expect(differs(await askFire<'strip'>({ what: 'strip', map: { ...l.burn! }, own, pxPerMm: mm }, { signal: new AbortController().signal, pool }), b)).toBe('');
  });

  it('has a program of its own: that of every other strip is the one it was, without a word of fire', () => {
    for (const k of [1, 2]) {
      const plain = tapeFS(k), fire = tapeFS(k, 0, true);
      expect(plain).not.toMatch(/fire/i);
      // (it only adds: every line of the plain one is there, in its order)
      let at = 0;
      const lines = fire.split('\n');
      for (const line of plain.split('\n')) { while (at < lines.length && lines[at] !== line) at++; expect(at, line).toBeLessThan(lines.length); at++; }
      expect(lines.length).toBeGreaterThan(plain.split('\n').length + 10);
    }
  });
});
