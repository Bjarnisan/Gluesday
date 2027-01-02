/**
 * The making-of film's camera in a real browser, on five cards (upright with many pieces, lying, square with few, folded, big letters in three colours):
 * in every picture the whole card is in view, and so is what is being worked on with room for the fingers and the tool; the
 * last picture has the card with room round it. Writes a sheet of 16 pictures of each. Start the dev server first:
 *   node tests/film/camera.mjs <url> <out folder> [card names]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const url = process.argv[2] ?? 'http://localhost:5173';
const out = process.argv[3] ?? 'film-camera';
const only = process.argv[4]?.split(',');
mkdirSync(out, { recursive: true });

/** Runs in the page: a card made one step at a time, so that the undo history is its story. */
async function makeCard(name) {
  const f = await import('/src/model/factory.ts'), pages = await import('/src/model/pages.ts');
  const st = () => window.__store.getState();
  const size = { upright: { presetId: '5x7-portrait' }, lying: { sizeMm: { w: 177.8, h: 127 } }, square: { sizeMm: { w: 120, h: 120 } }, folded: { presetId: '5x7-portrait' }, letters: { presetId: '5x7-portrait' } }[name];
  st().setProject(f.createProject({ name, ...size }), { resetHistory: true });
  const W = st().project.canvas.widthPx, H = st().project.canvas.heightPx;
  const push = (l) => st().updateProject((d) => void d.layers.push(l), { label: 'Add piece' });
  const shape = (kind, colour, w, h, x, y, rot = 0) => {
    const l = f.createShapeLayer(st().project, kind, colour);
    Object.assign(l, { width: w * W, height: h * W, name: kind });
    l.transform = { ...l.transform, x: x * W, y: y * H, rotation: rot };
    push(l);
  };
  const words = (text, mm, x, y, more = {}) => {
    const t = f.createTextLayer(st().project, text);
    Object.assign(t, { sizeMm: mm }, more);
    t.transform = { ...t.transform, x: x * W, y: y * H };
    push(t);
  };
  st().updateProject((d) => void (d.background.color = '#1f3b63'), { label: 'Card' });
  if (name === 'upright') {
    shape('cloud', '#f4f1e8', 0.95, 0.4, 0.5, 0.9);
    shape('tree', '#2f7d46', 0.6, 0.78, 0.5, 0.58);
    shape('gift', '#c43a35', 0.19, 0.2, 0.22, 0.84, -0.07);
    shape('gift', '#eeb42e', 0.15, 0.16, 0.79, 0.86, 0.08);
    shape('star', '#f2bd2c', 0.26, 0.26, 0.5, 0.29, 0.06);
    words('JOY', 31, 0.5, 0.12, { colorMode: 'alternate', palette: ['#f3ecd9', '#e2574c', '#f2bd2c'] });
    for (const [x, y, s] of [[0.15, 0.3, 0.15], [0.85, 0.42, 0.12], [0.18, 0.48, 0.11], [0.81, 0.22, 0.11]]) shape('snowflake', '#f4f1e8', s, s, x, y, x * 3);
    words('for you', 10, 0.5, 0.94, { written: { v: 1, tool: 'felt' }, colorMode: 'single', palette: ['#1f3b63'], letterColors: ['#1f3b63'] });
  } else if (name === 'lying') {
    words('MERRY XMAS', 17, 0.5, 0.16, { palette: ['#f3ecd9'], colorMode: 'single' });
    shape('tree', '#2f7d46', 0.3, 0.42, 0.2, 0.62);
    shape('house', '#c43a35', 0.34, 0.34, 0.62, 0.66);
    shape('star', '#f2bd2c', 0.12, 0.12, 0.86, 0.36);
    shape('gift', '#eeb42e', 0.13, 0.14, 0.87, 0.82);
    words('love, Sam', 9, 0.5, 0.91, { written: { v: 1, tool: 'felt' }, colorMode: 'single', palette: ['#f3ecd9'], letterColors: ['#f3ecd9'] });
  } else if (name === 'letters') {
    // (drawn round and coloured in, some of them in other colours: the hand changes pens)
    st().updateProject((d) => void (d.background.color = '#f6f2e8'), { label: 'Card' });
    words("HAPPY\nMOTHER'S\nDAY ♥", 30, 0.5, 0.5, { seed: 99, written: { v: 1, tool: 'crayon', e: 4, flow: 2, bite: 1, block: 1 }, colorMode: 'alternate', palette: ['#c8202c', '#1f7a4d', '#1d4e89'] });
  } else if (name === 'square') {
    shape('heart', '#c43a35', 0.7, 0.64, 0.5, 0.48);
    words('HI', 24, 0.5, 0.85, { palette: ['#f3ecd9'], colorMode: 'single' });
  } else {
    st().updateProject((d) => void Object.assign(d, pages.foldCard(st().project, 'side')), { label: 'Fold' });
    st().updateProject((d) => void Object.assign(d, pages.switchPage(st().project, 'inside-right')), { label: 'Page' });
    st().updateProject((d) => void (d.background.color = '#f3ecd9'), { label: 'Card' });
    shape('heart', '#c43a35', 0.5, 0.46, 0.5, 0.42, -0.05);
    st().updateProject((d) => void Object.assign(d, pages.switchPage(st().project, 'front')), { label: 'Page' });
    shape('star', '#eeb42e', 0.3, 0.3, 0.5, 0.22);
    words('NOEL', 18, 0.5, 0.82, { palette: ['#f3ecd9'], colorMode: 'single' });
  }
}

