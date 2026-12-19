#!/usr/bin/env node
/**
 * Gate G12 of docs/EDGE_FIBRES.md section 11.2 (the lane brief calls it G14, as the Edge shadow's UI gate was): the Edge fibres
 * slider is the SECOND row of the Render tab's Paper section (Edge shadow above it, Paper texture below), declares
 * data-level="all", carries the knob effect key edgeFibres, reads plainly (label text at least 13 px, ends None / Fuzzy, the plain
 * hint), is dragged with the REAL mouse as ONE undo step labelled "Edge fibres", the round-arrow reset returns the style value
 * (1.0 for Cut & Glue), "natural 1.00x" at the style value, and its row fits at 1440 x 900 and 1024 x 700 in three looks
 * (kraft, midnight, newsprint). It needs no shader: it runs today.
 *
 *   node tests/fibres/ui-gate.mjs [--looks] [--out <dir>]
 *
 * --looks runs all six themes (kraft, construction, newsprint, holiday, midnight, corkboard) at both sizes with a screenshot of
 * the Paper section each (12 pictures in <out>/fibres-ui). The headless browser is the zoom harness's (HMR cut, AI refused).
 */
import { join } from 'node:path';
import { has, launch, log, openDemo, outDir, reporter, sleep } from '../zoom/lib.mjs';

const rep = reporter('fibres-ui');
const out = outDir('fibres-ui');
const SIZES = [[1440, 900], [1024, 700]];
const THEMES = has('looks') ? ['kraft', 'construction', 'newsprint', 'holiday', 'midnight', 'corkboard'] : ['kraft', 'midnight', 'newsprint'];
const HINT = 'Loose paper fibres along cut and torn edges (0 = clean edges, 1 = like real paper)';

/** Page side: everything the gate reads from the DOM, in one evaluate (no shared state with the app). */
async function readRow(page) {
  return page.evaluate((HINT) => {
    const ranges = [...document.querySelectorAll('input[type="range"]')];
    const label = (i) => i.getAttribute('aria-label') || '';
    const el = ranges.find((i) => label(i) === 'Edge fibres');
    if (!el) return { found: false, labels: ranges.map(label) };
    const setting = el.closest('.lv-setting');
    const row = el.closest('.pk-slider') || el.parentElement;
    const idx = ranges.indexOf(el);
    const rect = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
    const labelEl = row.querySelector('.pk-field-label') || [...row.querySelectorAll('span')].find((s) => s.textContent.trim() === 'Edge fibres');
    const valueEl = row.querySelector('.pk-slider-value');
    return {
      found: true,
      labels: ranges.map(label),
      prev: label(ranges[idx - 1] ?? el), next: label(ranges[idx + 1] ?? el),
      level: setting ? setting.getAttribute('data-level') : null,
      changed: setting ? setting.getAttribute('data-changed') : null,
      fxKey: (row.querySelector('[data-fx-key]') || row).getAttribute('data-fx-key') ?? row.getAttribute('data-fx-key'),
      min: el.min, max: el.max, step: el.step, value: el.value,
      valueText: el.getAttribute('aria-valuetext'),
      shown: valueEl ? valueEl.textContent.trim() : null,
      labelPx: labelEl ? parseFloat(getComputedStyle(labelEl).fontSize) : NaN,
      rowRect: rect(row), inputRect: rect(el),
      hint: row.outerHTML.includes(HINT) ? HINT : '',
      ends: [...row.querySelectorAll('span')].map((s) => s.textContent.trim()).filter((s) => s === 'None' || s === 'Fuzzy'),
      viewport: { w: innerWidth, h: innerHeight },
      scrollW: document.documentElement.scrollWidth,
      text: document.body.innerText,
    };
  }, HINT);
}

async function openRender(page) {
  await page.evaluate(() => window.__store.getState().setUi({ rightTab: 'scene' }));
  await page.waitForSelector('input[type="range"][aria-label="Edge fibres"]', { timeout: 20000 });
  await sleep(300);
}

function check(r, tag) {
  if (!r.found) { rep.fail('G12', `${tag}: the Edge fibres slider is not on the Render tab`, { labels: r.labels.slice(0, 40).join(' | ') }); return; }
  rep.check('G12', `${tag}: second row of the Paper section (Edge shadow above, Paper texture below)`, r.prev === 'Edge shadow' && r.next === 'Paper texture', { prev: r.prev, next: r.next });
  rep.check('G12', `${tag}: declares level "all" (the Setting wrapper)`, r.level === 'all', { level: r.level });
  rep.check('G12', `${tag}: knob effect key edgeFibres`, r.fxKey === 'edgeFibres', { fxKey: r.fxKey });
  rep.check('G12', `${tag}: range 0 to 2, step 0.05`, r.min === '0' && r.max === '2' && r.step === '0.05', { min: r.min, max: r.max, step: r.step });
  rep.check('G12', `${tag}: ends None / Fuzzy and the plain hint`, r.ends.join('/') === 'None/Fuzzy' && r.hint === HINT, { ends: r.ends.join('/'), hint: r.hint ? 'ok' : 'missing' });
  rep.check('G12', `${tag}: label text at least 13 px`, r.labelPx >= 13, { labelPx: r.labelPx });
  rep.check('G12', `${tag}: the row fits the panel (no horizontal overflow, inside the window)`, r.rowRect.right <= r.viewport.w + 0.5 && r.scrollW <= r.viewport.w + 1, { right: Math.round(r.rowRect.right), vw: r.viewport.w, scrollW: r.scrollW });
  rep.check('G12', `${tag}: the slider track is at least 44 px wide to grab, and the row at least 24 px tall`, r.inputRect.w >= 44 && r.rowRect.h >= 24, { w: Math.round(r.inputRect.w), h: Math.round(r.rowRect.h) });
  rep.check('G12', `${tag}: plain words (never fibril, hair field or capsule)`, !/fibril|hair[- ]?field|capsule/i.test(r.text), null);
}

