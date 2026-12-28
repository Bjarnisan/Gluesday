#!/usr/bin/env node
/**
 * How long the hand waits: about twenty ordinary actions, on an ordinary card (the demo) and on a crowded one, each timed by
 *   any     ms until anything on screen changes (the card's picture, or the panels and the tool's own drawing)
 *   card    ms until the card's picture changes
 *   right   ms until nothing changes any more (the last picture or panel change)
 *   stop    the longest single task of the page's thread in that time (long tasks; under 50 ms shows as 0)
 * The clock starts at the input that asks for the thing: for a drag or a drawn line, `any` and `card` run from the first move
 * and `right` from the release (0: it was right when let go).
 *
 *   node tests/perf/actions.mjs --base http://127.0.0.1:5277 [--cpu 4] [--card ordinary|crowded|both] [--busy file.gluesday]
 *                               [--only drag,undo] [--reps 1] [--json out.json] [--no-look]
 *
 * --base is a test build (`npm run build:test`, `npm run preview:test`) or the dev server. --cpu slows the page's processor
 * with Chrome's Emulation.setCPUThrottlingRate; workers and the graphics card are NOT slowed by it. Without --busy the
 * crowded card is the demo card with 24 more pieces and two texts. --no-look takes no copy of the drawing per frame: on some
 * graphics chips (Snapdragon) the copy itself slows every frame; `card` is then not measured (`any` and `right` still are).
 */
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';

const opt = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const BASE = String(opt('base', 'http://localhost:5173')).replace(/\/$/, '');
const CPU = +opt('cpu', 1);
const CARDS = opt('card', 'both') === 'both' ? ['ordinary', 'crowded'] : [opt('card')];
const BUSY = opt('busy', '');
const ONLY = opt('only', '') ? opt('only').split(',') : null;
const REPS = +opt('reps', 1);
const OUT = opt('json', '');
const QUIET = +opt('quiet', 1500);
const BUILDS = process.argv.includes('--builds');
// (--soft: no graphics card, to try the script itself; its times mean nothing)
const SOFT = process.argv.includes('--soft');
const LOOK = !process.argv.includes('--no-look');

/** In the page: what changed when, and how long the thread was held. */
const PROBE = () => {
  const P = (window.__perf = { t0: 0, any: null, card: null, last: 0, stop: 0, pending: 0, hash: null, on: false });
  const changed = (t, card) => {
    if (!P.on || t < P.t0) return;
    if (P.any === null || t < P.any) P.any = t;
    if (card && (P.card === null || t < P.card)) P.card = t;
    P.last = Math.max(P.last, t);
  };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (P.on && e.startTime + e.duration > P.t0) P.stop = Math.max(P.stop, e.duration);
  }).observe({ type: 'longtask' });
  const painted = (fn) => requestAnimationFrame(() => setTimeout(() => fn(performance.now()), 0));
  P.watch = (copies) => {
    new MutationObserver(() => painted((t) => changed(t, false))).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    const off = new OffscreenCanvas(480, 300).getContext('2d', { willReadFrequently: true });
    const look = () => {
      const c = window.__engine.canvas;
      if (!c) return;
      P.pending++;
      // (a copy of the drawing as it is now; it resolves when the graphics card has drawn it)
      createImageBitmap(c, { resizeWidth: 480, resizeHeight: 300, resizeQuality: 'medium' }).then((bmp) => {
        const t = performance.now();
        off.clearRect(0, 0, 480, 300);
        off.drawImage(bmp, 0, 0);
        bmp.close();
        const d = new Uint32Array(off.getImageData(0, 0, 480, 300).data.buffer);
        let h = 2166136261;
        for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619);
        if (h !== P.hash) changed(t, true);
        P.hash = h;
        P.pending--;
      }, () => P.pending--);
    };
    if (copies) window.__engine.onFrame(look);
  };
  P.start = () => Object.assign(P, { on: true, t0: performance.now(), any: null, card: null, last: 0, stop: 0 });
  P.busy = () => {
    const s = window.__engine.getStatus();
    return !!(s.warming || s.building > 0 || s.finishing || P.pending > 0 || window.__store.getState().ui.busy || document.querySelector('.crumple-show'));
  };
  P.settle = (quiet, most) =>
    new Promise((done) => {
      const from = performance.now();
      let since = from;
      const tick = () => {
        const now = performance.now();
        if (P.busy()) since = now;
        else if (now - Math.max(since, P.last) > quiet) return done(true);
        if (now - from > most) return done(false);
        setTimeout(tick, 50);
      };
      tick();
    });
};

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: SOFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] : ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
const results = {};

