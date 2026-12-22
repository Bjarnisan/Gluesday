#!/usr/bin/env node
/**
 * EXPERIMENT (spill): films the cocoa in the real app (?spill=1) with headless Edge, time stepped by hand.
 *   node scripts/spill-film.mjs <base url> <out dir> <story> [--film]
 * Stories: flood, towel, drop, ring. Without --film only stills are saved.
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const [base = 'http://localhost:5443', dir = '.', story = 'flood'] = process.argv.slice(2);
const film = process.argv.includes('--film');
const W = 1280, H = 860, FPS = 20;

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('console', (m) => (m.type() === 'error' ? console.log('[error]', m.text()) : null));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`${base}/?spill=1`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForTimeout(3000);

  // a card as somebody would make it: coloured paper, a photo, cut letters, crayon, felt tip, tape
  await page.evaluate(async () => {
    const { useStore } = await import('/src/state/store.ts');
    const f = await import('/src/model/factory.ts');
    const { ornamentPhoto } = await import('/src/harness/testImages.ts');
    const p = f.createProject({ styleId: 'cutglue' });
    const W = p.canvas.widthPx, H = p.canvas.heightPx;
    const at = (l, x, y, scale = 1, rotation = 0) => {
      l.transform = { ...l.transform, x: W * x, y: H * y, scale, rotation };
      return l;
    };
    const shape = (kind, colour, paper, x, y, s, rot) => {
      const l = at(f.createShapeLayer(p, kind, colour), x, y, s, rot);
      l.look.paper = { ...l.look.paper, type: paper };
      return l;
    };
    p.layers.push(shape('tree', '#1f7a43', 'construction', 0.34, 0.42, 1.55, -0.05));
    p.layers.push(shape('star', '#f0b323', 'construction', 0.36, 0.14, 0.5, 0.15));
    p.layers.push(shape('circle', '#c4202b', 'tissue', 0.72, 0.3, 0.8, 0));
    const orn = await ornamentPhoto();
    p.assets[orn.image.id] = orn.image;
    p.assets[orn.mask.id] = orn.mask;
    p.layers.push(at(f.createImageLayer(p, { sourceAssetId: orn.image.id, maskAssetId: orn.mask.id, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: 0.32 }), 0.73, 0.55, 1, 0.1));
    const hand = (text, tool, x, y, mm, color) => {
      const l = at(f.createTextLayer(p, text), x, y);
      l.written = { v: 1, tool };
      l.sizeMm = mm;
      l.color = { mode: 'single', color };
      return l;
    };
    p.layers.push(hand('from all of us', 'crayon', 0.5, 0.845, 9, '#1d4fa3'));
    p.layers.push(hand('for Grandma', 'felt', 0.66, 0.1, 8, '#8a1f7a'));
    const title = at(f.createTextLayer(p, 'MERRY'), 0.5, 0.735);
    p.layers.push(title);
    const tape = at(f.createTapeLayer(p, 0, 0, 0.7), 0.82, 0.72);
    tape.lengthMm = 34;
    tape.tape = 'washi';
    tape.color = '#3a7fb5';
    p.layers.push(tape);
    useStore.getState().setProject(p, { resetHistory: true });
    window.__p = p;
  });
  await page.waitForTimeout(2500);
  // room on the desk for the mug
  await page.evaluate(async () => {
    const { useStore } = await import('/src/state/store.ts');
    const s = useStore.getState();
    const vp = document.querySelector('[data-testid="spill-layer"]').getBoundingClientRect();
    const p = s.project;
    const zoom = Math.min((vp.height - 140) / p.canvas.heightPx, (vp.width - 40) / (p.canvas.widthPx * 1.75));
    s.setUi({ zoom, panX: (vp.width - p.canvas.widthPx * zoom * 1.5) / 2, panY: 40 });
  });
  await page.waitForTimeout(2000);
  await page.evaluate(async () => {
    const t = window.gluesdaySpill.table;
    t.manual = true;
    t.card = null;
    await t.prepare();
    t.changed();
  });

  const vp = await page.locator('[data-testid="spill-layer"]').boundingBox();
  const clip = { x: vp.x, y: vp.y, width: vp.width, height: vp.height };
  const frames = [];
  let clock = 0;
  const advance = (seconds) =>
    page.evaluate((s) => {
      const n = Math.max(1, Math.round(s * 30));
      for (let i = 0; i < n; i++) window.gluesdaySpill.advance(s / n);
    }, seconds);
  const snap = async (name) => {
    await page.screenshot({ path: `${dir}/${story}-${name}.png`, clip });
    console.log('still', name);
  };
  /** `seconds` of the story in `shown` seconds of film. */
  const play = async (seconds, shown = seconds, each) => {
    const n = Math.max(1, Math.round(shown * FPS));
    for (let i = 0; i < n; i++) {
      if (each) await page.evaluate(each, (i + 1) / n);
      await advance(seconds / n);
      clock += seconds / n;
      if (film) frames.push((await page.screenshot({ type: 'jpeg', quality: 92, clip })).toString('base64'));
    }
  };
  const skill = (v) => page.evaluate((v) => Object.assign(window.gluesdaySpill.table, { skill: v, chosen: true }), v);
  const call = (code) => page.evaluate(code);

  await advance(0.05);
  if (story === 'flood' || story === 'towel') {
    await skill(0.05);
    await play(0.6);
    await snap('0-before');
    await call(() => window.gluesdaySpill.table.knock());
    await play(1.25);
    await snap('1-pour');
    await play(1.3);
    await snap('2-run');
    await play(1.9);
    await snap('3-flood');
    if (story === 'flood') {
      await call(() => (window.gluesdaySpill.table.tilt = [-0.25, 1]));
      await play(3.6, 2.6);
      await snap('4-tilted');
      await call(() => (window.gluesdaySpill.table.tilt = [0, 0]));
      await play(1);
      await call(() => window.gluesdaySpill.table.dry());
      await play(3, 1.5);
      await snap('5-drying');
      await play(20, 2.6);
      await play(0.6);
      await snap('6-dry');
      // close up, as somebody leaning over the card
      const was = await call(async () => {
        const { useStore } = await import('/src/state/store.ts');
        const s = useStore.getState();
        const { zoom, panX, panY } = s.ui;
        const k = 1.9, vp = document.querySelector('[data-testid="spill-layer"]').getBoundingClientRect();
        const p = s.project.canvas;
        s.setUi({ zoom: zoom * k, panX: vp.width / 2 - p.widthPx * zoom * k * 0.5, panY: vp.height / 2 - p.heightPx * zoom * k * 0.7 });
        return { zoom, panX, panY };
      });
      await page.waitForTimeout(2500);
      await advance(0.05);
      const bar = await page.addStyleTag({ content: '.spill-bar, .spill-mug { visibility: hidden !important }' });
      await snap('6b-close');
      await bar.evaluate((n) => n.remove());
      await page.evaluate(async (ui) => (await import('/src/state/store.ts')).useStore.getState().setUi(ui), was);
      await page.waitForTimeout(1000);
    } else {
      await call(() => {
        const t = window.gluesdaySpill.table;
        t.mode = 'towel';
        t.pointer = { x: 70, y: 110 };
      });
      await play(0.5);
      await call(() => (window.gluesdaySpill.table.pressed = true));
      await play(1.6, 1.6, (u) => (window.gluesdaySpill.table.pointer = { x: 70 + Math.sin(u * 9) * 30 + u * 20, y: 110 + Math.cos(u * 7) * 12 }));
      await snap('4-rubbing');
      await call(() => {
        const t = window.gluesdaySpill.table;
        t.pressed = false;
        t.pointer = null;
        t.mode = 'idle';
      });
      await play(0.3);
      await snap('5-rubbed');
      await call(() => window.gluesdaySpill.table.dry());
      await play(25, 2.5);
      await snap('6-dry');
    }
  } else if (story === 'drop') {
    await skill(0.75);
    await play(0.5);
    await call(() => window.gluesdaySpill.table.knock());
    await play(0.4);
    await snap('1-flying');
    await play(2.2);
    await snap('2-drop');
    await call(() => {
      const t = window.gluesdaySpill.table;
      t.mode = 'towel';
      t.pointer = { x: 82, y: 76 };
    });
    await play(0.4);
    await call(() => (window.gluesdaySpill.table.pressed = true));
    await play(0.25);
    await call(() => (window.gluesdaySpill.table.pressed = false));
    await play(0.2);
    await call(() => ((window.gluesdaySpill.table.pointer = null), (window.gluesdaySpill.table.mode = 'idle')));
    await play(0.3);
    await snap('3-dabbed');
    await call(() => window.gluesdaySpill.table.dry());
    await play(20, 1.5);
    await snap('4-dry');
  } else {
    await skill(1);
    await play(0.4);
    await call(() => window.gluesdaySpill.table.setDown(118, 38));
    await play(0.9);
    await snap('1-set');
    await play(1.6);
    await snap('2-ring');
    await call(() => window.gluesdaySpill.table.dry());
    await play(20, 1.5);
    await snap('3-dry');
    await page.screenshot({ path: `${dir}/${story}-4-close.png`, clip: { x: vp.x + 200, y: vp.y + 20, width: 620, height: 520 } });
  }

  if (story === 'flood') {
    // undo must give the clean card back
    await call(async () => {
      const { useStore } = await import('/src/state/store.ts');
      console.log('steps', useStore.getState().undoStack?.length);
      useStore.getState().undo();
    });
    await advance(0.5);
    await advance(0.5);
    await snap('7-undone');
  }

  if (film && frames.length) {
    const sheet = await page.evaluate(async (pick) => {
      const c = document.createElement('canvas');
      const first = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + pick[0][1])).blob());
      const w = 430, h = Math.round((w * first.height) / first.width);
      c.width = w * 3;
      c.height = h * Math.ceil(pick.length / 3);
      const g = c.getContext('2d');
      for (let i = 0; i < pick.length; i++) {
        const b = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + pick[i][1])).blob());
        const x = (i % 3) * w, y = Math.floor(i / 3) * h;
        g.drawImage(b, x, y, w, h);
        g.font = '18px sans-serif';
        g.fillStyle = '#fff';
        g.fillText(pick[i][0] + ' s', x + 8, y + 22);
      }
      return c.toDataURL('image/png').slice(22);
    }, Array.from({ length: 9 }, (_, i) => Math.round(((i + 0.5) / 9) * frames.length)).map((n) => [(n / FPS).toFixed(1), frames[n]]));
    writeFileSync(`${dir}/${story}-sheet.png`, Buffer.from(sheet, 'base64'));
    const b64 = await page.evaluate(async ({ frames, fps }) => {
      const { writeWebm } = await import('/src/spill/webm.ts');
      const first = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + frames[0])).blob());
      const width = first.width & ~1, height = first.height & ~1;
      const chunks = [];
      const enc = new VideoEncoder({
        output: (c) => {
          const data = new Uint8Array(c.byteLength);
          c.copyTo(data);
          chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
        },
        error: (e) => console.error(e.message),
      });
      const seconds = frames.length / fps;
      enc.configure({ codec: 'vp09.00.10.08', width, height, bitrate: Math.min(6e6, (7.2 * 8e6) / seconds), framerate: fps });
      for (let i = 0; i < frames.length; i++) {
        const bmp = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + frames[i])).blob());
        const vf = new VideoFrame(bmp, { timestamp: Math.round((i * 1e6) / fps), visibleRect: { x: 0, y: 0, width, height } });
        enc.encode(vf, { keyFrame: i % (fps * 4) === 0 });
        vf.close();
        bmp.close();
        if (enc.encodeQueueSize > 4) await new Promise((r) => enc.addEventListener('dequeue', r, { once: true }));
      }
      await enc.flush();
      const webm = writeWebm(chunks, { width, height, codec: 'V_VP9', durationMs: seconds * 1000 });
      let s = '';
      for (let i = 0; i < webm.length; i += 32768) s += String.fromCharCode(...webm.subarray(i, i + 32768));
      return btoa(s);
    }, { frames, fps: FPS });
    const bytes = Buffer.from(b64, 'base64');
    writeFileSync(`${dir}/spill-${story}.webm`, bytes);
    console.log('film', (bytes.length / 1e6).toFixed(2), 'MB', (frames.length / FPS).toFixed(1), 's', `story ${clock.toFixed(0)} s`);
  }
} finally {
  await browser.close();
}
