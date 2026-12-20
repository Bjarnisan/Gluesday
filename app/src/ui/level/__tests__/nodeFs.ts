/**
 * Tiny test helper: read source files from disk without @types/node (the app tsconfig is browser-only), the same way
 * model/__tests__/cutSkillReads.test.ts does. Paths are relative to src/.
 */
interface Dirent {
  name: string;
  isDirectory(): boolean;
}
interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
  readdirSync(p: string, o: { withFileTypes: true }): Dirent[];
}

const nodeFs = async (): Promise<NodeFs> => (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
/** Absolute path of src/ (vitest runs from app/ or from app/src). */
export const SRC = cwd.endsWith('/src') ? cwd : cwd + '/src';

/** A source file's text; `rel` is relative to src/ (e.g. 'ui/level/level.css'). */
export async function readSrc(rel: string): Promise<string> {
  return (await nodeFs()).readFileSync(`${SRC}/${rel}`, 'utf8');
}

/** The .ts / .tsx files directly in a folder of src/ (not tests), as [relative path, text]. */
export async function readFolder(rel: string): Promise<[string, string][]> {
  const fs = await nodeFs();
  const out: [string, string][] = [];
  for (const e of fs.readdirSync(`${SRC}/${rel}`, { withFileTypes: true })) {
    if (!e.isDirectory() && /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push([`${rel}/${e.name}`, fs.readFileSync(`${SRC}/${rel}/${e.name}`, 'utf8')]);
  }
  return out;
}

/** Every .ts / .tsx / .css file under a folder of src/ ('' = all of src/), recursively, as [relative path, text]. */
export async function walkSrc(rel: string): Promise<[string, string][]> {
  const fs = await nodeFs();
  const out: [string, string][] = [];
  const go = (dir: string): void => {
    for (const e of fs.readdirSync(`${SRC}/${dir}`, { withFileTypes: true })) {
      const p = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) go(p);
      else if (/\.(tsx?|css)$/.test(e.name)) out.push([p, fs.readFileSync(`${SRC}/${p}`, 'utf8')]);
    }
  };
  go(rel);
  return out;
}