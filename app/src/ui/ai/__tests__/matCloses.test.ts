/** Closing the cutting mat with something selected is asked while the sheet is still there (UI-130). */
import { describe, expect, it } from 'vitest';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
}
const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const read = (p: string): string => fs.readFileSync(`${cwd.endsWith('/src') ? cwd : cwd + '/src'}/ui/${p}`, 'utf8').replace(/\r/g, '');

describe('closing the mat with something selected', () => {
  it('Escape, the cross and a click beside it go through the same question as Cancel, before the sheet leaves', () => {
    expect(read('ai/CuttingMat.tsx')).toMatch(/<Dialog [^>]*onClose=\{closeDialog\} mayClose=\{mayClose\}/);
    // (after that the sheet is out of sight and takes no clicks)
    expect(read('kit/index.tsx')).toMatch(/if \(removed \|\| props\.mayClose\?\.\(\) === false\) return;\s*props\.onCloseStart\?\.\(\);\s*setOpen\(false\);/);
  });
});
