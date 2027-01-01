/**
 * The cutting mat and its neighbours (the picture maker, the pictures tab) draw every control with the kit's papers (UI-01, 03, 04), and
 * the mat asks before it throws a selection away while it can still be seen. The walk in a browser is tests/ui/matcontrols.mjs.
 */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PrintButton, ProgressStrip, SwatchButton } from '../../kit';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const UI = (cwd.endsWith('/src') ? cwd : cwd + '/src') + '/ui';
const read = (p: string): string => fs.readFileSync(`${UI}/${p}`, 'utf8');
const FILES = ['ai/CuttingMat.tsx', 'ai/mat/KeptPieces.tsx', 'ai/GenerateDialog.tsx', 'ai/AssetsPanel.tsx'];

describe('controls of the cutting mat are the kit\'s', () => {
  it.each(FILES)('%s has no plain browser control of its own', (f) => {
    expect(read(f)).not.toMatch(/<(button|input|select|textarea|progress|a)[\s>]/);
    expect(read(f)).not.toMatch(/>\s*×\s*</);
  });
  it('and its sheet says nothing of what the kit\'s papers do in a state: under the pointer, pressed, with the keyboard', () => {
    const css = read('ai/ai.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css.match(/[^{}]*:(hover|active|focus|focus-visible)[^{}]*\{/g) ?? []).toEqual([]);
  });
  it('a paint sample says its name and whether it is on', () => {
    const h = renderToStaticMarkup(<SwatchButton paint="#248cff" label="Tint the selection blue" active onClick={() => {}} />);
    expect(h).toMatch(/class="pk-color-btn /);
    expect(h).toContain('aria-label="Tint the selection blue"');
    expect(h).toContain('title="Tint the selection blue"');
    expect(h).toContain('aria-pressed="true"');
  });
  it('a print passes on what a button needs, and says it is picked only where something can be picked', () => {
    const one = renderToStaticMarkup(<PrintButton title="Cut out the cat" data-piece={3} aria-describedby="x" disabled>cat</PrintButton>);
    for (const s of ['type="button"', 'title="Cut out the cat"', 'data-piece="3"', 'aria-describedby="x"', 'disabled=""', 'pk-print']) expect(one).toContain(s);
    expect(one).not.toContain('aria-pressed');
    expect(renderToStaticMarkup(<PrintButton active={false}>1</PrintButton>)).toContain('aria-pressed="false"');
    expect(renderToStaticMarkup(<PrintButton active>1</PrintButton>)).toMatch(/is-active[^>]*>1/);
  });
  it('a strip of progress can be read aloud and stays between nothing and all', () => {
    expect(renderToStaticMarkup(<ProgressStrip value={0.4} label="Making the picture" />)).toMatch(/role="progressbar" aria-label="Making the picture"[^>]*aria-valuenow="40"/);
    expect(renderToStaticMarkup(<ProgressStrip value={7} label="x" />)).toContain('aria-valuenow="100"');
  });
});

describe('closing the mat with something selected', () => {
  it('is asked while the sheet stays: Escape, the cross and a click beside it go through the same question as Cancel', () => {
    const mat = read('ai/CuttingMat.tsx'), kit = read('kit/index.tsx');
    expect(mat).toMatch(/<Dialog [^>]*onClose=\{closeDialog\} mayClose=\{mayClose\}/);
    // (the kit asks before the sheet starts to leave; after that it is out of sight and takes no clicks)
    expect(kit).toMatch(/if \(removed \|\| props\.mayClose\?\.\(\) === false\) return;\s*props\.onCloseStart\?\.\(\);\s*setOpen\(false\);/);
  });
});
