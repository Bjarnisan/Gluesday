/**
 * `virtual:mech-page`: the page a receiver of a moving card opens (src/mech/send/main.ts), bundled into one script and one style
 * sheet as TEXT, with their SHA-256 for the page's Content-Security-Policy. The app writes them into the saved file
 * (src/mech/send/page.ts). Only built when something imports it, and imported only when such a file is made.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

const ID = 'virtual:mech-page';

export function mechPage(): Plugin {
  return {
    name: 'gluesday-mech-page',
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    async load(id) {
      if (id !== `\0${ID}`) return null;
      const { build } = await import('vite');
      const root = __dirname;
      const out = await build({
        configFile: false, root, logLevel: 'silent', publicDir: false,
        build: { write: false, target: 'es2022', minify: true, sourcemap: false, lib: { entry: resolve(root, 'src/mech/send/main.ts'), formats: ['iife'], name: 'MovingCard' } },
      });
      const chunk = (Array.isArray(out) ? out[0] : (out as { output: unknown[] })) as { output: { type: string; code: string; moduleIds?: string[] }[] };
      const main = chunk.output.find((o) => o.type === 'chunk')!;
      // (dev server: edits to the page are picked up)
      for (const file of main.moduleIds ?? []) if (!file.startsWith('\0')) this.addWatchFile(file);
      const css = resolve(root, 'src/mech/send/style.css');
      this.addWatchFile(css);
      // (the first words mark that scripts run: the page hides its plain picture)
      const script = `document.documentElement.className='js';\n${main.code.replace(/<\/(script)/gi, '<\\/$1').trim()}`;
      const style = readFileSync(css, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r?\n/g, '').trim();
      const sha = (s: string) => `sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}`;
      return `export const script = ${JSON.stringify(script)};\nexport const style = ${JSON.stringify(style)};\nexport const scriptHash = ${JSON.stringify(sha(script))};\nexport const styleHash = ${JSON.stringify(sha(style))};\n`;
    },
  };
}
