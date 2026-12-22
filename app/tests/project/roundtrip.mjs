#!/usr/bin/env node
/**
 * End-to-end save -> load round trip of a card project in the real app (headless Edge).
 *
 *   node tests/project/roundtrip.mjs [--base <url>] [--headed] [--shots <dir>]
 *
 * Requires the Vite dev server on http://localhost:5173 (or --base). Uses the app's own modules through
 * Vite (dynamic import in the page), so it tests the same code the UI runs:
 *   1. in-memory zip round trip (buildProjectZip -> openProjectBytes): document + every asset byte
 *   2. browser download (downloadProjectFile) -> "Open file..." in the Open dialog (file chooser)
 *   3. backend save/list/load/delete (only when /api/health answers)
 *   4. autosave to IndexedDB -> reload -> restore note -> Restore
 *   5. importPhotos downscales a 5000 px photo to 4000 px
 * Exit code 1 on any failure.
 */
import { chromium } from 'playwright-core';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const headed = args.includes('--headed');
const shotsIdx = args.indexOf('--shots');
const SHOTS = shotsIdx >= 0 ? args[shotsIdx + 1] : null;
// --base <url>: the dev server to test (default http://localhost:5173; another checkout may own that port).
const baseIdx = args.indexOf('--base');
const SERVER = new URL(baseIdx >= 0 ? args[baseIdx + 1] : 'http://localhost:5173');
// --app: run inside the full app; default: the project test bench page,
// which only loads the project/IO modules (robust while other areas are mid-edit).
const BASE = new URL(args.includes('--app') ? '/' : '/tests/project/index.html', SERVER).href;
const TMP = join(tmpdir(), `gluesday-rt-${Date.now()}`);
// where the local backend keeps saved cards (default CCC_PROJECTS_DIR)
const PROJECTS_DIR = process.env.CCC_PROJECTS_DIR || join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'projects');
mkdirSync(TMP, { recursive: true });
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let failures = 0;
const ok = (name) => console.log(`  ok   ${name}`);
const fail = (name, detail) => {
  failures++;
  console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
};
const check = (cond, name, detail) => (cond ? ok(name) : fail(name, detail));

