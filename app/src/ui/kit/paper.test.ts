/**
 * The paper of the controls (UI-04 to UI-10, UI-12, UI-15), read as source text: the control's box never moves, turns or is filtered;
 * thickness is a constant number of px; hover and press have one timing; texts and focus rings read in all six themes.
 * The measured version of the same rules, in a real browser, is tests/ui/paper.mjs.
 */
import { describe, expect, it } from 'vitest';
import { UI_THEMES } from '../theme/themes';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const UI = (cwd.endsWith('/src') ? cwd : cwd + '/src') + '/ui';
const read = (f: string) => fs.readFileSync(`${UI}/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const paper = read('kit/paper.css');
const ticket = read('kit/ticket.css');
const surfaces = read('kit/surfaces.css');
const kit = read('kit/kit.css');
const theme = read('theme/theme.css');

/** Flat list of rules: selector + body. @media wrappers are opened, @keyframes left out. */
function rules(css: string): { sel: string; body: string }[] {
  const flat = css.replace(/@keyframes [\w-]+ \{(?:[^{}]*\{[^}]*\})*\s*\}/g, '').replace(/@media[^{]*\{/g, '');
  return [...flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
}
/** Splits a selector list at its top-level commas. */
function parts(sel: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of sel) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  return [...out, cur.trim()];
}

const CONTROLS = ['pk-btn', 'pk-iconbtn', 'pk-chip', 'pk-tab', 'pk-dialog-close', 'pk-color-btn', 'pk-color-cell', 'pk-print', 'pk-psel-btn', 'pk-ticket', 'pk-input', 'pk-switch', 'pk-mode-opt', 'pk-status-chip', 'pk-projname-tag', 'pp-hold-btn', 'lp-row'];
/** Does this selector end on a control's own box (not a child of it, not its ::before)? */
function onBox(sel: string): boolean {
  if (/::(before|after|placeholder)/.test(sel)) return false;
  // the last compound, with a top-level :is() list counted as its members
  let depth = 0;
  let cut = 0;
  for (let i = 0; i < sel.length; i++) {
    if (sel[i] === '(') depth++;
    else if (sel[i] === ')') depth--;
    else if (depth === 0 && /[\s>~+]/.test(sel[i])) cut = i + 1;
  }
  const last = sel.slice(cut).replace(/:not\([^)]*\)/g, '');
  return CONTROLS.some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(last));
}

describe('the box of a control never moves (UI-06)', () => {
  for (const [name, css] of Object.entries({ 'kit.css': kit, 'paper.css': paper, 'ticket.css': ticket, 'surfaces.css': surfaces, 'theme.css': theme })) {
    it(`${name}: no transform, filter or moving property on a control's own box`, () => {
      let seen = 0;
      for (const r of rules(css)) {
        for (const s of parts(r.sel)) {
          if (!onBox(s)) continue;
          seen++;
          for (const m of r.body.matchAll(/(?:^|[;\s])(transform|filter|translate|rotate|scale|will-change|animation):\s*([^;]+)/g)) {
            expect(`${s} { ${m[1]}: ${m[2].trim()} }`).toMatch(/: none \}$/);
          }
        }
      }
      if (name !== 'theme.css') expect(seen).toBeGreaterThan(2);
    });
  }
  it('the scan itself catches a moved box, and lets the paper behind it move', () => {
    expect(onBox('.pk-btn:hover')).toBe(true);
    expect(onBox(':is(.pk-btn, .pk-chip):active')).toBe(true);
    expect(onBox('.pk-panel .lp-row:hover')).toBe(true);
    expect(onBox('.pk-btn:hover::before')).toBe(false);
    expect(onBox('.pk-btn .pk-icon')).toBe(false);
    expect(onBox('.pk-btn-label')).toBe(false);
  });
  it('states change only the paper\'s own variables, never a size', () => {
    for (const r of [...rules(paper), ...rules(ticket)]) {
      if (/:(hover|active)|\.is-active/.test(r.sel) && !/::/.test(r.sel)) expect(r.body, r.sel).not.toMatch(/(^|[;\s])(padding|margin|width|height|border(-width)?|top|left|font-size):/);
    }
  });
});

