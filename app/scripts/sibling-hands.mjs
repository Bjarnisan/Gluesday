#!/usr/bin/env node
// EXPERIMENT (little sibling): bakes public/sibling/hand-*.png from the harness scene siblingHands by keying the green card away.
//   node scripts/sibling-hands.mjs [--base http://localhost:5271]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const i = process.argv.indexOf('--base');
const base = i >= 0 ? process.argv[i + 1] : 'http://localhost:5271';
const out = fileURLToPath(new URL('../public/sibling/', import.meta.url));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`${base}/harness.html?scene=siblingHands&scale=0.5`, { timeout: 180000 });
  await page.waitForFunction(() => window.__harnessDone === true, null, { timeout: 180000 });
  const err = await page.evaluate(() => window.__harnessError);
  if (err) throw new Error(err);
  const sprites = await page.evaluate(() =>
    [...document.querySelectorAll('figure')].map((f) => {
      const img = f.querySelector('img');
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height);
      const a = d.data;
      // the card's own colour, read in a corner; "greenness" falls to zero on paper and stays high in shadowed card
      const green = (k) => a[k + 1] - Math.max(a[k], a[k + 2]);
      const corner = (8 * c.width + 8) * 4;
      const g0 = green(corner), lum0 = a[corner + 1];
      for (let k = 0; k < a.length; k += 4) {
        const t = Math.min(1, Math.max(0, green(k) / g0));
        if (t > 0.55) {
          // card (possibly in the hand's shadow): only the shadow stays
          const shade = Math.max(0, 1 - a[k + 1] / lum0 - 0.03);
          a[k] = a[k + 1] = a[k + 2] = 0;
          a[k + 3] = Math.round(Math.min(1, shade * 1.4) * 255);
        } else if (t > 0.02) {
          // soft edge: unmix the green
          const al = 1 - t;
          a[k + 1] = Math.max(0, Math.min(255, (a[k + 1] - t * lum0) / al));
          a[k] = Math.min(255, a[k] / al);
          a[k + 2] = Math.min(255, a[k + 2] / al);
          a[k + 3] = Math.round(al * 255);
        }
      }
      // the outermost 3 px are the card's edge
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (x < 3 || y < 3 || x >= c.width - 3 || y >= c.height - 3) a[(y * c.width + x) * 4 + 3] = 0;
      g.putImageData(d, 0, 0);
      return { pose: f.querySelector('figcaption').textContent, url: c.toDataURL('image/png') };
    }),
  );
  for (const s of sprites) {
    writeFileSync(`${out}hand-${s.pose}.png`, Buffer.from(s.url.split(',')[1], 'base64'));
    console.log('wrote', s.pose);
  }
} finally {
  await browser.close();
}
