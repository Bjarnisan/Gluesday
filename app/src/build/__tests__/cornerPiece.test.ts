/**
 * CUT-211: worn corners in the piece's own picture, only for pieces made with the newer mark of handling (handV 2); a card saved
 * before keeps its pictures, with no mark at all and with the older one.
 */
import { describe, expect, it } from 'vitest';
import { cornerPieces, cornerSteps, wornCorners, wornHeight } from '../cornerPiece';
import { runInSteps } from '../../util/stepRunner';
import { layerWornChance, wornChance } from '../../model/wornCorners';
import { buildKey } from '../builder';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import type { Ring } from '../../geometry/polygon';
import type { BuiltPiece } from '../types';

/** 30 x 20 mm, a point every 0.5 mm, y down. */
function rect(w = 30, h = 20): Ring {
  const out: Ring = [];
  for (let x = 0; x < w; x += 0.5) out.push([x, 0]);
  for (let y = 0; y < h; y += 0.5) out.push([w, y]);
  for (let x = w; x > 0; x -= 0.5) out.push([x, h]);
  for (let y = h; y > 0; y -= 0.5) out.push([0, y]);
  return out;
}
const area = (r: Ring) => Math.abs(r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length][1] - y * r[(i + 1) % r.length][0], 0)) / 2;

const K = 8, PAD = 16;
/** The same rectangle as a built piece, 8 px per mm. */
function piece(seed: number, over: Partial<BuiltPiece> = {}): BuiltPiece {
  const w = 30 * K + 2 * PAD, h = 20 * K + 2 * PAD;
  const fields = new Float32Array(4 * w * h), albedo = new Uint8ClampedArray(4 * w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = Math.min(x + 0.5 - PAD, w - PAD - x - 0.5, y + 0.5 - PAD, h - PAD - y - 0.5);
      fields[4 * (y * w + x)] = Math.max(-PAD, Math.min(PAD, d));
      albedo.set([120, 160, 100, 255], 4 * (y * w + x));
    }
  return {
    key: 'main', x: -PAD, y: -PAD, width: w, height: h, pad: PAD, albedo: { width: w, height: h, data: albedo }, fields, glue: null,
    look: { cut: { tool: 'scissors' }, glue: { type: 'glue-stick' }, paper: {} } as never, paper: { stiffness: 0.5 } as never,
    elevationMm: 0, rings: [rect().map(([x, y]) => [x * K, y * K] as [number, number])], seed, version: 'v', ...over,
  };
}
const worn = (p: BuiltPiece) => /worn:(.*)$/.exec(p.version)?.[1].split(';') ?? [];

