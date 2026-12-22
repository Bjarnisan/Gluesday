#!/usr/bin/env node
/**
 * RESEARCH PROTOTYPE, not app code. Renders cards arranged by app/src/model/compose.ts and puts the five skill levels of
 * one recipe side by side on a sheet. Drives a running dev server headless, keeps projects in memory and answers every
 * /api call with 403, so nothing reaches a projects folder. The rendering part follows docs/mockups/minimal/sample-cards.mjs.
 *
 *   node composition-sheet.mjs --app <worktree>/app --base http://localhost:5200 --out <folder> [--only framed] [--seed 7]
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const APP = flag('app'), BASE = flag('base', 'http://localhost:5200'), OUT = flag('out', '.');
const { chromium } = createRequire(join(APP, 'package.json'))('playwright-core');
mkdirSync(OUT, { recursive: true });

/** One sheet per entry. */
const SHEETS = [
  { name: 'framed-photo', recipe: 'framed', photo: 'cat-tabby.jpg', words: 'God jul', seed: 7 },
  { name: 'bands-text', recipe: 'bands', words: 'God jul til mormor', seed: 4 },
  { name: 'hero-shapes', recipe: 'hero-over-words', main: 'tree', words: 'God jul', seed: 9 },
  { name: 'wreath-text', recipe: 'wreath', words: 'Tusen takk', seed: 5 },
  { name: 'corner-shapes', recipe: 'corner-cluster', main: 'tree', words: 'Gratulerer med dagen Ella', seed: 3 },
  { name: 'framed-photo-landscape', recipe: 'framed', photo: 'cat-tabby.jpg', words: 'God jul fra oss', seed: 12, landscape: true },
];
const LEVELS = [['daycare', 'Daycare', 0], ['kindergarten', 'Kindergarten', 0.25], ['weekend', 'Weekend crafter', 0.5], ['master', 'Master paper artist', 0.75], ['god', 'God-like', 1]];

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
await ctx.routeWebSocket(/localhost:\d+/, () => {});
await ctx.route(/\/api\//, (r) => r.fulfill({ status: 403, contentType: 'application/json', body: '{"detail":"composition sheet: no backend"}' }));
const page = await ctx.newPage();
page.setDefaultTimeout(600000);
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 400)));
await page.goto(`${BASE}/`, { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__store && !!window.__projectIO?.engine);
await page.evaluate(() => window.__projectIO.engine.whenWarm());

const only = flag('only', null);
for (const sheet of SHEETS.filter((s) => !only || only.split(',').includes(s.name))) {
  const cards = [];
  for (const [id, label, skill] of LEVELS) {
    const res = await page.evaluate(makeCard, { sheet, level: id, skill, seed: Number(flag('seed', sheet.seed)) });
    cards.push({ label, png: res.png });
    console.log(`${sheet.name} ${id}: ${res.ms} ms, ${res.pieces} pieces, outside: ${res.outside.join(', ') || 'none'}`);
    if (flag('single', null)) writeFileSync(join(OUT, `${sheet.name}-${id}.png`), Buffer.from(res.png.split(',')[1], 'base64'));
  }
  const jpg = await page.evaluate(makeSheet, { cards, title: `${sheet.name}  (recipe ${sheet.recipe})`, landscape: !!sheet.landscape });
  const file = join(OUT, `${sheet.name}.jpg`);
  writeFileSync(file, Buffer.from(jpg.split(',')[1], 'base64'));
  console.log(file);
}
await browser.close();
process.exit(0);

async function makeSheet({ cards, title, landscape }) {
  const imgs = await Promise.all(cards.map(async (c) => createImageBitmap(await (await fetch(c.png)).blob())));
  const cols = landscape ? 3 : 5, rows = Math.ceil(cards.length / cols), gap = 22, W = 2400;
  const cw = (W - gap * (cols + 1)) / cols, ch = (cw * imgs[0].height) / imgs[0].width;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = Math.round(52 + rows * (ch + 46 + gap) + gap);
  const g = cv.getContext('2d');
  g.fillStyle = '#8d8479'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#fff'; g.font = '600 28px sans-serif'; g.fillText(title, gap, 38);
  imgs.forEach((im, i) => {
    const x = gap + (i % cols) * (cw + gap), y = 52 + Math.floor(i / cols) * (ch + 46 + gap);
    g.fillStyle = '#fff'; g.font = '600 26px sans-serif'; g.fillText(cards[i].label, x, y + 28);
    g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
    g.drawImage(im, x, y + 40, cw, ch);
    g.shadowColor = 'transparent';
  });
  return cv.toDataURL('image/jpeg', 0.9);
}

/** Runs in the page. */
async function makeCard({ sheet, level, skill, seed }) {
  const t0 = performance.now();
  const { factory: F, engine: E, assets: A, styles: S } = window.__projectIO;
  const { compose, suggestPieces, rngFor } = await import('/src/model/compose.ts');
  const { RECIPES, LEVEL_STYLE } = await import('/src/model/compositionRecipes.ts');
  const recipe = RECIPES.find((r) => r.id === sheet.recipe);
  const rnd = rngFor(seed * 31 + Math.round(skill * 4));
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const gauss = () => Math.max(-1.8, Math.min(1.8, Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.28318 * rnd())));
  // the hand and the materials, as in sample-cards.mjs (skillTasks place.piece for turn and slip)
  const at = (v) => { const x = Math.min(3.9999, skill * 4), i = Math.floor(x); return v[i] + (v[i + 1] - v[i]) * (x - i); };
  const K = {
    margin: at([4, 4, 1, 0.8, 0.8]), rough: at([0.5, 0.45, 0.12, 0.08, 0.02]), wrinkle: at([0.28, 0.24, 0.06, 0.02, 0]), mess: at([0.75, 0.6, 0.05, 0, 0]), lift: at([0.4, 0.35, 0.06, 0.05, 0.03]), amount: at([0.9, 0.85, 0.5, 0.5, 0.5]),
    turn: at([8.5, 6.7, 2, 0.5, 0]) * Math.PI / 180, slip: at([3.3, 2.6, 0.85, 0.3, 0]), jitter: at([1, 0.6, 0.3, 0.07, 0]),
  };
  const child = skill < 0.375, master = skill >= 0.625, young = level === 'daycare';

  // colours, section 5: [name, hex]
  const BRIGHT = ['#d92b2b', '#1f5fbf', '#f2c11f', '#2f9e4f', '#ef7d22', '#8e4bb0', '#ee6fa8', '#35b6c9'];
  let pal;
  const stock = pick(['#fbf7ee', '#f2c11f', '#35b6c9', '#fbf7ee']);
  const seen = (c, g, min = 1.7) => S.colourContrast(c, g) >= min;
  if (young) pal = { card: stock, main: pick(['#2f9e4f', '#2f9e4f', ...BRIGHT].filter((c) => seen(c, stock))), filler: () => pick(BRIGHT), mats: [pick(BRIGHT), pick(BRIGHT)], strip: () => pick(BRIGHT), words: null };
  else if (level === 'kindergarten') pal = { card: pick(['#fbf7ee', '#fbf7ee', '#1f5fbf']), main: '#2f9e4f', filler: (i) => ['#d92b2b', '#f2c11f', '#ef7d22', '#1f5fbf', '#2f9e4f'][(i + seed) % 5], mats: ['#d92b2b', '#f2c11f'], strip: (i) => ['#d92b2b', '#2f9e4f'][i % 2], words: null };
  else if (level === 'weekend') pal = { card: '#f7efdc', main: '#2f6b46', filler: (i) => (i % 2 ? '#2f6b46' : '#c8242f'), mats: ['#c8242f'], strip: (i) => (i ? '#2f6b46' : '#c8242f'), words: '#2f6b46' };
  else pal = { card: '#163d2c', main: '#8fae8b', filler: (i, acc) => (acc ? '#c8242f' : i % 2 ? '#8fae8b' : '#f1e7cf'), mats: ['#c8242f', '#f1e7cf'], strip: (i) => (i ? '#f1e7cf' : '#24573f'), words: '#f1e7cf' };

  const landscape = !!sheet.landscape;
  const p = F.createProject({ styleId: 'cutglue', name: 'sample', presetId: landscape ? '5x7-landscape' : '5x7-portrait' });
  p.id = `composition_${sheet.name}`;
  const mm = p.canvas.dpi / 25.4, W = landscape ? 177.8 : 127, H = landscape ? 127 : 177.8;
  p.pieceDefaults = { skill };
  p.editMode = 'dry-fit';
  p.finish = F.styleScene('cutglue', skill).finish;
  p.background.color = pal.card;
  p.background.paper = { ...p.background.paper, type: child ? 'construction' : 'cardstock', tint: pal.card };

  const n = suggestPieces(recipe, level, seed, landscape ? 'landscape' : 'portrait');
  const variant = recipe[landscape ? 'landscape' : 'portrait'];
  const pieces = [];
  let photoAspect = 1;
  if (sheet.photo) {
    const f = variant.slots.find((s) => s.role === 'focal');
    photoAspect = (f.w * W) / (f.h * H);
    pieces.push({ id: 'photo', kind: 'photo', aspect: photoAspect });
  }
  const UP = new Set(['tree', 'bell', 'stocking', 'ornament', 'gift', 'candy-cane', 'heart']);
  if (sheet.main) pieces.push({ id: 'main', kind: 'shape', aspect: 0.78, main: true, hasUp: true });
  for (let i = 0; i < n.mats; i++) pieces.push({ id: `mat${i}`, kind: 'mat', aspect: 1 });
  for (let i = 0; i < n.strips; i++) pieces.push({ id: `strip${i}`, kind: 'strip', aspect: 8 });
  if (n.ground) pieces.push({ id: 'ground', kind: 'ground', aspect: 4 });
  const KINDS = young ? ['circle', 'star', 'circle', 'heart', 'rect'] : level === 'kindergarten' ? ['star', 'heart', 'circle', 'tree'] : ['star', 'snowflake', 'circle'];
  const one = pick(KINDS);
  const kinds = [];
  for (let i = 0; i < n.fillers; i++) {
    // a child with "lots of small things" sticks on lots of the same; a grown-up repeats one or two
    const kind = young ? (rnd() < 0.5 ? one : pick(KINDS)) : level === 'kindergarten' ? KINDS[(seed + (i % 2)) % KINDS.length] : master ? ['star', 'snowflake', 'star', 'snowflake', 'star'][i % 5] : i % 2 ? 'snowflake' : 'star';
    kinds.push(kind);
    pieces.push({ id: `f${i}`, kind: 'shape', aspect: 1, hasUp: UP.has(kind) });
  }

  const c = compose(recipe, level, seed, { card: { w: W, h: H }, pieces, words: child || !master ? sheet.words : sheet.words });

  let layerNo = 0;
  const look = (over = {}) => ({ cut: { roughness: K.rough, ...over.cut }, paper: { wrinkle: K.wrinkle, ...over.paper }, glue: { amount: K.amount, mess: K.mess, lift: K.lift, ...over.glue } });
  const add = (l, x, y, rot, loose = 1) => { l.seed = Math.floor(rnd() * 1e9); l.id = `l${layerNo++}`; l.transform = { ...l.transform, x: (x + gauss() * K.slip * loose) * mm, y: (y + gauss() * K.slip * loose) * mm, rotation: rot + gauss() * K.turn * loose }; p.layers.push(l); return l; };
  const paper = child ? 'construction' : 'cardstock';
  const shape = (kind, w, h, color, over) => { const l = F.createShapeLayer(p, kind, color); l.width = w * mm; l.height = h * mm; l.look = look({ paper: { type: paper }, ...over }); return l; };

  // what lies under a run of letters, to keep a grown-up's words readable
  const under = (run) => {
    let color = pal.card;
    for (const q of c.placed) if (/^(strip|ground|mat)/.test(q.id) && Math.abs(run.x - q.x) < q.w / 2 && Math.abs(run.y - q.y) < q.h / 2) color = q.id.startsWith('mat') ? pal.mats[Number(q.id.slice(3))] : q.id === 'ground' ? '#f1e7cf' : (master && q.h < 4 ? '#c8242f' : pal.strip(Number(q.id.slice(5))));
    return color;
  };
  let fi = 0;
  for (const q of c.placed) {
    if (q.id === 'photo') {
      const image = await A.putAsset(await (await fetch(`/samples/${sheet.photo}`)).blob(), 'source', sheet.photo);
      p.assets[image.id] = image;
      const a = q.w / q.h, cw = Math.min(image.width, image.height * a), ch = cw / a;
      const crop = { x: Math.round((image.width - cw) / 2), y: Math.round((image.height - ch) * 0.35), w: Math.round(cw), h: Math.round(ch) };
      const l = F.createImageLayer(p, { sourceAssetId: image.id, maskAssetId: null, crop, name: 'Photo' });
      l.sourceScale = (q.w * mm) / crop.w;
      l.look = look({ cut: { marginMm: 0 }, paper: { type: child ? 'printer' : 'matte-photo', printMode: child ? 'inkjet' : 'photo' } });
      add(l, q.x, q.y, q.rot, 0.5);
    } else if (q.id === 'main') add(shape(sheet.main, q.w, q.h, pal.main), q.x, q.y, q.rot, 0.6);
    else if (q.id.startsWith('mat')) add(shape('rect', q.w, q.h, pal.mats[Number(q.id.slice(3))] ?? pal.mats[0]), q.x, q.y, q.rot, 0.35);
    else if (q.id.startsWith('strip') || q.id === 'ground') add(shape('rect', q.w, q.h, q.id === 'ground' ? '#f1e7cf' : (master && q.h < 4 ? '#c8242f' : pal.strip(Number(q.id.slice(5))))), q.x, q.y, q.rot, child ? 0.3 : 0);
    else {
      const i = Number(q.id.slice(1));
      let color = pal.filler(fi++, q.accent);
      if (color === pal.card) color = child ? '#d92b2b' : '#c8242f';
      // a metal only on the smallest piece of a Master's card
      const metal = master && !q.accent && i === 3;
      if (metal) kinds[i] = 'star';
      // never the colour of what it lies on
      const bg = under(q);
      if (!seen(color, bg, 1.4)) color = (master ? ['#f1e7cf', '#8fae8b', '#c8242f'] : child ? BRIGHT : ['#c8242f', '#2f6b46', '#f7efdc']).find((x) => seen(x, bg, child ? 1.7 : 1.4)) ?? color;
      add(shape(kinds[i], q.w, q.h, metal ? '#d9b45b' : color, metal ? { paper: { type: 'foil' } } : undefined), q.x, q.y, q.rot);
    }
  }

  const boundsMm = (id) => { const pts = E.outlines(id).flat(); if (!pts.length) return null; const xs = pts.map((v) => v[0] / mm), ys = pts.map((v) => v[1] / mm); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
  const build = async () => { E.setProject({ ...p, layers: p.layers.slice() }); await E.whenIdle(); };
  const font = child ? 'kinder-wobble' : master ? 'stencil-cut' : 'snip-block';
  const runs = [];
  for (const run of c.words) {
    const ground = under(run);
    let colors;
    if (child) {
      const pool = [...BRIGHT, '#1b2f5b', '#fbf7ee'].filter((x) => S.colourContrast(x, ground) >= LEVEL_STYLE[level].wordContrast);
      // a run may lie half on a band: the colour has to be seen against everything under it
      const grounds = [ground, under({ x: run.x, y: run.y - run.h * 0.45 }), under({ x: run.x, y: run.y + run.h * 0.45 })];
      const clear = pool.filter((x) => grounds.every((g) => S.colourContrast(x, g) >= LEVEL_STYLE[level].wordContrast));
      const from = clear.length ? clear : pool;
      const kept = runs[0] && from.includes(runs[0].color) ? runs[0].color : pick(from);
      colors = young ? [pick(from), pick(from), pick(from)] : [kept];
    } else colors = [[pal.words, '#f7efdc', '#163d2c', '#c8242f'].find((x) => S.colourContrast(x, ground) >= 3) ?? '#111111'];
    const text = child ? run.lines.join('\n') : run.lines.join('\n').toLocaleUpperCase('nb');
    const t = F.createTextLayer(p, text, { balance: false });
    Object.assign(t, { fontId: font, lineSpacing: 1.32, jitter: K.jitter, palette: colors, colorMode: colors.length > 1 ? 'palette-random' : 'single', letterSpacing: child ? run.spacing - 0.04 : 0.08, sizeMm: run.capMm });
    t.look = look({ paper: { type: paper }, cut: { marginMm: 0 } });
    add(t, run.x, run.y, run.rot, child ? 0.2 : 0.15);
    runs.push({ run, t, color: colors[0] });
  }
  // measured: a grown-up's letters fill their space; a child's only give way when they would not fit at all
  for (let i = 0; i < 3; i++) {
    await build();
    for (const { run, t } of runs) {
      const b = boundsMm(t.id);
      if (!b) continue;
      let f = Math.min((run.w * (child ? 1.15 : 1.08)) / (b.x1 - b.x0), (run.h * (child ? 1.6 : 1.15)) / (b.y1 - b.y0));
      if (child) f = Math.min(1, f);
      const x = t.transform.x + (run.x - (b.x0 + b.x1) / 2) * mm, y = t.transform.y + (run.y - (b.y0 + b.y1) / 2) * mm;
      const sizeMm = Math.abs(f - 1) < 0.04 ? t.sizeMm : Math.round(t.sizeMm * f * 2) / 2;
      const next = Object.assign(t, { sizeMm, transform: { ...t.transform, x, y } });
      p.layers[p.layers.findIndex((l) => l.id === t.id)] = next;
    }
  }
  await build();
  const outside = [];
  for (const l of p.layers) { const b = boundsMm(l.id); if (b && (b.x0 < -0.5 || b.y0 < -0.5 || b.x1 > W + 0.5 || b.y1 > H + 0.5)) outside.push(`${l.kind}:${l.shape ?? ''}`); }
  const blob = await E.exportPng(0.45), ms = Math.round(performance.now() - t0);
  const png = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
  return { png, ms, pieces: p.layers.length, outside };
}
