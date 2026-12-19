/**
 * Plain words (owner rule): the edge fibres are called "Edge fibres" everywhere the maker can read it. A source scan of the UI and
 * the model: no fibril, "hair field", capsule, tuft-zone or micro-roughness jargon in any user-visible string (identifiers such as
 * `edgeFibres` and comments are code, not words).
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

const JARGON = /fibril|hair[- ]?field|hairfield|\bcapsules?\b|tuft[- ]?zones?|micro-?roughness|rim roughness/i;

describe('plain words: Edge fibres, never fibril or hair-field jargon', () => {
  const files = [...walk(`${SRC}/ui`), ...walk(`${SRC}/model`)];

  it('the scan sees the sources', () => {
    expect(files.length).toBeGreaterThan(60);
  });

  it('no jargon in the UI or the model (comments and identifiers aside)', () => {
    const bad: string[] = [];
    for (const f of files) {
      blankComments(fs.readFileSync(f, 'utf8')).split('\n').forEach((l, i) => {
        if (JARGON.test(l)) bad.push(`${f.slice(SRC.length + 1)}:${i + 1}  ${l.trim().slice(0, 100)}`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('the scan itself: it flags words, not identifiers', () => {
    expect(JARGON.test("label: 'Fibril field'")).toBe(true);
    expect(JARGON.test('hint="A hair field along every edge"')).toBe(true);
    expect(JARGON.test('hint="Tuft zones"')).toBe(true);
    expect(JARGON.test('const e = F.edgeFibres ?? 1;')).toBe(false);
    expect(JARGON.test('label="Edge fibres"')).toBe(false);
  });

  it('the setting says "Edge fibres" in its label, hint and value words', () => {
    const panel = fs.readFileSync(`${SRC}/ui/panels/scene/ScenePanel.tsx`, 'utf8');
    expect(panel).toContain('label="Edge fibres"');
    expect(panel).toContain('Loose paper fibres along cut and torn edges (0 = clean edges, 1 = like real paper)');
    const mod = fs.readFileSync(`${SRC}/render/edgeFibres.ts`, 'utf8');
    for (const w of ['none', 'faint', 'natural', 'fuzzy']) expect(mod).toContain(`'${w}'`);
  });
});
