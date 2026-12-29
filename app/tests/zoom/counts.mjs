#!/usr/bin/env node
/**
 * How much is drawn for one thing a hand does (docs/ZOOM_TEXTURES.md, "Counting redraws"). Milliseconds depend on the computer: on a
 * fast graphics card every waste below is free, on a slow one a whole redraw takes 50 to 180 ms. Counts are the same everywhere.
 *
 *   node tests/zoom/counts.mjs [--cards demo,crowded,strands,desk,desk-full] [--dpr 1] [--no-limits] [--late <ms>] [--only <text>] [--out <dir>] [--base <url>]
 *
 * For each card and gesture (real wheel events, the store as the hand drives it) until nothing moves any more:
 *   whole     scenes drawn over a whole frame, the small one of the lens glow included
 *   patch     scenes drawn over a part of it
 *   Mpx       millions of pixels of all of them together
 *   copy      millions of pixels copied from picture to picture (blits)
 *   made      megabytes of picture memory made anew
 *   shown     pictures put on the screen
 *   stretch   how far the picture shown was ever from the size it was drawn for (G14: 1.09 at most)
 *   gap       longest time (ms) in which the graphics chip had nothing to do, from the first event until the exact picture stood there
 *             (a laptop's chip lowers its clock in such a gap, and the next picture is late)
 *   sharp     ms from the last event until the exact picture stood there
 *   ms        graphics time of all of it together, each picture waited for (a second run)
 *   rest      whole scenes drawn once the hand has rested, for a picture that was mended near tape or glue (Renderer.loose): one at most,
 *             and in none of the other numbers
 *   ahead     the glare of the close view, made once the hand has been still for 4 s (Renderer.glowAhead), so that a zoom need not wait for
 *             it: one at most, never sooner, never with a hand on the card, and in none of the other numbers
 * The limits are in counts and pixels only.
 *
 * strands (a card of twenty layers with two strands of hot glue): 40 moves with a piece in the hand, letting go, and undo, each with at most
 * one drawing of the whole card, the one at rest included. `does not keep up`: the graphics card is said to be too slow and fast enough by
 * turns, as a laptop's is (Engine: gpuBusy); a drag then keeps to one scale. `--late 400`: the workers' answers about the glue come so much
 * later, as on a slow or busy computer. `--only "p1"`: only the gestures with that in their name.
 *
 * desk (twelve pieces thrown away beside the card): the picture of the desk is moved with every step of a zoom, never painted at once on
 * its own canvas, and made once in full, every scrap anew and out of sight, when the wheel is still. `paints`: those at once, `full`:
 * those in full, `drafts`: quick ones begun while the wheel turned (a picture stretched further than it is made for went on with that,
 * every scrap made anew at each step: on a desk of 80 scraps that kept the graphics process busy for a whole zoom), `made`: scraps made
 * anew, `moves`: places the picture was moved to. desk-full (eighty pieces thrown away): sixteen notches in, and out from close up, where
 * the coarse picture of every scrap goes along in place of the desk's own (`far`: places it was moved to) and nothing is made either.
 */
import { flag, has, num, outDir, reporter, withDemo } from './lib.mjs';
import { dressCard } from './cards.mjs';

const rep = reporter('counts');
outDir('counts');
const CARDS = String(flag('cards', 'demo,crowded,strands,desk,desk-full')).split(',');
const dpr = num('dpr', 1), late = num('late', 0), only = String(flag('only', ''));

/** In the page, before the first hot glue: every answer of its workers comes `ms` later. */
function holdAnswers(ms) {
  const Own = window.Worker;
  window.Worker = class extends Own {
    constructor(url, o) { super(url, o); this.held = /^hot-glue/.test(o?.name ?? ''); }
    set onmessage(fn) { super.onmessage = this.held ? (e) => setTimeout(() => { if (!this.over) fn.call(this, e); }, ms) : fn; }
    get onmessage() { return super.onmessage; }
    terminate() { this.over = true; super.terminate(); }
  };
}

