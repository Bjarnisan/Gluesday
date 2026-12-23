#!/usr/bin/env node
/**
 * "Your pet sings", the envelope and the moving card inside the real Save or send dialog (headless Edge, a fake microphone
 * that barks): what was changed while recording is kept, one recorder at a time, no song after the dialog is closed, a lost
 * picture says so, and a file finished after closing leaves no object URL behind and is not downloaded.
 *
 *   node tests/ui/send-dialogs.mjs --out <dir> [--base http://localhost:5173] [--only sings1,sings2,song,lost,envelope,moving]
 *
 * Run it from app/. Needs the Vite dev server. Exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const OUT = String(flag('out') || '');
if (!OUT) throw new Error('--out <dir> is needed');
mkdirSync(OUT, { recursive: true });
const ONLY = flag('only') ? String(flag('only')).split(',') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
const check = (name, cond, detail) => {
  if (cond) console.log(`  PASS ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name}${detail === undefined ? '' : `\n       ${JSON.stringify(detail).slice(0, 500)}`}`);
  }
};

/** A microphone that barks: three short harmonic bursts a second, 16-bit mono WAV, looped by the browser. */
function barkWav() {
  const sr = 48000, n = sr * 3, pcm = new Int16Array(n);
  for (let b = 0; b < 3; b++) {
    const at = Math.round((0.25 + b) * sr), len = Math.round(0.3 * sr), f0 = 420 + 60 * b;
    for (let i = 0; i < len; i++) {
      const t = i / sr, env = Math.min(1, i / 300) * Math.exp(-t * 9);
      let v = 0;
      for (let h = 1; h <= 5; h++) v += Math.sin(2 * Math.PI * f0 * h * t) / h;
      pcm[at + i] = Math.round(12000 * env * v);
    }
  }
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  Buffer.from(pcm.buffer).copy(buf, 44);
  const file = resolve(OUT, 'barks.wav');
  writeFileSync(file, buf);
  return file;
}

// what the page makes and lets go of: object URLs (with who made them), downloads, sounds started, microphones
const INSTRUMENT = () => {
  const t = (window.__t = { urls: new Map(), downloads: [], starts: [], streams: [], recorders: 0 });
  const make = URL.createObjectURL, drop = URL.revokeObjectURL;
  URL.createObjectURL = (b) => {
    const u = make.call(URL, b);
    t.urls.set(u, { at: performance.now(), by: String(new Error().stack) });
    return u;
  };
  URL.revokeObjectURL = (u) => {
    t.urls.delete(u);
    drop.call(URL, u);
  };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) t.downloads.push(performance.now());
    return click.call(this);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    t.starts.push(performance.now());
    return start.apply(this, a);
  };
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => {
    const s = await gum(c);
    t.streams.push(s);
    return s;
  };
  const MR = window.MediaRecorder;
  window.MediaRecorder = class extends MR {
    constructor(...a) {
      super(...a);
      t.recorders++;
    }
  };
};

const wav = barkWav();
const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required'],
});