// ---- one window at the default theme: the full set plus the interaction (the REAL mouse)
{
  const h = await launch({ width: 1440, height: 900, dpr: 1 });
  try {
    const { page } = h;
    await openDemo(page, {});
    await openRender(page);
    const r0 = await readRow(page);
    check(r0, '1440x900');
    const st = () => page.evaluate(() => { const s = window.__store.getState(); return { v: s.project.finish.edgeFibres, shadow: s.project.finish.edgeOcclusion, past: s.past.length, label: s.past.length ? s.past[s.past.length - 1].label : null, style: s.project.styleId }; });
    const s0 = await st();
    rep.check('G12', `starts at the style value (Cut & Glue 1, "${s0.v}")`, s0.style === 'cutglue' && s0.v === 1, s0);
    rep.check('G12', 'the value text says natural 1.00 times (1.00 with the multiply sign)', /natural 1\.00\s*[x×]/.test(r0.shown ?? ''), { shown: r0.shown });
    // the real mouse: press in the middle of the track (value 1), drag to three quarters (value 1.5), release
    const slider = page.locator('input[type="range"][aria-label="Edge fibres"]');
    await slider.scrollIntoViewIfNeeded();
    const box = await slider.boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.5, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width * (0.5 + 0.25 * (i / 8)), y);
    await page.mouse.up();
    await sleep(250);
    const s1 = await st();
    rep.check('G12', 'a mouse drag from the middle to three quarters moves it to about 1.5 in ONE undo step labelled "Edge fibres"', Math.abs(s1.v - 1.5) <= 0.12 && s1.past === s0.past + 1 && s1.label === 'Edge fibres', { ...s1, was: s0.past });
    rep.check('G12', 'the drag leaves the Edge shadow alone', s1.shadow === s0.shadow, { shadow: s1.shadow });
    const r1 = await readRow(page);
    rep.check('G12', 'a changed value marks the row (data-changed) and reads fuzzy', r1.changed === 'true' && /fuzzy/.test(r1.shown ?? ''), { changed: r1.changed, shown: r1.shown });
    // keyboard: one step right = +0.05 in one more undo step
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await sleep(200);
    const s1b = await st();
    rep.check('G12', 'the keyboard moves it by 0.05', Math.abs(s1b.v - (s1.v + 0.05)) < 1e-6, { v: s1b.v, was: s1.v });
    // undo restores (the key step first, then the drag)
    await page.evaluate(() => { const s = window.__store.getState(); s.undo(); s.undo(); });
    await sleep(150);
    const s2 = await st();
    rep.check('G12', 'undo (twice) restores the style value', s2.v === s0.v && s2.past === s0.past, s2);
    // the Paper section's round-arrow reset returns the style value after an edit
    await slider.focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
    await sleep(150);
    const s3 = await st();
    const reset = page.locator('button[title="Use the style\'s paper look again"]');
    if (await reset.count()) {
      await reset.first().click();
      await sleep(200);
      const s4 = await st();
      rep.check('G12', 'the Paper reset returns the style value', s3.v !== s0.v && s4.v === s0.v, { before: s3.v, after: s4.v });
    } else rep.fail('G12', 'the Paper section has no reset button with the paper hint', null);
    // at 0 it reads "none"
    await page.evaluate(async () => { const o = await import('/src/ui/panels/scene/sceneOps.ts'); o.setPaperLook({ edgeFibres: 0 }, 'Edge fibres', 'scene:paper:fibres'); });
    await sleep(200);
    const r5 = await readRow(page);
    rep.check('G12', 'at 0 the value reads "none"', r5.shown === 'none', { shown: r5.shown });
    if (h.errors.length) log(`page errors: ${h.errors.slice(0, 3).join(' | ')}`);
    rep.check('G12', 'no console or page errors while doing all of it', h.errors.length === 0, { errors: h.errors.length });
    await page.screenshot({ path: join(out, 'paper-1440x900.png') });
  } finally {
    await h.close();
  }
}

// ---- themes x sizes
for (const theme of THEMES) {
  for (const [w, hh] of SIZES) {
    const hnd = await launch({ width: w, height: hh, dpr: 1 });
    try {
      await openDemo(hnd.page, { theme });
      await openRender(hnd.page);
      const r = await readRow(hnd.page);
      check(r, `${w}x${hh} ${theme}`);
      await hnd.page.locator('input[type="range"][aria-label="Edge fibres"]').scrollIntoViewIfNeeded().catch(() => {});
      await hnd.page.screenshot({ path: join(out, `paper-${theme}-${w}x${hh}.png`) });
    } finally {
      await hnd.close();
    }
  }
}

const code = rep.done({ shots: out });
process.exitCode = code;
