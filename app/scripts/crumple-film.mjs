// EXPERIMENT (crumple it): pictures and the film, headless Edge. A dev server must serve app/ (crumple.html).
//   node scripts/crumple-film.mjs <dir> frames 0,2,4     single film frames at those seconds
//   node scripts/crumple-film.mjs <dir> film             <dir>/crumple.webm
//   node scripts/crumple-film.mjs <dir> stills           print (skill 0.5) and close-ups (skill 0, 0.5, 1)
// <dir> holds card_*.png, masks.png and story_<skill>.bin. CRUMPLE_URL overrides http://127.0.0.1:5291.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [dir, mode = 'frames', arg = '0'] = process.argv.slice(2);
const base = process.env.CRUMPLE_URL ?? 'http://127.0.0.1:5291';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] });

async function open(skill) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => console.log(`[page] ${m.text()}`));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.route('**/crumple-data/*', (r) => r.fulfill({ body: readFileSync(`${dir}/${r.request().url().split('/').pop()}`) }));
  await page.goto(`${base}/crumple.html?skill=${skill}`);
  await page.waitForFunction(() => !!window.crumple, null, { timeout: 180000 });
  return page;
}
const save = (name, b64) => {
  writeFileSync(`${dir}/${name}`, Buffer.from(b64, 'base64'));
  console.log('saved', `${dir}/${name}`);
};

try {
  if (mode === 'stills') {
    for (const skill of arg === '0' ? ['0', '0.5', '1'] : arg.split(',')) {
      const page = await open(skill);
      save(`close_${skill}.png`, await page.evaluate(() => window.crumple.close(900, 900)));
      if (skill === '0.5') save('print_0.5.png', await page.evaluate(() => window.crumple.print(1500, 2100)));
      await page.close();
    }
  } else {
    const page = await open('0.5');
    if (mode === 'film') {
      page.setDefaultTimeout(0);
      save('crumple.webm', await page.evaluate(() => window.crumple.film(1280, 720, 3400000)));
    } else {
      for (const t of arg.split(',')) {
        save(`f_${t}.png`, await page.evaluate((s) => window.crumple.frame(s), Number(t)));
        console.log(`${await page.evaluate(() => window.crumple.timing())} ms`);
      }
    }
  }
} finally {
  await browser.close();
}
