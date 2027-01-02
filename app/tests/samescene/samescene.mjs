#!/usr/bin/env node
/**
 * Is the scene of a card what it was, to the last bit? For work on speed in 3D paper and photos. Draws nothing, needs no graphics card.
 *
 *   node tests/samescene/samescene.mjs --against main [--only "craft,torn"] [--no-large] [--numbers] [--browser <chrome or edge>]        in `app`
 *
 * The code of now and of that commit make the same cards in a browser, side by side (serve.mjs: every kind of piece, cards of older versions, the
 * craft box, hot glue, crumpled, burnt, torn, the packed card). Of each: the scene for 3D paper; that after one piece was moved, by the same
 * builder; the scene for a photo (its sheets settled and made in workers, as a photo does it), and after the move; the sheets for the ray tracer, of a photo and of the ray traced view; and the tree the rays
 * are looked up in. Compared by a hash of every number, name and text (page.ts hash; `--numbers`: what things are known by may be another). Nothing is recorded. Ends with 1 if anything differs.
 */
import { APP, arg, browserOf, CARDS, makeCard, serve, treeOf } from './serve.mjs';

const only = arg('only')?.split(','), names = Object.keys(CARDS).filter((n) => (only ? only.includes(n) : !(CARDS[n].large && process.argv.includes('--no-large'))));
const old = treeOf(arg('against', 'main')), browser = await browserOf();
const sides = await Promise.all([serve(old.app, browser, 5271), serve(APP, browser, 5272)]), left = [...names];
let bad = 0, all = 0;
const lane = async () => {
  for (let name; (name = left.shift()); ) {
    // (pages of its own for every card: a page keeps what it made, and four of them with the packed card on top filled 16 GB)
    // (and of a large card one side after the other, for the same reason: with their workers two are more than that by now)
    const one = async (s) => { const page = await s.page(); try { return await made(name, page); } finally { await page.context().close(); } }, t0 = Date.now();
    const [was, is] = CARDS[name].large ? [await one(sides[0]), await one(sides[1])] : await Promise.all(sides.map(one));
    compare(name, was, is, Date.now() - t0);
  }
};
const made = async (name, page) => {
  await makeCard(page, name);
  return page.evaluate(async ({ move, numbers }) => {
    const out = {}, note = async (k, v) => { out[k] = await K.hash(v, numbers); };
    K.anew();
    const layers = K.layers(), id = layers.includes(move) ? move : layers[Math.floor(layers.length / 2)];
    const see = async (when) => {
      await note(`3D paper${when}`, await K.live());
      const p = await K.photoBeside();
      await note(`photo${when}`, p.scene);
      const rt = await K.raysBeside(p);
      await note(`photo${when}: sheets for the tracer`, rt);
      await note(`photo${when}: tree`, K.tree(rt));
    };
    await see('');
    const l = await K.live(), rt = K.rays({ input: K.engine.renderInput(window.__store.getState().project), scene: l }, undefined, 'live');
    await note('ray traced view: sheets for the tracer', rt);
    await note('ray traced view: tree', K.tree(rt));
    await K.move(id, 31, 17);
    await see(', moved');
    return { out, layers: layers.length };
  }, { move: CARDS[name].move, numbers: process.argv.includes('--numbers') });
};
const compare = (name, was, is, ms) => {
  const differ = Object.keys(was.out).filter((k) => was.out[k] !== is.out[k]);
  all += Object.keys(was.out).length;
  bad += differ.length;
  console.log(`${differ.length ? 'DIFFERS' : 'same   '} ${name} (${was.layers} layers, ${(ms / 1000).toFixed(0)} s)${differ.map((k) => '\n          ' + k).join('')}`);
};
await Promise.all(Array.from({ length: Number(arg('lanes', 2)) }, lane));
console.log(`${all} scenes, sheets and trees of ${names.length} cards compared with ${old.sha}: ${bad} differ`);
await Promise.all(sides.map((s) => s.close()));
await browser.close();
process.exit(bad || !all ? 1 : 0);
