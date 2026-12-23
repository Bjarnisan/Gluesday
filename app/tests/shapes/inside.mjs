/**
 * "Move them inside" on every shape (CUT-193): the card before and after, what the line said, how long it took, and that nothing is cut off afterwards.
 *   node tests/shapes/inside.mjs --base http://localhost:5478 --out <dir> [--only heart,trunk] [--scale 0.4]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const out = String(flag('out', '')), scale = Number(flag('scale', 0.4)), only = flag('only')?.split(',');
if (!out) throw new Error('--out <dir>');
mkdirSync(out, { recursive: true });
const of = (kind) => ({ v: 1, kind });
// (a trunk: a crown on a narrow stem, like the outline of a tree in a photo)
const trunk = { v: 1, kind: 'own', aspect: 0.7, ring: [[0.5, 0], [0.8, 0.1], [1, 0.3], [0.9, 0.5], [0.62, 0.55], [0.64, 1], [0.36, 1], [0.38, 0.55], [0.1, 0.5], [0, 0.3], [0.2, 0.1]] };
const CARDS = {
  ...Object.fromEntries(['rounded', 'circle', 'heart', 'star', 'tree', 'bauble', 'house', 'tag', 'stamp', 'oval'].map((k) => [k, { shape: of(k) }])),
  trunk: { shape: trunk },
  // (letters beside the card, which may stick out)
  hanging: { out: true, beside: 1.02 },
  // (one long line of letters on a narrow stem)
  narrow: { shape: { v: 1, kind: 'own', aspect: 0.12, ring: [[0, 0], [1, 0], [1, 1], [0, 1]] } },
};

await withDemo({ width: 1300, height: 1000, dpr: 1 }, async ({ page }) => {
  await page.evaluate(() => { window.__first = window.__store.getState().project; });
  const save = async (name) => {
    await waitRenderIdle(page);
    writeFileSync(join(out, `${name}.png`), Buffer.from(await page.evaluate(async (scale) => {
      const u = new Uint8Array(await (await window.__engine.exportPng(scale)).arrayBuffer());
      let t = '';
      for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(t);
    }, scale), 'base64'));
  };
  for (const [name, c] of Object.entries(CARDS)) {
    if (only && !only.includes(name)) continue;
    await page.evaluate((c) => {
      const p = structuredClone(window.__first);
      p.background = { ...p.background, edge: 'scissors', ...(c.shape ? { shape: c.shape } : {}), ...(c.out ? { overEdge: 'out' } : {}) };
      p.finish = { ...p.finish, showSurface: true };
      if (c.beside) for (const l of p.layers) if (l.kind === 'text') l.transform = { ...l.transform, x: p.canvas.widthPx * c.beside };
      window.__store.setState({ project: p });
    }, c);
    await save(`${name}-0`);
    const r = await page.evaluate(async () => {
      const m = await import('/src/ui/cardShape/inside.ts'), st = window.__store;
      const a = performance.now(), note = m.edgeNote(st.getState().project), b = performance.now();
      await m.movePiecesInside();
      return { note, count: Math.round(b - a), move: Math.round(performance.now() - b), said: st.getState().ui.status };
    });
    await save(`${name}-1`);
    const left = await page.evaluate(async () => (await import('/src/ui/cardShape/inside.ts')).edgeNote(window.__store.getState().project)?.text ?? 'none');
    log(`${name}: "${r.note?.text ?? '-'}" [${r.note?.button ?? '-'}] ${r.count} ms -> "${r.said}" ${r.move} ms; left: ${left}`);
  }
});
