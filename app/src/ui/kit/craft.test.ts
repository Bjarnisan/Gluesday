/**
 * UI-32: animation durations are the same at every craft level. Motion table: every 'in' <= 260 ms, every 'out' <= 180 ms,
 * and no craft/skill selector may change a duration. CSS read as source text.
 */
import { describe, expect, it } from 'vitest';
import { CRAFT_LIMITS, chipRadius, paperVars, tiltCap } from './paperCraft';
import { chipPolygon } from './paperGeometry';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const UI = (cwd.endsWith('/src') ? cwd : cwd + '/src') + '/ui';
const files = ['kit/kit.css', 'kit/paper.css', 'kit/ticket.css', 'kit/surfaces.css', 'panels/panels.css', 'menus/menus.css', 'ai/ai.css', 'theme/theme.css'];
const css = Object.fromEntries(files.map((f) => [f, fs.readFileSync(`${UI}/${f}`, 'utf8')]));
const all = Object.values(css).join('\n');
const kit = css['kit/kit.css'];

const token = (name: string) => Number(kit.match(new RegExp(`${name}:\\s*(\\d+)ms`))![1]);

describe('animation durations hold across craft levels (UI-32)', () => {
  it('the motion table is within the limits', () => {
    expect(token('--pk-motion-in')).toBeLessThanOrEqual(260);
    expect(token('--pk-motion-out')).toBeLessThanOrEqual(180);
    expect(token('--pk-motion-press')).toBeLessThan(100);
  });
  it('no craft or skill selector sets a duration, delay, animation or transition', () => {
    for (const [f, text] of Object.entries(css)) {
      const rules = text.match(/[^{}]*data-(?:craft|skill|level)[^{}]*\{[^}]*\}/g) ?? [];
      for (const r of rules) expect(r, f).not.toMatch(/(duration|delay|animation|transition)/);
    }
  });
  it('every closing/exit animation uses the out token, not a literal duration', () => {
    const exits = all.match(/\[data-state='closing'\][^{]*\{[^}]*\}/g) ?? [];
    expect(exits.length).toBeGreaterThan(0);
    for (const r of exits) {
      if (/animation:\s+(?!none)/.test(r)) expect(r).toMatch(/var\(--pk-motion-out\)/);
    }
  });
  it('every one-shot literal animation duration in the kit is <= 260 ms', () => {
    const re = /animation:\s*[\w-]+\s+([\d.]+)(m?s)/g;
    for (let m = re.exec(kit); m; m = re.exec(kit)) {
      const ms = Number(m[1]) * (m[2] === 's' ? 1000 : 1);
      if (ms > 1000) continue; // looping decoration (spinner), not a UI transition
      expect(ms).toBeLessThanOrEqual(260);
    }
  });
});

describe('the craft knobs are capped, whatever they are set to (UI-08)', () => {
  const paper = css['kit/paper.css'];
  it('their defaults are today\'s look', () => {
    expect(paper).toMatch(/--pk-tilt: 1;/);
    expect(paper).toMatch(/--pk-rough: 1;/);
    expect(paper).toMatch(/--pk-offset: 0px;/);
    expect(paper).toMatch(/--pk-tape-mess: 1;/);
  });
  it('the row\'s numbers', () => {
    expect(CRAFT_LIMITS).toEqual({ tiltSmall: 4, tiltWide: 0.66, offset: 1.5, edgeAmp: 5, snip: 1.6, paperTravel: 4.5, labelTravel: 1 });
  });
  it('tilt: 4 degrees for the smallest papers, down to 0.66 for wide ones, never rising with width', () => {
    expect(tiltCap(10)).toBe(4);
    expect(tiltCap(30)).toBe(4);
    expect(tiltCap(400)).toBe(0.66);
    for (let w = 10; w < 500; w += 10) expect(tiltCap(w + 10)).toBeLessThanOrEqual(tiltCap(w));
  });
  it('every use of --pk-tilt on a control and of --pk-offset is clamped', () => {
    const body = paper.replace(/\/\*[\s\S]*?\*\//g, '');
    const uses = body.split('\n').filter((l) => /var\(--pk-(tilt|offset)\)/.test(l));
    expect(uses.length).toBeGreaterThan(3);
    for (const l of uses) expect(l).toMatch(/clamp\(/);
    for (const m of body.matchAll(/clamp\((-?[\d.]+)px, var\(--chip-o[xy], 0\) \* var\(--pk-offset\), ([\d.]+)px\)/g)) {
      expect(-Number(m[1])).toBe(CRAFT_LIMITS.offset);
      expect(Number(m[2])).toBe(CRAFT_LIMITS.offset);
    }
  });
  it('edge depth: every roughness term is min(cap, ...) with a cap of at most 5 px', () => {
    for (let seed = 1; seed < 60; seed++) {
      const r = chipRadius(seed, 4) + chipPolygon(seed, 4);
      const terms = [...r.matchAll(/(min\(([\d.]+)px,)?[\d.]+px\*var\(--pk-rough,1\)/g)];
      expect(terms.length).toBeGreaterThan(4);
      for (const t of terms) {
        expect(t[1], r).toBeTruthy();
        expect(Number(t[2])).toBeLessThanOrEqual(CRAFT_LIMITS.edgeAmp);
      }
    }
  });
  it('a paper never carries a cap above its width\'s', () => {
    const v = paperVars(7, 3, 9, 200) as Record<string, string>;
    expect(parseFloat(v['--chip-cap'])).toBeLessThanOrEqual(tiltCap(200) + 0.005);
  });
});
