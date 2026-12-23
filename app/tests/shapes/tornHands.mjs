/**
 * A piece across the card's torn edge (CUT-199), by hand: the demo card torn as a heart, the star dragged onto its edge and
 * off again with the mouse, turned and scaled by its handles, Ctrl+Z and Ctrl+Y, the card saved to a file and opened again.
 * Writes pictures of the star's corner of the card after each step and how long the tear took after each drop.
 *   node tests/shapes/tornHands.mjs --base http://localhost:5185 --out <dir>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, log, setView, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const out = String(flag('out', ''));
if (!out) throw new Error('--out <dir>');
mkdirSync(out, { recursive: true });
const report = [];
const note = (s) => (report.push(s), log(s));

await withDemo({ width: 1300, height: 950, dpr: 1 }, async ({ page, errors }) => {
  await page.evaluate(async () => {
    const st = window.__store, p = st.getState().project;
    st.setState({ project: { ...p, background: { ...p.background, edge: 'torn', shape: { v: 1, kind: 'heart' } } } });
  });
  await waitRenderIdle(page);
  // (frames longer than 50 ms, and when a tear is being worked out in a worker: engine status `building`)
  await page.evaluate(() => {
    window.__ev = [];
    let last = performance.now(), b = 0;
    const tick = () => {
      const n = performance.now(), s = window.__engine.getStatus().building;
      if (n - last > 50) window.__ev.push(['long', Math.round(n - last), Math.round(last)]);
      if (s !== b) window.__ev.push(['building', s, Math.round(n)]), (b = s);
      last = n;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const at = (x, y) => page.evaluate(([x, y]) => { const { zoom, panX, panY } = window.__store.getState().ui, r = document.querySelector('canvas').getBoundingClientRect(); return [r.left + panX + x * zoom, r.top + panY + y * zoom]; }, [x, y]);
  const star = () => page.evaluate(() => { const l = window.__store.getState().project.layers.find((q) => q.name === 'Gold star'); return { x: l.transform.x, y: l.transform.y, r: l.transform.rotation, s: l.transform.scale }; });
  // where the heart's torn edge crosses the star's row, on the right (canvas px)
  const edgeX = await page.evaluate(async (y) => {
    const { cardOutline } = await import('/src/cut/cardOutline.ts'), { cardEdgeAt } = await import('/src/build/cardEdgeAt.ts');
    const p = window.__store.getState().project, a = cardEdgeAt(cardOutline(p));
    for (let x = p.canvas.widthPx; x > 0; x -= 2) if (a(0, x, y) > 0) return x;
    return null;
  }, (await star()).y + 120);
  let shots = 0;
  const shot = async (name) => {
    const s = await star(), [x, y] = await at(s.x, s.y);
    await page.screenshot({ path: join(out, `${String(++shots).padStart(2, '0')}-${name}.png`), clip: { x: x - 220, y: y - 180, width: 440, height: 360 } });
  };
  const mark = () => page.evaluate(() => performance.now());
  /** After `t0`: the longest frame, and when the worker's tear came back (ms after t0). */
  const after = (t0) => page.evaluate((t0) => {
    const ev = window.__ev.filter((e) => e[2] >= t0 - 1);
    const done = ev.filter((e) => e[0] === 'building' && e[1] === 0).map((e) => e[2] - t0);
    return { longest: Math.max(0, ...ev.filter((e) => e[0] === 'long').map((e) => e[1])), tornAfterMs: done.length ? Math.round(done[done.length - 1]) : null };
  }, t0);
  const drag = async (from, to, steps = 20) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps });
    const t0 = await mark();
    await page.mouse.up();
    return t0;
  };
  const settle = async (t0, name) => {
    // (just after the drop: still the card's trim, the tear comes when it lay still)
    await page.waitForTimeout(60);
    await shot(`${name}-at-drop`);
    await waitRenderIdle(page);
    await shot(`${name}-torn`);
    note(`${name}: ${JSON.stringify(await after(t0))}`);
  };

  let s = await star();
  // (close enough to see the edge: 80 %, the star's row of the edge in the middle)
  await setView(page, 0.8, edgeX - 150, s.y + 60, 650, 475);
  await shot('start');
  // 1. onto the edge
  let t0 = await drag(await at(s.x, s.y), await at(edgeX, s.y + 120));
  await settle(t0, 'onto-edge');
  // 2. turned by its pin
  const pin = await page.locator('.vp-rot-pin').first().boundingBox();
  s = await star();
  const [cx, cy] = await at(s.x, s.y), px = pin.x + pin.width / 2, py = pin.y + pin.height / 2, R = Math.hypot(px - cx, py - cy);
  t0 = await drag([px, py], [cx + R * Math.sin(0.6), cy - R * Math.cos(0.6)]);
  await settle(t0, 'turned');
  // 3. scaled up by a corner
  const c = await page.locator('[data-handle="corner2"] .vp-hit').first().boundingBox();
  t0 = await drag([c.x + c.width / 2, c.y + c.height / 2], [c.x + c.width / 2 + 40, c.y + c.height / 2 + 40]);
  await settle(t0, 'scaled');
  const torn = await star();
  // 4. undo the scale, redo it
  t0 = await mark();
  await page.keyboard.press('Control+z');
  await settle(t0, 'undo');
  t0 = await mark();
  await page.keyboard.press('Control+y');
  await settle(t0, 'redo');
  // 5. off the edge again
  s = await star();
  t0 = await drag(await at(s.x, s.y), await at(edgeX - 380, s.y + 60));
  await settle(t0, 'off-edge');
  t0 = await mark();
  await page.keyboard.press('Control+z');
  await settle(t0, 'back-on-edge');
  // 6. the picture across the edge: the tree, twice its size, over the left side of the heart
  t0 = await page.evaluate(() => {
    const st = window.__store, p = st.getState().project, t0 = performance.now();
    st.setState({ project: { ...p, layers: p.layers.map((l) => (l.name === 'Christmas tree' ? { ...l, transform: { ...l.transform, x: 0.12 * p.canvas.widthPx, scale: 2 * l.transform.scale } } : l)) } });
    return t0;
  });
  await waitRenderIdle(page);
  note(`tree across the edge: ${JSON.stringify(await after(t0))}`);
  // (what the tearing alone costs, here on the main thread as an export does it; on screen it runs in a piece worker)
  note(`tearing alone, main thread: ${JSON.stringify(await page.evaluate(async () => {
    const { ownLine } = await import('/src/build/ownTear.ts'), { keptPieces } = await import('/src/build/keptPiece.ts');
    const e = window.__engine, p = e.project, ms = {};
    for (const r of e.renderInput(p).layers) {
      const l = p.layers.find((q) => q.id === r.layer.id), built = l && e.builder.latest(l.id);
      if (!built) continue;
      const t0 = performance.now(), line = ownLine(p, l, built, r.layerMatrix), t1 = performance.now();
      if (line) keptPieces(line.near, line.opts);
      if (line) ms[l.name] = { line: Math.round(t1 - t0), tear: Math.round(performance.now() - t1), px: line.near.reduce((n, q) => n + q.width * q.height, 0) };
    }
    return ms;
  }))}`);
  // 7. saved to a file and opened again: the same tear?
  const before = await page.evaluate(() => window.__engine.exportPng(0.5, 'final').then((b) => b.arrayBuffer()).then((a) => Array.from(new Uint8Array(a))));
  const bytes = await page.evaluate(async () => Array.from((await (await import('/src/project/io.ts')).buildProjectZip(window.__store.getState().project, { thumbnail: false })).bytes));
  await page.reload();
  await page.waitForFunction(() => window.__store?.getState().project.layers.length >= 6 && window.__engine);
  await waitRenderIdle(page);
  await page.evaluate(async (b) => (await import('/src/project/io.ts')).openProjectBytes(new Uint8Array(b), { savedName: null, fileName: 'torn.gluesday' }), bytes);
  await waitRenderIdle(page);
  const again = await page.evaluate(() => window.__engine.exportPng(0.5, 'final').then((b) => b.arrayBuffer()).then((a) => Array.from(new Uint8Array(a))));
  writeFileSync(join(out, 'saved.png'), Buffer.from(before));
  writeFileSync(join(out, 'reopened.png'), Buffer.from(again));
  const same = before.length === again.length && before.every((v, i) => v === again[i]);
  note(`saved and opened again: ${same ? 'the very same picture' : 'DIFFERENT'} (star ${JSON.stringify(torn)})`);
  await shot('reopened');
  const mine = errors.filter((e) => !e.includes('502'));
  if (mine.length) note('page errors:\n' + mine.slice(0, 8).join('\n'));
});
writeFileSync(join(out, 'report.txt'), report.join('\n') + '\n');
