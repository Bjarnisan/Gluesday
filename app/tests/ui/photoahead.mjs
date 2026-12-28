#!/usr/bin/env node
/**
 * A photo on the cutting mat: its small copies are made in a worker (src/ui/ai/mat/shrink.ts) and the whole photo as a piece is made
 * before it is laid down (src/ui/ai/mat/ahead.ts). That both give what the page gave, byte for byte, and that the piece on the card is
 * always the one the mat showed. Real app, headless Edge, no graphics card needed; the pictures are drawn here.
 *
 *   node tests/ui/photoahead.mjs --base http://127.0.0.1:5274
 *
 * --base is the DEV SERVER (modules are imported from /src). PASS or FAIL per check; exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';

const i = process.argv.indexOf('--base'), BASE = (i > 0 ? process.argv[i + 1] : 'http://127.0.0.1:5173').replace(/\/$/, '');
let fails = 0;
const check = (name, ok, more = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${more}`}`); };

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), errors = [];
page.setDefaultTimeout(120000);
page.on('pageerror', (e) => errors.push(e.message));
await page.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
await page.waitForFunction(() => window.__engine && window.__store?.getState().project.layers.length >= 7);
const S = (fn, arg) => page.evaluate(fn, arg);
const calm = () => page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.warming && !s.building && !s.finishing; });
await calm();

await S(() => {
  /** A drawn picture as a file. `turned`: with the note cameras write when they are held upright. */
  window.__draw = async (w, h, type, { alpha = false, turned = false } = {}) => {
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d');
    let s = 5;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    if (!alpha) { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#9fb9c9'); g.addColorStop(1, '#4d5b3c'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
    for (let n = 0; n < 3000; n++) { x.fillStyle = `hsla(${rnd() * 360},45%,${20 + rnd() * 60}%,.35)`; x.beginPath(); x.arc(rnd() * w * (alpha ? 0.6 : 1), rnd() * h, (4 + rnd() * 70) * (w / 4000), 0, 7); x.fill(); }
    let b = new Uint8Array(await (await c.convertToBlob({ type, quality: 0.9 })).arrayBuffer());
    if (turned) {
      // APP1 with one entry: orientation 6
      const app1 = [0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
      b = new Uint8Array([...b.subarray(0, 2), ...app1, ...b.subarray(2)]);
    }
    return new Blob([b], { type });
  };
  window.__bytes = (img) => { const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); return x.getImageData(0, 0, img.width, img.height).data; };
  window.__sum = async (v) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', v))].slice(0, 8).map((n) => n.toString(16).padStart(2, '0')).join('');
});

for (const [name, w, h, type, opt] of [['a JPEG photo of 12 million pixels', 4000, 3000, 'image/jpeg', {}], ['one held upright', 3000, 2000, 'image/jpeg', { turned: true }], ['a PNG you can see through', 2600, 1900, 'image/png', { alpha: true }], ['a WebP', 2500, 1700, 'image/webp', {}]]) {
  const r = await S(async ([w, h, type, opt]) => {
    const { shrunkBitmap, shrunkFile } = await import('/src/ui/ai/mat/shrink.ts');
    const blob = await window.__draw(w, h, type, opt), full = await createImageBitmap(blob), id = `t${w}${type}`;
    const k = 1536 / Math.max(full.width, full.height), W = Math.round(full.width * k), H = Math.round(full.height * k);
    const page = window.__bytes(await createImageBitmap(full, { resizeWidth: W, resizeHeight: H, resizeQuality: 'high' }));
    // (no picture unpacked on the page is handed over: if the worker failed this would throw, not quietly pass)
    const made = window.__bytes(await shrunkBitmap(id, blob, null, W, H));
    let off = 0, most = 0;
    for (let n = 0; n < page.length; n++) { const d = Math.abs(page[n] - made[n]); if (d) off++; if (d > most) most = d; }
    const s = Math.min(1, 240 / Math.max(full.width, full.height)), c = new OffscreenCanvas(Math.round(full.width * s), Math.round(full.height * s)), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(full, 0, 0, c.width, c.height);
    const was = await (await c.convertToBlob({ type: 'image/webp', quality: 0.86 })).arrayBuffer(), now = await (await shrunkFile(id, blob, full.width, full.height, 240)).arrayBuffer();
    return { size: [full.width, full.height], of: page.length, off, most, same: page.length === made.length, thumb: (await window.__sum(was)) === (await window.__sum(now)), bytes: [was.byteLength, now.byteLength] };
  }, [w, h, type, opt]);
  if (opt.turned) check(`${name}: it is turned at all`, r.size[0] === h, r.size.join());
  check(`${name}: the copy on the mat is the same, byte for byte`, r.same && r.off === 0, JSON.stringify(r));
  check(`${name}: the thumbnail is the same file`, r.thumb, JSON.stringify(r.bytes));
}

