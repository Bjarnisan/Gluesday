#!/usr/bin/env node
/**
 * How long is it from "show this card" to the first picture? All that is worked out before the graphics card has anything to do, and what of it is dear.
 *
 *   node tests/samescene/scenetimes.mjs [--card packed] [--against main] [--top 10] [--only paper|photo] [--browser <chrome or edge>]        in `app`
 *
 * For 3D paper: the scene the first time, by a new builder later on, with nothing changed, and after one piece was moved (mean of 6, when it has been
 * done a few times). For a photo: the scene, the sheets for the ray tracer and the tree, the first time, later, and after the move. Each with the
 * longest stretch that held the page. The tree is no work in steps: a photo has it done by a worker. `--against`: that commit beside it, at the
 * same time in the same browser. `--top`: the dearest functions of each, by their own time (lines are those the browser gets).
 */
import { APP, arg, browserOf, CARDS, makeCard, serve, treeOf } from './serve.mjs';

const card = arg('card', 'packed'), top = Number(arg('top', 0)), only = arg('only'), ref = arg('against'), old = ref && treeOf(ref);
if (!CARDS[card]) throw new Error(`cards: ${Object.keys(CARDS).join(', ')}`);

/** Runs in the page: one of the stages, `n` times. */
const stage = async ({ what, n, move }) => {
  const w = window, told = { ms: 0, longest: 0 }, all = { ms: 0, longest: 0 };
  for (let i = 0; i < n; i++) {
    if (move) await K.move(move, i & 1 ? -6 : 6, i & 1 ? -4 : 4);
    if (what === 'paper') await K.live(told);
    else if (what === 'photo') w.shot = await K.photoBeside(told);
    else if (what === 'sheets') w.sheets = await K.raysBeside(w.shot, told);
    else { const t = performance.now(); K.tree(w.sheets); told.ms = told.longest = performance.now() - t; }
    all.ms += told.ms / n;
    all.longest = Math.max(all.longest, told.longest);
  }
  return all;
};
const PHOTO = ['photo', 'sheets', 'tree'], NAMES = { paper: '3D paper: scene', photo: 'photo: scene', sheets: 'photo: sheets for the tracer', tree: 'photo: tree' };
const plan = [
  ...(only === 'photo' ? [] : [['paper', 'first'], ['paper', 'later', { anew: true }], ['paper', 'nothing changed', { warm: 3, n: 6 }], ['paper', 'one piece moved', { warm: 3, n: 6, move: true }]]),
  ...(only === 'paper' ? [] : [...PHOTO.map((w) => [w, 'first']), ...PHOTO.map((w) => [w, 'later', { anew: w === 'photo' }]), ...PHOTO.map((w) => [w, 'one piece moved', { move: w === 'photo' }])]),
];

async function measure(side) {
  const page = await side.page(), dev = await page.context().newCDPSession(page), out = [];
  await makeCard(page, card);
  const layers = await page.evaluate(() => K.layers()), id = layers.includes(CARDS[card].move) ? CARDS[card].move : layers[Math.floor(layers.length / 2)];
  await dev.send('Profiler.enable');
  await dev.send('Profiler.setSamplingInterval', { interval: 500 });
  for (const [what, when, { anew, warm = 0, n = 1, move } = {}] of plan) {
    if (anew) await page.evaluate(() => K.anew());
    const job = { what, move: move ? id : null };
    if (warm) await page.evaluate(stage, { ...job, n: warm });
    if (top) await dev.send('Profiler.start');
    const r = await page.evaluate(stage, { ...job, n });
    out.push({ name: `${NAMES[what]}, ${when}`, ...r, dear: top ? dearest((await dev.send('Profiler.stop')).profile, n) : [] });
  }
  await page.close();
  return out;
}
/** The functions with the most time of their own, ms. */
function dearest({ nodes, samples, timeDeltas }, n) {
  const by = new Map(nodes.map((q) => [q.id, q.callFrame])), own = new Map();
  samples.forEach((s, i) => {
    const f = by.get(s);
    if (/^\((idle|program|root)\)$/.test(f.functionName)) return;
    const k = `${f.functionName || '(no name)'}  ${f.url.replace(/.*\/src\//, '').replace(/\?.*/, '')}:${f.lineNumber + 1}`;
    own.set(k, (own.get(k) ?? 0) + timeDeltas[i] / 1000 / n);
  });
  return [...own].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, ms]) => `${ms.toFixed(ms < 10 ? 1 : 0).padStart(8)}  ${k}`);
}

// (one after the other: each has workers beside its page, and together they would wait for each other)
const browser = await browserOf(), sides = await Promise.all([serve(APP, browser, 5274), ...(old ? [serve(old.app, browser, 5273)] : [])]), [now, was] = [await measure(sides[0]), sides[1] && (await measure(sides[1]))];
const ms = (r) => `${Math.round(r.ms)} (${Math.round(r.longest)})`;
console.log(`${card}: ms (longest stretch without a stop)${old ? `, ${old.sha} -> now` : ''}`);
now.forEach((r, i) => {
  console.log(`${r.name.padEnd(46)} ${was ? `${ms(was[i]).padStart(15)}  -> ` : ''}${ms(r).padStart(15)}`);
  for (let k = 0; k < top; k++) console.log(`${(was ? (was[i].dear[k] ?? '').padEnd(66) : '')}${r.dear[k] ?? ''}`);
});
await browser.close();
await Promise.all(sides.map((s) => s.close()));
process.exit(0);
