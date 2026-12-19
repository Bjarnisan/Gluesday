#!/usr/bin/env node
/**
 * End-to-end check of "Choose a picture..." for the card (ledger UI-101, docs/PIECE_DEFAULTS.md gate 7), headless Edge.
 *
 *   node tests/ui/cardpicture.mjs [--headed] [--base http://localhost:5173] [--out <dir>]
 *
 * Run it from app/. Needs the Vite dev server on http://localhost:5173 (it uses window.__store). It opens the demo
 * card (?demo=1&ids=fixed), goes to the Style tab and looks for the button named "Choose a picture...". While the
 * button is not built it prints "SKIP: button not built yet" and exits 0. Once it exists it checks:
 *   1. a generated 600x400 PNG chosen through the file picker ends as background.imageAssetId, registered in
 *      project.assets, with a status line that names the picture;
 *   2. ONE undo takes the picture off the card (and, when the import was grouped, out of the library);
 *   3. a text file is refused: the status line says it is not a picture and the card is unchanged;
 *   4. cancelling the picker changes nothing;
 *   5. after redo the row shows a 56 px thumbnail, the name, Choose again and Remove (44 px high); Choose again swaps the
 *      picture; Remove takes it off in one undo step (undo brings it back); the saved project holds the picture and a
 *      reopened project shows it again.
 * Prints PASS or FAIL per check; the exit code is 1 on any FAIL. The Vite HMR socket is cut, AI calls answer 503 and
 * project writes to /api/projects are refused. The test files are written to the output folder (default: the system
 * temp folder).
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { deflateSync } from 'node:zlib';
import { strFromU8, unzipSync } from 'fflate';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const HEADED = !!flag('headed');
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const OUT = String(flag('out') && flag('out') !== true ? flag('out') : join(tmpdir(), 'gluesday-cardpicture-e2e'));
mkdirSync(OUT, { recursive: true });

let failures = 0;
const pass = (name) => console.log(`  PASS ${name}`);
const fail = (name, detail) => {
  failures++;
  console.log(`  FAIL ${name}${detail ? `\n       ${String(detail).slice(0, 600)}` : ''}`);
};
const check = (name, ok, detail) => (ok ? pass(name) : fail(name, detail));

const watchdog = setTimeout(() => {
  console.log('  FAIL watchdog: the run took longer than 5 minutes');
  process.exit(1);
}, 5 * 60 * 1000);
watchdog.unref();

// ------------------------------------------------------------------------------------------------ test files
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** A w x h RGB PNG with a sky-to-snow gradient and a red disc, so the card shows something recognisable. */
function makePng(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const t = y / h;
      let r = Math.round(40 + 200 * t), g = Math.round(90 + 140 * t), b = Math.round(170 + 70 * t);
      if ((x - w / 2) ** 2 + (y - h / 2) ** 2 < (h / 4) ** 2) [r, g, b] = [200, 40, 50];
      raw.set([r, g, b], row + 1 + x * 3);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG_PATH = join(OUT, 'card-picture-600x400.png');
const TXT_PATH = join(OUT, 'photo.txt');
const PNG2_PATH = join(OUT, 'second-picture.png');
writeFileSync(PNG_PATH, makePng(600, 400));
writeFileSync(PNG2_PATH, makePng(480, 320));
writeFileSync(TXT_PATH, 'this is not a picture\n');

// ------------------------------------------------------------------------------------------------ page helpers
const snap = (page) =>
  page.evaluate(() => {
    const s = window.__store.getState();
    const p = s.project;
    const id = p.background.imageAssetId;
    return { imageAssetId: id, asset: id ? p.assets[id] ?? null : null, assetCount: Object.keys(p.assets).length, past: s.past.length, status: s.ui.status, paper: JSON.stringify(p.background.paper) };
  });

async function openStyleTab(page) {
  const tab = page.locator('.rp-tabs [role="tab"]', { hasText: /^\s*Style\s*$/ }).first();
  await tab.click();
  await page.waitForFunction(() => [...document.querySelectorAll('.rp-tabs [role="tab"][aria-selected="true"]')].some((t) => t.textContent.trim() === 'Style'));
}

/** Clicks the button and answers the file chooser with `files` ([] = the picker is dismissed). */
async function chooseWith(page, button, files) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), button.click()]);
  await chooser.setFiles(files);
}

