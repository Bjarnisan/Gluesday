import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { craftCursorCss } from './src/ui/craft/cursorWords.ts';
import { envelopePlayer } from './envelopePlugin.ts';
import { mechPage } from './mechPlugin.ts';
import { adventPage } from './adventPlugin.ts';
import { shaderTexts } from './glslPlugin.ts';
import { START_FILES, startAhead } from './firstPlugin.ts';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

/** Short git hash of HEAD, or 'unknown' (git is not always on PATH: the repo's portable git is tried too). */
function gitHash(): string {
  const candidates = ['git', resolve(__dirname, '..', 'tools', 'git', 'cmd', 'git.exe')];
  for (const cmd of candidates) {
    try {
      if (cmd !== 'git' && !existsSync(cmd)) continue;
      const out = execFileSync(cmd, ['rev-parse', '--short', 'HEAD'], { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'], timeout: 4000, windowsHide: true }).toString().trim();
      if (/^[0-9a-f]{4,40}$/i.test(out)) return out;
    } catch {
      /* try the next one */
    }
  }
  return 'unknown';
}

/** Build id for the frontend log (diag/buildInfo.ts). Never fails the build. */
function buildInfo(): { version: string; time: string; git: string } {
  let version = 'unknown';
  let time = 'unknown';
  let git = 'unknown';
  try {
    version = String(JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')).version ?? 'unknown');
  } catch {
    /* keep 'unknown' */
  }
  try {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    time = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  } catch {
    /* keep 'unknown' */
  }
  try {
    git = gitHash();
  } catch {
    /* keep 'unknown' */
  }
  return { version, time, git };
}

// (the port the backend itself reads: backend/ai/config.py)
const BACKEND = `http://127.0.0.1:${/^\d{1,5}$/.test(process.env.CCC_PORT ?? '') ? Number(process.env.CCC_PORT) : 8765}`;

// Dev: `npm run dev` serves the app on http://localhost:5173 and proxies /api to the
// Python AI/project backend on 127.0.0.1:8765. Production: `npm run build` emits dist/,
// which the backend serves directly.
export default defineConfig(({ mode }) => ({
  plugins: [shaderTexts(), react(), craftCursorCss(), envelopePlayer(), mechPage(), adventPage(), startAhead()],
  define: {
    __GLUESDAY_BUILD__: JSON.stringify(buildInfo()),
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      // The backend takes requests from its own page only (backend/guard.py). This proxy speaks for the page it serves
      // itself, and only for that one: a request with any other Origin goes on unchanged, and is refused there.
      '/api': {
        target: BACKEND,
        changeOrigin: false,
        configure: (proxy) => {
          proxy.on('proxyReq', (out, req) => {
            if (req.headers.origin === `http://${req.headers.host}`) out.setHeader('origin', BACKEND);
          });
        },
      },
    },
  },
  build: {
    target: 'es2022',
    modulePreload: { polyfill: false }, // (every browser with es2022 and WebGL2 knows it, and the stand-in would run at each start)
    sourcemap: true,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      output: { codeSplitting: START_FILES },
      // the test pages belong to the test build only (`npm run build:test`, src/testSwitches.ts)
      input: {
        main: resolve(__dirname, 'index.html'),
        ...(mode === 'testbuild' ? { harness: resolve(__dirname, 'harness.html') } : {}),
      },
    },
  },
  worker: { format: 'es' },
}));
