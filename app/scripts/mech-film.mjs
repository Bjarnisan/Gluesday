/**
 * EXPERIMENT (paper mechanisms): records the film (or one still) with headless Edge from a running dev server.
 *   node scripts/mech-film.mjs <outDir> [port]                     film + stills
 *   node scripts/mech-film.mjs <outDir> [port] "0,0,0,0" <skill>   one still
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const [dir, port = '5211', pose, skill = '1'] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1260, height: 960 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`http://localhost:${port}/mech.html?${pose ? `still=${pose}&skill=${skill}` : 'film=1'}`, { timeout: 180000 });
  await page.waitForFunction(() => window.__done === true, null, { timeout: 900000 });
  if (pose) {
    const name = `still-${skill}-${pose.replaceAll(',', '_')}.png`;
    await page.screenshot({ path: join(dir, name) });
    console.log(join(dir, name));
  } else {
    const r = await page.evaluate(() => ({ film: window.__film, stills: window.__stills, info: window.__info }));
    console.log(r.info);
    if (r.film) writeFileSync(join(dir, 'mechanical.webm'), Buffer.from(r.film, 'base64'));
    (r.stills ?? []).forEach((s, i) => writeFileSync(join(dir, `film-${i}.png`), Buffer.from(s.split(',')[1], 'base64')));
  }
} finally {
  await browser.close();
}