/** Runs in the page: the film; of every picture what the camera had and what was worked on, and 16 stills. */
async function film() {
  const { makeFilm } = await import('/src/film/film.ts');
  const { holds } = await import('/src/film/camera.ts');
  const { filmSeconds, filmScript } = await import('/src/film/plan.ts');
  const s = window.__store.getState();
  const history = [...s.past.map((e) => e.project), s.project];
  const total = Math.round(filmSeconds(filmScript(history)) * 12);
  const bad = [], stills = [], views = [];
  let last = null, n = 0, next = 0;
  const r = await makeFilm({ history, format: 'webm', onPose: (c, i, label, seen) => {
    last = { seen, label };
    n++;
    views.push([seen.view.x0, seen.view.y0, seen.view.x1 - seen.view.x0]);
    if (!holds(seen.view, seen.card)) bad.push(`${i} ${label}: card cut`);
    for (const w of seen.work) if (!holds(seen.view, w, 1)) bad.push(`${i} ${label}: work outside ${JSON.stringify(w, (k, v) => (typeof v === 'number' ? Math.round(v) : v))}`);
    if (i >= next) {
      next += Math.max(1, Math.floor(total / 16));
      const small = document.createElement('canvas');
      small.width = 640; small.height = 448;
      small.getContext('2d').drawImage(c, 0, 0, 640, 448);
      stills.push({ i, label, url: small.toDataURL('image/jpeg', 0.9) });
    }
  } });
  const room = Math.min(last.seen.card.x0 - last.seen.view.x0, last.seen.view.x1 - last.seen.card.x1, last.seen.card.y0 - last.seen.view.y0, last.seen.view.y1 - last.seen.card.y1);
  // the largest step of the camera from one picture to the next, as a share of the picture
  const jump = views.slice(1).reduce((m, v, i) => Math.max(m, Math.hypot(v[0] - views[i][0], v[1] - views[i][1]) / views[i][2], Math.abs(v[2] / views[i][2] - 1)), 0);
  // the 16 stills as one sheet
  const sheet = document.createElement('canvas');
  const pick = Array.from({ length: 16 }, (_, k) => stills[Math.round((k * (stills.length - 1)) / 15)]);
  sheet.width = 4 * 640; sheet.height = 4 * 448;
  const g = sheet.getContext('2d');
  for (const [k, one] of pick.entries()) {
    const img = new Image();
    img.src = one.url;
    await img.decode();
    const x = (k % 4) * 640, y = Math.floor(k / 4) * 448;
    g.drawImage(img, x, y);
    g.fillStyle = '#000';
    g.fillRect(x, y, 330, 24);
    g.fillStyle = '#ffd86b';
    g.font = '16px sans-serif';
    g.fillText(`${(one.i / 12).toFixed(1)} s  ${one.label}`, x + 6, y + 17);
  }
  return { bad, room: Math.round(room), jump, poses: n, seconds: r.seconds, sheet: sheet.toDataURL('image/jpeg', 0.92) };
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist'] });
let failed = false;
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '{}' }));
  await page.addInitScript(() => localStorage.setItem('gluesday.showHands', '1'));
  await page.goto(`${url}/?theme=kraft`, { waitUntil: 'load', timeout: 180000 });
  await page.getByText('Show me an example').click({ timeout: 180000 });
  await page.waitForFunction(() => window.__store.getState().project.layers.length > 3, null, { timeout: 120000 });
  await page.waitForTimeout(4000);
  for (const name of only ?? ['upright', 'lying', 'square', 'folded', 'letters']) {
    await page.evaluate(makeCard, name);
    await page.waitForTimeout(3000);
    const r = await page.evaluate(film);
    writeFileSync(join(out, `camera-${name}.jpg`), Buffer.from(r.sheet.split(',')[1], 'base64'));
    console.log(name, `${r.poses} pictures, ${r.seconds.toFixed(1)} s; room round the card at the end ${r.room} px; largest step of the camera ${(100 * r.jump).toFixed(1)} %; ${r.bad.length} faults`);
    for (const b of r.bad.slice(0, 8)) console.log('  ', b);
    if (r.bad.length || r.room < 30 || r.jump > 0.1) failed = true;
  }
  console.log(failed ? 'FAILED' : 'ok');
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
