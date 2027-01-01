/** The program built as for use, but with the handles for tests and its files under their own names, and served (stops.mjs, listroll.mjs). */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function built() {
  const { build, loadConfigFromFile, preview } = await import('vite');
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), outDir = mkdtempSync(join(tmpdir(), 'gluesday-built-')), env = { command: 'build', mode: 'production' };
  process.on('exit', () => rmSync(outDir, { recursive: true, force: true }));
  const { config } = await loadConfigFromFile(env, join(root, 'vite.config.ts'), root);
  const handles = {
    name: 'handles',
    transform: (code, id) => (id.endsWith('/src/main.tsx') ? `${code}\nvoid Promise.all([import('/src/project/__tests__/workedCard.ts'), import('/src/ui/pages/pageOps.ts')]).then(([card, pages]) => (window.__stopsParts = { card, pages }));\n` : undefined),
  };
  await build({ ...config, configFile: false, root, logLevel: 'error', plugins: [...config.plugins, handles], define: { ...config.define, 'import.meta.env.DEV': 'true' }, build: { ...config.build, outDir, emptyOutDir: true, minify: false, rollupOptions: { ...config.build?.rollupOptions, output: { preserveModules: true, preserveModulesRoot: root } } } });
  const server = await preview({ configFile: false, root, logLevel: 'error', build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
  return { base: server.resolvedUrls.local[0], end: () => server.close() };
}
