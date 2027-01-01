/**
 * The knob of every slider shows its effect (kit/thumbFx.ts, thumbFx.css, the Slider in kit/index.tsx):
 *  - every registry key has a kind and mode that the CSS draws,
 *  - the morphing polygons are well formed,
 *  - the Slider markup carries the effect and puts the knob after the input (the CSS sibling selectors need that),
 *  - the native thumb stays 22 by 22 and paints nothing,
 *  - every <Slider> in the production UI names a registry key (a slider with no effect fails this test and does not compile),
 *  - a slider whose value is mirrored (`1 - stored`) is one of the four sliders whose title names the opposite of the stored amount.
 * There is no DOM in the test environment: the markup is read with renderToStaticMarkup, the sources with a small scanner.
 */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TASKS_OF_THE_MAKER } from '../../model/tasks';
import { TASK_FX } from '../panels/TaskFaders';
import { Slider } from './index';
import { THUMB_FX, THUMB_KINDS, thumbFxProps, type ThumbFxKey } from './thumbFx';

// node:fs without @types/node (the app tsconfig is browser-only)
interface Dirent {
  name: string;
  isDirectory(): boolean;
}
interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
  readdirSync(p: string, o: { withFileTypes: true }): Dirent[];
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const SRC = cwd.endsWith('/src') ? cwd : cwd + '/src';
const UI = `${SRC}/ui`;
const read = (rel: string) => fs.readFileSync(`${UI}/${rel}`, 'utf8');

const css = read('kit/thumbFx.css');
const kitCss = read('kit/kit.css');
const keys = Object.keys(THUMB_FX) as ThumbFxKey[];

/**
 * The only sliders allowed a mirrored value (`1 - stored`): their TITLE names the opposite of what the model stores, so
 * the thumb shows `1 - stored` and the title decides what right means (right = more even, better quality, more depth of
 * field, more sensitive). Every other slider shows the stored amount as it is. One list: add to it only with the owner's OK.
 */
const MIRRORED_SLIDERS = ['Evenness', 'JPEG quality', 'Depth of field', 'Colour sensitivity'] as const;