describe('edge, thickness, shadow (UI-04, UI-09)', () => {
  const layer = rules(paper).find((r) => /\.pk-psel-btn, \.pk-cutout-strip\)::before$/.test(r.sel))!;
  it('one layer has the paper colour, the texture, a cut outline, a hard edge to the lower right and a shadow', () => {
    expect(layer).toBeTruthy();
    expect(layer.body).toMatch(/background-color: var\(--chip-paper\)/);
    expect(layer.body).toMatch(/var\(--tex-chip\)/);
    expect(layer.body).toMatch(/border-radius: var\(--chip-r/);
    expect(layer.body).toMatch(/calc\(1px \* var\(--pk-ply\)\) calc\(1\.5px \* var\(--pk-ply\)\) 0 var\(--pk-edge\)/);
    expect(layer.body.match(/rgb\(var\(--pk-cast\)/g)!.length).toBe(2);
  });
  it('thickness is written in px, never in % or em, and never scaled by a craft knob', () => {
    for (const css of [paper, ticket, surfaces]) {
      for (const m of css.matchAll(/([^,;:]*) 0 var\(--pk-edge\)/g)) expect(m[1]).not.toMatch(/%|em|--pk-(tilt|rough|offset)/);
    }
  });
});

describe('hover lifts, press flattens (UI-05)', () => {
  const ms = (n: string) => Number(paper.match(new RegExp(`${n}: (\\d+)ms`))![1]);
  it('100 ms up, 140 ms back, 60 ms down', () => {
    expect([ms('--pk-hover-in'), ms('--pk-hover-out'), ms('--pk-press-in')]).toEqual([100, 140, 60]);
  });
  it('never stepped', () => expect(paper + ticket + surfaces).not.toMatch(/steps\(|step-(start|end)/));
  it('the paper lifts at most 4.5 px and a press puts it flat', () => {
    for (const m of (paper + surfaces).matchAll(/--pk-z: ([\d.]+)px/g)) expect(Number(m[1])).toBeLessThanOrEqual(5);
    expect(paper).toMatch(/:active:active:active:not\([^{]*\{\s*--pk-z: 0px;/);
  });
  it('selected papers get a tick', () => {
    expect(paper).toMatch(/:is\(\.pk-btn, \.pk-iconbtn, \.pk-chip\)\.is-active::after \{[^}]*mask: var\(--tick\)/);
  });
});

describe('cheap to paint', () => {
  it('no blur filter and no backdrop filter anywhere in the paper', () => {
    expect(paper + ticket + surfaces).not.toMatch(/blur\(|backdrop-filter/);
  });
  it('layer rows have hard shadows only', () => {
    for (const r of rules(surfaces)) {
      if (!/\.lp-row(?![\w-])[^,]*$/.test(r.sel) || /::|\.lp-cell|\.lp-hold/.test(r.sel)) continue;
      const shadow = /box-shadow:([^;]+)/.exec(r.body)?.[1];
      if (!shadow || /none/.test(shadow)) continue;
      // offset offset blur [spread] colour: the blur is always 0
      for (const m of shadow.matchAll(/(?:inset )?-?[\d.]+(?:px)? -?[\d.]+(?:px)? ([\d.]+)(?:px)? /g)) expect(Number(m[1]), shadow).toBe(0);
    }
  });
});

describe('toasts peel, they never crumple (UI-15)', () => {
  it('the exit turns the slip up about its stuck edge, in the shared out time', () => {
    expect(surfaces).toMatch(/\.pp-toast\[data-state='closing'\] \{\s*animation: pk-peel-off var\(--pk-motion-out\)/);
    const k = surfaces.slice(surfaces.indexOf('@keyframes pk-peel-off'), surfaces.indexOf('}\n}', surfaces.indexOf('@keyframes pk-peel-off')));
    expect(k).toMatch(/rotateY/);
    expect(k).not.toMatch(/scale|clip-path|filter|crumple/);
  });
});

describe('Less motion', () => {
  it('every file with a paper transition turns it off', () => {
    for (const css of [paper, ticket, surfaces]) expect(css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'))).toMatch(/transition: none/);
    expect(surfaces.slice(surfaces.lastIndexOf('@media'))).toMatch(/animation: none/);
  });
});

// ------------------------------------------------------------------ contrast in the six themes
type RGB = [number, number, number];
const hex = (c: string): RGB => {
  let h = c.trim().slice(1);
  if (h.length === 3) h = [...h].map((x) => x + x).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
};
const mix = (a: RGB, b: RGB, k: number): RGB => a.map((v, i) => v * k + b[i] * (1 - k)) as RGB;
const lum = (c: RGB) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: RGB, b: RGB) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
/** A --pk-* token of a look: its own value in theme.css, else the default of paper.css, else undefined. */
function token(id: string, name: string): string | undefined {
  for (const m of theme.matchAll(new RegExp(`html\\[data-theme='${id}'\\] \\{([^}]*)\\}`, 'g'))) {
    const v = new RegExp(`${name}: (#[0-9a-f]+)`).exec(m[1]);
    if (v) return v[1];
  }
  return new RegExp(`${name}: (#[0-9a-f]+)`).exec(paper)?.[1];
}

describe('text and focus read in all six themes', () => {
  it('there are six', () => expect(UI_THEMES).toHaveLength(6));
  for (const t of UI_THEMES) {
    const c = t.colors;
    const slip = hex(token(t.id, '--pk-slip') ?? c.chip);
    const ink = hex(c.chipInk);
    it(`${t.id}: layer row, its quiet text, its hold label, a group's piece`, () => {
      expect(ratio(ink, slip)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(mix(ink, slip, 0.76), slip)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(ink, mix(slip, ink, 0.9))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(ink, mix(slip, [0, 0, 0], 0.9))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(ink, mix(slip, [255, 255, 255], 0.86))).toBeGreaterThanOrEqual(4.5);
    });
    it(`${t.id}: a picked row (note ink on note paper)`, () => {
      const note = hex(c.note);
      const noteInk = hex(c.noteInk);
      expect(ratio(noteInk, note)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(mix(noteInk, note, 0.78), note)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${t.id}: focus stitches on their paper ring (3:1)`, () => {
      expect(ratio(hex(c.focus), hex(token(t.id, '--pk-halo')!))).toBeGreaterThanOrEqual(3);
    });
    it(`${t.id}: a tape button, its tape over the panel paper`, () => {
      const [r, g, b, a] = c.tape.match(/[\d.]+/g)!.map(Number);
      const own = token(t.id, '--pk-tape-paper');
      expect(ratio(hex(token(t.id, '--pk-tape-ink') ?? c.ink), own ? hex(own) : mix([r, g, b], hex(c.panel), a))).toBeGreaterThanOrEqual(4.5);
    });
    it(`${t.id}: the picked ticket (accent ink on accent paper)`, () => {
      expect(ratio(hex(c.accentInk), hex(c.accent))).toBeGreaterThanOrEqual(4.5);
    });
  }
});
