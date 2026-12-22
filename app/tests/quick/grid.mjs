#!/usr/bin/env node
/**
 * The grid of the quick card: every occasion at every level, real renders, plus the checks of docs/MINIMAL_VERSION.md 10.
 * Projects are made in memory only; every /api call is answered here, so nothing reaches a projects folder.
 *
 *   node tests/quick/grid.mjs --out <folder> [--base http://localhost:5203] [--themes birthday,wedding] [--levels weekend,god]
 *                             [--take 0] [--photo dog-corgi.jpg|cat-tabby.jpg, up to three with commas] [--words "..."] [--lang nb] [--scale 0.4]
 *                             [--salt 1] [--recipe framed]   the same with another seed, or with one layout
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const BASE = flag('base', 'http://localhost:5203'), OUT = flag('out', '.');
const LEVELS = flag('levels', 'daycare,kindergarten,weekend,master,god').split(',');
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
let bad = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.routeWebSocket(/localhost:\d+/, () => {});
  await page.route(/\/api\//, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"grid: no backend"}' }));
  page.setDefaultTimeout(180000);
  page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 400)));
  await page.goto(`${BASE}/`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__projectIO?.engine);
  await page.evaluate(() => window.__projectIO.engine.whenWarm());
  const themes = flag('themes') ? flag('themes').split(',') : await page.evaluate(async () => (await import('/src/quick/themes.ts')).QUICK_THEMES.map((t) => t.occasion.id));
  const tag = flag('tag', '');
  const cells = [];
  for (const theme of themes) {
    for (const skill of LEVELS) {
      const r = await page.evaluate(makeCard, { theme, skill, take: Number(flag('take', 0)), photo: flag('photo', null), words: flag('words', undefined), salt: Number(flag('salt', 0)), recipe: flag('recipe', undefined), font: flag('font', null), lang: flag('lang', 'en'), scale: Number(flag('scale', 0.4)) });
      const file = join(OUT, `${theme}-${skill}${tag}.png`);
      writeFileSync(file, Buffer.from(r.png.split(',')[1], 'base64'));
      cells.push({ file, theme, skill, recipe: r.recipe });
      if (r.problems.length) bad++;
      console.log(`${theme} ${skill}: ${r.recipe}, ${r.layers} pieces, letters ${r.caps.join('/')} mm, ${r.ms} ms${r.problems.length ? `  !! ${r.problems.join('; ')}` : ''}`);
    }
  }
  const w = Number(flag('cell', 250));
  const sheet = await browser.newPage({ viewport: { width: LEVELS.length * (w + 10) + 20, height: 800 } });
  await sheet.setContent(`<body style="margin:0;padding:10px;background:#5a3b24;font:14px 'Segoe UI';color:#fff"><div style="display:grid;grid-template-columns:repeat(${LEVELS.length},${w}px);gap:10px">${cells.map((c) => `<figure style="margin:0"><img style="width:100%;display:block" src="data:image/png;base64,${readFileSync(c.file).toString('base64')}"><figcaption>${c.theme}, ${c.skill} <span style="opacity:.6">${c.recipe}</span></figcaption></figure>`).join('')}</div></body>`);
  await sheet.waitForTimeout(400);
  await sheet.screenshot({ path: join(OUT, `grid${tag}.png`), fullPage: true });
} finally {
  await browser.close();
}
console.log(bad ? `${bad} cards with problems` : 'no problems');

async function makeCard({ theme, skill, take, photo, words, lang, scale, salt, recipe, font }) {
  const t0 = performance.now();
  const { engine: E, assets: A } = window.__projectIO;
  const { composeCard } = await import('/src/quick/composeCard.ts');
  const { ensureNote } = await import('/src/quick/note.ts');
  const photos = [];
  for (const one of photo ? photo.split(',') : []) {
    // "name+whole": the whole photo although it can be cut out
    const [photo, whole] = one.split('+');
    const asset = await A.putAsset(await (await fetch(`/samples/${photo}`)).blob(), 'source', photo);
    const p = { asset };
    photos.push(p);
    if (photo === 'dog-corgi.jpg' && !whole) {
      // traced by hand: stands in for the AI helper's cut-out
      const o = [[425,580],[450,573],[480,606],[560,590],[640,578],[680,505],[715,483],[750,503],[754,560],[747,650],[782,740],[802,830],[832,920],[852,1010],[872,1120],[890,1210],[924,1330],[920,1440],[942,1560],[946,1650],[912,1740],[898,1806],[800,1810],[780,1762],[620,1767],[590,1814],[498,1810],[494,1765],[528,1735],[516,1640],[523,1500],[558,1450],[538,1390],[523,1330],[498,1240],[468,1150],[438,1060],[423,960],[413,860],[423,770],[423,700],[433,650],[416,610]];
      const c = new OffscreenCanvas(asset.width, asset.height), g = c.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.beginPath(); o.forEach(([x, y]) => g.lineTo(x, y)); g.fill();
      const px = g.getImageData(0, 0, c.width, c.height).data, data = new Uint8Array(c.width * c.height);
      for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
      const mask = await A.putAsset(await A.maskToPngBlob({ width: c.width, height: c.height, data }), 'mask', 'outline.png', { parentId: asset.id });
      p.cutout = { mask, box: { x: 400, y: 470, w: 560, h: 1355 } };
    }
  }
  const project = composeCard({ theme, skill, take, photos, words, lang, salt, recipe });
  if (font) for (const l of project.layers) if (l.kind === 'text') l.fontId = font; // to compare letterings
  await ensureNote(project);
  E.setProject(project);
  await E.whenIdle();
  const mm = project.canvas.dpi / 25.4, W = project.canvas.widthPx / mm, H = project.canvas.heightPx / mm;
  const box = (id) => { const q = E.outlines(id).flat(); if (!q.length) return null; const xs = q.map((v) => v[0] / mm), ys = q.map((v) => v[1] / mm); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const problems = [], child = skill === 'daycare';
  const texts = project.layers.filter((l) => l.kind === 'text').map((l) => box(l.id)).filter(Boolean);
    const plain = (s) => s.replace(/\s/g, '').toUpperCase();
  const set = plain(project.layers.filter((l) => l.kind === 'text').map((l) => l.text).join('') + (project.quick.note?.lines ?? []).join('')), want = plain(words ?? project.quick.greeting);
  if (set !== want) problems.push(`the words are "${set}", not "${want}"`);
  for (const l of project.layers) {
    const b = box(l.id);
    if (!b) { problems.push(`${l.name} is empty`); continue; }
    const out = Math.max(-b[0], -b[1], b[2] - W, b[3] - H);
    if (out > (child ? 8 : 0) && !/Ground|strip/.test(l.name)) problems.push(`${l.name} ${out.toFixed(1)} mm outside`);
    if (!child && l.kind !== 'text' && !/Ground|strip|[Mm]at$|^Panel$|^Fine line$/.test(l.name)) for (const t of texts) { const ow = Math.min(b[2], t[2]) - Math.max(b[0], t[0]), oh = Math.min(b[3], t[3]) - Math.max(b[1], t[1]); if (ow > 0.5 && oh > 0.5) problems.push(`${l.name} over the words ${ow.toFixed(0)}x${oh.toFixed(0)}`); }
  }
  const blob = await E.exportPng(scale);
  const png = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
  return { png, problems, recipe: project.quick.recipe, layers: project.layers.length, caps: project.layers.filter((l) => l.kind === 'text').map((l) => l.sizeMm), ms: Math.round(performance.now() - t0) };
}
