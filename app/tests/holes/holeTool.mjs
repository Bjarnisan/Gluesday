#!/usr/bin/env node
/**
 * The Holes tool as somebody uses it who has never seen it (docs/HOLES.md): found by its name, clicked, dragged, undone, taken away, and the piece with a
 * hole copied, moved and deleted. Real mouse and keyboard only. Exit 1 when a step does not do what it says.
 *   node tests/holes/holeTool.mjs --base <url> --out <dir>
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { outDir, reporter, sleep, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const dir = outDir('holeTool'), rep = reporter('holeTool');
await withDemo({ width: 1366, height: 768, dpr: 1 }, async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await sleep(600);
  const shot = async (name) => { await waitRenderIdle(page, { quietMs: 300 }); writeFileSync(join(dir, `${name}.png`), await page.screenshot()); };
  const now = () => page.evaluate(() => {
    const s = window.__store.getState(), p = s.project;
    return { card: p.pokes?.list.length ?? 0, pieces: p.layers.filter((l) => l.pokes).map((l) => [l.id, l.pokes.list.length]), layers: p.layers.length, tool: s.ui.tool, status: s.ui.status, picked: s.ui.selection ?? s.selection ?? null };
  });
  /** Canvas px -> the screen. */
  const at = (fx, fy) => page.evaluate(([fx, fy]) => {
    const s = window.__store.getState(), c = document.querySelector('canvas.viewport-canvas').getBoundingClientRect(), { zoom, panX, panY } = s.ui;
    return [c.left + panX + fx * s.project.canvas.widthPx * zoom, c.top + panY + fy * s.project.canvas.heightPx * zoom];
  }, [fx, fy]);
  const drag = async (a, b, steps = 25) => {
    await page.mouse.move(...a); await page.mouse.down();
    for (let i = 1; i <= steps; i++) await page.mouse.move(a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps);
  };

  // 1. found under Cut, by its name
  const chip = async (name) => { for (const role of ['radio', 'button']) { const c = page.getByRole(role, { name, exact: true }).first(); if (await c.isVisible().catch(() => false)) { await c.click(); return true; } } return false; };
  const cut = page.locator('.tb-word', { hasText: /^Cut$/ });
  /** Cut, then Holes: the way there without the key. */
  const takeHoles = async () => { if (!(await page.getByRole('radiogroup', { name: 'What you cut' }).or(page.getByLabel('What you cut')).first().isVisible().catch(() => false))) { await cut.click(); await sleep(200); } return chip('Holes'); };
  const words = await page.evaluate(() => [...document.querySelectorAll('.tb-slot')].map((b) => ({ t: b.textContent.trim(), bottom: Math.round(b.getBoundingClientRect().bottom) })));
  rep.check('H1', 'every tool fits on a screen of 1366 x 768', words.length === 9 && words.every((w) => w.bottom <= 768), { words });
  rep.check('H1', 'Holes is a choice under Cut', await takeHoles());
  await sleep(300);
  rep.check('H2', 'a click on it takes it in hand', (await now()).tool === 'hole');
  await shot('1-tool');

  // 2. a click: one hole
  const p1 = await at(0.12, 0.93);
  await page.mouse.move(...p1); await sleep(100);
  await page.mouse.click(...p1);
  await sleep(200);
  let s = await now();
  rep.check('H3', 'a click makes a hole and says so', s.card >= 1 && s.card <= 2 && /hole/i.test(s.status), s);
  const first = s.card;
  await shot('2-one-hole');

  // 3. a drag: a row, shown while the mouse moves
  await drag(await at(0.12, 0.88), await at(0.88, 0.88));
  await shot('3-while-dragging');
  await page.mouse.up(); await sleep(200);
  s = await now();
  rep.check('H4', 'a drag makes a row', s.card > first + 5, s);
  await shot('4-row');
  await page.keyboard.press('Control+z'); await sleep(300);
  rep.check('H5', 'one Ctrl+Z takes the whole row back', (await now()).card === first, await now());

  // 4. the punch, through a piece in the middle
  rep.check('H6', 'the hole punch can be picked', await chip('Hole punch'));
  await sleep(200);
  await shot('5-punch');
  const spot = await page.evaluate(() => {
    const st = window.__store.getState(), p = st.project;
    // the middle of the topmost piece that is there and not locked
    for (const l of [...p.layers].reverse()) if (['shape', 'image', 'text'].includes(l.kind) && !l.locked && l.visible !== false) {
      for (const r of window.__engine.outlines(l.id)) {
        const x = r.reduce((n, q) => n + q[0], 0) / r.length, y = r.reduce((n, q) => n + q[1], 0) / r.length;
        if (window.__engine.hitTest(x, y) === l.id && x > 0 && y > 0 && x < p.canvas.widthPx && y < p.canvas.heightPx) return [x / p.canvas.widthPx, y / p.canvas.heightPx, l.id, l.name];
      }
    }
    return null;
  });
  const p2 = await at(spot[0], spot[1]);
  await page.mouse.click(...p2); await sleep(300);
  s = await now();
  rep.check('H7', 'a hole over a piece goes through the piece and the card', s.card > first && s.pieces.some(([id]) => id === spot[2]), { spot, ...s });
  await shot('6-through-a-piece');

  // 5. copy, move, delete the piece
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await sleep(150);
  const beside = await page.evaluate((id) => {
    // a spot of the piece off its hole
    const p = window.__store.getState().project, rings = window.__engine.outlines(id), xs = rings.flat().map((q) => q[0]), ys = rings.flat().map((q) => q[1]);
    for (let j = 1; j < 20; j++) for (let i = 1; i < 20; i++) {
      const x = Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 20, y = Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * j) / 20;
      if (x > 0 && y > 0 && x < p.canvas.widthPx && y < p.canvas.heightPx && window.__engine.hitTest(x, y) === id) return [x / p.canvas.widthPx, y / p.canvas.heightPx];
    }
    return null;
  }, spot[2]);
  const before = await page.evaluate((id) => { const l = window.__store.getState().project.layers.find((q) => q.id === id); return { t: l.transform, pokes: l.pokes }; }, spot[2]);
  const from = await at(...beside);
  await page.keyboard.down('Alt'); await page.mouse.click(...from); await page.keyboard.up('Alt'); await sleep(200);
  const layers0 = (await now()).layers;
  await page.keyboard.press('Control+d'); await sleep(400);
  s = await now();
  rep.check('H8', 'a copy has the hole too', s.layers === layers0 + 1 && s.pieces.length >= 2, s);
  await page.keyboard.press('Control+z'); await sleep(300);
  await page.keyboard.down('Alt'); await page.mouse.click(...from); await page.keyboard.up('Alt'); await sleep(200);
  await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('Shift+ArrowRight'); await sleep(300);
  const after = await page.evaluate((id) => { const l = window.__store.getState().project.layers.find((q) => q.id === id); return { t: l.transform, pokes: l.pokes }; }, spot[2]);
  rep.check('H9', 'a moved piece takes its hole along', after.t.x !== before.t.x && JSON.stringify(after.pokes) === JSON.stringify(before.pokes), { x: [before.t.x, after.t.x] });
  await shot('7-moved');
  await page.keyboard.press('Delete'); await sleep(300);
  s = await now();
  rep.check('H10', 'deleting the piece leaves the hole in the card', s.layers === layers0 - 1 && s.card > first, s);

  // 6. take away
  await takeHoles(); await sleep(200);
  rep.check('H11', 'Take away can be picked', await chip('Take away'));
  const n = (await now()).card;
  const hole = await page.evaluate(() => { const p = window.__store.getState().project, q = p.pokes.list.at(-1); return [q.x / p.canvas.widthPx, q.y / p.canvas.heightPx]; });
  await page.mouse.click(...(await at(...hole))); await sleep(300);
  s = await now();
  rep.check('H11', 'a click on a hole takes it away', s.card < n, s);
  await shot('8-taken-away');

  // 7. a card with nothing on it but holes is no empty card
  const note = async (pokes) => {
    await page.evaluate((pokes) => { const st = window.__store.getState(); window.__store.setState({ tool: 'select', selection: [], project: { ...st.project, layers: [], pokes: pokes ? st.project.pokes : undefined } }); }, pokes);
    await sleep(500);
    return page.evaluate(() => /More tools are on the/.test(document.body.innerText));
  };
  const [full, bare] = [await note(true), await note(false)];
  rep.check('H12', 'the note "Empty card!" does not cover a card that has holes', !full && bare, { withHoles: full, without: bare });
  rep.done();
});
