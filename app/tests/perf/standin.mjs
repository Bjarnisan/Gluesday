/**
 * The finished picture on screen drawn by the stand-ins of a first start (src/render/standIns.ts), against the whole piece program's.
 *
 *   node tests/perf/standin.mjs --base http://127.0.0.1:8795 [--warp] [--shots <folder>] [--soft] [--exe <a Chromium in place of Edge>] [--cards wrinkled|knife|flat|table]
 *
 * For a program built with `vite build --mode testbuild` and served by the helper. Cards: empty, a star cut by hand, a photo, the sample card, and
 * six with a wrinkled sheet (new ones have their wrinkles as folds, those of earlier versions another way; --cards wrinkled: these only), and four with
 * pieces cut with a craft knife (--cards knife), and five on a table (--cards table). The same still card is drawn whole, whole again (the control), by the stand-ins, and whole at last.
 * Allowed for the stand-ins (the owner, 29 Dec: "Yes, use the small programs at the start", told: 2 steps, about 200 of 3 million values): at most
 * 2 steps of 255, in at most 70 of a million values. The whole program against itself is held to the same. An exported picture made while the stand-ins are on
 * must be equal to one made without. Ends with 1 otherwise. On an RTX 3080 the whole program itself now and then draws up to 200 values
 * another way, by 2 steps at most (29 Dec, NFR-199). --warp: Windows' software graphics; --soft: the browser's
 * own, without a graphics card.
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:8765')).replace(/\/$/, ''), SHOTS = opt('shots', ''), MOST_STEP = 2, MOST_PER_MILLION = 70;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const EXE = opt('exe', ''), SOFT = has('soft'), ONLY = opt('cards', '');
const b = await chromium.launch({ ...(EXE ? { executablePath: EXE } : { channel: 'msedge' }), headless: true, args: [...(SOFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist', has('warp') ? '--use-angle=d3d11-warp' : '--use-angle=d3d11']), '--no-proxy-server'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.setDefaultTimeout(600000);
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message.slice(0, 300)));
await p.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
await p.addInitScript(() => {
  localStorage.setItem('gluesday.startView', 'full');
  // (the bridge is let go of when the whole program is there: kept here for later)
  const T = (window.__T = { bridge: null });
  const look = () => { const r = window.__engine?.renderer; if (r?.bridge) T.bridge = r.bridge; if (!T.bridge) setTimeout(look, 0); };
  look();
});
await p.goto(`${BASE}/`);
const still = async () => { await p.waitForFunction(() => { const q = window.__engine?.getStatus(); return q && !q.warming && !q.building && !q.finishing && !(q.coming ?? []).length; }, null, { polling: 100 }); await p.evaluate(() => window.__engine.whenWarm()); await sleep(has('warp') || SOFT ? 6000 : 2500); };
await still();
console.log('drawn by', await p.evaluate(() => { const gl = window.__engine.renderer.kit.gl; return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER); }));

/** Draws the card on screen anew and gives its values; `small`: by the stand-ins. */
const compare = () => p.evaluate(async () => {
  const e = window.__engine, r = e.renderer, kit = r.kit, gl = kit.gl, T = window.__T;
  if (!T.bridge) throw new Error('no bridge was seen at the start');
  const own = kit.isReady, program = kit.program;
  let by = {};
  const count = (n) => (by[n] = (by[n] ?? 0) + 1);
  kit.program = function (n, ...a) { if (/^render-piece/.test(n)) count(n); return program.call(this, n, ...a); };
  const standIns = (on) => {
    r.bridge = on ? T.bridge : null;
    r.warmDone = !on;
    kit.isReady = on ? function (n, ...a) { return n === 'render-piece' ? false : own.call(this, n, ...a); } : own;
  };
  const draw = (on) => {
    standIns(on);
    by = {};
    r.invalidate();
    for (const f of r.liveFrames ?? []) f.sceneKey = f.capKey = f.held = null;
    e.frame();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const leftOut = r.leftOut;
    standIns(false);
    return { px, w, h, by, leftOut };
  };
  const diff = (a, c) => { let most = 0, n = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - c[i]); if (d) { n++; if (d > most) most = d; } } return { most, n, perMillion: +((n * 1e6) / a.length).toFixed(2) }; };
  const file = async (on) => { standIns(on); by = {}; try { const m = await e.exportBitmap(0.5), c = new OffscreenCanvas(m.width, m.height), g = c.getContext('2d'); g.drawImage(m, 0, 0); return { px: g.getImageData(0, 0, m.width, m.height).data, by }; } finally { standIns(false); } };
  try {
    // (the whole program's first drawings after a rest may round a few values another way than its later ones: drawn until two in a row
    // are equal, and how many that took is told. The control after it, and the one after the stand-ins, must still be equal)
    let one = draw(false), settled = 1;
    for (let q = draw(false); settled < 8 && diff(one.px, q.px).n; settled++) (one = q), (q = draw(false));
    const two = draw(false);
    let small = draw(true);
    // (a stand-in that only some cards ask for: this drawing has asked for it)
    for (let n = 0; small.leftOut && n < 120; n++) (await new Promise((r) => setTimeout(r, 500))), (small = draw(true));
    const last = draw(false);
    const seen = new Set(); for (let i = 0; i < one.px.length; i += 4000) seen.add(one.px.slice(i, i + 3).join());
    const f0 = await file(false), f1 = await file(false), f2 = await file(true);
    const c = new OffscreenCanvas(small.w, small.h), img = new ImageData(small.w, small.h);
    for (let y = 0; y < small.h; y++) img.data.set(small.px.subarray(y * small.w * 4, (y + 1) * small.w * 4), (small.h - 1 - y) * small.w * 4);
    c.getContext('2d').putImageData(img, 0, 0);
    const shot = new Uint8Array(await (await c.convertToBlob()).arrayBuffer());
    let s = ''; for (let i = 0; i < shot.length; i += 0x8000) s += String.fromCharCode(...shot.subarray(i, i + 0x8000));
    return { settled, size: [one.w, one.h], colours: seen.size, wholeBy: one.by, smallBy: small.by, leftOut: small.leftOut, control: diff(one.px, two.px), standIn: diff(one.px, small.px), after: diff(one.px, last.px), exportBy: f2.by, fileControl: diff(f0.px, f1.px), file: diff(f1.px, f2.px), shot: btoa(s) };
  } finally { kit.isReady = own; kit.program = program; standIns(false); }
});

