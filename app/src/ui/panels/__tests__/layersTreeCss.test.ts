/**
 * The rules of docs/LAYER_GROUPS.md for the Layers tree's styles (layersTree.css), read from the file itself:
 *  - no blur anywhere (hard shadows only: a shadow's blur is 0; no blur() or backdrop-filter, no drop-shadow);
 *  - every colour is a theme token (works in all six looks): a colour literal appears only as the fallback of a var(--ui-...),
 *    or as plain black / white with an alpha (the neutral shades the panels already use);
 *  - hit boxes of at least 44 x 48 px around the 26 px glyphs, rows of 50 px, text of at least 13 px;
 *  - scoped to the tree, so the light rows of the Scene tab (they reuse `.lp-row`) are left alone.
 */
import { describe, expect, it } from 'vitest';
import { readSrc } from './readSources';

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const load = async () => strip(await readSrc('ui/panels/layersTree.css'));

/** [selector, body] of every rule (the file has no nested blocks or at-rules). */
function rules(css: string): [string, string][] {
  const out: [string, string][] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) out.push([m[1].trim().replace(/\s+/g, ' '), m[2]]);
  return out;
}

describe('layersTree.css: no blur', () => {
  it('no blur(), backdrop-filter or drop-shadow', async () => {
    const css = await load();
    expect(css).not.toMatch(/blur\s*\(/i);
    expect(css).not.toMatch(/backdrop-filter/i);
    expect(css).not.toMatch(/drop-shadow/i);
  });

  it('every shadow has a blur radius of 0', async () => {
    const css = await load();
    const shadows = [...css.matchAll(/(?:box-shadow|text-shadow)\s*:\s*([^;}]+)/g)].map((m) => m[1]);
    expect(shadows.length).toBeGreaterThan(3);
    for (const decl of shadows) {
      // split the comma list outside of parentheses
      const parts: string[] = [];
      let depth = 0;
      let cur = '';
      for (const ch of decl) {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (ch === ',' && depth === 0) {
          parts.push(cur);
          cur = '';
        } else cur += ch;
      }
      parts.push(cur);
      for (const part of parts) {
        const lengths = part
          .replace(/rgba?\([^)]*\)|var\([^)]*\)|color-mix\([^)]*\)/g, ' ')
          .trim()
          .split(/\s+/)
          .filter((t) => /^-?[\d.]+(px)?$/.test(t) && !/^inset$/.test(t));
        // offset-x, offset-y, then blur: it must be 0 when there is one
        if (lengths.length >= 3) expect(parseFloat(lengths[2]), `shadow "${part.trim()}" has a blur`).toBe(0);
      }
    }
  });
});

describe('layersTree.css: theme tokens only', () => {
  it('a hex colour appears only as the fallback inside var(--ui-...)', async () => {
    const css = await load();
    const noFallbacks = css.replace(/var\(\s*--ui-[a-z-]+\s*,\s*#[0-9a-fA-F]{3,8}\s*\)/g, 'var(--ui-token)');
    expect(noFallbacks).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('no named colour (transparent and currentColor aside)', async () => {
    const css = await load();
    const values = [...css.matchAll(/(?:^|[;{\s])(?:color|background(?:-color)?|border(?:-[a-z]+)?|outline|fill|stroke)\s*:\s*([^;}]+)/g)].map((m) => m[1]);
    for (const v of values) {
      const bare = v.replace(/var\([^)]*\)|color-mix\([^)]*\)|rgba?\([^)]*\)|calc\([^)]*\)/g, ' ');
      expect(bare, `colour word in "${v.trim()}"`).not.toMatch(/\b(red|green|blue|yellow|orange|purple|pink|gold|black|white|gray|grey|brown|cyan|magenta|navy|teal|silver|maroon|olive|lime|aqua)\b/i);
    }
  });

  it('rgb() / rgba() are plain black or white shades (as the panels already use), nothing tinted', async () => {
    const css = await load();
    for (const m of css.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) {
      const [r, g, b] = [m[1], m[2], m[3]].map(Number);
      const neutral = (r === 0 && g === 0 && b === 0) || (r === 255 && g === 255 && b === 255);
      expect(neutral, `${m[0]} is not black or white`).toBe(true);
    }
  });

  it('the accent, note, ink and focus colours come from the theme variables', async () => {
    const css = await load();
    for (const t of ['--ui-accent', '--ui-note', '--ui-note-ink', '--ui-ink', '--ui-focus', '--ui-panel-alt']) expect(css, t).toContain(`var(${t}`);
  });
});

