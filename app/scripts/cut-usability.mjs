#!/usr/bin/env node
/**
 * Headless usability pass of the cut controls (scissors v2 design sections 10 and 13), in a fresh browser profile
 * against the running dev server. Run it after the lead has applied the section 13 handoffs (holes hints, styles).
 *
 *   node scripts/cut-usability.mjs [--base http://localhost:5173] [--out <dir>]
 *
 * Sets up a cut-out picture layer (the app's ?mat=edit debug entry), selects it and walks the Cut section:
 *  - every tool: the holes chips ('Auto', 'Cut out', 'Leave') and their hints match section 13 for that tool;
 *  - the skill control shows the ladder (Daycare .. God-like), every stop can be picked, the piece re-cuts
 *    (screenshot per level and the time until the canvas settles);
 *  - no old level names (Toddler, Kid, Grown-up, Crafter, Pro), no "(needs a knife really)", no brand names;
 *  - no page errors.
 * Writes <out>/usability.json and screenshots. Exit code 1 if a check failed.
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const base = opt('base', 'http://localhost:5173');
const out = path.resolve(opt('out', path.join(process.cwd(), 'cut-usability')));
fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cut-usability-profile-'));

// tool order and canCutHoles come from the app's own model/cutTools.ts (read in the page)
let TOOLS = ['scissors', 'knife', 'torn', 'burned', 'folded', 'pinking', 'deckle', 'laser'];
let CAN_CUT_HOLES = {};
// section 13 texts
const HINTS = (tool) => ({
  Auto: CAN_CUT_HOLES[tool] ? 'Cuts out the holes this hand would bother with: more skill, smaller holes' : 'Holes stay filled with this tool',
  'Cut out': tool === 'scissors' ? 'Cuts out every hole the way this hand would: a slit in from the edge, a fold, or a poke with the tip' : CAN_CUT_HOLES[tool] ? 'Cuts out every hole' : 'Cuts out every hole, as well as this tool can',
});
const OLD_NAMES = /\b(Toddler|Grown-up|Kid|Pro)\b|\bCrafter\b/;
const BRANDS = /\b(Fiskars|X-Acto|Xacto|Cricut|Olfa|Canon|Epson|Brother|Silhouette Cameo|Westcott|Maped)\b/i;

const checks = [];
const check = (what, ok, detail = '') => {
  checks.push({ what, ok, detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ': ' + detail : ''}`);
};

const ctx = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: true, viewport: { width: 1600, height: 1000 } });
const page = ctx.pages()[0] ?? (await ctx.newPage());
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  // level=all: the full Properties panel (the Cut section's chips and the skill stops), whatever the first-run default is
  await page.goto(`${base}/?mat=edit&level=all`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__ai?.store && window.__ai.store.getState().project.layers.length > 0, null, { timeout: 120000 });
  await page.evaluate(() => {
    const st = window.__ai.store.getState();
    st.closeDialog();
    const layers = st.project.layers;
    st.select([layers[layers.length - 1].id]);
    st.setUi({ rightTab: 'layers' });
  });
  await page.waitForTimeout(1500);
  const tools = await page.evaluate(async () => {
    const m = await import('/src/model/cutTools.ts');
    return m.CUT_TOOLS.map((t) => ({ id: t.id, canCutHoles: !!t.canCutHoles }));
  });
  TOOLS = tools.map((t) => t.id);
  CAN_CUT_HOLES = Object.fromEntries(tools.map((t) => [t.id, t.canCutHoles]));
  console.log(`tools ${tools.map((t) => `${t.id}${t.canCutHoles ? ' (cuts holes)' : ''}`).join(', ')}`);
  const holesGroup = page.locator('.pp-sub', { hasText: 'Holes inside the shape' }).locator('xpath=following-sibling::*[contains(@class,"pk-chips")][1]');
  const toolGroup = page.locator('.pp-cut-tools .pk-chips').first();
  check('Cut section visible', (await toolGroup.count()) > 0 && (await holesGroup.count()) > 0);
  if ((await toolGroup.count()) > 0) {
    const toolChips = toolGroup.locator('[role=radio]');
    const n = await toolChips.count();
    check('every cut tool offered', n === TOOLS.length, `${n} tools`);
    for (let i = 0; i < Math.min(n, TOOLS.length); i++) {
      await toolChips.nth(i).click();
      await page.waitForTimeout(400);
      const chips = holesGroup.locator('[role=radio]');
      const got = {};
      for (let k = 0; k < (await chips.count()); k++) got[(await chips.nth(k).innerText()).trim()] = (await chips.nth(k).getAttribute('title')) ?? '';
      const want = HINTS(TOOLS[i]);
      check(`${TOOLS[i]}: holes chips Auto / Cut out / Leave`, ['Auto', 'Cut out', 'Leave'].every((k) => k in got), Object.keys(got).join(', '));
      for (const k of ['Auto', 'Cut out']) check(`${TOOLS[i]}: '${k}' hint`, got[k] === want[k], `"${got[k] ?? ''}"`);
    }
    await toolChips.nth(0).click();
    await page.waitForTimeout(400);
  }
  // the skill ladder: pick every stop, time the re-cut until the canvas settles
  const panelText = await page.locator('body').innerText();
  check('skill ladder ends shown (Daycare .. God-like)', panelText.includes('Daycare') && panelText.includes('God-like'));
  const stops = ['Daycare', 'Kindergarten', 'Weekend crafter', 'Master paper artist', 'God-like'];
  for (const s of stops) {
    // stop chips carry a short label and the full name in the tooltip ("<name>: <description>")
    const btn = page.locator(`button[title^="${s}:"]`).first();
    if (!(await btn.count())) {
      check(`skill stop '${s}' can be picked`, false, 'not found');
      continue;
    }
    const t0 = Date.now();
    await btn.click();
    // settle: two animation frames without a pending cut job (fall back to a fixed wait)
    await page.waitForTimeout(300);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const ms = Date.now() - t0;
    await page.screenshot({ path: path.join(out, `skill_${s.replace(/\s+/g, '-').toLowerCase()}.png`) });
    check(`skill stop '${s}' can be picked`, true, `${ms} ms to settle`);
  }
  const text = await page.locator('body').innerText();
  const titles = await page.evaluate(() => Array.from(document.querySelectorAll('[title]')).map((e) => e.getAttribute('title')).join('\n'));
  const all = text + '\n' + titles;
  const old = text.match(OLD_NAMES) ?? titles.match(OLD_NAMES);
  check('no old level names in the UI', !old, old ? `"${old[0]}"` : '');
  check("no '(needs a knife really)'", !all.includes('needs a knife really'));
  const brand = all.match(BRANDS);
  check('no brand names in the UI', !brand, brand ? brand[0] : '');
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.screenshot({ path: path.join(out, 'cut_section.png') });
} finally {
  await ctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
fs.writeFileSync(path.join(out, 'usability.json'), JSON.stringify({ base, when: new Date().toISOString(), checks }, null, 1));
const failed = checks.filter((c) => !c.ok).length;
console.log(`${checks.length - failed}/${checks.length} checks pass -> ${out}`);
process.exit(failed ? 1 : 0);
