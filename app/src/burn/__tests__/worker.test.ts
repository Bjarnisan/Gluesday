/**
 * What fire does is worked out in the piece workers. It must be the same to the last bit as on the page, over sizes, skills and seeds, for new marks
 * and for old ones (cards from before Project.burnedAs, 2 and 3; maps of 1.0.0), and also where the page does it in steps, without workers.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InProcessWorker } from '../../build/__tests__/fakeWorker';
import { bakeCardBurn, burnPieces, burnSprite, toBurn } from '../../build/burnPiece';
import { BuildCancelledError } from '../../build/pieceJobs';
import { rasterizePiece } from '../../build/rasterize';
import type { BuiltPiece } from '../../build/types';
import { PieceWorkerPool } from '../../build/worker/pool';
import { rasterizeCoverage } from '../../geometry/raster';
import type { Sprite } from '../../craftbox/canvas';
import { cutPiece } from '../../cut';
import { circleRing, lookFor, maskFromRings, source } from '../../cut/__tests__/fixtures';
import { decodeBurn, encodeBurn } from '../../model/burn';
import type { CutToolId, GlueTypeId } from '../../model/types';
import { finish } from '../../util/steps';
import { afterFire, keepBeyond, knowsBeyond, pastTheEdge, wholeCard } from '../../render/burntShape';
import { packMap, shadowSize } from '../../render/shadowMap';
import { askFire, burnPiecesSoon, burnSpriteSoon, shadowsSoon } from '../ask';
import { singeEdges } from '../edges';
import { burnResult, buildGrid, gridSteps, marksAsk } from '../grid';
import { copySteps, fireSteps } from '../work';
import { cardToBurn, differs, marks } from './sameWays';

const MM = 4, workers: InProcessWorker[] = [];
let pool: PieceWorkerPool;
beforeEach(() => {
  workers.length = 0;
  pool = new PieceWorkerPool(2, () => {
    const w = new InProcessWorker();
    workers.push(w);
    return w as unknown as Worker;
  });
});
const signal = () => new AbortController().signal;
const asked = () => workers.flatMap((w) => w.received).filter((m) => m.type === 'burn').length;

function piece(tool: CutToolId, skill: number, glue: GlueTypeId, seed: number, size: number): BuiltPiece {
  const look = lookFor(tool, skill, { seed });
  look.glue = { ...look.glue, type: glue };
  const src = source(maskFromRings([circleRing(size / 2 + 10, size / 2 + 10, size / 2)], size + 20, size + 20), look, { seed });
  return rasterizePiece(src, cutPiece(src, MM), MM);
}
/** The same as ink on what lies below (handwriting). */
const inked = (p: BuiltPiece): BuiltPiece => ({ ...p, ink: { multiply: true, map: Uint8ClampedArray.from(p.albedo.data, (v, i) => (v + i) & 255) } });

describe('a piece burnt by a worker', () => {
  const TOOLS: CutToolId[] = ['scissors', 'torn', 'burned', 'knife'], GLUES: GlueTypeId[] = ['pva', 'none', 'hot-glue', 'glue-stick'];
  it('is bit for bit the piece burnt on the page, over sizes, hands and seeds, for new and old marks', async () => {
    let changed = 0;
    for (let n = 0; n < 20; n++) {
      const size = [60, 130, 240][n % 3], one = piece(TOOLS[n % 4], (n % 5) / 4, GLUES[(n >> 1) % 4], 100 + 7 * n, size), p = n % 6 === 5 ? inked(one) : one;
      const map = marks(p.x, p.y, p.width, p.height, [30, 70][n % 2], n, { old: n % 3 === 0, met: n % 3 === 1 }), o = { map, buildScale: 1, pxPerMm: MM, tag: `t${n}` };
      const before = finish(copySteps(toBurn(p))).copy, here = burnPieces([p], o), there = await burnPiecesSoon([p], { ...o, map: { ...map } }, { signal: signal(), pool });
      expect(differs(there, here), `${n}`).toBe('');
      expect(differs(await burnPiecesSoon([p], o, { signal: signal(), pool: null }), here), `${n} in steps`).toBe('');
      // (the page goes on drawing the piece as it was)
      expect(differs(toBurn(p), before), `${n}: the piece itself`).toBe('');
      if (here[0] !== p) changed++;
    }
    expect(changed).toBeGreaterThan(17);
    expect(asked()).toBe(20);
  }, 120_000);

  it('stays the same object where no fire was at it, is not even sent when it lies far from it, and is gone where all of it burnt', async () => {
    const p = piece('scissors', 0.5, 'none', 3, 60), far = { ...p, key: 'far', x: p.x + 5000 };
    const g = { ...decodeBurn(marks(p.x, p.y, p.width, p.height, 30, 1)) }, ash = encodeBurn({ ...g, gone: g.gone.map(() => 255) });
    const opts = { map: ash, buildScale: 1, pxPerMm: MM, tag: 'x' };
    expect(burnPieces([p, far], opts)).toEqual([far]);
    const left = await burnPiecesSoon([p, far], opts, { signal: signal(), pool });
    expect(left).toHaveLength(1);
    expect(left[0]).toBe(far);
    expect(asked()).toBe(1);
    expect((await burnPiecesSoon([far], opts, { signal: signal(), pool }))[0]).toBe(far);
  });

  it('holds for craft things too', async () => {
    const w = 90, h = 70, s: Sprite = { x0: -45, y0: -35, w, h, alb: Uint8Array.from({ length: 4 * w * h }, (_, i) => (i * 37) & 255), nrm: new Uint8Array(4), geo: new Float32Array(4), ext: new Uint8Array(4), drape: true, holes: Float32Array.of(-10, -5, 2, 0, 0, 2, 40, 30, 2) };
    for (const burns of [true, false])
      for (let n = 0; n < 4; n++) {
        const o = { map: marks(-45, -35, w, h, 40, n, { old: n % 2 === 0 }), buildScale: 1, pxPerMm: MM, tag: '' }, here = burnSprite(s, o, burns);
        expect(here).not.toBe(s);
        expect(differs(await burnSpriteSoon(s, o, burns, { signal: signal(), pool }), here)).toBe('');
      }
  });
});

