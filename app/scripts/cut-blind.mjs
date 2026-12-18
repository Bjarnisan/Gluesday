#!/usr/bin/env node
/**
 * Blind geometry test set (design section 10.5, G17): matched binary silhouettes of REAL hand cuts and of OUR cuts.
 *
 *   node scripts/cut-blind.mjs [--base http://localhost:5173] [--out <dir>] [--key <dir>] [--seed 7]
 *                              [--real <real-set.json>] [--ours 60] [--max 512]
 *
 * Real tiles: only reference photos and scans whose manifest entry says realism_use "ground-truth" and capture "photo"
 * or "scan" (render-tagged and mood-only entries are refused). The real set (file, roi, px/mm, polarity, who) defaults
 * to "blindRealSet" in references/01-scissors-cuts/2026-12-calibration/targets.json. Each crop is thresholded (Otsu
 * on luminance; polarity from the set or from the border), split into pieces (connected components >= 100 mm^2, holes
 * kept) and framed black on white.
 * Our tiles: the gate fixtures (app/src/cut/__tests__/gateFixtures.ts) cut by the running dev server's code, every
 * tool and level, rasterised from the rings at the px/mm of a real crop (3-23 px/mm).
 * Both get the same blur (sigma .5 px), noise and framing. Output:
 *   <out>/tiles/tile-NNN.png        shuffled test set (about 60 ours + all real)
 *   <out>/calibration/real-NN.png   held-out labelled calibration (10 real only)
 *   <out>/calibration/ours-NN.png   held-out labelled calibration (10 ours only)
 *   <out>/sheet.html                the judge's sheet (questions per tile)
 *   <key>/key.json                  the key (kept in a separate folder: never show it to a judge)
 * Needs the Vite dev server (npm run dev). Uses Edge headless (playwright-core, no download).
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const refs = path.join(repo, 'references');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const base = opt('base', 'http://localhost:5173');
const out = path.resolve(opt('out', path.join(process.cwd(), 'blind')));
const keyDir = path.resolve(opt('key', out + '-key'));
const seed = parseInt(opt('seed', '7'), 10);
const nOurs = parseInt(opt('ours', '60'), 10);
const maxPx = parseInt(opt('max', '512'), 10);
const realSetPath = opt('real', path.join(refs, '01-scissors-cuts', '2026-12-calibration', 'targets.json'));

// ------------------------------------------------------------------ the real set (ground truth only)
const realSetRaw = JSON.parse(fs.readFileSync(realSetPath, 'utf8'));
const realSet = Array.isArray(realSetRaw) ? realSetRaw : realSetRaw.blindRealSet?.items ?? [];
const manifests = new Map();
function manifestEntry(abs) {
  const dir = path.dirname(abs);
  if (!manifests.has(dir)) {
    const mf = path.join(dir, 'manifest.json');
    manifests.set(dir, fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : []);
  }
  const list = manifests.get(dir);
  return (Array.isArray(list) ? list : list.items ?? []).find((e) => e.file === path.basename(abs));
}
const reals = [];
for (const r of realSet) {
  const abs = path.join(refs, r.file);
  if (!fs.existsSync(abs)) {
    console.log(`[real] missing ${r.file}`);
    continue;
  }
  const e = manifestEntry(abs);
  if (!e || e.realism_use !== 'ground-truth' || !['photo', 'scan'].includes(e.capture)) {
    console.log(`[real] refused ${r.file}: ${e ? `${e.capture} / ${e.realism_use}` : 'no manifest entry'} (only real ground-truth photos and scans)`);
    continue;
  }
  reals.push({ ...r, abs, dataUrl: `data:image/${abs.endsWith('.png') ? 'png' : 'jpeg'};base64,${fs.readFileSync(abs).toString('base64')}` });
}
console.log(`[real] ${reals.length} ground-truth sources`);

// ------------------------------------------------------------------ deterministic shuffle
let st = seed >>> 0;
const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`${base}/cutdebug.html?subject=circle&tools=laser&skills=1&scale=0.05`, { waitUntil: 'load', timeout: 180000 });
await page.waitForFunction(() => window.__harnessDone === true, null, { timeout: 180000 });
await page.addScriptTag({
  type: 'module',
  content: `
import { cutPiece } from '/src/cut/index.ts';
import { fixture } from '/src/cut/__tests__/gateFixtures.ts';
const blurNoise = (cv, seed) => {
  // same post for real and ours: sigma .5 px blur, mild noise, black on white
  const o = new OffscreenCanvas(cv.width, cv.height);
  const g = o.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height);
  g.filter = 'blur(0.5px)'; g.drawImage(cv, 0, 0); g.filter = 'none';
  const im = g.getImageData(0, 0, o.width, o.height);
  let s = seed >>> 0;
  for (let i = 0; i < im.data.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const n = ((s / 4294967296) - 0.5) * 10;
    const v = Math.max(0, Math.min(255, im.data[i] + n));
    im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
  }
  g.putImageData(im, 0, 0);
  return o;
};
const frame = (bin, w, h, maxPx, seed) => {
  // crop to the piece with a 10 % pad, scale down to maxPx if larger, draw black on white
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (bin[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const pad = Math.round(0.1 * Math.max(x1 - x0, y1 - y0)) + 4;
  const cw = x1 - x0 + 1 + 2 * pad, ch = y1 - y0 + 1 + 2 * pad;
  const c = new OffscreenCanvas(cw, ch);
  const g = c.getContext('2d');
  const im = g.createImageData(cw, ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const sx = x - pad + x0, sy = y - pad + y0;
    const on = sx >= 0 && sy >= 0 && sx < w && sy < h && bin[sy * w + sx];
    const k = (y * cw + x) * 4;
    im.data[k] = im.data[k + 1] = im.data[k + 2] = on ? 0 : 255; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const sc = Math.min(1, maxPx / Math.max(cw, ch));
  const o = new OffscreenCanvas(Math.max(1, Math.round(cw * sc)), Math.max(1, Math.round(ch * sc)));
  const og = o.getContext('2d');
  og.fillStyle = '#fff'; og.fillRect(0, 0, o.width, o.height);
  og.drawImage(c, 0, 0, o.width, o.height);
  return blurNoise(o, seed);
};
const toUrl = async (c) => { const b = await c.convertToBlob({ type: 'image/png' }); return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); };
// connected components (4-neighbour) of a binary image; holes stay (the component's own pixels only)
const components = (bin, w, h, minPx) => {
  const lab = new Int32Array(w * h).fill(-1), out = [];
  const q = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!bin[i] || lab[i] >= 0) continue;
    let qh = 0, qt = 0; q[qt++] = i; lab[i] = out.length; const px = [];
    while (qh < qt) { const p = q[qh++]; px.push(p); const x = p % w, y = (p / w) | 0;
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const n = ny * w + nx; if (bin[n] && lab[n] < 0) { lab[n] = out.length; q[qt++] = n; } } }
    if (px.length >= minPx) { const m = new Uint8Array(w * h); for (const p of px) m[p] = 1; out.push({ mask: m, area: px.length }); }
    else for (const p of px) lab[p] = -2;
  }
  return out.sort((a, b) => b.area - a.area);
};
window.__realTiles = async (r, maxPx, seed) => {
  const img = new Image(); img.src = r.dataUrl; await img.decode();
  const [x0, y0, x1, y1] = r.roi ?? [0, 0, img.naturalWidth, img.naturalHeight];
  const w = x1 - x0, h = y1 - y0;
  const c = new OffscreenCanvas(w, h); const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, -x0, -y0);
  const d = g.getImageData(0, 0, w, h).data;
  const L = new Float32Array(w * h); const hist = new Float64Array(256);
  for (let i = 0; i < w * h; i++) { const v = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; L[i] = v; hist[Math.min(255, v | 0)]++; }
  // Otsu
  let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = w * h - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF; const v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; thr = t; } }
  let dark = r.polarity === 'dark' ? true : r.polarity === 'bright' ? false : null;
  if (dark === null) { let bd = 0, n = 0; for (let x = 0; x < w; x++) { bd += L[x] < thr ? 1 : 0; bd += L[(h - 1) * w + x] < thr ? 1 : 0; n += 2; } dark = bd / n < 0.5; }
  const bin = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) bin[i] = dark ? (L[i] < thr ? 1 : 0) : (L[i] >= thr ? 1 : 0);
  const comps = components(bin, w, h, Math.max(50, 100 * r.pxPerMm * r.pxPerMm)).slice(0, r.maxPieces ?? 4);
  const tiles = [];
  for (let k = 0; k < comps.length; k++) { const f = frame(comps[k].mask, w, h, maxPx, seed + k); if (f) tiles.push({ url: await toUrl(f), w: f.width, h: f.height, piece: k }); }
  return tiles;
};
window.__ourTile = async (o, maxPx, seed) => {
  const fx = fixture(o.fixture, { tool: o.tool, ladder: o.ladder, seed: o.seed, fillHoles: o.fillHoles ?? 'auto' });
  const cut = cutPiece(fx.src, fx.mm);
  const k = o.pxPerMm / fx.mm;
  const W = Math.ceil(fx.src.mask.width * k), H = Math.ceil(fx.src.mask.height * k);
  const c = new OffscreenCanvas(W, H); const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#000'; g.beginPath();
  for (const r of cut.rings) { r.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k))); g.closePath(); }
  g.fill('evenodd');
  g.strokeStyle = '#fff'; g.lineWidth = Math.max(1, 0.1 * o.pxPerMm);
  for (const s of cut.slits ?? []) { g.beginPath(); s.points.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k))); g.stroke(); }
  const d = g.getImageData(0, 0, W, H).data; const bin = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) bin[i] = d[i * 4] < 128 ? 1 : 0;
  const f = frame(bin, W, H, maxPx, seed);
  return f ? { url: await toUrl(f), w: f.width, h: f.height } : null;
};
window.__blindReady = true;
`,
});
await page.waitForFunction(() => window.__blindReady === true, null, { timeout: 120000 });

// ------------------------------------------------------------------ build the tiles
const realTiles = [];
for (const r of reals) {
  const tiles = await page.evaluate(([r, maxPx, seed]) => window.__realTiles(r, maxPx, seed), [{ dataUrl: r.dataUrl, roi: r.roi, polarity: r.polarity, pxPerMm: r.pxPerMm, maxPieces: r.maxPieces }, maxPx, seed]);
  for (const t of tiles) realTiles.push({ ...t, source: r.file, who: r.who, tool: r.tool ?? 'scissors', pxPerMm: r.pxPerMm });
  console.log(`[real] ${r.file}: ${tiles.length} piece(s)`);
}
const pxChoices = reals.length ? reals.map((r) => r.pxPerMm) : [3, 5, 8, 12, 23];
const LEVELS = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
const FIX = ['ornament60', 'tree80', 'discR20', 'square40', 'star50', 'photoSnowflake', 'holeCardTraced'];
const plan = [];
const mix = [['scissors', Math.round(nOurs * 0.5)], ['knife', Math.round(nOurs / 6)], ['torn', 0], ['burned', 0], ['folded', 0], ['pinking', 0], ['deckle', 0], ['laser', 0]];
const others = nOurs - mix[0][1] - mix[1][1];
for (let i = 0; i < others; i++) mix[2 + (i % 6)][1]++;
for (const [tool, n] of mix)
  for (let i = 0; i < n + 2; i++) // +2 per tool for the calibration set
    plan.push({ tool, ladder: LEVELS[Math.floor(rnd() * LEVELS.length)], fixture: FIX[Math.floor(rnd() * FIX.length)], seed: 100 + Math.floor(rnd() * 900), pxPerMm: pxChoices[Math.floor(rnd() * pxChoices.length)] });
const ourTiles = [];
for (const o of plan) {
  const t = await page.evaluate(([o, maxPx, s]) => window.__ourTile(o, maxPx, s), [o, maxPx, seed + ourTiles.length]);
  if (t) ourTiles.push({ ...t, ...o });
}
await browser.close();

// ------------------------------------------------------------------ split: calibration (held out) and test
shuffle(realTiles);
shuffle(ourTiles);
const calReal = realTiles.splice(0, Math.min(10, Math.floor(realTiles.length / 3)));
const calOurs = ourTiles.splice(0, 10);
const testOurs = ourTiles.slice(0, nOurs);
const test = shuffle([...realTiles.map((t) => ({ ...t, origin: 'real' })), ...testOurs.map((t) => ({ ...t, origin: 'ours' }))]);
if (realTiles.length < 20) console.log(`[warn] only ${realTiles.length} real test tiles (design: 20-30); add ground-truth crops to blindRealSet`);

for (const d of [out, path.join(out, 'tiles'), path.join(out, 'calibration'), keyDir]) fs.mkdirSync(d, { recursive: true });
const save = (p, url) => fs.writeFileSync(p, Buffer.from(url.split(',')[1], 'base64'));
const key = { seed, base, when: new Date().toISOString(), tiles: [] };
test.forEach((t, i) => {
  const name = `tile-${String(i + 1).padStart(3, '0')}.png`;
  save(path.join(out, 'tiles', name), t.url);
  const { url, ...rest } = t;
  void url;
  key.tiles.push({ tile: name, ...rest });
});
calReal.forEach((t, i) => save(path.join(out, 'calibration', `real-${String(i + 1).padStart(2, '0')}.png`), t.url));
calOurs.forEach((t, i) => save(path.join(out, 'calibration', `ours-${String(i + 1).padStart(2, '0')}.png`), t.url));
fs.writeFileSync(path.join(keyDir, 'key.json'), JSON.stringify(key, null, 1));

const q = (name) => `
<div class="t"><img src="tiles/${name}"><div>${name}</div>
<label>hand-cut 1 .. 5 computer-generated <input name="${name}-hand" size="2"></label>
<label>who cut it (young child / older child / adult / expert / flawless) <input name="${name}-who" size="10"></label>
<label>which tool (scissors / knife / torn / burned / folded / pinking / deckle / laser) <input name="${name}-tool" size="8"></label></div>`;
fs.writeFileSync(
  path.join(out, 'sheet.html'),
  `<!doctype html><meta charset="utf-8"><title>Blind cut test</title><style>body{font:13px sans-serif} .t{display:inline-block;width:300px;margin:8px;vertical-align:top} img{max-width:300px;max-height:300px;border:1px solid #ccc;display:block} label{display:block}</style>
<h1>Blind cut test</h1><p>First look through the calibration folder (labelled real / ours). Then, for every tile: how hand-cut does it look (1 = clearly hand-cut .. 5 = computer-generated), who cut it, and with which tool.</p>
${test.map((_, i) => q(`tile-${String(i + 1).padStart(3, '0')}.png`)).join('')}`,
);
console.log(`tiles: ${test.length} (${realTiles.length} real, ${testOurs.length} ours); calibration ${calReal.length} real + ${calOurs.length} ours -> ${out}; key -> ${keyDir}`);
