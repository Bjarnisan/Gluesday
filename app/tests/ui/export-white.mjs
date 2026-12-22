#!/usr/bin/env node
/**
 * Printing leaves a white card's paper bare (headless Edge): the demo card printed flat, its picture read back from the
 * PDF and measured against the same card as it is on screen. Then a red folded card with a long message.
 *
 *   node tests/ui/export-white.mjs --out <dir> [--base http://localhost:5173] [--browser <msedge|chrome|path>]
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
const pdfPictures = (buf) => {
  const out = [];
  for (const m of buf.toString('latin1').matchAll(/\/Subtype \/Image \/Width (\d+) \/Height (\d+)[^\n]*\/Length (\d+) >>\nstream\n/g)) {
    const at = m.index + m[0].length;
    out.push(buf.subarray(at, at + +m[3]));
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
  await page.goto(`${BASE}/?demo=1`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => !!window.__store && window.__store.getState().project.layers.length > 3, null, { timeout: 180000 });
  await page.evaluate(() => window.__projectIO.engine.whenIdle());

  const dialog = page.locator('.pk-dialog[aria-label="Save or send"]');
  const save = async (name) => {
    const dl = page.waitForEvent('download');
    await dialog.getByRole('button', { name: /^Export( again| PDF)/ }).click();
    const path = join(OUT, name);
    await (await dl).saveAs(path);
    return readFileSync(path);
  };
  const open = async () => {
    await page.keyboard.press('Control+p');
    await dialog.waitFor();
    await dialog.locator('.pk-exp-file img').waitFor();
  };
  const close = async () => {
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
  };

  await open();
  const after = pdfPictures(await save('white-after.pdf'))[0];
  writeFileSync(join(OUT, 'white-after.jpg'), after);
  await close();
  // the same picture without the division: the card as the screen lights it
  const before = Buffer.from(
    await page.evaluate(async () => {
      const [{ defaultOptions, planExport }, { shoot }] = await Promise.all([import('/src/export/choices.ts'), import('/src/export/shot.ts')]);
      const p = window.__store.getState().project;
      const plan = planExport(p, 'home', defaultOptions('home', p));
      const bmp = await createImageBitmap(await shoot(plan.project, plan.renderScale, false));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      c.getContext('2d').drawImage(bmp, 0, 0);
      const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
      return await new Promise((r) => {
        const f = new FileReader();
        f.onload = () => r(f.result.split(',')[1]);
        f.readAsDataURL(blob);
      });
    }),
    'base64',
  );
  writeFileSync(join(OUT, 'white-before.jpg'), before);
  const m = await page.evaluate(
    async ([a, b]) => {
      const read = async (bytes) => {
        const i = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
        const c = new OffscreenCanvas(i.width, i.height).getContext('2d');
        c.drawImage(i, 0, 0);
        return c.getImageData(0, 0, i.width, i.height);
      };
      const [x, y] = [await read(a), await read(b)];
      const grey = (d, i) => (d[i] + d[i + 1] + d[i + 2]) / 3;
      const median = (d) => {
        const h = new Array(256).fill(0);
        for (let i = 0; i < d.length; i += 4) h[Math.round(grey(d, i))]++;
        let n = 0;
        return h.findIndex((v) => (n += v) >= d.length / 8);
      };
      const blank = median(y.data);
      // shadows: a little darker than blank card on screen; on paper they must be as much darker than white
      let shadow = 0;
      let off = 0;
      for (let i = 0; i < y.data.length; i += 4) {
        const r = grey(y.data, i) / blank;
        if (r > 0.75 && r < 0.92) {
          shadow++;
          off += Math.abs(grey(x.data, i) / 255 - r);
        }
      }
      // the outermost band of the card: a box would show here
      let edge = 255;
      const w = x.width;
      for (let px = 0; px < w; px += 3) for (const py of [20, x.height - 21]) edge = Math.min(edge, grey(x.data, (py * w + px) * 4));
      return { before: blank, after: median(x.data), shadow, off: off / Math.max(1, shadow), edge };
    },
    [[...after], [...before]],
  );
  console.log(`       ${JSON.stringify(m)}`);
  check(`blank card: ${m.before} on screen, ${m.after} on paper`, m.before < 245 && m.after === 255, m);
  check(`shadows are still there (${m.shadow} dots, ${(m.off * 100).toFixed(1)} % from their strength on screen)`, m.shadow > 500 && m.off < 0.04, m);
  check(`no box round the card (darkest near its edge: ${m.edge})`, m.edge >= 252, m);

  // ---- a red folded card with a long message
  await page.evaluate(() => window.__store.getState().updateProject((d) => void (d.background.color = '#8c2f2f')));
  await page.evaluate(() => window.__projectIO.engine.whenIdle());
  await open();
  await dialog.getByRole('radio', { name: 'Folded card' }).click();
  await dialog.getByPlaceholder(/Merry Christmas/).fill('Merry Christmas, dear Grandma!\nWe made this one ourselves. The star was the hardest part, and the glue is still on the kitchen table. Lots of love from all of us.');
  const pics = pdfPictures(await save('red-folded.pdf'));
  check(`red folded card: front, back, two inside pages and the message (${pics.length} pictures)`, pics.length === 5, pics.length);
  pics.forEach((p, i) => writeFileSync(join(OUT, `red-folded-picture-${i + 1}.jpg`), p));
  await close();
  check(`no page errors (${errors.length})`, errors.length === 0, errors);
} finally {
  await browser.close();
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
