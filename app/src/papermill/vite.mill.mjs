// EXPERIMENT (paper mill): an own Vite config, so that no cache is written through the node_modules junction.
// Run from app/: node node_modules/vite/bin/vite.js --config src/papermill/vite.mill.mjs --configLoader native
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  root: app,
  cacheDir: app + '.cache-papermill',
  plugins: [react()],
  define: { __GLUESDAY_BUILD__: JSON.stringify({ version: 'mill', time: 'unknown', git: 'unknown' }) },
  server: { port: 5291, strictPort: true, hmr: false },
  test: { include: ['src/papermill/__tests__/*.test.ts'], environment: 'node', pool: 'threads', maxWorkers: 1, fileParallelism: false },
});