describe("the card's own burn", () => {
  it('is bit for bit what the page paints, on a rectangle and on a shape', async () => {
    for (let n = 0; n < 9; n++) {
      const w = [120, 210, 300][n % 3], h = Math.round(w * 1.4), map = marks(0, 0, 500, 700, [40, 110][n % 2], n, { old: n % 3 === 0, met: n % 3 === 1 }), k = w / 500, foil = n === 7;
      const shape = n % 2 ? [circleRing(w / 2, h / 2, w / 2 - 3)] : null;
      const here = bakeCardBurn(map, w, h, k, 6 * k, foil, shape ? rasterizeCoverage(shape, w, h) : undefined);
      const ask = { what: 'card' as const, map: { ...map }, w, h, texelsPerPx: k, pxPerMm: 6 * k, foil, shape };
      expect(differs(await askFire<'card'>(ask, { signal: signal(), pool }), here), `${n}`).toBe('');
      expect(differs(await askFire<'card'>(ask, { signal: signal(), pool: null }), here), `${n} in steps`).toBe('');
    }
  }, 60_000);
});

describe('what is drawn from a burn', () => {
  it('the outline that fire left, and its holes beyond the edge, are the same from a worker', async () => {
    for (let n = 0; n < 6; n++) {
      const W = 500, H = 700, map = marks(0, 0, W, H, [60, 100][n % 2], n), g = decodeBurn(map);
      // (the fire took a side of the card)
      const side = encodeBurn({ ...g, gone: g.gone.map((v, k) => (k % g.w < 4 + (k % 7) ? 255 : v)) }), plain = wholeCard(W, H, 6);
      const o = n % 3 ? plain : { ...plain, key: `round ${n}`, shaped: true, rings: [circleRing(W / 2, H / 2, 240)] };
      const here = { past: pastTheEdge(side, o), left: afterFire(side, o) }, again = { ...side };
      keepBeyond(again, o, await askFire<'beyond'>({ what: 'beyond', map: again, outline: o }, { signal: signal(), pool }));
      expect(knowsBeyond(again, o)).toBe(true);
      const there = { past: pastTheEdge(again, o), left: afterFire(again, o) };
      expect(there.left.key).not.toBe(here.left.key);
      expect(differs({ ...there, left: { ...there.left, key: '' } }, { ...here, left: { ...here.left, key: '' } }), `${n}`).toBe('');
      expect(differs(decodeBurn(there.past), decodeBurn({ ...here.past })), `${n}`).toBe('');
      expect(here.past.data).not.toBe(side.data);
    }
  });

  it('the map of the shadow of a burnt piece is the one the renderer would make', async () => {
    const p = piece('scissors', 0.5, 'pva', 3, 240), [q] = burnPieces([p], { map: marks(p.x, p.y, p.width, p.height, 40, 2, { met: true }), buildScale: 1, pxPerMm: MM, tag: 'x' });
    await shadowsSoon([q], MM, 1, { signal: signal(), pool });
    const { of, ...shade } = q.shade!;
    expect(of).toBe(q.fields);
    expect(shade).toEqual(packMap(q.fields, q.width, q.height, ...shadowSize(q.paper, MM, 1)));
  });
});

