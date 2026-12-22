#!/usr/bin/env node
/**
 * The toy theatre in the real app, in headless Edge: films and stills of two cards.
 *
 *   node scripts/theatre-film.mjs <out folder> [--card demo|dog] [--skill 0..1] [--stills 2,5,8] [--film name] [--base url]
 *
 * "demo" is the app's demo card; "dog" is built here from the sample dog photo, a house, trees and a moon.
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : def;
};
const card = opt('card', 'demo');
const skill = opt('skill', undefined);
const stills = opt('stills', '');
const film = opt('film', '');
const base = opt('base', 'http://localhost:5444');
const samples = Number(opt('samples', '16'));
const out = args[0];

/** Runs in the page: a card of one's own, made with the app's own pieces. */
async function dogCard() {
  const { putAsset, maskToPngBlob } = await import('/src/assets/assetStore.ts');
  const f = await import('/src/model/factory.ts');
  const { useStore } = await import('/src/state/store.ts');
  const blob = await (await fetch('/samples/dog-corgi.jpg')).blob();
  const bmp = await createImageBitmap(blob);
  const image = await putAsset(blob, 'source', 'dog.jpg');
  // (cut out by hand: the outline traced on a 1335 x 2000 view of the photo)
  const trace = [[418, 590], [432, 574], [478, 616], [530, 598], [600, 585], [640, 570], [675, 515], [720, 485], [748, 492], [754, 545], [742, 635], [750, 690], [780, 770], [800, 840], [835, 920], [855, 1030], [880, 1150], [892, 1250], [920, 1310], [928, 1420], [940, 1540], [945, 1640], [925, 1700], [900, 1750], [895, 1800], [860, 1812], [805, 1808], [790, 1770], [700, 1765], [620, 1775], [590, 1810], [540, 1815], [495, 1800], [498, 1770], [540, 1745], [515, 1650], [518, 1520], [540, 1430], [530, 1350], [500, 1270], [470, 1180], [460, 1100], [430, 1010], [415, 900], [420, 800], [440, 720], [425, 660]];
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, bmp.width, bmp.height);
  g.fillStyle = '#fff';
  g.beginPath();
  trace.forEach(([x, y]) => g.lineTo((x * bmp.width) / 1335, (y * bmp.height) / 2000));
  g.fill();
  const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
  const data = new Uint8ClampedArray(bmp.width * bmp.height);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
  const mask = await putAsset(await maskToPngBlob({ width: bmp.width, height: bmp.height, data }), 'mask', 'dog-mask.png', { parentId: image.id });

  const p = f.createProject({ name: 'Dog card' });
  p.assets[image.id] = image;
  p.assets[mask.id] = mask;
  p.background.color = '#24406b';
  delete p.background.paper.tint;
  const W = p.canvas.widthPx, H = p.canvas.heightPx;
  const add = (l, name, x, y, scale) => {
    l.name = name;
    l.transform = { ...l.transform, x: W * x, y: H * y, ...(scale ? { scale } : {}) };
    p.layers.push(l);
    return l;
  };
  add(f.createShapeLayer(p, 'crescent', '#f4d35e'), 'Moon', 0.8, 0.13, 0.5);
  add(f.createShapeLayer(p, 'house', '#c8452f'), 'House', 0.22, 0.5, 1.05);
  add(f.createShapeLayer(p, 'tree', '#2f7d4f'), 'Tree', 0.82, 0.55, 0.95);
  add(f.createShapeLayer(p, 'rabbit', '#e9e2d6'), 'Rabbit', 0.2, 0.71, 0.6);
  add(f.createImageLayer(p, { sourceAssetId: image.id, maskAssetId: mask.id, crop: { x: 0, y: 0, w: bmp.width, h: bmp.height }, fitFraction: 0.95, name: 'Dog' }), 'Dog', 0.56, 0.52);
  const t = f.createTextLayer(p, 'GOOD DOG');
  t.sizeMm = 13;
  add(t, 'GOOD DOG', 0.5, 0.9);
  useStore.getState().setProject(p, { savedName: null });
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 940 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(600000);
  page.on('console', (m) => (m.type() === 'error' || m.text().startsWith('theatre:')) && console.log(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`${base}/?demo=1&ids=fixed&view=full&theatre=1`, { waitUntil: 'load' });
  await page.getByTestId('theatre-button').waitFor();
  await page.waitForTimeout(2500);
  if (card === 'dog') {
    await page.evaluate(dogCard);
    await page.waitForTimeout(2500);
  }
  if (stills) {
    const res = await page.evaluate(async ({ times, skill, samples }) => {
      const { useStore } = await import('/src/state/store.ts');
      const { prepare } = await import('/src/theatre/show.ts');
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const before = JSON.stringify(useStore.getState().project);
      const s = await prepare(useStore.getState().project, canvas, { skill, maps: 2048 });
      const pictures = [];
      let ms = 0;
      for (const t of times) {
        const from = performance.now();
        s.draw(t, samples);
        s.renderer.gl.finish();
        ms += performance.now() - from;
        pictures.push(canvas.toDataURL('image/png').split(',')[1]);
      }
      const unchanged = before === JSON.stringify(useStore.getState().project);
      return { pictures, lines: s.play.lines, mistakes: s.play.mistakes, ms: ms / times.length, unchanged };
    }, { times: stills.split(',').map(Number), skill: skill === undefined ? undefined : Number(skill), samples });
    stills.split(',').forEach((t, i) => writeFileSync(join(out, `${card}-s${skill ?? 'card'}-t${t}.png`), Buffer.from(res.pictures[i], 'base64')));
    console.log(res.lines.join(' | '), '\nmistakes:', res.mistakes.join(', '), `\n${res.ms.toFixed(0)} ms a picture at ${samples} samples; card unchanged: ${res.unchanged}`);
  }
  if (film) {
    const from = Date.now();
    const res = await page.evaluate(async ({ skill, samples }) => {
      const { useStore } = await import('/src/state/store.ts');
      const { recordShow } = await import('/src/theatre/show.ts');
      const r = await recordShow(useStore.getState().project, { skill, samples });
      let s = '';
      for (let i = 0; i < r.bytes.length; i += 30000) s += String.fromCharCode(...r.bytes.subarray(i, i + 30000));
      return { b64: btoa(s), lines: r.lines, mistakes: r.mistakes };
    }, { skill: skill === undefined ? undefined : Number(skill), samples });
    writeFileSync(join(out, film), Buffer.from(res.b64, 'base64'));
    console.log(`${film}: ${(Buffer.from(res.b64, 'base64').length / 1e6).toFixed(1)} MB in ${((Date.now() - from) / 1000).toFixed(0)} s\n${res.lines.join(' | ')}\nmistakes: ${res.mistakes.join(', ')}`);
  }
} finally {
  await browser.close();
}