let failed = false;
const card = async (name, wants) => {
  await still();
  // (asked for as a start does, by what the card needs: unasked, the drawing takes the largest that fits)
  await p.evaluate(async () => { const r = window.__engine.renderer, was = r.wholeWait, { atATime } = r.kit; r.wholeWait = Promise.resolve(); r.kit.atATime ??= 4; try { r.askStandIns(window.__store.getState().project, []); } finally { r.wholeWait = was; r.kit.atATime = atATime; } await Promise.all([...r.ownWaits.values()]); });
  const r = await compare(), only = Object.keys(r.smallBy);
  if (SHOTS) writeFileSync(path.join(SHOTS, `standin-${name.replace(/\W+/g, '-')}.png`), Buffer.from(r.shot, 'base64'));
  const wrong = [];
  for (const d of [r.control, r.after]) if (d.most > MOST_STEP || d.perMillion > MOST_PER_MILLION) wrong.push('the whole program does not draw the same twice');
  if (r.standIn.most > MOST_STEP) wrong.push(`more than ${MOST_STEP} step`);
  if (r.standIn.perMillion > MOST_PER_MILLION) wrong.push(`more than ${MOST_PER_MILLION} of a million values`);
  for (const w of wants) if (!only.includes(w)) wrong.push(`${w} was not used`);
  if (r.leftOut) wrong.push('something was left out of the stand-ins\' picture');
  if (only.includes('render-piece')) wrong.push('the whole program was used among the stand-ins');
  if (r.file.n > r.fileControl.n || !r.exportBy['render-piece'] || Object.keys(r.exportBy).some((n) => n !== 'render-piece' && n !== 'render-piece-full')) wrong.push('the exported picture is not the whole program\'s');
  console.log(`${name}  ${r.size.join(' x ')}, ${r.colours} colours; whole by ${JSON.stringify(r.wholeBy)}, stand-ins ${JSON.stringify(r.smallBy)}\n   the same twice from drawing ${r.settled} on; control ${r.control.n} values differ; stand-ins: largest ${r.standIn.most}, ${r.standIn.n} values = ${r.standIn.perMillion} of a million; whole again ${r.after.n}; export: ${r.file.n} differ (control ${r.fileControl.n}), by ${JSON.stringify(r.exportBy)}${wrong.length ? `\n   NOT RIGHT: ${wrong.join('; ')}` : ''}`);
  if (wrong.length) failed = true;
};
if (!ONLY) await card('an empty card', ['render-piece-blank']);

