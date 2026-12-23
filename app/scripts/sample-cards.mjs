#!/usr/bin/env node
/**
 * Saves the sample cards of a release: src/project/__tests__/samples/<version>-<name>.gluesday. Cards people saved with that
 * release must open in every later one, whole; samples.test.ts opens all of them. Run it once per release, and never change or
 * remove the samples of an earlier one.
 *
 *   node scripts/sample-cards.mjs <version> [--base http://localhost:5173]     (needs the Vite dev server)
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const version = args[0];
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error('say which version, such as 1.0.0');
const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'http://localhost:5173';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'project', '__tests__', 'samples');
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.setDefaultTimeout(120000);
page.on('pageerror', (e) => console.log(`page error: ${e.message}`));
await page.goto(`${base}/?demo=1&groups=1&ids=fixed&level=all`);
await page.waitForFunction(() => !!document.querySelector('canvas.viewport-canvas'));
await page.waitForTimeout(6000);

const save = async (name) => {
  const file = join(dir, `${version}-${name}.gluesday`);
  if (existsSync(file)) throw new Error(`${file} is there already`);
  const { b64, missing } = await page.evaluate(async () => {
    const { useStore } = await import('/src/state/store.ts');
    const { buildProjectZip } = await import('/src/project/io.ts');
    const r = await buildProjectZip(useStore.getState().project, { thumbnail: true, history: true });
    let s = '';
    for (let i = 0; i < r.bytes.length; i += 0x8000) s += String.fromCharCode(...r.bytes.subarray(i, i + 0x8000));
    return { b64: btoa(s), missing: r.missing };
  });
  if (missing.length) throw new Error(`${name}: pictures missing: ${missing}`);
  writeFileSync(file, Buffer.from(b64, 'base64'));
  console.log(`${name}: ${Math.round(Buffer.from(b64, 'base64').length / 1024)} KB`);
};

// 1. the demo card: photos cut out, a group, tape, letters, glue, and steps to undo
await page.evaluate(async () => {
  const { useStore } = await import('/src/state/store.ts');
  const st = useStore.getState();
  const first = st.project.layers[0].id;
  st.updateLayer(first, (l) => void (l.transform.x += 40), { label: 'Move' });
  st.updateLayer(first, (l) => void (l.transform.rotation += 0.2), { label: 'Turn' });
});
await save('demo');

// 2. the same card with burnt edges, crumpled, folded, with words inside
await page.evaluate(async () => {
  const { useStore } = await import('/src/state/store.ts');
  await (await import('/src/burn/actions.ts')).burnTheEdges();
  await (await import('/src/crumple/actions.ts')).crumpleCard();
  const { foldCard, switchPage } = await import('/src/model/pages.ts');
  const { createTextLayer } = await import('/src/model/factory.ts');
  const { encodeSpill, emptySpill } = await import('/src/model/spill.ts');
  const st = useStore.getState();
  let p = switchPage(foldCard(structuredClone(st.project), 'side'), 'inside-right');
  const words = createTextLayer(p, 'With love from us all');
  p = switchPage({ ...p, layers: [...p.layers, words] }, 'front');
  const stain = emptySpill(200, 200, 12, 30, 24);
  for (let i = 0; i < 30 * 24; i++) stain.bytes[i] = Math.max(0, 120 - 9 * Math.hypot((i % 30) - 15, Math.floor(i / 30) - 12));
  p.spill = encodeSpill(stain);
  st.setProject(p, { resetHistory: true });
});
await page.waitForTimeout(4000);
await save('burnt-crumpled-folded');

// 3. one of every kind of thing a card can hold
await page.evaluate(async () => {
  const { useStore } = await import('/src/state/store.ts');
  const p = await (await import('/src/harness/scenes/everyKind.ts')).everyKind();
  // (glitter lies where it fell: its layer never has a place of its own on a real card)
  for (const l of p.layers) if (l.kind === 'glitter') Object.assign(l.transform, { x: 0, y: 0 });
  useStore.getState().setProject(p, { resetHistory: true });
});
await page.waitForTimeout(4000);
await save('every-kind');
await browser.close();
