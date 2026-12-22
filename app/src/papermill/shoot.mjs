// EXPERIMENT (paper mill): opens papermill.html in headless Edge and saves what it made.
//   node src/papermill/shoot.mjs "mode=stills" <out folder>
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const [query = 'mode=stills', dir = '.'] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] });
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (m) => (m.type() === 'error' || m.text().startsWith('made') || m.text().startsWith('mill')) && console.log(m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('[pageerror] ' + e.message));
  await page.goto(`http://localhost:5291/papermill.html?${query}`, { timeout: 120000 });
  await page.waitForFunction(() => window.__done === true, null, { timeout: 900000, polling: 1000 });
  const error = await page.evaluate(() => window.__error);
  if (error) (console.log('PAGE ERROR: ' + error), (failed = true));
  const names = await page.evaluate(() => Object.keys(window.__mill));
  for (const n of names) {
    const url = await page.evaluate((k) => window.__mill[k], n);
    const ext = url.startsWith('data:video/webm') ? 'webm' : 'png';
    writeFileSync(`${dir}/${n}.${ext}`, Buffer.from(url.slice(url.indexOf('base64,') + 7), 'base64'));
  }
  console.log('saved ' + names.join(', '));
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
