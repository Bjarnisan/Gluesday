#!/usr/bin/env node
/**
 * Does this browser cut a card as another one does? sin, exp, atan2 and their like may differ in the last bit from one browser version,
 * computer or processor to the next, and the cut has a place where a last bit decides (cut/path.ts rotateToStraight: the straightest place
 * of an outline is where the first stroke starts; along a straight side many places are as straight as each other, but for that bit).
 * Asks the browser for its functions and cuts 60 pieces with every tool, and says whether both are as noted here on 31 Dec 2026.
 *
 *   node tests/cut/engines.mjs --base http://localhost:5173 [--each]      (GLUESDAY_BROWSER = another browser's path)
 *
 * It judges nothing: exit code 0. `--each` also prints what this browser gives, to compare two computers.
 */
import { BASE, has, log, launch } from '../zoom/lib.mjs';

/** Exactly rounded: the double nearest to the true value, checked with 200 bits (all but pow, of which 1 in 1000 is not; hypot as it is everywhere so far). Chromium 159, Linux. */
const EXACT = { sin: '4a48addb218f', cos: '4f413e250395', tan: '89237a539424', exp: '24e44b33f919', log: 'd3e90355cb3b', atan2: '77ca752521f7', pow: '947e0ac99f4f', hypot: 'a604ba2693df' };
/** The cut lines to a hundredth of a dot (the odd bit more keeps round numbers off the middle between two). */
const CUTS = {
  'Chromium 159, Linux': { scissors: '8a6ec1f19ec4', knife: 'bde0d0a4fd6a', torn: 'bb39af67323a', burned: 'd5a52cacb721', folded: '5e1d61ac28aa', pinking: '6eeb5a5add4f', deckle: '5e5b915d9241', laser: '28b512b70280' },
  'Node 22 and 24, Linux': { scissors: '8a6ec1f19ec4', knife: 'c810f1a0877d', torn: 'bb39af67323a', burned: 'd5a52cacb721', folded: '5e1d61ac28aa', pinking: '56d5bc478fda', deckle: '723781786e0e', laser: '28b512b70280' },
};

/** In the page: a sum of 20,000 values of each function, and one of the cut lines of each tool. */
const pageSide = async () => {
  const { cutPiece } = await import('/src/cut/index.ts'), { mulberry32 } = await import('/src/util/random.ts');
  const { circleRing, lookFor, maskFromRings, source, starRing, TOOLS, treeRing, MM } = await import('/src/cut/__tests__/fixtures.ts');
  const sum = async (a) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', a))].slice(0, 6).map((v) => v.toString(16).padStart(2, '0')).join('');
  const maths = {}, cuts = {};
  for (const f of ['sin', 'cos', 'tan', 'exp', 'log', 'atan2', 'pow', 'hypot']) {
    const r = mulberry32(1), v = new Float64Array(20000);
    for (let i = 0; i < v.length; i++) { const x = (r() - 0.5) * 20, y = (r() - 0.5) * 6; v[i] = f === 'log' || f === 'pow' ? Math[f](Math.abs(x), y) : Math[f](x, y); }
    maths[f] = await sum(new Uint8Array(v.buffer));
  }
  const S = 150, rect = [[20, 20], [170, 20], [170, 120], [20, 120]], star = [starRing(95, 95, 80, 34), circleRing(95, 95, 14).reverse()];
  const masks = [maskFromRings([treeRing(S, 20, 20)], 190, 190), maskFromRings([circleRing(95, 95, 70)], 190, 190), maskFromRings(star, 190, 190), maskFromRings([rect], 190, 140)];
  for (const tool of TOOLS) {
    const all = [];
    [0, 0.25, 0.5, 0.75, 1].forEach((skill, a) => masks.forEach((mask, m) => {
      for (let n = 0; n < 3; n++) all.push(cutPiece(source(mask, lookFor(tool, skill, { seed: 7 + a * 31 + m + n * 7 }), { seed: 1234 + a * 977 + m * 131 + n * 17 }), MM / 2.5).rings.map((r) => r.map((p) => p.map((v) => Math.round(v * 100 + 0.137)))));
    }));
    cuts[tool] = await sum(new TextEncoder().encode(JSON.stringify(all)));
  }
  return { maths, cuts };
};

const h = await launch({ width: 800, height: 600, dpr: 1 });
try {
  await h.page.goto(`${BASE}/`, { waitUntil: 'load' });
  const { maths, cuts } = await h.page.evaluate(pageSide), names = (o, ref) => Object.keys(o).filter((k) => o[k] !== ref[k]);
  log(`${await h.page.evaluate(() => navigator.userAgent)}`);
  const odd = names(maths, EXACT);
  log(odd.length ? `not exactly rounded here: ${odd.join(', ')}` : 'all functions are exactly rounded, as in Chromium 159');
  for (const [who, ref] of Object.entries(CUTS)) { const other = names(cuts, ref); log(other.length ? `cut otherwise than in ${who}: ${other.join(', ')}` : `cut as in ${who}, every tool`); }
  if (has('each')) log(JSON.stringify({ maths, cuts }));
} finally {
  await h.close();
}
