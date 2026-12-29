#!/usr/bin/env node
/**
 * The masks of image pieces (build/maskResample.ts) resampled as they always were: bit for bit the same on the graphics chip's
 * canvas and on one kept in memory (willReadFrequently), in the page and in a worker. Cut edges of saved cards must not move.
 *
 *   node tests/ui/maskread.mjs [--base http://localhost:5173] [--headless]
 *
 * Run it from app/. Needs the Vite dev server (it imports src/build/maskResample.ts as the dev server serves it). Opens a window by
 * default: a page without one may not draw on the chip at all, and then proves nothing. The masks are made from the sample photos
 * (public/samples): a soft one as a cut-out made by AI is, a hard-edged one as a selection drawn by hand, both at the size of the
 * photo and blown up to 4000 x 3000; each cut out at several places and sizes, as several pieces of one photo are, down to a few
 * hundred px, and one blown up. Every resample is compared with the chip's (the old maskCanvas: a plain 2D context) and with
 * the module's own resampleMask. Prints PASS or FAIL per check and how many values differ; the exit code is 1 on any FAIL.
 */
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1];
};
const BASE = String(opt('base', 'http://localhost:5173')).replace(/\/$/, '');
const PHOTOS = ['christmas-tree-presents.jpg', 'dog-corgi.jpg', 'portrait-man-outdoors.jpg'];

