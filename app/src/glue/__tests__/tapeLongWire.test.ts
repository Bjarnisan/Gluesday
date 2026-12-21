import { describe, expect, it } from 'vitest';
import { tapeFS } from '../shaders';
import { ductLongTearPick, tapeLongEdges, tapeSpec } from '../tapeLook';

describe('lengthwise duct rip wiring (GLU-118)', () => {
  it('the pick reaches the spec for duct only, and is off unless asked', () => {
    let flagged = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const on = tapeSpec('duct', 100, 48, '#a7abb0', 0, seed, 0.35, undefined, ductLongTearPick(seed));
      expect('longTear' in on).toBe(ductLongTearPick(seed));
      expect(tapeLongEdges(on) !== null).toBe(ductLongTearPick(seed));
      if (on.longTear) flagged++;
      const off = tapeSpec('duct', 100, 48, '#a7abb0', 0, seed);
      expect('longTear' in off).toBe(false);
      for (const kind of ['clear', 'masking', 'washi', 'electrical'] as const) {
        const s = tapeSpec(kind, 100, 24, '#ffffff', 0, seed, 0.35, undefined, true);
        expect('longTear' in s).toBe(false);
        expect(tapeLongEdges(s)).toBeNull();
      }
    }
    expect(flagged).toBeGreaterThan(10);
  });

  it('only the duct, masking and washi shaders carry the long-edge branch', () => {
    expect(tapeFS(3)).toContain('u_longOn');
    expect(tapeFS(3)).toContain('longAt');
    // (the source is shared and the branch sits behind `#if TK == 1 || TK == 2 || TK == 3` (duct rip, paper fray), so clear and electrical compile it out)
    const gate = '#if TK == 1 \\|\\| TK == 2 \\|\\| TK == 3';
    expect(tapeFS(3)).toMatch(new RegExp(`${gate}\\nuniform sampler2D u_long;`));
    expect(tapeFS(3)).toMatch(new RegExp(`${gate}\\n(\\/\\/[^\\n]*\\n)+vec2 longAt`));
    expect(tapeFS(3)).toMatch(new RegExp(`${gate}\\n {2}vec2 lg = longAt\\(p\\);`));
    for (const k of [0, 1, 2, 4]) expect(tapeFS(k)).toContain(`#define TK ${k}`);
  });
});
