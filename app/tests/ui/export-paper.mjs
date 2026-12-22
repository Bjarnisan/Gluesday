#!/usr/bin/env node
/**
 * Folded cards and print-shop files from the real Export dialog (headless Edge): saves them, reads the page boxes back and
 * keeps the previews, so that the pages can be looked at.
 *
 *   node tests/ui/export-paper.mjs --out <dir> [--base http://localhost:5173] [--browser <msedge|chrome|path>]
 *
 * Run it from app/. Needs the Vite dev server. Exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const OUT = String(flag('out') || '');
if (!OUT) throw new Error('--out <dir> is needed');
mkdirSync(OUT, { recursive: true });
const BROWSER = String(flag('browser') || 'msedge');

let failures = 0;
const check = (name, cond, detail) => {
  if (cond) console.log(`  PASS ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name}${detail === undefined ? '' : `\n       ${JSON.stringify(detail).slice(0, 500)}`}`);
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PT = 72 / 25.4;

/** The page boxes (mm) and the pictures of a PDF of ours. */
function readPdf(buf) {
  const s = buf.toString('latin1');
  const box = (page, name) => {
    const m = new RegExp(`/${name} \\[([^\\]]+)\\]`).exec(page);
    if (!m) return null;
    const [x0, y0, x1, y1] = m[1].split(' ').map(Number);
    return [x1 - x0, y1 - y0].map((v) => Math.round((v / PT) * 10) / 10);
  };
  const pages = [...s.matchAll(/<< \/Type \/Page \/Parent[^\n]*/g)].map((m) => ({ media: box(m[0], 'MediaBox'), trim: box(m[0], 'TrimBox'), bleed: box(m[0], 'BleedBox') }));
  const pictures = [];
  for (const m of s.matchAll(/\/Subtype \/Image \/Width (\d+) \/Height (\d+)[^\n]*\/Length (\d+) >>\nstream\n/g)) {
    const at = m.index + m[0].length;
    pictures.push({ w: +m[1], h: +m[2], jpeg: buf.subarray(at, at + +m[3]) });
  }
  return { pages, pictures };
}

