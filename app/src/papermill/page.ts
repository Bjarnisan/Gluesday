/**
 * EXPERIMENT (paper mill): papermill.html, a page of its own (the app does not reach it).
 *   ?mode=stills   the sheets, the close-ups' sources, Daycare against God-like, next to ordinary papers
 *   ?mode=film     the film (frames on a canvas, encoded to WebM)
 * Results: window.__mill = { name: dataURL }, window.__done.
 */
import '../fonts/loadFonts';
import { engine } from '../engine/Engine';
import { setSeededRandom } from '../util/random';
import { setPieceWorkers } from '../build/worker/pool';
import { Tub } from './pulp';
import { holes, makeSheet, type Sheet } from './sheet';
import { HEAP_KRAFT, HEAP_PALE, HEAP_XMAS, TUB, keepsakes, makeStock, stir, throwIn, type Stock } from './heaps';
import { FELT, badCard, canvas, card, goodCard, onFelt, piece, sheetPiece, shoot } from './shots';
import type { PaperTypeId } from '../model/types';

declare global {
  interface Window {
    __mill: Record<string, string>;
    __done?: boolean;
    __error?: string;
  }
}
window.__mill = {};
const out = (name: string, c: HTMLCanvasElement): void => {
  window.__mill[name] = c.toDataURL('image/png');
  console.log(`made ${name} ${c.width}x${c.height}`);
};

export function pull(stock: Stock, items: typeof HEAP_XMAS, seed: number, skill: number, keep = false): Sheet {
  const tub = new Tub(TUB.w, TUB.h, seed);
  throwIn(tub, stock, items, seed + 1);
  if (keep) keepsakes(tub, stock, [100, 70], [150, 105]);
  stir(tub, 6.5);
  return makeSheet(tub, stock.tex, { skill, seed });
}

function labelled(items: [string, HTMLCanvasElement][], cols: number): HTMLCanvasElement {
  const w = Math.max(...items.map((i) => i[1].width)), h = Math.max(...items.map((i) => i[1].height));
  const [c, g] = canvas(cols * (w + 12) + 12, Math.ceil(items.length / cols) * (h + 44) + 12);
  g.fillStyle = '#2b2723';
  g.fillRect(0, 0, c.width, c.height);
  g.font = '24px "Courier Prime", monospace';
  g.fillStyle = '#f3ecd9';
  items.forEach(([label, img], i) => {
    const x = 12 + (i % cols) * (w + 12), y = 12 + Math.floor(i / cols) * (h + 44);
    g.drawImage(img, x, y);
    g.fillText(label, x + 2, y + h + 28);
  });
  return c;
}

function backlit(s: Sheet): HTMLCanvasElement {
  const [c, g] = canvas(s.colour.width, s.colour.height);
  const img = g.createImageData(c.width, c.height);
  const light = [255, 242, 208];
  for (let i = 0; i < s.thick.length; i++) {
    const through = Math.exp(-s.thick[i] * 0.72 - Math.max(0, s.height[i] - 0.56) * 2.2);
    for (let k = 0; k < 3; k++) img.data[i * 4 + k] = light[k] * through * Math.pow(s.pixels[i * 4 + k] / 255, 1.1) * 1.9;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const [out, o] = canvas(c.width + 160, c.height + 160);
  o.fillStyle = '#f7f1dc';
  o.fillRect(0, 0, out.width, out.height);
  o.translate(80, 80);
  o.beginPath();
  s.outline.forEach(([x, y], i) => (i ? o.lineTo(x * s.res, y * s.res) : o.moveTo(x * s.res, y * s.res)));
  for (const h of s.holeRings ?? []) {
    o.moveTo(h[0][0] * s.res, h[0][1] * s.res);
    for (const [x, y] of h) o.lineTo(x * s.res, y * s.res);
  }
  o.clip('evenodd');
  o.drawImage(c, 0, 0);
  return out;
}

async function stills(stock: Stock): Promise<void> {
  const s1 = pull(stock, HEAP_XMAS, 11, 0.85, true);
  const s2 = pull(stock, HEAP_KRAFT, 23, 0.85);
  const s3 = pull(stock, HEAP_PALE, 37, 0.85);
  const a = await onFelt('s1', s1, { scale: 1 });
  const b = await onFelt('s2', s2, { scale: 1 });
  const c = await onFelt('s3', s3, { scale: 1 });
  out('sheet-christmas', a);
  out('sheet-kraft', b);
  out('sheet-pale', c);
  const daycare = await onFelt('day', pull(stock, HEAP_XMAS, 11, 0, true), { skill: 0, scale: 0.5, buckle: 0.5 });
  const master = await onFelt('mas', pull(stock, HEAP_XMAS, 11, 0.85, true), { scale: 0.5 });
  const god = await onFelt('god', pull(stock, HEAP_XMAS, 11, 1, true), { scale: 0.5 });
  out('skill', labelled([['Daycare', daycare], ['Master paper artist', master], ['God-like', god]], 3));
  const thin = pull(stock, HEAP_XMAS, 11, 0, true);
  thin.holeRings = holes(thin);
  out('backlit', labelled([['Daycare, against the window', backlit(thin)], ['Master paper artist', backlit(pull(stock, HEAP_XMAS, 11, 0.85, true))]], 2));

  // next to the ordinary papers: a cut square of each under the same lamp, and a star of the new one on a card
  const p = card('beside', 190, 72, '#5d6b62', 'construction');
  const papers: [PaperTypeId, string][] = [['cardstock', '#f3ecd9'], ['construction', '#c8302c'], ['kraft', '#b48958'], ['watercolor', '#f8f4ea']];
  papers.forEach(([paper, colour], i) => piece(p, `be_${paper}`, colour, { x: 24 + i * 37, y: 36, w: 32, h: 46, paper }));
  const h = sheetPiece(p, 'be_milled', s1, 190 + 0, 0);
  p.layers.pop();
  void h;
  const { cutFromSheet } = await import('./shots');
  cutFromSheet(p, 'be_square', s1, [[55, 30], [87, 30], [87, 76], [55, 76]], [71, 53], 24 + 4 * 37, 36);
  out('beside-ordinary-papers', await shoot(p, 1));
}

async function main(): Promise<void> {
  const q = new URLSearchParams(location.search);
  setSeededRandom(4711);
  setPieceWorkers(0);
  engine.builder.setWorkers(false);
  const gl = document.getElementById('gl') as HTMLCanvasElement;
  engine.attach(gl);
  await document.fonts.ready;
  await engine.whenWarm();
  const good = await goodCard(), bad = await badCard();
  const stock = await makeStock(good, bad);
  if (q.get('mode') === 'film') {
    const { film } = await import('./film');
    await film(gl, stock, good, bad, q);
  } else await stills(stock);
  void FELT;
  window.__done = true;
}

main().catch((e) => {
  window.__error = e instanceof Error ? `${e.message}\n${e.stack}` : String(e);
  window.__done = true;
});
