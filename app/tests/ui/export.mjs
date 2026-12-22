#!/usr/bin/env node
/**
 * "What is it for?" in the real app (headless Edge): each of the six choices, as a first-time user would take them, then
 * the saved files are opened again and measured (pixels, DPI, PDF page box). The card must come out unchanged.
 *
 *   node tests/ui/export.mjs --out <dir> [--base http://localhost:5173] [--browser <msedge|chrome|path>] [--headed]
 *
 * Run it from app/. Needs the Vite dev server. The files and pictures of the dialog are left in <dir> to be looked at.
 * AI calls answer 503 and the card library is not written to. Exit code 1 on any FAIL.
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
    console.log(`  FAIL ${name}${detail === undefined ? '' : `\n       ${JSON.stringify(detail).slice(0, 600)}`}`);
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- reading the files back ------------------------------------------------------------------------------------
function readPng(b) {
  const chunks = [];
  let dpi = null;
  for (let at = 8; at + 12 <= b.length; at += 12 + b.readUInt32BE(at)) {
    const type = b.toString('ascii', at + 4, at + 8);
    chunks.push(type);
    if (type === 'pHYs' && b[at + 16] === 1) dpi = b.readUInt32BE(at + 8) * 0.0254;
  }
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), dpi, chunks };
}
function readJpeg(b) {
  let dpi = null;
  for (let at = 2; at + 4 < b.length && b[at] === 0xff; at += 2 + b.readUInt16BE(at + 2)) {
    const m = b[at + 1];
    if (m === 0xe0 && b.toString('ascii', at + 4, at + 8) === 'JFIF' && b[at + 11] === 1) dpi = b.readUInt16BE(at + 12);
    if (m >= 0xc0 && m <= 0xc3) return { h: b.readUInt16BE(at + 5), w: b.readUInt16BE(at + 7), dpi };
    if (m === 0xda) break;
  }
  throw new Error('no frame header in the JPEG');
}
function readPdf(b) {
  const s = b.toString('latin1');
  const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(s);
  const img = /\/Width (\d+) \/Height (\d+) [^>]*\/Length (\d+) >>\nstream\n/.exec(s);
  const at = img.index + img[0].length;
  return { pt: [Number(box[1]), Number(box[2])], mm: [(Number(box[1]) * 25.4) / 72, (Number(box[2]) * 25.4) / 72], w: Number(img[1]), h: Number(img[2]), jpeg: b.subarray(at, at + Number(img[3])), draw: /q [^\n]* Do Q/.exec(s)?.[0] };
}

// ---------------------------------------------------------------------------------------------------------------
const browser = await chromium.launch({
  ...(/[\\/]/.test(BROWSER) ? { executablePath: BROWSER } : { channel: BROWSER }),
  headless: !flag('headed'),
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--enable-unsafe-swiftshader'],
});
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.routeWebSocket(new RegExp(`:${new URL(BASE).port}`), () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"blocked by export.mjs"}' }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()));
  // a stand-in share sheet: what would be shared is noted
  await ctx.addInitScript(() => {
    window.__shared = [];
    navigator.canShare = () => true;
    navigator.share = async (d) => void window.__shared.push(d.files.map((f) => ({ name: f.name, type: f.type, size: f.size })));
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION|favicon|\/api\/|boolean attribute/.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  await page.goto(`${BASE}/?demo=1`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => !!window.__store && !!window.__projectIO?.engine, null, { timeout: 120000 });
  await page.evaluate(() => window.__projectIO.engine.whenIdle());

  // 1. does the browser leave the DPI out? (the engine's own PNG, before anything is added)
  const raw = Buffer.from(await page.evaluate(async () => {
    const blob = await window.__projectIO.engine.exportPng(1);
    return new Uint8Array(await blob.arrayBuffer()).toBase64();
  }), 'base64');
  const rawJpg = Buffer.from(await page.evaluate(async () => {
    const c = new OffscreenCanvas(8, 8);
    c.getContext('2d').fillRect(0, 0, 8, 8);
    return new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg' })).arrayBuffer()).toBase64();
  }), 'base64');
  console.log(`  the browser's own PNG: ${[...new Set(readPng(raw).chunks)].join(' ')}; its own JPEG states dpi: ${readJpeg(rawJpg).dpi}`);
  check('the browser leaves the DPI out of its PNG', readPng(raw).dpi === null, readPng(raw));

  const snapshot = () =>
    page.evaluate(() => {
      const s = window.__store.getState();
      return JSON.stringify([s.project, s.past?.length, s.future?.length, s.dirty]);
    });
  const before = await snapshot();
  const dialog = page.locator('.pk-dialog[aria-label="Save or send"]');
  const open = async () => {
    await page.keyboard.press('Control+e');
    await dialog.waitFor();
    await sleep(700);
  };
  const shown = async () => {
    await dialog.locator('.pk-exp-file img').waitFor();
    await sleep(600);
  };
  const controls = () =>
    page.evaluate(() => {
      const d = document.querySelector('.pk-dialog');
      const vis = (e) => e.getBoundingClientRect().width > 0;
      const rows = [...d.querySelectorAll('.lv-setting')].filter((e) => [...e.querySelectorAll('*')].some(vis));
      const stops = [...d.querySelectorAll('button, input, a[href]')].filter((e) => !e.closest('.lv-setting') && e.tabIndex >= 0 && vis(e));
      const scroll = d.querySelector('.pk-dialog-body');
      return { n: rows.length + stops.length, sideways: scroll.scrollWidth - scroll.clientWidth, down: scroll.scrollHeight - scroll.clientHeight };
    });
  const save = async (file) => {
    const dl = page.waitForEvent('download');
    await dialog.getByRole('button', { name: /^Export (PNG|JPEG|PDF)$/ }).click();
    const got = await dl;
    const path = join(OUT, file ?? got.suggestedFilename());
    await got.saveAs(path);
    return { name: got.suggestedFilename(), bytes: readFileSync(path) };
  };

  const table = [];
  const CASES = [
    ['send', 'Send to someone'],
    ['post', 'Post online'],
    ['home', 'Print at home'],
    ['photo', 'Photo shop'],
    ['shop', 'Print shop'],
    ['picture', 'Just the picture'],
  ];
  for (const [id, title] of CASES) {
    await open();
    if (id === 'send') {
      await page.screenshot({ path: join(OUT, 'dialog-1-first-step.png') });
      const c = await controls();
      check(`first step: ${c.n} controls (ceiling 7), no scrolling`, c.n <= 7 && c.sideways <= 0 && c.down <= 1, c);
    }
    await dialog.getByRole('button', { name: new RegExp(`^${title}`) }).click();
    await shown();
    await page.screenshot({ path: join(OUT, `dialog-2-${id}.png`) });
    const c = await controls();
    check(`${id}: ${c.n} controls (ceiling 7), no sideways scroll`, c.n <= 7 && c.sideways <= 0, c);
    console.log(`       says: ${await dialog.locator('.pk-exp-what').textContent()}`);
    const f = await save(`${id}-${id === 'send' ? 'message' : 'file'}.${id === 'home' || id === 'shop' ? 'pdf' : id === 'picture' ? 'png' : 'jpg'}`);
    const ext = f.name.split('.').pop();
    let info;
    if (ext === 'pdf') {
      const p = readPdf(f.bytes);
      writeFileSync(join(OUT, `${id}-inside-the-pdf.jpg`), p.jpeg);
      const j = readJpeg(p.jpeg);
      info = { type: 'PDF', px: `${p.w}x${p.h}`, pageMm: p.mm.map((v) => v.toFixed(2)).join(' x '), pagePt: p.pt.join(' x '), dpi: (p.w / p.mm[0]) * 25.4 };
      // at home the page is the card; for a print shop it has 3 mm of bleed and the cutting marks around it
      const [wantW, wantH] = id === 'shop' ? [143, 193.8] : [127, 177.8];
      const [dotsW, dotsH] = id === 'shop' ? [1570, 2170] : [1500, 2100];
      check(`${id}: PDF page ${info.pageMm} mm (want ${wantW} x ${wantH}), picture ${info.px}`, Math.abs(p.mm[0] - wantW) < 0.05 && Math.abs(p.mm[1] - wantH) < 0.05 && Math.abs(j.w - dotsW) <= 2 && Math.abs(j.h - dotsH) <= 2 && p.w === j.w, { p: { ...p, jpeg: j } });
    } else {
      const r = ext === 'png' ? readPng(f.bytes) : readJpeg(f.bytes);
      info = { type: ext.toUpperCase(), px: `${r.w}x${r.h}`, dpi: r.dpi, mm: r.dpi ? `${((r.w / r.dpi) * 25.4).toFixed(1)} x ${((r.h / r.dpi) * 25.4).toFixed(1)}` : null };
      check(`${id}: ${info.type} ${info.px} states its DPI (${r.dpi?.toFixed(1)})`, !!r.dpi, r);
      if (id === 'send') check('send: long side 2048 px', Math.max(r.w, r.h) === 2048, r);
      if (id === 'post') check('post: 1080 x 1350', r.w === 1080 && r.h === 1350, r);
      if (id === 'photo') check('photo: 13 x 18 cm at 300 dpi', r.w === 1500 && r.h === 2100 && r.dpi === 300, r);
      if (id === 'picture') check('picture: the card at 300 dpi', r.w === 1500 && r.h === 2100 && Math.abs(r.dpi - 300) < 0.1, r);
    }
    table.push({ choice: title, file: f.name, ...info, kB: Math.round(f.bytes.length / 1e3) });

    // one step away: the settings
    await dialog.locator('.lv-more').click();
    await sleep(400);
    await page.screenshot({ path: join(OUT, `dialog-3-${id}-settings.png`) });
    await dialog.locator('.lv-more').click();

    if (id === 'send') {
      await dialog.getByRole('button', { name: 'Copy picture' }).click();
      await dialog.getByText('Copied.').waitFor();
      const clip = await page.evaluate(async () => {
        const items = await navigator.clipboard.read();
        const b = await items[0].getType('image/png');
        const bmp = await createImageBitmap(b);
        return [bmp.width, bmp.height];
      });
      check(`copy picture: the clipboard holds the picture (${clip.join(' x ')})`, Math.max(...clip) === 2048, clip);
      await dialog.getByRole('button', { name: 'Share…' }).click();
      await page.waitForFunction(() => window.__shared.length > 0);
      const shared = await page.evaluate(() => window.__shared[0][0]);
      check(`share: ${shared.name} (${shared.type}, ${shared.size} bytes) is handed to the share sheet`, shared.type === 'image/jpeg' && shared.size > 10000, shared);
    }
    if (id === 'post') {
      await dialog.getByRole('radio', { name: 'Story' }).click();
      await shown();
      await page.screenshot({ path: join(OUT, 'dialog-2-post-story.png') });
      const g = await save('post-story.jpg');
      const r = readJpeg(g.bytes);
      check(`post, story: ${r.w} x ${r.h}`, r.w === 1080 && r.h === 1920, r);
    }
    if (id === 'photo') {
      await dialog.getByRole('radio', { name: '10 × 15 cm' }).click();
      await shown();
      await page.screenshot({ path: join(OUT, 'dialog-2-photo-10x15.png') });
      const g = await save('photo-10x15.jpg');
      const r = readJpeg(g.bytes);
      check(`photo 10 x 15: ${r.w} x ${r.h} at ${r.dpi} dpi`, r.w === 1200 && r.h === 1800 && r.dpi === 300, r);
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
  }

  // Back returns to the question
  await open();
  await dialog.getByRole('button', { name: /^Print at home/ }).click();
  await dialog.getByRole('button', { name: 'Back' }).click();
  check('Back returns to "What is it for?"', await dialog.getByText('What is it for?').isVisible());
  await page.keyboard.press('Escape');

  check('the card, the undo list and "unsaved changes" are as before', (await snapshot()) === before);
  check(`no page errors (${errors.length})`, errors.length === 0, errors);
  console.table(table);
  writeFileSync(join(OUT, 'measured.json'), JSON.stringify(table, null, 2));
} finally {
  await browser.close();
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
