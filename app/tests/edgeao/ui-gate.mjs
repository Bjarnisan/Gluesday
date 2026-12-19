#!/usr/bin/env node
/**
 * Gate G14 (docs/EDGE_OCCLUSION.md section 8) on the real app: the Edge shadow slider is in the Render tab's Paper section as
 * the FIRST row, declares data-level="all", carries the knob effect key, is readable (label text at least 13 px), moves through
 * the keyboard in 0.05 steps as ONE undo step labelled "Edge shadow", the round-arrow reset returns the style value, and its
 * row fits at 1440 x 900 and 1024 x 700. It needs no shader: it runs today.
 *
 *   node tests/edgeao/ui-gate.mjs [--looks] [--out <dir>]
 *
 * --looks also takes one screenshot of the Paper section per interface theme (six looks) at both sizes (12 pictures in
 * <out>/edgeao-ui; about two minutes). The headless browser is the zoom harness's (HMR cut, AI calls refused, writes refused).
 */
import { join } from 'node:path';
import { GateError, has, launch, log, openDemo, outDir, reporter, sleep, waitRenderIdle } from '../zoom/lib.mjs';

const rep = reporter('edgeao-ui');
const out = outDir('edgeao-ui');
const SIZES = [[1440, 900], [1024, 700]];
const THEMES = ['kraft', 'construction', 'newsprint', 'holiday', 'midnight', 'corkboard'];

/** Page side: everything the gate reads from the DOM, in one evaluate (no shared state with the app). */
async function readRow(page) {
  return page.evaluate(() => {
    const ranges = [...document.querySelectorAll('input[type="range"]')];
    const label = (i) => i.getAttribute('aria-label') || '';
    const edge = ranges.find((i) => label(i) === 'Edge shadow');
    if (!edge) return { found: false, labels: ranges.map(label) };
    const setting = edge.closest('.lv-setting');
    const wrap = edge.closest('.pk-range') || edge.parentElement;
    const idx = ranges.indexOf(edge);
    const rect = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
    const row = edge.closest('.pk-slider') || wrap;
    const labelEl = row.querySelector('.pk-slider-label') || [...row.querySelectorAll('span')].find((s) => s.textContent.trim() === 'Edge shadow');
    const fs = labelEl ? parseFloat(getComputedStyle(labelEl).fontSize) : NaN;
    // the section: the nearest ancestor whose first heading says Paper
    let sec = edge.parentElement;
    while (sec && !(sec.querySelector(':scope > .pp-sec-head, :scope > header, :scope > legend, :scope > h3, :scope > summary') && /Paper/.test(sec.textContent.slice(0, 40)))) sec = sec.parentElement;
    return {
      found: true,
      labels: ranges.map(label),
      next: label(ranges[idx + 1] ?? edge), nextNext: label(ranges[idx + 2] ?? edge), prev: label(ranges[idx - 1] ?? edge),
      level: setting ? setting.getAttribute('data-level') : null,
      changed: setting ? setting.getAttribute('data-changed') : null,
      fxKey: (row.querySelector('[data-fx-key]') || row).getAttribute('data-fx-key'),
      min: edge.min, max: edge.max, step: edge.step, value: edge.value,
      valueText: edge.getAttribute('aria-valuetext'),
      labelPx: fs,
      rowRect: rect(row),
      inputRect: rect(edge),
      hint: row.outerHTML.includes('A soft shadow where one piece lies on another (0 = none, 1 = like real paper)') ? 'A soft shadow where one piece lies on another' : '',
      ends: [...row.querySelectorAll('span')].map((s) => s.textContent.trim()).filter((s) => s === 'None' || s === 'Deep'),
      secText: sec ? sec.textContent.slice(0, 60) : null,
      viewport: { w: innerWidth, h: innerHeight },
      scrollW: document.documentElement.scrollWidth,
      text: document.body.innerText,
    };
  });
}

async function openRender(page) {
  await page.evaluate(() => window.__store.getState().setUi({ rightTab: 'scene' }));
  await page.waitForSelector('input[type="range"][aria-label="Edge shadow"]', { timeout: 20000 });
  await sleep(300);
}

async function run(width, height, theme) {
  const h = await launch({ width, height, dpr: 1 });
  try {
    await openDemo(h.page, { theme });
    await openRender(h.page);
    return await check(h.page, width, height, theme);
  } finally {
    await h.close();
  }
}

