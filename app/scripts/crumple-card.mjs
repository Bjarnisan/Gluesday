// EXPERIMENT (crumple it), step 1: the flat card, the hide-one variants and the piece masks. node scripts/crumple-card.mjs <dir>
// Needs a dev server serving app/ (CRUMPLE_URL, default http://127.0.0.1:5291).
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
const OUT = pathToFileURL((process.argv[2] ?? '.') + '/');
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto((process.env.CRUMPLE_URL ?? 'http://127.0.0.1:5291') + '/harness.html?scene=crumplecard&scale=1', { timeout: 180000 });
  await page.waitForFunction(() => window.__harnessDone === true, null, { timeout: 180000 });
  const imgs = await page.evaluate(async () => {
    if (window.__harnessError) return { err: window.__harnessError };
    const out = [];
    for (const img of document.querySelectorAll('img')) {
      const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
      c.getContext('2d').drawImage(img, 0, 0);
      const b = await c.convertToBlob({ type: 'image/png' });
      const u = new Uint8Array(await b.arrayBuffer());
      let s = '';
      for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
      out.push({ w: img.naturalWidth, h: img.naturalHeight, b64: btoa(s) });
    }
    return out;
  });
  if (imgs.err) throw new Error(imgs.err);
  // piece footprints: where the full card differs from the card with that group hidden
  const masks = await page.evaluate(async () => {
    const data = [...document.querySelectorAll('img')].map((img) => {
      const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, c.width, c.height);
    });
    const { width: W, height: H } = data[0];
    const enc = (u) => {
      let s = '';
      for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
      return btoa(s);
    };
    // R loose star, G glued paper pieces, B tape
    const rgb = new Uint8ClampedArray(W * H * 4);
    for (let p = 0; p < W * H; p++) {
      const d = (k) => Math.max(Math.abs(data[0].data[p * 4] - data[k].data[p * 4]), Math.abs(data[0].data[p * 4 + 1] - data[k].data[p * 4 + 1]), Math.abs(data[0].data[p * 4 + 2] - data[k].data[p * 4 + 2]));
      rgb[p * 4] = d(1) > 26 ? 255 : 0;
      rgb[p * 4 + 1] = d(3) > 26 || d(4) > 26 || d(5) > 26 ? 255 : 0;
      rgb[p * 4 + 2] = d(2) > 6 ? 255 : 0;
      rgb[p * 4 + 3] = 255;
    }
    const full = new OffscreenCanvas(W, H);
    full.getContext('2d').putImageData(new ImageData(rgb, W, H), 0, 0);
    const b = await full.convertToBlob({ type: 'image/png' });
    const small = new OffscreenCanvas(300, 420);
    const sg = small.getContext('2d');
    sg.drawImage(full, 0, 0, 300, 420);
    const sd = sg.getImageData(0, 0, 300, 420).data;
    const solid = new Uint8Array(300 * 420);
    for (let i = 0; i < solid.length; i++) solid[i] = Math.max(sd[i * 4], sd[i * 4 + 1], sd[i * 4 + 2] * 0.9);
    return { png: enc(new Uint8Array(await b.arrayBuffer())), solid: enc(solid) };
  });
  writeFileSync(new URL('masks.png', OUT), Buffer.from(masks.png, 'base64'));
  writeFileSync(new URL('solid.bin', OUT), Buffer.from(masks.solid, 'base64'));
  const names = ['full', 'loose', 'tape', 'tree', 'small', 'title'];
  imgs.forEach((im, i) => {
    writeFileSync(new URL(`card_${names[i]}.png`, OUT), Buffer.from(im.b64, 'base64'));
    console.log(names[i], im.w, im.h);
  });
} finally {
  await browser.close();
}
