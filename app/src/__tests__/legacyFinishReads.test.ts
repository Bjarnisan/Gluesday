/**
 * [A0] Capture modes: nothing outside the capture model reads or writes the LEGACY finish fields directly
 * (finish.mode / vignette / grain / showSurface). They are the legacy mirror of the capture block: readers go
 * through model/capture (resolveCapture, legacyMode, finishPassFields) and model/captureLayout (captureShowsTable),
 * writers through withCapture / withWhiteBalance / legacyCameraEdit / captureFinish.
 * Exempt: the capture model itself, the file migration (project/zip.ts), the harness's legacy `finish=` param
 * mapping (harness/scenes/render.ts) and tests. Comment lines are skipped.
 */
import { describe, expect, it } from 'vitest';

// node:fs without @types/node (the app tsconfig is browser-only)
interface Dirent {
  name: string;
  isDirectory(): boolean;
}
interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
  readdirSync(p: string, o: { withFileTypes: true }): Dirent[];
}

const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const SRC = cwd.endsWith('/src') ? cwd : cwd + '/src';

const PATTERN = /finish\??\.(mode|vignette|grain|showSurface)\b/;
const EXEMPT = [/^model\/capture[^/]*\.ts$/, /^model\/captureLayout\.ts$/, /^project\/zip\.ts$/, /^harness\/scenes\/render\.ts$/, /(^|\/)__tests__\//, /\.test\.tsx?$/];

function files(fs: NodeFs, dir: string, rel = ''): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...files(fs, `${dir}/${e.name}`, r));
    else if (/\.tsx?$/.test(e.name)) out.push(r);
  }
  return out;
}

const isComment = (line: string): boolean => {
  const t = line.trim();
  return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*');
};

describe('legacy finish fields', () => {
  it('are read and written only through the capture model', async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
    const all = files(fs, SRC);
    expect(all.length).toBeGreaterThan(50); // the walk found the sources
    const hits: string[] = [];
    for (const f of all) {
      if (EXEMPT.some((re) => re.test(f))) continue;
      fs.readFileSync(`${SRC}/${f}`, 'utf8')
        .split(/\r?\n/)
        .forEach((line, i) => {
          if (!isComment(line) && PATTERN.test(line)) hits.push(`src/${f}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(hits).toEqual([]);
  });

  it('the scan finds a direct read (self-check)', () => {
    expect(PATTERN.test('const m = project.finish.mode;')).toBe(true);
    expect(PATTERN.test('if (p.finish?.showSurface) x();')).toBe(true);
    expect(PATTERN.test('const k = finishSceneKey(project.finish);')).toBe(false);
    expect(isComment(' * finish.mode is the mirror')).toBe(true);
  });
});
