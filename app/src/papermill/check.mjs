// EXPERIMENT (paper mill): does the written film play? node src/papermill/check.mjs <film.webm> <out folder>
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';

const [file, dir] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage();
  const r = await page.evaluate(async (b64) => {
    const v = document.createElement('video');
    v.muted = true;
    v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'video/webm' }));
    await new Promise((res, rej) => ((v.onloadeddata = res), (v.onerror = () => rej(new Error('cannot play')))));
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const shots = [];
    for (const t of [6.1, 16.3]) {
      v.currentTime = t;
      await new Promise((res) => (v.onseeked = res));
      c.getContext('2d').drawImage(v, 0, 0);
      shots.push(c.toDataURL('image/png'));
    }
    return { duration: v.duration, width: c.width, height: c.height, shots };
  }, readFileSync(file).toString('base64'));
  console.log(`plays: ${r.width}x${r.height}, ${r.duration} s`);
  r.shots.forEach((u, i) => writeFileSync(`${dir}/decoded-${i}.png`, Buffer.from(u.slice(u.indexOf(',') + 1), 'base64')));
} finally {
  await browser.close();
}