/** A fresh page with the demo card and the Save or send dialog open at Send to someone. */
async function opened(prepare) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, permissions: ['microphone'] });
  await ctx.routeWebSocket(new RegExp(`:${new URL(BASE).port}`), () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"blocked"}' }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()));
  await ctx.addInitScript(INSTRUMENT);
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/?demo=1`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => !!window.__store && !!window.__projectIO?.engine, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__store.getState().project.layers.some((l) => l.kind === 'image'), null, { timeout: 180000 });
  await page.evaluate(() => window.__projectIO.engine.whenIdle());
  if (prepare) await prepare(page);
  await page.evaluate(() => window.__store.getState().openDialog('export'));
  const dialog = page.locator('.pk-dialog[aria-label="Save or send"]');
  await dialog.getByRole('button', { name: /^Send to someone/ }).click();
  return { ctx, page, dialog, errors };
}
const pick = (dialog, what) => dialog.getByRole('radiogroup', { name: 'What to send' }).getByText(what, { exact: true }).click();
const close = async (page) => {
  await page.keyboard.press('Escape');
  await page.locator('.pk-dialog[aria-label="Save or send"]').waitFor({ state: 'detached', timeout: 10000 });
  return page.evaluate(() => performance.now());
};
/** Object URLs made by `who` (a source file name in the stack) and never revoked; downloads and sounds after `t`. */
const after = (page, who, t) =>
  page.evaluate(
    ({ who, t }) => ({
      leaked: [...window.__t.urls.values()].filter((u) => u.by.includes(who)).length,
      downloads: window.__t.downloads.filter((d) => d > t).length,
      starts: window.__t.starts.filter((s) => s > t).length,
    }),
    { who, t },
  );
const run = async (name, fn) => {
  if (ONLY && !ONLY.includes(name)) return;
  console.log(`- ${name}`);
  try {
    await fn();
  } catch (e) {
    check(`${name}: ran to the end`, false, String(e?.message ?? e).split('\n')[0]);
  }
};
const sings = async (o) => {
  await pick(o.dialog, 'Your pet sings');
  await o.dialog.getByRole('button', { name: 'Record my pet' }).waitFor();
};

try {
  await run('sings1', async () => {
    const o = await opened();
    await sings(o);
    await o.dialog.getByRole('button', { name: 'Record my pet' }).click();
    await o.dialog.getByRole('button', { name: 'Stop recording' }).waitFor();
    // while it records: another song, the paper eyes the other way
    const song = o.dialog.getByRole('radiogroup', { name: 'Song' }).getByRole('radio');
    const tunes = await song.count();
    let target = -1;
    for (let i = 0; i < tunes && target < 0; i++) if ((await song.nth(i).getAttribute('aria-checked')) !== 'true') target = i;
    await song.nth(target).click();
    const eyesBefore = await o.page.evaluate(() => window.__store.getState().project.puppet?.eyes);
    await o.dialog.getByText('Paper eyes', { exact: true }).click();
    const wanted = await o.page.evaluate(() => ({ tune: window.__store.getState().project.puppet?.tune, eyes: window.__store.getState().project.puppet?.eyes }));
    await sleep(3500);
    await o.dialog.getByRole('button', { name: 'Stop recording' }).click();
    await o.dialog.getByText(/^(Found \d+ sound|No single bark)/).waitFor({ timeout: 60000 });
    const now = await o.page.evaluate(() => window.__store.getState().project.puppet);
    check('the recording found barks (else this case shows nothing)', now?.voice === 'mine', now?.voice);
    check('a song chosen while recording is kept', now?.tune === wanted.tune, { now: now?.tune, wanted: wanted.tune });
    check('paper eyes changed while recording stay changed', now?.eyes === wanted.eyes && wanted.eyes !== eyesBefore, { now: now?.eyes, wanted: wanted.eyes, before: eyesBefore });
    check('no page errors', o.errors.length === 0, o.errors);
    await o.ctx.close();
  });

  await run('sings2', async () => {
    const o = await opened();
    await sings(o);
    // two clicks in one go, before the first has its microphone
    await o.dialog.getByRole('button', { name: 'Record my pet' }).evaluate((b) => {
      b.click();
      b.click();
    });
    await o.dialog.getByRole('button', { name: 'Stop recording' }).waitFor();
    await sleep(1500);
    await o.dialog.getByRole('button', { name: 'Stop recording' }).click();
    await sleep(2500);
    const s = await o.page.evaluate(() => ({ recorders: window.__t.recorders, asked: window.__t.streams.length, live: window.__t.streams.flatMap((m) => m.getTracks()).filter((t) => t.readyState === 'live').length }));
    check('a double click makes one recorder', s.recorders === 1, s);
    check('after Stop the microphone is off', s.live === 0, s);
    await o.ctx.close();
  });

  await run('song', async () => {
    // (the recordings on a slow line: the song is still being put together when the dialog closes)
    const o = await opened((page) => page.context().route(/\/sounds\/.*\.wav$/, async (r) => (await sleep(1500), r.continue())));
    await sings(o);
    await o.dialog.getByRole('radiogroup', { name: 'Voice' }).getByText('Dog', { exact: true }).click();
    await o.dialog.getByRole('button', { name: 'Hear the song' }).click();
    const t = await close(o.page);
    await sleep(8000);
    const a = await after(o.page, '', t);
    check('no song starts after the dialog is closed', a.starts === 0, a);
    await o.ctx.close();
  });

  await run('lost', async () => {
    const o = await opened((page) =>
      page.evaluate(() =>
        window.__store.getState().updateProject((d) => {
          const tree = d.layers.find((l) => l.kind === 'image');
          // listed in the card, but its picture is not in the store (as after a lost or damaged file)
          const copy = (o) => JSON.parse(JSON.stringify(o)); // (a draft cannot be structuredCloned)
          d.assets.a_lost = { ...copy(d.assets[tree.sourceAssetId]), id: 'a_lost' };
          d.layers.push({ ...copy(tree), id: 'l_lost', name: 'Lost picture', sourceAssetId: 'a_lost', maskAssetId: null });
        }, { label: 'A picture whose file is gone' }),
      ),
    );
    await pick(o.dialog, 'Your pet sings');
    await o.dialog.getByRole('radiogroup', { name: 'Which picture sings?' }).getByText('Lost picture', { exact: true }).click();
    await sleep(5000);
    const said = await o.dialog.locator('.film-send').innerText();
    check('a picture that cannot be read says so, and how to go on', /This picture could not be found\. Choose another one\./.test(said), said.slice(0, 300));
    check('it does not wait for ever', !/Looking at the picture/.test(said));
    await o.ctx.close();
  });

  await run('envelope', async () => {
    const o = await opened();
    await pick(o.dialog, 'In an envelope they tear open');
    await o.dialog.getByRole('button', { name: 'Save the envelope' }).click();
    const t = await close(o.page);
    await sleep(15000);
    const a = await after(o.page, 'SendEnvelope', t);
    check('envelope: closed while saving, nothing downloads afterwards', a.downloads === 0, a);
    check('envelope: no object URL is left behind', a.leaked === 0, a);
    // the preview: a name typed, closed before it is drawn
    const p = await opened();
    await pick(p.dialog, 'In an envelope they tear open');
    await p.dialog.getByRole('textbox').fill('Grandma');
    await close(p.page);
    await sleep(10000);
    const b = await after(p.page, 'SendEnvelope', 0);
    check('envelope: a preview finished after closing leaves no object URL', b.leaked === 0, b);
    await o.ctx.close();
    await p.ctx.close();
  });

  await run('moving', async () => {
    const o = await opened(async (page) => {
      await page.evaluate(async () => {
        const { addMechanism } = await import('/src/mech/actions.ts');
        if (!(await addMechanism('flap', { ignorePick: true }))) throw new Error('no mechanism');
        await window.__projectIO.engine.whenIdle();
      });
    });
    await pick(o.dialog, 'A card they can move');
    await o.dialog.getByRole('button', { name: 'Save the moving card' }).click();
    const t = await close(o.page);
    await sleep(15000);
    const a = await after(o.page, 'SendMoving', t);
    check('moving card: closed while saving, nothing downloads afterwards', a.downloads === 0, a);
    check('moving card: no object URL is left behind', a.leaked === 0, a);
    await o.ctx.close();
  });
} finally {
  await browser.close();
}
console.log(failures ? `${failures} FAIL` : 'all PASS');
process.exit(failures ? 1 : 0);
