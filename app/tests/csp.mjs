#!/usr/bin/env node
/**
 * The built app against its own Content-Security-Policy (backend/guard.py): goes through the program in headless Edge and
 * lists everything the browser refused. Nothing may be listed. The dev server has no policy, so only this finds a new
 * feature that works there and fails in the build.
 *
 *   node tests/csp.mjs [--base http://127.0.0.1:8765] [--out <dir>] [--only <text>] [--part 1/2]
 *
 * Run it from app/. It needs the test build (`npm run build:test`: the demo card, window.__store and harness.html are not in
 * the normal one) and a backend that serves it, CCC_DIST_DIR=<repo>\app\dist-test; the policy is the same for both builds. Give
 * that backend its own CCC_PROJECTS_DIR, a card is saved. No AI models are needed. Exit code 1 on a violation, a page error or a step that could not be done.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const flag = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const BASE = String(flag('base', 'http://127.0.0.1:8765')).replace(/\/$/, '');
const OUT = resolve(String(flag('out', mkdtempSync(join(tmpdir(), 'gluesday-csp-')))));
const ONLY = flag('only', '');
/** --part 1/2 and --part 2/2 at the same time (each with its own server): every step runs in exactly one of them. */
const [PART, PARTS] = flag('part', '1/1').split('/').map(Number);
let nth = 0;
mkdirSync(OUT, { recursive: true });

