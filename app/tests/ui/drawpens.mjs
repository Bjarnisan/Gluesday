/**
 * Drawings straight on an empty card, with every pen: a later stroke leaves the earlier ones and the paper beside it
 * alone, and no pen comes out black. (They were drawn with blending off when nothing but drawings lay on the card:
 * felt-tip brought a pale box, crayon and pencil went black.)
 *   node tests/ui/drawpens.mjs [--base http://localhost:5173] [--out dir]
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const arg = (name, or) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : or);
const base = arg('--base', 'http://localhost:5173');
const out = arg('--out', '');
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'] });
let bad = 0;
const check = (ok, what) => (console.log(ok ? 'ok ' : 'BAD', what), ok || bad++);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  // (the addresses the page itself loaded: another one would be a second copy of the module)
  const urls = {};
  page.on('request', (r) => {
    const m = /\/src\/(.*?\.tsx?)/.exec(r.url());
    if (m) urls[m[1]] = r.url();
  });
  await page.goto(`${base}/?demo=1`);
  await page.waitForFunction(() => window.__engine?.getProject()?.layers.length > 0, null, { timeout: 120000 });
  await page.waitForFunction(() => !/Stirring|Mixing the paste|shaders/.test(document.body.innerText), null, { timeout: 180000 });
  for (const tool of ['felt', 'crayon', 'pencil', 'poster']) {
    const at = await page.evaluate(async ({ urls, tool }) => {
      const load = (p) => import(urls[p] ?? `/src/${p}`);
      const [F, D, S] = await Promise.all([load('model/factory.ts'), load('ui/viewport/DrawSurface.tsx'), load('ui/viewport/drawStore.ts')]);
      S.useDraw.setState({ tool, color: '#1d9a4a', widthMm: 3 });
      const p = F.createProject({ styleId: 'cutglue' });
      p.layers = [];
      window.__store.getState().setProject(p);
      const { widthPx: W, heightPx: H } = p.canvas;
      const line = (a, b) => Array.from({ length: 25 }, (_, i) => [W * (a[0] + ((b[0] - a[0]) * i) / 24), H * (a[1] + ((b[1] - a[1]) * i) / 24), 0.5]);
      D.addStroke(line([0.2, 0.3], [0.8, 0.6]));
      await new Promise((r) => setTimeout(r, 500));
      D.addStroke(line([0.2, 0.6], [0.8, 0.3]));
      await window.__engine.whenIdle();
      await new Promise((r) => setTimeout(r, 2500));
      return window.__store.getState().project.layers.length;
    }, { urls, tool });
    check(at === 1, `${tool}: one drawing`);
    const shot = await page.screenshot(out ? { path: join(out, `${tool}.png`) } : {});
    const seen = await page.evaluate(async (b64) => {
      const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = new OffscreenCanvas(im.width, im.height).getContext('2d');
      c.drawImage(im, 0, 0);
      // the card on the screen: 255..755 x 110..810
      const px = (u, v, r) => {
        const d = c.getImageData(Math.round(255 + 500 * u) - r, Math.round(110 + 700 * v) - r, 2 * r + 1, 2 * r + 1).data;
        let sum = 0, least = 255, green = 0;
        for (let i = 0; i < d.length; i += 4) {
          sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
          least = Math.min(least, d[i + 1]);
          green = Math.max(green, d[i + 1] - d[i]);
        }
        return { mean: sum / (d.length / 4), least, green };
      };
      return { inside: px(0.5, 0.33, 4).mean, outside: px(0.5, 0.27, 4).mean, first: px(0.35, 0.375, 6), second: px(0.35, 0.525, 6) };
    }, shot.toString('base64'));
    check(Math.abs(seen.inside - seen.outside) < 2.5, `${tool}: no box beside the line (${seen.inside.toFixed(1)} and ${seen.outside.toFixed(1)})`);
    check(seen.first.green > 15 && seen.second.green > 15, `${tool}: both lines are there (${seen.first.green}, ${seen.second.green})`);
    check(seen.first.least > 60 && seen.second.least > 60, `${tool}: nothing black (${seen.first.least}, ${seen.second.least})`);
  }
} finally {
  await browser.close();
}
console.log(bad ? `RESULT: ${bad} wrong` : 'RESULT: all right');
process.exit(bad ? 1 : 0);
