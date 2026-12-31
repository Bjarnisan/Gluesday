#!/usr/bin/env node
/**
 * The whole browser killed in the first seconds of a start (src/diag/startMark.ts), with a real browser and a real disk: what stood in
 * localStorage then is lost, only the mark is left.
 *
 *   node tests/diag/start-killed.mjs --base <built or dev address> [--exe <a Chromium in place of Edge>] [--how kill,early,close,reload]
 *
 * An unsaved card stands in the autosave of an earlier window. Restored and killed at once, twice: the third start at the latest shows the crash note,
 * with the card's name. Killed before the card is loaded: it tells of a crash too. Then the same with quick closes and reloads instead: no crash note. PASS or FAIL per check; exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(opt('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), EXE = opt('exe', '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, more = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${more}`}`); };

/** The card of an earlier window, as its autosave left it. */
const SEED = async () => {
  localStorage.setItem('gluesday.startView', 'full');
  const { project } = window.__seed;
  const db = await new Promise((yes, no) => { const r = indexedDB.open('cut-paste-christmas', 1); r.onupgradeneeded = () => { r.result.createObjectStore('records'); r.result.createObjectStore('blobs'); }; r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  const tx = db.transaction('records', 'readwrite', { durability: 'strict' });
  tx.objectStore('records').clear();
  tx.objectStore('records').put({ v: 1, project, savedName: null, savedAt: Date.now() - 60_000, clean: false, assetIds: [], session: 's-before' }, 'autosave:s-before');
  await new Promise((r) => (tx.oncomplete = r));
  db.close();
};

async function open(dir) {
  const ctx = await chromium.launchPersistentContext(dir, { ...(EXE ? { executablePath: EXE } : { channel: 'msedge' }), headless: true, viewport: { width: 1280, height: 800 }, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] });
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  return { ctx, page };
}
const note = (page) => page.waitForSelector('[data-testid="crash-note"], [data-testid="ask-log"], .pp-restore:not(.pp-alive)', { timeout: 60_000 }).then((n) => n.evaluate((e) => ({ crash: e.matches('[data-testid="crash-note"], [data-testid="ask-log"]'), text: e.innerText.replace(/\s+/g, ' ') })), () => null);
const kill = async (ctx) => {
  const gone = new Promise((r) => ctx.once('close', r)), cdp = await ctx.browser().newBrowserCDPSession();
  void cdp.send('Browser.crash').catch(() => {});
  await gone;
  // (one that began less than 3 s ago passes for a window that is still open: session.ts STARTUP_GRACE_MS)
  await sleep(3000);
};

async function seeded() {
  const dir = mkdtempSync(path.join(tmpdir(), 'gluesday-killed-')), { ctx, page } = await open(dir);
  await page.route('**/seed', (r) => r.fulfill({ contentType: 'text/html', body: '<p>seed' }));
  await page.goto(`${BASE}/seed`);
  // (a small card, by the program's own hand: the demo card without its pictures)
  const { readFileSync } = await import('node:fs'), { strFromU8, unzipSync } = await import('fflate');
  const z = unzipSync(new Uint8Array(readFileSync(new URL('../../src/project/__tests__/samples/1.0.0-demo.gluesday', import.meta.url))));
  const { format: _f, version: _v, ...project } = JSON.parse(strFromU8(z['project.json']));
  project.layers = project.layers.filter((l) => l.kind === 'shape' && l.fill?.kind !== 'image').slice(0, 2);
  Object.assign(project, { name: 'Card that kills', assets: {} });
  await page.evaluate((p) => { window.__seed = { project: p }; }, project);
  await page.evaluate(SEED);
  await sleep(500);
  await ctx.close();
  return dir;
}
/** `early`: killed before the card is loaded, so the start itself was cut short, whatever card there is. */
const restore = async (page, early) => {
  await page.locator('.pp-restore button', { hasText: /^restore/i }).first().click();
  if (early) return;
  // (loaded: the note is gone and the card's pieces are listed)
  await page.waitForFunction(() => !document.querySelector('.pp-restore') && /layers \(2\)/i.test(document.body.innerText), null, { timeout: 30_000 });
};

for (const how of opt('how', 'kill,early,close,reload').split(',')) {
  const dir = await seeded(), killed = how === 'kill' || how === 'early';
  let told = null; // (now and then the ordinary marker is on the disk already: then the first kill is told, at the second start)
  try {
    for (let n = 1; n <= 2 && !told; n++) {
      const { ctx, page } = await open(dir);
      await page.goto(BASE);
      const said = await note(page);
      if (killed && n === 2 && said?.crash) told = said;
      else check(`${how}, start ${n}: the ordinary note about unsaved work, no crash`, said && !said.crash, JSON.stringify(said));
      if (said && !said.crash) await restore(page, how === 'early');
      if (killed && !told) await kill(ctx);
      else {
        // (loaded anew at once, and closed the way a hand does it: the page goes first)
        if (how === 'reload') await page.reload({ waitUntil: 'commit' });
        await page.goto('about:blank');
        await ctx.close();
      }
    }
    const { ctx, page } = await open(dir);
    await page.goto(BASE);
    const said = told ?? (await note(page));
    if (how === 'kill') check('killed twice: the third start at the latest shows the crash note, with the name of the card', said?.crash && /Card that kills/.test(said.text), JSON.stringify(said));
    else if (how === 'early') check('killed twice before the card was loaded: the third start at the latest tells of a crash', said?.crash, JSON.stringify(said));
    else check(`${how}, twice: no crash note`, said && !said.crash, JSON.stringify(said));
    if (said) console.log(`      ${said.text.slice(0, 260)}`);
    await page.goto('about:blank');
    await ctx.close();
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}
process.exit(fails ? 1 : 0);