if (!ONLY) {
  const box = await p.locator('.viewport').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await p.keyboard.press('s');
  await sleep(300);
  await p.mouse.move(cx - 80, cy - 80);
  await p.mouse.down();
  await p.mouse.move(cx, cy, { steps: 3 });
  await p.mouse.move(cx + 80, cy + 80, { steps: 3 });
  await p.mouse.up();
  await card('a star cut by hand', ['render-piece-blank', 'render-piece-extras-0']);

  await p.keyboard.press('Escape');
}
const SAMPLE = new URL('../../src/project/__tests__/samples/1.0.0-demo.gluesday', import.meta.url);
/** Opens a file by dropping it, over whatever is on the card. */
const drop = async (bytes, like) => {
  await p.evaluate((b64) => {
    const d = new DataTransfer();
    d.items.add(new File([Uint8Array.from(atob(b64), (x) => x.charCodeAt(0))], 'card.gluesday'));
    window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d }));
  }, Buffer.from(bytes).toString('base64'));
  const discard = p.getByRole('button', { name: 'Discard changes' }); // (the star)
  const there = p.waitForFunction((q) => { const c = window.__store.getState().project; return q ? c.layers.length === q.n && c.background.paper.type === q.type && c.background.paper.wrinkle === q.wrinkle && (c.foldedAs ?? 0) === q.folds : c.layers.some((l) => l.kind === 'tape'); }, like && { n: like.layers.length, type: like.background.paper.type, wrinkle: like.background.paper.wrinkle, folds: like.foldedAs ?? 0 }, { timeout: 60000 });
  await Promise.race([discard.click({ timeout: 60000 }).catch(() => {}), there]);
  await there.catch(async (e) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'standin-stuck.png') }); throw e; });
};
/** The plain card with one photo of the sample card, cut with scissors (or none), on a sheet like this. */
const onSheet = async (paper, folds, photos = 1, pieces = null, table = false, edge = 'clean') => {
  const z = unzipSync(new Uint8Array(readFileSync(SAMPLE))), project = JSON.parse(strFromU8(z['project.json']));
  const photo = project.layers.find((l) => l.kind === 'image');
  photo.look = { ...photo.look, cut: { ...photo.look?.cut, tool: 'scissors' } };
  project.layers = pieces ? pieces(project.layers) : photos ? [photo] : [];
  project.finish.showSurface = table;
  project.background.edge = edge;
  project.background.paper = { ...project.background.paper, ...paper };
  project.background.color = paper.tint ?? '#f5f5f5';
  if (folds) project.foldedAs = folds;
  else delete project.foldedAs;
  z['project.json'] = strToU8(JSON.stringify(project));
  await drop(zipSync(z), project);
};
if (!ONLY) {
  await onSheet({ type: 'cardstock', wrinkle: 0 });
  await card('a card with a photo', ['render-piece-blank', 'render-piece-extras-0']);
  await drop(readFileSync(SAMPLE), null);
  await card('the sample card', ['render-piece-blank', 'render-piece-extras-0']);
}
if (!ONLY || ONLY === 'flat') for (const [name, paper] of [['a flat sheet as in Cartoon', { type: 'construction', tint: '#86b7dc', wrinkle: 0, aging: 0.05 }], ['an old sheet of kraft paper', { type: 'kraft', tint: null, wrinkle: 0, aging: 0.3 }], ['an aged sheet of plain card', { type: 'cardstock', tint: '#f1e9d6', wrinkle: 0, aging: 0.15 }]]) {
  await onSheet(paper, 2, 0);
  await card(name, ['render-piece-card']);
}
if (!ONLY || ONLY === 'table') for (const [name, paper, photos, wants, edge] of [
  ['a card on a table', { type: 'cardstock', tint: null, wrinkle: 0 }, 1, ['render-piece-card-8']],
  ['a green one, empty, on a table', { type: 'construction', tint: '#2f6d3f', wrinkle: 0 }, 0, ['render-piece-card-8']],
  ['a wrinkled one on a table', { type: 'construction', tint: '#2f6d3f', wrinkle: 0.1 }, 1, ['render-piece-wrinkled-8']],
  ['a torn one on a table, as in Rustic', { type: 'kraft', tint: null, wrinkle: 0.1 }, 1, ['render-piece-wrinkled-2'], 'torn'],
  ['one cut with deckle scissors, as in Scrapbook', { type: 'kraft', tint: null, wrinkle: 0.1 }, 1, ['render-piece-wrinkled-6'], 'deckle'],
]) {
  await onSheet(paper, 2, photos, null, true, edge);
  await card(name, wants);
}
if (!ONLY || ONLY === 'wrinkled') for (const [name, paper, folds, photos] of [
  ['a sheet as in Kindergarten', { type: 'construction', tint: '#2f6d3f', wrinkle: 0.1 }, 2, 0],
  ['the same with a photo', { type: 'construction', tint: '#2f6d3f', wrinkle: 0.1 }, 2, 1],
  ['a sheet as in Matisse', { type: 'watercolor', tint: '#f5f1e6', wrinkle: 0.03 }, 2, 1],
  ['a sheet as in Victorian', { type: 'parchment', tint: null, wrinkle: 0.05 }, 2, 0],
  ['a badly wrinkled sheet', { type: 'cardstock', tint: null, wrinkle: 0.6 }, 2, 1],
  ['a wrinkled sheet of an earlier version', { type: 'construction', tint: '#2f6d3f', wrinkle: 0.1 }, 0, 1],
]) {
  await onSheet(paper, folds, photos);
  await card(name, ['render-piece-wrinkled', ...(photos ? ['render-piece-extras-0'] : [])]);
}
const knife = (l, look = {}) => ({ ...l, look: { ...l.look, ...look, cut: { ...l.look?.cut, tool: 'knife', ...look.cut } } }), CUT = ['shape', 'image', 'text'];
if (!ONLY || ONLY === 'knife') for (const [name, paper, pieces, also] of [
  ['the sample card cut with a craft knife', { type: 'cardstock', wrinkle: 0 }, (all) => all.map((l) => (CUT.includes(l.kind) ? knife(l) : l)), []],
  ['the same by small hands', { type: 'cardstock', wrinkle: 0 }, (all) => all.map((l) => (CUT.includes(l.kind) ? knife(l, { cut: { skill: 0 } }) : l)), []],
  ['foil, cardboard and tissue cut with a craft knife', { type: 'cardstock', wrinkle: 0 }, (all) => all.filter((l) => CUT.includes(l.kind)).map((l, i) => knife(l, { paper: { ...l.look?.paper, type: ['foil', 'cardboard', 'tissue'][i % 3] } })), []],
  ['a knife and scissors on a wrinkled sheet', { type: 'construction', tint: '#2f6d3f', wrinkle: 0.1 }, (all) => all.filter((l) => l.kind === 'shape' || l.kind === 'image').map((l, i) => knife(l, { cut: { tool: i % 2 ? 'scissors' : 'knife' } })), ['render-piece-wrinkled', 'render-piece-extras-0']],
]) {
  await onSheet(paper, 2, 1, pieces);
  await card(name, ['render-piece-extras-1', ...also]);
}
await b.close();
console.log(failed ? 'FAILED' : 'all right');
process.exit(failed ? 1 : 0);
