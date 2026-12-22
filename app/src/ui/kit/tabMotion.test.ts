/**
 * UI-24..UI-30, UI-32: tab motion rules, read as source text (no DOM, no server).
 */
import { describe, expect, it } from 'vitest';
import { SNAP_MS, nextToWarm, registerSwap, swapDirection } from './tabSwap';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const UI = (cwd.endsWith('/src') ? cwd : cwd + '/src') + '/ui';
const read = (f: string) => fs.readFileSync(`${UI}/${f}`, 'utf8');
const kit = read('kit/kit.css');
const paper = read('kit/paper.css');
const panels = read('panels/panels.css');
const rp = read('panels/RightPanel.tsx');

const ms = (css: string, name: string) => Number(css.match(new RegExp(`${name}:\\s*(\\d+)ms`))![1]);

describe('tab motion', () => {
  it('uses one token set: in <= 260 ms, out <= 180 ms, press < 100 ms (UI-25, UI-32)', () => {
    expect(ms(kit, '--pk-motion-in')).toBeLessThanOrEqual(260);
    expect(ms(kit, '--pk-motion-out')).toBeLessThanOrEqual(180);
    expect(ms(kit, '--pk-motion-press')).toBeLessThan(100);
  });
  it('no craft-level selector changes a duration (UI-32)', () => {
    expect(panels + kit).not.toMatch(/data-(craft|skill)[^{]*\{[^}]*(duration|animation|transition)/);
  });
  it('flag transitions animate only the transform and shadow of the paper, and Less motion turns them off (UI-24)', () => {
    // the flag's paper (::before) moves; the flag itself has no transition at all, so its words and hit area stay put (UI-26)
    expect(paper).toMatch(/\.pk-tab,[^{]*\)::before \{[^}]*transition: transform var\(--pk-t\) ease-out, box-shadow var\(--pk-t\) ease-out;/);
    expect(paper).toMatch(/\.pk-tab\.is-active:is\(:hover, \*\) \{[^}]*--pk-t: var\(--pk-motion-in\)/);
    expect(kit).not.toMatch(/\.pk-tab(?:\.[\w-]+|:[\w-]+)* \{[^}]*\btransition:/);
    const reduce = paper.slice(paper.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduce).toMatch(/\.pk-tab,[^{]*\)::before,[^{]*\{\s*transition: none/);
  });
  it('flags sit in equal fixed slots (UI-26)', () => {
    expect(panels).toMatch(/\.rp-tabs \.pk-tab \{ flex: 1 1 0; \}/);
  });
  it('pane animation only runs after a user switch, never on first paint (UI-23)', () => {
    expect(panels).toMatch(/\.rp-body\[data-motion='on'\] > \*/);
    expect(rp).toMatch(/useRef<'on' \| 'off'>\('off'\)/);
  });
  it('keeps each pane scroll position and swaps selection immediately (UI-28, UI-29)', () => {
    expect(rp).toMatch(/scrolls\.current\[tab\] = body\.current\?\.scrollTop/);
    expect(rp).toMatch(/useLayoutEffect/);
    expect(rp).toMatch(/onChange=\{changeTab\}/);
  });
  it('rapid switches under 90 ms snap without animation (UI-30)', () => {
    const c = { last: null as number | null };
    expect(registerSwap(c, 1000)).toBe(true);
    expect(registerSwap(c, 1000 + SNAP_MS - 1)).toBe(false);
    expect(registerSwap(c, 1000 + SNAP_MS - 1 + SNAP_MS)).toBe(true);
  });
  it('panes stay mounted hidden in <Activity>, only the active one visible (UI-27, UI-30)', () => {
    expect((rp.match(/\{pane\(/g) ?? []).length).toBe(6);
    // (visible too while a pane is being warmed: shown for one synchronous commit so its paper sheets measure, then hidden, no paint between)
    expect(rp).toMatch(/mode=\{id === tab \|\| id === warming \? 'visible' : 'hidden'\}/);
    expect(rp).toMatch(/flushSync\(\(\) => setWarming\(null\)\)/);
  });
  it('prewarms idle, one pane at a time, 2000 ms timeout (UI-27)', () => {
    expect(rp).toMatch(/requestIdleCallback\(run, \{ timeout: 2000 \}\)/);
    const order = ['a', 'b', 'c'];
    expect(nextToWarm(order, new Set(['b']))).toBe('a');
    expect(nextToWarm(order, new Set(['a', 'b']))).toBe('c');
    expect(nextToWarm(order, new Set(order))).toBeNull();
  });
  it('a swap to the left mirrors the motion (UI-30)', () => {
    const o = ['a', 'b', 'c'];
    expect(swapDirection(o, 'a', 'c')).toBe('fwd');
    expect(swapDirection(o, 'c', 'b')).toBe('back');
    expect(panels).toMatch(/\[data-dir='back'\] > \*\s*\{\s*animation-name: rp-slide-in-back/);
    expect(panels).toMatch(/translateX\(-10px\)/);
    expect(rp).toMatch(/data-dir=\{dir\.current\}/);
  });
});
