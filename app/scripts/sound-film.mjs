#!/usr/bin/env node
/**
 * EXPERIMENT (sound of paper). With a dev server running:
 *   node scripts/sound-film.mjs <url> <out folder> [sheet|film|page|all]
 * Writes the sound sheet and its numbers, the two films with sound, and checks them by decoding their sound again.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:5173';
const out = process.argv[3] ?? 'sound-out';
const what = process.argv[4] ?? 'all';
mkdirSync(join(out, 'stills'), { recursive: true });
const data = (u) => Buffer.from(u.split(',')[1], 'base64');

/** Runs in the page: a card made one edit at a time (its undo history is the film's story), every piece by a master's hand. */
async function makeCard() {
  const load = (p) => import(/* @vite-ignore */ p);
  const [factory, craft, sticker, draw, drawTool, glitter] = await Promise.all(
    ['/src/model/factory.ts', '/src/craftbox/model.ts', '/src/model/sticker.ts', '/src/ui/viewport/DrawSurface.tsx', '/src/ui/viewport/drawStore.ts', '/src/glitter/actions.ts'].map(load),
  );
  const store = window.__store;
  const st = () => store.getState();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const blank = factory.createProject({ name: 'Christmas card' });
  blank.background.color = '#f3ead6';
  store.setState({ project: blank, past: [], future: [] });
  await sleep(600);
  const P = () => st().project;
  const add = async (layer, more = {}, at = {}, cut = {}) => {
    const l = { ...layer, ...more, transform: { ...layer.transform, ...at } };
    l.look = { ...l.look, cut: { ...l.look?.cut, skill: 0.75, ...cut } };
    st().updateProject((d) => void d.layers.push(structuredClone(l)), { label: `Add ${l.name}` });
    await sleep(700);
    return l;
  };
  const shape = (kind, color, x, y, w, h, name, more = {}, cut = {}) => add(factory.createShapeLayer(P(), kind, color), { width: w, height: h, name, ...more }, { x, y }, cut);
  const thing = (kind, x, y, more = {}) => add(craft.createCraftLayer(kind, x, y, more));

  await shape('rect', '#f7f5ee', 750, 1780, 1350, 380, 'Snow', {}, { tool: 'torn' });
  await shape('polygon', '#2f7046', 620, 1130, 620, 900, 'Tree', { points: [[0, -450], [170, -170], [80, -170], [260, 110], [150, 110], [310, 390], [-310, 390], [-150, 110], [-260, 110], [-80, -170], [-170, -170]] });
  await shape('rect', '#7a5134', 620, 1600, 150, 190, 'Trunk');
  await shape('star', '#eab23a', 620, 620, 290, 290, 'Star');
  await shape('circle', '#c4352f', 1160, 700, 340, 340, 'Bauble');
  await add(factory.createTapeLayer(P(), 1160, 500, -0.35), { tape: 'washi', color: '#7fb6c9', lengthMm: 34, widthMm: 12 });
  await thing('button', 560, 1040, { color: '#c4352f', sizeMm: 13 });
  await thing('button', 720, 1300, { color: '#eab23a', sizeMm: 13 });
  await add(factory.createTextLayer(P(), 'GOD JUL', { balance: false }), { sizeMm: 17 }, { x: 750, y: 230 });
  const glue = factory.createGlueLayer(P());
  const wave = Array.from({ length: 25 }, (_, i) => [960 + i * 15, 1130 + 45 * Math.sin((i / 24) * Math.PI * 4)]);
  await add(glue, { glue: 'pva', wet: true, strokes: [{ points: wave, widthMm: 7 }] });
  await sleep(700);
  const prefs = (await load('/src/ui/panels/toolPrefs.ts')).useToolPrefs.getState();
  prefs.set({ glitterAmount: 1.5 });
  const perMm = P().canvas.dpi / 25.4;
  await glitter.pourGlitter({ path: wave.map(([x, y]) => [x / perMm, y / perMm]) });
  await sleep(900);
  await add(factory.createTextLayer(P(), 'fra oss alle'), { sizeMm: 8, written: { v: 1, tool: 'pencil' }, palette: ['#33333a'], colorMode: 'single' }, { x: 760, y: 1900 });
  drawTool.useDraw.getState().set({ tool: 'crayon', color: '#2f5f9e', widthMm: 3 });
  draw.addStroke(Array.from({ length: 25 }, (_, i) => [960 + i * 16, 1420 + 40 * Math.sin((i / 24) * Math.PI * 6)]));
  await sleep(700);
  await shape('heart', '#d0365f', 1200, 1620, 230, 220, 'Heart sticker', { sticker: { ...sticker.DEFAULT_STICKER } });
  await sleep(2000);
}

