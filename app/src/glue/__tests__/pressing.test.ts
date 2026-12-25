import { describe, expect, it } from 'vitest';
import { buildGlueMap, glueCockleFactor } from '../glueMap';
import { contactLiftMm, defaultPressing, pressedLift, pressingSpreadScale } from '../contact';
import { getPaperType } from '../../model/papers';
import { sanitizeLayerOptionals } from '../../project/zip';
import type { GlueTypeId, PieceLook } from '../../model/types';
import type { Layer } from '../../model/types';

const PPM = 300 / 25.4;

function look(type: GlueTypeId, skill: number, pressing?: number): PieceLook {
  return {
    cut: { tool: 'scissors', skill, marginMm: 0, marginFill: 'paper', fillHoles: true, roughness: 0.2, seed: 1 },
    paper: { type: 'cardstock', tint: null, printMode: 'none', halftoneLpi: 85, wrinkle: 0, aging: 0 },
    glue: { type, amount: 0.7, mess: 0.6, lift: 0.2, ...(pressing === undefined ? {} : { pressing }) },
  };
}

function map(l: PieceLook): Uint8ClampedArray {
  const w = 30 * PPM, h = 20 * PPM, pad = Math.ceil(14 * PPM);
  const ring: [number, number][] = [[0, 0], [w, 0], [w, h], [0, h]];
  const out = buildGlueMap({ cut: { rings: [ring], slits: [], creases: [], flaps: [] }, rectX: -pad, rectY: -pad, width: Math.ceil(w) + 2 * pad, height: Math.ceil(h) + 2 * pad, look: l, paper: getPaperType('cardstock'), pxPerMm: PPM, seed: 5 });
  return out as Uint8ClampedArray;
}
const sum = (a: Uint8ClampedArray) => a.reduce((s, v, i) => s + v * ((i % 4) + 1), 0);

describe('pressing (GLU-033)', () => {
  it('absent equals the default value: identical maps', () => {
    for (const skill of [0, 0.5, 0.75, 1]) for (const t of ['pva', 'glitter-glue', 'glue-stick'] as GlueTypeId[]) {
      const a = map(look(t, skill));
      const b = map(look(t, skill, defaultPressing(skill)));
      expect(a.length, `${t} ${skill}`).toBe(b.length);
      expect(a.every((v, i) => v === b[i]), `${t} ${skill}`).toBe(true);
    }
  });
  it('harder pressing squeezes wet glue further out', () => {
    const lo = sum(map(look('pva', 0.5, 0.05))), hi = sum(map(look('pva', 0.5, 1)));
    expect(hi).not.toBe(lo);
    expect(pressingSpreadScale(look('pva', 0.5, 1))).toBeGreaterThan(pressingSpreadScale(look('pva', 0.5, 0.05)));
    expect(pressingSpreadScale(look('pva', 0.5))).toBe(1);
  });
  it('cockle only changes with an explicit pressing', () => {
    const paper = getPaperType('cardstock');
    const base = glueCockleFactor(look('pva', 0.2), paper);
    expect(glueCockleFactor(look('pva', 0.2, defaultPressing(0.2)), paper)).toBe(base);
    expect(glueCockleFactor(look('pva', 0.2, 1), paper)).not.toBe(base);
  });
  it('contact lift falls with pressing; none = 0', () => {
    const paper = getPaperType('cardstock');
    expect(contactLiftMm(look('pva', 0.5, 0), paper)).toBeGreaterThan(contactLiftMm(look('pva', 0.5, 1), paper));
    expect(contactLiftMm(look('none', 0.5), paper)).toBe(0);
  });
  it('the loader clamps pressing and drops junk', () => {
    const mk = (p: unknown) => ({ kind: 'shape', look: { glue: { type: 'pva', pressing: p } } }) as unknown as Layer;
    const a = mk(3); sanitizeLayerOptionals(a);
    expect(a.look?.glue?.pressing).toBe(1);
    const b = mk('x'); sanitizeLayerOptionals(b);
    expect(b.look?.glue && 'pressing' in b.look.glue).toBe(false);
    const c = mk(-1); sanitizeLayerOptionals(c);
    expect(c.look?.glue?.pressing).toBe(0);
  });
});

describe('pressing moves the edges (GLU-035)', () => {
  const of = (skill: number, pressing?: number, v?: 2, type: GlueTypeId = 'pva'): PieceLook => {
    const l = look(type, skill, pressing);
    if (v) l.glue.pressingV = v;
    return l;
  };
  it('a card saved before (no pressingV) keeps its edges as they were', () => {
    for (const p of [undefined, 0, 1]) expect(pressedLift(of(0.25, p))).toBe(0.2);
  });
  it("barely pressed stands up, pressed hard lies flat, the maker's own pressing changes nothing", () => {
    for (const skill of [0, 0.25, 0.5]) {
      expect(pressedLift(of(skill, 0, 2))).toBeGreaterThan(0.8);
      expect(pressedLift(of(skill, 1, 2))).toBeCloseTo(0, 6);
      expect(pressedLift(of(skill, defaultPressing(skill), 2))).toBe(0.2);
    }
  });
  it('a loose piece does not care, and a bad version mark is dropped on load', () => {
    expect(pressedLift(of(0.25, 0, 2, 'none'))).toBe(0.2);
    const layer = { look: { glue: { pressing: 0.5, pressingV: 7 } } } as unknown as Layer;
    sanitizeLayerOptionals(layer);
    expect((layer as unknown as { look: { glue: object } }).look.glue).toEqual({ pressing: 0.5 });
  });
});