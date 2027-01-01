import { defineConfig, mergeConfig } from 'vitest/config';
import app from './vite.config.ts';

// The tests: the program's own settings, and what every test file loads first.
export default defineConfig((env) =>
  mergeConfig(app(env), {
    test: {
      setupFiles: ['./src/util/__tests__/sameNumbers.ts'],
    },
  }),
);