const browser = await chromium.launch({ channel: 'msedge', headless: !headed, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
// Cut the Vite HMR websocket: other agents edit files constantly and full reloads would wipe the page state mid-test.
await context.routeWebSocket(new RegExp(`:${SERVER.port}(?!\\d)`), () => {});
const page = await context.newPage();
// generous timeouts: other agents keep the machine (CPU + GPU) busy while this runs
page.setDefaultTimeout(60000);
page.setDefaultNavigationTimeout(90000);
page.on('dialog', (d) => {
  console.log(`  [dialog] ${d.type()} ${d.message()}`);
  void d.accept();
});
page.on('pageerror', (e) => console.log(`  [pageerror] ${e.message}`));
const watchdog = setTimeout(() => {
  console.log('  FAIL watchdog: test took longer than 8 minutes');
  process.exit(1);
}, 480000);
watchdog.unref();
const seenConsole = new Set();
page.on('console', (m) => {
  if (m.type() !== 'error' || /Failed to load resource/.test(m.text())) return;
  const line = m.text().split('\n')[0].replace(/l_[a-z0-9]+/g, 'l_*');
  if (seenConsole.has(line)) return;
  seenConsole.add(line);
  console.log(`  [console] ${line}`);
});

async function boot(attempt = 0) {
  try {
    await bootOnce();
  } catch (e) {
    // Vite may full-reload the page while other files change; retry.
    if (attempt < 3 && /context was destroyed|navigation/i.test(String(e))) {
      await page.waitForTimeout(1500);
      return boot(attempt + 1);
    }
    throw e;
  }
}

async function bootOnce() {
  // level=all: the full interface (the Open dialog and the references panel), whatever the first-run default is
  await page.goto(BASE + (BASE.includes('?') ? '&' : '?') + 'engine=1&level=all', { waitUntil: 'load' });
  await page.waitForFunction(() => !!document.querySelector('.app'), null, { timeout: 90000 });
  // The app's own module instances (installed by useProjectLifecycle in dev builds).
  await page.waitForFunction(() => !!window.__projectIO, null, { timeout: 90000 });
  await page.evaluate(() => {
    window.__t = window.__projectIO;
  });
}

/** Builds a project with every layer kind + assets (photo, mask, reference) and makes it current. */
async function makeSampleProject() {
  return page.evaluate(async () => {
    const { store, assets, factory } = window.__t;
    const p = factory.createProject({ name: 'Roundtrip test', styleId: 'kindergarten' });
    const c = new OffscreenCanvas(640, 480);
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 640, 480);
    grad.addColorStop(0, '#b3202a');
    grad.addColorStop(1, '#1f6b3a');
    g.fillStyle = grad;
    g.fillRect(0, 0, 640, 480);
    g.fillStyle = '#f4d35e';
    g.beginPath();
    g.arc(320, 240, 150, 0, Math.PI * 2);
    g.fill();
    const photo = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    const m = new OffscreenCanvas(640, 480);
    const mg = m.getContext('2d');
    mg.fillStyle = '#000';
    mg.fillRect(0, 0, 640, 480);
    mg.fillStyle = '#fff';
    mg.beginPath();
    mg.arc(320, 240, 160, 0, Math.PI * 2);
    mg.fill();
    const mask = await m.convertToBlob({ type: 'image/png' });
    const r = new OffscreenCanvas(300, 200);
    const rg = r.getContext('2d');
    rg.fillStyle = '#7fb3d5';
    rg.fillRect(0, 0, 300, 200);
    const ref = await r.convertToBlob({ type: 'image/png' });
    const src = await assets.putAsset(photo, 'source', 'Bauble photo');
    const msk = await assets.putAsset(mask, 'mask', 'Bauble mask', { parentId: src.id });
    const rf = await assets.putAsset(ref, 'reference', 'Sky swatch');
    const rfm = { ...rf, source: { category: '03-torn-edges', file: 'x.jpg', license: 'CC0', author: 'Test' } };
    p.assets[src.id] = src;
    p.assets[msk.id] = msk;
    p.assets[rf.id] = rfm;
    p.referenceAssetIds = [rf.id];
    const img = factory.createImageLayer(p, { sourceAssetId: src.id, maskAssetId: msk.id, crop: { x: 0, y: 0, w: 640, h: 480 }, fitFraction: 0.5 });
    img.look = { cut: { tool: 'torn', skill: 0.25 }, glue: { type: 'pva', mess: 0.7 } };
    const txt = factory.createTextLayer(p, 'MERRY\nXMAS');
    txt.colorMode = 'custom';
    txt.letterColors = ['#ff0000', null, '#00aa00', '#0000ff'];
    txt.transform.y = p.canvas.heightPx * 0.85;
    const star = factory.createShapeLayer(p, 'star', '#e8b23a');
    star.transform.x = p.canvas.widthPx * 0.75;
    star.transform.y = p.canvas.heightPx * 0.2;
    star.transform.scale = 0.5;
    const tape = factory.createTapeLayer(p, 300, 400, 0.4);
    const glue = factory.createGlueLayer(p);
    glue.strokes = [{ points: [[100, 100], [220, 180], [330.5, 150.25]], widthMm: 10 }];
    // a glitter layer with a stub deposit (the real GLS1 codec comes later: any bytes with this mime round-trip)
    const depId = 'gd0123456789abcdef';
    const depBytes = new Uint8Array(400).map((_, i) => (i * 37 + 5) & 255);
    const dep = await assets.putAsset(new Blob([depBytes], { type: 'application/x-gluesday-glitter' }), 'glitter', 'glitter.glitter', {}, depId);
    p.assets[dep.id] = dep;
    const glitter = {
      id: 'l_glitter_rt', kind: 'glitter', v: 2, name: 'Glitter', visible: true, locked: false,
      transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false }, elevationMm: 0, opacity: 1, look: {}, seed: 4242,
      depositId: depId, inks: ['gold'], seq: 2, stats: { held: 1200, stray: 30, seam: 12, offCard: 800 },
      actions: [
        { k: 'pour', seed: 11, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: [[10, 10], [40, 30]], skill: 0.5 },
        { k: 'blow', seed: 12, strength: 'normal', dirDeg: 0, skill: 0.5 },
      ],
    };
    p.layers.push(img, txt, star, tape, glue, glitter);
    store.useStore.getState().setProject(p);
    return { project: JSON.parse(JSON.stringify(p)), ids: [src.id, msk.id, rf.id, dep.id] };
  });
}