/** In the page: one gesture, counted (or timed). */
async function gesture({ kind, zoom, cx, cy, timed, id, step, slow }) {
  const e = window.__engine, r = e.renderer, gl = r.kit.gl, st = () => window.__store.getState();
  const raf = () => new Promise((ok) => requestAnimationFrame(ok)), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const c = e.canvas, W = c.clientWidth, H = c.clientHeight;
  const quiet = async (ms = 500) => {
    for (let since = performance.now(), n = -1; performance.now() - since < ms; ) {
      if (n !== frames || e.raf || e.settleTimer || e.getStatus().building > 0) (n = frames), (since = performance.now());
      await wait(15);
    }
  };
  let frames = 0;
  let drawnAt = performance.now();
  const off = e.onFrame(() => (frames++, (drawnAt = performance.now())));
  st().setUi({ zoom, panX: W / 2 - cx * zoom, panY: H / 2 - cy * zoom });
  await quiet(700);

  const n = { whole: 0, patch: 0, px: 0, copied: 0, made: 0, shown: 0, stretch: 1, exactAt: 0, ms: 0, captures: 0, capPx: 0, rest: 0, ahead: 0, early: 0 };
  let resting = false, ahead = false, held = false;
  const own = [], spans = [];
  /** When the chip is done with what was handed to it since `from`: looked at between the page's own work, never waited for. */
  const until = (from) => {
    const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), ch = new MessageChannel(), span = [from, Infinity];
    spans.push(span);
    gl.flush();
    ch.port1.onmessage = () => {
      if (gl.getSyncParameter(s, gl.SYNC_STATUS) !== gl.SIGNALED) return void ch.port2.postMessage(0);
      gl.deleteSync(s);
      span[1] = performance.now();
      ch.port1.close();
    };
    ch.port2.postMessage(0);
  };
  const over = (o, k, fn) => { const was = o[k]; o[k] = fn(was); own.push(() => { if (Object.getPrototypeOf(o)?.[k] === was) delete o[k]; else o[k] = was; }); };
  if (r.exactAgain) over(r, 'exactAgain', (f) => function () { resting = true; return f.apply(this, arguments); });
  // (these steps have no pointer: the hand is played, or what waits for a still hand would come in the middle of them)
  over(r.kit, 'hand', (f) => function () { return held ? 2 : f.apply(this, arguments); });
  if (r.glowNow) over(r, 'glowNow', (f) => function () { ahead = true; try { return f.apply(this, arguments); } finally { ahead = false; } });
  over(r, 'drawScene', (f) => function (input, reg, fr) {
    if (ahead) { n.ahead++; if (held || performance.now() - drawnAt < 3900) n.early++; return f.apply(this, arguments); }
    if (resting) { if (fr !== r.glowFrame) n.rest++; return f.apply(this, arguments); }
    n[reg.part ? 'patch' : 'whole']++;
    // (a part is drawn in the whole picture, and the chip leaves out what lies outside it: render/window.ts)
    n.px += reg.cut ? (Math.min(reg.w, reg.cut[2]) - Math.max(0, reg.cut[0])) * (Math.min(reg.h, reg.cut[3]) - Math.max(0, reg.cut[1])) : reg.w * reg.h;
    return f.apply(this, arguments);
  });
  over(r.optical(), 'run', (f) => function (s) { if (resting || ahead) return f.apply(this, arguments); n.captures++; const b = arguments[4]; n.capPx += b ? b.reduce((a, q) => a + (q[2] - q[0]) * (q[3] - q[1]), 0) : s.w * s.h; return f.apply(this, arguments); });
  over(gl, 'blitFramebuffer', (f) => function (x0, y0, x1, y1) { if (!resting && !ahead) n.copied += Math.abs((x1 - x0) * (y1 - y0)); return f.apply(gl, arguments); });
  const mem = window.__zk.mem;
  over(gl, 'texImage2D', (f) => function () { const before = mem.live; const out = f.apply(gl, arguments); if (!resting && !ahead && mem.live - before >= 1 << 20) n.made += mem.live - before; return out; });
  over(e, 'frame', (f) => function () {
    if (resting) return void (f.apply(this, arguments), (resting = false));
    const t0 = performance.now();
    f.apply(this, arguments);
    if (timed) { window.__zk.sync(); n.ms += performance.now() - t0; } else until(t0);
    n.shown++;
    const lr = e.lastResult, S = e.view.zoom * window.devicePixelRatio;
    const scale = lr?.region?.scale;
    if (scale && !lr.draft0) n.stretch = Math.max(n.stretch, scale / S, S / scale);
    if (!lr?.draft && !e.landing?.() && (!scale || Math.abs(scale - S) < 1e-9)) { if (!n.exactAt) n.exactAt = performance.now(); } else n.exactAt = 0;
  });

  let last = performance.now(), turns = 0;
  const began = last;
  if (slow) { Object.defineProperty(e, 'gpuBusy', { configurable: true, get: () => ((turns++ >> 2) % 2 ? 1 : 0), set() {} }); own.push(() => { delete e.gpuBusy; e.gpuBusy = 0; }); }
  /** From here on it counts. */
  const clear = () => { for (const k of Object.keys(n)) if (typeof n[k] === 'number') n[k] = k === 'stretch' ? 1 : 0; spans.length = 0; last = performance.now(); };
  const wheel = (up, sx = W * 0.4, sy = H * 0.45) => {
    const b = c.getBoundingClientRect();
    n.exactAt = 0;
    last = performance.now();
    c.dispatchEvent(new WheelEvent('wheel', { deltaY: up ? -100 : 100, clientX: b.left + sx, clientY: b.top + sy, bubbles: true, cancelable: true }));
  };
  const move = (d, coalesce) => st().updateLayer(id, (l) => { l.transform = { ...l.transform, x: l.transform.x + d, y: l.transform.y + d / 2 }; }, coalesce ? { coalesce } : undefined);
  if (kind === 'notch in') wheel(true);
  else if (kind === 'notch out') wheel(false);
  else if (kind === '5 notches in') for (let i = 0; i < 5; i++) { wheel(true); await wait(70); }
  else if (kind === '5 notches out') for (let i = 0; i < 5; i++) { wheel(false); await wait(70); }
  else if (kind === 'pan 600 px') {
    for (let i = 0; i < 50; i++) { const u = st().ui; n.exactAt = 0; last = performance.now(); st().setUi({ panX: u.panX - 12, panY: u.panY - 4 }); await raf(); await raf(); }
  } else if (kind === 'pan 40 px') {
    for (let i = 0; i < 10; i++) { const u = st().ui; n.exactAt = 0; last = performance.now(); st().setUi({ panX: u.panX - 4 }); await raf(); await raf(); }
  } else if (kind === 'small move') { move(12); }
  else if (kind === 'undo') { move(12); await quiet(3200); clear(); st().undo(); }
  else if (kind.startsWith('hand')) {
    e.setInteracting((held = true));
    for (let i = 0; i < 40; i++) { st().updateLayer(id, (l) => { l.transform = { ...l.transform, x: l.transform.x + step[0], y: l.transform.y + step[1] }; }, { coalesce: 'counts hand' }); await raf(); await raf(); }
    if (kind === 'hand, 40 moves') { const z = { ...n }; e.setInteracting((held = false)); await quiet(3200); Object.assign(n, z); }
    else {
      if (kind === 'hand, let go') clear();
      e.setInteracting((held = false));
      if (kind === 'hand, undo') { await quiet(3200); clear(); st().undo(); }
      await quiet(3200);
    }
  } else if (kind === 'drag 20 steps') {
    e.setInteracting((held = true));
    for (let i = 0; i < 20; i++) { move(3, 'counts drag'); await raf(); await raf(); }
    n.exactAt = 0; last = performance.now();
    e.setInteracting((held = false));
  }
  await quiet(700);
  const sharp = n.exactAt ? n.exactAt - last : null;
  own.reverse().forEach((f) => f());
  let gap = 0, end = kind.includes('undo') || kind.includes('let go') ? last : began;
  for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) {
    if (n.exactAt && a > n.exactAt) break;
    gap = Math.max(gap, a - end);
    end = Math.max(end, b);
  }
  off();
  if (kind.includes('move') || kind.includes('drag') || kind.includes('let go')) { st().undo(); await quiet(3200); }
  return { ...n, sharp, gap, size: [e.lastResult?.width, e.lastResult?.height], canvas: [c.width, c.height] };
}

