#!/usr/bin/env node
/**
 * End-to-end checks of UI craft in the real app: the look, the pointers and the paper wave when skill changes
 * (SKL-50 to SKL-69, UI-34 to UI-40).
 *
 *   node tests/ui/craft.mjs [--base http://localhost:5173] [--chrome <path to a Chromium>] [--shots <dir>] [--only looks,drawn,still,pointers,wave,drag] [--no-draw]
 *
 * Run it from app/ with the Vite dev server running. Without --chrome it uses Microsoft Edge, like the other scripts here.
 * --no-draw: the card is not drawn. Without a graphics card its drawing takes most of the time, and the checks of the wave fail for want of pictures.
 * Prints PASS or FAIL per check; the exit code is 1 on any FAIL. --shots writes screenshots (never into the repository).
 */
import { chromium } from 'playwright-core';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (k) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : null);
const BASE = (flag('base') ?? 'http://localhost:5173').replace(/\/$/, '');
const SHOTS = flag('shots');
const ONLY = flag('only')?.split(',');
const launch = { headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'], ...(flag('chrome') ? { executablePath: flag('chrome') } : { channel: 'msedge' }) };

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  (${detail})` : ''}`);
};

const browser = await chromium.launch(launch);

async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts.context });
  const page = await ctx.newPage();
  if (args.includes('--no-draw'))
    await page.addInitScript(() => {
      const g = WebGL2RenderingContext.prototype;
      for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const was = g[k]; g[k] = function (...a) { if (this.canvas?.className !== 'viewport-canvas') return was.apply(this, a); }; }
    });
  page.on('pageerror', (e) => check('no page error', false, e.message));
  // no backend, and no hot reload while someone edits files
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '{}' }));
  await page.routeWebSocket(/.*/, () => undefined);
  await page.goto(`${BASE}/?theme=${opts.theme ?? 'kraft'}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.textures === 'ready' && window.__store && window.__toolPrefs, null, { timeout: 45000 });
  await page.evaluate(async () => {
    const [prefs, defaults] = await Promise.all([import('/src/ui/craft/craftPrefs.ts'), import('/src/state/pieceDefaults.ts')]);
    const css = (n) => document.documentElement.style.getPropertyValue(n) || document.body.style.getPropertyValue(n); // (what follows a drag: on <body>)
    window.__craft = {
      pin: (s) => prefs.useCraftPrefs.getState().set({ source: s === null ? { by: 'card' } : { by: 'fixed', skill: s } }),
      size: (pointerSize) => prefs.useCraftPrefs.getState().set({ pointerSize }),
      skill: (s) => defaults.setPieceDefault('skill', s),
      css,
      moving: () => document.getAnimations().filter((a) => a.id === 'craft-wave').length,
      // every box on screen that is not the card's own overlay
      boxes: () => JSON.stringify([...document.querySelectorAll('.pk-menubar *, .toolbar *, .statusbar *, .rightpanel *')].filter((e) => !e.closest('.pk-sheet, .pk-knob')).map((e) => { const r = e.getBoundingClientRect(); return r.width ? [e.className?.baseVal ?? e.className, r.x, r.y, r.width, r.height].join() : ''; }).filter(Boolean)),
    };
    window.__store.getState().setUi({ rightTab: 'style' });
  });
  // the first start prepares shaders and the tab above slides in: begin only when nothing has moved for a while
  await page.waitForSelector('.sp-every input[type=range]');
  await page.waitForFunction(() => {
    const now = window.__craft.boxes();
    if (now !== window.__calm?.boxes) window.__calm = { boxes: now, t: performance.now() };
    return performance.now() - window.__calm.t > 700;
  }, null, { polling: 100, timeout: 30000 });
  return { ctx, page };
}
const settle = (page) => page.waitForTimeout(850);

// ---------------------------------------------------------------- looks only
async function looks() {
  const { ctx, page } = await open();
  const seen = {};
  for (const s of [0, 0.5, 1]) {
    await page.evaluate((v) => window.__craft.pin(v), s);
    await settle(page);
    seen[s] = await page.evaluate(() => ({ boxes: window.__craft.boxes(), font: getComputedStyle(document.querySelector('.pk-btn')).font, tilt: window.__craft.css('--craft-tilt'), cur: window.__craft.css('--craft-cursor-arrow') }));
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `craft-kraft-${s}.png`) });
  }
  check('SKL-50 the published amounts and the pointer differ at Daycare, Weekend crafter and God-like', new Set(Object.values(seen).map((x) => x.tilt)).size === 3 && new Set(Object.values(seen).map((x) => x.cur)).size === 3);
  const [b0, b1, b2] = [0, 0.5, 1].map((k) => JSON.parse(seen[k].boxes));
  const moved = b0.map((b, i) => [b, b1[i], b2[i]]).filter(([a, b, c]) => a !== b || b !== c);
  check('SKL-58 no box or hit area moves between the levels', moved.length === 0 && b0.length === b2.length, moved.length ? moved.slice(0, 3).map((m) => m.join(' | ')).join('; ') : `${b0.length} boxes`);
  check('SKL-56 labels keep their font', seen[0].font === seen[1].font, seen[0].font);
  const fixed = await page.evaluate(() => { const v = (s) => getComputedStyle(document.querySelector(s)).getPropertyValue('--craft-tilt'); return [v('.pk-knob'), v('.vp-overlay'), v('.pk-btn')]; });
  check("SKL-58 knobs and the card overlay keep today's shape", fixed[0] === '1' && fixed[1] === '1' && fixed[2] === '0', fixed.join(' / '));
  await page.evaluate(() => { window.__craft.pin(0.25); window.__craft.skill(1); });
  await settle(page);
  check('SKL-52 a pinned level ignores the card', (await page.evaluate(() => window.__craft.css('--craft-skill'))) === '0.25');
  await page.evaluate(() => window.__craft.pin(null));
  await settle(page);
  check('SKL-51 unpinned it follows the card again', (await page.evaluate(() => window.__craft.css('--craft-skill'))) === '1');
  await ctx.close();
}

// ---------------------------------------------------------------- what is really drawn
/** The paper behind each control, as the browser draws it: turns in degrees, the deepest snip in px, how far off its box. */
const drawn = () => {
  const turn = (el, pseudo) => {
    const s = getComputedStyle(el, pseudo);
    const m = new DOMMatrix(s.transform === 'none' ? undefined : s.transform);
    return Math.abs((Math.atan2(m.b, m.a) * 180) / Math.PI) + Math.abs(parseFloat(s.rotate) || 0);
  };
  const seen = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width && !e.closest('.vp-overlay'));
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const controls = seen('.pk-btn:not(.pk-btn-tape):not(.pk-btn-plain), .pk-chip, .pk-tab');
  // (computed radii are plain lengths once the variables are in: a snip's depth is the px one of each pair, the % one runs along the side)
  const depth = controls.map((e) => {
    const s = getComputedStyle(e, '::before');
    const parts = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].flatMap((c) => s[`border${c}Radius`].split(' '));
    return Math.max(0, ...parts.filter((d) => d.endsWith('px')).map(parseFloat));
  });
  return {
    controls: controls.length,
    turn: sum(controls.map((e) => turn(e, '::before'))),
    depth: sum(depth),
    strips: sum(seen('.pk-panel-title').map((e) => turn(e, '::before'))),
    tape: sum(seen('.pk-tab.is-active').map((e) => turn(e, '::after'))),
    offset: getComputedStyle(document.documentElement).getPropertyValue('--pk-offset').trim(),
  };
};
async function reallyDrawn() {
  const { ctx, page } = await open();
  const at = [];
  for (const s of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate((v) => window.__craft.pin(v), s);
    await page.mouse.move(700, 450);
    await settle(page);
    // (on a busy machine the wave can outlast that)
    await page.waitForFunction(() => window.__craft.moving() === 0 && !document.getAnimations().some((a) => a instanceof CSSTransition));
    await page.waitForTimeout(300);
    at.push(await page.evaluate(drawn));
  }
  const list = (k) => at.map((x) => x[k].toFixed(1)).join(' > ');
  const falls = (k, slack = 0.01) => at.every((x, i) => !i || x[k] <= at[i - 1][k] + 0.01) && at[0][k] > at[2][k] && at[4][k] <= slack;
  check('SKL-50 control papers are glued more askew in small hands and dead straight at God-like', falls('turn') && at[2].turn > at[4].turn, `${list('turn')} deg over ${at[0].controls} controls`);
  check('SKL-50 their edges are cut deeper in small hands and straight at God-like', falls('depth', at[2].depth * 0.05) && at[2].depth > at[4].depth, `${list('depth')} px`);
  check('SKL-50 panel title strips sit askew only below Weekend crafter', at[0].strips > at[1].strips && at[1].strips > 0 && at.slice(2).every((x) => x.strips === 0), list('strips'));
  check('SKL-50 the tape on the front tab follows too', falls('tape'), list('tape'));
  // (the root takes the new look half way through the wave)
  await page.evaluate(() => window.__craft.pin(0.5));
  await settle(page);
  check('SKL-55 Weekend crafter is given the kit its own defaults', at[2].offset === '0px' && (await page.evaluate(() => ['--pk-tilt', '--pk-rough', '--pk-tape-mess'].map((n) => document.documentElement.style.getPropertyValue(n)).join())) === '1,1,1');
  await ctx.close();
}

// ---------------------------------------------------------------- the wave
async function theWave() {
  const { ctx, page } = await open();
  await page.evaluate(() => {
    // one record per frame: how many pieces are moving, the pointer, the boxes
    window.__trace = (ms) => new Promise((done) => {
      const out = [];
      const t0 = performance.now();
      const box = window.__craft.boxes();
      const f = () => {
        const t = performance.now() - t0;
        out.push({ t, moving: window.__craft.moving(), cursor: window.__craft.css('--craft-cursor-hand').length, tilt: window.__craft.css('--craft-tilt'), same: window.__craft.boxes() === box });
        if (t < ms) requestAnimationFrame(f);
        else done(out);
      };
      f();
    });
  });
  // (a machine that draws in software misses frames, so late is allowed; twice or before the middle never is)
  const swaps = (tr) => tr.filter((x, i) => i && x.cursor !== tr[i - 1].cursor).map((x) => Math.round(x.t));
  const end = (tr) => Math.round(tr.findLast((x) => x.moving > 0)?.t ?? -1);

  await page.evaluate(() => window.__craft.pin(1));
  await settle(page);
  let tr = await page.evaluate(() => { const p = window.__trace(1100); window.__craft.pin(0); return p; });
  check('UI-35 a change of level moves the paper in a wave', Math.max(...tr.map((x) => x.moving)) > 10, `${Math.max(...tr.map((x) => x.moving))} pieces`);
  check('UI-36 the wave from God-like to Daycare is over by about 700 ms', end(tr) > 500 && end(tr) < 900, `last movement at ${end(tr)} ms`);
  check('SKL-67 the pointer changes once, near the middle', swaps(tr).length === 1 && swaps(tr)[0] >= 345 && swaps(tr)[0] < 600, `at ${swaps(tr)} ms`);
  check('UI-34 no box moves at any frame of the wave', tr.every((x) => x.same), `${tr.length} frames`);
  check('UI-39 nothing is left running', (await page.evaluate(() => window.__craft.moving())) === 0);

  const single = Math.max(...tr.map((x) => x.moving));
  tr = await page.evaluate(async () => {
    const p = window.__trace(1500);
    for (const s of [1, 0, 0.5, 0.25, 1]) { window.__craft.pin(s); await new Promise((r) => setTimeout(r, 70)); }
    return p;
  });
  check('UI-39 five quick changes never stack', Math.max(...tr.map((x) => x.moving)) <= single, `at most ${Math.max(...tr.map((x) => x.moving))} pieces, one wave has ${single}`);
  check('SKL-67 and the pointer changes once for them', swaps(tr).length === 1, `at ${swaps(tr)} ms`);
  check('UI-39 the last change wins', tr[tr.length - 1].tilt === '0' && tr[tr.length - 1].moving === 0);

  tr = await page.evaluate(() => {
    window.__craft.pin(null);
    return new Promise((r) => setTimeout(r, 900)).then(() => {
      const p = window.__trace(400);
      const st = window.__store.getState();
      st.setProject({ ...st.project, id: 'opened', pieceDefaults: { skill: 0 } }, { kind: 'open' });
      return p;
    });
  });
  check('UI-40 opening a card takes its look at once, no wave', tr.every((x) => x.moving === 0) && tr[1].tilt === '2.6' && swaps(tr).length <= 1);

  await page.evaluate(() => window.__craft.skill(1));
  await settle(page);
  tr = await page.evaluate(() => { const p = window.__trace(800); window.__store.getState().undo(); return p; });
  check('UI-37 undo plays a wave', Math.max(...tr.map((x) => x.moving)) > 10 && tr[tr.length - 1].tilt === '2.6');
  await ctx.close();
}

// ---------------------------------------------------------------- dragging the slider
async function dragging() {
  const { ctx, page } = await open();
  await page.evaluate(() => window.__craft.skill(0.5));
  await settle(page);
  const slider = page.locator('.sp-every input[type=range]').first();
  await slider.scrollIntoViewIfNeeded();
  const b = await slider.boundingBox();
  await page.evaluate(() => {
    window.__log = [];
    const seen = new MutationObserver(() => {
      const c = window.__craft;
      window.__log.push({ t: performance.now(), live: c.css('--craft-smudge'), cut: c.css('--craft-tilt'), cursor: c.css('--craft-cursor-hand').length, moving: c.moving() });
    });
    for (const el of [document.documentElement, document.body]) seen.observe(el, { attributes: true, attributeFilter: ['style'] });
    window.addEventListener('pointerup', () => (window.__up = performance.now()), true);
    // (the first piece that moves; the root takes the new look half way)
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (k, o) { if (o?.id === 'craft-wave') window.__first ??= performance.now(); return animate.call(this, k, o); };
  });
  const y = b.y + b.height / 2;
  await page.mouse.move(b.x + b.width / 2, y);
  await page.mouse.down();
  for (let i = 1; i <= 50; i++) { await page.mouse.move(b.x + (b.width / 2) * (1 - i / 50), y); await page.waitForTimeout(8); }
  await page.waitForTimeout(80);
  const during = await page.evaluate(() => window.__log.splice(0));
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'craft-dragging.png') });
  const thumb = await slider.boundingBox();
  await page.mouse.up();
  await page.waitForTimeout(1100);
  const after = await page.evaluate(() => ({ log: window.__log, up: window.__up, first: window.__first, moving: window.__craft.moving() }));
  const gaps = during.slice(1).map((x, i) => x.t - during[i].t);
  check('UI-38 only looks without a shape follow a drag', during.length > 2 && new Set(during.map((x) => x.live)).size > 2 && new Set(during.map((x) => x.cut)).size === 1 && new Set(during.map((x) => x.cursor)).size === 1 && during.every((x) => x.moving === 0), `${during.length} updates`);
  check('UI-37 at most one update per 50 ms', gaps.every((g) => g > 40), `closest ${Math.round(Math.min(...gaps))} ms`);
  const first = after.first && { t: after.first };
  check('UI-37 the wave starts about 150 ms after letting go', first && first.t - after.up >= 145 && first.t - after.up < 300, first ? `${Math.round(first.t - after.up)} ms` : 'no wave');
  const now = await slider.boundingBox();
  check('UI-37 the slider in use does not move', now.x === thumb.x && now.y === thumb.y && after.moving === 0);

  // what an update costs the page (style work for the whole app, one live step and one full step)
  const cost = await page.evaluate(() => {
    const root = document.body; // (where the live ones stand: craftRuntime.ts)
    const run = (names) => { const t = []; for (let i = 0; i < 20; i++) { const t0 = performance.now(); for (const n of names) root.style.setProperty(n, String((i % 2) + 0.5)); getComputedStyle(document.querySelector('.statusbar')).color; document.body.offsetWidth; t.push(performance.now() - t0); } return t.sort((a, b) => a - b)[10]; };
    return run(['--craft-ink-mottle', '--craft-smudge', '--craft-shadow-uneven', '--craft-lift']);
  });
  check('a live step costs less than a quarter of its 50 ms', cost < 12, `${cost.toFixed(1)} ms`);
  await ctx.close();
}

// ---------------------------------------------------------------- less motion
async function lessMotion() {
  const { ctx, page } = await open({ context: { reducedMotion: 'reduce' } });
  const r = await page.evaluate(async () => { window.__craft.pin(0); const now = [window.__craft.css('--craft-tilt'), window.__craft.moving()]; await new Promise((f) => requestAnimationFrame(f)); return [...now, window.__craft.moving()]; });
  check('UI-34 with reduced motion the look changes at once, nothing moves', r[0] === '2.6' && r[1] === 0 && r[2] === 0);
  await ctx.close();
}

// ---------------------------------------------------------------- pointers
async function pointers(theme, dpr) {
  const { ctx, page } = await open({ theme, context: { deviceScaleFactor: dpr } });
  const bad = await page.evaluate(async (dpr) => {
    const { CURSOR_KINDS, cursorColors, cursorSpec } = await import('/src/ui/craft/cursors.ts');
    const { getUiTheme } = await import('/src/ui/theme/themes.ts');
    const colors = cursorColors(getUiTheme(document.documentElement.dataset.theme));
    const ink = [1, 3, 5].map((i) => parseInt(colors.ink.slice(i, i + 2), 16));
    const out = [];
    let worst = 0;
    for (const size of ['normal', 'large', 'xlarge'])
      for (const s of [0, 0.25, 0.5, 0.75, 1])
        for (const k of CURSOR_KINDS) {
          const c = cursorSpec(k, s, colors, size);
          const img = new Image();
          img.src = c.dataUri;
          await img.decode();
          // drawn 8 times finer than the screen, so a quarter of a pixel can be measured
          const f = Math.max(dpr, 8);
          const cv = new OffscreenCanvas(c.size * f, c.size * f);
          const g = cv.getContext('2d', { willReadFrequently: true });
          g.drawImage(img, 0, 0, cv.width, cv.height);
          const d = g.getImageData(0, 0, cv.width, cv.height).data;
          const [hx, hy] = [c.hotspot[0] * f, c.hotspot[1] * f];
          let near = Infinity;
          for (let y = Math.max(0, hy - f); y < Math.min(cv.height, hy + f); y++)
            for (let x = Math.max(0, hx - f); x < Math.min(cv.width, hx + f); x++) {
              const i = (y * cv.width + x) * 4;
              if (d[i + 3] > 128 && Math.abs(d[i] - ink[0]) + Math.abs(d[i + 1] - ink[1]) + Math.abs(d[i + 2] - ink[2]) < 60) near = Math.min(near, Math.hypot(x + 0.5 - hx, y + 0.5 - hy) / f);
            }
          worst = Math.max(worst, near);
          if (near > 0.25) out.push(`${k} ${s} ${size}: ${near.toFixed(2)}`);
        }
    return { out, worst };
  }, dpr);
  check(`SKL-64 the ink meets the click point within 0.25 px, drawn by the browser (${theme}, x${dpr})`, bad.out.length === 0, bad.out.length ? bad.out.slice(0, 6).join('; ') : `worst ${bad.worst.toFixed(2)} px over 405 drawings`);
  const cur = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).cursor, sel);
  const on = await cur('.pk-topmenu-btn');
  check(`SKL-65 a real CSS cursor with the click point and the system pointer behind it (${theme})`, /^url\("data:image\/svg\+xml.*"\) 10 2, pointer$/.test(on));
  await page.evaluate(() => window.__craft.size('xlarge'));
  check('SKL-66, SKL-68 the size setting', /\) 20 4, pointer$/.test(await cur('.pk-topmenu-btn')));
  await page.evaluate(() => window.__toolPrefs.getState().set({ handCursors: false }));
  check('SKL-68 switched off: the system pointers', (await cur('.pk-topmenu-btn')) === 'pointer' && (await cur('.viewport')) === 'default');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__toolPrefs && document.querySelector('.pk-topmenu-btn'));
  check('SKL-68 and that is remembered', (await cur('.pk-topmenu-btn')) === 'pointer');
  await ctx.close();
}
async function highContrast() {
  const { ctx, page } = await open({ context: { forcedColors: 'active' } });
  check('SKL-65 high-contrast mode keeps the system pointers', (await page.evaluate(() => getComputedStyle(document.querySelector('.pk-topmenu-btn')).cursor)) === 'pointer');
  await ctx.close();
}

// what does not depend on time runs together; the timed ones have the machine to themselves
const want = (name) => !ONLY || ONLY.includes(name);
await Promise.all([want('looks') && looks(), want('still') && lessMotion(), want('still') && highContrast(), want('pointers') && pointers('kraft', 1), want('pointers') && pointers('midnight', 2)]);
if (want('drawn')) await reallyDrawn();
if (want('wave')) await theWave();
if (want('drag')) await dragging();

await browser.close();
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