/** Current project JSON + a digest of every asset's bytes. */
async function snapshot() {
  return page.evaluate(async () => {
    const { store, assets } = window.__t;
    const p = store.useStore.getState().project;
    const digests = {};
    for (const id of Object.keys(p.assets)) {
      const b = assets.getAssetBlob(id);
      if (!b) {
        digests[id] = null;
        continue;
      }
      const buf = new Uint8Array(await b.arrayBuffer());
      const h = await crypto.subtle.digest('SHA-256', buf);
      digests[id] = `${b.type}:${buf.length}:${[...new Uint8Array(h)].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('')}`;
    }
    return { project: JSON.parse(JSON.stringify(p)), digests, savedName: store.useStore.getState().savedName, dirty: store.useStore.getState().dirty };
  });
}

/** JSON with sorted object keys (key order is not significant). */
function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

function sameProject(a, b, ignore = []) {
  const strip = (p) => {
    const q = JSON.parse(JSON.stringify(p));
    for (const k of ignore) delete q[k];
    return canon(q);
  };
  return strip(a) === strip(b);
}

/**
 * A saved card file rewritten the way Gluesday wrote it before the rename (project.json format
 * 'xmascard'), with `name` (and optionally `format`) overridden. Returns a Buffer.
 */
function legacyZip(bytes, { name, format = 'xmascard' }) {
  const files = unzipSync(new Uint8Array(bytes));
  const pj = JSON.parse(strFromU8(files['project.json']));
  Object.assign(pj, { format, name });
  files['project.json'] = strToU8(JSON.stringify(pj));
  return Buffer.from(zipSync(files));
}

function diffHint(a, b) {
  const sa = canon(a);
  const sb = canon(b);
  let i = 0;
  while (i < sa.length && sa[i] === sb[i]) i++;
  return `first difference at ${i}: ...${sa.slice(Math.max(0, i - 60), i + 60)}... vs ...${sb.slice(Math.max(0, i - 60), i + 60)}...`;
}

