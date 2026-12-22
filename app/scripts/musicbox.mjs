#!/usr/bin/env node
/** EXPERIMENT (music box card): node scripts/musicbox.mjs <outDir> stills|film|samples|decode [--base http://localhost:5219] */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [out, what = 'stills'] = process.argv.slice(2);
const at = process.argv.indexOf('--base');
const base = at > 0 ? process.argv[at + 1] : 'http://localhost:5219';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });
const save = (name, b64) => writeFileSync(join(out, name), Buffer.from(b64, 'base64'));
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.log(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`${base}/musicbox.html?headless=1`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__musicbox, null, { timeout: 180000 });
  if (what === 'play') {
    // the toy itself: turn the knob, punch a hole, take it away again
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${base}/musicbox.html`, { waitUntil: 'load' });
    const bright = () => page.evaluate(() => document.getElementById('view').toDataURL());
    await page.waitForFunction(() => document.getElementById('view').getContext('2d').getImageData(5, 5, 1, 1).data[3] > 0, null, { timeout: 180000 });
    const px = (mmx, mmy) => [(mmx / 254) * 1280, (mmy / 254) * 1280];
    const before = await bright();
    await page.mouse.move(...px(183, 29));
    await page.mouse.down();
    for (let i = 1; i <= 24; i++) {
      const a = (i / 24) * 2 * Math.PI;
      await page.mouse.move(...px(166 + 17 * Math.cos(a), 29 + 17 * Math.sin(a)));
      await page.waitForTimeout(60);
    }
    await page.mouse.up();
    await page.waitForTimeout(600);
    const turned = await bright();
    await page.mouse.click(...px(212, 76));
    await page.waitForTimeout(12000);
    const punched = await bright();
    await page.screenshot({ path: join(out, 'toy.png') });
    console.log({ crankMovesStrip: before !== turned, clickPunches: turned !== punched });
  } else if (what === 'stills') {
    const only = [30, 100, 205, 275];
    const r = await page.evaluate((o) => window.__musicbox.film(undefined, o), only);
    r.stills.forEach((s, i) => save(`still-${only[i]}.png`, s));
    console.log(r.info);
  } else if (what === 'film') {
    const t0 = Date.now();
    const r = await page.evaluate(() => window.__musicbox.film());
    save('musicbox.webm', r.webm);
    save('musicbox-film.wav', r.wav);
    console.log(JSON.stringify(r.info), `${Math.round((Date.now() - t0) / 1000)} s`);
  } else if (what === 'samples') {
    for (const [name, tune, skill] of [['jingle-daycare', 'jingle', 0], ['jingle-kindergarten', 'jingle', 0.25], ['jingle-master', 'jingle', 0.75], ['card-master', 'card', 0.75]]) {
      save(`${name}.wav`, await page.evaluate(([t, s]) => window.__musicbox.sample(t, s), [tune, skill]));
    }
    for (const row of [0, 7, 14]) save(`tooth-${row}.wav`, await page.evaluate((r) => window.__musicbox.tooth(r), row));
  } else if (what === 'decode') {
    // does the film play, with sound? pictures taken from the file itself
    const b64 = readFileSync(join(out, 'musicbox.webm')).toString('base64');
    const r = await page.evaluate(async (data) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const audio = await new AudioContext({ sampleRate: 48000 }).decodeAudioData(bytes.slice().buffer);
      let peak = 0;
      for (const v of audio.getChannelData(0)) peak = Math.max(peak, Math.abs(v));
      const v = document.createElement('video');
      v.src = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }));
      await new Promise((ok, no) => ((v.onloadeddata = ok), (v.onerror = () => no(new Error('video error')))));
      const c = document.createElement('canvas');
      c.width = 1280; c.height = 720;
      const stills = [];
      for (const t of [1.6, 4.0, 8.6, 11.5]) {
        v.currentTime = t;
        await new Promise((ok) => (v.onseeked = ok));
        c.getContext('2d').drawImage(v, 0, 0);
        stills.push([t, c.toDataURL('image/png').split(',')[1]]);
      }
      return { info: { w: v.videoWidth, h: v.videoHeight, seconds: v.duration, audioSeconds: audio.duration, peak }, stills };
    }, b64);
    r.stills.forEach(([t, s]) => save(`film-at-${t}.png`, s));
    console.log(r.info);
  }
} finally {
  await browser.close();
}
