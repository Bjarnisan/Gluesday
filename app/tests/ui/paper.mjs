#!/usr/bin/env node
/**
 * The paper look, measured in a real browser (docs/REQUIREMENTS.md, UI-04 to UI-12, gate H1).
 *
 *   node tests/ui/paper.mjs [--headed] [--only H1,H2,H3,H4] [--themes kraft,midnight] [--base http://localhost:5173]
 *
 * Run it from app/ with the Vite dev server up. Uses Edge; where there is none, Playwright's own Chromium. Prints PASS or FAIL per
 * check, exit code 1 on any FAIL. About a minute.
 *
 *   H1  one control of every kind in the kit gallery, all six themes, with the craft variables at their defaults and far beyond their
 *       caps: at rest, hovered, pressed and focused its box and its label stay within 0.5 px, it has no transform and no filter,
 *       the page does not grow, and its paper stays under the caps (tilt, offset, travel under the label).
 *   H2  layer rows: hovering, picking and focusing one moves no row; Shift+Down picks several with the keyboard.
 *   H3  a dropdown by keyboard: Alt+Down opens it, arrows and Enter pick, Escape closes and gives the focus back, rows are 44 px.
 *   H4  Less motion: papers change state at once.
 */
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const flag = (k) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? null : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const ONLY = flag('only') ? String(flag('only')).toUpperCase().split(',') : null;
const THEMES = flag('themes') ? String(flag('themes')).split(',') : ['kraft', 'construction', 'newsprint', 'holiday', 'midnight', 'corkboard'];
/** UI-06 / UI-07 / UI-08. The same numbers as CRAFT_LIMITS (src/ui/kit/paperCraft.ts). */
const LIMIT = { box: 0.5, label: 1, paper: 4.5, tilt: 4, offset: 1.5 };

let failed = 0;
const check = (ok, name, detail = '') => {
  if (!ok) failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const launchArgs = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
const browser = await chromium
  .launch({ channel: 'msedge', headless: !flag('headed'), args: launchArgs })
  .catch(() => chromium.launch({ headless: !flag('headed'), args: launchArgs, executablePath: process.env.CHROMIUM_PATH || undefined }));

async function open(path, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  await ctx.routeWebSocket(/:5173/, () => {});
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 403, body: '{}' })));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check(false, 'no page error', e.message.slice(0, 160)));
  await page.goto(`${BASE}/${path}`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => document.documentElement.dataset.textures === 'ready', null, { timeout: 40000 });
  await page.waitForTimeout(300);
  return page;
}

/** One control of every kind (the first that matches and is not disabled). */
const KINDS = {
  button: '.pk-btn:not(.is-active):not(.pk-btn-plain):not(.pk-btn-tape):not(:disabled)',
  'wide button': '.pk-size-lg',
  'picked button': '.pk-btn.is-active',
  'plain button': '.pk-btn-plain',
  'tape button': '.pk-btn-tape',
  'icon button': '.pk-iconbtn:not(.is-active)',
  'picked icon button': '.pk-iconbtn.is-active',
  chip: '.pk-chip:not(.is-active)',
  'picked chip': '.pk-chip.is-active',
  tab: '.pk-tab:not(.is-active)',
  'front tab': '.pk-tab.is-active',
  ticket: '.pk-ticket:not(.is-active):last-child',
  'picked ticket': '.pk-ticket.is-active',
  field: 'input.pk-input',
  dropdown: '.pk-psel-btn',
  'colour button': '.pk-color-btn',
  switch: '.pk-switch:not(:disabled)',
};

