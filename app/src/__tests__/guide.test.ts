/** The guide for whoever works in the code (AGENTS.md): short, names only what is there, and leaves no folder out. */
import { describe, expect, it } from 'vitest';

// (node:fs without @types/node: the app tsconfig is browser-only)
interface Fs { existsSync(p: string): boolean; readFileSync(p: string, e: 'utf8'): string; readdirSync(p: string, o: { withFileTypes: true }): { name: string; isDirectory(): boolean }[] }
const fsName = 'node:fs';
const { existsSync, readdirSync, readFileSync } = (await import(/* @vite-ignore */ fsName)) as Fs;

/** The tests run in `app`. */
const at = (...p: string[]) => ['..', ...p].join('/');
const text = readFileSync(at('AGENTS.md'), 'utf8');
/** Every `a/b` or `name` between backticks that is meant as a place. */
const ticks = [...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);

describe('AGENTS.md', () => {
  it('names no file or folder that is gone', () => {
    const places = ticks.filter((t) => /^[\w.-]+(\/[\w.-]+)+$/.test(t));
    expect(places.length).toBeGreaterThan(60);
    const gone = places.filter((p) => !existsSync(at(p)) && !existsSync(at('app/src', p)));
    expect(gone).toEqual([]);
  });

  it('names every folder of app/src', () => {
    const list = text.slice(text.indexOf('## Folders'), text.indexOf('## Adding'));
    const folders = readdirSync(at('app/src'), { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== '__tests__').map((e) => e.name);
    const left = folders.filter((f) => !new RegExp('`' + f + '[`/]').test(list));
    expect(left).toEqual([]);
  });

  it('stays short, and CLAUDE.md only points to it', () => {
    expect(text.split('\n').length).toBeLessThanOrEqual(120);
    expect(readFileSync(at('CLAUDE.md'), 'utf8').trim()).toBe('@AGENTS.md');
  });
});

describe('the documents in parts', () => {
  const files = (dir: string) => readdirSync(at('docs', dir), { withFileTypes: true }).map((e) => e.name).filter((n) => n.endsWith('.md'));

  it('gives no requirement the number of another one', () => {
    const seen = new Map<string, string>(), twice: string[] = [];
    for (const f of files('requirements').filter((n) => /^[A-Z]+-/.test(n)))
      for (const m of readFileSync(at('docs/requirements', f), 'utf8').matchAll(/^\*\*([A-Z]{2,3}-\d+) /gm)) {
        if (seen.has(m[1])) twice.push(`${m[1]} in ${seen.get(m[1])} and ${f}`);
        seen.set(m[1], f);
      }
    expect(seen.size).toBeGreaterThan(1400);
    expect(twice).toEqual([]);
  });

  it('links only to files that are there', () => {
    const bad: string[] = [];
    for (const [dir, name] of [...['REQUIREMENTS.md', 'ARCHITECTURE.md'].map((n) => ['', n]), ...['requirements', 'architecture'].flatMap((d) => files(d).map((n) => [d, n]))])
      for (const m of readFileSync(at('docs', dir, name), 'utf8').matchAll(/\]\((?!https?:|mailto:|#)([^)#\s]+)[^)\s]*\)/g)) if (!existsSync(at('docs', dir, m[1]))) bad.push(`${dir}/${name}: ${m[1]}`);
    expect(bad).toEqual([]);
  });
});
