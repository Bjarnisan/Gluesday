#!/usr/bin/env node
/**
 * A photo whose colours are changed in the worker (color/adjustAside.ts) is the one the page makes, byte for byte: an ordinary photo, a
 * see-through cut-out, one that lies on its side in its file (EXIF), one of four megapixels; several values, two papers, asked for at once
 * and one after the other. Where the worker cannot be used the page does it.
 *
 *   node tests/ui/photocolour.mjs --base http://127.0.0.1:5173 [--browser <chromium>]
 */
import { chromium } from 'playwright-core';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const browser = await chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] });
const page = await browser.newPage();
await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '' }));
await page.goto(String(opt('base', 'http://127.0.0.1:5173')));
await page.waitForFunction(() => window.__projectIO);
const out = await page.evaluate(async () => {
  const { adjustedAside } = await import('/src/color/adjustAside.ts'), { applyAdjust } = await import('/src/color/adjust.ts'), said = [];
  const draw = async (w, h, type, clear) => {
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
    let s = w + h;
    const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    if (!clear) { g.fillStyle = '#9ab'; g.fillRect(0, 0, w, h); }
    for (let k = 0; k < 600; k++) { g.fillStyle = `hsl(${360 * rnd()} 70% ${100 * rnd()}% / ${clear ? rnd() : 1})`; g.beginPath(); g.ellipse(w * rnd(), h * rnd(), 0.15 * w * rnd(), 0.15 * h * rnd(), rnd(), 0, 7); g.fill(); }
    return c.convertToBlob({ type, quality: 0.88 });
  };
  /** The same JPEG with a note in it that it lies on its side. */
  const turned = async (jpg) => {
    const b = new Uint8Array(await jpg.arrayBuffer()), exif = new Uint8Array([0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 77, 77, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
    return new Blob([b.slice(0, 2), exif, b.slice(2)], { type: 'image/jpeg' });
  };
  const pixels = (image) => { const c = new OffscreenCanvas(image.width, image.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0); return g.getImageData(0, 0, image.width, image.height); };
  const here = async (blob, adjust, condition) => {
    const bmp = await createImageBitmap(blob), c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    const img = g.getImageData(0, 0, bmp.width, bmp.height);
    applyAdjust(img.data, adjust, condition);
    g.putImageData(img, 0, 0);
    return createImageBitmap(c);
  };
  const photo = await draw(1200, 900, 'image/jpeg'), files = { 'a photo': photo, 'a see-through picture': await draw(500, 700, 'image/png', true), 'one on its side': await turned(photo), 'four megapixels': await draw(2400, 1700, 'image/jpeg') };
  const edits = [{ colour: 60 }, { colour: 62 }, { brightness: -30, contrast: 40, warmth: 25 }, { shadows: 50, highlights: -40, cast: 30 }];
  for (const [name, blob] of Object.entries(files)) {
    const asked = edits.flatMap((e) => ['crpc1', null].map((c) => [e, c])), got = await Promise.all(asked.map(([e, c]) => adjustedAside(name, blob, e, c)));
    let off = 0, same = true;
    const plain = pixels(await createImageBitmap(blob));
    for (const [i, [e, c]] of asked.entries()) {
      if (!got[i]) { same = false; continue; }
      const a = pixels(got[i]), b = pixels(await here(blob, e, c));
      if (a.width !== b.width || a.height !== b.height) same = false;
      for (let k = 0; k < b.data.length; k++) if (a.data[k] !== b.data[k]) { same = false; break; }
      for (let k = 0; k < b.data.length; k += 97) if (a.data[k] !== plain.data[k]) { off++; break; }
    }
    said.push([`${name}: eight changes, every byte as on the page`, same], [`${name}: and they do change it`, off === asked.length]);
    if (name === 'one on its side') said.push(['one on its side stands upright', got[0].width < got[0].height]);
  }
  return said;
});
let failed = 0;
for (const [what, ok] of out) { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); }
console.log(failed ? `\n${failed} failed` : '\nall well');
await browser.close();
process.exit(failed ? 1 : 0);
