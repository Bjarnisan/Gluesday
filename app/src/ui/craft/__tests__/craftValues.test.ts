/**
 * The craft amounts (SKL-50, 51, 52, 54, 55, 56, 57, 58, 59): pure numbers and the exported list of CSS properties.
 */
import { describe, expect, it } from 'vitest';
import { SKILL_LADDER } from '../../../model/skill';
import {
  CRAFT_KNOBS,
  CRAFT_VARS,
  DEFAULT_UI_SKILL,
  FIXED_GEOMETRY_SELECTOR,
  READ_KNOBS,
  TODAY_LOOK_SKILL,
  craftCssVars,
  craftEase,
  craftShapeChange,
  craftStyleText,
  craftValues,
  paperCssVars,
  uiSkillOf,
  type CraftKnob,
} from '../craft';

const STEPS = Array.from({ length: 101 }, (_, i) => i / 100);
const at = (id: string) => craftValues(SKILL_LADDER.find((s) => s.id === id)!.value);

describe('which skill the interface follows (SKL-51, SKL-52)', () => {
  const card = { by: 'card' } as const;
  it('follows the open card', () => {
    expect(uiSkillOf({ source: card, card: 0.25, last: 1 })).toBe(0.25);
    expect(uiSkillOf({ source: card, card: 0, last: 1 })).toBe(0);
  });
  it('a pinned level beats the card', () => {
    expect(uiSkillOf({ source: { by: 'fixed', skill: 1 }, card: 0, last: 0 })).toBe(1);
    expect(uiSkillOf({ source: { by: 'fixed', skill: 0 }, card: 1 })).toBe(0);
  });
  it('with no card open: the last card, else Master paper artist', () => {
    expect(uiSkillOf({ source: card, card: null, last: 0.25 })).toBe(0.25);
    expect(uiSkillOf({ source: card, card: null, last: null })).toBe(DEFAULT_UI_SKILL);
    expect(uiSkillOf({ source: card, card: null })).toBe(0.75);
  });
  it('garbage never gets through', () => {
    expect(uiSkillOf({ source: { by: 'fixed', skill: NaN }, card: 0.5 })).toBe(0.5);
    expect(uiSkillOf({ source: card, card: NaN, last: Infinity })).toBe(DEFAULT_UI_SKILL);
    expect(uiSkillOf({ source: card, card: 7 })).toBe(1);
    expect(uiSkillOf({ source: card, card: -1 })).toBe(0);
  });
});

describe('every amount goes one way only (SKL-55)', () => {
  it.each(CRAFT_KNOBS)('%s is monotonic over the whole ladder', (k) => {
    const v = STEPS.map((s) => craftValues(s)[k]);
    const up = v[v.length - 1] >= v[0];
    for (let i = 1; i < v.length; i++) {
      if (up) expect(v[i]).toBeGreaterThanOrEqual(v[i - 1]);
      else expect(v[i]).toBeLessThanOrEqual(v[i - 1]);
    }
    expect(v[0]).not.toBe(v[v.length - 1]);
  });
  it('Weekend crafter is the look the app always had: multipliers 1, added flaws 0', () => {
    const v = craftValues(TODAY_LOOK_SKILL);
    const multipliers: CraftKnob[] = ['tilt', 'edge', 'edgeAlong', 'edgeAcross', 'tapeTilt', 'tapeShow', 'lift'];
    const added: CraftKnob[] = ['offset', 'notch', 'tapeExtra', 'corners', 'labelTilt', 'labelShift', 'labelStroke', 'inkMottle', 'smudge', 'shadowUneven'];
    for (const k of multipliers) expect(v[k], k).toBe(1);
    for (const k of added) expect(v[k], k).toBe(0);
    expect(new Set([...multipliers, ...added, 'tapeNeatness'])).toEqual(new Set(CRAFT_KNOBS));
  });
});

