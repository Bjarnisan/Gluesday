/**
 * The one cursor module (SKL-60 to SKL-68): every kind at every level, theme and size; the exact click point; the halo;
 * the budget; and that nobody else in the app sets a pointer of their own.
 */
import { describe, expect, it } from 'vitest';
import { counted } from '../../../util/__tests__/workOf';
import { SKILL_LADDER } from '../../../model/skill';
import { UI_THEMES } from '../../theme/themes';
import { walkSrc } from '../../level/__tests__/nodeFs';
import { POINTER_SIZES } from '../craftPrefs';
import { artScale, crayonWobble, cursorArt, fillSlip, inkWidth, type Pt } from '../cursorArt';
import { isOwnedCss, routeCursors } from '../cursorWords';
import { CURSOR_KINDS, CURSOR_PX, FALLBACK_OF_KIND, KIND_OF_KEYWORD, contrast, cursorBaseCss, cursorColors, cursorSet, cursorSpec, cursorVar, cursorVarName } from '../cursors';

const LEVELS = SKILL_LADDER.map((s) => s.value);
const STEPS = Array.from({ length: 21 }, (_, i) => i / 20);
const theme = UI_THEMES[0];
const colors = cursorColors(theme);

/** Distance of a point from a segment. */
function dist(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l = dx * dx + dy * dy;
  const t = l === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

describe('every pointer kind at every level, theme and size (SKL-62, SKL-66)', () => {
  it('has the 27 kinds, each with a system pointer behind it', () => {
    expect(CURSOR_KINDS).toHaveLength(27);
    expect(Object.keys(FALLBACK_OF_KIND).sort()).toEqual([...CURSOR_KINDS].sort());
    for (const k of Object.values(KIND_OF_KEYWORD)) expect(CURSOR_KINDS).toContain(k);
  });
  it('all exist, are at most 4 KB each and never hold a broken number', () => {
    for (const t of UI_THEMES)
      for (const size of POINTER_SIZES)
        for (const s of LEVELS)
          for (const k of CURSOR_KINDS) {
            const c = cursorSpec(k, s, cursorColors(t), size);
            expect(c.dataUri.length, `${k} ${s}`).toBeLessThanOrEqual(4096);
            expect(c.svg).not.toMatch(/NaN|undefined|Infinity/);
            expect(c.dataUri).not.toMatch(/[#<>"]/);
            expect(c.css.endsWith(`${c.hotspot[0]} ${c.hotspot[1]}, ${FALLBACK_OF_KIND[k]}`)).toBe(true);
          }
  });
  it('32, 48 and 64 px, so at most 128 px on a high-resolution screen', () => {
    expect(CURSOR_PX).toEqual({ normal: 32, large: 48, xlarge: 64 });
    for (const px of Object.values(CURSOR_PX)) expect(px * 2).toBeLessThanOrEqual(128);
  });
  it('a whole set is built within 8 ms', async () => {
    // (rounds of its loops and calls, whatever else the computer does: util/__tests__/workOf.ts; 7,400 when written, in under 2 ms)
    const work = await counted(() => import('../cursors'), (m, workOf) => {
      m.cursorSet(0.9, theme, 'large');
      return [0.05, 0.1, 0.15, 0.2, 0.3].map((s) => workOf(() => m.cursorSet(s, theme, 'large')));
    });
    expect(Math.max(...work)).toBeLessThan(15000);
  });
});

describe('from crayon to precise (SKL-60, SKL-63)', () => {
  it('ink, wobble, size and loose colouring only go down as skill goes up', () => {
    for (const f of [inkWidth, crayonWobble, artScale, fillSlip]) {
      const v = STEPS.map(f);
      for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThanOrEqual(v[i - 1]);
      expect(v[20]).toBeLessThan(v[0]);
    }
    expect(crayonWobble(1)).toBe(0);
    expect(fillSlip(1)).toBe(0);
  });
  it('every kind is drawn differently at each of the five levels', () => {
    for (const k of CURSOR_KINDS) expect(new Set(LEVELS.map((s) => cursorSpec(k, s, colors).svg)).size, k).toBe(5);
  });
  it('scissors are blunt at Daycare and pointed at God-like', () => {
    const blade = (s: number) => cursorArt('scissors', s).parts[0].pts.length;
    expect(blade(0)).toBeGreaterThan(blade(1));
  });
  it("uses the theme's colours", () => {
    for (const t of UI_THEMES) {
      const svg = cursorSpec('scissors', 0.5, cursorColors(t)).svg;
      expect(svg).toContain(t.colors.ink);
      expect(svg).toContain(t.colors.accent);
    }
  });
  it('is the same drawing every time, and garbage is safe', () => {
    expect(cursorSpec('hand', 0, colors)).toEqual(cursorSpec('hand', 0, colors));
    expect(cursorSpec('hand', NaN, colors)).toEqual(cursorSpec('hand', 0, colors));
    expect(cursorSpec('hand', -3, colors)).toEqual(cursorSpec('hand', 0, colors));
  });
});

describe('the click point is exact at every skill (SKL-64)', () => {
  it('is a whole pixel, inside the image, and the same at every skill and theme', () => {
    for (const k of CURSOR_KINDS)
      for (const size of POINTER_SIZES) {
        const spots = UI_THEMES.flatMap((t) => STEPS.map((s) => cursorSpec(k, s, cursorColors(t), size).hotspot));
        expect(new Set(spots.map(String)).size, k).toBe(1);
        for (const v of spots[0]) {
          expect(Number.isInteger(v), `${k} ${size}`).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThan(CURSOR_PX[size]);
        }
      }
  });
  it('the outer edge of the ink meets it within 0.25 px at every skill and size', () => {
    const TIPS = ['arrow', 'help', 'progress', 'hand', 'scissors', 'knife', 'glue', 'eraser', 'eyedropper'];
    for (const k of CURSOR_KINDS)
      for (const s of STEPS) {
        const { hot, parts } = cursorArt(k, s);
        const w = inkWidth(s) / 2;
        const near = Math.min(...parts.flatMap((p) => p.pts.map((a, i) => dist(hot, a, p.pts[i + 1] ?? (p.fill ? p.pts[0] : a)))));
        for (const size of POINTER_SIZES) {
          const px = CURSOR_PX[size] / 32;
          // a pointed tool: the ink's edge is AT the point (not past it, not short of it); others: ink lies on it
          if (TIPS.includes(k)) expect(Math.abs(near - w) * px, `${k} ${s} ${size}`).toBeLessThanOrEqual(0.25);
          else expect(near * px, `${k} ${s} ${size}`).toBeLessThanOrEqual(0.25 + w * px);
        }
      }
  });
});

describe('visible on anything (SKL-65)', () => {
  it('ink or halo has at least 3 : 1 against every grey, desk and paper, in all six themes', () => {
    const greys = Array.from({ length: 256 }, (_, i) => `#${i.toString(16).padStart(2, '0').repeat(3)}`);
    const surfaces = UI_THEMES.flatMap((t) => [t.colors.desk, t.colors.panel, t.colors.note, t.colors.accent, t.colors.accent2]);
    for (const t of UI_THEMES) {
      const c = cursorColors(t);
      expect(contrast(c.ink, c.halo)).toBeGreaterThanOrEqual(12);
      for (const bg of [...greys, ...surfaces]) expect(Math.max(contrast(c.ink, bg), contrast(c.halo, bg)), `${t.id} ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('the halo lies under the ink and is wider at every skill', () => {
    for (const s of LEVELS) {
      const [halo, ink] = [...cursorSpec('crosshair', s, colors).svg.matchAll(/<g stroke='[^']+' stroke-width='([\d.]+)'/g)].map((m) => Number(m[1]));
      expect(halo - ink).toBeGreaterThan(2);
    }
  });
});

describe('style sheets keep plain words; the plugin routes them (SKL-61)', () => {
  it('turns a cursor word into its property with the word as the way back', () => {
    expect(routeCursors('.a { cursor: pointer; }')).toBe('.a { cursor: var(--craft-cursor-hand, pointer); }');
    expect(routeCursors('.a{cursor:grab}')).toBe('.a{cursor:var(--craft-cursor-grab, grab)}');
    expect(routeCursors('.a { cursor: grabbing !important; }')).toBe('.a { cursor: var(--craft-cursor-grabbing, grabbing) !important; }');
  });
  it('leaves none, inherit, auto, images and its own output alone', () => {
    for (const css of ['.a { cursor: none; }', '.a { cursor: inherit; }', '.a { cursor: auto; }', '.a { cursor: url("x.png") 3 3, crosshair; }', '.a { --my-cursor: pointer; }', routeCursors('.a { cursor: text; }')]) expect(routeCursors(css)).toBe(css);
  });
  it('covers the app and leaves the crash page and packages alone', () => {
    expect(isOwnedCss('/x/src/ui/kit/kit.css')).toBe(true);
    expect(isOwnedCss('/x/src/ui/kit/kit.css?direct')).toBe(true);
    expect(isOwnedCss('/x/src/ui/kit/kit.css?raw')).toBe(false);
    expect(isOwnedCss('/x/src/ui/diag/crashScreen.css')).toBe(false);
    expect(isOwnedCss('/x/node_modules/a/b.css')).toBe(false);
    expect(isOwnedCss('/x/src/ui/kit/index.tsx')).toBe(false);
  });
  it('inline styles: cursorVar', () => {
    expect(cursorVar('progress')).toBe('var(--craft-cursor-progress, progress)');
    expect(cursorVar('none')).toBe('none');
    expect(cursorVar('scissors')).toBe('var(--craft-cursor-scissors, crosshair)');
  });
  it('things that name no pointer get one with no weight', () => {
    const css = cursorBaseCss();
    for (const line of css.trim().split('\n')) expect(line.startsWith(':where(') || line.startsWith('.dg-cs')).toBe(true);
  });
});

describe('source scan: no other code owns a pointer (SKL-61)', () => {
  const app = async () => [...(await walkSrc('ui')), ...(await walkSrc('glitter'))].filter(([f]) => !/__tests__|\.test\./.test(f));

  it('every cursor in a style sheet is a word we draw, one of our properties, none or inherit', async () => {
    const bad: string[] = [];
    let seen = 0;
    for (const [f, text] of await app()) {
      if (!isOwnedCss(f)) continue;
      for (const m of text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:^|[;{\s])cursor\s*:\s*([^;}]+)/g)) {
        seen++;
        const v = m[1].replace('!important', '').trim();
        if (v === 'none' || v === 'inherit' || KIND_OF_KEYWORD[v]) continue;
        const own = /^var\(--craft-cursor-([a-z-]+), ([a-z-]+)\)$/.exec(v);
        if (!own || !(CURSOR_KINDS as readonly string[]).includes(own[1])) bad.push(`${f}: ${v}`);
      }
    }
    expect(seen).toBeGreaterThan(60); // (the scan is not empty by accident)
    expect(bad).toEqual([]);
  });
  it('no component sets a literal cursor inline', async () => {
    const bad: string[] = [];
    let seen = 0;
    for (const [f, text] of await app()) {
      if (!/\.tsx?$/.test(f) || f.includes('ui/craft/')) continue;
      for (const m of text.matchAll(/style=\{\{[^}]*\bcursor:\s*([^,}]+)|\.style\.cursor\s*=\s*([^;]+)/g)) {
        seen++;
        const v = (m[1] ?? m[2]).trim();
        if (!v.startsWith('cursorVar(') && v !== "'none'" && v !== "'inherit'") bad.push(`${f}: ${v}`);
      }
    }
    expect(seen).toBeGreaterThan(2);
    expect(bad).toEqual([]);
  });
});

describe('the set for the app root', () => {
  it('one property per kind, rebuilt only for a real change of skill, theme or size', () => {
    const a = cursorSet(0.5, theme, 'normal');
    expect(Object.keys(a)).toEqual(CURSOR_KINDS.map(cursorVarName));
    expect(cursorSet(0.51, theme, 'normal')).toBe(a);
    expect(cursorSet(0.55, theme, 'normal')).not.toBe(a);
    expect(cursorSet(0.5, UI_THEMES[4], 'normal')).not.toEqual(a);
    expect(cursorSet(0.5, theme, 'large')['--craft-cursor-arrow']).toContain('3 3, default');
  });
});