async function open(kind) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(600000);
  page.on('pageerror', (e) => console.log(`page error: ${e.message.slice(0, 300)}`));
  // nothing is written to the computer's own cards
  await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
  await page.addInitScript(PROBE);
  await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
  await page.waitForFunction(() => window.__engine && window.__store && window.__store.getState().project.layers.length >= 7);
  await page.evaluate((copies) => window.__perf.watch(copies), LOOK);
  await settle(page, 2000);
  if (kind === 'crowded') await crowd(page);
  const cdp = await context.newCDPSession(page);
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  return { context, page };
}

const settle = (page, quiet = QUIET, most = 180000) => page.evaluate(([q, m]) => window.__perf.settle(q, m), [quiet, most]);

async function crowd(page) {
  if (BUSY) {
    const b64 = readFileSync(BUSY).toString('base64');
    const before = await page.evaluate(() => window.__store.getState().project.layers.length);
    await page.evaluate((b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], 'crowded.gluesday'));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, b64);
    await page.waitForFunction((n) => window.__store.getState().project.layers.length !== n, before);
  } else {
    await page.evaluate(() => {
      const S = window.__store;
      const p = structuredClone(S.getState().project);
      const W = p.canvas.widthPx, H = p.canvas.heightPx;
      const like = p.layers.filter((l) => l.kind === 'shape');
      const words = p.layers.filter((l) => l.kind === 'text');
      const add = (from, id, x, y, scale, rotation) => {
        const l = structuredClone(from);
        Object.assign(l, { id, seed: (l.seed + 977 * p.layers.length) >>> 0 });
        l.transform = { ...l.transform, x, y, scale, rotation };
        p.layers.push(l);
      };
      for (let i = 0; i < 24; i++) add(like[i % like.length], `crowd_s${i}`, W * (0.12 + 0.15 * (i % 6)), H * (0.1 + 0.19 * Math.floor(i / 6)), 0.35, (i % 7) * 0.13);
      for (let i = 0; i < 2; i++) add(words[i % words.length], `crowd_t${i}`, W / 2, H * (0.3 + 0.4 * i), 0.8, 0);
      S.getState().setProject(p, { resetHistory: true });
    });
  }
  await settle(page, 3000);
}

// ------------------------------------------------------------------------------------------------ what the actions use

const state = (page, fn, arg) => page.evaluate(fn, arg);
const card = (page) =>
  state(page, () => {
    const u = window.__store.getState().ui, r = window.__engine.canvas.getBoundingClientRect(), p = window.__store.getState().project;
    return { x: r.x + u.panX, y: r.y + u.panY, zoom: u.zoom, W: p.canvas.widthPx, H: p.canvas.heightPx };
  });
/** Page place of a point given as shares of the card. */
const at = async (page, fx, fy) => {
  const c = await card(page);
  return [c.x + fx * c.W * c.zoom, c.y + fy * c.H * c.zoom];
};
/** A piece to work on: the top one of the card that is a shape; picked. Its place on the page. */
async function piece(page, pick = true) {
  const id = await state(page, () => {
    const p = window.__store.getState().project;
    // (the demo's Gold star: its big pieces are taped down and do not slide)
    return (p.layers.find((l) => l.name === 'Gold star') ?? [...p.layers].reverse().find((l) => l.kind === 'shape')).id;
  });
  if (pick) await state(page, (id) => { window.__store.getState().setUi({ tool: 'select' }); window.__store.getState().select([id]); }, id);
  const c = await card(page);
  const t = await state(page, (id) => window.__store.getState().project.layers.find((l) => l.id === id).transform, id);
  return { id, x: c.x + t.x * c.zoom, y: c.y + t.y * c.zoom };
}
/** Picks the topmost piece of a kind. */
const pickKind = (page, kind) => state(page, (kind) => { const s = window.__store.getState(), l = [...s.project.layers].reverse().find((l) => l.kind === kind); s.setUi({ tool: 'select' }); s.select([l.id]); }, kind);
const clear = (page) => state(page, () => { window.__store.getState().setUi({ tool: 'select' }); window.__store.getState().select([]); });
const frameWait = (page, ms = 16) => page.waitForTimeout(ms);

