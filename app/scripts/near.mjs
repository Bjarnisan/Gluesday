/**
 * The tests that belong to a change, and only those: in `app`,
 *   node scripts/near.mjs                       what differs from the last commit
 *   node scripts/near.mjs --since main          what differs from where this branch left main
 *   node scripts/near.mjs src/glue/contact.ts   these files (from app, or from the root)
 *   ... --list   only show them      ... --wide   one step further away      ... --all-output   everything the tests print
 * Prints only what failed, and one line with the totals.
 * Which: tests that were changed; tests that import a changed file, straight or through one other file; the tests of the changed file's
 * own folder that reach it at all; and the tests that search the source text for broken house rules. It is a help while working, not the
 * gate: the whole suite runs before a version.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..'), slash = (p) => p.replace(/\\/g, '/');
const isTest = (f) => /\.test\.tsx?$/.test(f), git = (...a) => execFileSync('git', ['-C', APP, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });

/** Every source file under `src` (paths from app) with what it imports: at once, or only for its types, or later (import()). */
export function graph(app = APP) {
  const files = [];
  const walk = (d) => { for (const e of readdirSync(join(app, d), { withFileTypes: true })) { const p = d + '/' + e.name; if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(e.name)) files.push(p); } };
  walk('src');
  const all = new Set(files), uses = new Map(), rules = [];
  for (const f of files) {
    const t = readFileSync(join(app, f), 'utf8'), out = new Set();
    for (const m of t.matchAll(/(?:^|\n)\s*(?:import|export)\s+(type\s)?(?:[^;'"]*?\sfrom\s+)?['"](\.[^'"]+)['"]|(?:import|vi\.\w+)\(\s*(?:\/\*.*?\*\/\s*)?['"](\.[^'"]+)['"]|new URL\(\s*['"](\.[^'"]+\.tsx?)['"]/g)) {
      if (m[1]) continue;
      const b = posix.join(posix.dirname(f), (m[2] ?? m[3] ?? m[4]).replace(/\?.*$/, '')), hit = [b, b + '.ts', b + '.tsx', b + '/index.ts', b + '/index.tsx'].find((x) => all.has(x));
      if (hit) out.add(hit);
    }
    uses.set(f, out);
    // a test that reads the sources as text holds a rule for all of them
    if (isTest(f) && /import\.meta\.glob[^;]*\?raw|readdirSync/.test(t)) rules.push(f);
  }
  const usedBy = new Map(files.map((f) => [f, []]));
  for (const [f, o] of uses) for (const t of o) usedBy.get(t).push(f);
  return { files, uses, usedBy, rules };
}

/** The tests for these changed files (paths from app). */
export function near(changed, g, { wide = false } = {}) {
  const why = new Map(), put = (t, w) => { if (!why.has(t)) why.set(t, w); };
  for (const c of changed) {
    if (!g.usedBy.has(c)) continue;
    if (isTest(c)) { put(c, 'changed'); continue; }
    const own = c.split('/').slice(0, 2).join('/') + '/', seen = new Set([c]);
    let ring = [c];
    for (let step = 1; ring.length; step++) {
      const next = [];
      for (const f of ring) for (const u of g.usedBy.get(f)) {
        if (seen.has(u)) continue;
        seen.add(u);
        if (isTest(u)) { if (step <= (wide ? 3 : 2)) put(u, step === 1 ? 'imports it' : `${step} steps away`); else if (u.startsWith(own)) put(u, 'same folder'); }
        else next.push(u);
      }
      ring = next;
    }
  }
  if (changed.some((c) => /\.tsx?$/.test(c) && !isTest(c))) for (const r of g.rules) put(r, 'house rule');
  return why;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), flag = (n) => args.includes('--' + n), si = args.indexOf('--since');
  const named = args.filter((a, i) => !a.startsWith('--') && i !== si + 1 - (si < 0 ? args.length + 9 : 0)), root = git('rev-parse', '--show-toplevel').trim();
  let changed;
  if (named.length) changed = named.map((n) => slash(existsSync(join(APP, n)) ? n : relative(APP, join(root, n))));
  else {
    const from = si >= 0 ? git('merge-base', args[si + 1], 'HEAD').trim() : 'HEAD';
    changed = [...git('diff', '--name-only', from).split('\n'), ...git('ls-files', '--others', '--exclude-standard', '--full-name').split('\n')].filter(Boolean).map((f) => slash(relative(APP, join(root, f))));
  }
  changed = [...new Set(changed)].filter((f) => f.startsWith('src/') && existsSync(join(APP, f)) && statSync(join(APP, f)).isFile());
  const tests = near(changed, graph(), { wide: flag('wide') });
  console.log(`${changed.length} changed, ${tests.size} test files`);
  if (flag('list')) for (const [t, w] of tests) console.log(' ', t, `(${w})`);
  else if (tests.size) process.exit(run([...tests.keys()], args.filter((a) => /^--(maxWorkers|testTimeout)=/.test(a)), flag('all-output')));
}

/** Runs them and says what failed; the exit code is that of the tests. */
function run(tests, more, loud) {
  const cmd = ['node_modules/vitest/vitest.mjs', 'run', ...tests, ...(more.some((a) => a.startsWith('--maxW')) ? [] : ['--maxWorkers=4']), ...more];
  if (loud) return spawnSync(process.execPath, cmd, { cwd: APP, stdio: 'inherit' }).status ?? 1;
  const dir = mkdtempSync(join(tmpdir(), 'near-')), out = join(dir, 'r.json'), t0 = Date.now();
  try {
    const r = spawnSync(process.execPath, [...cmd, '--reporter=json', '--outputFile=' + out], { cwd: APP, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (!existsSync(out)) { console.log((r.stderr || r.stdout || 'the tests did not start').slice(-3000)); return r.status || 1; }
    const j = JSON.parse(readFileSync(out, 'utf8')), short = (s) => String(s ?? '').split('\n').slice(0, 3).join(' ').slice(0, 300);
    for (const f of j.testResults) {
      const bad = f.assertionResults.filter((a) => a.status === 'failed'), name = slash(relative(APP, f.name));
      if (f.status !== 'passed' && !bad.length) console.log('FAIL', name, short(f.message));
      for (const a of bad) console.log('FAIL', name, '|', a.fullName, '|', short(a.failureMessages[0]));
    }
    console.log(`${j.numPassedTests} passed, ${j.numFailedTests} failed, ${j.testResults.length} files, ${Math.round((Date.now() - t0) / 1000)} s`);
    return r.status ?? 1;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
