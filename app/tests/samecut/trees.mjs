/** The program of now and of another commit, each as one file that Node or a browser can load. */
import { rolldown } from 'rolldown';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = join(dirname(fileURLToPath(import.meta.url)), '..', '..'), HERE = join(APP, 'tests', 'samecut');
const KEPT = join(APP, 'node_modules', '.samecut');
const git = (...a) => execFileSync('git', ['-C', APP, ...a], { encoding: 'utf8' }).trim();

/** The app folder of a commit, laid out under node_modules (so that it finds the same packages), with the pieces of now. */
export function treeOf(ref) {
  const sha = git('rev-parse', '--short', ref + '^{commit}'), to = join(KEPT, sha), app = join(to, 'app');
  if (!existsSync(join(app, 'src'))) {
    rmSync(to, { recursive: true, force: true });
    mkdirSync(to, { recursive: true });
    execFileSync('git', ['-C', join(APP, '..'), 'archive', '--format=tar', '-o', join(to, 'tree.tar'), sha, 'app/src']);
    execFileSync('tar', ['-xf', 'tree.tar'], { cwd: to });
  }
  cpSync(HERE, join(app, 'tests', 'samecut'), { recursive: true });
  return { app, sha };
}

/** One file of `entry` (from the app folder): pictures, styles and texts of other files are left out, only their names stay. */
export async function bundle(app, entry, out, platform = 'node') {
  const named = (id) => ({ id: '\0name:' + id });
  const b = await rolldown({
    input: join(app, entry), cwd: app, platform, external: [/^node:/], logLevel: 'silent', resolve: { extensions: ['.ts', '.tsx', '.js', '.mjs', '.json'] },
    plugins: [{
      name: 'names',
      resolveId: (id) => { const m = /^(.*)\?(?:raw|url|worker)/.exec(id); return m ? named(m[1]) : /\.css$/.test(id) ? named('css') : null; },
      load: (id) => (id.startsWith('\0name:') ? 'export default ' + JSON.stringify(id.slice(6)) : null),
      transform: (c) => (/import\.meta\.(?:glob|env)/.test(c) ? c.replace(/import\.meta\.glob(?:<[^>]*>)?\([^;]*?\)/g, '({})').replace(/import\.meta\.env/g, '({DEV:false,PROD:true,MODE:"production",BASE_URL:"/"})') : null),
    }],
  });
  mkdirSync(KEPT, { recursive: true });
  const file = join(KEPT, out);
  await b.write({ file, format: 'esm', codeSplitting: false });
  return file;
}