describe('the two ends (SKL-50, SKL-54, SKL-57)', () => {
  it('God-like makes no mistakes at all, yet its edges are still paper', () => {
    const v = at('god');
    for (const k of ['tilt', 'offset', 'notch', 'tapeTilt', 'tapeExtra', 'labelTilt', 'labelShift', 'labelStroke', 'inkMottle', 'smudge', 'shadowUneven'] as const) expect(v[k], k).toBe(0);
    expect(v.edge).toBeGreaterThan(0);
    expect(v.edge).toBeLessThan(0.3);
    expect(v.lift).toBeGreaterThan(0);
  });
  it('Daycare is crooked, rough, smudged and taped everywhere; tape gives way to photo corners at the top', () => {
    const v = at('daycare');
    expect(v.tilt).toBeGreaterThan(2);
    expect(v.edge).toBeGreaterThan(2);
    expect([v.notch, v.smudge, v.tapeExtra, v.tapeShow, v.corners, v.tapeNeatness]).toEqual([1, 1, 1, 1, 0, 0]);
    const g = at('god');
    expect([g.tapeShow, g.corners, g.tapeNeatness]).toEqual([0, 1, 1]);
  });
});

describe("edges follow the paper's grain at low skill (SKL-59)", () => {
  it('across the grain is rougher than along it below Weekend crafter, and the same from there up', () => {
    for (const s of STEPS) {
      const v = craftValues(s);
      if (s < 0.5) expect(v.edgeAcross).toBeGreaterThan(v.edgeAlong);
      else expect(v.edgeAcross).toBeCloseTo(v.edgeAlong, 6);
    }
  });
});

describe('the exported list of properties', () => {
  it('names are unique, clear and all published', () => {
    const names = CRAFT_VARS.map((v) => v.name);
    expect(new Set(names).size).toBe(names.length);
    for (const v of CRAFT_VARS) {
      expect(v.name).toMatch(/^--craft-[a-z]+(-[a-z]+)*$/);
      expect(v.use.length).toBeGreaterThan(20);
    }
    for (const s of [0, 0.5, 1]) expect(Object.keys(craftCssVars(s))).toEqual(names);
  });
  it('tilt, edge roughness, offset and tape neatness are there with their units', () => {
    const v = craftCssVars(0);
    expect(v['--craft-tilt']).toBe('2.6');
    expect(v['--craft-edge']).toBe('2.4');
    expect(v['--craft-offset']).toBe('2px');
    expect(v['--craft-tape-neatness']).toBe('0');
    expect(v['--craft-label-tilt']).toBe('1.1deg');
  });
  it('the value an unset property falls back to is the Weekend crafter value', () => {
    const v = craftCssVars(TODAY_LOOK_SKILL);
    for (const d of CRAFT_VARS) expect(v[d.name], d.name).toBe(d.today);
  });
  it('garbage gives the no-card level, never NaN', () => {
    expect(craftCssVars(NaN)).toEqual(craftCssVars(DEFAULT_UI_SKILL));
    expect(craftValues(9)).toEqual(craftValues(1));
  });
});

