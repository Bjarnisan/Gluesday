#!/usr/bin/env node
/**
 * Screenshots of the project/IO UI (open dialog, save prompt, restore note, toasts, references
 * panel + mood board, full-screen library, lightbox) in every UI theme, on the test bench page.
 * The backend is mocked with Playwright routes (projects list + the real reference folders on
 * disk), so this works whether or not the backend runs.
 *
 *   node tests/project/screens.mjs <outDir> [--themes kraft,midnight] [--app]
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  if (i < 0) return d;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const themes = opt('themes', 'kraft,construction,newsprint,holiday,midnight').split(',');
const OUT = resolve(args.find((a) => !a.startsWith('--')) ?? 'project-shots');
mkdirSync(OUT, { recursive: true });
const REF = resolve(here, '..', '..', '..', 'references');
const BENCH = 'http://localhost:5173/tests/project/index.html';

// ---------- reference library from disk (same shape as GET /api/references) ----------
const IMG = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
function library() {
  const cats = [];
  for (const d of readdirSync(REF).sort()) {
    const abs = join(REF, d);
    if (!statSync(abs).isDirectory() || d === 'research') continue;
    const files = readdirSync(abs).filter((f) => IMG.has(extname(f).toLowerCase()));
    let man = [];
    try {
      const j = JSON.parse(readFileSync(join(abs, 'manifest.json'), 'utf8').replace(/^﻿/, ''));
      man = Array.isArray(j) ? j : j.images ?? [];
    } catch {
      /* none */
    }
    const byFile = new Map(man.filter((m) => m && m.file).map((m) => [m.file, m]));
    const notes = existsSync(join(abs, 'NOTES.md')) ? readFileSync(join(abs, 'NOTES.md'), 'utf8') : '';
    const images = files.map((f) => {
      const m = byFile.get(f) ?? {};
      return { file: f, url: `/api/references/files/${encodeURIComponent(d)}/${encodeURIComponent(f)}`, title: m.title ?? f, description: m.description ?? '', license: m.license ?? '', author: m.author ?? '', source_page: m.source_page ?? '', subtopic: m.subtopic ?? (f.includes('__') ? f.split('__')[0] : '') };
    });
    if (images.length || notes) cats.push({ slug: d, title: d.replace(/^\d+-/, '').replace(/-/g, ' '), notes_md: notes, images });
  }
  return { categories: cats };
}

const LIB = library();
const firstImg = LIB.categories.flatMap((c) => c.images.map((i) => join(REF, c.slug, i.file)))[0];
const PROJECTS = [
  { name: 'Family card 2026', updatedAt: Date.now() - 3 * 60 * 1000, size: 8_400_000 },
  { name: 'Grandma — kindergarten style', updatedAt: Date.now() - 26 * 3600 * 1000, size: 2_100_000 },
  { name: 'Punk zine test', updatedAt: Date.now() - 5 * 86400 * 1000, size: 15_700_000 },
  { name: 'Diorama village', updatedAt: Date.now() - 12 * 86400 * 1000, size: 31_000_000 },
  { name: 'Office party', updatedAt: Date.now() - 40 * 86400 * 1000, size: 950_000 },
];

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const context = await browser.newContext({ viewport: { width: 1500, height: 940 }, deviceScaleFactor: 1 });
await context.routeWebSocket(/:5173/, () => {});
await context.route('**/api/projects', (r) => r.fulfill({ json: PROJECTS }));
await context.route('**/api/projects/*/thumbnail*', (r) => {
  const n = decodeURIComponent(new URL(r.request().url()).pathname.split('/')[3]);
  if (n === 'Office party' || !firstImg) return r.fulfill({ status: 404 });
  const cats = LIB.categories.filter((c) => c.images.length);
  const c = cats[PROJECTS.findIndex((p) => p.name === n) % cats.length];
  return r.fulfill({ path: join(REF, c.slug, c.images[0].file) });
});
await context.route('**/api/references', (r) => r.fulfill({ json: LIB }));
await context.route('**/api/references/files/**', (r) => {
  const parts = new URL(r.request().url()).pathname.split('/').slice(4).map(decodeURIComponent);
  const p = join(REF, ...parts);
  return existsSync(p) ? r.fulfill({ path: p }) : r.fulfill({ status: 404 });
});
await context.route('**/api/health', (r) => r.fulfill({ json: { ok: true, device: 'mock', gpu: null, models: {} } }));

const page = await context.newPage();
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
const shot = async (name) => {
  await page.waitForTimeout(450);
  await page.screenshot({ path: join(OUT, name) });
  console.log(`saved ${join(OUT, name)}`);
};

for (const theme of themes) {
  // level=all: the full interface (the references panel, library and Open dialog show every control in the screenshots)
  await page.goto(`${BENCH}?theme=${theme}&level=all`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__projectIO, null, { timeout: 30000 });
  await page.evaluate(() => window.__projectIO.store.useStore.getState().setUi({ theme: new URLSearchParams(location.search).get('theme') }));
  await page.waitForTimeout(800);
  // dismiss a restore note if one shows
  const later = await page.$('.pp-restore .pp-x');
  if (later) await later.click();

  // the Assets tab with pictures kept from the reference library
  await page.evaluate(async () => {
    const { moodboard } = window.__projectIO;
    const lib = await (await fetch('/api/references')).json();
    const imgs = lib.categories.flatMap((c) => c.images.slice(0, 2).map((i) => ({ c, i }))).slice(0, 5);
    for (const { c, i } of imgs) await moodboard.addLibraryImageToMoodBoard([i.url], i.title, { category: c.slug, file: i.file, author: i.author, license: i.license });
  });
  await page.waitForTimeout(1200);
  await shot(`${theme}-panel.png`);

  // open dialog
  await page.evaluate(() => window.__projectIO.store.useStore.getState().openDialog('open-project'));
  await page.waitForSelector('.pp-card');
  await page.waitForTimeout(900);
  await shot(`${theme}-open.png`);
  await page.evaluate(() => window.__projectIO.store.useStore.getState().closeDialog());

  // library
  await page.evaluate(() => window.__projectIO.store.useStore.getState().openDialog('references', { category: '03-torn-edges' }));
  await page.waitForSelector('.pp-lib');
  await page.waitForTimeout(1500);
  await shot(`${theme}-library.png`);
  if (theme === themes[0]) {
    await page.click('.pp-lib-section button:has-text("Read all")').catch(() => {});
    await page.waitForTimeout(400);
    await shot(`${theme}-library-notes.png`);
    await page.click('.pp-ref-img');
    await page.waitForSelector('.pp-lightbox');
    await page.waitForTimeout(900);
    await shot(`${theme}-lightbox.png`);
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => window.__projectIO.store.useStore.getState().closeDialog());

  // save prompt + toasts + restore note (overlays)
  await page.evaluate(() => {
    const { io } = window.__projectIO;
    void io.askProjectName('Save card', 'Family card 2026');
  });
  await page.waitForSelector('.pp-prompt');
  await page.waitForTimeout(700);
  await shot(`${theme}-save-prompt.png`);
  await page.keyboard.press('Escape');
  await page.evaluate(async () => {
    const m = window.__projectIO.overlays;
    m.toast('Saved “Family card 2026”');
    m.toast("The local backend isn't running, so “Family card 2026.gluesday” was downloaded instead.", 'warn', 20000);
    void m.showRestoreNote({ name: 'Family card 2026', savedAt: Date.now() - 4 * 60 * 1000, layers: 12 });
  });
  await shot(`${theme}-overlays.png`);
}

await browser.close();