/** In the page: notches of the wheel over a desk with scraps on it. `every`: ms between two; `slow`: every picture of the card takes so long (ms). */
async function deskWheel({ notches, every, slow, out = false, z = 0.2 }) {
  const e = window.__engine, c = e.canvas, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), n = { paints: 0, full: 0, made: 0, during: 0, drafts: 0 };
  const P = (await import('/src/desk/ui/paint2d.ts')).DeskPaint2D.prototype, steps = P.steps, O = OffscreenCanvas.prototype, bitmap = O.transferToImageBitmap, frame = e.frame;
  const st = window.__store.getState();
  st.setUi({ zoom: z, panX: c.clientWidth / 2 - (st.project.canvas.widthPx / 2) * z, panY: c.clientHeight / 2 - (st.project.canvas.heightPx / 2) * z });
  const rests = performance.now(), there = document.querySelector('[data-testid=desk-far]');
  await wait(1500);
  // (out: the coarse picture of every scrap is made while the view rests, behind whatever else wants the graphics card; 300 px is a canvas nothing was laid on)
  while (out && there?.width === 300 && performance.now() - rests < 20000) await wait(50);
  if (out) n.readyMs = Math.round(performance.now() - rests), await wait(300);
  let wheeling = true;
  // (every picture of the desk goes through steps(): on the desk's own canvas when it is painted at once, on another when out of sight)
  const own = document.querySelector('[data-testid=desk-canvas]'), far = document.querySelector('[data-testid=desk-far]'), places = new Set(), farPlaces = new Set();
  P.steps = function (scene, v, on) { if (on === own) n.paints++; if (!v.draft) n.full++, (n.during += wheeling ? 1 : 0); else if (wheeling) n.drafts++; return steps.apply(this, arguments); };
  const look = setInterval(() => { places.add(own.style.transform); if (far?.style.visibility === 'visible') farPlaces.add(far.style.transform); }, 4);
  O.transferToImageBitmap = function () { n.made++; return bitmap.call(this); };
  if (slow) e.frame = function () { frame.apply(this, arguments); for (const t = performance.now(); performance.now() - t < slow; ); };
  const b = c.getBoundingClientRect();
  for (let i = 0; i < notches; i++) {
    c.dispatchEvent(new WheelEvent('wheel', { deltaY: out ? 100 : -100, clientX: b.left + c.clientWidth * 0.5, clientY: b.top + c.clientHeight * 0.5, bubbles: true, cancelable: true }));
    if (i < notches - 1) await wait(every);
  }
  wheeling = false;
  const last = performance.now();
  await wait(2500);
  P.steps = steps;
  clearInterval(look);
  n.moves = places.size;
  n.far = farPlaces.size;
  n.farAtRest = far?.style.visibility === 'visible';
  O.transferToImageBitmap = bitmap;
  if (slow) delete e.frame;
  return { ...n, waited: Math.round(performance.now() - last) };
}

