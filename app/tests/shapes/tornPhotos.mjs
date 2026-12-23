#!/usr/bin/env node
/**
 * Photos of cards with a torn edge, near enough to see the band where the printed skin came away (CUT-197).
 *   node tests/shapes/tornPhotos.mjs --base http://localhost:5173 --out <dir> [--only red,picture] [--at 0.15,0.95] [--span 0.3] [--long 1500]
 *        [--spp 96] [--whole] [--standard 1]
 * --whole: the whole card on the table instead. --standard: also what Standard draws, for comparison, at that scale.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, has, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const out = String(flag('out', '')), only = flag('only')?.split(','), long = Number(flag('long', 1500)), spp = Number(flag('spp', 96)), span = Number(flag('span', 0.3)), standard = Number(flag('standard', 0));
const at = String(flag('at', '0.15,0.95')).split(',').map(Number), whole = has('whole');
if (!out) throw new Error('--out <dir>');
mkdirSync(out, { recursive: true });

const CARDS = {
  white: {},
  red: { paper: 'construction', color: '#b3202a' },
  blue: { paper: 'cardstock', color: '#24508c' },
  foil: { paper: 'foil', color: '#b3202a' },
  glossy: { paper: 'glossy-photo', picture: true },
  picture: { paper: 'printer', picture: true },
  daycare: { paper: 'construction', color: '#b3202a', skill: 0 },
  godlike: { paper: 'construction', color: '#b3202a', skill: 1 },
  heart: { paper: 'construction', color: '#b3202a', shape: { v: 1, kind: 'heart' }, inside: 0.6 },
  cut: { paper: 'construction', color: '#b3202a', edge: 'scissors' },
};

const save = (name, b64) => { writeFileSync(join(out, `${name}.png`), Buffer.from(b64, 'base64')); log(name); };

await withDemo({ width: 1300, height: 1000, dpr: 1 }, async ({ page, errors }) => {
  await page.evaluate(() => {
    window.__first = window.__store.getState().project;
    window.__b64 = async (blob) => {
      const u = new Uint8Array(await blob.arrayBuffer());
      let t = '';
      for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(t);
    };
  });
  for (const [name, card] of Object.entries(CARDS)) {
    if (only && !only.includes(name)) continue;
    await page.evaluate(async (c) => {
      const p = structuredClone(window.__first), { widthPx: W, heightPx: H } = p.canvas, b = p.background;
      b.edge = c.edge ?? 'torn';
      if (c.paper) b.paper = { ...b.paper, type: c.paper };
      if (c.color) b.color = c.color;
      if (c.picture) {
        // (a printed picture that is dark to its edges: the white core shows against it)
        const k = new OffscreenCanvas(800, 1100), g = k.getContext('2d'), sky = g.createLinearGradient(0, 0, 0, 1100);
        sky.addColorStop(0, '#0b2a4a'); sky.addColorStop(1, '#1f6d62');
        g.fillStyle = sky; g.fillRect(0, 0, 800, 1100);
        g.fillStyle = '#e8c04a';
        for (let i = 0; i < 90; i++) { g.beginPath(); g.arc((i * 337) % 800, (i * 211) % 1100, 4 + (i % 5) * 2, 0, 7); g.fill(); }
        // (the copy the page itself uses: after an edit the dev server serves it under another address, and a second copy knows no pictures)
        const store = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /assets\/assetStore\.ts/.test(n)) ?? '/src/assets/assetStore.ts';
        const meta = await (await import(store)).putAsset(await k.convertToBlob({ type: 'image/png' }), 'image', 'night');
        p.assets = { ...p.assets, [meta.id]: meta };
        b.imageAssetId = meta.id;
      }
      if (c.shape) b.shape = c.shape;
      if (c.skill !== undefined) p.pieceDefaults = { ...p.pieceDefaults, skill: c.skill };
      p.finish = { ...p.finish, showSurface: true };
      if (c.inside) for (const l of p.layers) if (l.transform) l.transform = { ...l.transform, x: W / 2 + (l.transform.x - W / 2) * c.inside, y: H * 0.47 + (l.transform.y - H / 2) * c.inside, scale: l.transform.scale * c.inside };
      window.__store.setState({ project: p });
    }, card);
    if (standard) {
      await page.evaluate(() => window.__engine.setRenderMode('standard'));
      await waitRenderIdle(page);
      save(`${name}-standard`, await page.evaluate(async (k) => window.__b64(await window.__engine.exportPng(k)), standard));
    }
    save(name, await page.evaluate(async ({ at, span, long, spp, whole }) => {
      const [{ openStudio }, { ANGLES, shotSize }, { pictureSize }] = await Promise.all([import('/src/raytrace/photo/session.ts'), import('/src/raytrace/photo/camera.ts'), import('/src/raytrace/photo/job.ts')]);
      const p = structuredClone(window.__store.getState().project), t0 = performance.now();
      const a = whole ? ANGLES.find((x) => x.id === 'table') : { ...ANGLES.find((x) => x.id === 'close'), yaw: -8, tilt: 34, at, span, blur: 0 };
      const studio = await openStudio(p);
      try {
        const img = await studio.take(a, { ...pictureSize(a, ...shotSize(p, null), long), samples: spp });
        console.info(`photo ${Math.round(performance.now() - t0)} ms`);
        const c = new OffscreenCanvas(img.width, img.height);
        c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
        return window.__b64(await c.convertToBlob({ type: 'image/png' }));
      } finally {
        studio.close();
      }
    }, { at, span, long, spp, whole }));
  }
  const mine = errors.filter((e) => !e.includes('502') && !e.includes('500'));
  if (mine.length) log('page errors:\n' + mine.slice(0, 8).join('\n'));
});