/** Starts the clock, does `act`, waits until all is quiet; times from the start. */
async function timed(page, act) {
  await state(page, () => window.__perf.start());
  await act();
  const calm = await settle(page);
  return state(page, (calm) => {
    const P = window.__perf, from = (t) => (t === null || !t ? null : Math.round(t - P.t0));
    P.on = false;
    return { any: from(P.any), card: from(P.card), right: from(P.last), stop: Math.round(P.stop), ...(calm ? {} : { unfinished: true }) };
  }, calm);
}

/** A drag or a drawn line: `any` / `card` from the first move, `right` and `stop` from the release. */
async function gesture(page, from, points, step = 16) {
  await page.mouse.move(from[0], from[1]);
  await settle(page, 400);
  await page.mouse.down();
  await frameWait(page, 120);
  await state(page, () => window.__perf.start());
  for (const [x, y] of points) {
    await page.mouse.move(x, y);
    await frameWait(page, step);
  }
  await frameWait(page, 100);
  const released = await state(page, () => performance.now());
  await page.mouse.up();
  const calm = await settle(page);
  return state(page, ([released, calm]) => {
    const P = window.__perf, from = (t) => (t === null ? null : Math.round(t - P.t0));
    P.on = false;
    return { any: from(P.any), card: from(P.card), right: P.last > released ? Math.round(P.last - released) : 0, stop: Math.round(P.stop), ...(calm ? {} : { unfinished: true }) };
  }, [released, calm]);
}
const line = (from, to, n = 20) => Array.from({ length: n }, (_, i) => [from[0] + ((to[0] - from[0]) * (i + 1)) / n, from[1] + ((to[1] - from[1]) * (i + 1)) / n]);
const loop = (c, r, n = 40) => Array.from({ length: n }, (_, i) => { const a = ((i + 1) / n) * 2 * Math.PI; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; });
const undo = async (page) => { await state(page, () => window.__store.getState().undo()); await settle(page); };
const centreOf = (locator) => locator.boundingBox().then((b) => [b.x + b.width / 2, b.y + b.height / 2]);

