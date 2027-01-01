/**
 * A crowded card made by script alone, for the scripts of this folder that need no dev server: 80 pieces with fixed ids and seeds, from the
 * pictures and pieces of the sample cards. Shapes in every paper (foil, tissue and glitter paper among them) and every cut, photos, letters, tape of
 * every kind, white and hot glue, glitter, thread, wool, buttons, eyes.
 *
 *   const { b64, count } = crowdedCard({ pieces: 80 })      a .gluesday file, to be dropped on the page
 */
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const sample = (n) => unzipSync(new Uint8Array(readFileSync(new URL(`../../src/project/__tests__/samples/${n}.gluesday`, import.meta.url))));
const layersOf = (z) => JSON.parse(strFromU8(z['project.json'])).layers;

export function crowdedCard({ pieces = 80, small = false } = {}) {
  const z = sample('1.0.0-demo'), every = sample('1.0.0-every-kind'), sewn = layersOf(sample('sew-v2')), file = JSON.parse(strFromU8(z['project.json'])), more = layersOf(every);
  const { widthPx: W, heightPx: H, dpi } = file.canvas, k = dpi / 25.4;
  delete z['history.json'];
  delete file.groups;
  let s = 11;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const own = file.layers.map(({ groupId: _g, ...l }) => l), of = (kind) => own.filter((l) => l.kind === kind), other = (name) => more.find((l) => l.name === name);
  const kinds = ['star', 'heart', 'circle', 'rect', 'moon', 'tree'], cuts = ['scissors', 'knife', 'torn', 'burned', 'folded', 'pinking', 'deckle', 'laser'];
  const papers = ['cardstock', 'construction', 'kraft', 'tissue', 'vellum', 'foil', 'newspaper', 'magazine', 'watercolor', 'glitter', 'wrapping', 'crepe'], colours = ['#2f7d4f', '#c9a227', '#b3202a', '#2a4d8f', '#e8dfc8', '#7a3b8f'];
  const tapes = ['clear', 'masking', 'washi', 'duct', 'electrical'], out = small ? [...own] : [];
  const put = (from, i, scale, over = {}) => out.push({ ...structuredClone(from), id: `many_${i}`, name: `Piece ${i}`, seed: 9000 + 7 * i, visible: true, locked: false, ...over, transform: { ...from.transform, x: Math.round(W * (0.08 + 0.84 * rnd())), y: Math.round(H * (0.06 + 0.88 * rnd())), rotation: +((rnd() - 0.5) * 0.9).toFixed(3), scale } });
  for (let i = 0; !small && i < pieces - 1; i++) {
    const turn = i % 16, n = Math.floor(i / 16), from = of('shape')[i % of('shape').length];
    if (turn === 3 || turn === 9) put(of('image')[i % of('image').length], i, 0.35 + 0.2 * rnd());
    else if (turn === 5) put(n % 2 ? other('letters') : of('text')[0], i, 0.45);
    else if (turn === 7 || turn === 13) put(of('tape')[0], i, 1, { tape: tapes[(2 * n + (turn > 7)) % tapes.length], lengthMm: 32, widthMm: 15 });
    else if (turn === 11) put(of('glue')[0], i, 1, { glue: n % 2 ? 'hot-glue' : 'pva', strokes: [{ widthMm: 5 + (n % 3), points: [[-12 * k, 0], [0, 5 * k], [12 * k, 0]] }] });
    else if (turn === 15) put([sewn[1], other('craft-yarn'), other('craft-button'), sewn[1], other('craft-eyes')][n % 5], i, 1);
    else put(from, i, 0.25 + 0.4 * rnd(), { shape: kinds[i % kinds.length], color: colours[i % colours.length], look: { ...from.look, paper: { ...from.look?.paper, type: papers[(i * 5) % papers.length] }, cut: { ...from.look?.cut, tool: cuts[(i * 3) % cuts.length] } } });
  }
  // (glitter over all of it, on top)
  if (!small) {
    const g = other('glitter');
    out.push({ ...g, id: 'many_glitter' });
    file.assets = { ...file.assets, [g.depositId]: JSON.parse(strFromU8(every['project.json'])).assets[g.depositId] };
    z[`assets/${g.depositId}.glitter`] = every[`assets/${g.depositId}.glitter`];
  }
  file.layers = out;
  file.name = small ? 'Small card' : 'Crowded card';
  file.id = small ? 'p_small_card' : 'p_crowded_card';
  z['project.json'] = strToU8(JSON.stringify(file));
  return { b64: Buffer.from(zipSync(z, { level: 0 })).toString('base64'), count: out.length };
}