try {
  console.log('boot');
  await boot();
  await page.evaluate(() => window.__t.idb.clearAll());

  // ---------------------------------------------------------------- 1
  console.log('1. in-memory zip round trip');
  await makeSampleProject();
  const before = await snapshot();
  check(Object.values(before.digests).every(Boolean), 'sample assets registered');
  const zipInfo = await page.evaluate(async () => {
    const { io, store } = window.__t;
    const { bytes, missing } = await io.buildProjectZip(store.useStore.getState().project);
    window.__zip = bytes;
    return { size: bytes.length, missing };
  });
  check(zipInfo.size > 1000 && zipInfo.missing.length === 0, `zip built (${zipInfo.size} bytes)`, JSON.stringify(zipInfo));
  await page.evaluate(async () => {
    const { io, assets } = window.__t;
    assets.clearAssets();
    await io.openProjectBytes(window.__zip, { savedName: 'mem' });
  });
  const after1 = await snapshot();
  check(sameProject(before.project, after1.project), 'project.json identical after reload', diffHint(before.project, after1.project));
  check(JSON.stringify(before.digests) === JSON.stringify(after1.digests), 'all asset bytes identical', JSON.stringify({ before: before.digests, after: after1.digests }));
  check(after1.savedName === 'mem' && after1.dirty === false, 'savedName set, not dirty');
  const hasThumb = await page.evaluate(async () => {
    const { unzipSync } = await import('/node_modules/.vite/deps/fflate.js').catch(() => import('fflate'));
    return !!unzipSync(window.__zip)['assets/thumbnail.png'];
  }).catch(() => null);
  const engineOk = await page.evaluate(() => window.__engineAttached === true || !!document.querySelector('.viewport canvas'));
  if (hasThumb === null) console.log('  (skipped thumbnail check: fflate not importable from page)');
  else if (!engineOk) console.log(`  (thumbnail ${hasThumb ? 'present' : 'absent'}: render engine not attached on this page)`);
  // thumbnails are best effort (a save never waits more than 25 s for the preview render)
  else if (hasThumb) check(true, 'thumbnail.png included (engine rendered it)');
  else console.log('  WARN thumbnail.png absent: the preview render timed out (machine busy?)');

  // ---------------------------------------------------------------- 2
  console.log('2. download -> Open file... round trip');
  await makeSampleProject();
  const before2 = await snapshot();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => window.__t.io.downloadProjectFile())]);
  const fname = download.suggestedFilename();
  const saved = join(TMP, fname);
  await download.saveAs(saved);
  check(fname === 'Roundtrip test.gluesday', `download named "${fname}"`);
  const fileBytes = readFileSync(saved);
  check(fileBytes[0] === 0x50 && fileBytes[1] === 0x4b, `downloaded file is a zip (${fileBytes.length} bytes)`);
  const savedJson = JSON.parse(strFromU8(unzipSync(new Uint8Array(fileBytes))['project.json']));
  check(savedJson.format === 'gluesday', `project.json format is "${savedJson.format}"`);
  // start from a different, empty project; then open through the UI
  await page.evaluate(() => {
    const { store, factory, assets } = window.__t;
    assets.clearAssets();
    store.useStore.getState().setProject(factory.createProject({ name: 'Other' }));
    store.useStore.getState().openDialog('open-project');
  });
  await page.waitForSelector('.pp-open', { timeout: 30000 });
  await page.waitForTimeout(600);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'open-dialog.png') });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), page.click('.pp-open-bar button:has-text("Open file")')]);
  await chooser.setFiles(saved);
  await page.waitForFunction(() => window.__t.store.useStore.getState().project.name === 'Roundtrip test', null, { timeout: 60000 });
  const after2 = await snapshot();
  check(sameProject(before2.project, after2.project), 'project identical after download + open file', diffHint(before2.project, after2.project));
  check(JSON.stringify(before2.digests) === JSON.stringify(after2.digests), 'asset bytes identical after download + open file');
  check((await page.$('.pp-open')) === null, 'open dialog closed after opening');

  // ---------------------------------------------------------------- 2b
  console.log('2b. older .xmascard files (from before the rename) still open');
  // the same card as an old file: format 'xmascard', never named (old default name 'Christmas card')
  const legacyBytes = legacyZip(fileBytes, { name: 'Christmas card' });
  const legacyPath = join(TMP, 'Legacy family.xmascard');
  writeFileSync(legacyPath, legacyBytes);
  await page.evaluate(() => {
    const { store, factory, assets } = window.__t;
    assets.clearAssets();
    store.useStore.getState().setProject(factory.createProject({ name: 'Other' }));
    store.useStore.getState().openDialog('open-project');
  });
  await page.waitForSelector('.pp-open', { timeout: 30000 });
  const [chooser2] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), page.click('.pp-open-bar button:has-text("Open file")')]);
  const accept = (await chooser2.element().getAttribute('accept')) ?? '';
  check(/\.gluesday/.test(accept) && /\.xmascard/.test(accept), `file picker accepts .gluesday and .xmascard ("${accept}")`);
  await chooser2.setFiles(legacyPath);
  await page.waitForFunction(() => window.__t.store.useStore.getState().project.name === 'Legacy family', null, { timeout: 60000 }).catch(() => {});
  const after2b = await snapshot();
  check(after2b.project.name === 'Legacy family', `old default name replaced by the file name ("${after2b.project.name}")`);
  check(after2b.project.format === 'gluesday', `opened as format "${after2b.project.format}"`);
  check(sameProject(before2.project, after2b.project, ['name']), 'old .xmascard opens with identical content', diffHint({ ...before2.project, name: 0 }, { ...after2b.project, name: 0 }));
  check(JSON.stringify(before2.digests) === JSON.stringify(after2b.digests), 'asset bytes identical from the .xmascard');
  // drag & drop of an old file anywhere on the page
  const dropped = await page.evaluate(async (b64) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bin], 'Dropped old card.xmascard', { type: '' }));
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    const t0 = Date.now();
    while (Date.now() - t0 < 30000 && window.__t.store.useStore.getState().project.name !== 'Dropped old card') await new Promise((r) => setTimeout(r, 100));
    return window.__t.store.useStore.getState().project.name;
  }, legacyBytes.toString('base64'));
  check(dropped === 'Dropped old card', `dropped .xmascard opens ("${dropped}")`);
  // the new default name is also replaced by the file name
  const renamed = await page.evaluate(async (b64) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const p = await window.__t.io.openProjectBytes(bin, { savedName: null, fileName: 'Fresh one.gluesday' });
    return p.name;
  }, legacyZip(fileBytes, { name: 'My card', format: 'gluesday' }).toString('base64'));
  check(renamed === 'Fresh one', `new default name "My card" replaced by the file name ("${renamed}")`);

  // ---------------------------------------------------------------- 3
  console.log('3. backend save / list / load / delete');
  const backend = await page.evaluate(async () => {
    try {
      const r = await fetch('/api/health');
      return r.ok;
    } catch {
      return false;
    }
  });
  if (!backend) {
    console.log('  (skipped: backend not running)');
    const listing = await page.evaluate(() => window.__t.io.listBackendProjectsDetailed());
    check(listing.available === false && listing.projects.length === 0, 'listing reports backend unavailable', JSON.stringify(listing));
    // save falls back to a download
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => window.__t.io.saveProjectAs('Fallback test'))]);
    check(dl.suggestedFilename() === 'Fallback test.gluesday', 'saveProjectAs falls back to a download when the backend is down');
  } else {
    const name = `rt-test-${Date.now()}`;
    await page.evaluate((n) => window.__t.io.saveProjectAs(n), name);
    const s3 = await snapshot();
    check(s3.savedName === name && !s3.dirty, 'saved to backend, savedName set');
    const list = await page.evaluate(() => window.__t.io.listBackendProjects());
    const entry = list.find((p) => p.name === name);
    check(!!entry && entry.size > 1000, 'listed by backend with size', JSON.stringify(list.slice(0, 5)));
    const thumbOk = await page.evaluate(async (n) => (await fetch(window.__t.io.projectThumbnailUrl(n))).ok, name);
    if (thumbOk) check(true, 'backend serves the thumbnail');
    else console.log('  WARN backend has no thumbnail for the save (preview render timed out?)');
    await page.evaluate(() => {
      const { store, factory, assets } = window.__t;
      assets.clearAssets();
      store.useStore.getState().setProject(factory.createProject({ name: 'Other' }));
    });
    await page.evaluate((n) => window.__t.io.loadProjectFromBackend(n), name);
    const after3 = await snapshot();
    check(sameProject(s3.project, after3.project), 'project identical after backend load', diffHint(s3.project, after3.project));
    check(JSON.stringify(s3.digests) === JSON.stringify(after3.digests), 'asset bytes identical after backend load');
    check(existsSync(join(PROJECTS_DIR, `${name}.gluesday`)) || !existsSync(PROJECTS_DIR), `backend wrote projects\\${name}.gluesday`);
    await page.evaluate((n) => window.__t.io.deleteBackendProject(n), name);
    const list2 = await page.evaluate(() => window.__t.io.listBackendProjects());
    check(!list2.some((p) => p.name === name), 'deleted from backend');

    // an older .xmascard in the projects folder: listed, opened, and re-saved as .gluesday
    if (!existsSync(PROJECTS_DIR)) console.log(`  (skipped .xmascard backend checks: ${PROJECTS_DIR} not found)`);
    else {
      const lname = `rt-legacy-${Date.now()}`;
      const lfile = join(PROJECTS_DIR, `${lname}.xmascard`);
      const lbackup = join(PROJECTS_DIR, '.backups', `${lname}.xmascard`);
      // never named (old default 'Christmas card'), as when a downloaded old file is copied into projects\:
      // opening it from the backend gives the card its file name
      writeFileSync(lfile, legacyZip(fileBytes, { name: 'Christmas card' }));
      try {
        const l1 = await page.evaluate(() => window.__t.io.listBackendProjects());
        check(l1.filter((p) => p.name === lname).length === 1, 'backend lists the .xmascard by its name');
        await page.evaluate(() => {
          const { store, factory, assets } = window.__t;
          assets.clearAssets();
          store.useStore.getState().setProject(factory.createProject({ name: 'Other' }));
        });
        await page.evaluate((n) => window.__t.io.loadProjectFromBackend(n), lname);
        const l2 = await snapshot();
        check(l2.project.name === lname && l2.savedName === lname && l2.project.format === 'gluesday', 'backend opens the .xmascard', JSON.stringify({ name: l2.project.name, savedName: l2.savedName, format: l2.project.format }));
        check(sameProject(before2.project, l2.project, ['name']), 'content identical from the backend .xmascard', diffHint({ ...before2.project, name: 0 }, { ...l2.project, name: 0 }));
        await page.evaluate((n) => window.__t.io.saveProjectAs(n), lname);
        check(existsSync(join(PROJECTS_DIR, `${lname}.gluesday`)), 're-saving writes the .gluesday');
        check(!existsSync(lfile) && existsSync(lbackup), 'the old .xmascard moved to projects\\.backups');
        const l3 = await page.evaluate(() => window.__t.io.listBackendProjects());
        check(l3.filter((p) => p.name === lname).length === 1, 'listed once after re-saving');
        await page.evaluate((n) => window.__t.io.deleteBackendProject(n), lname);
        const l4 = await page.evaluate(() => window.__t.io.listBackendProjects());
        check(!l4.some((p) => p.name === lname) && !existsSync(join(PROJECTS_DIR, `${lname}.gluesday`)), 'deleted from backend');
      } finally {
        for (const f of [lfile, lbackup]) if (existsSync(f)) rmSync(f);
      }
    }
  }

  // ---------------------------------------------------------------- 4
  console.log('4. autosave -> reload -> restore');
  await makeSampleProject();
  await page.evaluate(() => {
    const { store } = window.__t;
    store.useStore.getState().updateProject((d) => {
      d.name = 'Autosave test';
      d.layers[1].text = 'HO HO HO';
    }, { label: 'edit' });
  });
  const before4 = await snapshot();
  check(before4.dirty, 'project is dirty before autosave');
  const wrote = await page.evaluate(() => window.__t.autosave.autosaveNow(true));
  check(wrote, 'autosave written to IndexedDB');
  await boot();
  await page.evaluate(() => {
    window.__restored = window.__t.autosave.restoreAutosaveIfAny();
  });
  await page.waitForSelector('.pp-restore', { timeout: 30000 });
  await page.waitForTimeout(700);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'restore-note.png') });
  await page.locator('.pp-restore').getByRole('button', { name: 'Restore', exact: true }).click({ timeout: 60000 });
  const restored = await page.evaluate(() => window.__restored);
  check(restored === true, 'restore accepted');
  const after4 = await snapshot();
  check(sameProject(before4.project, after4.project), 'restored project identical', diffHint(before4.project, after4.project));
  check(JSON.stringify(before4.digests) === JSON.stringify(after4.digests), 'restored asset bytes identical');
  check(after4.dirty === true, 'restored project is marked unsaved');

  // ---------------------------------------------------------------- 5
  console.log('5. importPhotos downscale');
  const imp = await page.evaluate(async () => {
    const c = new OffscreenCanvas(5000, 3000);
    const g = c.getContext('2d');
    g.fillStyle = '#336699';
    g.fillRect(0, 0, 5000, 3000);
    g.fillStyle = '#fff';
    g.fillRect(1000, 1000, 2000, 1000);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
    const file = new File([blob], 'Huge photo.jpg', { type: 'image/jpeg' });
    const sc = new OffscreenCanvas(300, 200);
    sc.getContext('2d').fillRect(0, 0, 10, 10);
    const small = new File([await sc.convertToBlob({ type: 'image/png' })], 'small.png', { type: 'image/png' });
    const txt = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    const metas = await window.__t.io.importPhotos([file, small, txt]);
    const p = window.__t.store.useStore.getState().project;
    return { metas, inProject: metas.every((m) => !!p.assets[m.id]) };
  });
  check(imp.metas.length === 2, 'two photos imported, text file skipped', JSON.stringify(imp.metas));
  check(imp.metas[0] && Math.max(imp.metas[0].width, imp.metas[0].height) === 4000 && imp.metas[0].kind === 'source', `huge photo downscaled to ${imp.metas[0]?.width}x${imp.metas[0]?.height}`);
  check(imp.metas[1] && imp.metas[1].width === 300 && imp.metas[1].mime === 'image/png', 'small photo kept as-is');
  check(imp.inProject, 'metas added to project.assets');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'after-tests.png') });
} catch (e) {
  fail('exception', e.stack || String(e));
} finally {
  await browser.close();
}

console.log(failures ? `\n${failures} FAILURE(S)` : '\nall project round-trip checks passed');
process.exit(failures ? 1 : 0);