/**
 * At most: [scenes over a whole frame, millions of pixels of all scenes] per gesture, for a window of 1600 x 1000 at dpr 1 (what the
 * program needs now and a little more). Before 27 Dec 2026 one notch at S 2 was 6 scenes of 13.4 Mpx, five notches 12 and 26.7.
 */
/** The glare made ahead: once at most, after 4 s without a picture, no hand on the card. */
const aheadOk = (a) => (a.ahead ?? 0) <= 1 && !a.early;
const LIMITS = {
  'notch in, above 100 %': [1, 4], 'notch out, above 100 %': [1, 4],
  '5 notches in, above 100 %': [4, 15], '5 notches out, above 100 %': [4, 15],
  // (pieces stick out over the edge of the crowded card, and stay whole: the owner said yes to 2.1 for such cards, 29 Dec 2026)
  'crowded: notch in, below 100 %': [1, 2.1],
  'notch in, below 100 %': [1, 1.8], '5 notches in, below 100 %': [2, 4],
  '5 notches in, across 100 %': [3, 11], '5 notches out, across 100 %': [2, 6],
  'pan 40 px, above 100 %': [0, 0], 'pan 600 px, above 100 %': [0, 0],
  'small move, above 100 %': [2, 4.6], 'undo, above 100 %': [2, 4.6],
  'small move, below 100 %': [1, 1.2], 'undo, below 100 %': [1, 1.2],
  // (what is drawn in part, gate G24: 0.26 and 0.92 Mpx below 100 %, 3.15 above it on the demo card; the crowded one is drawn whole there)
  'demo: small move, above 100 %': [1, 3.3], 'demo: undo, above 100 %': [1, 3.3],
  'demo: small move, below 100 %': [0, 0.3], 'demo: undo, below 100 %': [0, 0.3],
  'crowded: small move, below 100 %': [0, 1], 'crowded: undo, below 100 %': [0, 1],
};

