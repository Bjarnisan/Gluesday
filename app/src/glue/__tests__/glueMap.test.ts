import { describe, expect, it } from 'vitest';
import { counted } from '../../util/__tests__/workOf';
import { buildGlueMap, glueOutsetMm } from '../glueMap';
import { planTapeStrips } from '../tapePlan';
import { signedDistance, rasterizeRings } from '../sdf';
import { getPaperType } from '../../model/papers';
import type { GlueTypeId, PieceLook } from '../../model/types';
import type { Ring } from '../../build/types';
import { GlueField } from '../field';
import { paintGlitterGlue, paintPva, type PaintArgs } from '../painters';

const PPM = 300 / 25.4;

function look(type: GlueTypeId, mess: number, amount = 0.7): PieceLook {
  return {
    cut: { tool: 'scissors', skill: 0.6, marginMm: 0, marginFill: 'paper', fillHoles: true, roughness: 0.2, seed: 1 },
    paper: { type: 'cardstock', tint: null, printMode: 'none', halftoneLpi: 85, wrinkle: 0, aging: 0 },
    glue: { type, amount, mess, lift: 0.2 },
  };
}

function rect(wMm: number, hMm: number): Ring {
  const w = wMm * PPM, h = hMm * PPM;
  return [[0, 0], [w, 0], [w, h], [0, h]];
}
function circle(rMm: number): Ring {
  const r = rMm * PPM;
  const out: Ring = [];
  for (let i = 0; i < 48; i++) out.push([r + Math.cos((i / 48) * Math.PI * 2) * r, r + Math.sin((i / 48) * Math.PI * 2) * r]);
  return out;
}

