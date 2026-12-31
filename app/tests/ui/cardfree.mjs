#!/usr/bin/env node
/**
 * Nothing lies over the card while one works on it: the options of the glue brush and the note about a tear have their place in the right
 * panel, in the small window too. Where the panel folds away they lie over the card, and the note is short.
 *
 *   node tests/ui/cardfree.mjs [--base http://localhost:5173] [--chrome <path to a Chromium>] [--shots <dir>]
 *
 * Run it from app/ with the Vite dev server running. Prints PASS or FAIL per check; the exit code is 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { join } from 'node:path';

const args = process.argv.slice(2), flag = (k) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : null);
const BASE = (flag('base') ?? 'http://localhost:5173').replace(/\/$/, ''), SHOTS = flag('shots');
const browser = await chromium.launch({ headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'], ...(flag('chrome') ? { executablePath: flag('chrome') } : { channel: 'msedge' }) });
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  (${detail})` : ''}`);
};
const page = await browser.newPage({ viewport: { width: 960, height: 700 } });
page.on('pageerror', (e) => check('no page error', false, e.message));
await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '{}' }));
await page.routeWebSocket(/.*/, () => undefined);
await page.goto(`${BASE}/?theme=kraft`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__store && window.__engine?.canDraw(), null, { timeout: 60000 });
/** The card on the screen, and what lies where. */
const look = (sel) => page.evaluate((s) => {
  const el = document.querySelector(s), v = document.querySelector('.viewport').getBoundingClientRect(), { zoom, panX, panY } = window.__store.getState().ui, c = window.__store.getState().project.canvas;
  if (!el) return null;
  const r = el.getBoundingClientRect(), card = [v.left + panX, v.top + panY, v.left + panX + c.widthPx * zoom, v.top + panY + c.heightPx * zoom].map(Math.round);
  const over = Math.max(0, Math.min(r.right, card[2], v.right) - Math.max(r.left, card[0], v.left)) * Math.max(0, Math.min(r.bottom, card[3], v.bottom) - Math.max(r.top, card[1], v.top));
  const at = document.elementFromPoint((r.left + r.right) / 2, r.top + 12);
  return { box: [r.left, r.top, r.right, r.bottom].map(Math.round), card, over: Math.round(over), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, seen: !!at && el.contains(at), cut: el.scrollWidth > el.clientWidth + 2 };
}, sel);
const fit = async () => {
  await page.evaluate(async () => (await import('/src/ui/viewport/viewActions.ts')).zoomToFit(18));
  await page.waitForTimeout(900);
};
const tear = () => page.evaluate(async () => {
  const [w, { createShapeLayer }] = await Promise.all([import('/src/ui/viewport/moveWords.ts'), import('/src/model/factory.ts')]);
  w.forgetTearNote();
  const s = window.__store.getState();
  s.updateProject((d) => {
    d.editMode = 'stuck';
    const l = createShapeLayer(d, 'star', '#e8b23a');
    l.look = { ...l.look, glue: { type: 'pva' }, cut: { skill: 0.3 } };
    d.layers = [l];
  }, { label: 'A star' });
  // (the star of the round before left its own marks when it went)
  window.__marks = window.__store.getState().project.peels?.length ?? 0;
  s.updateProject((d) => void (d.layers[0].transform.x += 90), { label: 'Move' });
  w.tellMoveCost(undefined, 'tear');
  return window.__store.getState().project.peels.length > window.__marks;
});
for (const [w, h] of [[960, 700], [1440, 900], [820, 640]]) {
  await page.setViewportSize({ width: w, height: h });
  await fit();
  await page.locator('.toolbar [aria-label^="Glue smear"]').click();
  await page.waitForTimeout(500);
  const g = await look('.rp-tool .pk-panel');
  check(`${w} x ${h}: the glue brush's options leave the card free`, !!g && g.over === 0 && g.inside && g.seen, JSON.stringify(g));
  check(`${w} x ${h}: all of them are there, and nothing beside the tools`, (await page.locator('.rp-tool [role=radio], .rp-tool input[type=range]').count()) >= 7 && !(await page.locator('.tb-flyout').count()));
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `glue-${w}.png`) });
  await page.keyboard.press('v');
  await page.waitForTimeout(300);
  check(`${w} x ${h}: they go with the tool`, !(await page.locator('.rp-tool .pk-panel').count()));
  check(`${w} x ${h}: the card tore`, await tear());
  await page.waitForTimeout(700);
  const n = await look('.rp-note .pp-toast');
  check(`${w} x ${h}: the note about a tear lies beside the card, whole`, !!n && n.over === 0 && n.inside && n.seen && !n.cut, JSON.stringify(n));
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `tear-${w}.png`) });
  await page.locator('.rp-note .pp-toast-action').click();
  await page.waitForTimeout(500);
  check(`${w} x ${h}: its Undo works and the note goes`, !(await page.locator('.pp-toast').count()) && (await page.evaluate(() => (window.__store.getState().project.peels?.length ?? 0) === window.__marks)));
}
await page.setViewportSize({ width: 700, height: 900 });
await fit();
await page.locator('.toolbar [aria-label^="Glue smear"]').click();
await page.waitForTimeout(500);
check('700 x 900 (the panel folds away): the options stand beside the tools', !!(await look('.tb-flyout .pk-panel'))?.seen);
await page.keyboard.press('v');
await tear();
await page.waitForTimeout(700);
check('700 x 900: the note is there to read', !!(await look('.pp-toasts .pp-toast'))?.seen);
await browser.close();
process.exitCode = failed ? 1 : 0;