describe('looks only: nothing that lays anything out (SKL-56, SKL-58)', () => {
  it('no property is about a font, a size, spacing or a box', () => {
    for (const v of CRAFT_VARS) expect(v.name).not.toMatch(/font|size|spacing|width|height|padding|margin|gap|inset/);
  });
  it('the sheet it installs only registers properties and sets craft properties', () => {
    const css = craftStyleText();
    const rules = css.replace(/@property [^{]*\{[^}]*\}/g, '');
    for (const m of rules.matchAll(/[{;]\s*([a-z-]+)\s*:/g)) expect(m[1]).toMatch(/^--(craft|pk)-/);
    for (const v of CRAFT_VARS) expect(css).toContain(`@property ${v.name} {`);
  });
  it("precise parts keep today's shape at every level", () => {
    expect(FIXED_GEOMETRY_SELECTOR).toContain("[data-craft-geometry='fixed']");
    for (const s of ['.vp-overlay', '.pk-knob', 'input', '.dg-cs']) expect(FIXED_GEOMETRY_SELECTOR).toContain(s);
    const rule = craftStyleText().split(`${FIXED_GEOMETRY_SELECTOR} {`)[1];
    for (const v of CRAFT_VARS) {
      if (v.when === 'cut' && v.knob !== 'skill' && v.knob !== 'ease') expect(rule).toContain(`${v.name}: ${v.today};`);
      else expect(rule).not.toContain(`${v.name}:`);
    }
  });
});

describe('what the paper controls are given', () => {
  it('Weekend crafter is the kit as it was, God-like is straight, and each only ever gets neater', () => {
    expect(paperCssVars(TODAY_LOOK_SKILL)).toEqual({ '--pk-tilt': '1', '--pk-rough': '1', '--pk-offset': '0px', '--pk-tape-mess': '1' });
    expect(paperCssVars(1)).toEqual({ '--pk-tilt': '0', '--pk-rough': '0', '--pk-offset': '0px', '--pk-tape-mess': '0' });
    const at = [0, 0.25, 0.5, 0.75, 1].map((s) => Object.values(paperCssVars(s)).map(parseFloat));
    for (let i = 1; i < at.length; i++) at[i].forEach((x, k) => expect(x).toBeLessThanOrEqual(at[i - 1][k]));
    // (a hint, not a joke)
    expect(Math.max(...at[0])).toBeLessThanOrEqual(2);
  });
});

describe('live amounts and motion (UI-32, UI-38)', () => {
  it('only ink, marks and shadows may follow a drag', () => {
    expect(Object.keys(craftCssVars(0, 'live'))).toEqual(['--craft-ink-mottle', '--craft-smudge', '--craft-shadow-uneven', '--craft-lift']);
  });
  it('they are not inherited: each step of a drag would make the browser work out the style of the whole page anew', () => {
    const css = craftStyleText(), inherits = (n: string) => new RegExp(`@property ${n} \\{[^}]*inherits: (true|false)`).exec(css)![1];
    for (const v of CRAFT_VARS) expect([v.name, inherits(v.name)]).toEqual([v.name, String(v.when !== 'live')]);
    // (so who comes to read one has to give it to the elements that need it, and to change this)
    const sheets = Object.values(import.meta.glob('/src/**/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>).join('\n');
    for (const n of Object.keys(craftCssVars(0, 'live'))) expect(sheets).not.toContain(n);
  });
  it('a wave carries only the shape amounts that differ and that something is drawn by', () => {
    const [before, after] = craftShapeChange(0.5, 0.75);
    expect(Object.keys(before)).toEqual(['--pk-tilt', '--pk-rough', '--pk-tape-mess']);
    expect(Object.keys(craftShapeChange(0, 0.25)[0])).toEqual(['--craft-label-tilt', '--pk-tilt', '--pk-rough', '--pk-offset', '--pk-tape-mess']);
    for (const [k, v] of Object.entries(after)) expect(v).toBe({ ...craftCssVars(0.75), ...paperCssVars(0.75) }[k]);
    for (const [k, v] of Object.entries(before)) expect(v).toBe({ ...craftCssVars(0.5), ...paperCssVars(0.5) }[k]);
    expect(craftShapeChange(1, 1)).toEqual([{}, {}]);
  });
  it('every shape amount that a style reads is among those: a piece that waits for the wave would have the new one too early', () => {
    const files = Object.entries(import.meta.glob(['/src/**/*.{css,ts,tsx}', '!/src/**/__tests__/**', '!/src/**/*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>);
    // (comments name some of them)
    const text = files.map(([, t]) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')).join('\n');
    const read = CRAFT_VARS.filter((v) => new RegExp(`var\\(${v.name}\\b(?!-)`).test(text)).map((v) => v.knob);
    expect(read).toEqual([...READ_KNOBS]);
  });
  it('only the easing follows skill, never a duration', () => {
    expect(craftEase(0)).toMatch(/^steps\(/);
    expect(craftEase(1)).toBe(craftEase(0.5));
    for (const s of STEPS) expect(craftEase(s)).not.toMatch(/\d(ms|s)\b/);
  });
});