/** Millions of pixels of all scenes, strands: [40 moves, letting go, undo] at 38 % and at 100 % (the one at rest is not in them). */
const HAND = { p1: { 0.38: [24, 0.6, 1.2], 1: [50, 2.3, 3] }, p2: { 0.38: [17, 0.9, 1.4], 1: [47, 2.3, 3.2] }, p3: { 0.38: [11, 0.1, 0.3], 1: [41, 0.1, 1.2] } };
const STEP = { p1: [5, 2], p2: [-0.4, -14], p3: [5, 2] };

const table = [];
for (const card of CARDS)
  await withDemo({ width: 1600, height: 1000, dpr }, async ({ page }) => {
    if (card === 'desk' || card === 'desk-full') {
      const many = card === 'desk-full' ? 80 : 12;
      const scraps = await page.evaluate(async (many) => {
        const st = () => window.__store.getState(), F = window.__projectIO.factory, p = st().project, W = p.canvas.widthPx, H = p.canvas.heightPx, ids = [];
        for (let i = 0; i < many; i++) {
          const l = { ...F.createShapeLayer(p, ['star', 'heart', 'circle', 'rect'][i % 4], ['#b3202a', '#2f7d4f', '#c9a227'][i % 3]), id: `d${i}`, seed: 8100 + i, transform: { x: W * (0.2 + (0.6 * (i % 12)) / 11), y: H * (0.2 + 0.6 * ((Math.floor(i / 12) % 7) / 6)), rotation: 0.2 * i, scale: 0.6, flipX: false } };
          st().addLayer(l);
          ids.push(l.id);
        }
        await window.__engine.whenIdle();
        await new Promise((ok) => setTimeout(ok, 1500));
        for (const id of ids) st().removeLayers([id]);
        await new Promise((ok) => setTimeout(ok, 4000));
        await window.__engine.whenIdle();
        return st().project.desk?.events.length ?? 0;
      }, many);
      rep.check('G23', `${card}: there are scraps on it`, scraps >= many, { scraps });
      const gestures = card === 'desk'
        ? [['5 notches, 70 ms apart', { notches: 5, every: 70 }], ['5 notches, 330 ms apart', { notches: 5, every: 330 }], ['5 notches, 70 ms apart, a picture takes 120 ms', { notches: 5, every: 70, slow: 120 }], ['5 notches, 330 ms apart, a picture takes 120 ms', { notches: 5, every: 330, slow: 120 }]]
        : [['16 notches in, 60 ms apart', { notches: 16, every: 60 }], ['16 notches out from close up, 60 ms apart', { notches: 16, every: 60, out: true, z: 1.2 }], ['16 notches out, a picture takes 120 ms', { notches: 16, every: 60, out: true, z: 1.2, slow: 120 }]];
      for (const [gesture, spec] of gestures) {
        const a = await page.evaluate(deskWheel, spec);
        const ok = a.full === 1 && a.during === 0 && a.drafts === 0 && a.paints === 0 && a.moves > 1 && !a.farAtRest && (!spec.out || a.far > 1);
        rep.check('G23', `${card}: ${gesture}`, ok, { ...a, limit: `moved with the view, nothing made while the wheel turns, in full once after the last notch${spec.out ? ', the coarse picture of every scrap in its place where it reaches further' : ''}` });
      }
      return;
    }
    if (late) await page.evaluate(holdAnswers, late);
    await dressCard(page, card);
    if (card === 'strands') {
      // (until the shapes of its glue are there)
      await page.waitForTimeout(15000 + 10 * late);
      for (const S of [0.38, 1])
        for (const slow of [false, true])
          for (const id of ['p1', 'p2', 'p3']) {
            const [cx, cy] = await page.evaluate((id) => { const l = window.__store.getState().project.layers.find((x) => x.id === id); return [l.transform.x, l.transform.y]; }, id);
            for (const [i, kind] of ['hand, 40 moves', 'hand, let go', 'hand, undo'].entries()) {
              if (!`${S} ${id} ${kind}${slow ? ', does not keep up' : ''}`.includes(only)) continue;
              const a = await page.evaluate(gesture, { kind, zoom: S / dpr, cx, cy, id, step: STEP[id], slow, timed: false });
              const row = { card, gesture: `${id} ${kind}${slow ? ', does not keep up' : ''}`, S, whole: a.whole, patch: a.patch, rest: a.rest, ahead: a.ahead, Mpx: +(a.px / 1e6).toFixed(2), capture: +(a.capPx / 1e6).toFixed(2), copy: +(a.copied / 1e6).toFixed(1), madeMB: Math.round(a.made / 1048576), shown: a.shown, stretch: +a.stretch.toFixed(3), gapMs: Math.round(a.gap), sharpMs: a.sharp === null ? null : Math.round(a.sharp) };
              table.push(row);
              const most = HAND[id][S][i];
              if (dpr === 1 && !has('no-limits')) rep.check('G23', `${card}, S ${S}: ${row.gesture}`, row.whole + row.rest <= 1 && row.Mpx <= most && aheadOk(a), { ...row, limit: [1, most], ...(late ? { late } : {}) });
              else rep.info('G23', `${card}, S ${S}: ${row.gesture}`, row);
            }
          }
      return;
    }
    const id = card === 'crowded' ? 'c12' : 'l1';
    const at = await page.evaluate((id) => { const l = window.__store.getState().project.layers.find((x) => x.id === id); return [l.transform.x, l.transform.y]; }, id);
    const run = async (kind, zoom, name) => {
      const spec = { kind, zoom: zoom / dpr, cx: at[0], cy: at[1], id };
      const a = await page.evaluate(gesture, { ...spec, timed: false }), b = await page.evaluate(gesture, { ...spec, timed: true });
      const row = { card, gesture: name ?? kind, S: zoom, whole: a.whole, patch: a.patch, rest: a.rest, ahead: a.ahead, Mpx: +(a.px / 1e6).toFixed(2), capture: +(a.capPx / 1e6).toFixed(2), copy: +(a.copied / 1e6).toFixed(1), madeMB: Math.round(a.made / 1048576), shown: a.shown, stretch: +a.stretch.toFixed(5), gapMs: Math.round(a.gap), sharpMs: a.sharp === null ? null : Math.round(a.sharp), ms: +b.ms.toFixed(1) };
      table.push(row);
      const what = name ?? `${kind}, ${zoom < 1 ? 'below' : 'above'} 100 %`, lim = (dpr === 1 && (LIMITS[`${card}: ${what}`] ?? LIMITS[what])) || null;
      if (lim && !has('no-limits')) rep.check('G23', `${card}, S ${zoom}: ${name ?? kind}`, row.whole <= lim[0] && row.rest <= 1 && row.Mpx <= lim[1] && aheadOk(a) && a.stretch <= 2 ** (1 / 8) + 1e-9, { ...row, limit: lim });
      else rep.info('G23', `${card}, S ${zoom}: ${name ?? kind}`, row);
    };
    await run('notch in', 2);
    await run('notch out', 2);
    await run('5 notches in', 2);
    await run('5 notches out', 4);
    await run('notch in', 0.45);
    await run('5 notches in', 0.4);
    await run('5 notches in', 0.8, '5 notches in, across 100 %');
    await run('5 notches out', 1.3, '5 notches out, across 100 %');
    await run('pan 40 px', 2);
    await run('pan 600 px', 2);
    await run('small move', 2);
    await run('undo', 2);
    await run('drag 20 steps', 2);
    await run('small move', 0.45);
    await run('undo', 0.45);
  });
console.log(['card', 'gesture', 'S', 'whole', 'patch', 'Mpx', 'capture', 'copy', 'madeMB', 'shown', 'stretch', 'gapMs', 'sharpMs', 'ms'].join('\t'));
for (const r of table) console.log(Object.values(r).join('\t'));
rep.done({ table });