describe('the marks a fire leaves', () => {
  it('are the same from a worker, for burnt edges and for a hole through two layers, at every level of skill', async () => {
    let n = 0, burnt = 0;
    for (const skill of [0, 0.25, 0.5, 0.75, 1])
      for (const as of [1, 2, 3] as const) {
        n++;
        const { name, project, shapes } = await cardToBurn({ seed: n, skill, as, sizeMm: n % 2 ? { w: 74, h: 105 } : { w: 120, h: 90 }, shape: n % 5 === 3, opens: n % 4 === 2, burnt: n % 3 === 0 ? 'old' : n % 3 === 1 ? 'new' : undefined });
        // the edges: singed by the worker itself, on a grid that knows nothing of how the paper burns
        const here = buildGrid(project, shapes);
        singeEdges(here, skill, n);
        here.sim.crumble();
        const want = burnResult(here, shapes), still = finish(gridSteps(project, shapes, true));
        const ask = { what: 'marks' as const, marks: { ...marksAsk(still, shapes), edges: { skill, seed: n } } }, asIs = finish(copySteps(ask)).copy;
        const there = await askFire<'marks'>(ask, { signal: signal(), pool });
        expect(differs(there.result, want), `edges ${name}`).toBe('');
        expect(differs(ask, asIs), 'what was sent is still whole').toBe('');
        expect(differs((finish(fireSteps(ask)) as typeof there).result, want), `edges in steps ${name}`).toBe('');
        expect(differs(ask, asIs), 'and after the page did it').toBe('');
        // (the grids that come with the maps are what the maps say)
        for (const { map, grid } of there.grids) expect(differs(grid, decodeBurn({ ...map })), name).toBe('');
        expect(there.grids.length).toBe([want.card, want.back, ...want.layers.map((l) => l.burn), there.under].filter(Boolean).length);
        // a match
        const g = buildGrid(project, shapes), x = 0.33 * g.sim.w * g.cellMm, y = 0.34 * g.sim.h * g.cellMm;
        for (let t = 0; t < 3; t += 1 / 60) {
          const on = t < 1.6;
          if (on) g.sim.permit(x, y, 9);
          g.sim.stepHeld(1 / 60, on ? [{ x, y, power: 4, radius: 3.6 }] : [], on ? 0 : 3.2);
        }
        g.sim.crumble();
        const hole = burnResult(g, shapes), far = await askFire<'marks'>({ what: 'marks', marks: marksAsk(g, shapes) }, { signal: signal(), pool });
        expect(differs(far.result, hole), `hole ${name}`).toBe('');
        if (hole.card && hole.layers.length > 1) burnt++;
      }
    expect(burnt).toBeGreaterThan(8);
  }, 300_000);
});

describe('when it does not go as planned', () => {
  const ask = () => {
    const p = piece('scissors', 0.5, 'pva', 3, 130);
    return { p, o: { map: marks(p.x, p.y, p.width, p.height, 40, 2, { met: true }), buildScale: 1, pxPerMm: MM, tag: 'x' } };
  };
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));

  it('the page does it where no worker can be started, and when one breaks', async () => {
    const { p, o } = ask(), want = burnPieces([p], o);
    const none = new PieceWorkerPool(2, () => { throw new Error('no workers here'); });
    expect(differs(await burnPiecesSoon([p], o, { signal: signal(), pool: none }), want)).toBe('');
    const soon = burnPiecesSoon([p], o, { signal: signal(), pool });
    await new Promise((r) => setTimeout(r, 0));
    while (!workers.length) await new Promise((r) => setTimeout(r, 0));
    workers.forEach((w) => w.fail('it broke'));
    expect(differs(await soon, want)).toBe('');
  });

  it('is given up when the build is, and the next one gets its place', async () => {
    const { p, o } = ask();
    for (let n = 0; n < 6; n++) {
      const stop = new AbortController(), soon = burnPiecesSoon([p], o, { signal: stop.signal, pool });
      const over = expect(soon).rejects.toBeInstanceOf(BuildCancelledError);
      await new Promise((r) => setTimeout(r, n));
      stop.abort();
      await over;
    }
    expect(differs(await burnPiecesSoon([p], o, { signal: signal(), pool }), burnPieces([p], o))).toBe('');
  });
});
