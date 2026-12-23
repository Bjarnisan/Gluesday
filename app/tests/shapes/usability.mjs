/**
 * Somebody who has never seen the card's shapes (CUT-190 to CUT-193), at the Simple interface, with the mouse and what can be read on screen:
 * make this card a heart, let a piece stick out, undo it, start a new card in a shape, draw one's own, take a piece's outline.
 *   node tests/shapes/usability.mjs --base http://localhost:5478 --out <dir>
 * Says for each step whether it worked and whether the thing to click was in view without scrolling. Exit code 1 when a step failed.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { flag, LEVEL_KEY, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const out = String(flag('out', ''));
if (!out) throw new Error('--out <dir>');
mkdirSync(out, { recursive: true });
let bad = 0, shots = 0;
const step = (name, ok, more = '') => { if (!ok) bad++; log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`); };

await withDemo({ width: 1440, height: 900, attempts: 1 }, async ({ page, errors }) => {
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 1, level: 'simple' })), LEVEL_KEY);
  await page.reload();
  await page.waitForFunction(() => window.__store?.getState().project.layers.length >= 6 && window.__engine);
  const idle = () => waitRenderIdle(page);
  await idle();
  page.setDefaultTimeout(8000);
  const shot = async (name) => { await idle(); await page.screenshot({ path: join(out, `${String(++shots).padStart(2, '0')}-${name}.png`) }); };
  const project = () => page.evaluate(() => { const p = window.__store.getState().project; return { shape: p.background.shape?.kind ?? 'rect', edge: p.background.edge, over: p.background.overEdge, layers: p.layers.map((l) => ({ id: l.id, name: l.name, over: l.overEdge, x: l.transform.x, y: l.transform.y })), W: p.canvas.widthPx, H: p.canvas.heightPx }; });
  const at = (x, y) => page.evaluate(([x, y]) => { const { zoom, panX, panY } = window.__store.getState().ui, r = document.querySelector('canvas').getBoundingClientRect(); return [r.left + panX + x * zoom, r.top + panY + y * zoom]; }, [x, y]);
  const seen = async (loc) => { const b = await loc.boundingBox(), v = page.viewportSize(); return !!b && b.y >= 0 && b.y + b.height <= v.height && b.x >= 0 && b.x + b.width <= v.width && loc.evaluate((el) => { const r = el.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && (el === t || el.contains(t)); }); };

  // 1. this card becomes a heart: by the Style menu, by a right click on the card, or by looking through the Style tab
  await shot('start');
  const heart = page.getByRole('radio', { name: 'Heart' }).first();
  await page.getByText('Style', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await shot('style-menu');
  await page.getByText(/^Card shape/).first().click();
  await page.waitForTimeout(500);
  step('Style menu > Card shape brings the shapes into view', await seen(heart));
  await page.getByRole('tab', { name: 'Layers' }).click();
  await page.mouse.click(...(await at(0.5 * 1500, 0.08 * 2100)), { button: 'right' });
  await page.waitForTimeout(300);
  await page.getByText('Change the card’s shape').first().click();
  await page.waitForTimeout(500);
  step('so does a right click on the card', await seen(heart));
  await shot('style-tab');
  await heart.scrollIntoViewIfNeeded();
  await heart.click();
  await shot('heart');
  step('one click makes a heart', (await project()).shape === 'heart');
  // (the words at the bottom are gone: does one see that, and what to do?)
  await page.waitForTimeout(500);
  const line = page.locator('.cs-edge'), inside = page.getByRole('button', { name: 'Move them inside' });
  step('it says that pieces are cut off', (await line.count()) > 0 && /\d+ pieces are cut off by the edge/.test(await line.innerText()), (await line.count()) ? (await line.innerText()).replace(/\n/g, ' / ') : 'nothing');
  step('the button for it is in view', (await inside.count()) > 0 && (await seen(inside)));
  if (await inside.count()) await inside.click();
  await page.waitForTimeout(900);
  await shot('moved-inside');
  step('one click brings them all in, and the line goes', (await line.count()) === 0);
  // (and printed? by File > Print, as anybody would)
  await page.getByText('File', { exact: true }).first().click();
  await page.getByText(/^Print/).first().click();
  const print = page.getByRole('dialog'), shown = print.locator('.pk-exp-file img');
  await shown.waitFor({ timeout: 40000 });
  await shot('print');
  const words = (await print.locator('.pk-exp-what').allInnerTexts()).join(' ');
  step('printing shows the heart and says where to cut', /in its shape/.test(words) && /cut along the thin line/i.test(words) && !/rectangle/.test(words), words);
  await print.getByRole('button', { name: 'Cut-out kit' }).or(print.getByRole('radio', { name: 'Cut-out kit' })).first().click();
  await page.waitForTimeout(1500);
  await shown.waitFor({ timeout: 40000 });
  await shot('print-kit');
  await print.getByRole('button', { name: 'Folded card' }).or(print.getByRole('radio', { name: 'Folded card' })).first().click();
  await page.waitForTimeout(1500);
  await shown.waitFor({ timeout: 40000 });
  await shot('print-folded');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(900);
  step('one Ctrl+Z puts them back', (await line.count()) > 0 && (await project()).shape === 'heart');
  await page.keyboard.press('Control+z');
  await idle();
  let p = await project();
  step('one Ctrl+Z makes it a rectangle again', p.shape === 'rect' && p.edge === 'clean', `edge ${p.edge}`);

  // 2. a piece sticks out (the pieces' own settings are under Layers, where the program starts)
  await page.getByRole('tab', { name: 'Layers' }).click();
  const star = p.layers.find((l) => /star/i.test(l.name)) ?? p.layers[p.layers.length - 1];
  const from = await at(star.x, star.y), to = await at(p.W * 0.99, star.y);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, from[1], { steps: 6 });
  await page.mouse.move(...to, { steps: 6 });
  await page.mouse.up();
  await shot('star-at-the-edge');
  const choice = page.getByText('Over the card’s edge');
  step('the piece at the edge offers it, no digging', (await choice.count()) > 0 && (await choice.first().isVisible()));
  step('and the line at the bottom says how', (await page.getByText('Right-click the piece to let it stick out').count()) > 0);
  if (await choice.count()) {
    log(`     the choice is ${(await seen(choice.first())) ? 'in view' : 'further down the panel'}`);
    await choice.first().scrollIntoViewIfNeeded();
    await shot('the-choice');
    await page.locator('.lv-setting', { hasText: 'Over the card’s edge' }).getByRole('button').first().click();
    await page.getByRole('option', { name: 'Let it stick out' }).click();
  }
  await shot('star-sticks-out');
  step('it sticks out', (await project()).layers.find((l) => l.id === star.id).over === 'out');
  await page.keyboard.press('Control+z');
  await idle();
  step('Ctrl+Z cuts it off again', !(await project()).layers.find((l) => l.id === star.id).over);
  // the same with the right mouse button
  const now = (await project()).layers.find((l) => l.id === star.id), spot = await at(now.x - 25, now.y);
  await page.mouse.click(...spot, { button: 'right' });
  await page.waitForTimeout(400);
  await shot('right-click');
  const item = page.getByText('Let it stick out over the edge');
  step('the right-click menu has it too', (await item.count()) > 0);
  if (await item.count()) await item.first().click();
  step('and it works', (await project()).layers.find((l) => l.id === star.id).over === 'out');
  await page.waitForTimeout(900);
  await page.mouse.click(...spot, { button: 'right' });
  await page.waitForTimeout(400);
  const like = page.getByText('Cut the card in this shape');
  step('a card like this piece', (await like.count()) > 0);
  if (await like.count()) await like.first().click();
  await shot('card-like-the-star');
  step('the card has the outline of the piece', (await project()).shape === 'own');

  // 3. one's own shape, drawn
  await page.getByRole('tab', { name: 'Style' }).click();
  await page.getByRole('radio', { name: 'Rectangle' }).first().click();
  await page.getByRole('radio', { name: 'My own shape' }).first().click();
  await shot('own');
  await page.getByRole('button', { name: 'Draw it' }).click();
  await shot('draw-it');
  const c = await at(p.W / 2, p.H / 2), e = await at(p.W * 0.95, p.H * 0.9), rx = e[0] - c[0], ry = e[1] - c[1];
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * 2 * Math.PI, k = 1 - 0.18 * Math.cos(3 * a), q = [c[0] + rx * k * 0.85 * Math.sin(a), c[1] - ry * k * 0.85 * Math.cos(a)];
    await page.mouse.move(...q);
    if (!i) await page.mouse.down();
  }
  await page.mouse.up();
  await shot('own-drawn');
  p = await project();
  step('the drawn loop is the card', p.shape === 'own');
  step('the scissors cut paper again', await page.evaluate(() => window.__store.getState().ui.tool === 'select'));

  // 4. a new card in a shape
  await page.getByText('File', { exact: true }).first().click();
  await page.getByText(/^New card/).first().click();
  await page.waitForTimeout(500);
  await shot('new-card');
  const dialog = page.getByRole('dialog');
  const tree = dialog.getByRole('radio', { name: 'Tree' }).first();
  step('New card shows the shapes', await tree.isVisible());
  step('in view without scrolling', await seen(tree));
  await tree.click();
  await shot('new-card-tree');
  await dialog.getByRole('button', { name: 'Start cutting' }).click();
  await page.waitForTimeout(600);
  const discard = page.getByRole('button', { name: /start a new card|discard|don.t save|without saving/i });
  if (await discard.count()) await discard.first().click();
  await page.waitForTimeout(800);
  await shot('new-tree');
  step('the new card is a tree', (await project()).shape === 'tree');

  const mine = errors.filter((x) => !x.includes('502') && !x.includes('403') && !x.includes('503'));
  step('no errors in the page', !mine.length, mine.slice(0, 3).join(' | '));
});
process.exitCode = bad ? 1 : 0;
