import { describe, expect, it } from 'vitest';
import { PIECE_FS, PIECE_FS_LEAN } from '../shaders/piece';
import { fits, nameIn, smallFor, smallPieces, smallSource } from '../shaders/pieceSmall';
import { TOOL_ID } from '../util';

/** The values of an ordinary glued piece cut with scissors, as the demo card's (look at them with tests/perf/small.mjs). */
const ORDINARY: Record<string, number | number[]> = {
  u_card: 0, u_tool: 0, u_hasGlue: 1, u_wrinkle: 0.06, u_foldAmt: [0, 0.2, 0], u_clip: [1500, 2100, 0, 8], u_handling: 0.25,
};
const CARD: Record<string, number | number[]> = { ...ORDINARY, u_card: 1, u_tool: 8, u_hasGlue: 0, u_wrinkle: 0 };
const pick = (v: Record<string, number | number[]>) => smallFor((n) => v[n] ?? 0)?.name ?? null;

describe('the small stand-ins for the piece program', () => {
  it('can be made for every cutting tool, and nothing they took for granted can be set any more', () => {
    for (const tool of Object.values(TOOL_ID))
      for (const s of smallPieces(tool)) {
        const src = smallSource(PIECE_FS_LEAN, s);
        for (const key of Object.keys(s.fixed)) {
          const name = key.split('.')[0];
          expect(src, `${s.name}: ${name}`).not.toMatch(new RegExp(`^[ \\t]*uniform[^;]*\\b${name}\\b[^_]`, 'm'));
          expect(src).toMatch(new RegExp(nameIn(s, name) === name ? `const \\w+ ${name} = ` : `#define ${name} vec\\d\\(`));
        }
      }
  });

  it('are made in one go over the text: each line of uniforms is replaced as if they were fixed one by one', () => {
    const piece = (fixed: Record<string, number>) => ({ name: 'x', fixed });
    expect(smallSource('  uniform float u_a, u_b, u_c;\nuniform highp vec4 u_clip;\nuniform int u_n;\nfloat f;', piece({ u_c: 0, u_a: 2, 'u_clip.z': 0, u_n: 3 })).split('\n'))
      .toEqual(['  const float u_a = 2.0;', '  const float u_c = 0.0;', '  uniform float u_b;', 'uniform highp vec4 u_clip_;', '#define u_clip vec4(u_clip_.x, u_clip_.y, 0.0, u_clip_.w)', 'const int u_n = 3;', 'float f;']);
  });

  it('leave every other uniform as it was', () => {
    const names = (src: string) => [...src.matchAll(/^[ \t]*uniform[ \t]+(?:\w+[ \t]+)?\w+[ \t]+([^;]+);/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim()));
    const before = names(PIECE_FS_LEAN);
    for (const s of smallPieces(0)) {
      const fixed = new Set(Object.keys(s.fixed).map((k) => k.split('.')[0]));
      expect(names(smallSource(PIECE_FS_LEAN, s)).sort()).toEqual(before.map((n) => (fixed.has(n) ? nameIn(s, n) : n)).filter((n) => !fixed.has(n)).sort());
    }
  });

  it('are chosen by the values a sheet really has, the smallest that will do', () => {
    expect(pick(CARD)).toBe('render-piece-blank');
    // (each thing that makes it more than a blank sheet)
    for (const k of ['u_hasImg', 'u_print', 'u_aging', 'u_transmit', 'u_seeThru', 'u_metal', 'u_own', 'u_felt', 'u_warm', 'u_flocDye', 'u_lip', 'u_fresh', 'u_foilEdge', 'u_rimWander', 'u_foldMarks', 'u_liftMm']) expect([k, pick({ ...CARD, [k]: 1 })]).toEqual([k, 'render-piece-card']);
    for (const more of [{ u_tool: 2 }, { u_pattern: [1, 1, 0] }, { u_tearA: [1, 1, 0, 0] }] as Record<string, number | number[]>[]) expect(pick({ ...CARD, ...more })).toBe('render-piece-card');
    expect(pick({ ...CARD, u_pattern: [0, 1, 0], u_tearA: [0, 1, 0, 0] })).toBe('render-piece-blank');
    expect(pick({ ...CARD, u_clip: [1500, 2100, 1, 8] })).toBe('render-piece-card-8');
    expect(pick(ORDINARY)).toBe('render-piece-plain-0');
    expect(pick({ ...ORDINARY, u_tool: 2 })).toBe('render-piece-plain-2');
    expect(pick({ ...ORDINARY, u_foil: 0.3 })).toBe('render-piece-extras-0');
    expect(pick({ ...ORDINARY, u_foldAmt: [0.1, 0.2, 0] })).toBe('render-piece-extras-0');
    expect(pick({ ...ORDINARY, u_hotShow: 0.01 })).toBe('render-piece-extras-0');
  });

  it('have one for a wrinkled sheet, wrinkled as in earlier versions or as folds', () => {
    expect(pick({ ...CARD, u_wrinkle: 0.2 })).toBe('render-piece-wrinkled');
    expect(pick({ ...CARD, u_foldAmt: [0.04, 0.2, 0] })).toBe('render-piece-wrinkled');
  });

  it('are not used where none is right: clear film, foil or crepe for a card', () => {
    expect(pick({ ...ORDINARY, u_clear: 1 })).toBeNull();
    for (const w of [{ u_wrinkle: 0.2 }, { u_foldAmt: [0.04, 0.2, 0] }] as Record<string, number | number[]>[]) {
      // (one whose cut edge is seen has its own)
      expect(pick({ ...CARD, ...w, u_clip: [1500, 2100, 1, 8] })).toBe('render-piece-wrinkled-8');
      for (const rare of ['u_foil', 'u_crinkle', 'u_clear', 'u_char', 'u_hasGlue']) expect(pick({ ...CARD, ...w, [rare]: 1 })).toBeNull();
    }
  });

  it('say so when the piece program no longer has a uniform they build on', () => {
    expect(() => smallSource(PIECE_FS_LEAN.replace(/u_crinkle/g, 'u_crinkled'), smallPieces(0)[2])).toThrow(/u_crinkle/);
    expect(() => smallSource(PIECE_FS, smallPieces(0)[0])).not.toThrow();
  });

  it('look at one component where only that one switches the rest', () => {
    const [card] = smallPieces(0);
    expect(fits(card, (n) => CARD[n] ?? 0)).toBe(true);
    expect(fits(card, (n) => (n === 'u_foldAmt' ? [0, 0.9, 0.9] : (CARD[n] ?? 0)))).toBe(true);
    expect(fits(card, (n) => (n === 'u_foldAmt' ? [0.01, 0, 0] : (CARD[n] ?? 0)))).toBe(false);
  });
});