/** Where the control, its label and its paper are now. */
const measure = (sel) => {
  const el = document.querySelector(sel);
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(el);
  const l = el.matches('input') ? r : range.getBoundingClientRect();
  const p = getComputedStyle(el, '::before');
  let paper = null;
  if (p.content !== 'none' && p.transform !== 'none') {
    // the paper's own matrix about its origin, applied to the four corners of the label
    const [ox, oy] = p.transformOrigin.split(' ').map(parseFloat);
    const m = new DOMMatrix().translate(ox, oy).multiply(new DOMMatrix(p.transform)).translate(-ox, -oy);
    const at = (x, y) => {
      const q = m.transformPoint(new DOMPoint(x, y));
      return [q.x / q.w, q.y / q.w];
    };
    const x0 = l.left - r.left;
    const y0 = l.top - r.top;
    const m2 = new DOMMatrix(p.transform);
    const c = at(r.width / 2, r.height / 2);
    paper = {
      pts: [at(x0, y0), at(x0 + l.width, y0), at(x0, y0 + l.height), at(x0 + l.width, y0 + l.height)],
      tilt: m2.is2D ? Math.abs((Math.atan2(m2.b, m2.a) * 180) / Math.PI) : 0,
      dx: m2.is2D ? c[0] - r.width / 2 : 0,
    };
  }
  return { box: [r.x, r.y, r.width, r.height], label: [l.x, l.y, l.width, l.height], transform: cs.transform, filter: cs.filter, paper, page: [document.documentElement.scrollWidth, document.documentElement.scrollHeight] };
};
const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

async function gateH1() {
  const jobs = THEMES.flatMap((t) => [
    [t, 'defaults', null],
    [t, 'beyond the caps', { '--pk-tilt': '40', '--pk-rough': '40', '--pk-offset': '40px', '--pk-tape-mess': '3' }],
  ]);
  const work = async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const [theme, name, vars] = j;
      const page = await open(`src/ui/kit/gallery.html?theme=${theme}`);
      const before = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
      if (vars) await page.evaluate((v) => Object.entries(v).forEach(([k, x]) => document.documentElement.style.setProperty(k, x)), vars);
      const bad = [];
      const worst = { box: 0, label: 0, paper: 0, tilt: 0, offset: 0 };
      let kinds = 0;
      for (const [kind, sel] of Object.entries(KINDS)) {
        const loc = page.locator(sel).first();
        if (!(await loc.count())) {
          bad.push(`${kind}: not in the gallery`);
          continue;
        }
        kinds++;
        await loc.scrollIntoViewIfNeeded();
        await page.mouse.move(2, 2);
        await page.waitForTimeout(170);
        const rest = await page.evaluate(measure, sel);
        const [x, y, w, h] = rest.box;
        const states = {};
        await page.mouse.move(x + w / 2, y + h / 2);
        await page.waitForTimeout(40);
        states['hover, on the way'] = await page.evaluate(measure, sel);
        await page.waitForTimeout(120);
        states.hover = await page.evaluate(measure, sel);
        await page.mouse.down();
        await page.waitForTimeout(100);
        states.press = await page.evaluate(measure, sel);
        // let go somewhere else, so nothing is clicked
        await page.mouse.move(2, 2);
        await page.mouse.up();
        await loc.focus();
        await page.waitForTimeout(170);
        states.focus = await page.evaluate(measure, sel);
        for (const [s, m] of Object.entries({ rest, ...states })) {
          const d = { box: far(m.box, rest.box), label: far(m.label, rest.label), paper: 0, tilt: m.paper?.tilt ?? 0, offset: Math.abs(m.paper?.dx ?? 0) };
          if (m.paper && rest.paper) d.paper = Math.max(...m.paper.pts.map((p, i) => Math.hypot(p[0] - rest.paper.pts[i][0], p[1] - rest.paper.pts[i][1])));
          // (tape is not a cut chip: it is stuck on askew by hand and has its own knob)
          if (kind === 'tape button') d.tilt = 0;
          for (const k of Object.keys(worst)) {
            worst[k] = Math.max(worst[k], d[k]);
            if (d[k] > LIMIT[k] + 0.02) bad.push(`${kind}, ${s}: ${k} ${d[k].toFixed(2)}`);
          }
          if (m.transform !== 'none' || m.filter !== 'none') bad.push(`${kind}, ${s}: its box has transform ${m.transform} filter ${m.filter}`);
          if (far(m.page, before) > 0) bad.push(`${kind}, ${s}: the page grew ${before} -> ${m.page}`);
        }
      }
      check(!bad.length, `H1 ${theme}, ${name}: ${kinds} kinds of control`, bad.length ? bad.slice(0, 6).join('; ') : Object.entries(worst).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
      await page.context().close();
    }
  };
  await Promise.all([work(), work(), work()]);
}