async function check(page, width, height, theme) {
  const tag = `${width}x${height}${theme ? ` ${theme}` : ''}`;
  const r = await readRow(page);
  if (!r.found) { rep.fail('G14', `${tag}: the Edge shadow slider is not on the Render tab`, { labels: r.labels.slice(0, 40).join(' | ') }); return; }
  rep.check('G14', `${tag}: first row of the Paper section (next sliders are Paper texture, Handling marks)`, r.next === 'Paper texture' && r.nextNext === 'Handling marks', { prev: r.prev, next: r.next, section: (r.secText ?? '').slice(0, 20) });
  rep.check('G14', `${tag}: declares level "all" (the Setting wrapper)`, r.level === 'all', { level: r.level });
  rep.check('G14', `${tag}: knob effect key edgeShadow`, r.fxKey === 'edgeShadow', { fxKey: r.fxKey });
  rep.check('G14', `${tag}: range 0 to 2, step 0.05`, r.min === '0' && r.max === '2' && r.step === '0.05', { min: r.min, max: r.max, step: r.step });
  rep.check('G14', `${tag}: ends None / Deep and the plain hint`, r.ends.join('/') === 'None/Deep' && /soft shadow where one piece lies on another/.test(r.hint), { ends: r.ends.join('/'), hint: r.hint });
  rep.check('G14', `${tag}: label text at least 13 px`, r.labelPx >= 13, { labelPx: r.labelPx });
  rep.check('G14', `${tag}: the row fits the panel (no horizontal overflow, inside the window)`, r.rowRect.right <= r.viewport.w + 0.5 && r.scrollW <= r.viewport.w + 1, { right: Math.round(r.rowRect.right), vw: r.viewport.w, scrollW: r.scrollW });
  rep.check('G14', `${tag}: never says occlusion or AO`, !/occlusion|\bAO\b/i.test(r.text), null);
  return r;
}

// ---- one window at the default theme: the full set, plus the interaction
{
  const h = await launch({ width: 1440, height: 900, dpr: 1 });
  try {
    await openDemo(h.page, {});
    await openRender(h.page);
    const r0 = await check(h.page, 1440, 900, '');
    const page = h.page;
    const st = () => page.evaluate(() => { const s = window.__store.getState(); return { v: s.project.finish.edgeOcclusion, past: s.past.length, label: s.past.length ? s.past[s.past.length - 1].label : null, style: s.project.styleId }; });
    const s0 = await st();
    rep.check('G14', `starts at the style value (Cut & Glue 0.85, "${s0.v}")`, s0.style === 'cutglue' && s0.v === 0.85, s0);
    rep.check('G14', 'the value text says natural 0.85×', /natural 0\.85×/.test(r0?.text ?? ''), null);
    // keyboard: three steps right = one undo step "Edge shadow", value +0.15
    const slider = page.locator('input[type="range"][aria-label="Edge shadow"]');
    await slider.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await sleep(200);
    const s1 = await st();
    rep.check('G14', 'three key steps move it by 0.15 in ONE undo step labelled "Edge shadow"', Math.abs(s1.v - (s0.v + 0.15)) < 1e-6 && s1.past === s0.past + 1 && s1.label === 'Edge shadow', { ...s1, was: s0.past });
    const r1 = await readRow(page);
    rep.check('G14', 'a changed value marks the row (data-changed) and reads in plain words', r1.changed === 'true' && /natural 1\.00×|1\.00/.test(r1.text), { changed: r1.changed });
    // undo restores
    await page.evaluate(() => window.__store.getState().undo());
    await sleep(150);
    const s2 = await st();
    rep.check('G14', 'undo restores the style value in one step', s2.v === s0.v && s2.past === s0.past, s2);
    // the Paper section's round-arrow reset returns the style value after an edit
    await slider.focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
    await sleep(150);
    const s3 = await st();
    const reset = page.locator('button[title="Use the style\'s paper look again"]');
    if (await reset.count()) {
      await reset.first().click();
      await sleep(200);
      const s4 = await st();
      rep.check('G14', 'the Paper reset returns the style value', s3.v !== s0.v && s4.v === s0.v, { before: s3.v, after: s4.v });
    } else rep.fail('G14', 'the Paper section has no reset button with the paper hint', null);
    // slider at 0 reads "none"
    await page.evaluate(async () => { const o = await import('/src/ui/panels/scene/sceneOps.ts'); o.setPaperLook({ edgeOcclusion: 0 }, 'Edge shadow', 'scene:paper:edge'); });
    await sleep(200);
    const r5 = await readRow(page);
    rep.check('G14', 'at 0 the value reads "none"', /Edge shadow[\s\S]{0,40}none/.test(r5.text), { valueText: r5.valueText });
    if (h.errors.length) log(`page errors: ${h.errors.slice(0, 3).join(' | ')}`);
    rep.check('G14', 'no console or page errors while doing all of it', h.errors.length === 0, { errors: h.errors.length });
    await page.screenshot({ path: join(out, 'paper-1440x900.png') });
  } finally {
    await h.close();
  }
}
// ---- the small window
await run(1024, 700, '');
// ---- six looks x two sizes
if (has('looks')) {
  for (const theme of THEMES) {
    for (const [w, hh] of SIZES) {
      const hnd = await launch({ width: w, height: hh, dpr: 1 });
      try {
        await openDemo(hnd.page, { theme });
        await openRender(hnd.page);
        const r = await check(hnd.page, w, hh, theme);
        await hnd.page.locator('input[type="range"][aria-label="Edge shadow"]').scrollIntoViewIfNeeded().catch(() => {});
        await hnd.page.screenshot({ path: join(out, `paper-${theme}-${w}x${hh}.png`) });
        void r;
      } finally {
        await hnd.close();
      }
    }
  }
}

void GateError; void waitRenderIdle;
const code = rep.done({ shots: out });
process.exitCode = code;
