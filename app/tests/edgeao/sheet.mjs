#!/usr/bin/env node
/**
 * Gate G13: the contact sheet (docs/EDGE_OCCLUSION.md section 8). RENDERED crops of the strip card (the stack: a small sheet on a
 * cardstock base, and the printer / cardstock edges) at scales 1, 4 and 8, in the default light and in the christmas-evening
 * preset, beside REAL photographs (references/, every one labelled REAL; the renders are labelled RENDERED). Judge by eye: this
 * script writes the picture, it does not pass or fail. The real references are photographs of paper on a table or card
 * (stack of white cards, stacked colour paper corners, a lifted collage edge, a paper-cut card, a flatbed-scanned pocket).
 *
 *   node tests/edgeao/sheet.mjs [--out <dir>] [--force]
 *
 * Writes <out>/edgeao-sheet/sheet.png (and the individual crops). Runs against whatever shader the dev server serves: the sheet
 * header says whether lane E1's shader is in (u_edgeK) so a sheet made before it is not mistaken for the design.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportCrop, geometry, launch, log, openStrip, outDir, reporter, setEdge, shaderLanded, withDemo } from './lib.mjs';
import { savePng } from '../zoom/img.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REFS = resolve(HERE, '..', '..', '..', 'references');
const REAL = [
  ['16-paper-on-tables-lighting/stack__scattered-white-cards-top-down__commons.jpg', 'stack of white cards, top down'],
  ['02-knife-cuts/layered-figures__stacked-colored-paper-corners__unsplash.jpg', 'stacked colour paper, corners'],
  ['06-glue-adhesives/lifted-edges__cut-torn-collage-on-kraft-lifted-edge__unsplash.jpg', 'collage on kraft, a lifted edge'],
  ['12-christmas-paper-crafts/papercut__snowman-card__flickr.jpg', 'paper-cut snowman card'],
  ['22-layer-contact-glue-soak/label-over__library-pocket-and-date-slip-spot-glued__flickr.jpg', 'flatbed scan: pocket and slip'],
];
const rep = reporter('edgeao-sheet');
const out = outDir('edgeao-sheet');
const lit = await shaderLanded();
const CW = 320, CH = 240;
const crops = []; // { label, file }

for (const [preset, tag] of [[undefined, 'default light'], ['christmas-evening', 'christmas evening']]) {
  await withDemo({ width: 1600, height: 1000, dpr: 1, setup: (h) => openStrip(h.page, { preset }) }, async (h) => {
    const g = await geometry(h.page);
    const k = g.dpi / 25.4;
    const top = g.pieces.find((p) => p.key === 'stack-top');
    const defK = await h.page.evaluate(() => window.__engine.project.finish.edgeOcclusion ?? 1); // the style's own value (Cut & Glue)
    for (const [S, what] of [[1, 'whole stack'], [4, 'corner'], [8, 'corner, close']]) {
      for (const eao of [1, 0]) {
        if (S === 8 && eao === 0 && preset) continue;
        await setEdge(h.page, eao === 1 ? defK : 0);
        const cx = (top.cx + top.w / 2) * k, cy = (top.cy + top.h / 2) * k;
        const x0 = Math.round((cx - g.frameRect[0]) * S - CW / 2), y0 = Math.round((cy - g.frameRect[1]) * S - CH / 2);
        const c = await exportCrop(h.page, { S, x0, y0, w: CW, h: CH });
        if (c.error) { rep.skip('G13', `${tag} S${S}`, c.error); continue; }
        const file = join(out, `r-${preset ?? 'default'}-S${S}-eao${eao}.png`);
        savePng(file, c.img);
        crops.push({ label: `RENDERED  ${tag}  x${S}  ${what}  Edge shadow ${eao ? 'default' : 'none'}`, file });
      }
    }
  });
}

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
</style><h1>Edge shadow contact sheet (G13)</h1>
<p class="sub">Green = REAL photographs and scans from references/. Orange = RENDERED by this build. Shader: ${lit ? 'edge shadow shader landed (u_edgeK)' : 'edge shadow shader NOT landed yet: the "default" renders show the OLD term, not the design'}.</p>
<div class="row">${REAL.map(([p, l]) => cell('real', l, 'image/jpeg', join(REFS, p))).join('')}</div>
<div class="row">${crops.map((c) => cell('rendered', c.label, 'image/png', c.file)).join('')}</div>`;
const htmlFile = join(out, 'sheet.html');
writeFileSync(htmlFile, html);
const h = await launch({ width: 1780, height: 900, dpr: 1 });
try {
  await h.page.setContent(html);
  await h.page.waitForTimeout(500);
  await h.page.screenshot({ path: join(out, 'sheet.png'), fullPage: true });
} finally {
  await h.close();
}
log(`contact sheet: ${join(out, 'sheet.png')} (${crops.length} rendered crops, ${REAL.length} real)`);
rep.pass('G13', `the sheet is written (${crops.length} RENDERED crops beside ${REAL.length} REAL photographs): judge by eye`, { shaderLanded: lit });
rep.done({ sheet: join(out, 'sheet.png') });