const browser = await chromium.launch({
  ...(/[\\/]/.test(BROWSER) ? { executablePath: BROWSER } : { channel: BROWSER }),
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--enable-unsafe-swiftshader'],
});
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: 'de-DE' });
  await ctx.routeWebSocket(new RegExp(`:${new URL(BASE).port}`), () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"blocked"}' }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(240000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION|favicon|\/api\/|boolean attribute/.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  await page.goto(`${BASE}/?demo=1`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => !!window.__store && !!window.__projectIO?.engine, null, { timeout: 180000 });
  await page.evaluate(() => window.__projectIO.engine.whenIdle());

  const dialog = page.locator('.pk-dialog[aria-label="Save or send"]');
  const open = async (title) => {
    await page.keyboard.press('Control+e');
    await dialog.waitFor();
    await dialog.getByRole('button', { name: new RegExp(`^${title}`) }).click();
    await dialog.locator('.pk-exp-file img').waitFor();
  };
  const close = async () => {
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
  };
  const settle = () => sleep(1800);
  const sideways = () => dialog.locator('.pk-dialog-body').evaluate((b) => b.scrollWidth - b.clientWidth);
  const says = async () => (await dialog.locator('.pk-exp-what').innerText()).replace(/\s+/g, ' ');
  const save = async (name) => {
    const dl = page.waitForEvent('download');
    await dialog.getByRole('button', { name: /^Export( again| PDF| PNG| JPEG)/ }).click();
    const got = await dl;
    const path = join(OUT, name);
    await got.saveAs(path);
    return readFileSync(path);
  };
  const shot = async (name) => {
    await settle();
    await page.screenshot({ path: join(OUT, `${name}.png`) });
    const src = await dialog.locator('.pk-exp-file img').getAttribute('src');
    const data = await page.evaluate(async (u) => {
      const b = await (await fetch(u)).blob();
      return new Promise((r) => {
        const f = new FileReader();
        f.onload = () => r(f.result.split(',')[1]);
        f.readAsDataURL(b);
      });
    }, src);
    writeFileSync(join(OUT, `${name}-preview.png`), Buffer.from(data, 'base64'));
  };
  const inside = (name, pdf) => pdf.pictures.forEach((p, i) => writeFileSync(join(OUT, `${name}-picture-${i + 1}.jpg`), p.jpeg));

  // ---- folded at home, blank
  await open('Print at home');
  await dialog.getByRole('radio', { name: 'Folded card' }).click();
  await shot('fold-1-blank');
  check('no sideways scroll', (await sideways()) <= 0);
  console.log(`       says: ${await says()}`);
  let pdf = readPdf(await save('fold-blank.pdf'));
  check(`blank inside: one A4 sheet ${JSON.stringify(pdf.pages.map((p) => p.media))}`, pdf.pages.length === 1 && pdf.pages[0].media[0] === 297 && pdf.pages[0].media[1] === 210, pdf.pages);
  check(`the front is 127 x 178 mm at 300 dpi (${pdf.pictures[0].w} x ${pdf.pictures[0].h})`, pdf.pictures[0].w === 1500 && pdf.pictures[0].h === 2100);

  // ---- with a message
  await dialog.getByPlaceholder(/Merry Christmas/).fill('Merry Christmas, dear Grandma!\nWe made this one ourselves. Lots of love from all of us.');
  await shot('fold-2-message');
  console.log(`       says: ${await says()}`);
  pdf = readPdf(await save('fold-message.pdf'));
  check('with a message: two pages', pdf.pages.length === 2, pdf.pages);
  inside('fold-message', pdf);
  await close();

  // ---- the cut-out kit
  await open('Print at home');
  await dialog.getByRole('radio', { name: 'Cut-out kit' }).click();
  await dialog.locator('.pk-exp-file img').waitFor();
  await sleep(4000);
  await shot('kit-1');
  console.log(`       says: ${await says()}`);
  check('no sideways scroll with three ways to make it', (await sideways()) <= 0);
  pdf = readPdf(await save('kit.pdf'));
  check(`kit: ${pdf.pages.length} upright A4 pages, one picture each`, pdf.pages.length >= 2 && pdf.pages.every((q) => q.media[0] === 210 && q.media[1] === 297) && pdf.pictures.length === pdf.pages.length, pdf.pages);
  check('kit: each page is drawn at 300 dpi', pdf.pictures.every((q) => q.w === 2480 && q.h === 3508), pdf.pictures.map((q) => [q.w, q.h]));
  inside('kit', pdf);
  await close();

  // ---- print shop, flat
  await open('Print shop');
  await shot('shop-1-flat');
  console.log(`       says: ${await says()}`);
  pdf = readPdf(await save('shop-flat.pdf'));
  const p = pdf.pages[0];
  check(`trim box is the card ${JSON.stringify(p.trim)}`, Math.abs(p.trim[0] - 127) < 0.2 && Math.abs(p.trim[1] - 177.8) < 0.2, p);
  check(`bleed box is 3 mm more each side ${JSON.stringify(p.bleed)}`, Math.abs(p.bleed[0] - p.trim[0] - 6) < 0.2 && Math.abs(p.bleed[1] - p.trim[1] - 6) < 0.2, p);
  check(`the page has room for the marks ${JSON.stringify(p.media)}`, Math.abs(p.media[0] - p.trim[0] - 16) < 0.2, p);
  inside('shop-flat', pdf);
  // ---- print shop, folded, with a message
  await dialog.getByRole('radio', { name: 'Folded card' }).click();
  await dialog.getByPlaceholder(/Merry Christmas/).fill('Happy New Year');
  await shot('shop-2-folded');
  console.log(`       says: ${await says()}`);
  pdf = readPdf(await save('shop-folded.pdf'));
  check(`folded: trim box is the unfolded card ${JSON.stringify(pdf.pages[0].trim)}`, Math.abs(pdf.pages[0].trim[0] - 254) < 0.2 && pdf.pages.length === 2, pdf.pages);
  inside('shop-folded', pdf);
  await close();

  check('nothing was added to the card or its undo list', await page.evaluate(() => window.__store.getState().past.length === 0));
  // ---- a kit of a card that is not white: its face is one more sheet
  await page.evaluate(() => window.__store.getState().updateProject((d) => void (d.background.color = '#8c2f2f')));
  await page.evaluate(() => window.__projectIO.engine.whenIdle());
  await open('Print at home');
  await dialog.getByRole('radio', { name: 'Cut-out kit' }).click();
  await sleep(6000);
  pdf = readPdf(await save('kit-coloured.pdf'));
  check(`kit of a coloured card: one more sheet for the card itself (${pdf.pages.length})`, pdf.pages.length === 3, pdf.pages);
  inside('kit-coloured', pdf);
  await close();

  check(`no page errors (${errors.length})`, errors.length === 0, errors);
} finally {
  await browser.close();
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