// ---- laid down ---------------------------------------------------------------------------------------------------------
await S(async () => { window.__photo = new File([await window.__draw(2400, 1800, 'image/jpeg')], 'photo.jpg', { type: 'image/jpeg' }); });
const drop = async () => {
  await S(() => { const dt = new DataTransfer(); dt.items.add(window.__photo); const v = document.querySelector('[data-testid=viewport]'), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: 600, clientY: 400 }; v.dispatchEvent(new DragEvent('dragover', o)); v.dispatchEvent(new DragEvent('drop', o)); });
  await page.waitForSelector('[data-testid=mat-canvas]');
  await page.waitForFunction(() => window.__ai?.doc);
};
const button = () => page.locator('button').filter({ hasText: /Cut out the whole photo/ }).last();
/** What the engine has made of a piece, against the same piece made anew by an engine that has never seen it. */
const compare = (id) => S(async (id) => {
  const { LayerBuilder } = await import('/src/build/builder.ts'), p = window.__store.getState().project, l = p.layers.find((x) => x.id === id);
  const sums = async (b) => ({ scale: b.buildScale, preview: !!b.preview, pieces: await Promise.all(b.pieces.map(async (q) => [q.x, q.y, q.width, q.height, await window.__sum(q.albedo.data), await window.__sum(q.fields), q.glue ? await window.__sum(q.glue) : ''].join())) });
  const has = await window.__engine.builder.ensure(p, l), anew = await new LayerBuilder().ensure(p, l);
  return { has: await sums(has), anew: await sums(anew), look: l.look };
}, id);
const known = () => S(() => window.__store.getState().project.layers.map((l) => l.id));
const added = async (was) => { await page.waitForFunction((n) => window.__store.getState().project.layers.length > n, was.length); return (await known()).find((id) => !was.includes(id)); };
/** From now on: every full build that is started, by piece. */
await S(() => { const b = window.__engine.builder, f = b.build; window.__built = []; b.build = function (id, p, l, k, preview, ...r) { if (!preview) window.__built.push(id); return f.call(this, id, p, l, k, preview, ...r); }; });
const built = () => S(() => window.__built.splice(0));
/** The card on the screen, whole, once nothing changes any more. `fresh`: with everything put on the graphics card again. */
const picture = async (fresh) => {
  await calm();
  await page.waitForTimeout(1500);
  return S((fresh) => new Promise((ok) => {
    const e = window.__engine;
    if (fresh) e.releaseGpu();
    const off = e.onFrame(() => { off(); createImageBitmap(e.canvas).then(async (b) => ok({ sum: await window.__sum(window.__bytes(b)), size: [b.width, b.height] })); });
    e.exactAgain?.();
    e.requestRender();
  }), fresh);
};
/** The papers of a piece as it was made, and how many of such papers are on the graphics card. */
const papers = (id) => S((id) => window.__engine.builder.latest(id)?.pieces.map((p) => p.version) ?? [], id);
const uploaded = (versions) => S((versions) => versions.filter((v) => window.__engine.renderer.cache.map.has(v)).length, versions);

