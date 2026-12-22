#!/usr/bin/env node
/**
 * A card with four pages in the Save or send dialog (headless Edge): the open card and all pages as pictures, the folded
 * print with the card's own back and inside, and File > Print (Ctrl+P). Saves the files and the previews to look at.
 *
 *   node tests/ui/export-pages.mjs --out <dir> [--base http://localhost:5173] [--browser <msedge|chrome|path>]
 *
 * Run it from app/. Needs the Vite dev server. Exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { unzipSync } from 'fflate';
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
const pdfPages = (buf) => [...buf.toString('latin1').matchAll(/\/Type \/Page \/Parent/g)].length;
const pdfPictures = (buf) => {
  const out = [];
  for (const m of buf.toString('latin1').matchAll(/\/Subtype \/Image \/Width (\d+) \/Height (\d+)[^\n]*\/Length (\d+) >>\nstream\n/g)) {
    const at = m.index + m[0].length;
    out.push({ w: +m[1], h: +m[2], jpeg: buf.subarray(at, at + +m[3]) });
  }
  return out;
};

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
  // (the demo card is loaded after the first paint)
  await page.waitForFunction(() => window.__store.getState().project.layers.length > 3, null, { timeout: 180000 });
  const idle = () => page.evaluate(() => window.__projectIO.engine.whenIdle());
  await idle();

  // a card with pages: two pieces copied inside, and the inside page left open (the front must still come out right)
  await page.evaluate(async () => {
    const ops = await import('/src/ui/pages/pageOps.ts');
    ops.fold('side');
    const st = window.__store.getState();
    st.select(st.project.layers.filter((l) => l.kind === 'text' || l.kind === 'shape').slice(0, 3).map((l) => l.id));
    ops.sendSelection('inside-right', true);
    ops.showPage('inside-right');
  });
  await idle();
  const before = await page.evaluate(() => ({ past: window.__store.getState().past.length, open: window.__store.getState().project.opening.open, pieces: window.__store.getState().project.layers.length }));
  check(`the inside has pieces (${before.pieces})`, before.pieces > 0 && before.open === 'inside-right', before);

  const dialog = page.locator('.pk-dialog[aria-label="Save or send"]');
  const close = async () => {
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
  };
  const sideways = () => dialog.locator('.pk-dialog-body').evaluate((b) => b.scrollWidth - b.clientWidth);
  const says = async () => (await dialog.locator('.pk-exp-what').innerText()).replace(/\s+/g, ' ');
  const save = async (name, button = /^Export( again| PDF| PNG| JPEG| ZIP)/) => {
    const dl = page.waitForEvent('download');
    await dialog.getByRole('button', { name: button }).click();
    const got = await dl;
    const path = join(OUT, name);
    await got.saveAs(path);
    return readFileSync(path);
  };
  const shot = async (name) => {
    await sleep(5000);
    await dialog.locator('.pk-exp-file img').waitFor();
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

  // ---- send: front, open card, all pages
  await page.keyboard.press('Control+e');
  await dialog.waitFor();
  await dialog.getByRole('button', { name: /^Send to someone/ }).click();
  await shot('pages-1-send-front');
  check('asks which pages', (await dialog.getByRole('radio', { name: 'All pages' }).count()) === 1);
  check('no sideways scroll', (await sideways()) <= 0);
  console.log(`       says: ${await says()}`);
  await dialog.getByRole('radio', { name: 'Open card' }).click();
  await shot('pages-2-open-card');
  console.log(`       says: ${await says()}`);
  writeFileSync(join(OUT, 'pages-open-card.jpg'), await save('pages-open-card.jpg'));
  await dialog.getByRole('radio', { name: 'All pages' }).click();
  await shot('pages-3-all');
  console.log(`       says: ${await says()}`);
  const zip = unzipSync(await save('pages-all.zip'));
  const names = Object.keys(zip).sort();
  check(`zip to send: four pages and the open card as JPEG ${names.join(', ')}`, names.length === 5 && names.every((n) => n.endsWith('.jpg')), names);
  const bytes = names.reduce((n, k) => n + zip[k].length, 0);
  check(`small enough to send (${(bytes / 1e6).toFixed(1)} MB)`, bytes < 5e6, bytes);
  for (const n of names) writeFileSync(join(OUT, `zip-${n}`), zip[n]);
  // (the pages have the table around them when sent; the open card is flat)
  const open = await page.evaluate(async (b) => {
    const i = await createImageBitmap(new Blob([new Uint8Array(b)], { type: 'image/jpeg' }));
    return [i.width, i.height];
  }, [...zip['5-open.jpg']]);
  check(`the open card is two pages side by side (${open.join(' x ')})`, open[0] === 2048 && Math.abs(open[1] - 1434) <= 1, open);
  await close();

  // ---- File > Print (Ctrl+P): the same dialog, on printing at home, folded, with the card's own pages
  await page.keyboard.press('Control+p');
  await dialog.waitFor();
  await dialog.locator('.pk-exp-file img').waitFor();
  await shot('pages-4-print');
  check('Ctrl+P opens on printing at home', /Print at home/.test(await dialog.innerText()));
  check('a card with pages is printed folded', (await dialog.getByRole('radio', { name: 'Folded card' }).getAttribute('aria-checked')) === 'true');
  check('no message box: the inside is the card’s own', (await dialog.getByPlaceholder(/Merry Christmas/).count()) === 0);
  check('no sideways scroll', (await sideways()) <= 0);
  console.log(`       says: ${await says()}`);
  const pdf = await save('pages-folded.pdf');
  const pics = pdfPictures(pdf);
  check(`folded: two sides of one sheet (${pdfPages(pdf)} pages, ${pics.length} pictures)`, pdfPages(pdf) === 2 && pics.length >= 2);
  pics.forEach((p, i) => writeFileSync(join(OUT, `pages-folded-picture-${i + 1}.jpg`), p.jpeg));

  // the Print… button hands the same pages to the browser (its print window is stubbed)
  await page.evaluate(() => {
    const add = document.body.appendChild.bind(document.body);
    window.__printed = 0;
    document.body.appendChild = (n) => {
      const out = add(n);
      if (n.dataset?.testid === 'print-frame') n.contentWindow.print = () => void window.__printed++;
      return out;
    };
  });
  await dialog.getByRole('button', { name: 'Print…', exact: true }).click();
  await page.waitForFunction(() => window.__printed === 1);
  const frame = await page.evaluate(() => {
    const d = document.querySelector('[data-testid="print-frame"]').contentDocument;
    return { sheets: d.querySelectorAll('section').length, pictures: d.querySelectorAll('img').length, css: d.querySelector('style').textContent.split('\n')[0] };
  });
  check(`Print…: ${frame.sheets} sheets, ${frame.pictures} pictures, ${frame.css}`, frame.sheets === 2 && frame.pictures === pics.length, frame);
  await close();

  // Ctrl+E afterwards asks again from the start
  await page.keyboard.press('Control+e');
  await dialog.waitFor();
  check('Ctrl+E asks what it is for', (await dialog.getByRole('button', { name: /^Send to someone/ }).count()) === 1);
  await close();

  const after = await page.evaluate(() => ({ past: window.__store.getState().past.length, open: window.__store.getState().project.opening.open, pieces: window.__store.getState().project.layers.length }));
  check('the card, its open page and the undo list are as they were', JSON.stringify(after) === JSON.stringify(before), { before, after });
  check(`no page errors (${errors.length})`, errors.length === 0, errors);
} finally {
  await browser.close();
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
