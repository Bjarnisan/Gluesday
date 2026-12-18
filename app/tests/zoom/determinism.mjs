#!/usr/bin/env node
/**
 * Gate G12, determinism (docs/ZOOM_TEXTURES.md): with ?ids=fixed the same view renders to identical pixels every time, and the
 * new shader sources use no fract(sin()) hash and no u_noise / vnoise / vnoise4.
 *
 *   node tests/zoom/determinism.mjs [--runs 2] [--out <dir>] [--before] [--quick]
 *
 *   views      SHA-256 of canvas readbacks (a 640 x 480 device px window at the middle of the canvas) at fixed zoom, pan
 *              and dpr: the fit view, zoom 1 (paper), zoom 4 (tree edge), zoom 0.1 (desk), taken in --runs fresh browsers
 *              (default 2) and compared; plus, in each browser, the same view after Renderer.invalidate() (a full
 *              re-render from scratch must give the same bytes as the first render)
 *   exports    SHA-256 of export tiles (exportRegion: S = 2, 4, 8 at the tree edge) in the same runs
 *   sources    the new shader sources (files app/src/render/shaders/{noiseH,desk,detail}*.ts, *Ref.ts excluded): no
 *              `fract(sin(`, no `u_noise`, no `vnoise` (SKIP while a file does not exist)
 * Everything runs today (the hash set is the baseline of "the renderer is deterministic"); a FAIL means a time- or
 * order-dependent value reached the picture.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { APP_DIR, SPOTS, alignedView, assertSpots, exportCrop, grab, has, log, num, outDir, reporter, setView, sha256, waitRenderIdle, withDemo } from './lib.mjs';

const rep = reporter('determinism');
const out = outDir('determinism');
const RUNS = num('runs', 2);
const before = { views: {}, exports: {}, sources: {} };
const hashImg = (img) => sha256(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength));
const CW = 640, CH = 480;

const runs = [];
for (let run = 0; run < RUNS; run++) {
  const rec = { views: {}, again: {}, exports: {} };
  await withDemo({ width: 1600, height: 1000, dpr: 1 }, async (h) => {
    const { page } = h;
    await assertSpots(page, ['paper', 'treeedge']);
    const ci = await page.evaluate(() => ({ cw: window.__engine.canvas.width, ch: window.__engine.canvas.height }));
    const mx = Math.round((ci.cw - CW) / 2), my = Math.round((ci.ch - CH) / 2);
    const shoot = async () => hashImg(await grab(page, mx, my, CW, CH));
    const views = [
      ['fit', async () => { await page.evaluate(() => window.__store.getState().setUi({ zoom: 0.334 })); await waitRenderIdle(page, { quietMs: 300 }); }],
      ['zoom1-paper', async () => { await alignedView(page, 1, SPOTS.paper.c, CW, CH); }],
      ['zoom4-treeedge', async () => { await alignedView(page, 4, SPOTS.treeedge.edge.p, CW, CH); }],
      ['zoom0.1-desk', async () => { const ci2 = await page.evaluate(() => ({ w: window.__engine.canvas.clientWidth, h: window.__engine.canvas.clientHeight })); await setView(page, 0.1, 750, 1050, Math.round(ci2.w / 2), Math.round(ci2.h / 2)); }],
    ];
    for (const [name, go] of (has('quick') ? views.slice(0, 2) : views)) {
      await go();
      rec.views[name] = await shoot();
      // a full re-render from scratch of the same view
      await page.evaluate(() => { window.__engine.renderer.invalidate(); window.__engine.requestRender(); });
      await waitRenderIdle(page, { quietMs: 300 });
      rec.again[name] = await shoot();
    }
    for (const S of has('quick') ? [2] : [2, 4, 8]) {
      const e1 = await exportCrop(page, { S, x0: Math.round(SPOTS.treeedge.edge.p[0] * S) - 128, y0: Math.round(SPOTS.treeedge.edge.p[1] * S) - 96, w: 256, h: 192 });
      rec.exports[`S${S}`] = e1.error ? `error: ${e1.error}` : hashImg(e1.img);
    }
  });
  runs.push(rec);
  log(`run ${run + 1}/${RUNS} done`);
}

for (const name of Object.keys(runs[0].views)) {
  const hs = runs.map((r) => r.views[name]);
  const same = hs.every((x) => x === hs[0]);
  const again = runs.every((r) => r.again[name] === r.views[name]);
  before.views[name] = { sha256: hs[0].slice(0, 16), identicalAcrossBrowsers: same, identicalAfterInvalidate: again };
  rep.check('G12', `view ${name}: identical across ${RUNS} fresh browsers`, same, { sha: hs[0].slice(0, 12) });
  rep.check('G12', `view ${name}: identical after a full re-render (invalidate)`, again, { sha: hs[0].slice(0, 12) });
}
for (const key of Object.keys(runs[0].exports)) {
  const hs = runs.map((r) => r.exports[key]);
  const same = hs.every((x) => x === hs[0]) && !String(hs[0]).startsWith('error');
  before.exports[key] = { sha256: String(hs[0]).slice(0, 16), identical: same };
  rep.check('G12', `export tile ${key}: identical across ${RUNS} fresh browsers`, same, { sha: String(hs[0]).slice(0, 12) });
}

// ---------------------------------------------------------------------------------------------- shader source greps
const shaderDir = join(APP_DIR, 'src', 'render', 'shaders');
const wanted = ['noiseH', 'desk', 'detail'];
const files = existsSync(shaderDir) ? readdirSync(shaderDir).filter((f) => f.endsWith('.ts') && !/Ref\.ts$/.test(f)) : [];
const banned = [/fract\s*\(\s*sin\s*\(/, /\bu_noise\b/, /\bvnoise4?\b/];
for (const w of wanted) {
  const hit = files.filter((f) => f.toLowerCase().startsWith(w.toLowerCase()));
  if (!hit.length) { rep.skip('G12', `shader sources ${w}*.ts: no fract(sin(), u_noise, vnoise`, `no such file yet`); continue; }
  for (const f of hit) {
    const text = readFileSync(join(shaderDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const found = banned.filter((re) => re.test(text)).map(String);
    before.sources[f] = found.length ? found : 'clean';
    rep.check('G12', `shader source ${f}: no fract(sin(), u_noise, vnoise (comments ignored)`, !found.length, { found: found.join(' ') || 'none' });
  }
}

process.exitCode = rep.done({ crops: out }, { G12: before });