async function gateH2() {
  const page = await open('?demo=1&tab=layers&level=all');
  await page.waitForSelector('.lp-tree .lp-row');
  const rects = () => page.evaluate(() => [...document.querySelectorAll('.lp-tree .lp-row')].flatMap((r) => { const b = r.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; }));
  const spot = { position: { x: 120, y: 10 } };
  const rest = await rects();
  await page.locator('.lp-tree .lp-row').nth(1).hover(spot);
  await page.waitForTimeout(160);
  check(far(await rects(), rest) <= LIMIT.box, 'H2 hovering a row moves nothing');
  await page.locator('.lp-tree .lp-row').nth(1).click(spot);
  await page.waitForTimeout(300);
  const picked = await rects();
  // (picking opens the piece's settings below; the rows keep their size and their distance)
  const rel = (a) => a.map((v, i) => (i % 4 === 1 ? v - a[1] : v));
  check(far(rel(picked), rel(rest)) <= LIMIT.box, 'H2 picking a row moves no row');
  const count = () => page.locator('.lp-tree .lp-row[aria-selected="true"]').count();
  const one = await count();
  // (a row the mouse focused leaves the arrow keys to the piece on the card; the keyboard has to come to the row by itself)
  await page.locator('.lp-tree .lp-row').nth(1).evaluate((e) => { e.blur(); e.focus(); });
  await page.keyboard.press('Shift+ArrowDown');
  await page.waitForTimeout(200);
  const two = await count();
  check(one === 1 && two === 2, 'H2 Shift+Down adds the next row to the pick', `${one} -> ${two}`);
  await page.context().close();
}

async function gateH3() {
  const page = await open('?demo=1&tab=history&level=all');
  const btn = page.locator('.pk-psel-btn:visible').first();
  await btn.waitFor();
  const was = await btn.innerText();
  await btn.focus();
  await page.keyboard.press('Alt+ArrowDown');
  const list = page.locator('.pk-psel-pop:visible');
  await list.waitFor({ timeout: 3000 }).catch(() => {});
  check((await list.count()) === 1 && (await btn.getAttribute('aria-expanded')) === 'true', 'H3 Alt+Down opens the list');
  const heights = await page.locator('.pk-psel-pop [role="option"]').evaluateAll((o) => o.map((e) => e.offsetHeight));
  check(heights.length > 1 && Math.min(...heights) >= 44, 'H3 its rows are at least 44 px high', heights.join(' '));
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check((await list.count()) === 0 && (await btn.innerText()) === was, 'H3 Escape closes it and changes nothing');
  check(await btn.evaluate((e) => document.activeElement === e), 'H3 the focus is back on the button');
  await page.keyboard.press('Alt+ArrowDown');
  await page.waitForTimeout(250);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  const now = await btn.innerText();
  check(now !== was && (await list.count()) === 0, 'H3 arrow and Enter pick another row', `${was} -> ${now}`);
  await page.context().close();
}

async function gateH4() {
  const page = await open('src/ui/kit/gallery.html', { reducedMotion: 'reduce' });
  const slow = await page.evaluate(() =>
    ['.pk-btn', '.pk-iconbtn', '.pk-chip', '.pk-tab', '.pk-ticket', '.pk-psel-btn', '.pk-color-btn'].filter((s) => {
      const c = getComputedStyle(document.querySelector(s), '::before');
      return c.transitionProperty !== 'none' && parseFloat(c.transitionDuration) > 0;
    }),
  );
  check(!slow.length, 'H4 with Less motion no paper has a transition', slow.join(' '));
  await page.context().close();
}

try {
  for (const [id, run] of [['H1', gateH1], ['H2', gateH2], ['H3', gateH3], ['H4', gateH4]]) {
    if (ONLY && !ONLY.includes(id)) continue;
    console.log(id);
    await run().catch((e) => check(false, `${id} ran to its end`, e.message.split('\n')[0]));
  }
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
