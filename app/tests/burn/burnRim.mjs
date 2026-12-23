#!/usr/bin/env node
/**
 * Burnt holes in a card, everywhere they can be seen: a plain, heart and torn card, not folded, side and top fold, in white,
 * red and kraft, each with four holes (the middle, near the fold, across the fold, burnt in from the card's edge), as the
 * burn tool leaves them (the page behind gets the same burn mirrored). Pictures: the Standard and 3D paper exports, and the
 * card in 3D paper shut, lying open, standing, and standing seen from behind (its outside). Fixed card ids (the id moves the crease).
 *   node tests/burn/burnRim.mjs --base <url> --out <dir> [--tag x] [--only rect,heart,torn] [--folds none,side,top]
 *     [--colours white,red,kraft] [--views std,flat,closed,open,standing,behind] [--scale 0.5] [--dpr 2]
 * --page <id>: that page open (std is its picture); --burn no: the same card unburnt; --tint: the pages told apart, inside left red, inside right blue, back green.
 * Writes <out>/<shape>-<fold>-<colour>-<view>-<tag>.png.
 *
 * --check: the rims of the holes in the standing card and the card seen from behind, white only, on the cutting mat (--table no):
 * no pale line round a hole (paleRim.mjs), and exits 1 if there is one: a run of more than MAX_RUN pale pixels, or more than
 * MAX_PALE in all in one picture (a few lone pixels are where the hole's char meets a light thing seen through it).
 *   node tests/burn/burnRim.mjs --base <url> --check --only rect,torn,heart --folds side,top --colours white --views standing,behind --table no
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, has, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';
import { paleRim } from './paleRim.mjs';

const out = String(flag('out', 'out/burn-rim')), tag = String(flag('tag', 'x')), scale = Number(flag('scale', 0.5));
const list = (k, d) => String(flag(k, d)).split(',').filter(Boolean);
const shapes = list('only', 'rect,heart,torn'), folds = list('folds', 'none,side,top'), colours = list('colours', 'white,red,kraft');
const views = list('views', 'std,flat,closed,open,standing,behind');
const check = has('check'), MAX_RUN = 12, MAX_PALE = 100, failed = [];
const COLOUR = { white: { color: '#f8f6f0' }, red: { color: '#b3202c' }, kraft: { color: '#b48958', paper: 'kraft' }, black: { color: '#151515' } };
mkdirSync(out, { recursive: true });

const zoom = Number(flag('zoom', 1)), pan = flag('pan', '') ? String(flag('pan', '')).split(',').map(Number) : null;
await withDemo({ width: 1300, height: 1000, dpr: Number(flag('dpr', 2)) }, async ({ page }) => {
  // (an empty card shows a note over the view: not what is looked at)
  await page.addStyleTag({ content: '.vp-empty { display: none !important; }' });
  await page.evaluate(() => {
    window.__first = window.__store.getState().project;
    window.__b64 = async (blob) => {
      const u = new Uint8Array(await blob.arrayBuffer());
      let t = '';
      for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(t);
    };
  });
  for (const shape of shapes)
    for (const fold of folds)
      for (const colour of colours) {
        const name = `${shape}-${fold}-${colour}`;
        await page.evaluate(async ({ shape, fold, c, id, table, burnt, tint, open }) => {
          const { foldCard } = await import('/src/model/pages.ts'), { leaveCardView } = await import('/src/ui/pages/card3d/cardView.ts');
          const { emptyGrid, encodeBurn, mirrorBurn } = await import('/src/model/burn.ts');
          leaveCardView();
          await window.__engine.setRenderMode('standard');
          let p = structuredClone(window.__first);
          p.id = id;
          const { widthPx: W, heightPx: H } = p.canvas;
          p.layers = [];
          p.background = { ...p.background, edge: shape === 'torn' ? 'torn' : 'scissors', color: c.color, imageAssetId: null };
          if (c.paper) p.background.paper = { ...p.background.paper, type: c.paper };
          if (shape === 'heart') p.background.shape = { v: 1, kind: 'heart' };
          else delete p.background.shape;
          p.finish = { ...p.finish, showSurface: table };
          if (fold !== 'none') p = foldCard(p, fold);
          // holes in (along the fold, from the fold) on the front, mm-free: shares of the card; the fold edge of each page
          const side = fold !== 'top';
          const at = (along, from, pg) => {
            // side: the front's fold is x = 0, the back's x = W; top: y = 0 on the front and the back (book.ts fromFold), the back's x
            // running the other way along it (alongFold)
            if (side) return pg === 'back' ? [W - from * W, along * H] : [from * W, along * H];
            return pg === 'back' ? [W - along * W, from * H] : [along * W, from * H];
          };
          const holes = (pg) => {
            const r = 0.075 * Math.min(W, H), out = [];
            if (pg === 'front') {
              out.push([...at(0.55, 0.55, pg), 1.3 * r]);
              out.push([...at(0.8, 1, pg), 1.2 * r]); // burnt in from the outer edge
              if (fold !== 'none') out.push([...at(0.3, 0.13, pg), r], [...at(0.8, 0, pg), r]); // near the fold, across it
              else out.push([...at(0.3, 0, pg), r]); // burnt in from the other edge
            } else if (pg === 'back') out.push([...at(0.8, 0, pg), r]); // the other half of the hole across the fold
            return out;
          };
          const burnOf = (pg) => {
            const hs = holes(pg);
            if (!hs.length) return null;
            const cell = 6, g = emptyGrid(0, 0, cell, Math.ceil(W / cell), Math.ceil(H / cell));
            for (let y = 0; y < g.h; y++)
              for (let x = 0; x < g.w; x++) {
                let s = 0, gone = 0;
                for (const [cx, cy, r] of hs) {
                  const d = Math.hypot((x + 0.5) * cell - cx, (y + 0.5) * cell - cy);
                  if (d < r) gone = 255;
                  s = Math.max(s, 255 * Math.min(1, Math.max(0, 1 - (d - r) / (0.7 * r))));
                }
                g.scorch[y * g.w + x] = s;
                g.gone[y * g.w + x] = gone;
              }
            return encodeBurn(g);
          };
          p.burn = burnt ? burnOf('front') : undefined;
          if (fold !== 'none') {
            // (the other face of a leaf as the burn tool has it, model/pages.ts otherFaceAxis: the back left for right on both folds)
            const axis = side ? 'x' : 'y', size = side ? W : H, face = { color: c.color, imageAssetId: null };
            const back = burnt ? burnOf('back') : null, tinted = (colour) => (tint ? { ...face, color: colour } : face);
            p.opening.parked = {
              ...p.opening.parked,
              'inside-left': { face: tinted('#ff0000'), layers: [], ...(burnt ? { burn: mirrorBurn(p.burn, size, axis) } : {}) },
              back: { ...(p.opening.parked?.back ?? { face, layers: [] }), face: tinted('#00ff00'), ...(back ? { burn: back } : {}) },
              'inside-right': { face: tinted('#0000ff'), layers: [], ...(back ? { burn: mirrorBurn(back, W, 'x') } : {}) },
            };
          }
          if (open) p = (await import('/src/model/pages.ts')).switchPage(p, open);
          window.__store.setState({ project: p });
        }, { shape, fold, c: COLOUR[colour], id: `p_burnrim_${shape}_${fold}`, table: flag('table', 'yes') !== 'no', burnt: flag('burn', 'yes') !== 'no', tint: has('tint'), open: flag('page', null) });
        await waitRenderIdle(page, { quietMs: 600 });
        const save = async (view, b64) => writeFileSync(join(out, `${name}-${view}-${tag}.png`), Buffer.from(b64, 'base64'));
        const exportNow = () => page.evaluate(async (s) => window.__b64(await window.__engine.exportPng(s, 'final')), scale);
        if (views.includes('std')) await save('std', await exportNow());
        if (views.some((v) => v !== 'std')) {
          await page.evaluate(() => window.__engine.setRenderMode('three'));
          await waitRenderIdle(page, { quietMs: 800 });
          if (views.includes('flat')) await save('flat', await exportNow());
          for (const pose of ['closed', 'open', 'standing', 'behind']) {
            if (!views.includes(pose) || (fold === 'none' && pose !== 'closed')) continue;
            await page.evaluate(async (pose) => (await import('/src/ui/pages/card3d/cardView.ts')).showCard(pose === 'behind' ? 'standing' : pose), pose);
            await page.waitForTimeout(3500);
            if (pose === 'behind')
              // (once the eye has come to rest: round the standing card to its other side)
              await page.evaluate(async () => {
                const { useRenderMode } = await import('/src/state/renderMode.ts');
                // (the orbit is null for a moment while the renderer reports in again)
                for (let i = 0; i < 50 && !useRenderMode.getState().orbit; i++) await new Promise((r) => setTimeout(r, 100));
                const o = useRenderMode.getState().orbit;
                if (!o) throw new Error('no orbit to turn round: ' + JSON.stringify({ p: useRenderMode.getState().problems, s: useRenderMode.getState().status, ui: window.__store.getState().ui?.status }));
                useRenderMode.getState().setOrbit({ ...o, yawDeg: o.yawDeg + 180 });
              });
            if (zoom !== 1 || pan)
              // (close up: --zoom times nearer, the card's middle moved by --pan shares of its size)
              await page.evaluate(async ([zoom, pan]) => {
                const { useRenderMode } = await import('/src/state/renderMode.ts'), o = useRenderMode.getState().orbit;
                if (o) useRenderMode.getState().setOrbit({ yawDeg: o.yawDeg, tiltDeg: o.tiltDeg, zoom: o.zoom * zoom, ...(pan ? { pan } : {}) });
              }, [zoom, pan]);
            await page.waitForTimeout(800);
            await waitRenderIdle(page, { quietMs: 800 });
            const shot = (await page.locator('canvas.viewport-canvas').screenshot()).toString('base64');
            await save(pose, shot);
            if (check && (pose === 'standing' || pose === 'behind')) {
              // (the picture without the app's bars above and below it)
              const { width, height } = await page.evaluate(() => document.querySelector('canvas.viewport-canvas').getBoundingClientRect());
              const k = Number(flag('dpr', 2)), crop = [15 * k, 65 * k, width * k - 15 * k, height * k - 115 * k].map(Math.round);
              const { total, runs } = await page.evaluate(`(${paleRim})(${JSON.stringify(shot)}, ${JSON.stringify(crop)})`);
              const ok = total <= MAX_PALE && (runs[0] ?? 0) <= MAX_RUN;
              if (!ok) failed.push(`${name}-${pose}`);
              log(`${ok ? 'ok  ' : 'PALE'} ${name}-${pose}: ${total} pale pixels, longest runs ${runs.slice(0, 5).join(' ') || '-'}`);
            }
          }
        }
        log(name);
      }
});
if (check) {
  log(failed.length ? `pale rims: ${failed.join(', ')}` : 'no pale rims');
  process.exit(failed.length ? 1 : 0);
}
