#!/usr/bin/env node
// EXPERIMENT (little sibling): films the real app's card view while the sibling helps a Weekend crafter card, stop motion
// on a virtual clock, then takes the before / after picture.
//   node scripts/sibling-film.mjs <outDir> [--stills]    (--stills: only a few frames, to look at)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const out = process.argv[2];
const stills = process.argv.includes('--stills');
const base = 'http://localhost:5271';
mkdirSync(`${out}/frames`, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const t0 = Date.now();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('[console]', m.text().slice(0, 300)));
  await page.goto(`${base}/?render=1`, { timeout: 180000 });
  await page.waitForFunction(() => window.__projectIO?.engine && window.__sibling, null, { timeout: 180000 });
  await page.addStyleTag({ content: '.viewport{position:fixed!important;inset:0!important;z-index:1000!important;width:100vw!important;height:100vh!important}.desk-note{display:none!important}.sibling-switch{left:18px!important;bottom:auto!important;top:58px}' });

  await page.evaluate(async () => {
    const { factory, store, engine } = window.__projectIO;
    const { samplePhoto } = await import('/src/harness/testImages.ts');
    const p = factory.createProject({ styleId: 'cutglue' });
    const dog = await samplePhoto('dog-corgi.jpg');
    p.assets[dog.image.id] = dog.image;
    const W = p.canvas.widthPx, H = p.canvas.heightPx;
    const at = (l, x, y, rot = 0, scale = 1) => ((l.transform = { ...l.transform, x: W * x, y: H * y, rotation: rot, scale }), l);
    const photo = factory.createImageLayer(p, { sourceAssetId: dog.image.id, maskAssetId: null, crop: { x: 280, y: 420, w: 600, h: 800 }, name: 'Photo', fitFraction: 0.62 });
    photo.look = { cut: { marginMm: 2.5, marginFill: 'white' } };
    p.layers.push(at(photo, 0.5, 0.39, -0.03));
    const title = factory.createTextLayer(p, 'MERRY\nCHRISTMAS');
    title.sizeMm = 10;
    p.layers.push(at(title, 0.47, 0.775, 0.015));
    for (const [x, y, r, s, c] of [[0.85, 0.11, 0.2, 0.6, '#d8a62c'], [0.7, 0.07, -0.3, 0.33, '#b3202a']]) {
      const star = factory.createShapeLayer(p, 'star', c);
      p.layers.push(at(star, x, y, r, s));
    }
    store.useStore.getState().setProject(p);
    await engine.whenIdle();
  });
  const zoom = () => page.evaluate(async () => (await import('/src/ui/viewport/viewActions.ts')).zoomToFit(34));
  await zoom();
  await page.waitForTimeout(2500);
  await zoom();
  await page.waitForTimeout(1500);

  const settle = () => page.evaluate(async () => {
    await window.__projectIO.engine.whenIdle();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await settle();
  const clip = { x: 0, y: 0, width: 1280, height: 820 };

  let n = 0;
  const frames = [];
  const shoot = async () => {
    await settle();
    await page.evaluate(() => window.__sibling.draw());
    const f = `${out}/frames/${String(n++).padStart(4, '0')}.png`;
    if (!stills || n % 10 === 1) await page.screenshot({ path: f, clip });
    frames.push(f);
  };
  const hold = async (k) => {
    for (let i = 0; i < k; i++) await shoot();
  };
  await page.evaluate(() => (window.__sibling.player.manual = true));
  await hold(6);
  await page.getByRole('switch', { name: 'Little sibling helps' }).click();
  await hold(3);

  // plays one wish to its end; `onHold` answers when it is holding something of yours
  const play = async (dt = 0.13, onHold) => {
    let held = 0;
    for (let i = 0; i < 300; i++) {
      const s = await page.evaluate(async (dt) => {
        const { player } = window.__sibling;
        player.tick(dt);
        // (a pour runs in the app: wait for it)
        for (let k = 0; k < 400 && player.busy; k++) await new Promise((r) => setTimeout(r, 25));
        return { acting: player.acting, holding: player.view.holding };
      }, dt);
      await shoot();
      if (s.holding && ++held === 14) await onHold();
      if (!s.acting) return;
    }
  };
  const perform = (w) => page.evaluate((w) => {
    const { player } = window.__sibling;
    const layers = window.__projectIO.store.useStore.getState().project.layers;
    const id = (name) => layers.find((l) => l.name === name)?.id;
    player.perform({ ...w, of: w.of && id(w.of), on: w.on && id(w.on) });
  }, w);

  // you glue a tree on; they copy it
  await page.evaluate(() => {
    const { factory, store } = window.__projectIO;
    const s = store.useStore.getState();
    const p = s.project;
    const tree = factory.createShapeLayer(p, 'tree', '#1f6b3a');
    tree.name = 'Tree';
    tree.transform = { ...tree.transform, x: p.canvas.widthPx * 0.13, y: p.canvas.heightPx * 0.4, rotation: -0.08, scale: 0.62 };
    s.addLayer(tree, { select: false });
  });
  await hold(5);
  await page.screenshot({ path: `${out}/before.png`, clip });
  await perform({ kind: 'copy', of: 'Tree' });
  await play(0.15);
  // you pick up the gold star: they want it
  await page.evaluate(() => {
    const s = window.__projectIO.store.useStore.getState();
    s.select([s.project.layers.find((l) => l.name === 'Star').id]);
  });
  await hold(3);
  await perform({ kind: 'take', of: 'Star' });
  await play(0.14, async () => {
    await page.locator('.sibling-says').click({ force: true });
    await page.mouse.move(60, 500);
  });
  await page.evaluate(() => window.__projectIO.store.useStore.getState().select([]));
  await perform({ kind: 'sun' });
  await play(0.16);
  await perform({ kind: 'nose', on: 'Photo' });
  await play(0.16);
  await perform({ kind: 'glitter' });
  await play(0.17);
  await perform({ kind: 'sign' });
  await play(0.16);
  await hold(9);
  console.log(`film frames ${n}, ${(n / 13).toFixed(1)} s at 13 fps`);

  // ten minutes later
  await perform({ kind: 'scrap' });
  stills || console.log('more help...');
  for (let i = 0; i < 100; i++) {
    const acting = await page.evaluate(() => (window.__sibling.player.tick(0.3), window.__sibling.player.acting));
    if (!acting) break;
  }
  await page.evaluate(() => window.__sibling.player.stop());
  await settle();
  await page.evaluate(() => window.__sibling.draw());
  await page.screenshot({ path: `${out}/asking.png`, clip });
  await page.evaluate(() => window.__sibling.player.keep());
  await settle();
  await page.screenshot({ path: `${out}/after.png`, clip });
  console.log(await page.evaluate(() => {
    const s = window.__projectIO.store.useStore.getState();
    return JSON.stringify({ steps: s.past.map((e) => e.label), layers: s.project.layers.map((l) => l.name), groups: s.project.groups?.list.map((g) => g.name) });
  }));

  // encode and compose with a page of our own
  const enc = await browser.newPage();
  await enc.goto(`${base}/harness.html?scene=none`, { timeout: 60000 }).catch(() => {});
  const b64 = (f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`;
  const pair = await enc.evaluate(async ([a, b]) => {
    const load = async (u) => createImageBitmap(await (await fetch(u)).blob());
    const A = await load(a), B = await load(b);
    const cw = 640, sx = (1280 - cw) / 2;
    const c = document.createElement('canvas');
    c.width = cw * 2 + 8;
    c.height = 820;
    const g = c.getContext('2d');
    g.fillStyle = '#241a10';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(A, sx, 0, cw, 820, 0, 0, cw, 820);
    g.drawImage(B, sx, 0, cw, 820, cw + 8, 0, cw, 820);
    g.font = '700 34px Caveat, cursive';
    for (const [t, x] of [['before', 20], ['ten minutes with little sibling', cw + 28]]) {
      g.fillStyle = '#fffdf4';
      g.fillRect(x - 8, 766, g.measureText(t).width + 16, 42);
      g.fillStyle = '#2a2622';
      g.fillText(t, x, 798);
    }
    return c.toDataURL('image/png');
  }, [b64(`${out}/before.png`), b64(`${out}/after.png`)]);
  writeFileSync(`${out}/before-after.png`, Buffer.from(pair.split(',')[1], 'base64'));

  if (!stills) {
    await enc.route('**/__frame/*', (r) => r.fulfill({ contentType: 'image/png', body: readFileSync(frames[+r.request().url().split('/').pop()]) }));
    const webm = await enc.evaluate(async (count) => {
      const { writeWebm } = await import('/src/sibling/webm.ts');
      const fps = 13, width = 1280, height = 820;
      const chunks = [];
      const e = new VideoEncoder({
        output: (c) => {
          const data = new Uint8Array(c.byteLength);
          c.copyTo(data);
          chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
        },
        error: (x) => console.error(x),
      });
      e.configure({ codec: 'vp09.00.40.08', width, height, bitrate: 3_200_000, framerate: fps, hardwareAcceleration: 'prefer-software' });
      for (let i = 0; i < count; i++) {
        const bmp = await createImageBitmap(await (await fetch(`/__frame/${i}`)).blob());
        const f = new VideoFrame(bmp, { timestamp: (i * 1e6) / fps });
        e.encode(f, { keyFrame: i % 36 === 0 });
        f.close();
        bmp.close();
      }
      await e.flush();
      const bytes = writeWebm(chunks, { width, height, codec: 'V_VP9', durationMs: (count * 1000) / fps });
      let s = '';
      for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(s);
    }, frames.length);
    writeFileSync(`${out}/little-sibling.webm`, Buffer.from(webm, 'base64'));
  }
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} finally {
  await browser.close();
}
process.exit(0);