let was = await known();
await drop();
await page.waitForTimeout(1500);
await calm();
await page.waitForTimeout(500);
const ahead = await built(), its = await papers(ahead[0]), there = await uploaded(its), before = await S(() => ({ n: window.__store.getState().project.layers.length, past: window.__store.getState().past.length }));
check('on the mat: the whole photo is made once, and nothing of it is on the card', new Set(ahead).size === 1 && ahead.length === 1 && before.n === was.length, JSON.stringify({ ahead, before }));
check('and it is on the graphics card already', its.length > 0 && there === its.length, JSON.stringify([its, there]));
await button().click();
let id = await added(was);
await calm();
check('laid down: it is the piece that was made, and it is not made a second time', id === ahead[0] && !(await built()).includes(id), id);
let c = await compare(id);
check('and byte for byte what is made anew', c.has.pieces.length > 0 && JSON.stringify(c.has) === JSON.stringify(c.anew), JSON.stringify(c));
const shown = await picture(false), anew = await picture(true);
check('the card looks the same, to the last digit, as with everything uploaded again', shown.sum === anew.sum, JSON.stringify([shown, anew]));
await page.keyboard.press('Control+z');
await page.waitForFunction((n) => window.__store.getState().project.layers.length === n, was.length);
await page.keyboard.press('Control+y');
check('undo takes it away and redo brings it back', (await added(was)) === id);

was = await known();
await drop();
await button().click();
id = await added(was);
await calm();
c = await compare(id);
check('laid down at once, before it could be made: the same as made anew', JSON.stringify(c.has) === JSON.stringify(c.anew), JSON.stringify(c));

was = await known();
await built();
await drop();
await page.waitForTimeout(1500);
await calm();
const skill = page.locator('.cm-dialog').getByRole('slider', { name: 'Skill' }).first(), at = +(await skill.getAttribute('aria-valuenow') ?? await skill.inputValue());
await skill.focus();
for (let n = 0; n < 12; n++) await page.keyboard.press(at > 0.5 ? 'ArrowLeft' : 'ArrowRight');
await button().click();
id = await added(was);
await calm();
c = await compare(id);
check('skill changed just before: the piece has the new skill', c.look.cut?.skill !== undefined && Math.abs(c.look.cut.skill - at) > 0.05, JSON.stringify([at, c.look]));
check('and is made for it, not the one from before', JSON.stringify(c.has) === JSON.stringify(c.anew), JSON.stringify(c));

was = await known();
await drop();
await page.waitForTimeout(1500);
await calm();
await S(() => { const d = window.__ai.doc, s = new Uint8Array(d.W * d.H); for (let y = Math.round(d.H * 0.2); y < d.H * 0.8; y++) s.fill(255, y * d.W + Math.round(d.W * 0.3), y * d.W + Math.round(d.W * 0.7)); d.applySelection(s, 'add', 'Lasso'); });
await page.waitForTimeout(300);
await page.locator('.cm-dialog button').filter({ hasText: /Cut it out/ }).last().click();
id = await added(was);
await calm();
c = await compare(id);
const masked = await S((id) => !!window.__store.getState().project.layers.find((l) => l.id === id).maskAssetId, id);
check('a part selected after the whole was made: the part is laid down', masked && JSON.stringify(c.has) === JSON.stringify(c.anew), JSON.stringify(c));

was = await known();
await built();
await drop();
await page.waitForTimeout(1500);
await calm();
await page.waitForTimeout(500);
const gone = await built(), left = await papers(gone[0]), held = await uploaded(left);
await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__store.getState().ui.dialog !== 'cutting-mat');
await page.waitForTimeout(500);
await calm();
await S(() => window.__engine.requestRender());
await page.waitForTimeout(1500);
check('the mat closed without cutting: no piece, and nothing of it left on the graphics card', gone.length === 1 && left.length > 0 && held === left.length && (await known()).join() === was.join() && (await uploaded(left)) === 0, JSON.stringify([gone, left, held]));
check('no error on the page', !errors.length, errors.join(' | '));

await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