// ------------------------------------------------------------------------------------------------ run
const browser = await chromium.launch({ channel: 'msedge', headless: !HEADED, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.routeWebSocket(/:5173/, () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ detail: 'blocked by the card picture e2e' }) }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ detail: 'project writes blocked by the card picture e2e' }) })));
  await ctx.addInitScript(() => {
    try {
      // the full interface, so the card section is there whatever the level default is
      if (window.localStorage.getItem('gluesday.ui.level') === null) window.localStorage.setItem('gluesday.ui.level', JSON.stringify({ v: 1, level: 'all' }));
    } catch {
      /* blocked storage */
    }
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[console.error] ${m.text()}`));

  await page.goto(`${BASE}/?demo=1&ids=fixed`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => {
    const s = window.__store?.getState();
    return !!(s && window.__engine && s.project.name === 'Demo card' && s.project.layers.length >= 7 && !s.ui.busy);
  }, null, { timeout: 120000 });
  await openStyleTab(page);

  const button = page.getByRole('button', { name: /^Choose a picture/ }).first();
  if (!(await button.count())) {
    console.log('  SKIP: button not built yet');
  } else {
    await button.scrollIntoViewIfNeeded();
    const start = await snap(page);
    check('the demo card starts without a card picture', start.imageAssetId === null, JSON.stringify(start));

    // 4 (first, so nothing is changed yet): cancelling the picker changes nothing
    await chooseWith(page, button, []);
    await page.waitForTimeout(1200); // pickImageFiles resolves a dismissed picker after a short delay
    const cancelled = await snap(page);
    check('cancelling the picker changes nothing', cancelled.imageAssetId === null && cancelled.past === start.past && cancelled.assetCount === start.assetCount && cancelled.status === start.status, JSON.stringify(cancelled));

    // 3: a text file is refused
    await chooseWith(page, button, TXT_PATH);
    await page.waitForFunction(() => /not a picture/i.test(window.__store.getState().ui.status), null, { timeout: 10000 }).catch(() => {});
    const refused = await snap(page);
    check('a text file is refused with a message', /photo\.txt is not a picture/i.test(refused.status), refused.status);
    check('the refused file changes nothing on the card', refused.imageAssetId === null && refused.assetCount === start.assetCount && refused.past === start.past && refused.paper === start.paper, JSON.stringify(refused));

    // 1: a real picture
    await chooseWith(page, button, PNG_PATH);
    await page.waitForFunction(() => !!window.__store.getState().project.background.imageAssetId, null, { timeout: 30000 }).catch(() => {});
    const set = await snap(page);
    check('background.imageAssetId is set', !!set.imageAssetId, JSON.stringify(set));
    check('the file is registered in project.assets', !!set.asset && /card-picture-600x400/.test(set.asset.name) && set.asset.width === 600 && set.asset.height === 400, JSON.stringify(set.asset));
    check('the status line mentions the picture', /card-picture-600x400/.test(set.status) && /card/i.test(set.status), set.status);
    await page.waitForTimeout(600);
    const shown = await page.evaluate(() => {
      const el = [...document.querySelectorAll('.rp-body img')].find((i) => i.naturalWidth > 0 && i.getBoundingClientRect().width > 20);
      return !!el;
    });
    check('the Style tab shows a thumbnail of the picture', shown, 'no loaded <img> in the panel');

    // 2: one undo
    const stepsBefore = set.past - start.past;
    await page.evaluate(() => window.__store.getState().undo());
    const undone = await snap(page);
    check('one undo takes the picture off the card', undone.imageAssetId === null, JSON.stringify(undone));
    check('the picture is one undo step (import and print together)', stepsBefore === 1, `the history grew by ${stepsBefore} steps`);
    check('undo gives back the card paper', undone.paper === start.paper, `${start.paper} -> ${undone.paper}`);
    check('after the undo the row offers "Choose a picture..." again and shows no thumbnail', (await page.getByRole('button', { name: /^Choose a picture/ }).count()) === 1 && (await page.locator('.sp-pic-have').count()) === 0);

    // redo, then the row with a picture: thumbnail, name, Choose again, Remove (44 px high each)
    await page.evaluate(() => window.__store.getState().redo());
    await page.waitForSelector('.sp-pic-have .sp-pic-thumb img', { timeout: 15000 });
    const row = await page.evaluate(() => {
      const btn = (t) => [...document.querySelectorAll('.sp-pic-actions button')].find((b) => b.textContent.trim() === t);
      const img = document.querySelector('.sp-pic-have .sp-pic-thumb img');
      const box = document.querySelector('.sp-pic-have .sp-pic-thumb'); // (offset size: the box is turned a degree, its bounding rect is a pixel bigger)
      return {
        name: document.querySelector('.sp-pic-name')?.textContent.trim(),
        again: btn('Choose again')?.getBoundingClientRect().height ?? 0,
        remove: btn('Remove')?.getBoundingClientRect().height ?? 0,
        choose: !!btn('Choose a picture…'),
        loaded: !!img && img.naturalWidth > 0,
        thumb: `${box.offsetWidth}x${box.offsetHeight}`,
      };
    });
    check('redo brings the picture back: the thumbnail is loaded and 56 px', row.loaded && row.thumb === '56x56', JSON.stringify(row));
    check('the row shows the picture name (no extension)', row.name === 'card-picture-600x400', JSON.stringify(row));
    check('the row offers Choose again and Remove, both 44 px high or more, and no "Choose a picture"', row.again >= 44 && row.remove >= 44 && !row.choose, JSON.stringify(row));

    // Choose again with another file: the second picture replaces the first on the card
    await chooseWith(page, page.getByRole('button', { name: 'Choose again', exact: true }), PNG2_PATH);
    await page.waitForFunction(() => /second-picture/.test(document.querySelector('.sp-pic-name')?.textContent ?? ''), null, { timeout: 30000 }).catch(() => {});
    const again = await snap(page);
    check('Choose again prints the second picture and the name changes', again.imageAssetId !== set.imageAssetId && /second-picture/.test(again.asset?.name ?? '') && (await page.locator('.sp-pic-name').textContent()).trim() === 'second-picture', JSON.stringify(again));

    // Remove: the picture leaves the card, stays in the library, one undo step, undo brings it back
    const pr = (await snap(page)).past;
    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    await page.waitForTimeout(400);
    const removed = await snap(page);
    check('Remove takes the picture off the card in one undo step and keeps it in the library', removed.imageAssetId === null && removed.past === pr + 1 && removed.assetCount === again.assetCount, JSON.stringify(removed));
    check('after Remove the row offers "Choose a picture..." again', (await page.getByRole('button', { name: /^Choose a picture/ }).count()) === 1 && (await page.locator('.sp-pic-have').count()) === 0);
    await page.evaluate(() => window.__store.getState().undo());
    await page.waitForTimeout(400);
    const back = await snap(page);
    check('undo of Remove puts the second picture back', back.imageAssetId === again.imageAssetId, JSON.stringify(back));

    // the saved project holds the picture and reopens with it
    const saved = await page.evaluate(async () => {
      const { io, store } = window.__projectIO;
      const { bytes } = await io.buildProjectZip(store.useStore.getState().project, { thumbnail: false });
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    });
    const files = unzipSync(new Uint8Array(Buffer.from(saved, 'base64')));
    const pj = JSON.parse(strFromU8(files['project.json']));
    const aid = pj.background.imageAssetId;
    const fileNames = Object.keys(files);
    check('the saved project names the card picture and holds its file', !!aid && !!pj.assets[aid] && fileNames.some((n) => n.includes(aid)), JSON.stringify({ aid, fileNames: fileNames.slice(0, 12) }));
    await page.evaluate(() => window.__store.getState().select([]));
    await page.evaluate(async (arr) => {
      await window.__projectIO.io.openProjectBytes(new Uint8Array(arr), { savedName: null });
    }, [...Buffer.from(saved, 'base64')]);
    await page.waitForSelector('.sp-pic-have .sp-pic-thumb img', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(600);
    const reopened = await page.evaluate(() => {
      const p = window.__store.getState().project;
      const img = document.querySelector('.sp-pic-have .sp-pic-thumb img');
      return { id: p.background.imageAssetId, asset: p.background.imageAssetId ? p.assets[p.background.imageAssetId]?.name : null, loaded: !!img && img.naturalWidth > 0, name: document.querySelector('.sp-pic-name')?.textContent.trim() };
    });
    check('the reopened project has the picture on the card, with its thumbnail and name', reopened.id === aid && reopened.loaded && reopened.name === 'second-picture', JSON.stringify(reopened));
  }

  check('no page errors', errors.length === 0, errors.join('\n'));
  await ctx.close();
} catch (e) {
  fail('the run itself', e && e.stack ? e.stack : e);
} finally {
  await browser.close();
}
console.log(failures ? `\n${failures} check(s) FAILED` : '\nDone.');
process.exit(failures ? 1 : 0);