describe('thumb effect registry', () => {
  it('uses only kinds of the vocabulary, and every kind is used', () => {
    for (const k of keys) expect(THUMB_KINDS, k).toContain(THUMB_FX[k].kind);
    for (const kind of THUMB_KINDS) expect(keys.some((k) => THUMB_FX[k].kind === kind), kind).toBe(true);
  });

  it('has 18 kinds and a key for every meaning the owner listed', () => {
    expect(THUMB_KINDS).toHaveLength(18);
    for (const k of ['wonkiness', 'roughness', 'skill', 'wrinkles', 'handling', 'mess', 'glueAmount', 'liftedEdges', 'age', 'warmth', 'kelvin', 'dots', 'tolerance', 'edgeShadow'] as const) expect(keys, k).toContain(k);
    expect(keys, 'the dead capture slider key is gone').not.toContain('occlusion');
  });

  it('every task of the card maker, writing, tearing and folding show themselves, each its own way, and only cutting shows a cut', () => {
    const tasks = Object.values(TASK_FX);
    expect(Object.keys(TASK_FX).sort()).toEqual(TASKS_OF_THE_MAKER.map((t) => t.id).sort());
    const all = [...tasks, 'skillWriting', 'skillTearing', 'skillFolding'] as ThumbFxKey[];
    const looks = all.map((k) => JSON.stringify([THUMB_FX[k], thumbFxProps(k)]));
    expect(new Set(looks).size).toBe(all.length);
    expect(all.filter((k) => !('mode' in THUMB_FX[k]))).toEqual(['skill']);
    expect(TASK_FX.cutting).toBe('skill');
    // (those with a shape of their own: it changes from the clumsy end to the perfect one)
    for (const k of ['skillWriting', 'skillTearing', 'skillGluing'] as const) expect(thumbFxProps(k)['--fx-a'], k).toMatch(/^polygon\(.*var\(--v\)/);
  });

  it('every kind and mode has CSS', () => {
    for (const k of keys) {
      const fx = THUMB_FX[k] as { kind: string; mode?: string };
      expect(css, `${k}: kind ${fx.kind}`).toContain(`.pk-knob[data-fx='${fx.kind}']`);
      if (fx.mode) expect(css, `${k}: mode ${fx.mode}`).toContain(`[data-m='${fx.mode}']`);
    }
  });

  it('every kind in the CSS belongs to the vocabulary', () => {
    const named = new Set([...css.matchAll(/\.pk-knob\[data-fx='([a-z]+)'\]/g)].map((m) => m[1]));
    for (const n of named) expect(THUMB_KINDS as readonly string[], `CSS draws an unknown kind ${n}`).toContain(n);
  });

  it('polygons: balanced, the same point count for a pair, driven by --v or --e', () => {
    const withShape = keys.filter((k) => thumbFxProps(k)['--fx-a']);
    expect(withShape.length).toBeGreaterThan(4);
    for (const k of withShape) {
      const p = thumbFxProps(k);
      for (const name of ['--fx-a', '--fx-b']) {
        const v = p[name];
        if (!v) continue;
        expect((v.match(/\(/g) ?? []).length, `${k} ${name}`).toBe((v.match(/\)/g) ?? []).length);
        expect(v.startsWith('polygon('), `${k} ${name}`).toBe(true);
        expect(v, `${k} ${name}`).toMatch(/var\(--(v|e)\)/);
        expect(v, `${k} ${name}`).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });

  it('is cached: the same object every render', () => {
    expect(thumbFxProps('skill')).toBe(thumbFxProps('skill'));
  });

  it('the mirrored sliders (right = more depth, better quality, cleaner, more even) have knobs that run the other way, the others do not', () => {
    const rule = (sel: string) => {
      const i = css.indexOf(sel);
      return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
    };
    expect(rule(".pk-knob[data-fx='blur'][data-m='sharp'] .pk-knob-body")).toMatch(/\(1 - var\(--v\)\)/); // Depth of field: soft on the left, crisp on the right
    expect(rule(".pk-knob[data-fx='blur'][data-m=''] .pk-knob-body")).not.toMatch(/1 - var/); // Depth blur: softer to the right
    expect(rule(".pk-knob[data-fx='grain'][data-m='clean'] .pk-knob-over")).toMatch(/\(1 - var\(--v\)\)/); // Cleanliness: the texture goes
    expect(rule(".pk-knob[data-fx='halftone'][data-m='blocks'] .pk-knob-over")).toMatch(/1 - var\(--v\)/); // JPEG quality: blocks go
    expect(rule(".pk-knob[data-fx='vignette'][data-m='even'] .pk-knob-over")).toMatch(/1 - var\(--v\)/); // Evenness: the drift goes
    expect(THUMB_FX.depthOfField).toEqual({ kind: 'blur', mode: 'sharp' });
    expect(THUMB_FX.depth).toEqual({ kind: 'blur' });
  });

  it('a tint with only a second colour is a veil: nothing at 0, rising to that colour (Low light, Light leak, Toning)', () => {
    const p = thumbFxProps('lowLight');
    expect(p['--fx-ca']).toBe('transparent');
    expect(p['--fx-cb']).toBe(THUMB_FX.lowLight.b);
    expect(p['--fx-n']).toBe('0');
    // two colours with a neutral point in the middle (Colour sensitivity)
    const s = thumbFxProps('sensitivity');
    expect(s['--fx-ca']).toBe(THUMB_FX.sensitivity.a);
    expect(s['--fx-cb']).toBe(THUMB_FX.sensitivity.b);
    expect(s['--fx-n']).toBe('0.5');
  });

  it('a gradient knob samples the track through --k-track', () => {
    expect(thumbFxProps('warmth')['--fx-grad']).toBe('var(--k-track)');
    expect(thumbFxProps('kelvin')['--fx-grad']).toBe('var(--k-track)');
  });
});

describe('the native thumb', () => {
  const block = (sel: string) => {
    const i = kitCss.indexOf(sel);
    return i < 0 ? '' : kitCss.slice(i, kitCss.indexOf('}', i));
  };
  it('keeps its 22 by 22 box and paints nothing (the knob is the .pk-knob after the input)', () => {
    const w = block('.pk-range input::-webkit-slider-thumb {');
    expect(w).toMatch(/width: 22px/);
    expect(w).toMatch(/height: 22px/);
    expect(w).toMatch(/background: transparent/);
    expect(w).toMatch(/box-shadow: none/);
    const m = block('.pk-range input::-moz-range-thumb {');
    expect(m).toMatch(/width: 22px/);
    expect(m).toMatch(/background: transparent/);
  });
  it('has no hover, press or focus paint of its own (those come from the knob through sibling selectors)', () => {
    expect(kitCss).not.toMatch(/:(hover|active|focus-visible)::-webkit-slider-thumb/);
    expect(css).toContain('input:focus-visible ~ .pk-knob .pk-knob-ring');
    expect(css).toContain('input:not(:disabled):hover ~ .pk-knob');
  });
  it('Less motion removes the hover transition, forced colours get a system-colour edge', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.pk-knob \{[\s\S]*?transition: none/);
    expect(css).toMatch(/@media \(forced-colors: active\)[\s\S]*?CanvasText/);
  });
});

describe('Slider markup', () => {
  const base = { label: 'Skill', value: 0.4, min: 0, max: 1, onChange: () => {} };
  it('carries the effect on the knob and its key on the slider', () => {
    const h = renderToStaticMarkup(<Slider {...base} fx="skill" />);
    expect(h).toContain('data-fx-key="skill"');
    expect(h).toContain('class="pk-knob" data-fx="cut" data-m=""');
    expect(h).toContain('--pct:0.4');
    expect(h).toContain('--fx-a:polygon(');
  });
  it('the knob is hidden from assistive tech and comes after the input', () => {
    const h = renderToStaticMarkup(<Slider {...base} fx="wonkiness" />);
    expect(h).toMatch(/<span class="pk-knob"[^>]*aria-hidden="true"/);
    expect(h.indexOf('<input')).toBeGreaterThan(-1);
    expect(h.indexOf('<input')).toBeLessThan(h.indexOf('class="pk-knob"'));
    expect(h).toContain('data-m="jitter"');
  });
  it('the knob is made of a ring, a body and the four layers, brad last', () => {
    const h = renderToStaticMarkup(<Slider {...base} fx="age" />);
    const order = ['pk-knob-ring', 'pk-knob-body', 'pk-knob-core', 'pk-knob-face', 'pk-knob-over', 'pk-knob-brad'].map((c) => h.indexOf(`class="${c}"`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it('keeps the input as the only focusable, named control', () => {
    const h = renderToStaticMarkup(<Slider {...base} fx="age" />);
    expect(h.match(/<input/g)).toHaveLength(1);
    expect(h).toContain('aria-label="Skill"');
    expect(h).not.toMatch(/<span class="pk-knob"[^>]*tabindex/);
    expect(h).not.toMatch(/<(button|a)\b/);
  });
  it('a marked value and the ends labels are unchanged', () => {
    const h = renderToStaticMarkup(<Slider {...base} fx="exposure" mark={0.5} ends={['Darker', 'Brighter']} />);
    expect(h).toContain('pk-range-mark');
    expect(h).toContain('<span>Darker</span><span>Brighter</span>');
  });
  it('a mixed slider (the selected pieces differ) shows a plain chip, not one value\'s effect', () => {
    const h = renderToStaticMarkup(<Slider {...base} fx="roughness" mixed />);
    expect(h).toContain('data-mixed="true"');
    expect(h).toContain('class="pk-knob" data-fx="" data-m=""');
    expect(renderToStaticMarkup(<Slider {...base} fx="roughness" />)).toContain('data-fx="ragged"');
  });
  it('every key renders', () => {
    for (const k of keys) expect(renderToStaticMarkup(<Slider {...base} fx={k} />), k).toContain(`data-fx-key="${k}"`);
  });
});

// ---- the source scan --------------------------------------------------------------------------------------------------------
/** A source text with its comments blanked (newlines kept, so line numbers stay right). */
function blankComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** The opening tags of <Slider ...> in a source text (braces, strings and arrows inside attributes are skipped). */
function sliderTags(source: string): { tag: string; line: number }[] {
  const src = blankComments(source);
  const out: { tag: string; line: number }[] = [];
  const re = /<Slider\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let i = m.index + 7;
    let depth = 0;
    let q = '';
    for (; i < src.length; i++) {
      const c = src[i];
      if (q) {
        if (c === q && src[i - 1] !== '\\') q = '';
      } else if (c === '"' || c === "'" || c === '`') q = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    out.push({ tag: src.slice(m.index, i + 1), line: src.slice(0, m.index).split('\n').length });
  }
  return out;
}

/** The text of an attribute: `name="x"` gives x, `name={expr}` gives expr (braces balanced), else ''. */
function attr(tag: string, name: string): string {
  const lit = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  if (lit) return lit[1];
  const at = new RegExp(`\\s${name}=\\{`).exec(tag);
  if (!at) return '';
  let depth = 1;
  let i = at.index + at[0].length;
  const start = i;
  let q = '';
  for (; i < tag.length && depth > 0; i++) {
    const c = tag[i];
    if (q) {
      if (c === q && tag[i - 1] !== '\\') q = '';
    } else if (c === '"' || c === "'" || c === '`') q = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
  }
  return tag.slice(start, i - 1);
}

/** `1 - x` as an operand of its own: not `a[n - 1 - i]`, `n + 1 - i`, `0.1 - x` or a string like '1-bit'; `k * (1 - y)` is a mirror too and is caught on purpose. */
const MIRROR = /(?<![\w.)\]'"`+*\/-]\s*)1\s*-\s*[\w(.]/;

function walk(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      if (!/^(__tests__|dev|node_modules)$/.test(e.name)) walk(p, acc);
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) acc.push(p);
  }
  return acc;
}

/** The problems of one <Slider> tag: no (valid) fx, or a mirrored value on a slider that is not one of the four. */
function sliderProblems(tag: string): string[] {
  const out: string[] = [];
  const lit = /\sfx="([A-Za-z]+)"/.exec(tag);
  const expr = /\sfx=\{/.test(tag); // a computed key (a wrapper's prop, a control's table): the compiler checks its type
  if (lit ? !(lit[1] in THUMB_FX) : !expr) out.push('no valid fx');
  if (MIRROR.test(attr(tag, 'value')) && !MIRRORED_SLIDERS.some((n) => tag.includes(n))) out.push('a mirrored value (1 - stored) on a slider that is not one of ' + MIRRORED_SLIDERS.join(', '));
  return out;
}

describe('the scanner (self-check)', () => {
  it('finds tags with arrows, strings and braces inside, skips comments', () => {
    const src = [
      '// <Slider label="in a comment" />',
      '<Slider label="A > B" fx="skill" onChange={(v) => set((d) => void (d.x = v > 1 ? 1 : 0))} />',
      '/* <Slider label="also a comment" /> */',
      '<Slider',
      '  label={L(\'Evenness\', "x")}',
      '  value={1 - r.unevenness}',
      '  fx="evenness"',
      '/>',
    ].join('\n');
    const tags = sliderTags(src);
    expect(tags.map((t) => t.line)).toEqual([2, 4]);
    expect(sliderProblems(tags[0].tag)).toEqual([]);
    expect(sliderProblems(tags[1].tag)).toEqual([]);
  });
  it('fails a slider without fx or with an unknown one, accepts a computed one', () => {
    expect(sliderProblems('<Slider label="Skill" value={x} />')).toEqual(['no valid fx']);
    expect(sliderProblems('<Slider label="Skill" fx="nope" />')).toEqual(['no valid fx']);
    expect(sliderProblems('<Slider label={ctl.label} fx={ctl.fx} value={ctl.value} />')).toEqual([]);
  });
  it('fails a mirrored value outside the four, accepts it on them, ignores other subtractions', () => {
    expect(sliderProblems('<Slider label="Wonkiness" fx="wonkiness" value={1 - layer.jitter} />')).toHaveLength(1);
    expect(sliderProblems('<Slider label="Wonkiness" fx="wonkiness" value={layer.jitter} onChange={(v) => set(1 - v)} />')).toEqual([]);
    for (const n of MIRRORED_SLIDERS) expect(sliderProblems(`<Slider label="${n}" fx="evenness" value={1 - x} />`)).toEqual([]);
    expect(sliderProblems('<Slider label="Size" fx="size" value={a[n - 1 - i] + 0.1 - x} />')).toEqual([]);
  });
});

describe('every slider shows its effect', () => {
  const files = walk(UI);
  const all = files.flatMap((f) => sliderTags(fs.readFileSync(f, 'utf8')).map((t) => ({ ...t, file: f.slice(UI.length + 1) })));

  it('the scan sees the production sliders', () => {
    expect(files.length).toBeGreaterThan(30);
    expect(all.length, 'found no sliders: wrong root?').toBeGreaterThan(30);
  });

  it('names a key of THUMB_FX on every <Slider> (and every mirrored value is one of the four)', () => {
    const bad = all.flatMap(({ tag, line, file }) => sliderProblems(tag).map((p) => `${file}:${line}  ${p}: ${tag.replace(/\s+/g, ' ').slice(0, 90)}`));
    expect(bad, `${bad.length} of ${all.length} sliders have a problem`).toEqual([]);
  });

  it('the capture sliders: a mirrored value (1 - stored) is only on the four (the label sits right above its value)', () => {
    const src = blankComments(read('panels/scene/captureUi.ts'));
    const bad: string[] = [];
    for (const m of src.matchAll(/\bvalue:\s*([^\n]*)/g)) {
      if (!MIRROR.test(m[1])) continue;
      const before = src.slice(Math.max(0, m.index - 700), m.index);
      const label = [...before.matchAll(/slider\(\s*[^,]+,\s*[^,]+,\s*'[^']*',\s*'([^']+)'/g)].pop()?.[1] ?? '?';
      if (!(MIRRORED_SLIDERS as readonly string[]).includes(label)) bad.push(`captureUi.ts: "${label}": ${m[0].slice(0, 80)}`);
    }
    expect(bad).toEqual([]);
  });
});