function build(type: GlueTypeId, mess: number, ring: Ring, seed = 11, amount = 0.7) {
  const pad = Math.ceil(14 * PPM);
  let maxX = 0, maxY = 0;
  for (const [x, y] of ring) { maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const width = Math.ceil(maxX) + 2 * pad, height = Math.ceil(maxY) + 2 * pad;
  const t0 = performance.now();
  const data = buildGlueMap({ cut: { rings: [ring], slits: [], creases: [], flaps: [] }, rectX: -pad, rectY: -pad, width, height, look: look(type, mess, amount), paper: getPaperType('cardstock'), pxPerMm: PPM, seed });
  const ms = performance.now() - t0;
  // inside mask at full res for stats
  const inside = rasterizeRings([ring], -pad, -pad, 1, width, height);
  const s = { underIn: 0, nIn: 0, surfOut: 0, heightOut: 0, glitOut: 0, nOut: 0, surfIn: 0, underOut: 0 };
  if (data) {
    for (let i = 0; i < width * height; i++) {
      if (inside[i]) {
        s.nIn++;
        s.underIn += data[i * 4] / 255;
        s.surfIn += data[i * 4 + 1] / 255;
      } else {
        s.nOut++;
        s.surfOut += data[i * 4 + 1] / 255;
        s.heightOut += data[i * 4 + 2] / 255;
        s.glitOut += data[i * 4 + 3] / 255;
        s.underOut += data[i * 4] / 255;
      }
    }
  }
  return { data, ms, width, height, s };
}

describe('glue map', () => {
  it('signed distance is sane', () => {
    const w = 40, h = 30;
    const inside = rasterizeRings([[[10, 10], [30, 10], [30, 20], [10, 20]]], 0, 0, 1, w, h);
    const { sd, nearestInside } = signedDistance(inside, w, h);
    expect(sd[15 * w + 20]).toBeGreaterThan(4);
    expect(sd[15 * w + 2]).toBeLessThan(-7);
    expect(nearestInside[15 * w + 2]).toBe(15 * w + 10);
  });

  it('none -> null', () => {
    expect(build('none', 0.5, rect(20, 20)).data).toBeNull();
  });

  const types: GlueTypeId[] = ['glue-stick', 'pva', 'rubber-cement', 'spray', 'glitter-glue', 'hot-glue', 'foam-pads', 'tape-corners'];
  for (const t of types) {
    it(`${t}: deterministic, sensible coverage, mess scales visible glue`, () => {
      const a = build(t, 0.8, rect(40, 30));
      const b = build(t, 0.8, rect(40, 30));
      expect(a.data).not.toBeNull();
      let same = a.data!.length === b.data!.length;
      for (let i = 0; same && i < a.data!.length; i++) same = a.data![i] === b.data![i];
      expect(same).toBe(true);
      const clean = build(t, 0, rect(40, 30));
      const under = a.s.underIn / a.s.nIn;
      const vis = a.s.surfOut / a.s.nOut;
      const visClean = clean.s.surfOut / Math.max(1, clean.s.nOut);
      console.log(`${t.padEnd(14)} under=${under.toFixed(2)} visOut(m.8)=${vis.toFixed(4)} visOut(m0)=${visClean.toFixed(4)} h=${(a.s.heightOut / a.s.nOut).toFixed(4)} glit=${(a.s.glitOut / a.s.nOut).toFixed(4)} surfIn=${(a.s.surfIn / a.s.nIn).toFixed(4)} underOut=${(a.s.underOut / a.s.nOut).toFixed(4)} ${a.ms.toFixed(1)}ms`);
      expect(under).toBeGreaterThan(0.02);
      expect(under).toBeLessThanOrEqual(1);
      if (t !== 'tape-corners' && t !== 'foam-pads') expect(vis).toBeGreaterThan(visClean);
      expect(a.s.underOut / a.s.nOut).toBeLessThan(0.01);
    });
  }

  it('glue stick on a circle at several mess levels', () => {
    for (const m of [0, 0.35, 0.7, 1]) {
      for (const seed of [1, 2, 3]) {
        const r = build('glue-stick', m, circle(11), seed);
        console.log(`stick circle mess ${m} seed ${seed}: under=${(r.s.underIn / r.s.nIn).toFixed(2)} visOut=${(r.s.surfOut / r.s.nOut).toFixed(4)}`);
      }
    }
  });

  it('big piece performance', async () => {
    // (rounds of its loops for each pixel of a full card, not milliseconds: util/__tests__/workOf.ts; 4 to 6.2 when written)
    const pad = Math.ceil(14 * PPM), ring = rect(127, 178), width = Math.ceil(ring[2][0]) + 2 * pad, height = Math.ceil(ring[2][1]) + 2 * pad;
    await counted(() => import('../glueMap'), (m, workOf) => {
      for (const t of ['glue-stick', 'pva', 'spray'] as GlueTypeId[]) {
        const each = workOf(() => m.buildGlueMap({ cut: { rings: [ring], slits: [], creases: [], flaps: [] }, rectX: -pad, rectY: -pad, width, height, look: look(t, 0.6), paper: getPaperType('cardstock'), pxPerMm: PPM, seed: 3 })) / (width * height);
        expect(each, `${t} full card ${width}x${height}`).toBeLessThan(10);
      }
    });
  });

  it('outset and tape plan', () => {
    expect(glueOutsetMm({ type: 'spray', amount: 0.5, mess: 1, lift: 0 })).toBeGreaterThan(10);
    const s = planTapeStrips([rect(40, 30)], PPM, 5);
    expect(s.length).toBeGreaterThanOrEqual(1);
    expect(s.length).toBeLessThanOrEqual(4);
    const small = planTapeStrips([rect(12, 15)], PPM, 5);
    expect(small.length).toBe(1);
  });
});

describe('squeeze-out bead minimum width takes the God-like physics scale (SKL-42)', () => {
  function paint(fn: typeof paintPva, skill: number | undefined, seed = 5, mess = 0.9): Uint8ClampedArray {
    const ring = rect(30, 24);
    const pad = Math.ceil(8 * PPM);
    const width = Math.ceil(30 * PPM) + 2 * pad, height = Math.ceil(24 * PPM) + 2 * pad;
    const f = new GlueField({ width, height, pxPerMm: PPM, maxCells: 170_000 });
    f.setShape([ring], -pad, -pad);
    const a: PaintArgs = { amount: 0.6, mess, seed, paper: getPaperType('cardstock'), ...(skill === undefined ? {} : { skill }) };
    fn(f, a);
    return f.toRGBA()!;
  }
  const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.length === b.length && a.every((v, i) => v === b[i]);
  const outside = (a: Uint8ClampedArray) => { let n = 0; for (let i = 1; i < a.length; i += 4) if (a[i] > 0) n++; return n; };
  it('pva: the squeeze-out follows the hand: a clumsy one presses out more than a skilled one', () => {
    const cells = (a: Uint8ClampedArray) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i + 1] > 40) n++; return n; };
    let clumsy = 0, skilled = 0;
    for (const seed of [5, 6, 7, 8]) { clumsy += cells(paint(paintPva, 0, seed)); skilled += cells(paint(paintPva, 0.75, seed)); }
    expect(clumsy).toBeGreaterThan(skilled);
  });
  for (const [name, fn] of [['glitter-glue', paintGlitterGlue]] as const) {
    it(`${name}: skill <= 0.75 is byte-identical to no skill (the pre-change maps); God-like thins the minimum bead`, () => {
      let differs = 0;
      for (const [seed, mess] of [[5, 0.9], [6, 0.3], [7, 0.12], [8, 0.05], [9, 0.15], [10, 0.2], [11, 0.25], [12, 0.4], [13, 0.5], [14, 0.6]]) {
        const base = paint(fn, undefined, seed, mess);
        for (const s of [0, 0.25, 0.5, 0.75]) expect(same(paint(fn, s, seed, mess), base), `skill ${s}`).toBe(true);
        const god = paint(fn, 1, seed, mess);
        if (!same(god, base)) differs++;
        expect(outside(god)).toBeGreaterThanOrEqual(outside(base)); // thinner minimum: beads reach further along the edge
      }
      if (name === 'glitter-glue') expect(differs).toBeGreaterThan(0);
    });
  }
});




