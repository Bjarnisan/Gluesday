// EXPERIMENT (lantern): node scripts/lantern-shot.mjs <outDir> <card> <items...>   items: day night dark film at:<seconds>
import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [out, card, ...items] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  page.on('console', (m) => (m.type() === 'error' ? console.log('[error]', m.text()) : 0));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`http://localhost:5215/lantern.html?card=${card}`, { timeout: 180000 });
  await page.waitForFunction(() => window.__lantern || window.__lanternError, null, { timeout: 420000 });
  const err = await page.evaluate(() => window.__lanternError);
  if (err) throw new Error(err);
  console.log('card', await page.evaluate(() => window.__lantern.info));
  for (const it of items) {
    let b64, file;
    if (it === 'film') {
      b64 = await page.evaluate(() => window.__lantern.film());
      file = `${card}-film.webm`;
    } else {
      const at = it.startsWith('at:') ? +it.slice(3) : null;
      const url = await page.evaluate(([n, t]) => (t === null ? window.__lantern.still(n) : window.__lantern.at(t)), [it, at]);
      b64 = url.split(',')[1];
      file = `${card}-${it.replace(':', '')}.png`;
    }
    const buf = Buffer.from(b64, 'base64');
    writeFileSync(join(out, file), buf);
    console.log(file, (buf.length / 1024).toFixed(0), 'KB');
  }
} finally {
  await browser.close();
}
