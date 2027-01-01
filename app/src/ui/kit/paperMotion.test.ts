/**
 * UI-23 / UI-31 / UI-32: the paper motion rules exist, each has a Less motion override, and every duration is <= 250 ms.
 * CSS is read as text (no DOM), like thumbFxLive.test.tsx.
 */
import { describe, expect, it } from 'vitest';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const UI = (cwd.endsWith('/src') ? cwd : cwd + '/src') + '/ui';
const read = (f: string) => fs.readFileSync(`${UI}/${f}`, 'utf8');

const panels = read('panels/panels.css');
const ai = read('ai/ai.css');
const kit = read('kit/kit.css');

/** Every one-shot (non-infinite) animation duration of a rule, in ms. */
function durations(css: string, name: string): number[] {
  const out: number[] = [];
  const re = new RegExp(`animation:\\s*${name}\\s+([\\d.]+)(m?s)`, 'g');
  for (let m = re.exec(css); m; m = re.exec(css)) out.push(Number(m[1]) * (m[2] === 's' ? 1000 : 1));
  return out;
}
const reduced = (css: string) => css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));

describe('paper motion (tabs, dialogs, notes)', () => {
  it('the right panel slides a new tab in, quickly, with transform and opacity only', () => {
    expect(panels).toMatch(/\.rp-body\[data-motion='on'\] > \* \{\s*animation: rp-slide-in var\(--pk-motion-in\)/);
    expect(kit).toMatch(/--pk-motion-in:\s*180ms/);
    const kf = panels.match(/@keyframes rp-slide-in \{[\s\S]*?\n\}/)![0];
    expect(kf).toMatch(/opacity/);
    expect(kf).toMatch(/transform/);
    expect(kf).not.toMatch(/\b(width|height|margin|top|left|padding)\s*:/);
  });
  it('sticky notes land on the desk, short, and keep their own placement transform', () => {
    for (const n of ['cm-note-in', 'cm-note-inline-in']) {
      const d = durations(ai, n);
      expect(d.length).toBe(1);
      expect(d[0]).toBeLessThanOrEqual(250);
    }
    // (the note's place is left and right, between the kept pieces and the paper notes: no transform the landing could lose)
    const place = /\n\.cm-note \{([^}]*)\}/.exec(ai)![1];
    expect(place).toMatch(/left: calc\(var\(--cm-left/);
    expect(place).not.toMatch(/transform/);
  });
  it('dialogs, backdrops, tooltips and popovers already arrive like paper within 250 ms', () => {
    for (const n of ['pk-drop', 'pk-fade', 'pk-pop', 'pk-tip']) {
      const d = durations(kit, n);
      expect(d.length).toBeGreaterThan(0);
      for (const ms of d) expect(ms).toBeLessThanOrEqual(250);
    }
  });
  it('Less motion switches each of them off', () => {
    expect(reduced(panels)).toMatch(/\.rp-body\[data-motion='on'\] > \* \{\s*animation: none/);
    expect(reduced(ai)).toMatch(/\.cm-note:not\(\.cm-note-inline\),[\s\S]*?animation: none/);
    expect(reduced(kit)).toMatch(/\.pk-dialog,[\s\S]*?\.pk-dialog-backdrop,[\s\S]*?\.pk-tooltip,[\s\S]*?animation: none/);
  });
});
