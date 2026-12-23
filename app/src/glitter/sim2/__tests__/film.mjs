#!/usr/bin/env node
/**
 * Turns a folder of numbered PNG or JPEG frames into a WebM film with the browser's own recorder (Edge headless through
 * playwright-core: nothing is downloaded or installed).
 *   node film.mjs <frames folder> <out.webm> [fps=30] [kbit/s=1400] [every=1]
 * The recorder works in real time, so a film of N frames takes N / fps seconds to make.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const [dir, out, fpsArg, kbArg, everyArg] = process.argv.slice(2);
const fps = Number(fpsArg ?? 30);
const kb = Number(kbArg ?? 1400);
const every = Number(everyArg ?? 1);
const files = readdirSync(dir).filter((f) => f.endsWith('.png') || f.endsWith('.jpg')).sort().filter((_, i) => i % every === 0);
if (!files.length) throw new Error('no frames in ' + dir);

const mime = files[0].endsWith('.jpg') ? 'jpeg' : 'png';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage();
  await page.setContent('<canvas id="c"></canvas>');
  const first = readFileSync(join(dir, files[0])).toString('base64');
  await page.evaluate(
    async ({ b64, fps, kb, mime }) => {
      const img = new Image();
      img.src = 'data:image/' + mime + ';base64,' + b64;
      await img.decode();
      const c = document.getElementById('c');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const stream = c.captureStream(fps);
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: kb * 1000 });
      const chunks = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      window.__film = { ctx, rec, chunks };
      rec.start();
    },
    { b64: first, fps, kb, mime },
  );
  const gap = 1000 / fps;
  let next = Date.now() + gap;
  for (let i = 1; i < files.length; i++) {
    const b64 = readFileSync(join(dir, files[i])).toString('base64');
    await page.evaluate(async ([b, mime]) => {
      const img = new Image();
      img.src = 'data:image/' + mime + ';base64,' + b;
      await img.decode();
      window.__film.ctx.drawImage(img, 0, 0);
    }, [b64, mime]);
    const wait = next - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    next += gap;
  }
  await new Promise((r) => setTimeout(r, 400));
  const data = await page.evaluate(async () => {
    const { rec, chunks } = window.__film;
    await new Promise((r) => {
      rec.onstop = r;
      rec.stop();
    });
    const buf = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  writeFileSync(out, Buffer.from(data, 'base64'));
  console.log(`${out}: ${files.length} frames, ${(Buffer.from(data, 'base64').length / 1024).toFixed(0)} kB`);
} finally {
  await browser.close();
}