/** Every action: `run` returns the times, `back` puts the card as it was (not timed). */
const ACTIONS = {
  pick: {
    run: async (page) => {
      await clear(page);
      const p = await piece(page, false);
      await page.mouse.move(p.x, p.y);
      await settle(page, 600);
      return timed(page, async () => { await page.mouse.down(); await page.mouse.up(); });
    },
  },
  drag: {
    run: async (page) => { const p = await piece(page); return gesture(page, [p.x, p.y], line([p.x, p.y], [p.x + 90, p.y + 50])); },
    back: undo,
  },
  turn: {
    run: async (page) => {
      await piece(page); await settle(page, 600);
      const h = await centreOf(page.locator('circle.vp-rot-pin').first());
      return gesture(page, h, line(h, [h[0] + 70, h[1] + 20]));
    },
    back: undo,
  },
  resize: {
    run: async (page) => {
      const p = await piece(page); await settle(page, 600);
      const h = await centreOf(page.locator('[data-handle="corner2"] rect.vp-hit').first());
      const k = 1.3;
      return gesture(page, h, line(h, [p.x + (h[0] - p.x) * k, p.y + (h[1] - p.y) * k]));
    },
    back: undo,
  },
  colour: {
    run: async (page) => {
      await pickKind(page, 'shape');
      await settle(page, 600);
      return timed(page, () => state(page, () => { const s = window.__store.getState(); s.updateLayer(s.selection[0], (l) => { l.fill = { ...l.fill, color: l.fill.color === '#2d5c88' ? '#b03a2e' : '#2d5c88' }; }); }));
    },
    back: undo,
  },
  slider: {
    run: async (page) => {
      await piece(page); await settle(page, 600);
      // a slider of the Cut section: the piece is cut anew
      const s = page.locator('.rp-props input[type=range][aria-label="Roughness"]').first();
      const any = (await s.count()) ? s : page.getByRole('slider', { name: /roughness/i }).first();
      await any.scrollIntoViewIfNeeded();
      const b = await any.boundingBox(), y = b.y + b.height / 2;
      const v = await any.evaluate((e) => (+e.value - +e.min) / (+e.max - +e.min || 1));
      const from = [b.x + 8 + v * (b.width - 16), y], to = [b.x + 8 + (v > 0.5 ? 0.15 : 0.85) * (b.width - 16), y];
      return gesture(page, from, line(from, to, 12), 30);
    },
    back: undo,
  },
  height: {
    run: async (page) => {
      await piece(page); await settle(page, 600);
      return timed(page, () => state(page, () => { const s = window.__store.getState(); s.updateLayer(s.selection[0], (l) => { l.elevationMm = l.elevationMm > 2 ? 0.5 : 4; }); }));
    },
    back: undo,
  },
  type: {
    run: async (page) => {
      await state(page, () => {
        const s = window.__store.getState(), l = [...s.project.layers].find((x) => x.kind === 'text' && !x.written);
        s.setUi({ tool: 'select', rightTab: 'layers' });
        s.select([l.id]);
      });
      await settle(page, 800);
      const box = page.locator('.rp-props textarea').first();
      await box.click();
      await page.keyboard.press('Control+End');
      await settle(page, 600);
      return timed(page, () => page.keyboard.type('s'));
    },
    back: undo,
  },
  cut: {
    run: async (page) => {
      await clear(page);
      await state(page, () => window.__store.getState().setUi({ tool: 'lasso' }));
      const c = await at(page, 0.3, 0.45), r = 90;
      return gesture(page, [c[0] + r, c[1]], loop(c, r), 12);
    },
    back: undo,
  },
  tear: {
    run: async (page) => {
      await piece(page); await settle(page, 600);
      return timed(page, () => state(page, () => { const s = window.__store.getState(); s.updateLayer(s.selection[0], (l) => { l.look = { ...l.look, cut: { ...l.look.cut, tool: 'torn' } }; }); }));
    },
    back: undo,
  },
  fold: {
    // one crease drawn across a piece
    run: async (page) => {
      const p = await piece(page); await settle(page, 600);
      const btn = page.getByRole('button', { name: /add one crease/i }).first();
      if (!(await btn.count())) return null;
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
      await settle(page, 600);
      return gesture(page, [p.x - 45, p.y - 20], line([p.x - 45, p.y - 20], [p.x + 45, p.y + 20], 10));
    },
    back: undo,
  },
  draw: {
    run: async (page) => {
      await clear(page);
      await state(page, () => window.__store.getState().setUi({ tool: 'glue' }));
      await settle(page, 600);
      const a = await at(page, 0.3, 0.82), b = await at(page, 0.62, 0.86);
      return gesture(page, a, line(a, b, 30));
    },
    back: undo,
  },
  tape: {
    run: async (page) => {
      await clear(page);
      await state(page, () => window.__store.getState().setUi({ tool: 'tape' }));
      await settle(page, 600);
      const a = await at(page, 0.55, 0.2), b = await at(page, 0.72, 0.3);
      return gesture(page, a, line(a, b, 16));
    },
    back: undo,
  },
  poke: {
    run: async (page) => {
      const p = await piece(page, false);
      await clear(page);
      await state(page, () => window.__store.getState().setUi({ tool: 'hole' }));
      await page.mouse.move(p.x, p.y);
      await settle(page, 600);
      return timed(page, async () => { await page.mouse.down(); await page.mouse.up(); });
    },
    back: undo,
  },
  delete: {
    run: async (page) => { await piece(page); await settle(page, 600); return timed(page, () => page.keyboard.press('Delete')); },
    back: undo,
  },
  undo10: {
    before: ten,
    run: async (page) => timed(page, async () => { for (let i = 0; i < 10; i++) { await page.keyboard.press('Control+z'); await frameWait(page, 30); } }),
  },
  redo10: {
    run: async (page) => timed(page, async () => { for (let i = 0; i < 10; i++) { await page.keyboard.press('Control+y'); await frameWait(page, 30); } }),
    back: async (page) => { await state(page, () => { const s = window.__store.getState(); for (let i = 0; i < 10; i++) s.undo(); }); await settle(page); },
  },
  undo1: {
    // one step back over a change that cut a piece anew
    before: async (page) => {
      await piece(page);
      await state(page, () => { const s = window.__store.getState(); s.updateLayer(s.selection[0], (l) => { l.seed += 1; }); });
      await settle(page);
    },
    run: async (page) => timed(page, () => page.keyboard.press('Control+z')),
  },
  redo1: {
    run: async (page) => timed(page, () => page.keyboard.press('Control+y')),
    back: undo,
  },
  panel: {
    run: async (page) => {
      await clear(page);
      await state(page, () => window.__store.getState().setUi({ rightTab: 'layers' }));
      await settle(page, 600);
      const tab = page.getByRole('tab', { name: /style/i }).first();
      return timed(page, () => tab.click());
    },
    back: async (page) => { await page.getByRole('tab', { name: /layers/i }).first().click(); await settle(page); },
  },
  view: {
    run: async (page) => {
      await clear(page);
      await settle(page, 600);
      return timed(page, () => state(page, () => window.__store.getState().setUi({ renderOn: false })));
    },
    back: async (page) => { await state(page, () => window.__store.getState().setUi({ renderOn: true })); await settle(page); },
  },
  save: {
    before: async (page) => {
      // a change first: what is saved is not what was last drawn for a file
      await piece(page);
      await state(page, () => { const s = window.__store.getState(); s.updateLayer(s.selection[0], (l) => { l.transform.x += 7; }); window.__store.setState({ savedName: 'perf' }); });
      await settle(page);
    },
    run: async (page) => {
      await state(page, () => window.__perf.start());
      let sent = null;
      const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().includes('/api/projects'), { timeout: 60000 }).then(() => state(page, () => Math.round(performance.now() - window.__perf.t0))).then((t) => (sent = t), () => {});
      const r = await timed(page, () => page.keyboard.press('Control+s'));
      await put;
      return { ...r, sent };
    },
    back: undo,
  },
};

