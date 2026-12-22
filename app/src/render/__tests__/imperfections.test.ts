/**
 * Handling & wear uniforms (render/imperfections.ts): off at 0, deterministic, bounded bow, unbiased
 * sheet-to-sheet colour, the card as the colour reference, kids-only trace lines.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_HANDLING, IMPERF_OFF, imperfections, type ImperfInput } from '../imperfections';
import { getPaperImperf, getPaperType } from '../../model/papers';
import type { PaperParams, PaperTypeId } from '../../model/types';
import { STYLE_IDS, STYLE_SKILL } from '../../model/styleIds';

function input(over: Partial<ImperfInput> = {}, paper: PaperTypeId = 'construction'): ImperfInput {
  const pp: PaperParams = { type: paper, tint: null, printMode: 'auto', halftoneLpi: 85, wrinkle: 0, aging: 0 };
  return {
    handling: 0.35,
    paper: getPaperType(paper),
    paperParams: pp,
    skill: 0.7,
    glueAmount: 0.6,
    print: 'none',
    kind: 'shape',
    sheetKey: 'layer-1',
    pieceKey: '7:0',
    sizeMm: [60, 40],
    scan: false,
    ...over,
  };
}

const getPaperImperfFinger = (id: PaperTypeId) => getPaperImperf(id).finger;
const luma =(c: [number, number, number]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe('imperfections', () => {
  it('handling 0 is exactly IMPERF_OFF (bit-exact old render)', () => {
    expect(imperfections(input({ handling: 0 }))).toBe(IMPERF_OFF);
    expect(imperfections(input({ handling: 0.0005 }))).toBe(IMPERF_OFF);
    expect(imperfections(input({ handling: -1 }))).toBe(IMPERF_OFF);
    expect(imperfections(input({ handling: NaN }))).toBe(IMPERF_OFF);
    expect(IMPERF_OFF.handling).toBe(0);
    expect(IMPERF_OFF.dyeMul).toEqual([1, 1, 1]);
  });

  it('is deterministic', () => {
    const a = imperfections(input({ handling: 0.8, skill: 0.1 }));
    const b = imperfections(input({ handling: 0.8, skill: 0.1 }));
    expect(a).toEqual(b);
    // another piece differs somewhere
    const c = imperfections(input({ handling: 0.8, skill: 0.1, pieceKey: '7:1' }));
    expect(c).not.toEqual(a);
  });

  it('bow edge slope |K| L/2 stays <= 0.035 for 5-300 mm pieces', () => {
    let maxSeen = 0;
    for (const paper of ['glossy-photo', 'construction', 'printer', 'cardboard', 'tissue'] as PaperTypeId[])
      for (const L of [5, 10, 25, 60, 120, 200, 300])
        for (let k = 0; k < 40; k++)
          for (const h of [0.35, 1]) {
            const u = imperfections(input({ handling: h, pieceKey: `${k}:p`, sizeMm: [L, L * 0.6], glueAmount: 0 }, paper));
            const [a, b, , ] = u.bow;
            const c = u.bow[2];
            // largest |eigenvalue| of [[a, b], [b, c]]
            const m = (a + c) / 2;
            const d = Math.sqrt(((a - c) / 2) ** 2 + b * b);
            const kmax = Math.max(Math.abs(m + d), Math.abs(m - d));
            const slope = (kmax * L) / 2;
            maxSeen = Math.max(maxSeen, slope);
            expect(slope).toBeLessThanOrEqual(0.035 + 1e-9);
          }
    expect(maxSeen).toBeGreaterThan(0.01); // the bow is really there
  });

  it('dye lot: luma within +-6 %, mean 1 +- 0.3 % over 1000 sheets', () => {
    let sum = 0;
    const n = 1000;
    for (let s = 0; s < n; s++) {
      const u = imperfections(input({ sheetKey: `sheet-${s}`, pieceKey: `${s}:k` }));
      const l = luma(u.dyeMul);
      expect(Math.abs(l - 1)).toBeLessThanOrEqual(0.06);
      sum += l;
    }
    expect(Math.abs(sum / n - 1)).toBeLessThanOrEqual(0.003);
  });

  it('uneven paper: sheets match less and take ink in patches; paper that says nothing is even (SKL-46, PAP-43)', () => {
    const paper = (evenness?: number) => ({ ...input({}, 'printer').paperParams, evenness });
    const at = (sheet: number, evenness?: number) => imperfections(input({ sheetKey: `sheet-${sheet}`, print: 'inkjet', paperParams: paper(evenness) }, 'printer'));
    expect(at(1, 1)).toEqual(at(1));
    expect(at(1, 0.4).imp2[2]).toBeGreaterThan(2 * at(1).imp2[2]);
    const spread = (e: number) => Array.from({ length: 200 }, (_, s) => Math.abs(luma(at(s, e).dyeMul) - 1)).reduce((a, b) => a + b);
    expect(spread(0.4)).toBeGreaterThan(1.3 * spread(1));
  });

  it('pieces of one sheet share the dye lot (within +-0.5 %)', () => {
    const a = imperfections(input({ pieceKey: '1:a' }));
    const b = imperfections(input({ pieceKey: '2:b' }));
    expect(Math.abs(a.dyeMul[1] / b.dyeMul[1] - 1)).toBeLessThanOrEqual(0.0101);
  });

  it('the card is the colour reference: dyeMul 1, no trace, no bend', () => {
    for (let k = 0; k < 50; k++) {
      const u = imperfections(input({ kind: 'card', handling: 1, skill: 0.05, pieceKey: `card-${k}`, sizeMm: [210, 148] }));
      expect(u.dyeMul).toEqual([1, 1, 1]);
      expect(u.imp2[3]).toBe(0);
      expect(u.bend[3]).toBe(0);
    }
  });

  const traces = (over: Partial<ImperfInput>) => {
    let t = 0;
    for (let k = 0; k < 200; k++) t += imperfections(input({ handling: 0.8, pieceKey: `${k}:t`, ...over })).imp2[3];
    return t;
  };

  it('trace line only for dyed shapes / text cut below ladder .375 (research .5)', () => {
    expect(traces({ skill: 0.1, kind: 'shape' })).toBeGreaterThan(50);
    expect(traces({ skill: 0.1, kind: 'text' })).toBeGreaterThan(50);
    expect(traces({ skill: 0.5, kind: 'shape' })).toBe(0);
    expect(traces({ skill: 0.9, kind: 'text' })).toBe(0);
    expect(traces({ skill: 0.1, kind: 'image' })).toBe(0);
    expect(traces({ skill: 0.1, kind: 'shape', print: 'photo' })).toBe(0);
    expect(traces({ skill: 0.1, kind: 'shape', print: 'halftone' })).toBe(0);
  });

  it('skill is a LADDER value: traces follow skill, not style (PAP-17/18)', () => {
    // Kindergarten (.25 = research .25) traces; the threshold sits at ladder .375 (research .5)
    expect(traces({ skill: STYLE_SKILL.kindergarten, kind: 'shape' })).toBeGreaterThan(20);
    expect(traces({ skill: 0.36, kind: 'text' })).toBeGreaterThan(0);
    expect(traces({ skill: 0.38, kind: 'text' })).toBe(0);
    // Cut & Glue (Weekend crafter .5 = research .75) and every style at or above it: none. Styles between
    // .375 and .5 (zine .40, rustic .425, cartoon/tissue .475) had none at HEAD (research .55-.7) and still have none
    for (const id of STYLE_IDS) {
      const s = STYLE_SKILL[id];
      if (s >= 0.375) for (const kind of ['shape', 'text'] as const) expect(traces({ skill: s, kind }), `${id} ${kind}`).toBe(0);
    }
  });

  it('a glued piece bends by its size: a letter next to nothing, a big tree a little; full Evenness takes the light on it away', () => {
    const at = (L: number, k: number, more: object = {}) => {
      const u = imperfections(input({ handling: 0.25, skill: 0.5, glueAmount: 0.5, pieceKey: `${k}:q`, sizeMm: [L, L * 0.8], ...more }, 'printer'));
      return [(Math.hypot(u.bow[0], u.bow[1], u.bow[2]) * L) / 2, Math.abs(u.bend[3])];
    };
    for (let k = 0; k < 40; k++) {
      const [letterBow, letterBend] = at(10, k), [treeBow, treeBend] = at(84, k);
      expect(letterBow).toBeLessThan(0.008);
      expect(letterBend).toBe(0);
      expect(treeBow).toBeGreaterThan(0.015);
      expect(treeBend).toBeGreaterThan(0.01);
      expect(treeBend).toBeLessThan(0.1);
      expect(at(84, k, { light: 0 })).toEqual([0, 0]);
    }
  });

  it('scan finish: bow x0.3, no handling bend', () => {
    let bends = 0;
    for (let k = 0; k < 100; k++) {
      // thin, floppy tissue cut by a kid bends often when free
      const o = { handling: 1, skill: 0.05, pieceKey: `${k}:s`, sizeMm: [40, 30] as [number, number], glueAmount: 0 };
      if (imperfections(input(o, 'tissue')).bend[3] !== 0) bends++;
      expect(imperfections(input({ ...o, scan: true }, 'tissue')).bend[3]).toBe(0);
      // a bow below the slope clamp shows the 0.3 factor exactly
      const b = { handling: 0.35, pieceKey: `${k}:s`, sizeMm: [100, 60] as [number, number] };
      const free = imperfections(input(b, 'glossy-photo'));
      const scan = imperfections(input({ ...b, scan: true }, 'glossy-photo'));
      for (let i = 0; i < 3; i++) expect(scan.bow[i]).toBeCloseTo(free.bow[i] * 0.3, 12);
    }
    expect(bends).toBeGreaterThan(20);
  });

  it('God-like (SKL-42): no finger marks, traces or handling bends; Master paper artist keeps them', () => {
    let bendsMaster = 0;
    for (let k = 0; k < 100; k++) {
      const o = { handling: 1, pieceKey: `${k}:g`, sizeMm: [40, 30] as [number, number], glueAmount: 0 };
      const god = imperfections(input({ ...o, skill: 1 }, 'tissue'));
      const master = imperfections(input({ ...o, skill: 0.75 }, 'tissue'));
      expect(god.imp[2]).toBe(0);
      expect(god.bend[3]).toBe(0);
      expect(god.imp2[3]).toBe(0);
      expect(master.imp[2]).toBeGreaterThan(0);
      if (master.bend[3] !== 0) bendsMaster++;
      // paper and room terms (dust, scratches, bow, dye lot) do not depend on the hand
      expect(god.imp[0]).toBe(master.imp[0]);
      expect(god.bow).toEqual(master.bow);
      expect(god.dyeMul).toEqual(master.dyeMul);
    }
    expect(bendsMaster).toBeGreaterThan(5);
  });

  it('finger marks fade with skill as sticky fingers do: many at Daycare, few from Weekend crafter, none at God-like', () => {
    for (const kind of ['shape', 'card'] as const) {
      // (the card's own edge is always cut well: whose hands touched it is asked apart)
      const at = (s: number) => imperfections(input({ kind, skill: kind === 'card' ? 0.6 : s, maker: s, handling: 0.8 })).imp[2];
      const [d, k, w, m, g] = [0, 0.25, 0.5, 0.75, 1].map(at);
      expect(d).toBeCloseTo(0.8 * getPaperImperfFinger('construction') * (kind === 'card' ? 0.5 : 1), 12);
      expect(k).toBeLessThan(d);
      expect(w).toBeLessThan(k / 4);
      expect(m).toBeLessThan(w);
      expect(m).toBeGreaterThan(0);
      expect(g).toBe(0);
    }
    // more handling is still more prints at every level that leaves any
    expect(imperfections(input({ skill: 0.5, handling: 1 })).imp[2]).toBeGreaterThan(imperfections(input({ skill: 0.5, handling: 0.35 })).imp[2]);
  });

  it('rubbed patches: nothing to see on a handled card (0.35), clear on a well-loved one (critic L11)', () => {
    // the shader's rub strength: smoothstep(0.05, 0.5, scuff amount) (PIECE_FS, handling marks); at the
    // factory default the old linear amount gave brown foxing-like spots of +8 % luma on the navy card
    const strength = (a: number) => {
      const t = Math.min(1, Math.max(0, (a - 0.05) / 0.45));
      return t * t * (3 - 2 * t);
    };
    for (const paper of ['construction', 'cardstock', 'kraft', 'parchment'] as PaperTypeId[])
      for (const kind of ['card', 'shape'] as const)
        for (const skill of [0, 0.5, 1]) {
          const u = imperfections(input({ kind, skill, handling: DEFAULT_HANDLING }, paper));
          expect(strength(u.imp2[0]), `${paper} ${kind} ${skill}`).toBeLessThan(0.08);
        }
    expect(strength(imperfections(input({ kind: 'card', skill: 0.5, handling: 1 }, 'construction')).imp2[0])).toBeGreaterThan(0.5);
    // printed paper has no rubbed patches at all
    expect(imperfections(input({ handling: 1, print: 'photo' })).imp2[0]).toBe(0);
  });
});
