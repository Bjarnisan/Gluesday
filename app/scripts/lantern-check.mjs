// EXPERIMENT (lantern): does the film decode? node scripts/lantern-check.mjs <film.webm> <out.png> <seconds>
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';

const [file, out, at] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage();
  const r = await page.evaluate(async ([b64, t]) => {
    const v = document.createElement('video');
    v.muted = true;
    v.src = URL.createObjectURL(await (await fetch('data:video/webm;base64,' + b64)).blob());
    await new Promise((ok, no) => ((v.onloadeddata = ok), (v.onerror = no)));
    v.currentTime = t;
    await new Promise((ok) => (v.onseeked = ok));
    const c = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight });
    c.getContext('2d').drawImage(v, 0, 0);
    return { info: `${v.videoWidth}x${v.videoHeight} ${v.duration}s`, url: c.toDataURL() };
  }, [readFileSync(file).toString('base64'), +at]);
  console.log(r.info);
  writeFileSync(out, Buffer.from(r.url.split(',')[1], 'base64'));
} finally {
  await browser.close();
}
