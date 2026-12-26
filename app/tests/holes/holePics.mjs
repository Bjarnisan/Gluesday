#!/usr/bin/env node
/**
 * Pictures of poked holes (docs/HOLES.md), made with the tool's own code on the demo card, every time the same.
 *   node tests/holes/holePics.mjs --base <url> --out <dir> [--only levels,card,fold,book] [--views std,three] [--scale 2] [--tag x]
 *   [--old] holes as version 1 had them. --views photo [--shots "name:x,y,wide[,tilt[,yaw]];..."] [--long 1500] [--spp 400]: photos; x, y (mm) in the middle, so many mm wide;
 *   without --shots straight down on the whole card. [--color #hex] of the levels card.
 * levels: a plain card, a column for each skill level (left = the lowest), a row for each tool, and a row of awl holes; half of it through a glued piece.
 * card:   the demo card with a heart pricked round it. fold: a folded card with something on the inside page behind the holes.
 * tape:   a strip of each tape, poked with every tool. pins: rows of the thinnest pins by a child's hand, and one by a better one.
 * book:   that folded card lying shut, open and standing in 3D paper.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, has, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const out = String(flag('out', 'out/holes')), tag = String(flag('tag', 'x')), scale = Number(flag('scale', 1.5));
const only = String(flag('only', 'levels,card,fold')).split(','), views = String(flag('views', 'std')).split(',');
mkdirSync(out, { recursive: true });

await withDemo({ width: 1300, height: 1000, dpr: 1 }, async ({ page }) => {
  page.on('pageerror', (e) => log('page error: ' + String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error' && !/health|Failed to load/.test(m.text())) log('console: ' + m.text().slice(0, 300)); });
  await page.evaluate(async (old) => {
    window.__first = window.__store.getState().project;
    const { setSeededRandom } = await import('/src/util/random.ts');
    const { pokeAt } = await import('/src/ui/viewport/holeTool.ts'), { useToolPrefs } = await import('/src/ui/panels/toolPrefs.ts');
    const store = window.__store;
    /** Pokes at points in mm, by a hand of this skill. */
    window.__poke = (seed, skill, tool, mm, path, gap = 2.5) => {
      setSeededRandom(seed);
      const k = store.getState().project.canvas.dpi / 25.4, had = store.getState().project.pieceDefaults;
      store.getState().updateProject((d) => void (d.pieceDefaults = { ...had, skill }));
      useToolPrefs.getState().set({ holeKind: tool, holeSizes: { [tool]: mm }, holeGapMm: gap, holeAway: false });
      pokeAt(path.map(([x, y]) => [x * k, y * k]), 1);
      store.getState().updateProject((d) => void (had ? (d.pieceDefaults = had) : delete d.pieceDefaults));
      if (old) store.getState().updateProject((d) => { for (const p of [d, ...Object.values(d.opening?.parked ?? {})]) for (const q of [p, ...(p?.layers ?? [])]) for (const h of q?.pokes?.list ?? []) { delete h.f; delete h.o; } });
      setSeededRandom(null);
    };
    window.__png = async (scale) => {
      const u = new Uint8Array(await (await window.__engine.exportPng(scale, 'final')).arrayBuffer());
      let t = '';
      for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(t);
    };
    window.__photo = async ({ at, wide, tilt, yaw, long, spp, whole }) => {
      const [{ openStudio }, { ANGLES, shotSize }, { pictureSize }] = await Promise.all([import('/src/raytrace/photo/session.ts'), import('/src/raytrace/photo/camera.ts'), import('/src/raytrace/photo/job.ts')]);
      const p = structuredClone(store.getState().project), k = p.canvas.dpi / 25.4, W = p.canvas.widthPx / k, H = p.canvas.heightPx / k;
      const a = whole ? { ...ANGLES.find((x) => x.id === whole) } : { ...ANGLES.find((x) => x.id === 'close'), yaw, tilt, roll: 0, at: [at[0] / W, at[1] / H], span: wide / W, blur: 0 };
      window.__studio ??= await openStudio(p);
      const img = await window.__studio.take(a, { ...(whole ? pictureSize(a, ...shotSize(p, null), long) : { width: long, height: Math.round(long * 0.72) }), samples: spp });
      const c = new OffscreenCanvas(img.width, img.height);
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
      const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let t = '';
      for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(t);
    };
  }, has('old'));
  const ready = (ms = 500) => waitRenderIdle(page, { quietMs: ms });
  const save = async (name) => {
    for (const v of views) {
      if (v === 'photo') {
        const shots = String(flag('shots', '')).split(';').filter(Boolean).map((q) => { const [n, r] = q.split(':'), [x, y, wide, tilt = 12, yaw = -4] = r.split(',').map(Number); return { n, at: [x, y], wide, tilt, yaw }; });
        for (const q of shots.length ? shots : [{ n: 'whole', whole: String(flag('angle', 'above')) }]) {
          const t = Date.now(), b64 = await page.evaluate((q) => window.__photo(q), { ...q, long: Number(flag('long', 1500)), spp: Number(flag('spp', 400)) });
          writeFileSync(join(out, `${name}-photo-${q.n}-${tag}.png`), Buffer.from(b64, 'base64'));
          log(`${name}-photo-${q.n}: ${Date.now() - t} ms`);
        }
        await page.evaluate(() => { window.__studio?.close(); window.__studio = undefined; });
        continue;
      }
      await page.evaluate((v) => window.__engine.setRenderMode(v === 'std' ? 'standard' : v), v);
      await ready(v === 'std' ? 400 : 1200);
      const t = Date.now(), b64 = await page.evaluate((s) => window.__png(s), scale);
      writeFileSync(join(out, `${name}-${v}-${tag}.png`), Buffer.from(b64, 'base64'));
      log(`${name}-${v}: ${Date.now() - t} ms`);
    }
    await page.evaluate(() => window.__engine.setRenderMode('standard'));
  };
  const table = flag('table', 'no') !== 'no';

  if (only.includes('levels')) {
    await page.evaluate(async ({ table, white, color }) => {
      const p = structuredClone(window.__first), { createShapeLayer } = await import('/src/model/factory.ts');
      p.id = 'p_holes_levels';
      const { widthPx: W, dpi } = p.canvas, k = dpi / 25.4;
      p.background = { ...p.background, color: color || (white ? '#f7f4ec' : '#b3202c'), imageAssetId: null, edge: 'scissors' };
      p.finish = { ...p.finish, showSurface: table };
      const l = createShapeLayer(p, 'rect', '#f1e7cf');
      Object.assign(l, { id: 'l_strip', seed: 5, width: W * 0.86, height: 30 * k });
      l.transform = { ...l.transform, x: W / 2, y: 78 * k, rotation: 0, scale: 1 };
      p.layers = [l];
      window.__store.setState({ project: p });
    }, { table, white: has('white'), color: flag('color', '') });
    await ready();
    await page.evaluate(() => {
      const p = window.__store.getState().project, wide = p.canvas.widthPx / (p.canvas.dpi / 25.4), at = (i) => wide * (0.12 + 0.19 * i);
      for (let i = 0; i < 5; i++) {
        const s = i / 4;
        window.__poke(100 + i, s, 'pin', 0.9, [[at(i) - 4, 14]]);
        window.__poke(200 + i, s, 'awl', 2.2, [[at(i) + 4, 14]]);
        window.__poke(300 + i, s, 'pencil', 4.5, [[at(i), 30]]);
        window.__poke(400 + i, s, 'punch', 6, [[at(i), 46]]);
        window.__poke(500 + i, s, 'awl', 2.2, [[at(i) - 5, 72]]);
        window.__poke(600 + i, s, 'punch', 6, [[at(i) + 4, 74]]);
        window.__poke(700 + i, s, 'awl', 1.6, [[at(i) - 9, 84], [at(i) + 9, 88]], 2.4);
        window.__poke(800 + i, s, 'awl', 1.6, [[at(i) - 9, 102], [at(i) + 9, 102]], 2.4);
      }
    });
    await save('levels');
  }

  if (only.includes('tape') || only.includes('pins')) for (const what of ['tape', 'pins'].filter((v) => only.includes(v))) {
    await page.evaluate(async ({ table, what }) => {
      const p = structuredClone(window.__first), { createTapeLayer } = await import('/src/model/factory.ts');
      p.id = `p_holes_${what}`;
      const { widthPx: W, dpi } = p.canvas, k = dpi / 25.4;
      p.background = { ...p.background, color: what === 'tape' ? '#e9dfc6' : '#f4ecd8', imageAssetId: null, edge: 'scissors' };
      p.finish = { ...p.finish, showSurface: table };
      p.layers = what === 'tape' ? [['masking', '#e8d79a'], ['washi', '#7fb3a6'], ['clear', '#ffffff'], ['electrical', '#1d1d20'], ['duct', '#9a9da1']].map(([kind, color], i) => {
        const l = createTapeLayer(p, 0, 0);
        Object.assign(l, { id: `l_${kind}`, seed: 11 + i, tape: kind, color, lengthMm: 104, widthMm: 18 });
        l.transform = { ...l.transform, x: W / 2, y: (18 + 27 * i) * k, rotation: i === 1 ? 3 : 0, scale: 1 };
        return l;
      }) : [];
      window.__store.setState({ project: p });
    }, { table, what });
    await ready();
    await page.evaluate((what) => {
      if (what === 'tape') for (let i = 0; i < 5; i++) {
        const y = 18 + 27 * i;
        window.__poke(1000 + i, 0.5, 'pin', 0.9, [[22, y - 4], [44, y - 3]], 2.4);
        window.__poke(1100 + i, 0.5, 'awl', 2.2, [[24, y + 4], [44, y + 4]], 3.4);
        window.__poke(1200 + i, 0.5, 'pencil', 4.5, [[60, y]]);
        window.__poke(1300 + i, 0.5, 'awl', 3, [[75, y - 2]]);
        window.__poke(1400 + i, 0.5, 'punch', 6, [[90, y]]);
        window.__poke(1500 + i, 0.5, 'awl', 2.2, [[70, y + 9], [82, y + 9]], 3.4);
      }
      else [0, 0.1, 0.25, 0.35, 0.5].forEach((s, i) => { for (const [j, d] of [0.7, 0.9].entries()) window.__poke(1600 + 10 * i + j, s, 'pin', d, [[25, 25 + 26 * i + 10 * j], [102, 25 + 26 * i + 10 * j]], 2.6); });
    }, what);
    await save(what);
  }

  if (only.includes('card')) {
    await page.evaluate((table) => {
      const p = structuredClone(window.__first);
      if (table) p.finish = { ...p.finish, showSurface: true };
      window.__store.setState({ project: p });
    }, table);
    await ready();
    const at = await page.evaluate((skill) => {
      const p = window.__store.getState().project, k = p.canvas.dpi / 25.4, W = p.canvas.widthPx / k, H = p.canvas.heightPx / k;
      const ring = Array.from({ length: 200 }, (_, i) => {
        const a = (i / 199) * 2 * Math.PI;
        return [W * 0.5 + 1.45 * 16 * Math.sin(a) ** 3, H * 0.5 - 1.45 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))];
      });
      window.__poke(31, skill, 'awl', 1.8, ring, 2.2);
      window.__poke(32, skill, 'punch', 6, [[W * 0.5 - 6, 9]]);
      window.__poke(33, skill, 'punch', 6, [[W * 0.5 + 6, 9]]);
      return { card: p.canvas, holes: window.__store.getState().project.pokes?.list.length, pieces: window.__store.getState().project.layers.filter((l) => l.pokes).map((l) => [l.name, l.pokes.list.length]) };
    }, Number(flag('skill', 0.5)));
    log(JSON.stringify(at));
    await save('card');
  }

  if (only.includes('fold') || only.includes('book')) {
    await page.evaluate(async (table) => {
      const { foldCard, switchPage } = await import('/src/model/pages.ts');
      let p = structuredClone(window.__first);
      p.id = 'p_holes_fold';
      if (table) p.finish = { ...p.finish, showSurface: true };
      const inside = p.layers.slice();
      p.layers = [];
      p.background = { ...p.background, color: '#b3202c', imageAssetId: null };
      p = foldCard(p, 'side');
      p.opening.parked = { ...p.opening.parked, 'inside-right': { face: { color: '#f3ead2', imageAssetId: null }, layers: inside } };
      void switchPage;
      window.__store.setState({ project: p });
    }, table);
    await ready();
    await page.evaluate(() => {
      const p = window.__store.getState().project, k = p.canvas.dpi / 25.4, W = p.canvas.widthPx / k, H = p.canvas.heightPx / k;
      for (let j = 0; j < 7; j++) for (let i = 0; i < 6; i++) window.__poke(900 + 10 * j + i, 0.55, 'punch', 8, [[W * (0.14 + 0.144 * i), H * (0.14 + 0.12 * j)]]);
    });
    await ready(1500);
    if (only.includes('book')) {
      await page.evaluate(() => window.__engine.setRenderMode('three'));
      await ready(1200);
      for (const pose of ['closed', 'open', 'standing']) {
        await page.evaluate(async (pose) => (await import('/src/ui/pages/card3d/cardView.ts')).showCard(pose), pose);
        await page.waitForTimeout(3500);
        await ready(800);
        writeFileSync(join(out, `book-${pose}-${tag}.png`), await page.locator('canvas.viewport-canvas').screenshot());
        log(`book-${pose}`);
      }
      return;
    }
    await save('fold');
    await page.evaluate(async () => {
      const { switchPage } = await import('/src/model/pages.ts');
      window.__store.setState({ project: switchPage(window.__store.getState().project, 'inside-left') });
    });
    await ready();
    await save('fold-inside-left');
  }
});
