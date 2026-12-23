#!/usr/bin/env node
/**
 * Cards with a shape that open (CUT-195), to look at: the page on screen, the 3D card shut, standing and open, photos of it, and its print.
 *   node tests/shapes/folds.mjs --base http://localhost:5173 --out <dir> [--only heart,star-top] [--views page,shut,standing,open,photo,spread,print]
 *        [--pose standing] [--long 1200] [--spp 128]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const out = String(flag('out', '')), long = Number(flag('long', 1200)), spp = Number(flag('spp', 128)), only = flag('only')?.split(',');
const views = String(flag('views', 'page,shut,standing,open,photo,print')).split(','), poses = String(flag('pose', 'standing')).split(',');
if (!out) throw new Error('--out <dir>');
mkdirSync(out, { recursive: true });

const CARDS = {
  heart: { shape: 'heart', fold: 'side', color: '#b3202c', edge: 'scissors', inside: 0.55 },
  'heart-top': { shape: 'heart', fold: 'top', color: '#b3202c', edge: 'scissors', inside: 0.5 },
  'star-top': { shape: 'star', fold: 'top', color: '#e2b33c', edge: 'scissors', inside: 0.4, down: 0.32 },
  bauble: { shape: 'bauble', fold: 'side', color: '#1d6b3a', edge: 'clean', inside: 0.55, down: 0.55 },
  'tree-torn': { shape: 'tree', fold: 'side', color: '#1d6b3a', edge: 'torn', inside: 0.4, down: 0.6 },
  stamp: { shape: 'stamp', fold: 'side', color: '#e8dcc0' },
  tag: { shape: 'tag', fold: 'side', color: '#ffffff', edge: 'knife', inside: 0.8, down: 0.58 },
  'heart-daycare': { shape: 'heart', fold: 'side', color: '#b3202c', edge: 'scissors', inside: 0.55, skill: 0 },
  plain: { fold: 'side', color: '#b3202c', edge: 'scissors' },
};
const save = (name, b64) => { writeFileSync(join(out, `${name}.png`), Buffer.from(b64, 'base64')); log(name); };

await withDemo({ width: 1300, height: 1000, dpr: 1 }, async ({ page, errors }) => {
  await page.evaluate(() => {
    window.__first = window.__store.getState().project;
    window.__b64 = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(t); };
  });
  for (const [name, card] of Object.entries(CARDS)) {
    if (only && !only.includes(name)) continue;
    await page.evaluate(async (c) => {
      const { foldCard } = await import('/src/model/pages.ts'), { leaveCardView } = await import('/src/ui/pages/card3d/cardView.ts');
      leaveCardView();
      let p = structuredClone(window.__first);
      const { widthPx: W, heightPx: H } = p.canvas, k = c.inside ?? 1;
      p.background = { ...p.background, edge: c.edge ?? 'scissors', color: c.color };
      if (c.shape) p.background.shape = { v: 1, kind: c.shape };
      if (c.skill !== undefined) p.pieceDefaults = { ...p.pieceDefaults, skill: c.skill };
      p.finish = { ...p.finish, showSurface: true };
      const into = (l) => (l.transform && c.inside ? { ...l, transform: { ...l.transform, x: W / 2 + (l.transform.x - W / 2) * k, y: H * (c.down ?? 0.47) + (l.transform.y - H / 2) * k, scale: l.transform.scale * k } } : l);
      p.layers = p.layers.map(into);
      p = foldCard(p, c.fold);
      p.opening.parked = { 'inside-right': { face: { color: '#f6efdd', imageAssetId: null }, layers: p.layers.filter((l) => l.kind === 'text').map((l) => ({ ...structuredClone(l), id: `${l.id}-in`, transform: { ...l.transform, y: H * 0.45 } })) } };
      window.__store.setState({ project: p });
    }, card);
    await waitRenderIdle(page);
    for (const view of views) {
      if (view === 'page') {
        await page.evaluate(() => window.__engine.setRenderMode('standard'));
        await waitRenderIdle(page);
        await page.waitForTimeout(3500); // (the page strip's pictures)
        await page.screenshot({ path: join(out, `${name}-page.png`) });
        log(`${name}-page`);
      } else if (view === 'photo') {
        for (const pose of poses) save(`${name}-photo-${pose}`, await page.evaluate(async ({ pose, long, spp }) => {
          const [{ openStudio }, { anglesOf, shotSize }, { pictureSize }] = await Promise.all([import('/src/raytrace/photo/session.ts'), import('/src/raytrace/photo/camera.ts'), import('/src/raytrace/photo/job.ts')]);
          const p = structuredClone(window.__store.getState().project), shot = { pose, fold: p.opening.fold }, a = anglesOf(shot)[0], studio = await openStudio(p, undefined, undefined, shot);
          try {
            const img = await studio.take(a, { ...pictureSize(a, ...shotSize(p, shot), long), samples: spp }), c = new OffscreenCanvas(img.width, img.height);
            c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
            return window.__b64(await c.convertToBlob({ type: 'image/png' }));
          } finally {
            studio.close();
          }
        }, { pose, long, spp }));
      } else if (view === 'spread') {
        for (const [k, b] of Object.entries(await page.evaluate(async () => { const { renderPages } = await import('/src/ui/pages/savePages.ts'), r = {}; for (const [k, v] of Object.entries(await renderPages(window.__store.getState().project))) r[k] = await window.__b64(new Blob([v])); return r; }))) save(`${name}-${k.replace('.png', '')}`, b);
      } else if (view === 'print') {
        for (const choice of ['home', 'shop']) {
          const r = await page.evaluate(async (choice) => {
            const { defaultOptions, planExport, describePlan } = await import('/src/export/choices.ts'), { makeFile, previewBlob } = await import('/src/export/run.ts');
            const p = structuredClone(window.__store.getState().project);
            // (a typed message goes where the card's own inside is empty)
            if (choice === 'home') delete p.opening.parked['inside-right'];
            const plan = planExport(p, choice, { ...defaultOptions(choice, p), make: 'folded', format: 'pdf', message: 'Merry Christmas!\nWith love from all of us, and see you in the new year.' });
            return { pdf: await window.__b64((await makeFile(plan, 'card')).blob), preview: await window.__b64(await previewBlob(plan, 900)), words: describePlan(p, plan) };
          }, choice);
          writeFileSync(join(out, `${name}-${choice}.pdf`), Buffer.from(r.pdf, 'base64'));
          save(`${name}-${choice}`, r.preview);
          log(`    ${r.words}`);
        }
      } else {
        await page.evaluate(async (pose) => {
          await window.__engine.setRenderMode('three');
          const { showCard } = await import('/src/ui/pages/card3d/cardView.ts');
          await showCard(pose);
        }, view === 'shut' ? 'closed' : view);
        await page.waitForTimeout(4000);
        await waitRenderIdle(page);
        await page.screenshot({ path: join(out, `${name}-${view}.png`) });
        log(`${name}-${view}`);
      }
    }
  }
  if (errors.length) log('page errors:\n' + [...new Set(errors.map((x) => x.replace(/^[\d.]+s /, '')))].slice(0, 8).join('\n'));
});