let failed = 0;
const check = (name, ok, info = '') => {
  if (!ok) failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${info ? `  ${info}` : ''}`);
};

/** In the page and in the worker alike: the masks, the cut-outs, and the three ways to resample them. */
const RUN = async ({ origin, photos }) => {
  const M = await import(`${origin}/src/build/maskResample.ts`);
  // the old maskCanvas: the same picture on a plain 2D context (on the chip, where the browser has one)
  const chipCanvas = (m, read = false) => {
    const c = new OffscreenCanvas(m.width, m.height), g = c.getContext('2d', read ? { willReadFrequently: true } : undefined), img = g.createImageData(m.width, m.height);
    for (let i = 0, j = 0; i < m.data.length; i++, j += 4) (img.data[j] = img.data[j + 1] = img.data[j + 2] = 255), (img.data[j + 3] = m.data[i]);
    g.putImageData(img, 0, 0);
    return c;
  };
  const resampleFrom = (src, crop, w, h) => {
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = px[i * 4 + 3];
    return out;
  };
  /** One byte per pixel from a picture: soft (an AI cut-out's matte) or hard (a selection drawn by hand), at w x h. */
  const maskOf = async (url, soft, W, H) => {
    const bmp = await createImageBitmap(await (await fetch(url)).blob());
    const w = W ?? bmp.width, h = H ?? bmp.height, c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data, data = new Uint8Array(w * h);
    if (soft) {
      // the subject where the picture is darker than its middle grey, with a soft edge some px wide
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += px[4 * i] + px[4 * i + 1] + px[4 * i + 2];
      const mid = sum / data.length / 3;
      for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, Math.round(128 + 3 * (mid - (px[4 * i] + px[4 * i + 1] + px[4 * i + 2]) / 3))));
      return { width: w, height: h, data };
    }
    // a hand-drawn selection: an uneven closed outline, filled
    const s = new OffscreenCanvas(w, h), q = s.getContext('2d', { willReadFrequently: true });
    q.beginPath();
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * 2 * Math.PI, r = 0.3 + 0.08 * Math.sin(5 * a) + 0.04 * Math.cos(11 * a);
      q[i ? 'lineTo' : 'moveTo'](w * (0.5 + r * Math.cos(a)), h * (0.5 + r * 0.9 * Math.sin(a)));
    }
    q.closePath();
    q.fill();
    const sp = q.getImageData(0, 0, w, h).data;
    for (let i = 0; i < data.length; i++) data[i] = sp[4 * i + 3];
    return { width: w, height: h, data };
  };
  const out = [];
  for (const p of photos)
    for (const soft of [true, false])
      for (const big of [false, true]) {
        const m = await maskOf(`${origin}/samples/${p}`, soft, big ? 4000 : undefined, big ? 3000 : undefined);
        const W = m.width, H = m.height;
        // several pieces of one photo, down to the sizes of a real card's pieces (a few hundred px), and one blown up
        const cuts = [
          [{ x: 0, y: 0, w: W, h: H }, Math.round(W * 0.18), Math.round(H * 0.29)],
          [{ x: W * 0.1, y: H * 0.2, w: W * 0.4, h: H * 0.5 }, 724, 861],
          [{ x: W * 0.45, y: H * 0.15, w: W * 0.35, h: H * 0.6 }, 637, 861],
          [{ x: W * 0.3, y: H * 0.6, w: W * 0.2, h: H * 0.12 }, 203, 124],
          [{ x: W * 0.52, y: H * 0.41, w: 120.5, h: 90.25 }, 600, 450],
        ];
        const chip = chipCanvas(m);
        const cpu = chipCanvas(m, true);
        for (const [crop, w, h] of cuts) {
          const t0 = performance.now(), a = resampleFrom(chip, crop, w, h), t1 = performance.now(), b = resampleFrom(cpu, crop, w, h), t2 = performance.now(), c = M.resampleMask(m, crop, w, h);
          let nb = 0, mb = 0, nc = 0, mc = 0;
          for (let i = 0; i < a.length; i++) {
            const d = Math.abs(a[i] - b[i]), e = Math.abs(a[i] - c[i]);
            if (d) (nb++, (mb = Math.max(mb, d)));
            if (e) (nc++, (mc = Math.max(mc, e)));
          }
          out.push({ tag: `${p} ${soft ? 'soft' : 'hard'} ${W}x${H} -> ${w}x${h}`, n: a.length, cpu: [nb, mb], module: [nc, mc], ms: [+(t1 - t0).toFixed(1), +(t2 - t1).toFixed(1)] });
        }
      }
  return out;
};

const browser = await chromium.launch({ channel: 'msedge', headless: args.includes('--headless'), args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
try {
  const page = await browser.newPage();
  // a page of the dev server's own, without the app: the module is imported from there
  await page.goto(`${BASE}/samples/SOURCES.md`);
  const gpu = await page.evaluate(() => { const g = new OffscreenCanvas(1, 1).getContext('webgl2'), x = g?.getExtension('WEBGL_debug_renderer_info'); return x ? String(g.getParameter(x.UNMASKED_RENDERER_WEBGL)) : 'none'; });
  console.log(`chip: ${gpu}`);
  const src = `(${RUN.toString()})`;
  const inPage = await page.evaluate(async ([s, a]) => (0, eval)(s)(a), [src, { origin: BASE, photos: PHOTOS }]);
  const inWorker = await page.evaluate(
    ([s, a]) =>
      new Promise((ok, no) => {
        const w = new Worker(URL.createObjectURL(new Blob([`const RUN = ${s}; onmessage = async (e) => { try { postMessage({ ok: await RUN(e.data) }); } catch (err) { postMessage({ err: String(err && err.stack || err) }); } };`], { type: 'text/javascript' })), { type: 'module' });
        w.onmessage = (e) => (e.data.err ? no(new Error(e.data.err)) : ok(e.data.ok));
        w.postMessage(a);
      }),
    [src, { origin: BASE, photos: PHOTOS }],
  );
  for (const [where, list] of [['page', inPage], ['worker', inWorker]]) {
    console.log(`${where}:`);
    for (const r of list) {
      check(`${where} ${r.tag}: the module resamples as the chip did`, r.module[0] === 0, r.module[0] ? `${r.module[0]} of ${r.n} values differ, by up to ${r.module[1]}` : '');
      console.log(`       in memory against the chip: ${r.cpu[0]} of ${r.n} values differ${r.cpu[0] ? `, by up to ${r.cpu[1]}` : ''}; ms chip ${r.ms[0]}, in memory ${r.ms[1]}`);
    }
  }
} finally {
  await browser.close();
}
console.log(failed ? `FAILED: ${failed}` : 'OK');
process.exit(failed ? 1 : 0);
