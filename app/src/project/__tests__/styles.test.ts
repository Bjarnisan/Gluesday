import { describe, expect, it } from 'vitest';
import { STYLES, getStyle, letteringPalette, letteringRestylePatch } from '../../model/styles';
import { FONTS } from '../../fonts/registry';
import { PAPER_TYPES } from '../../model/papers';
import { createProject, createTextLayer } from '../../model/factory';

describe('project styles', () => {
  it('are complete and use known fonts and papers', () => {
    const fontIds = new Set(FONTS.map((f) => f.id));
    const paperIds = new Set(PAPER_TYPES.map((p) => p.id));
    const ids = new Set<string>();
    for (const s of STYLES) {
      expect(ids.has(s.id)).toBe(false);
      ids.add(s.id);
      expect(fontIds.has(s.fontId)).toBe(true);
      expect(paperIds.has(s.look.paper.type)).toBe(true);
      for (const o of Object.values(s.lookByKind ?? {})) if (o?.paper?.type) expect(paperIds.has(o.paper.type)).toBe(true);
      expect(s.palette.length).toBeGreaterThanOrEqual(3);
      for (const c of s.palette) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
      expect(s.look.cut.skill).toBeGreaterThanOrEqual(0);
      expect(s.look.cut.skill).toBeLessThanOrEqual(1);
      expect(s.depthScale).toBeGreaterThan(0);
    }
    expect(getStyle('nope').id).toBe(STYLES[0].id);
  });
});

describe('lettering follows a style switch', () => {
  it('swaps the old style default font and palette, keeps hand-picked ones', () => {
    const p = createProject({ styleId: 'kindergarten' });
    const t = createTextLayer(p, 'NOEL');
    const k = getStyle('kindergarten');
    const z = getStyle('zine');
    // new lettering takes the colours that read on the card (letteringPalette) and follows with the new style's
    expect(t.palette).toEqual(letteringPalette(k));
    expect(letteringRestylePatch(t, 'kindergarten', 'zine')).toEqual({ fontId: z.fontId, palette: letteringPalette(z) });
    // hand-picked font and colours stay
    expect(letteringRestylePatch({ fontId: 'some-other-font', palette: ['#123456'] }, 'kindergarten', 'zine')).toBeNull();
    // only the palette was the style's
    expect(letteringRestylePatch({ fontId: 'x', palette: k.palette.slice(0, 2) }, 'kindergarten', 'zine')).toEqual({ palette: z.palette.slice(0, 2) });
    // full palette maps to the full new palette
    expect(letteringRestylePatch({ fontId: 'x', palette: k.palette.slice() }, 'kindergarten', 'zine')?.palette).toEqual(z.palette);
    expect(letteringRestylePatch(t, 'zine', 'zine')).toBeNull();
  });

  it('round-trips (A -> B -> A gives back the original lettering)', () => {
    for (const a of STYLES)
      for (const b of STYLES) {
        if (a.id === b.id) continue;
        // the lettering a new card of style A gets (createTextLayer: letteringPalette)
        const t = { fontId: a.fontId, palette: letteringPalette(a) };
        const p1 = letteringRestylePatch(t, a.id, b.id) ?? {};
        const t1 = { fontId: p1.fontId ?? t.fontId, palette: p1.palette ?? t.palette };
        const p2 = letteringRestylePatch(t1, b.id, a.id) ?? {};
        const t2 = { fontId: p2.fontId ?? t1.fontId, palette: p2.palette ?? t1.palette };
        expect(t2).toEqual(t);
      }
  });

  it('older lettering (the first palette colours) still maps slot by slot', () => {
    for (const a of STYLES)
      for (const b of STYLES) {
        if (a.id === b.id) continue;
        const first = a.palette.slice(0, 3);
        const lp = letteringPalette(a);
        if (first.every((c, i) => c === lp[i])) continue; // the same colours: new-lettering rule (above)
        const patch = letteringRestylePatch({ fontId: 'x', palette: first }, a.id, b.id);
        const want = b.palette.slice(0, 3);
        if (want.every((c, i) => c === first[i])) expect(patch).toBeNull();
        else expect(patch?.palette).toEqual(want);
      }
  });
});
