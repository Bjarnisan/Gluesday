/**
 * Plain words (owner rule): the edge shadow is called "Edge shadow" everywhere the maker can read it. A source scan: no
 * "occlusion" and no "AO" as a word in the UI or the model (identifiers such as `edgeOcclusion` are code, not words), and no
 * reference to the removed capture slider.
 */
import { describe, expect, it } from 'vitest';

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

/** A source text with its comments blanked (newlines kept, so line numbers stay right). */
const blankComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1');

function walk(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      if (!/^(__tests__|dev|node_modules)$/.test(e.name)) walk(p, acc);
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) acc.push(p);
  }
  return acc;
}

describe('plain words: Edge shadow, never occlusion or AO', () => {
  const files = [...walk(`${SRC}/ui`), ...walk(`${SRC}/model`)];

  it('the scan sees the sources', () => {
    expect(files.length).toBeGreaterThan(60);
  });

  it('no standalone "occlusion" or "AO" in the UI or the model (identifiers like edgeOcclusion are fine)', () => {
    const bad: string[] = [];
    for (const f of files) {
      const lines = blankComments(fs.readFileSync(f, 'utf8')).split('\n');
      lines.forEach((l, i) => {
        if (/(?<![A-Za-z])(occlusion|AO)(?![A-Za-z])/i.test(l)) bad.push(`${f.slice(SRC.length + 1)}:${i + 1}  ${l.trim().slice(0, 100)}`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('the scan itself: it flags words, not identifiers', () => {
    const flag = (l: string) => /(?<![A-Za-z])(occlusion|AO)(?![A-Za-z])/i.test(l);
    expect(flag("label: 'Ambient occlusion'")).toBe(true);
    expect(flag('hint="Soft AO where pieces meet"')).toBe(true);
    expect(flag("'render.occlusion'")).toBe(true);
    expect(flag('const e = F.edgeOcclusion ?? 1;')).toBe(false);
    expect(flag('label="Edge shadow"')).toBe(false);
  });

  it('the old capture slider is gone from the capture UI table', () => {
    const text = fs.readFileSync(`${SRC}/ui/panels/scene/captureUi.ts`, 'utf8');
    expect(text).not.toContain('Ambient occlusion');
    expect(text).not.toContain("'occlusion'");
    expect(fs.readFileSync(`${SRC}/ui/kit/thumbFx.ts`, 'utf8')).not.toMatch(/\bocclusion:/);
  });
});
