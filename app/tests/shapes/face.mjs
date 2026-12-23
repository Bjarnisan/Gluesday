#!/usr/bin/env node
/**
 * A card with a shape and a rectangle of the same paper have the same face (CUT-190): same colour at the same place, whatever the edge and
 * the size of the card. The outline of a shape is kept as a picture with texels of its own size (build/cardEdgeField.ts), and at most
 * sizes one texel is not one px of the card: the middle of a torn green tree once had the colour of the back of its paper.
 *   node tests/shapes/face.mjs --base http://localhost:5173
 */
import { decodePng } from '../zoom/img.mjs';
import { log, median, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

/** Levels of 255 that the middle of a face may differ. */
const MOST = 1;
// 1200 x 1680: one texel is one px; the others: 1.05 and 1.5 px
const SIZES = [[1200, 1680], [1500, 2100], [2100, 3000]];
const COLOURS = { green: '#1d6b3a', white: '#ffffff' };

await withDemo({ width: 1100, height: 900, dpr: 1 }, async ({ page }) => {
  await page.evaluate(() => { window.__first = window.__store.getState().project; });
  const face = async (card) => {
    await page.evaluate((c) => {
      const p = structuredClone(window.__first);
      p.canvas = { ...p.canvas, widthPx: c.size[0], heightPx: c.size[1] };
      p.background = { ...p.background, color: c.colour, edge: c.edge };
      if (c.shape) p.background.shape = { v: 1, kind: c.shape };
      p.finish = { ...p.finish, showSurface: true };
      p.layers = [];
      window.__store.setState({ project: p });
    }, card);
    await waitRenderIdle(page);
    const png = await page.evaluate(async () => {
      const u = new Uint8Array(await (await window.__engine.exportPng(0.4, 'final')).arrayBuffer());
      let t = '';
      for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(t);
    });
    const a = decodePng(Buffer.from(png, 'base64')), rgb = [[], [], []];
    // (well inside a heart and a tree)
    for (let y = Math.round(a.h * 0.46); y < a.h * 0.56; y++) for (let x = Math.round(a.w * 0.45); x < a.w * 0.55; x++) for (let k = 0; k < 3; k++) rgb[k].push(a.data[(y * a.w + x) * 4 + k]);
    return rgb.map(median);
  };
  let bad = 0;
  for (const size of SIZES) for (const [name, colour] of Object.entries(COLOURS)) for (const edge of ['torn', 'scissors']) {
    const plain = await face({ size, colour, edge });
    for (const shape of ['heart', 'tree']) {
      const own = await face({ size, colour, edge, shape }), off = Math.max(...own.map((v, k) => Math.abs(v - plain[k]))), ok = off <= MOST;
      if (!ok) bad++;
      log(`${ok ? 'PASS' : 'FAIL'} ${size.join(' x ')} ${name} ${edge} ${shape}: ${own.join(',')} beside ${plain.join(',')}`);
    }
  }
  log(bad ? `${bad} differ` : 'all the same');
  process.exitCode = bad ? 1 : 0;
});
