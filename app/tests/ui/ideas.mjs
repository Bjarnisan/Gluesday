#!/usr/bin/env node
/**
 * End-to-end checks of the Generate ideas in the real app (headless Edge), real clicks only (owner answer interface-ideas, UI-104).
 *
 *   node tests/ui/ideas.mjs [--headed] [--base http://localhost:5173]
 *
 * Run it from app/. Needs the Vite dev server on http://localhost:5173 and the demo card (?demo=1&ids=fixed). The date of the
 * page is fixed with the browser clock (December, then July) and the card style is chosen on the Style tab.
 *   I1  December: about a dozen ideas, all Christmas ones; a Victorian Scraps card leads with its own set and differs from Cut & Glue
 *   I2  July: no Christmas idea, summer ideas; the list differs from December
 *   I3  a click on an idea fills the "What should it make?" box with that idea; the ideas make no network request
 *   I4  the window adds no setting: the same controls as before (Ideas label, Style, Options), no season picker
 */
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const HEADED = !!flag('headed');
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const NOISE = /Failed to load resource|favicon|\[vite\]|WebGL|GPU stall|net::ERR|503|403/i;

let fails = 0;
let passes = 0;
const check = (g, name, cond, detail) => {
  if (cond) {
    passes++;
    console.log(`  PASS ${g} ${name}`);
  } else {
    fails++;
    console.log(`  FAIL ${g} ${name}${detail === undefined ? '' : `\n       ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}`}`);
  }
};
const frames = (page, n = 3) =>
  page.evaluate(
    (n) =>
      new Promise((r) => {
        let k = 0;
        const f = () => (++k >= n ? r() : requestAnimationFrame(f));
        requestAnimationFrame(f);
      }),
    n,
  );

const watchdog = setTimeout(() => {
  console.log('  FAIL watchdog: the run took longer than 8 minutes');
  process.exit(1);
}, 8 * 60 * 1000);
watchdog.unref();

