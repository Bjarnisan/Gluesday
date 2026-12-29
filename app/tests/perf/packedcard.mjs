#!/usr/bin/env node
/**
 * Writes a card from cards.mjs to a .gluesday file, for the scripts that take a --card (tests/perf/zoomdraws.mjs and others):
 *
 *   node tests/perf/packedcard.mjs --out packed.gluesday [--name packed] [--base http://localhost:5173]
 *
 * The packed card (cards.mjs): about 150 layers made with a fixed seed from the demo card, the sample photos and our own papers, the same
 * on every computer (the demo's own two photos get new picture ids each time; the pictures themselves are the same)
 *
 * Needs the Vite dev server (cards.mjs dresses the demo card with the app's own modules).
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { BASE, flag } from '../zoom/lib.mjs';
import { dressCard } from '../zoom/cards.mjs';

const out = String(flag('out', 'packed.gluesday')), name = String(flag('name', 'packed'));
const browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(600000);
  await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
  await page.goto(`${BASE}/?demo=1&ids=fixed`);
  await page.waitForFunction(() => window.__engine && window.__projectIO?.io && window.__store?.getState().project.layers.length >= 7);
  await dressCard(page, name);
  const r = await page.evaluate(async () => {
    // (a card of its own: the scripts that open it wait for another card than the demo they start with)
    const p = { ...window.__store.getState().project, id: 'p_packed_card' }, z = await window.__projectIO.io.buildProjectZip(p, { history: false });
    let b = '';
    for (let i = 0; i < z.bytes.length; i += 0x8000) b += String.fromCharCode(...z.bytes.subarray(i, i + 0x8000));
    return { b64: btoa(b), layers: p.layers.length, missing: z.missing };
  });
  if (r.missing.length) throw new Error(`pictures missing from the file: ${r.missing.join(', ')}`);
  writeFileSync(out, Buffer.from(r.b64, 'base64'));
  console.log(`${out}: ${r.layers} layers`);
} finally {
  await browser.close();
}