/** Runs in the page: decode the film's sound again and say what is in it. */
async function listen(b64) {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes.slice().buffer);
  const L = audio.getChannelData(0), R = audio.getChannelData(1);
  let peak = 0, sum = 0, loud = 0, diff = 0;
  const perSecond = [];
  let s = 0;
  for (let i = 0; i < L.length; i++) {
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    sum += L[i] ** 2 + R[i] ** 2;
    diff += (L[i] - R[i]) ** 2;
    s += L[i] ** 2 + R[i] ** 2;
    if (Math.abs(L[i]) > 0.01) loud++;
    if (i % 48000 === 47999) (perSecond.push(+(10 * Math.log10(s / 96000 + 1e-12)).toFixed(0)), (s = 0));
  }
  const video = document.createElement('video');
  video.src = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }));
  video.volume = 0.01;
  await new Promise((ok, bad) => ((video.onloadeddata = ok), (video.onerror = () => bad(new Error('video does not load')))));
  await video.play();
  await new Promise((r) => setTimeout(r, 1500));
  const r = { audioSeconds: +audio.duration.toFixed(2), videoSeconds: +video.duration.toFixed(2), width: video.videoWidth, peakDb: +(20 * Math.log10(peak)).toFixed(1), rmsDb: +(10 * Math.log10(sum / (2 * L.length))).toFixed(1), shareAbove40dB: +(loud / L.length).toFixed(2), stereo: diff > 0.01 * sum, audioBytesDecodedByPlayer: video.webkitAudioDecodedByteCount, perSecondDb: perSecond.join(' ') };
  video.pause();
  return r;
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '{}' }));

  if (what === 'page' || what === 'all') {
    await page.goto(`${url}/sound.html`, { waitUntil: 'load', timeout: 180000 });
    await page.getByRole('button', { name: 'Scissor snip, Daycare' }).click();
    console.log('before the switch:', await page.textContent('#state'));
    await page.getByLabel('Sound', { exact: true }).check();
    for (const name of ['Scissor snip, Daycare', 'Button, Master paper artist', 'The card plays its tune, Weekend crafter']) await page.getByRole('button', { name }).click();
    await page.getByLabel('Mute').check();
    console.log('muted:', await page.textContent('#state'));
    await page.getByLabel('Mute').uncheck();
    await page.screenshot({ path: join(out, 'sound-page.png') });
  }
  if (what === 'sheet' || what === 'all') {
    await page.goto(`${url}/sound.html`, { waitUntil: 'load', timeout: 180000 });
    const r = await page.evaluate(async () => (await import('/src/sound/sheet.ts')).sheet());
    writeFileSync(join(out, 'sound-sheet.png'), data(r.png));
    writeFileSync(join(out, 'sound-numbers.json'), JSON.stringify({ sounds: r.rows, tunes: r.tunes }, null, 1));
    console.table(r.rows);
    console.table(r.tunes);
  }
  if (what === 'film' || what === 'all') {
    await page.goto(`${url}/?theme=kraft`, { waitUntil: 'load', timeout: 180000 });
    await page.getByText('Show me an example').click({ timeout: 180000 });
    await page.waitForFunction(() => window.__store.getState().project.layers.length > 3, null, { timeout: 120000 });
    await page.waitForTimeout(5000);
    await page.evaluate(makeCard);
    const r = await page.evaluate(async () => {
      const { soundFilms } = await import('/src/sound/demo.ts');
      const s = window.__store.getState();
      const made = await soundFilms([...s.past.map((e) => e.project), s.project], { skill: 0.75, seconds: 18 });
      const b64 = (u8) => {
        let bin = '';
        for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
        return btoa(bin);
      };
      return { ...made, film: b64(made.film), daycare: b64(made.daycare) };
    });
    writeFileSync(join(out, 'sound-film.webm'), Buffer.from(r.film, 'base64'));
    writeFileSync(join(out, 'sound-tune-daycare.webm'), Buffer.from(r.daycare, 'base64'));
    for (const [i, s] of r.stills.entries()) writeFileSync(join(out, 'stills', `${String(i).padStart(2, '0')}.jpg`), data(s.url));
    console.log(r.stills.map((s, i) => `${i}: ${s.name}`).join('\n'));
    console.table(r.cuts);
    console.log({ seconds: r.seconds, filmSeconds: r.filmSeconds, events: r.events, peakDb: r.peakDb, lufs: r.lufs, ms: Math.round(r.ms), MB: (r.film.length * 0.75) / 1e6 });
    console.log('film, decoded again:', await page.evaluate(listen, r.film));
    console.log('daycare, decoded again:', await page.evaluate(listen, r.daycare));
  }
} finally {
  await browser.close();
}
