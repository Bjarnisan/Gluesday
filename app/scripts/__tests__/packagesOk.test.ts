import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/** packages-ok.mjs against a made-up app: a lock file and the packages that are installed. -> its exit code. */
const dirs: string[] = [];
function ok(lock: Record<string, object>, installed: Record<string, string>): number {
  const app = mkdtempSync(join(tmpdir(), 'gluesday-packages-'));
  dirs.push(app);
  writeFileSync(join(app, 'package-lock.json'), JSON.stringify({ packages: { '': {}, ...lock } }));
  for (const [path, version] of Object.entries(installed)) {
    mkdirSync(join(app, path), { recursive: true });
    writeFileSync(join(app, path, 'package.json'), JSON.stringify({ version }));
  }
  try {
    execFileSync(process.execPath, [join(__dirname, '../packages-ok.mjs'), app], { stdio: 'pipe' });
    return 0;
  } catch (e) {
    return (e as { status: number }).status;
  }
}
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const other = process.arch === 'arm64' ? 'x64' : 'arm64';
const base = { 'node_modules/tool': { version: '1.0.0' } };

describe('packages-ok.mjs', () => {
  it('all there: no npm ci', () => {
    expect(ok(base, { 'node_modules/tool': '1.0.0' })).toBe(0);
  });
  it('another version: npm ci', () => {
    expect(ok(base, { 'node_modules/tool': '0.9.0' })).toBe(1);
  });
  it("the optional part for another computer may be missing", () => {
    expect(ok({ ...base, 'node_modules/@x/binding': { version: '1.0.0', optional: true, os: [process.platform], cpu: [other] } }, { 'node_modules/tool': '1.0.0' })).toBe(0);
  });
  it("the optional part for this Node's computer may not: npm ci (node_modules installed by a Node of another kind)", () => {
    expect(ok({ ...base, 'node_modules/@x/binding': { version: '1.0.0', optional: true, os: [process.platform], cpu: [process.arch] } }, { 'node_modules/tool': '1.0.0' })).toBe(1);
  });
});
