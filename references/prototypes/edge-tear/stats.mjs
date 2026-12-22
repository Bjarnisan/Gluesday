/** node stats.mjs : numbers of the prototype. One process, a few seconds. */
import { tear, straight, ringPath, PAPERS } from './tear.mjs';
import { twoLines, sd, mean, hurst } from './measure.mjs';
const every = (a, k) => Array.from(a).filter((_, i) => i % k === 0);
const avg = (o) => Object.fromEntries(Object.keys(o[0]).map((k) => [k, +mean(o.map((x) => x[k])).toFixed(2)]));
const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
const card = seeds.map((seed) => { const t = tear(straight(100), { seed, showBand: 1, grain: 0.3, errMm: 2.2 }); return twoLines(every(t.back, 2), every(t.front, 2)); });
console.log('card, 0.1 mm samples, mean of 8 seeds', avg(card));
console.log('  spread of cv', card.map((c) => c.cv).join(' '), ' H outer', card.map((c) => c.Ho).join(' '));
const deep = seeds.map((seed) => { const t = tear(straight(100), { seed, showBand: 1, grain: 0.3, errMm: 2.2 }); return { z01_1: hurst(t.back, 2, 20), z1_10: hurst(t.back, 20, 200) }; });
console.log('exponent 0.1-1 and 1-10 mm', avg(deep));
for (const id of Object.keys(PAPERS)) { const s = (g) => mean(seeds.map((seed) => sd(tear(straight(120), { seed, paper: PAPERS[id], grain: g, errMm: 0 }).back))); console.log(id, 'SD across / along grain', (s(Math.PI / 2) / s(0)).toFixed(2)); }
for (const id of ['printer', 'newspaper']) { const a = seeds.map((seed) => { const t = tear(straight(60), { seed, paper: PAPERS[id], grain: -Math.PI / 4, errMm: 0, pullMm: [1000, 1001], look: 1e5 }); let up = 0, n = 0; for (let k = 40; k < t.n; k += 40) { const v = Math.atan((t.back[k] - t.back[k - 40]) / 2) * 57.3; up += v; n++; } return up / n; }); console.log(id, 'mean turn towards a 45 deg grain, pull not corrected (deg)', mean(a).toFixed(1)); }
const heart = Array.from({ length: 400 }, (_, i) => { const t = (i / 400) * 2 * Math.PI; return [2.8 * 16 * Math.sin(t) ** 3, -2.8 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; });
const path = ringPath(heart); const T = [];
for (let i = 0; i < 12; i++) { const a = performance.now(); tear(path, { seed: i + 1 }); T.push(performance.now() - a); }
console.log('closed ring', path.L.toFixed(0), 'mm: first', T[0].toFixed(1), 'ms, median', T.sort((x, y) => x - y)[6].toFixed(1), 'ms, max', T[11].toFixed(1), 'ms');
console.log('same seed, same result', JSON.stringify(tear(path, { seed: 5 })) === JSON.stringify(tear(path, { seed: 5 })));