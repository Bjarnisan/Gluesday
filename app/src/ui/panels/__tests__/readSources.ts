/**
 * Reads source files for the tests that guard a rule over them (no blur, theme colours only, every group control has a level).
 * node:fs without @types/node (the app tsconfig is browser-only), as in src/__tests__/legacyFinishReads.test.ts.
 */
interface Dirent {
  name: string;
  isDirectory(): boolean;
}
interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
  readdirSync(p: string, o: { withFileTypes: true }): Dirent[];
}

const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
/** The app's `src` folder, whether vitest runs from `app` or from `app/src`. */
export const SRC = cwd.endsWith('/src') ? cwd : cwd + '/src';

async function nodeFs(): Promise<NodeFs> {
  return (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
}

/** One file under `src`, e.g. `ui/panels/layersTree.css`. */
export async function readSrc(rel: string): Promise<string> {
  return (await nodeFs()).readFileSync(`${SRC}/${rel}`, 'utf8');
}

/** Every `.ts` / `.tsx` file under a folder of `src` that is not a test or in a `__tests__` folder: [path relative to src, text]. */
export async function readSources(dir: string): Promise<{ file: string; text: string }[]> {
  const fs = await nodeFs();
  const out: { file: string; text: string }[] = [];
  const walk = (rel: string) => {
    for (const e of fs.readdirSync(`${SRC}/${rel}`, { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name !== '__tests__' && e.name !== 'node_modules') walk(r);
      } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
        out.push({ file: r, text: fs.readFileSync(`${SRC}/${r}`, 'utf8') });
      }
    }
  };
  walk(dir);
  return out;
}
