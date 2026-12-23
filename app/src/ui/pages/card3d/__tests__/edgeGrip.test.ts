/**
 * The grip along the free edge of the front (CardViewControl.tsx EdgeGrip): a hand finds it, an eye does not. Drawn at rest it lay as
 * a pale yellow band half on the paper, half on the table, and looked like a fault of the card in every picture of the view.
 * Read as source text, as kit/exit.test.ts reads its CSS.
 */
import { describe, expect, it } from 'vitest';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const SRC = cwd.endsWith('/src') ? cwd : cwd + '/src';
const css = fs.readFileSync(`${SRC}/ui/pages/card3d/card3d.css`, 'utf8');
const tsx = fs.readFileSync(`${SRC}/ui/pages/card3d/CardViewControl.tsx`, 'utf8');

const rule = (selector: string): string => {
  const at = css.search(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[,{]`));
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(css.indexOf('{', at), css.indexOf('}', at));
};
/** The alpha of a rule's stroke: 0 for none or transparent. */
const strokeAlpha = (body: string): number => {
  const m = /stroke:\s*([^;]+);/.exec(body);
  if (!m || /^(none|transparent)$/.test(m[1].trim())) return 0;
  const a = /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(m[1]);
  return a ? Number(a[1]) : 1;
};

describe('the grip along the edge of a folded card', () => {
  it('shows nothing at rest', () => {
    expect(strokeAlpha(rule('.card3d-grip polyline'))).toBe(0);
  });
  it('still takes hold of the pointer along its whole width', () => {
    const body = rule('.card3d-grip polyline');
    expect(body).toMatch(/pointer-events:\s*stroke/);
    expect(Number(/stroke-width:\s*([\d.]+)/.exec(body)?.[1])).toBeGreaterThanOrEqual(20);
  });
  it('shows itself under the pointer, while a finger holds it (nothing hovers on a touch screen) and when the keyboard is on it', () => {
    for (const s of ['.card3d-grip polyline:hover', '.card3d-grip polyline.held', '.card3d-grip polyline:focus-visible']) expect(strokeAlpha(rule(s)), s).toBeGreaterThan(0.3);
    expect(tsx).toMatch(/className=\{holding \? 'held'/);
    expect(tsx).toMatch(/setHolding\(true\)/);
  });
  it('can be reached and turned with the keyboard', () => {
    expect(tsx).toMatch(/tabIndex=\{points \? 0 : -1\}/);
    expect(tsx).toMatch(/role="slider"/);
    expect(tsx).toMatch(/onKeyDown=/);
    expect(tsx).not.toMatch(/className="card3d-grip" aria-hidden/);
  });
});
