/**
 * Deleted Layers rows play the exit (UI-31): logic + wiring read as source text, like kit/exit.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { EXIT_MS, mergeExiting, nextExiting } from '../kit/useExit';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const UI = (cwd.endsWith('/src') ? cwd : cwd + '/src') + '/ui';
const read = (p: string) => fs.readFileSync(`${UI}/${p}`, 'utf8');

describe('layer row exit', () => {
  it('a deleted row stays as a closing copy in its place, then drops; a plain re-order adds none', () => {
    const r = (id: string) => ({ id });
    const a = r('a'), b = r('b'), c = r('c');
    const ghosts = nextExiting([a, b, c], [a, c], [], (x) => x.id, false);
    expect(mergeExiting([a, c], ghosts).map((x) => [x.item.id, x.closing])).toEqual([['a', false], ['b', true], ['c', false]]);
    expect(nextExiting([a, b, c], [c, b, a], [], (x) => x.id, false)).toEqual([]);
    expect(EXIT_MS).toBeLessThanOrEqual(180);
  });
  it('the panel renders ghosts inert, ignores folded (not deleted) rows, and the CSS uses the out token', () => {
    const panel = read('panels/LayersPanel.tsx');
    // the copy outlives the CSS animation (it ends at height 0), so removal never pops a half-faded row
    expect(panel).toMatch(/useExitList\(rows, \(r\) => r\.id, EXIT_MS \+ 120\)/);
    expect(panel).toMatch(/byId\.has\(row\.id\) \|\| groupIds\.has\(row\.id\)/);
    expect(panel).toMatch(/aria-hidden="true"/);
    // (a boolean attribute: React 19 reads inert="" as false)
    expect(panel).toMatch(/^\s*inert\r?$/m);
    const css = read('panels/layersTree.css');
    expect(css).toMatch(/\.lp-ghost\[data-state='closing'\] \{ animation: lp-row-out var\(--pk-motion-out\)/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.lp-tree \.lp-row\.lp-ghost\[data-state='closing'\] \{ animation: none/);
  });
});
