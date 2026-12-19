/**
 * The words of the glitter tool: plain, friendly, one place (glitter/text.ts), and no inner word anywhere a person can read
 * it. The source scan reads every glitter UI file, the actions, the toolbar and the shortcuts, takes the string literals and
 * the JSX text (not comments, not import paths) and fails any that says deposit, slot, lattice or GLS1.
 */
import { describe, expect, it } from 'vitest';
import { approxCount, GLITTER_STEP_IDS, GLITTER_TEXT, GLITTER_UNDO, stepHint } from '../text';
import { TOOL_HINTS } from '../../ui/viewport/shortcuts';
import { readSources, readSrc } from '../../ui/panels/__tests__/readSources';

const FORBIDDEN = /(?<![-\w])(deposit|slot|lattice|gls1|gld1)/i; // (a CSS class such as "tb-slot" is not text)

/** Every string a text file could show: all leaf strings of the object (functions are called with a sample). */
function leaves(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (typeof v === 'function') out.push((v as (...a: unknown[]) => string)(1234));
  else if (v && typeof v === 'object') for (const x of Object.values(v)) leaves(x, out);
  return out;
}

/** The user-visible strings of a source file: string literals, template text and JSX text, without comments and imports. */
export function visibleStrings(src: string): string[] {
  const noComments = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  const noImports = noComments
    .split('\n')
    .filter((l) => !/^\s*(import\b|export\b[^=]*\bfrom\b)/.test(l))
    .join('\n');
  const out: string[] = [];
  for (const m of noImports.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) out.push(m[1] ?? m[2] ?? m[3] ?? '');
  for (const m of noImports.matchAll(/>([^<>{}\n]+)</g)) out.push(m[1]);
  return out.map((s) => s.trim()).filter(Boolean);
}

describe('text.ts', () => {
  const all = leaves(GLITTER_TEXT);

  it('says none of the inner words', () => {
    for (const s of all) expect(s, s).not.toMatch(FORBIDDEN);
    for (const s of Object.values(GLITTER_UNDO)) expect(s).not.toMatch(FORBIDDEN);
  });

  it('every hint and status line is a sentence with a full stop (or three), plain and short', () => {
    const lines = [
      ...GLITTER_STEP_IDS.map((s) => GLITTER_TEXT.steps[s].hint),
      GLITTER_TEXT.busyWait,
      GLITTER_TEXT.poured,
      GLITTER_TEXT.blown,
      GLITTER_TEXT.nothingLoose,
      GLITTER_TEXT.noGlue,
      GLITTER_TEXT.noGlitter,
      GLITTER_TEXT.glitterAside,
      GLITTER_TEXT.changedPour,
      GLITTER_TEXT.changedBlow,
      GLITTER_TEXT.removed,
      GLITTER_TEXT.failed,
      GLITTER_TEXT.blowStepHint,
      GLITTER_TEXT.props.empty,
      GLITTER_TEXT.glueNote,
    ];
    for (const l of lines) {
      expect(l, l).toMatch(/[.]$/);
      expect(l.length, l).toBeLessThan(90);
    }
  });

  it('keeps the exact lines the design promises', () => {
    expect(GLITTER_TEXT.busyBlow).toBe('Blowing...');
    expect(GLITTER_TEXT.nothingLoose).toBe('Nothing loose to blow.');
    expect(GLITTER_TEXT.changedBlow).toBe('The card changed, so that blow was cancelled.');
    expect(GLITTER_TEXT.coverAll).toBe('Cover all glue');
  });

  it('the undo labels are the plain names of the actions', () => {
    expect(GLITTER_UNDO).toEqual({ pour: 'Pour glitter', blow: 'Blow', remove: 'Remove glitter' });
  });

  it('the steps are Glue, Pour, Blow in that order', () => {
    expect(GLITTER_STEP_IDS.map((s) => GLITTER_TEXT.steps[s].label)).toEqual(['Glue', 'Pour', 'Blow']);
  });

  it('stepHint gives the busy line while a job runs and the step sentence otherwise', () => {
    expect(stepHint('pour', null)).toBe(GLITTER_TEXT.steps.pour.hint);
    expect(stepHint('glue', 'pour')).toBe('Pouring...');
    expect(stepHint('blow', 'blow')).toBe('Blowing...');
  });

  it('approxCount never counts a grain exactly', () => {
    expect(approxCount(0)).toBe('none');
    expect(approxCount(NaN)).toBe('none');
    expect(approxCount(40)).toBe('a few');
    expect(approxCount(1234)).toBe('about 1,200 grains');
    expect(approxCount(153028)).toBe('about 150,000 grains');
    expect(approxCount(777000)).toBe('about 780,000 grains');
  });

  it('the status hint of the tool reads plainly and names the key', () => {
    expect(TOOL_HINTS.glitter).toMatch(/\(press B\)/);
    expect(TOOL_HINTS.glitter).not.toMatch(FORBIDDEN);
  });
});

