/** Serves the code of now, or of another commit, to a browser page that makes cards and scenes (page.ts). */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { dress } from '../zoom/cards.mjs';

export const APP = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/**
 * The code of other commits is kept here. Not under node_modules: files from there are served under a second name (?v=...), and what a dress of a card
 * loads by its plain name was then another copy of the module. The crumpled card had its creases in that copy, and was compared, and timed, flat.
 */
const KEPT = join(tmpdir(), 'gluesday-samescene'), git = (...a) => execFileSync('git', ['-C', APP, ...a], { encoding: 'utf8' }).trim();
export const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };

/** The app folder of a commit, with the packages and the page of now. */
export function treeOf(ref) {
  const sha = git('rev-parse', '--short', ref + '^{commit}'), to = join(KEPT, sha), app = join(to, 'app');
  if (!existsSync(join(app, 'src'))) {
    rmSync(to, { recursive: true, force: true });
    mkdirSync(to, { recursive: true });
    execFileSync('git', ['-C', join(APP, '..'), 'archive', '--format=tar', '-o', join(to, 'tree.tar'), sha, 'app']);
    execFileSync('tar', ['-xf', 'tree.tar'], { cwd: to });
    rmSync(join(to, 'tree.tar'));
    symlinkSync(join(APP, 'node_modules'), join(to, 'node_modules'), 'junction');
  }
  cpSync(join(APP, 'tests', 'samescene'), join(app, 'tests', 'samescene'), { recursive: true });
  return { app, sha };
}

/** Serves the app in this folder; page() opens a page of it, ready to make cards. */
export async function serve(app, browser, port) {
  const server = await createServer({ root: app, configFile: join(app, 'vite.config.ts'), logLevel: 'error', cacheDir: join(KEPT, 'cache-' + port), server: { port, strictPort: true, host: '127.0.0.1', hmr: false, watch: null, fs: { strict: false } } });
  await server.listen();
  return {
    close: () => server.close(),
    async page() {
      const page = await (await browser.newContext()).newPage();
      page.setDefaultTimeout(1800000);
      page.on('pageerror', (e) => console.log('page:', e.message.slice(0, 300)));
      await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
      await page.goto(`http://127.0.0.1:${port}/tests/samescene/page.html`);
      await page.waitForFunction(() => window.K, null, { timeout: 120000 });
      return page;
    },
  };
}

export const browserOf = () => { const exe = arg('browser'); return chromium.launch({ headless: true, ...(exe ? { executablePath: exe } : { channel: 'msedge' }) }); };

const SAMPLES = '/src/project/__tests__/samples/';
/** The cards: how each is made, and which piece of it is moved. */
export const CARDS = {
  'every kind': { make: (p) => p.evaluate(() => K.everyKind()), move: 'star' },
  'old: every kind': { file: '1.0.0-every-kind' },
  'old: burnt + crumpled + folded': { file: '1.0.0-burnt-crumpled-folded' },
  'old: gold': { file: 'gold-v1' },
  'old: holes': { file: 'holes-v2' },
  'old: sewn': { file: 'sew-v2' },
  craft: { dress: [], craft: true, move: 'x-heart' },
  'hot glue + craft + crumpled': { dress: ['hot', 'creased'], craft: true, move: 'x-heart' },
  torn: { dress: ['torn', 'strips'] },
  sheer: { dress: ['sheer', 'tape'] },
  over: { dress: ['over'], move: 'u2' },
  strands: { dress: ['strands'], move: 'p1' },
  heart: { dress: ['strands'], shape: 'heart', move: 'p1' },
  packed: { dress: ['packed'], move: 'q52', large: true },
};

/** Makes a card on the page. */
export async function makeCard(page, name) {
  const c = CARDS[name];
  if (c.make) return c.make(page);
  if (c.file) return page.evaluate((u) => K.open(u), `${SAMPLES}${c.file}.gluesday`);
  await page.evaluate(() => K.start());
  // (the pieces that the dresses expect of the demo card)
  await page.evaluate((u) => K.open(u), `${SAMPLES}1.0.0-demo.gluesday`);
  await page.evaluate(() => K.seeded(11));
  for (const d of c.dress) await page.evaluate(dress, d);
  if (c.shape) await page.evaluate((id) => window.__store.getState().updateProject((d) => { d.background.shape = { v: 1, kind: id }; }), c.shape);
  await page.evaluate(() => K.seeded(null));
  if (c.craft) await page.evaluate(() => K.craft());
  await page.evaluate(() => K.made());
}