async function ten(page) {
  const p = await piece(page);
  for (let i = 0; i < 10; i++) {
    await state(page, ([i, id]) => {
      const s = window.__store.getState();
      // moves, recuts and a colour, as a few minutes of work leave behind
      s.updateLayer(id, (l) => {
        if (i % 3 === 0) l.seed += 1;
        else if (i % 3 === 1) l.transform.x += 25;
        else l.transform.rotation += 0.06;
      });
    }, [i, p.id]);
    await settle(page, 400);
  }
}

try {
  for (const kind of CARDS) {
    const { context, page } = await open(kind);
    const n = await state(page, () => window.__store.getState().project.layers.length);
    console.log(`\n${kind} card, ${n} layers, processor x${CPU}`);
    console.log('action        any   card  right   stop');
    for (const [name, a] of Object.entries(ACTIONS)) {
      if (ONLY && !ONLY.includes(name)) continue;
      const rows = [];
      try {
        for (let i = 0; i < REPS; i++) {
          await a.before?.(page);
          await settle(page, 800);
          const made = await state(page, () => window.__engine.builder.timings.at(-1)?.start ?? 0);
          const r = await a.run(page);
          if (r && BUILDS) r.builds = await state(page, (made) => window.__engine.builder.timings.filter((t) => t.start > made).map((t) => `${t.layerId.slice(0, 8)} ${t.path}${t.preview ? ' preview' : ''} sources ${Math.round(t.sourcesMs)} cut ${Math.round(t.piecesMs)} all ${Math.round(t.totalMs)}`), made);
          if (r) rows.push(r);
          await a.back?.(page);
        }
      } catch (e) {
        console.log(`${name.padEnd(9)} FAILED ${e.message.split('\n')[0].slice(0, 200)}`);
        continue;
      }
      if (!rows.length) { console.log(`${name.padEnd(9)} not found`); continue; }
      const med = (k) => { const v = rows.map((r) => r[k]).filter((x) => x !== null && x !== undefined).sort((x, y) => x - y); return v.length ? v[v.length >> 1] : null; };
      const m = { any: med('any'), card: med('card'), right: med('right'), stop: med('stop'), ...(rows.some((r) => r.sent !== undefined) ? { sent: med('sent') } : {}), ...(rows.some((r) => r.unfinished) ? { unfinished: true } : {}) };
      (results[kind] ??= {})[name] = m;
      console.log(`${name.padEnd(9)} ${[m.any, m.card, m.right, m.stop].map((v) => String(v ?? '-').padStart(6)).join(' ')}${m.sent !== undefined ? `   file sent ${m.sent}` : ''}${m.unfinished ? '   (never quiet)' : ''}`);
      if (BUILDS) console.log('          builds:', rows.at(-1).builds?.join(' | ') || 'none');
      if (OUT) writeFileSync(OUT, JSON.stringify({ cpu: CPU, results }, null, 1));
    }
    await context.close();
  }
} finally {
  await browser.close();
}
