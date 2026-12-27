#!/usr/bin/env node
/**
 * How much is drawn for one thing a hand does (docs/ZOOM_TEXTURES.md, "Counting redraws"). Milliseconds depend on the computer: on a
 * fast graphics card every waste below is free, on a slow one a whole redraw takes 50 to 180 ms. Counts are the same everywhere.
 *
 *   node tests/zoom/counts.mjs [--cards demo,crowded] [--dpr 1] [--no-limits] [--out <dir>] [--base <url>]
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
 * The limits are in counts and pixels only.
 */
import { flag, has, num, outDir, reporter, withDemo } from './lib.mjs';
import { dressCard } from './cards.mjs';

const rep = reporter('counts');
outDir('counts');
const CARDS = String(flag('cards', 'demo,crowded')).split(',');
const dpr = num('dpr', 1);

/** In the page: one gesture, counted (or timed). */
async function gesture({ kind, zoom, cx, cy, timed, id }) {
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
  const off = e.onFrame(() => frames++);
  st().setUi({ zoom, panX: W / 2 - cx * zoom, panY: H / 2 - cy * zoom });
  await quiet(700);

  const n = { whole: 0, patch: 0, px: 0, copied: 0, made: 0, shown: 0, stretch: 1, exactAt: 0, ms: 0, captures: 0, capPx: 0, rest: 0 };
  let resting = false;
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
  over(r, 'drawScene', (f) => function (input, reg, fr) {
    if (resting) { if (fr !== r.glowFrame) n.rest++; return f.apply(this, arguments); }
    n[reg.part ? 'patch' : 'whole']++;
    n.px += reg.w * reg.h;
    return f.apply(this, arguments);
  });
  over(r.optical(), 'run', (f) => function (s) { if (resting) return f.apply(this, arguments); n.captures++; const b = arguments[4]; n.capPx += b ? b.reduce((a, q) => a + (q[2] - q[0]) * (q[3] - q[1]), 0) : s.w * s.h; return f.apply(this, arguments); });
  over(gl, 'blitFramebuffer', (f) => function (x0, y0, x1, y1) { if (!resting) n.copied += Math.abs((x1 - x0) * (y1 - y0)); return f.apply(gl, arguments); });
  const mem = window.__zk.mem;
  over(gl, 'texImage2D', (f) => function () { const before = mem.live; const out = f.apply(gl, arguments); if (!resting && mem.live - before >= 1 << 20) n.made += mem.live - before; return out; });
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

  let last = performance.now();
  const began = last;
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
  else if (kind === 'undo') { move(12); await quiet(3200); const z = { ...n }; for (const k of Object.keys(z)) if (typeof z[k] === 'number') n[k] = k === 'stretch' ? 1 : 0; spans.length = 0; last = performance.now(); st().undo(); }
  else if (kind === 'drag 20 steps') {
    e.setInteracting(true);
    for (let i = 0; i < 20; i++) { move(3, 'counts drag'); await raf(); await raf(); }
    n.exactAt = 0; last = performance.now();
    e.setInteracting(false);
  }
  await quiet(700);
  const sharp = n.exactAt ? n.exactAt - last : null;
  own.reverse().forEach((f) => f());
  let gap = 0, end = kind === 'undo' ? last : began;
  for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) {
    if (n.exactAt && a > n.exactAt) break;
    gap = Math.max(gap, a - end);
    end = Math.max(end, b);
  }
  off();
  if (kind.includes('move') || kind.includes('drag')) { st().undo(); await quiet(3200); }
  return { ...n, sharp, gap, size: [e.lastResult?.width, e.lastResult?.height], canvas: [c.width, c.height] };
}

/**
 * At most: [scenes over a whole frame, millions of pixels of all scenes] per gesture, for a window of 1600 x 1000 at dpr 1 (what the
 * program needs now and a little more). Before 27 Dec 2026 one notch at S 2 was 6 scenes of 13.4 Mpx, five notches 12 and 26.7.
 */
const LIMITS = {
  'notch in, above 100 %': [1, 4], 'notch out, above 100 %': [1, 4],
  '5 notches in, above 100 %': [4, 15], '5 notches out, above 100 %': [4, 15],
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

const table = [];
for (const card of CARDS)
  await withDemo({ width: 1600, height: 1000, dpr }, async ({ page }) => {
    await dressCard(page, card);
    const id = card === 'crowded' ? 'c12' : 'l1';
    const at = await page.evaluate((id) => { const l = window.__store.getState().project.layers.find((x) => x.id === id); return [l.transform.x, l.transform.y]; }, id);
    const run = async (kind, zoom, name) => {
      const spec = { kind, zoom: zoom / dpr, cx: at[0], cy: at[1], id };
      const a = await page.evaluate(gesture, { ...spec, timed: false }), b = await page.evaluate(gesture, { ...spec, timed: true });
      const row = { card, gesture: name ?? kind, S: zoom, whole: a.whole, patch: a.patch, rest: a.rest, Mpx: +(a.px / 1e6).toFixed(2), capture: +(a.capPx / 1e6).toFixed(2), copy: +(a.copied / 1e6).toFixed(1), madeMB: Math.round(a.made / 1048576), shown: a.shown, stretch: +a.stretch.toFixed(5), gapMs: Math.round(a.gap), sharpMs: a.sharp === null ? null : Math.round(a.sharp), ms: +b.ms.toFixed(1) };
      table.push(row);
      const what = name ?? `${kind}, ${zoom < 1 ? 'below' : 'above'} 100 %`, lim = (dpr === 1 && (LIMITS[`${card}: ${what}`] ?? LIMITS[what])) || null;
      if (lim && !has('no-limits')) rep.check('G23', `${card}, S ${zoom}: ${name ?? kind}`, row.whole <= lim[0] && row.rest <= 1 && row.Mpx <= lim[1] && a.stretch <= 2 ** (1 / 8) + 1e-9, { ...row, limit: lim });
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
