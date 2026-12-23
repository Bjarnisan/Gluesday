#!/usr/bin/env node
/**
 * What is made from a card with a shape (CUT-195), to look at: its films, the envelope, the time view, the desk. Each as one sheet of moments.
 *   node tests/shapes/sends.mjs --base http://localhost:5173 --out <dir> [--what making,candle,box,sing,envelope,years,desk] [--shape heart] [--fold side] [--edge scissors]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { flag, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const out = String(flag('out', '')), what = String(flag('what', 'making,candle,box,sing,envelope,years')).split(',');
const card = { shape: String(flag('shape', 'heart')), fold: flag('fold'), edge: String(flag('edge', 'scissors')), color: String(flag('color', '#b3202c')) };
if (!out) throw new Error('--out <dir>');
mkdirSync(out, { recursive: true });
const tag = `${card.shape}${card.fold ? `-${card.fold}` : ''}`;
const save = (name, b64) => { writeFileSync(join(out, `${tag}-${name}`), Buffer.from(b64, 'base64')); log(`${tag}-${name}`); };

await withDemo({ width: 1300, height: 1000, dpr: 1 }, async ({ page, context, errors }) => {
  await page.evaluate(async (c) => {
    const { foldCard } = await import('/src/model/pages.ts');
    const b64 = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(t); };
    window.__b64 = b64;
    /** Moments of a film, evenly spread, on one sheet. */
    window.__moments = async (film, n = 9) => {
      const v = document.createElement('video');
      v.muted = true;
      v.src = URL.createObjectURL(new Blob([film.bytes], { type: film.mime }));
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('film cannot be read')); });
      const cols = 3, w = 560, h = Math.round((w * v.videoHeight) / v.videoWidth), sheet = new OffscreenCanvas(cols * w, Math.ceil(n / cols) * h), g = sheet.getContext('2d');
      for (let i = 0; i < n; i++) {
        v.currentTime = Math.min(film.seconds - 0.05, (film.seconds * (i + 0.7)) / n);
        await new Promise((ok) => { v.onseeked = ok; });
        g.drawImage(v, (i % cols) * w, Math.floor(i / cols) * h, w, h);
      }
      return b64(await sheet.convertToBlob({ type: 'image/png' }));
    };
    let p = structuredClone(window.__store.getState().project);
    const { widthPx: W, heightPx: H } = p.canvas, k = 0.55;
    p.background = { ...p.background, edge: c.edge, color: c.color, shape: { v: 1, kind: c.shape } };
    p.layers = p.layers.map((l) => (l.transform ? { ...l, transform: { ...l.transform, x: W / 2 + (l.transform.x - W / 2) * k, y: H * 0.47 + (l.transform.y - H / 2) * k, scale: l.transform.scale * k } } : l));
    if (c.fold) p = foldCard(p, c.fold);
    window.__store.setState({ project: p });
  }, card);
  await waitRenderIdle(page);
  for (const w of what) {
    try {
      if (w === 'envelope') {
        const html = await page.evaluate(async () => {
          const { makeEnvelope } = await import('/src/envelope/make.ts'), r = await makeEnvelope(window.__store.getState().project, 'A heart');
          return window.__b64(r.blob);
        });
        const file = join(out, `${tag}-envelope.html`);
        writeFileSync(file, Buffer.from(html, 'base64'));
        log(`envelope ${Math.round((html.length * 0.75) / 1000)} kB`);
        const mail = await context.newPage();
        await mail.goto(pathToFileURL(file).href);
        await mail.waitForTimeout(2500);
        await mail.getByRole('button', { name: 'Tear it open' }).click();
        await mail.waitForTimeout(6000);
        const pull = mail.getByRole('button', { name: 'Take out the card' });
        if (await pull.isVisible()) await pull.click();
        for (let i = 0; i < 6; i++) {
          await mail.waitForTimeout(1300);
          await mail.screenshot({ path: join(out, `${tag}-envelope-${i}.png`) });
        }
        for (const side of ['Inside', 'Back']) {
          const turn = mail.getByRole('button', { name: side, exact: true });
          if (!(await turn.isVisible())) continue;
          await turn.click();
          await mail.waitForTimeout(1500);
          await mail.screenshot({ path: join(out, `${tag}-envelope-${side.toLowerCase()}.png`) });
        }
        await mail.close();
        continue;
      }
      if (w === 'desk') {
        await page.evaluate(() => window.__engine.setRenderMode('standard'));
        await waitRenderIdle(page);
        await page.screenshot({ path: join(out, `${tag}-desk.png`) });
        log('desk');
        continue;
      }
      const png = await page.evaluate(async (w) => {
        const project = window.__store.getState().project, want = 'webm';
        if (w === 'making') return window.__moments(await (await import('/src/film/film.ts')).makeFilm({ history: [project], seconds: 20, format: want }), 12);
        if (w === 'candle') return window.__moments(await (await import('/src/candle/film.ts')).flameFilm(project, { want }), 6);
        if (w === 'box') return window.__moments(await (await import('/src/musicbox/film.ts')).makeMusicBox({ project, sound: false, format: want }), 9);
        if (w === 'sing') {
          const [{ makePuppetFilm }, { defaultSettings }] = await Promise.all([import('/src/puppet/film.ts'), import('/src/puppet/model.ts')]);
          const l = project.layers.find((x) => x.kind === 'image'), face = { left: [0.35, 0.6], right: [0.65, 0.6], chin: [0.5, 0.8], eyeA: [0.4, 0.35], eyeB: [0.6, 0.35] };
          return window.__moments(await makePuppetFilm({ project, settings: defaultSettings(l.id, face), sound: false, format: want }), 6);
        }
        const [{ prepare, storyMaps }, { oldPicture }, { STORIES }] = await Promise.all([import('/src/timemachine/maps.ts'), import('/src/timemachine/output.ts'), import('/src/timemachine/model.ts')]);
        const p = await prepare(project), ids = Object.keys(STORIES).slice(0, 4), sheet = new OffscreenCanvas(ids.length * 480, 670), g = sheet.getContext('2d');
        for (const [i, id] of ids.entries()) {
          const img = await createImageBitmap(await oldPicture(p, await storyMaps(p, id), 30)), k = Math.min(480 / img.width, 670 / img.height);
          g.drawImage(img, i * 480, 0, img.width * k, img.height * k);
        }
        p.dispose();
        return window.__b64(await sheet.convertToBlob({ type: 'image/png' }));
      }, w);
      save(`${w}.png`, png);
    } catch (e) {
      log(`${w} FAILED: ${String(e.message).slice(0, 400)}`);
      process.exitCode = 1;
    }
  }
  if (errors.length) log('errors:', JSON.stringify(errors).slice(0, 600));
});
