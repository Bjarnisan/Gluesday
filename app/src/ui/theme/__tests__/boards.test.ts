/**
 * The two side bars are boards lying ON the work surface (UI-94, UI-95): a different level and a different
 * texture from the surface. These tests pin the rules that keep that true in every look.
 */
import { describe, expect, it } from 'vitest';
import { UI_THEMES, boardEdgeKind } from '../themes';
import { WORK_FAMILIES, WORK_LOOKS, workSurfaceFor } from '../../../render/workSurface';
import type { DeskTexKind, PaperTexKind } from '../textureGen';

function lum(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1], 16);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
const ratio = (a: string, b: string) => {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

// the bars are cut from the PAPER family (the kit paper overlay), the work surface is drawn from the DESK/surface family
const PAPER_KINDS: PaperTexKind[] = ['kraft', 'construction', 'newsprint', 'cardstock', 'dark', 'notepad', 'aged'];
const SURFACE_KINDS: string[] = ['wood', 'cutting-mat', 'toner', 'linen', 'felt', 'cork', 'kraft-desk', 'none'] satisfies (DeskTexKind | string)[];

describe('side boards', () => {
  it('every look declares the three board colours as #rrggbb', () => {
    for (const t of UI_THEMES) {
      for (const k of ['board', 'boardEdge', 'boardInk'] as const) expect(t.colors[k], `${t.id}.${k}`).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('marks drawn straight on a board (focus rings, the fold grip) read on it: at least 4.5:1', () => {
    for (const t of UI_THEMES) expect(ratio(t.colors.boardInk, t.colors.board), t.id).toBeGreaterThanOrEqual(4.5);
  });

  it('the lighter paper core is a visible rim against the board: at least 2.5:1', () => {
    for (const t of UI_THEMES) expect(ratio(t.colors.boardEdge, t.colors.board), t.id).toBeGreaterThanOrEqual(2.5);
  });

  it('a board is not the colour of its own look\'s desk', () => {
    for (const t of UI_THEMES) expect(t.colors.board.toLowerCase(), t.id).not.toBe(t.colors.desk.toLowerCase());
  });

  it('the texture of a board is never a work-surface texture (so the bars can never match the table)', () => {
    for (const t of UI_THEMES) {
      expect(PAPER_KINDS, `${t.id} paper kind`).toContain(t.textures.paper);
      expect(SURFACE_KINDS, `${t.id} paper kind is not a surface kind`).not.toContain(t.textures.paper);
    }
  });

  it('the mat and table the WebGL desk draws (render/workSurface.ts) are never of the family of a board paper, in any look (W1, Z14)', () => {
    expect(WORK_LOOKS.slice().sort()).toEqual(UI_THEMES.map((t) => t.id).sort());
    for (const t of UI_THEMES) {
      const s = workSurfaceFor(127, 177.8, 'right', t.id);
      expect(WORK_FAMILIES as readonly string[], `${t.id} mat family`).toContain(s.mat.family);
      expect(WORK_FAMILIES as readonly string[], `${t.id} table family`).toContain(s.table.family);
      for (const fam of [s.mat.family, s.table.family]) {
        expect(fam, `${t.id} paper`).not.toBe(t.textures.paper);
        expect(fam, `${t.id} chip`).not.toBe(t.textures.chip);
      }
    }
  });

  it('the inner edge is torn on the looks that tear and the look\'s own cut elsewhere', () => {
    for (const t of UI_THEMES) expect(boardEdgeKind(t), t.id).toBe(t.edges.tornChance >= 0.5 ? 'torn' : t.edges.main);
    expect(UI_THEMES.map((t) => boardEdgeKind(t))).toContain('torn');
  });
});