const browser = await chromium.launch({ channel: 'msedge', headless: !HEADED, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
process.on('exit', () => void browser.close().catch(() => {}));

/** A fresh page whose clock stands at the given date; the HMR socket cut, AI and writes refused. */
async function openAt(iso) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.routeWebSocket(/:5173/, () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"blocked by the ideas e2e"}' }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 403, contentType: 'application/json', body: '{"detail":"blocked"}' })));
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.__errors = [];
  page.__requests = [];
  page.on('pageerror', (e) => page.__errors.push(`[pageerror] ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) page.__errors.push(`[console.error] ${m.text().slice(0, 300)}`);
  });
  page.on('request', (r) => page.__requests.push(r.url()));
  await page.clock.setFixedTime(new Date(iso));
  await page.goto(`${BASE}/?demo=1&ids=fixed`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.__store && window.__store.getState().project.name === 'Demo card' && !window.__store.getState().ui.busy, null, { timeout: 120000 });
  const later = await page.$('.pp-restore .pp-x');
  if (later) await later.click().catch(() => {});
  return { ctx, page };
}

async function chooseStyle(page, id) {
  await page.getByRole('tab', { name: /^Style/ }).click();
  await frames(page, 3);
  await page.locator(`.sp-card-${id}`).first().click();
  await frames(page, 6);
}

async function openGenerate(page) {
  await page.getByRole('tab', { name: /^Assets/ }).click();
  await frames(page, 3);
  await page.locator('button[title^="Make a picture with the local AI"]').first().click();
  await page.waitForSelector('.gen-picks .gen-pick');
  await frames(page, 3);
}

const picks = (page) => page.evaluate(() => [...document.querySelectorAll('.gen-picks .gen-pick')].map((b) => ({ label: b.textContent.trim(), title: b.getAttribute('title') ?? '' })));
const closeDialog = async (page) => {
  await page.keyboard.press('Escape');
  await frames(page, 3);
};

const CHRISTMAS = /christmas|santa|reindeer|gingerbread|snowman|holly|candy cane|wreath|stocking|sleigh|snowflake|candle|bells|mittens|nutcracker|polar bear|penguin|angel|robin|mistletoe|poinsettia|elf|cocoa|pine cone|teddy|train|rocking horse|fox|village|ornament|gift|star/i;

// ---------------------------------------------------------------------------------------------------------- December
const dec = await openAt('2026-12-15T12:00:00');
try {
  await chooseStyle(dec.page, 'cutglue');
  await openGenerate(dec.page);
  const plain = await picks(dec.page);
  check('I1', 'December, Cut & Glue: about a dozen ideas (12)', plain.length === 12, plain.length);
  check('I1', 'every one is a Christmas idea', plain.every((p) => CHRISTMAS.test(p.label) || CHRISTMAS.test(p.title)), plain.map((p) => p.label));
  const heading = await dec.page.locator('.gen-root .cm-label', { hasText: /^Ideas$/ }).count();
  check('I4', 'the "Ideas" label is there and nothing like a season picker was added', heading === 1 && (await dec.page.locator('.gen-left select, .gen-left [role=combobox]').count()) === 0);
  await closeDialog(dec.page);

  await chooseStyle(dec.page, 'victorian');
  await openGenerate(dec.page);
  const vic = await picks(dec.page);
  check('I1', 'December, Victorian Scraps: a dozen ideas', vic.length === 12, vic.length);
  check('I1', 'the Victorian list differs from the Cut & Glue list', JSON.stringify(vic.map((p) => p.label)) !== JSON.stringify(plain.map((p) => p.label)), { vic: vic.map((p) => p.label), plain: plain.map((p) => p.label) });
  check('I1', 'it leads with its own set: Angel, Robin and Holly are in it', ['Angel', 'Robin', 'Holly'].every((n) => vic.some((p) => p.label.endsWith(n))), vic.map((p) => p.label));
  // a real click on an idea fills the box
  await dec.page.locator('.gen-picks .gen-pick', { hasText: 'Angel' }).first().click();
  await frames(dec.page, 3);
  const box = await dec.page.locator('.gen-left textarea').first().inputValue();
  check('I3', 'a click on the Angel idea writes its words into the box', /angel/i.test(box) && /halo|wings/i.test(box), box);
  const active = await dec.page.locator('.gen-pick.is-active').count();
  check('I3', 'the clicked idea shows as picked', active === 1, active);
  const outside = dec.page.__requests.filter((u) => !(u.startsWith(`${BASE}/`) || /^(data|blob):/.test(u)) || /\/api\/.*(ideas|season|suggest)/i.test(u));
  check('I3', 'the ideas are offline: no request left the app, none to an ideas service', outside.length === 0, outside);
  await closeDialog(dec.page);
  check('I1', 'no page errors', dec.page.__errors.length === 0, dec.page.__errors);
  globalThis.__decPlain = plain.map((p) => p.label);
} finally {
  await dec.ctx.close();
}

// ---------------------------------------------------------------------------------------------------------- July
const jul = await openAt('2026-07-15T12:00:00');
try {
  await chooseStyle(jul.page, 'cutglue');
  await openGenerate(jul.page);
  const summer = await picks(jul.page);
  check('I2', 'July, Cut & Glue: a dozen ideas', summer.length === 12, summer.length);
  check('I2', 'none of them is a Christmas idea', summer.every((p) => !/santa|reindeer|christmas|gingerbread|snowman|holly|candy cane|wreath|stocking|sleigh|mistletoe|poinsettia|nutcracker/i.test(p.label + p.title)), summer.map((p) => p.label));
  check('I2', 'summer ideas lead (Sun, Ice lolly, Beach ball, Sandcastle, Seashell, Sailboat, Sunflower or Watermelon)', summer.filter((p) => /Sun$|lolly|Beach|Sandcastle|Seashell|Sailboat|Sunflower|Watermelon|Ice cream|Butterfly/.test(p.label)).length >= 6, summer.map((p) => p.label));
  check('I2', 'the July list differs from December', JSON.stringify(summer.map((p) => p.label)) !== JSON.stringify(globalThis.__decPlain), summer.map((p) => p.label));
  await closeDialog(jul.page);
  check('I2', 'no page errors', jul.page.__errors.length === 0, jul.page.__errors);
} finally {
  await jul.ctx.close();
}

console.log(fails ? `\nFAIL: ${passes} passed, ${fails} failed` : `\nOK: ${passes} passed, 0 failed`);
process.exit(fails ? 1 : 0);