let seen = [];
let failures = 0;
let server;
let ctx;
/** A browser of its own for every step: one that hangs takes nothing else along. */
const start = async () => {
  server = await chromium.launchServer({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-webgpu', '--autoplay-policy=no-user-gesture-required'] });
  ctx = await (await chromium.connect(server.wsEndpoint())).newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  await ctx.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP-EVENT ${e.effectiveDirective} ${e.blockedURI} ${e.sourceFile ?? ''}:${e.lineNumber}`));
    window.print = () => void (window.__printed = (window.__printed ?? 0) + 1);
  });
};
const watch = (page) => {
  page.on('pageerror', (e) => seen.push(`page error: ${e.message.slice(0, 300)}`));
  page.on('console', (m) => {
    const t = m.text();
    if (/CSP-EVENT|Content[- ]Security[- ]Policy|violates the following|Refused to |unsafe-eval|unsafe-inline|X-Frame-Options/i.test(t)) seen.push(t.slice(0, 300));
  });
  return page;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const open = async (path) => {
  const page = watch(await ctx.newPage());
  page.setDefaultTimeout(60_000);
  await page.goto(BASE + path, { waitUntil: 'load' });
  return page;
};
/** The full app with the demo card, which also gives the page its test handles. */
const app = async () => {
  const page = await open('/?demo=1&view=full');
  await page.waitForFunction(() => !!window.__store && window.__store.getState().project.layers.length > 0);
  await sleep(4000);
  return page;
};
/** The file window by its key. On a busy computer the first press can come before the page takes keys, so it is pressed again. */
const chooser = async (page) => {
  for (let n = 0; ; n++) {
    const came = page.waitForEvent('filechooser', { timeout: 20_000 }).catch((e) => { if (n >= 4) throw e; return null; });
    await page.keyboard.press('Control+i');
    const c = await came;
    if (c) return c;
  }
};
const idle = (page) => page.waitForFunction(() => !window.__store?.getState().ui.busy, null, { timeout: 180_000 });
const menu = async (page, top, item) => {
  await page.getByRole('menubar').getByRole('menuitem', { name: top, exact: true }).click();
  await page.getByRole('menu').locator('[role^=menuitem]').filter({ hasText: item }).first().click();
};
const send = async (page, what) => {
  await page.keyboard.press('Control+e');
  await page.getByText('Send to someone').first().click();
  await page.getByRole('radio', { name: what }).click();
  await sleep(1500);
};
const saved = async (page, press, name) => {
  const d = page.waitForEvent('download', { timeout: 240_000 });
  await press();
  const file = join(OUT, name);
  await (await d).saveAs(file);
  return file;
};

const step = async (name, run) => {
  if (ONLY && !name.includes(ONLY)) return;
  if (nth++ % PARTS !== PART - 1) return;
  seen = [];
  await start();
  let page;
  let problem = '';
  let note = '';
  try {
    note = (await run((p) => (page = p))) ?? '';
    await sleep(500);
  } catch (e) {
    problem = String(e).split('\n').slice(0, 3).join(' | ').slice(0, 400);
  }
  await page?.screenshot({ timeout: 20_000, path: join(OUT, `${name.replace(/[^a-z0-9]+/gi, '-')}.png`) }).catch(() => {});
  await server.kill();
  const list = [...new Set(seen)];
  if (problem || list.length) failures++;
  console.log(`${problem ? 'NOT DONE' : list.length ? 'REFUSED ' : 'ok      '} ${name}${note ? ` (${note})` : ''}${problem ? `: ${problem}` : ''}`);
  for (const v of list) console.log(`           ${v}`);
};

// ---- the check itself: what the policy must refuse is refused, and seen here
{
  await start();
  const page = await open('/');
  await page.evaluate(() => {
    new Image().src = 'http://127.0.0.1:9/outside.png';
    const s = document.createElement('script');
    s.textContent = 'window.__inline = true';
    document.head.append(s);
  });
  await sleep(800);
  const works = seen.some((t) => /outside\.png/.test(t)) && seen.some((t) => /script-src/.test(t)) && !(await page.evaluate(() => window.__inline));
  if (!works) failures++;
  console.log(works ? 'ok       the policy is on, and this test sees what it refuses' : `NOT DONE there is no policy, or this test does not see it: ${JSON.stringify(seen)}`);
  await server.kill();
}

for (const v of ['ask', 'quick', 'full']) await step(`start page, view=${v}`, async (is) => { is(await open(`/?view=${v}`)); await sleep(5000); });

for (const [id, label] of [['standard', 'Standard'], ['three', '3D paper'], ['raytrace', 'Ray traced']])
  await step(label, async (is) => {
    const p = is(await app());
    if (id !== 'standard') await menu(p, 'View', label);
    // until the mode itself draws (the first start compiles its shaders, a busy computer takes minutes)
    await p.waitForFunction((want) => { const m = window.__engine.getModeStatus(); return m.error || (m.mode === want && !m.pending && !document.querySelector('.vp-warm')); }, id, { timeout: 400_000 });
    if (id === 'raytrace') await p.waitForFunction(() => window.__engine.getModeStatus().progress, null, { timeout: 200_000 });
    await sleep(8000);
    const m = await p.evaluate(() => window.__engine.getModeStatus());
    if (m.error || m.mode !== id) throw new Error(`the mode did not start: ${JSON.stringify(m)}`);
    return `drawn by ${m.mode}${m.progress ? `, ${JSON.stringify(m.progress)}` : ''}`;
  });
await step('a photo, saved, opened again, with its thumbnail', async (is) => {
  const p = is(await app());
  const before = await p.evaluate(() => Object.keys(window.__store.getState().project.assets).length);
  const choose = chooser(p);
  await (await choose).setFiles(resolve('public/samples/dog-corgi.jpg'));
  await p.waitForFunction((n) => Object.keys(window.__store.getState().project.assets).length > n, before);
  await p.getByRole('button', { name: 'Cut out the whole photo' }).click(); // (the cutting mat opens by itself)
  await p.getByText('Cutting mat', { exact: true }).waitFor({ state: 'detached' });
  await idle(p);
  await p.evaluate(() => window.__store.getState().updateProject((d) => void (d.name = 'Policy test card'), { label: 'Rename card' }));
  const put = p.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/projects/'));
  await p.keyboard.press('Control+s');
  await p.getByText('Name your card').waitFor();
  await p.keyboard.press('Enter');
  if (!(await put).ok()) throw new Error(`saving answered ${(await put).status()}`);
  await p.keyboard.press('Control+o');
  await p.getByText('Policy test card').last().waitFor();
  await sleep(2500);
  return `${await p.evaluate(() => [...document.images].filter((i) => /thumbnail/.test(i.src) && i.naturalWidth > 0).length)} thumbnail(s) shown`;
});

await step('export: a picture', async (is) => {
  const p = is(await app());
  await p.keyboard.press('Control+e');
  await p.getByText('Just the picture').first().click();
  await saved(p, () => p.getByRole('button', { name: /^Export / }).click(), 'picture.bin');
});
await step('export: printing', async (is) => {
  const p = is(await app());
  await p.keyboard.press('Control+p');
  const frame = p.locator('[data-testid=print-frame]');
  await p.getByRole('button', { name: /^Print/ }).last().click();
  await frame.waitFor({ state: 'attached', timeout: 120_000 });
  await sleep(4000);
});
for (const [what, button, name] of [['In an envelope they tear open', 'Save the envelope', 'envelope.html'], ['An advent calendar', 'Make the advent calendar', 'advent.html']])
  await step(`export: ${what}, and the page itself`, async (is) => {
    const p = is(await app());
    await send(p, what);
    const file = await saved(p, () => p.getByRole('button', { name: button }).click(), name);
    const q = watch(await ctx.newPage());
    await q.goto(pathToFileURL(file).href);
    await sleep(3000);
    await q.mouse.click(700, 450);
    await sleep(2000);
    is(q);
  });
for (const [what, press] of [['A film of making it', 'Make the film'], ['A music box', 'Make the film'], ['A show', /^Make|^Film|^Save/]])
  await step(`export: ${what}`, async (is) => {
    const p = is(await app());
    await p.evaluate(() => {
      const ids = window.__store.getState().project.layers.map((l) => l.id);
      for (const id of ids.slice(0, 2)) window.__store.getState().updateProject((d) => void (d.layers.find((l) => l.id === id).transform.x += 40), { label: 'Move' });
    });
    await send(p, what);
    await p.locator('.pk-dialog').getByRole('button', { name: press }).last().click();
    const film = p.locator('.pk-dialog video');
    await film.waitFor({ timeout: 280_000 });
    await p.waitForFunction(() => document.querySelector('.pk-dialog video').readyState >= 2);
    return film.evaluate((v) => `${v.videoWidth} x ${v.videoHeight}, ${v.duration.toFixed(1)} s, plays: ${v.currentTime > 0 || !v.paused}`);
  });
await step('export: Your pet sings (recordings)', async (is) => { const p = is(await app()); await send(p, 'Your pet sings'); await sleep(4000); });

await step('AI: cutting mat with the wand', async (is) => {
  const p = is(await app());
  const choose = chooser(p);
  await (await choose).setFiles(resolve('public/samples/cat-tabby.jpg'));
  await p.getByRole('button', { name: /Find the subject/ }).click(); // (works without a model)
  await sleep(8000);
});
await step('AI: make a picture', async (is) => { const p = is(await app()); await menu(p, 'AI', 'Make a picture with AI'); await sleep(4000); });
await step('AI: status', async (is) => { const p = is(await app()); await menu(p, 'AI', 'AI server status'); await sleep(3000); });

for (const [top, item] of [['File', 'New card…'], ['File', 'Fold a snowflake'], ['File', 'Put on a show'], ['View', 'Take a photo'], ['View', 'Your card in fifty years'], ['Help', 'Reference library'], ['Help', 'How to make a card'], ['Help', 'Crash log']])
  await step(`${top}: ${item}`, async (is) => { const p = is(await app()); await menu(p, top, item); await sleep(6000); });
await step('every tab of the right panel', async (is) => {
  let p;
  for (const t of ['layers', 'style', 'scene', 'assets', 'references']) { p = is(await open(`/?demo=1&view=full&tab=${t}`)); await sleep(3500); }
});

for (const scene of ['', 'basic', 'everyKind'])
  await step(`harness page ${scene || '(list)'}`, async (is) => {
    const p = is(await open(`/harness.html${scene ? `?scene=${scene}&scale=0.4` : ''}`));
    await p.waitForFunction(() => window.__harnessDone, null, { timeout: 180_000 });
    const e = await p.evaluate(() => window.__harnessError);
    return e ? `scene says: ${String(e).slice(0, 100)}` : '';
  });

console.log(failures ? `${failures} step(s) with a problem; pictures in ${OUT}` : `No policy violations. Pictures in ${OUT}`);
process.exit(failures ? 1 : 0);
