/**
 * Pictures of a card with words that repeat letters (MERRY ANNA) in several lettering kinds, at every skill level, and
 * the cut-out kit of it: to see whether two copies of a letter are the same shape.
 *   node tests/letters/pictures.mjs --base http://localhost:5191 --out <dir> [--only daycare,godlike] [--kit]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, has, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const out = String(flag('out', '')), only = flag('only')?.split(','), kit = has('kit');
if (!out) throw new Error('--out <dir>');
mkdirSync(out, { recursive: true });
const SKILLS = { daycare: 0, kindergarten: 0.25, weekend: 0.5, master: 0.75, godlike: 1 }; // model/skill.ts SKILL_LADDER
// one row each, top to bottom
const ROWS = [{ font: 'snip-block' }, { font: 'puffy-layered' }, { font: 'headline' }, { font: 'stencil-cut' }, { font: 'folded-ribbon' }, { font: 'burnt-serif' }, { tool: 'felt' }, { tool: 'crayon' }];

await withDemo({ width: 1100, height: 900, dpr: 1 }, async ({ page, errors }) => {
  await page.evaluate(async (ROWS) => {
    const st = window.__store, p = structuredClone(st.getState().project), { createTextLayer } = await import('/src/model/factory.ts');
    const { widthPx: W, heightPx: H } = p.canvas;
    p.id = 'letters-own'; // (the hand that writes is the project's: build/written.ts)
    p.background = { ...p.background, edge: 'clean' };
    p.layers = ROWS.map((r, i) => ({
      ...createTextLayer(p, 'MERRY ANNA'),
      id: `t${i}`, seed: 1000 + i, fontId: r.font ?? 'snip-block', sizeMm: 10, colorMode: 'single', palette: [r.tool ? '#1d2a6b' : '#c0262d'],
      transform: { x: W / 2, y: H * (0.08 + (0.84 * i) / (ROWS.length - 1)), rotation: 0, scale: 1, flipX: false },
      ...(r.tool ? { written: { v: 1, tool: r.tool } } : {}),
    }));
    st.setState({ project: p });
  }, ROWS);
  for (const [name, skill] of Object.entries(SKILLS).filter(([n]) => !only || only.includes(n))) {
    await page.evaluate((skill) => { const st = window.__store, p = st.getState().project; st.setState({ project: { ...p, pieceDefaults: { ...p.pieceDefaults, skill } } }); }, skill);
    await waitRenderIdle(page);
    const png = await page.evaluate(async () => {
      const b = await window.__engine.exportPng(1, 'final'), u = new Uint8Array(await b.arrayBuffer());
      let t = '';
      for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(t);
    });
    writeFileSync(join(out, `card-${name}.png`), Buffer.from(png, 'base64'));
    if (kit) {
      const pages = await page.evaluate(async () => {
        const p = window.__store.getState().project, { makeKit } = await import('/src/export/kitDraw.ts');
        const k = await makeKit(p, [(p.canvas.widthPx / p.canvas.dpi) * 25.4, (p.canvas.heightPx / p.canvas.dpi) * 25.4], 'a4');
        const all = [];
        for (const c of k.pages) {
          const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
          let t = '';
          for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000));
          all.push(btoa(t));
        }
        return all;
      });
      pages.forEach((pg, i) => writeFileSync(join(out, `kit-${name}-${i + 1}.png`), Buffer.from(pg, 'base64')));
    }
    log(name);
  }
  const mine = errors.filter((e) => !e.includes('502'));
  if (mine.length) log('page errors:\n' + mine.slice(0, 8).join('\n'));
});
