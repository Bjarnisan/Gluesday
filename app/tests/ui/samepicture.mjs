#!/usr/bin/env node
/**
 * Is the picture of the interface the same as with the program as it was? Both are put into the same states (pieces picked, a group, a locked
 * piece, one under the pointer, in the middle of a drag with its signs and lines, turned by the pin, a slider held, words typed, and after each
 * of these) and the window is compared px by px, on a screen at 100 % and at 150 %. The card itself is not drawn (app/tests/zoom looks at that).
 *
 *   node tests/ui/samepicture.mjs --base http://127.0.0.1:5173 --against http://127.0.0.1:5174 [--scale 1,1.5] [--out <folder>] [--browser <chromium>]
 *
 * `--against` the same address as `--base`: what two runs of one program differ by. --out: the pictures that differ, and where (red).
 * Says for each: how many px differ, by how much at most (of 255), and how many of them by more than 8.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readyCard } from '../perf/onecard.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const [BASE, AGAINST] = ['base', 'against'].map((k) => String(opt(k, 'http://127.0.0.1:5173')).replace(/\/$/, '')), OUT = opt('out', '');
if (OUT) mkdirSync(OUT, { recursive: true });
/** (the scale of a real screen: what Playwright calls deviceScaleFactor lays the page out as at 100 % and only paints it larger, and rounds elsewhere) */
const open = (scale) => chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, args: [`--force-device-scale-factor=${scale}`, `--window-size=1440,1000`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--no-sandbox'] });

async function shots(base, scale) {
  const browser = await open(scale), page = await (await browser.newContext({ viewport: null })).newPage(), pause = (ms) => page.waitForTimeout(ms), out = [];
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => console.log(`FAIL error on the page (${base}): ${e.message.slice(0, 300)}`));
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '' }));
  await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
  await page.goto(`${base}/?level=all`);
  await page.waitForFunction(() => window.__store && window.__engine && window.__projectIO && (window.__stopsParts || !/assets/.test(document.querySelector('script[src]')?.src ?? '')));
  // (the version is another, the caret blinks, and what moves by itself is at another point each time)
  await page.addStyleTag({ content: '.vp-warm, .pk-version { display: none !important; } * { caret-color: transparent !important; transition: none !important; } .vp-tug .vp-sel { animation: none !important; }' });
  await page.evaluate(() => void (window.__engine.frame = () => {}));
  await readyCard(page);
  await page.evaluate(() => window.__card(40));
  const still = () => page.waitForFunction(() => !window.__engine.getStatus().building && !window.__projectIO.autosave.getAutosaveStats().writing, null, { polling: 50, timeout: 120000 });
  await pause(6000);
  const shot = async (name, wait = 600) => { await still(); await pause(wait); out.push([name, await page.screenshot({ animations: 'allow' })]); };
  const S = (fn, arg) => page.evaluate(fn, arg), box = (sel) => S((sel) => { const e = document.querySelector(sel); e.scrollIntoViewIfNeeded?.(); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel), undo = () => S(() => { const s = window.__store; while (s.getState().past.length > window.__steps) s.getState().undo(); });
  await S(() => void (window.__steps = window.__store.getState().past.length));
  const pick = async (ids) => { await S((ids) => { document.activeElement?.blur?.(); window.__store.getState().select(ids); }, ids); await page.mouse.move(700, 20); await still(); await pause(500); };

  await pick([]);
  await shot('nothing picked');
  for (const id of ['word', 'photo', 'heart']) { await pick([id]); await shot(`picked: ${id}`); }
  await pick(['word', 'photo', 'heart']);
  await shot('three picked');
  const group = await S(() => { const p = window.__store.getState().project, g = p.groups?.list[0]?.id; return g ? p.layers.filter((l) => p.groups.parent[l.id] === g).map((l) => l.id) : null; });
  if (group) { await pick(group); await shot('a group picked'); }
  await S(() => window.__store.getState().updateLayer('photo', (l) => void (l.locked = true)));
  await pick(['photo']);
  await shot('a locked piece');
  await undo();
  await pick([]);
  const at = await S(() => { const s = window.__store.getState(), t = s.project.layers.find((l) => l.id === 'photo').transform, b = document.querySelector('.viewport').getBoundingClientRect(); return [b.x + t.x * s.ui.zoom + s.ui.panX, b.y + t.y * s.ui.zoom + s.ui.panY]; });
  await page.mouse.move(...at);
  await pause(300);
  await shot('under the pointer');
  await S(() => window.__store.getState().setUi({ showCutLines: true }));
  await pick(['word']);
  await shot('cut lines');
  await S(() => window.__store.getState().setUi({ showCutLines: false }));

  // in the middle of a drag, at several places, one of them where it snaps
  for (const [id, steps] of [['photo', [[7, -3], [40, -20], [131, -64], [180, -88]]], ['word', [[3, 5], [0, 60]]]]) {
    await pick([id]);
    const b = await box('.vp-frame'), x = b.x + b.w / 2, y = b.y + b.h / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 2, y);
    for (const [dx, dy] of steps) { await page.mouse.move(x + dx, y + dy, { steps: 3 }); await pause(500); await shot(`dragging ${id} ${dx},${dy}`, 200); }
    await page.mouse.up();
    await page.mouse.move(700, 20);
    await shot(`dragged: ${id}`, 1200);
    await undo();
    await still();
  }
  await pick(['photo']);
  const pin = await box('.vp-rot-pin'), f = await box('.vp-frame');
  await page.mouse.move(pin.x + pin.w / 2, pin.y + pin.h / 2);
  await pause(200);
  await shot('over the pin');
  await page.mouse.down();
  await page.mouse.move(f.x + f.w, f.y, { steps: 4 });
  await pause(500);
  await shot('turning', 300);
  await page.mouse.up();
  await undo();
  await pick(['photo']);
  const chip = await box('.vp-corner-chip');
  await page.mouse.move(chip.x + chip.w / 2, chip.y + chip.h / 2);
  await pause(200);
  await shot('over a corner');
  const sl = await box('.rp-props input[type=range][aria-label="Size"]');
  const v = await S(() => { const e = document.querySelector('.rp-props input[type=range][aria-label="Size"]'); return (e.value - e.min) / (e.max - e.min); });
  await page.mouse.move(sl.x + 8 + v * (sl.w - 16), sl.y + sl.h / 2);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) { await page.mouse.move(sl.x + 8 + (0.1 + 0.01 * k) * (sl.w - 16), sl.y + sl.h / 2); await pause(40); }
  await pause(600);
  await shot('a slider held', 400);
  await page.mouse.up();
  await shot('a slider let go', 1200);
  await undo();
  await pick(['word']);
  await page.click('.rp-props textarea');
  await page.keyboard.press('Control+End');
  for (const k of 'abcde') { await page.keyboard.press(k); await pause(80); }
  await shot('typing', 300);
  await page.mouse.move(700, 20);
  await shot('typed', 2200);
  await S(() => document.querySelector('.rp-props').scrollBy(0, 900));
  await shot('the properties rolled on', 800);
  await S(() => document.querySelector('.rp-props').scrollBy(0, 9000));
  await shot('the properties rolled to the end', 800);
  console.log(`(${base}: a window of ${await S(() => `${innerWidth} x ${innerHeight}, ${devicePixelRatio}`)})`);
  await browser.close();
  return out;
}

