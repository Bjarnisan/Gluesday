/**
 * `virtual:advent-page`: the page a receiver of an advent calendar opens (src/advent/player/main.ts) as TEXT, with the SHA-256
 * of script and style for its Content-Security-Policy. Like mechPlugin.ts.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

const ID = 'virtual:advent-page';

export function adventPage(): Plugin {
  return {
    name: 'gluesday-advent-page',
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    async load(id) {
      if (id !== `\0${ID}`) return null;
      const { build } = await import('vite');
      const root = __dirname;
      const out = await build({
        configFile: false, root, logLevel: 'silent', publicDir: false,
        build: { write: false, target: 'es2022', minify: true, sourcemap: false, lib: { entry: resolve(root, 'src/advent/player/main.ts'), formats: ['iife'], name: 'Advent' } },
      });
      const chunk = (Array.isArray(out) ? out[0] : (out as { output: unknown[] })) as { output: { type: string; code: string; moduleIds?: string[] }[] };
      const main = chunk.output.find((o) => o.type === 'chunk')!;
      for (const file of main.moduleIds ?? []) if (!file.startsWith('\0')) this.addWatchFile(file);
      const css = resolve(root, 'src/advent/player/style.css');
      this.addWatchFile(css);
      const script = `document.documentElement.className='js';\n${main.code.replace(/<\/(script)/gi, '<\\/$1').trim()}`;
      const style = readFileSync(css, 'utf8').replace(/\r?\n/g, '').trim();
      const sha = (s: string) => `sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}`;
      return `export const script = ${JSON.stringify(script)};\nexport const style = ${JSON.stringify(style)};\nexport const scriptHash = ${JSON.stringify(sha(script))};\nexport const styleHash = ${JSON.stringify(sha(style))};\n`;
    },
  };
}
