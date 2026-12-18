import { describe, expect, it } from 'vitest';

/**
 * The DEV crash-test code (diag/devCrash.ts and diag/crashProbe.ts) must never reach a production
 * build. Vite turns `import.meta.env.DEV` into `false` there, so a dynamic import behind it is
 * dropped with its module; a static import would pull the module in. This checks the source:
 *   - only devCrash.ts imports crashProbe.ts
 *   - nobody imports devCrash.ts statically
 *   - every dynamic import of devCrash.ts sits behind `import.meta.env.DEV`
 * (The build itself is checked by grepping its output for the probe's identifiers and error text,
 * see the crash-probe check in the requirements ledger.)
 */
const sources = import.meta.glob<string>('../../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

/** A glob key (relative to this folder, src/diag/__tests__) -> 'src/…'. */
function srcPath(key: string): string {
  const parts = ['src', 'diag', '__tests__'];
  for (const seg of key.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

const files = Object.entries(sources)
  .map(([key, text]) => [srcPath(key), text] as const)
  .filter(([path]) => !path.includes('/__tests__/'));

const STATIC_IMPORT = /^\s*(?:import|export)\b[^;]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm;
const DYNAMIC_IMPORT = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
const isDevModule = (spec: string) => /(^|\/)(devCrash|crashProbe)(\.tsx?)?$/.test(spec);
const DEV_GATE = /(^|[^!\w.])import\.meta\.env\.DEV\b/;

function lineAt(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

describe('DEV crash probes stay out of production builds', () => {
  it('scans the app source', () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files.some(([p]) => p.endsWith('/diag/devCrash.ts'))).toBe(true);
    expect(files.some(([p]) => p.endsWith('/diag/crashProbe.ts'))).toBe(true);
  });

  it('only devCrash.ts imports crashProbe.ts, and nothing imports either one statically', () => {
    const bad: string[] = [];
    for (const [path, text] of files) {
      const self = path.endsWith('/diag/devCrash.ts');
      for (const m of text.matchAll(STATIC_IMPORT)) {
        const spec = m[1] ?? m[2] ?? '';
        if (!isDevModule(spec)) continue;
        if (self && /(^|\/)crashProbe(\.tsx?)?$/.test(spec)) continue; // devCrash itself is DEV-only
        bad.push(`${path}:${lineAt(text, m.index ?? 0)} imports ${spec} statically`);
      }
      for (const m of text.matchAll(DYNAMIC_IMPORT)) {
        if (/(^|\/)crashProbe(\.tsx?)?$/.test(m[1]) && !self) bad.push(`${path}:${lineAt(text, m.index ?? 0)} imports crashProbe (only devCrash.ts may)`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('every dynamic import of devCrash.ts is behind import.meta.env.DEV', () => {
    const gated: string[] = [];
    const ungated: string[] = [];
    for (const [path, text] of files) {
      const lines = text.split('\n');
      for (const m of text.matchAll(DYNAMIC_IMPORT)) {
        if (!/(^|\/)devCrash(\.tsx?)?$/.test(m[1])) continue;
        const ln = lineAt(text, m.index ?? 0);
        // the gate is on the same line (a ternary) or opens the block just above (if (import.meta.env.DEV) {)
        const context = lines.slice(Math.max(0, ln - 3), ln).join('\n');
        (DEV_GATE.test(context) ? gated : ungated).push(`${path}:${ln}`);
      }
    }
    expect(ungated).toEqual([]);
    // the two known loaders: the window hooks (install.ts) and the probes the app mounts (App.tsx)
    expect(gated.some((g) => g.startsWith('src/diag/install.ts:'))).toBe(true);
    expect(gated.some((g) => g.startsWith('src/ui/App.tsx:'))).toBe(true);
  });

  it("devCrash's default export is the probe App.tsx mounts", async () => {
    const dev = await import('../devCrash');
    const probe = await import('../crashProbe');
    expect(dev.default).toBe(probe.CrashProbe);
  });
});