describe('the source scan', () => {
  it('visibleStrings reads literals and JSX text but not comments or import paths', () => {
    const src = `import x from './deposit/cache';\n// a deposit comment\n/* slot */\nconst a = 'Hello';\nconst b = <b>Plain words</b>;\nconst c = \`pour \${1}\`;`;
    const v = visibleStrings(src);
    expect(v).toContain('Hello');
    expect(v).toContain('Plain words');
    expect(v.join(' ')).not.toMatch(FORBIDDEN);
    expect(visibleStrings("const z = 'a deposit';")).toEqual(['a deposit']);
  });

  it('no string a person can read says deposit, slot, lattice or GLS1', async () => {
    const files = (await readSources('glitter')).filter((f) => f.file.startsWith('glitter/ui/') || /glitter\/(actions|text|steps|pourPath)\.ts$/.test(f.file));
    expect(files.map((f) => f.file)).toEqual(expect.arrayContaining(['glitter/ui/GlitterFlyout.tsx', 'glitter/ui/GlitterProps.tsx', 'glitter/ui/InkPicker.tsx', 'glitter/actions.ts', 'glitter/text.ts']));
    const bad: string[] = [];
    for (const f of files) for (const s of visibleStrings(f.text)) if (FORBIDDEN.test(s)) bad.push(`${f.file}: ${s}`);
    expect(bad).toEqual([]);
  });

  it('the toolbar, the context menu, the shortcuts and the viewport say nothing inner either', async () => {
    for (const rel of ['ui/panels/Toolbar.tsx', 'ui/viewport/ContextMenu.tsx', 'ui/viewport/shortcuts.ts', 'ui/viewport/Viewport.tsx', 'ui/panels/PropertiesPanel.tsx']) {
      const bad = visibleStrings(await readSrc(rel)).filter((s) => FORBIDDEN.test(s));
      expect(bad, rel).toEqual([]);
    }
  });

  it('every slider of the glitter UI names a thumb effect and no blur is used', async () => {
    const files = (await readSources('glitter/ui')).filter((f) => f.file.endsWith('.tsx'));
    for (const f of files) {
      for (const m of f.text.matchAll(/<Slider\b[^>]*>/g)) expect(m[0], `${f.file}: ${m[0].slice(0, 40)}`).toMatch(/\sfx="[A-Za-z]+"/);
    }
    const css = await readSrc('glitter/ui/glitter.css');
    expect(css).not.toMatch(/blur\(|filter:\s*blur|backdrop-filter|text-shadow:[^;]*[1-9]px [1-9]px [1-9]px/);
  });

  it('every size of text in the glitter CSS is at least 13 px and every button at least 44 px', async () => {
    const css = await readSrc('glitter/ui/glitter.css');
    for (const m of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(13);
    expect(css).toMatch(/\.gl-ink\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.gl-props-actions \.pk-btn[^}]*min-height:\s*44px/);
  });
});