describe('layersTree.css: sizes', () => {
  it('rows are 50 px high', async () => {
    const r = rules(await load()).find(([s]) => s === '.lp-tree .lp-row');
    expect(r?.[1]).toMatch(/height:\s*50px/);
    expect(r?.[1]).toMatch(/min-height:\s*50px/);
  });

  it('the eye and lock columns are 44 px wide and 48 px high; the caret column is 24 px', async () => {
    const all = rules(await load());
    const body = (sel: string) => all.find(([s]) => s === sel)?.[1] ?? '';
    expect(body('.lp-tree .lp-cell')).toMatch(/height:\s*48px/);
    expect(body('.lp-tree .lp-cell-eye, .lp-tree .lp-cell-lock')).toMatch(/width:\s*44px/);
    expect(body('.lp-tree .lp-cell-caret')).toMatch(/width:\s*24px/);
  });

  it('the transparent slop gives every button a hit box of at least 44 x 48 around its glyph', async () => {
    const all = rules(await load());
    /** [added height, added width] of an `inset` of one to four values (top right bottom left), all negative. */
    const slop = (sel: string): [number, number] => {
      const b = all.find(([s]) => s === sel)?.[1] ?? '';
      const m = b.match(/inset:\s*((?:-?\d+(?:px)?\s*){1,4})/);
      expect(m, `${sel} has no inset`).toBeTruthy();
      const v = m![1].trim().split(/\s+/).map((x) => Math.abs(parseFloat(x)));
      const [t, r, bo, l] = v.length === 1 ? [v[0], v[0], v[0], v[0]] : v.length === 2 ? [v[0], v[1], v[0], v[1]] : v.length === 3 ? [v[0], v[1], v[2], v[1]] : v;
      return [t + bo, r + l];
    };
    const size = (sel: string): number => Number((all.find(([s]) => s === sel)?.[1] ?? '').match(/width:\s*(\d+)px/)?.[1]);
    // eye and lock: a 26 px glyph
    const [eyeV, eyeH] = slop('.lp-tree .lp-cell .pk-iconbtn::after');
    expect(size('.lp-tree .lp-cell .pk-iconbtn') + eyeH).toBeGreaterThanOrEqual(44);
    expect(size('.lp-tree .lp-cell .pk-iconbtn') + eyeV).toBeGreaterThanOrEqual(48);
    // caret: a 24 px glyph (its slop leans left)
    const [caretV, caretH] = slop('.lp-tree .lp-cell-caret .pk-iconbtn::after');
    expect(size('.lp-tree .lp-cell-caret .pk-iconbtn') + caretH).toBeGreaterThanOrEqual(44);
    expect(size('.lp-tree .lp-cell-caret .pk-iconbtn') + caretV).toBeGreaterThanOrEqual(48);
  });

  it('the Card row (a button) is at least 44 px high', async () => {
    const r = rules(await load()).find(([s]) => s === '.lp-card-row');
    expect(r?.[1]).toMatch(/min-height:\s*44px/);
  });

  it('every font size the file sets is 13 px or more', async () => {
    const css = await load();
    const sizes: number[] = [];
    for (const m of css.matchAll(/font-size\s*:\s*([\d.]+)px/g)) sizes.push(Number(m[1]));
    for (const m of css.matchAll(/(?:^|[;{\s])font\s*:\s*[^;}]*?([\d.]+)px/g)) sizes.push(Number(m[1]));
    expect(sizes.length).toBeGreaterThan(3);
    for (const s of sizes) expect(s).toBeGreaterThanOrEqual(13);
  });

  it('names are 15 px and the height value 13 px', async () => {
    const all = rules(await load());
    expect(all.find(([s]) => s === '.lp-tree .lp-name')?.[1]).toMatch(/font-size:\s*15px/);
    expect(all.find(([s]) => s === '.lp-tree .lp-name-text')?.[1]).toMatch(/font-size:\s*15px/);
    expect(all.find(([s]) => s === '.lp-tree .lp-h-val')?.[1]).toMatch(/font-size:\s*13px/);
  });

  it('the drop line is 3 px with a 9 px bead', async () => {
    const all = rules(await load());
    expect(all.find(([s]) => s === '.lp-dropline')?.[1]).toMatch(/height:\s*3px/);
    const bead = all.find(([s]) => s === '.lp-dropline::before')?.[1] ?? '';
    expect(bead).toMatch(/width:\s*9px/);
    expect(bead).toMatch(/height:\s*9px/);
  });

  it('the sheet\'s rail is 4 px and the picked-inside tick is 3 px', async () => {
    const all = rules(await load());
    expect(all.find(([s]) => s === '.lp-tree .lp-row.is-child::after')?.[1]).toMatch(/width:\s*4px/);
    expect(all.find(([s]) => s === '.lp-tree .lp-row.has-pick-inside')?.[1]).toMatch(/inset 3px 0 0/);
  });
});

describe('layersTree.css: scoped to the tree', () => {
  it('every selector starts with .lp-tree or is one of the tree\'s own classes (the Scene tab\'s rows reuse .lp-row)', async () => {
    const own = /^\.(lp-tree|lp-dropline|lp-chip|lp-card-row)\b/;
    for (const [sel] of rules(await load())) {
      for (const part of sel.split(',').map((s) => s.trim())) expect(part, `"${part}" is not scoped to the tree`).toMatch(own);
    }
  });
});
