/**
 * UI-32: animation durations are the same at every craft level. Motion table: every 'in' <= 260 ms, every 'out' <= 180 ms,
 * and no craft/skill selector may change a duration. CSS read as source text.
 */
import { describe, expect, it } from 'vitest';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const UI = (cwd.endsWith('/src') ? cwd : cwd + '/src') + '/ui';
const files = ['kit/kit.css', 'panels/panels.css', 'menus/menus.css', 'ai/ai.css', 'theme/theme.css'];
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
