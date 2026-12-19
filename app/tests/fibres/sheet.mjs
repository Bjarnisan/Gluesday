#!/usr/bin/env node
/**
 * Gate G11 / the F3 calibration sheet (docs/EDGE_FIBRES.md section 11.2): RENDERED crops of the strip card edges at S 8 (torn on
 * printer, newsprint and watercolour; scissors at Daycare, Master and God-like; knife; deckle; and the torn printer edge at the
 * Edge fibres setting 0, 1 and 2) beside REAL photographs (references/, every one labelled REAL, plain paper where the calibration
 * is judged; the renders are labelled RENDERED). Judge by eye: this script writes the picture, it does not pass or fail.
 *
 *   node tests/fibres/sheet.mjs [--out <dir>] [--force]
 *
 * Writes <out>/fibres-sheet/sheet.png (and the individual crops). SKIPS with the reason until lane F1 lands (a sheet made before it
 * would show today's smooth edges, not the design).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { edgeCrop, geometry, gpuBlocked, launch, log, openFibres, outDir, reporter, setFibres, withDemo } from './lib.mjs';
import { savePng } from '../zoom/img.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REFS = resolve(HERE, '..', '..', '..', 'references');
/** [path under references/, caption]. Every one is a REAL photograph or micrograph; the first three are plain white paper on black. */
const REAL = [
  ['03-torn-edges/tear-profile__white-paper-on-black-3-fibers__flickr.jpg', 'torn white paper on black, fibres'],
  ['03-torn-edges/tear-profile__white-paper-on-black-2__flickr.jpg', 'torn white paper on black'],
  ['03-torn-edges/white-core__black-paper-jagged-tear-white-fibres__unsplash.jpg', 'torn black paper, white fibres'],
  ['01-scissors-cuts/cut-edge__paper-edge-macro-jesse1dog__flickr.jpg', 'scissors cut, macro'],
  ['01-scissors-cuts/dull-cut__frayed-edge__flickr.jpg', 'dull blade, frayed edge'],
  ['08-paper-types/construction-paper__macro-cut-edge-loose-fibers__commons.jpg', 'construction paper, cut edge, loose fibres'],
  ['03-torn-edges/newsprint__torn-newspaper-magnified-10x__commons.jpg', 'torn newsprint, 10x'],
  ['03-torn-edges/deckle__flax-paper-deckle-edge__commons.jpg', 'flax paper, deckle edge'],
];
const SHOTS = [
  ['torn-printer', 1, 'torn, printer'],
  ['torn-printer', 0, 'torn, printer, Edge fibres 0 (none)'],
  ['torn-printer', 2, 'torn, printer, Edge fibres 2 (fuzzy)'],
  ['torn-newspaper', 1, 'torn, newsprint'],
  ['torn-kraft', 1, 'torn, kraft'],
  ['scissors-printer-daycare', 1, 'scissors, Daycare'],
  ['scissors-printer', 1, 'scissors, Master'],
  ['knife-printer', 1, 'knife'],
  ['scissors-cardstock', 1, 'scissors, cardstock'],
  ['scissors-glossy-photo', 1, 'scissors, glossy photo'],
];
const ZOOMS = (process.argv.find((a) => a.startsWith('--zooms=')) ?? '--zooms=1,4,8').slice(8).split(',').map(Number);
const rep = reporter('fibres-sheet');
const out = outDir('fibres-sheet');

if (await gpuBlocked(rep, [['G11', 'the contact sheet: RENDERED edges beside REAL photographs']])) {
  rep.done();
  process.exit(0);
}

const crops = [];
await withDemo({ width: 1000, height: 700, dpr: 1, setup: (h) => openFibres(h.page, { efib: 1 }) }, async (h) => {
  const { page } = h;
  const g = await geometry(page);
  let cur = 1;
  for (const S of ZOOMS) for (const [key, v, label0] of SHOTS) {
    if (S === 1 && v !== 1) continue;
    const label = `${label0} (zoom ${S})`;
    if (v !== cur) { await setFibres(page, v); cur = v; }
    const c = await edgeCrop(page, g, S, key, 'right', S === 1 ? { outMm: 10, inMm: 1.5, alongMm: 12 } : { outMm: 2, inMm: 0.3, alongMm: 2.5 });
    if (c.error) { rep.skip('G11', label, c.error); continue; }
    const file = join(out, `r-${key}-efib${v}-S${S}.png`);
    savePng(file, c.raw);
    crops.push({ label: `RENDERED  ${label}  `, file });
  }
  if (cur !== 1) await setFibres(page, 1);
});

const b64 = (f) => readFileSync(f).toString('base64');
const cell = (kind, label, mime, f) => `<figure class="${kind}"><div class="badge">${kind === 'real' ? 'REAL photograph' : 'RENDERED'}</div><img src="data:${mime};base64,${b64(f)}"><figcaption>${label}</figcaption></figure>`;
const html = `<!doctype html><meta charset="utf-8"><style>
body{font:14px system-ui;margin:12px;background:#222;color:#eee;width:1740px}
h1{font-size:18px;margin:0 0 4px}.sub{margin:0 0 10px;color:#bbb}
.row{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px}
figure{margin:0;background:#111;padding:6px;border-radius:4px}
figure.real{outline:3px solid #4a8}figure.rendered{outline:3px solid #d84}
img{display:block;height:240px;width:auto}
.badge{font-weight:700;margin-bottom:4px}.real .badge{color:#6c9}.rendered .badge{color:#fa6}
figcaption{margin-top:4px;color:#ccc;max-width:320px}
</style><h1>Edge fibres contact sheet (G11)</h1>
<p class="sub">Green = REAL photographs from references/. Orange = RENDERED by this build (strip card, dark ground, quiet paper). Compare the long hairs, the short fuzz and the tuft clusters, not the colours.</p>
<div class="row">${REAL.map(([p, l]) => cell('real', l, 'image/jpeg', join(REFS, p))).join('')}</div>
<div class="row">${crops.map((c) => cell('rendered', c.label, 'image/png', c.file)).join('')}</div>`;
writeFileSync(join(out, 'sheet.html'), html);
const h = await launch({ width: 1780, height: 900, dpr: 1 });
try {
  await h.page.setContent(html);
  await h.page.waitForTimeout(500);
  await h.page.screenshot({ path: join(out, 'sheet.png'), fullPage: true });
} finally {
  await h.close();
}
log(`contact sheet: ${join(out, 'sheet.png')} (${crops.length} rendered crops, ${REAL.length} real)`);
rep.pass('G11', `the sheet is written (${crops.length} RENDERED crops beside ${REAL.length} REAL photographs): judge by eye`);
rep.done({ sheet: join(out, 'sheet.png') });
