#!/usr/bin/env node
/**
 * One card with a shape in every view, to look at: Standard, 3D paper (flat and tilted), Ray traced, and the photo.
 *   node tests/shapes/views.mjs --base http://localhost:5173 --out <dir> [--only heart,stamp] [--views three,tilt,ray,photo] [--angle table]
 *        [--long 1200] [--spp 128] [--scale 0.4]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const out = String(flag('out', '')), scale = Number(flag('scale', 0.4)), long = Number(flag('long', 1200)), spp = Number(flag('spp', 128)), angles = String(flag('angle', 'table')).split(',');
const only = flag('only')?.split(','), views = String(flag('views', 'standard,three,tilt,ray,photo')).split(',');
if (!out) throw new Error('--out <dir>');
mkdirSync(out, { recursive: true });

const of = (kind) => ({ v: 1, kind });
const CARDS = {
  plain: {},
  // (the outline of the first picture on the card, by the button "Same as ...")
  own: { piece: true, inside: 0.42, down: 0.62 },
  heart: { shape: of('heart'), inside: 0.55 },
  stamp: { shape: of('stamp') },
  torn: { edge: 'torn' },
  'torn-heart': { shape: of('heart'), edge: 'torn', inside: 0.62 },
  star: { shape: of('star'), inside: 0.45 },
  bauble: { shape: of('bauble'), inside: 0.6 },
  tag: { shape: of('tag'), inside: 0.7 },
  out: { out: true, moved: true },
  'out-heart': { shape: of('heart'), out: true },
  'heart-cut': { shape: of('heart') },
  'heart-daycare': { shape: of('heart'), inside: 0.62, skill: 0 },
  'stamp-daycare': { shape: of('stamp'), skill: 0 },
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
      window.__store.setState({ project: window.__first });
      if (c.piece) {
        await window.__engine.whenIdle();
        const { shapeFromPiece } = await import('/src/ui/cardShape/ops.ts');
        if (!shapeFromPiece(window.__first.layers.find((l) => l.kind === 'image').id)) throw new Error('no outline');
        c.shape = window.__store.getState().project.background.shape;
      }
      const p = structuredClone(window.__first), { widthPx: W, heightPx: H } = p.canvas;
      p.background = { ...p.background, edge: c.edge ?? 'scissors' };
      if (c.shape) p.background.shape = c.shape;
      if (c.out) p.background.overEdge = 'out';
      if (c.skill !== undefined) p.pieceDefaults = { ...p.pieceDefaults, skill: c.skill };
      p.finish = { ...p.finish, showSurface: true };
      // (all pieces moved in towards the middle, and smaller)
      if (c.inside) for (const l of p.layers) if (l.transform) l.transform = { ...l.transform, x: W / 2 + (l.transform.x - W / 2) * c.inside, y: H * (c.down ?? 0.47) + (l.transform.y - H / 2) * c.inside, scale: l.transform.scale * c.inside };
      if (c.moved) {
        const at = [[0.02, 0.2, -0.2], [0.97, 0.35, 0.15], [0.3, 0.99, 0.1], [0.75, 0.02, -0.1]];
        p.layers.filter((l) => ['image', 'shape', 'text'].includes(l.kind)).slice(0, at.length).forEach((l, i) => { l.transform = { ...l.transform, x: at[i][0] * W, y: at[i][1] * H, rotation: at[i][2] }; });
      }
      window.__store.setState({ project: p });
    }, card);
    for (const view of views) {
      if (view === 'photo') {
        for (const angle of angles) {
          const r = await page.evaluate(async ({ angle, long, spp }) => {
            const [{ openStudio }, { ANGLES, shotSize }, { pictureSize }] = await Promise.all([import('/src/raytrace/photo/session.ts'), import('/src/raytrace/photo/camera.ts'), import('/src/raytrace/photo/job.ts')]);
            const p = structuredClone(window.__store.getState().project), a = ANGLES.find((x) => x.id === angle), studio = await openStudio(p);
            try {
              const img = await studio.take(a, { ...pictureSize(a, ...shotSize(p, null), long), samples: spp });
              const c = new OffscreenCanvas(img.width, img.height);
              c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
              return window.__b64(await c.convertToBlob({ type: 'image/png' }));
            } finally {
              studio.close();
            }
          }, { angle, long, spp });
          save(`${name}-photo-${angle}`, r);
        }
        continue;
      }
      const mode = view === 'standard' ? 'standard' : view === 'ray' ? 'raytrace' : 'three';
      await page.evaluate((m) => window.__engine.setRenderMode(m), mode);
      await waitRenderIdle(page);
      save(`${name}-${view}`, await page.evaluate(async ({ scale, tilt }) => window.__b64(await window.__engine.exportPng(scale, 'final', undefined, tilt)), { scale, tilt: view === 'tilt' ? { yawDeg: 20, tiltDeg: 48, zoom: 1.25, aspect: 1 } : null }));
    }
  }
  const mine = errors.filter((e) => !e.includes('502'));
  if (mine.length) log('page errors:\n' + mine.slice(0, 8).join('\n'));
});