const bench = await open(1), tool = await bench.newPage();
/** px that differ, the largest difference, px that differ by more than 8, and the picture of it. */
const differ = (a, b) => tool.evaluate(async ([a, b]) => {
  const px = async (s) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
  const [A, B] = [await px(a), await px(b)], D = new ImageData(A.width, A.height);
  let n = 0, most = 0, clear = 0, box = [1e9, 1e9, 0, 0];
  for (let i = 0; i < A.data.length; i += 4) {
    const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2])), grey = 200 + A.data[i + 1] / 5;
    D.data.set(d ? [255, 255 - Math.min(255, 60 + 8 * d), 0, 255] : [grey, grey, grey, 255], i);
    if (!d) continue;
    n++; most = Math.max(most, d); if (d > 8) clear++;
    const x = (i / 4) % A.width, y = Math.floor(i / 4 / A.width);
    box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
  }
  if (!n) return [0, 0, 0, null, null];
  const c = new OffscreenCanvas(A.width, A.height);
  c.getContext('2d').putImageData(D, 0, 0);
  const u = new Uint8Array(await (await c.convertToBlob()).arrayBuffer());
  return [n, most, clear, box, btoa(Array.from(u, (v) => String.fromCharCode(v)).join(''))];
}, [a.toString('base64'), b.toString('base64')]);

let other = 0;
for (const scale of String(opt('scale', '1,1.5')).split(',').map(Number)) {
  const now = await shots(BASE, scale), was = await shots(AGAINST, scale);
  console.log(`\n${100 * scale} %`);
  for (const [i, [name, a]] of now.entries()) {
    const [n, most, clear, where, pic] = await differ(a, was[i][1]);
    if (n) other++;
    console.log(`${n ? 'differs' : 'same   '} ${name}${n ? `: ${n} px, by ${most} at most, ${clear} by more than 8, within ${where.join(',')}` : ''}`);
    if (n && OUT) { const f = `${OUT}/${100 * scale}-${name.replace(/[^\w]+/g, '-')}`; writeFileSync(`${f}-is.png`, a); writeFileSync(`${f}-was.png`, was[i][1]); writeFileSync(`${f}-where.png`, Buffer.from(pic, 'base64')); }
  }
}
console.log(other ? `\n${other} differ` : '\nall the same');
await bench.close();
process.exit(0);