describe('worn corners', () => {
  it('come more often from a rough hand and much handling, never from a perfect one or on what was never handled', () => {
    expect(wornChance(0, 1)).toBeGreaterThan(wornChance(0.5, 1));
    expect(wornChance(0.5, 1.5)).toBeGreaterThan(wornChance(0.5, 1));
    expect(wornChance(1, 2)).toBe(0);
    expect(wornChance(0.5, 0)).toBe(0);
  });

  it('are at most two of a piece, not on most pieces, of both kinds, never twice the same', () => {
    let pieces = 0, crushed = 0, bent = 0;
    const seen = new Set<string>();
    for (let seed = 0; seed < 600; seed++) {
      const wear = wornCorners([rect()], seed, wornChance(0.5, 1), 20);
      if (!wear) continue;
      pieces++;
      expect(wear.corners.length).toBeLessThanOrEqual(2);
      for (const c of wear.corners) {
        if (c.kind === 'crush') crushed++;
        else {
          bent++;
          expect(c.long).toBeGreaterThan(4);
          expect(c.long).toBeLessThanOrEqual(11.5);
          expect(c.high).toBeLessThanOrEqual(2.5);
        }
        expect(wornHeight(c, c.at[0], c.at[1])).toBeGreaterThan(0.2);
        expect(wornHeight(c, 15, 10)).toBe(0);
        seen.add(`${c.long.toFixed(4)} ${c.high.toFixed(4)}`);
      }
      // (only the corners go)
      const lost = area(rect()) - area(wear.rings[0]);
      expect(lost).toBeGreaterThan(-0.01);
      expect(lost).toBeLessThan(10);
    }
    expect(pieces / 600).toBeGreaterThan(0.12);
    expect(pieces / 600).toBeLessThan(0.35);
    expect(crushed).toBeGreaterThan(20);
    expect(bent).toBeGreaterThan(20);
    expect(seen.size).toBe(crushed + bent);
  });

  it('are put into the picture: the outline, the raised paper and the two faces', () => {
    let crush = false, bend = false;
    for (let seed = 0; seed < 300 && !(crush && bend); seed++) {
      const before = piece(seed), [after] = cornerPieces([before], { pxPerMm: K, chance: 0.1 });
      const kinds = worn(after).map((s) => s[0]);
      if (!kinds.length) {
        expect(after).toBe(before);
        continue;
      }
      // the piece that was handed in is as it was
      expect(before.fields.filter((_, i) => i % 4 === 3).every((v) => v === 0)).toBe(true);
      expect(Math.max(...after.fields.filter((_, i) => i % 4 === 3))).toBeGreaterThan(0.08);
      const lost = before.fields.reduce((n, v, i) => (i % 4 === 0 && v > 0 && after.fields[i] <= 0 ? n + 1 : n), 0);
      if (kinds.includes('c')) {
        crush = true;
        expect(lost).toBeGreaterThan(4);
        expect(lost / (K * K)).toBeLessThan(10);
      } else {
        expect(lost).toBe(0);
        expect(after.rings).toBe(before.rings);
      }
      if (kinds.includes('b')) {
        bend = true;
        // a face turned from the lamp or to it, and the picture without that light for the views that bend the paper
        let most = 0;
        for (let i = 1; i < after.albedo.data.length; i += 4) most = Math.max(most, Math.abs(after.albedo.data[i] - 160));
        expect(most).toBeGreaterThan(8);
        expect(after.plain!.data[1]).toBe(160);
        expect(after.plain!.data.every((v, i) => v === before.albedo.data[i])).toBe(true);
      }
    }
    expect(crush && bend).toBe(true);
  });

  it('are the same bit for bit when they are made in slices', async () => {
    const many = Array.from({ length: 24 }, (_, s) => piece(s)), o = { pxPerMm: K, chance: 0.2 };
    const once = cornerPieces(many, o), sliced = (await runInSteps(cornerSteps(many, o)).done)!;
    expect(once.filter((p) => worn(p).length).length).toBeGreaterThan(2);
    expect(sliced.length).toBe(once.length);
    // (as bytes, by hand: toEqual on so many values takes seconds)
    const bytes = (p: BuiltPiece) => [p.fields, p.worn, p.albedo.data, p.plain?.data, p.soft?.data].map((v) => (v ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : new Uint8Array(0)));
    const same = (p: BuiltPiece, q: BuiltPiece) => {
      const other = bytes(q);
      return bytes(p).every((v, k) => v.length === other[k].length && v.every((n, i) => n === other[k][i]));
    };
    sliced.forEach((p, i) => {
      expect([p.version, p.rings]).toEqual([once[i].version, once[i].rings]);
      expect(same(p, once[i])).toBe(true);
    });
  });

  it('are not on torn pieces or on foam pads', () => {
    for (let seed = 0; seed < 100; seed++) {
      for (const look of [{ cut: { tool: 'torn' }, glue: { type: 'pva' }, paper: {} }, { cut: { tool: 'scissors' }, glue: { type: 'foam-pads' }, paper: {} }]) {
        const p = piece(seed, { look: look as never });
        expect(cornerPieces([p], { pxPerMm: K, chance: 0.2 })[0]).toBe(p);
      }
    }
  });
});

describe('a card saved before', () => {
  const project = () => {
    const p = createProject();
    p.finish = { ...p.finish, handling: 0.6 };
    return p;
  };

  it('keeps its pieces, with no mark and with the older one; a new piece gets the new one', () => {
    const p = project(), l = createShapeLayer(p, 'rect');
    expect(l.handV).toBe(2);
    const chance = (q: typeof l) => layerWornChance(p, q, resolveLook(p, q));
    expect(chance(l)).toBeGreaterThan(0);
    const older = { ...l, handV: 1 as const }, oldest = { ...l, handV: undefined };
    expect(chance(older)).toBe(0);
    expect(chance(oldest)).toBe(0);
    expect(buildKey(p, older)).not.toContain('worn');
    expect(buildKey(p, oldest)).not.toContain('worn');
    // how much the card was handled is nothing to any picture; on a card never handled no corner is worn
    for (const q of [older, l]) expect(buildKey({ ...p, finish: { ...p.finish, handling: 1 } }, q)).toBe(buildKey(p, q));
    expect(layerWornChance({ ...p, finish: { ...p.finish, handling: 0 } }, l, resolveLook(p, l))).toBe(0);
  });
});
