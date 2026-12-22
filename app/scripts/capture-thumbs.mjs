#!/usr/bin/env node
/**
 * Render tab gallery thumbnails: one WebP per capture mode, cut from a harness render of the layered demo card.
 *
 *   node scripts/capture-thumbs.mjs                      # every mode the renderer ships today (phase A)
 *   node scripts/capture-thumbs.mjs --modes film,phone   # just these
 *   node scripts/capture-thumbs.mjs --check              # only report the sizes of the files already there
 *
 * Writes public/capture-thumbs/<mode>.webp (the panels' THUMB_FILES names). The gallery shows them at 96 x 64 CSS px
 * (object-fit cover, 3:2), so they are 192 x 128 px for 2x screens. UI-M2: each mode gets the window and the setting
 * that show its signature at tile size (the same window everywhere made five near-identical tiles): Clean the whole
 * scene crisp; Modern camera the raised lettering with depth of field; Phone the bright bauble's halo on the dark sky;
 * Film the bauble at 1:1 with Lots of grain; Scanner the card's lettered corner on the white lid. Rendered at export quality
 * (scale 0.5, fixed ids and seeds, the default light rig) and downscaled in the browser.
 *
 * Budget: all thumbnails together <= 250 KB (exit code 1 when over).
 * Requires the Vite dev server on http://localhost:5173 (npm run dev) and Microsoft Edge (playwright-core, no download).
 */
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'public', 'capture-thumbs');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const base = opt('base', 'http://localhost:5173');
/** The modes whose look the renderer draws (render/capture/caps.ts SHIPPED_FEATURES). */
const SHIPPED_MODES = ['clean', 'camera', 'phone', 'film', 'scanner', 'vhs', 'crt', 'retro', 'render', 'antique'];
const modes = (opt('modes', SHIPPED_MODES.join(',')) ?? '').split(',').filter(Boolean);
const W = 192;
const H = 128;
const QUALITY = Number(opt('quality', '0.9'));
const BUDGET = 250 * 1024;
/**
 * Per mode: the harness look (+ capture fields) and the 3:2 window in fractions of the rendered frame: centre x,
 * centre y, width (height = width * 2/3 in px). Film's window is ~1:1 px (192 of a 750 px frame) so its grain reads.
 */
const LOOKS = {
  clean: { capture: 'clean', extra: '', win: { cx: 0.5, cy: 0.6, w: 0.86 } },
  camera: { capture: 'camera.dslr', extra: '&c.camera.depthOfField=0.7', win: { cx: 0.45, cy: 0.74, w: 0.7 } },
  phone: { capture: 'phone', extra: '', win: { cx: 0.7, cy: 0.62, w: 0.4 } },
  film: { capture: 'film.highspeed', extra: '', win: { cx: 0.7, cy: 0.6, w: 0.26 } },
  scanner: { capture: 'scanner.colour', extra: '&c.scanner.showBed=true', win: { cx: 0.3, cy: 0.9, w: 0.6 } },
  vhs: { capture: 'vhs', extra: '&c.vhs.recOsd=true&c.vhs.stamp.show=false', win: { cx: 0.5, cy: 0.2, w: 0.9 } },
  crt: { capture: 'crt', extra: '', win: { cx: 0.5, cy: 0.6, w: 0.86 } },
  retro: { capture: 'retro', extra: '', win: { cx: 0.7, cy: 0.62, w: 0.55 } },
  render: { capture: 'render', extra: '', win: { cx: 0.5, cy: 0.55, w: 1 } },
  antique: { capture: 'antique', extra: '', win: { cx: 0.5, cy: 0.6, w: 0.86 } },
};

function report() {
  let total = 0;
  for (const f of readdirSync(outDir).filter((n) => n.endsWith('.webp')).sort()) {
    const s = statSync(join(outDir, f)).size;
    total += s;
    console.log(`  ${f.padEnd(16)} ${(s / 1024).toFixed(1)} KB`);
  }
  console.log(`total ${(total / 1024).toFixed(1)} KB (budget ${BUDGET / 1024} KB)`);
  return total;
}

mkdirSync(outDir, { recursive: true });
if (args.includes('--check')) process.exit(report() > BUDGET ? 1 : 0);

const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'],
});
let failed = false;
try {
  for (const mode of modes) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
    const look = LOOKS[mode] ?? { capture: mode, extra: '', win: LOOKS.clean.win };
    const url = `${base}/harness.html?scene=capture&capture=${encodeURIComponent(look.capture)}${look.extra}&ids=fixed&rig=1&scale=0.5`;
    await page.goto(url, { waitUntil: 'load', timeout: 300000 });
    await page.waitForFunction(() => window.__harnessDone === true, null, { timeout: 600000 });
    const err = await page.evaluate(() => window.__harnessError);
    if (err) {
      console.log(`${mode}: SCENE ERROR ${String(err).slice(0, 400)}`);
      failed = true;
      await page.close();
      continue;
    }
    const b64 = await page.evaluate(
      async ({ W, H, QUALITY, WINDOW }) => {
        const img = document.querySelector('figure img');
        if (!img) return null;
        await img.decode();
        const iw = img.naturalWidth;
        const ih = img.naturalHeight;
        const sw = Math.round(iw * WINDOW.w);
        const sh = Math.round((sw * H) / W);
        const sx = Math.round(iw * WINDOW.cx - sw / 2);
        const sy = Math.max(0, Math.min(ih - sh, Math.round(ih * WINDOW.cy - sh / 2)));
        // two halving steps before the last draw: a box-like downscale (keeps grain / noise / blocks honest)
        let src = img;
        let w = sw;
        let h = sh;
        let x = sx;
        let y = sy;
        while (w / 2 >= W * 1.5) {
          const c = document.createElement('canvas');
          c.width = Math.round(w / 2);
          c.height = Math.round(h / 2);
          const g = c.getContext('2d');
          g.imageSmoothingQuality = 'high';
          g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
          src = c;
          w = c.width;
          h = c.height;
          x = 0;
          y = 0;
        }
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(src, x, y, w, h, 0, 0, W, H);
        return c.toDataURL('image/webp', QUALITY).split(',')[1];
      },
      { W, H, QUALITY, WINDOW: look.win },
    );
    await page.close();
    if (!b64) {
      console.log(`${mode}: no image`);
      failed = true;
      continue;
    }
    const file = join(outDir, `${mode}.webp`);
    writeFileSync(file, Buffer.from(b64, 'base64'));
    console.log(`${mode} -> ${file}`);
  }
} finally {
  await browser.close();
}
const total = report();
if (total > BUDGET) {
  console.log('OVER BUDGET');
  failed = true;
}
process.exit(failed ? 1 : 0);
