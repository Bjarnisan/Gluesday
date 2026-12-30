#!/usr/bin/env node
/**
 * The held-piece trial (render/heldAbove.ts): the piece is picked and the pictures are made while the hand rests, then one drag with
 * ?heldabove=1, and at three moments of it the picture as the trial draws it beside the exact one of the very same moment (the trial
 * switched off for one picture, drawn whole). At the end the last picture of the drag and the finished one after letting go.
 *
 *   node tests/perf/heldabove.mjs --base http://127.0.0.1:8768 --card packed.gluesday --out <dir> [--zoom 1] [--piece low|middle|top]
 *        [--see-through] (thin see-through sheets laid over too, for pictures)  [--no-shots] (times only)  [--finish] (page ms is then the
        chip's own time for the picture: a 1-pixel read before and after)  [--parts] (the page's time of each laid frame by method,
        and its GL work)
 *
 * Needs a test build (window.__engine). Moments: the first picture laid over (the change-over), and after 40 and 60 moves. Writes
 * <dir>/m<k>-trial.png and m<k>-exact.png (the view), and moments.json: where the pointer was, the pictures laid and the strips made so far.
 * Only the demo or the packed card: no picture of a card of one's own leaves the computer.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const flag = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
// (--far k: a drag k times as long, over the card's edge)
const FAR = +flag('far', '1');
// (--step ms: the wait between two moves of --grab; 0, as fast as the browser takes them)
const STEP = +flag('step', '16');
const BASE = flag('base', 'http://127.0.0.1:8768'), CARD = flag('card', 'packed.gluesday') /* or demo: the card the app opens with */, OUT = flag('out', 'heldabove-out');
const ZOOM = flag('zoom', '1') === 'fit' ? 'fit' : +flag('zoom', '1'), PIECE = flag('piece', 'low');
// (--want hot|bump|thin|glare: a piece with hot glue, a craft thing or a see-through sheet over it, or of glossy paper; --piece picks among
// those. --no-handles: the pick's frame and outlines are not in the pictures)
const WANT = flag('want', ''), INDEX = flag('index', '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server', '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
const moments = [];
try {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1130 }, deviceScaleFactor: 1.5 })).newPage();
  page.setDefaultTimeout(300000);
  if (process.argv.includes('--no-piece')) await page.addInitScript(() => { window.__heldNoPiece = true; });
  if (process.argv.includes('--finish')) await page.addInitScript(() => { window.__finish = true; });
  if (process.argv.includes('--see-through')) await page.addInitScript(() => { window.__heldSeeThrough = true; });
  // (--no-float: a chip without float targets, EXT_color_buffer_float: the trial is then off, the drag goes the earlier way)
  if (process.argv.includes('--no-float')) await page.addInitScript(() => { const P = WebGL2RenderingContext.prototype, g = P.getExtension; P.getExtension = function (n) { return n === 'EXT_color_buffer_float' ? null : g.call(this, n); }; });
  // (the page's errors, and what it logs as errors, all through the run: the check line counts them)
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
  await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
  await page.goto(`${BASE}/?demo=1&ids=fixed&level=all&heldabove=1`);
  await page.waitForFunction(() => window.__engine && window.__store?.getState().project.layers.length >= 7);
  const rest = async (ms) => {
    await page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.warming && !s.building && !s.finishing && !window.__engine.renderer.kit.pendingCount; }, null, { polling: 100 });
    await sleep(ms);
  };
  await rest(1500);
  if (CARD !== 'demo') await page.evaluate((b64) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'card.gluesday'));
    window.__was = window.__store.getState().project.id; window.__n0 = window.__store.getState().project.layers.length;
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, readFileSync(CARD).toString('base64'));
  if (CARD !== 'demo') await page.waitForFunction(() => { const p = window.__store.getState().project; return p.id !== window.__was || p.layers.length !== window.__n0; });
  // (on the demo card tape holds every piece, and a stuck piece may not be moved: here it may, and leaves no mark)
  // (--edit-mode m: the card's mode of moving, 'keep' leaves it as the card has it)
  else if (flag('edit-mode', 'dry-fit') !== 'keep') await page.evaluate((m) => window.__store.setState((s) => ({ project: { ...s.project, editMode: m } })), flag('edit-mode', 'dry-fit'));
  await rest(6000);
  // a piece low in the stack, in the middle or on top, at a place where it is the top-most layer
  if (process.argv.includes('--no-handles')) await page.addStyleTag({ content: '.vp-handles, .vp-sel, .vp-group-tag, .vp-guides, .vp-hud, .vp-cost { display: none !important; }' });
  // (--bump: a piece raised on foam pads, an opaque piece above it put half over it, the lower one dragged out from under it: the bump it
  // makes there. Made on purpose: on the cards as they are no opaque piece lies half over another)
  let index = INDEX, DX = 2, DY = 1.2;
  if (process.argv.includes('--bump')) {
    const b = await page.evaluate(() => {
      // (a build without seeThroughOf (main) takes every piece as opaque: see that the pair is the same as the trial's)
      const st = window.__store.getState(), p = st.project, ls = p.layers, e = window.__engine, W = p.canvas.widthPx, H = p.canvas.heightPx, see = e.renderer.constructor.seeThroughOf ?? (() => false);
      const RL = e.renderInput(p, false, false, true).layers, ix = new Map(RL.map((rl, j) => [rl.layer.id, j]));
      const solid = (l) => (l.kind === 'image' || l.kind === 'shape') && ix.has(l.id) && !see(RL[ix.get(l.id)], true);
      // (where each piece is seen, on a grid of the card)
      const seen = () => { const m = new Map(); for (let y = 0.005; y < 1; y += 0.01) for (let x = 0.005; x < 1; x += 0.01) { const id = e.hitTest(x * W, y * H); if (id) m.set(id, [...(m.get(id) ?? []), [x * W, y * H]]); } return m; };
      const pts = seen();
      let best = null;
      ls.forEach((lo, i) => ls.forEach((up, j) => {
        const a = pts.get(lo.id)?.length ?? 0, c = pts.get(up.id)?.length ?? 0;
        if (j > i && solid(lo) && solid(up) && a >= 20 && c >= a && (!best || a > best.a)) best = { i, j, a };
      }));
      if (!best) throw new Error('no opaque piece above one at least as large');
      const lo = ls[best.i], up = ls[best.j], was = pts.get(lo.id), G = (v, n) => Math.round(v / n * 100 - 0.5);
      // (the shift, in cells of the grid, that puts the upper one over half of the lower one; it goes out the other way, from the middle
      // of what is covered through the middle of the piece)
      const upAt = new Set(pts.get(up.id).map(([x, y]) => `${G(x, W)},${G(y, H)}`)), lc = was.map(([x, y]) => [G(x, W), G(y, H)]);
      let pick = null;
      for (let ky = -60; ky <= 60; ky++) for (let kx = -60; kx <= 60; kx++) {
        const cov = lc.filter(([x, y]) => upAt.has(`${x - kx},${y - ky}`));
        const score = Math.abs(cov.length / lc.length - 0.5) + Math.hypot(kx, ky) * 1e-4;
        if (cov.length && (!pick || score < pick.score)) pick = { score, kx, ky, cov };
      }
      const mid = (ps) => ps.reduce((m, [x, y]) => [m[0] + x / ps.length, m[1] + y / ps.length], [0, 0]), a = mid(lc), c = mid(pick.cov), n = Math.hypot(a[0] - c[0], a[1] - c[1]) || 1;
      const dx = (pick.kx * W) / 100, dy = (pick.ky * H) / 100, out = [(a[0] - c[0]) / n, (a[1] - c[1]) / n];
      // (set as it is: a move of a glued piece is refused by the store, which is not what is looked at here)
      window.__store.setState((s) => ({ project: { ...s.project, layers: s.project.layers.map((l) => (l.id === up.id ? { ...l, transform: { ...l.transform, x: l.transform.x + dx, y: l.transform.y + dy } } : l)) } }));
      st.updateLayer(lo.id, (d) => { d.elevationMm = 3; d.look = { ...(d.look ?? {}), glue: { ...(d.look?.glue ?? {}), type: 'foam-pads' } }; });
      return { i: best.i, j: best.j, was, up: up.id, dx: out[0], dy: out[1] };
    });
    index = String(b.i);
    [DX, DY] = [2.33 * b.dx, 2.33 * b.dy];
    await rest(4000);
    // (how much of the lower piece the upper one now covers, once the engine has the card)
    const under = await page.evaluate(({ was, up }) => was.filter(([x, y]) => window.__engine.hitTest(x, y) === up).length / was.length, b);
    console.log('bump', JSON.stringify({ i: b.i, j: b.j, under: +under.toFixed(2) }));
  }
  const pt = await page.evaluate(({ piece, zoom, want, index, overEdge }) => {
    const st = window.__store.getState(), p = st.project, ls = p.layers, W = p.canvas.widthPx, H = p.canvas.heightPx, at = new Map();
    for (let y = 0.03; y < 1; y += 0.02) for (let x = 0.03; x < 1; x += 0.02) { const id = window.__engine.hitTest(x * W, y * H); if (id) at.set(id, [...(at.get(id) ?? []), [x * W, y * H]]); }
    // (the middle one of the places where it is on top: away from its edges and the handles there)
    for (const [id, ps] of at) at.set(id, ps[ps.length >> 1]);
    // (each layer's box on the card as the renderer has it, glue and craft things too, Renderer.heldNow; by id, as the input may leave layers out)
    // (--index i: that layer of the card, as another run picked it: a build without seeThroughOf draws the very same piece)
    const r0 = window.__engine.renderer, RL = window.__engine.renderInput(p, false, false, true).layers, see = r0.constructor.seeThroughOf;
    const HB = r0.heldNow({ ...window.__engine.renderInput(p, false, false, true) }, r0.viewRegion ?? { scale: 1 }).boxes;
    const boxOf = (rl, j) => HB[j];
    const B = RL.map(boxOf), idx = new Map(RL.map((rl, j) => [rl.layer.id, j]));
    const over = (i, test) => { const k = idx.get(ls[i].id), b = B[k]; return k != null && RL.some((rl, j) => { const o = B[j]; return j > k && o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1] && test(rl); }); };
    const wants = {
      hot: (i) => over(i, (rl) => rl.layer.kind === 'glue' && rl.layer.glue === 'hot-glue'),
      bump: (i) => over(i, (rl) => rl.layer.kind === 'craft' || (rl.elevationMm ?? 0) >= 0.5 || rl.layer.look?.glue?.type === 'foam-pads'),
      thin: (i) => over(i, (rl) => see(rl)),
      none: () => false,
      glare: (i) => !!RL[idx.get(ls[i].id)]?.built?.pieces.some((q) => (q.paper?.gloss ?? 0) >= 0.3) && !over(i, (rl) => see(rl)),
    };
    const ok = ls.map((l, i) => ({ id: l.id, i, kind: l.kind })).filter((l) => (index !== '' ? l.i === +index : (l.kind === 'image' || l.kind === 'shape') && (!want || wants[want](l.i))) && at.has(l.id));
    if (!ok.length) {
      const n = Object.fromEntries(Object.keys(wants).map((k) => [k, ls.filter((l, i) => (l.kind === 'image' || l.kind === 'shape') && wants[k](i)).length]));
      throw new Error(`no piece with ${want} that is on top somewhere: pieces with each ${JSON.stringify(n)}, layers in the input ${RL.length} of ${ls.length}`);
    }
    const m = ok[Math.round(({ low: 0.1, middle: 0.5, top: 1 }[piece] ?? +piece) * (ok.length - 1))], c = at.get(m.id), r = window.__engine.canvas.getBoundingClientRect();
    // (--over-edge: the card's edge nearest to the piece, the way to it and how far (canvas px); zoomed in, the view looks half way there)
    const edge = [[-1, 0, c[0]], [1, 0, W - c[0]], [0, -1, c[1]], [0, 1, H - c[1]]].sort((p, q) => p[2] - q[2])[0], look = overEdge ? [c[0] + (edge[0] * edge[2]) / 2, c[1] + (edge[1] * edge[2]) / 2] : c;
    // (--zoom fit: the whole card in view, as zoomToFit has it, its margin 44)
    if (zoom === 'fit') { const z = Math.min((r.width - 88) / W, (r.height - 88) / H); st.setUi({ zoom: z, panX: (r.width - W * z) / 2, panY: (r.height - H * z) / 2, tool: 'select' }); }
    else st.setUi({ zoom, panX: r.width / 2 - look[0] * zoom, panY: r.height / 2 - look[1] * zoom, tool: 'select' });
    const u = window.__store.getState().ui;
    return { i: m.i, kind: m.kind, x: r.x + u.panX + c[0] * u.zoom, y: r.y + u.panY + c[1] * u.zoom, edge: [edge[0], edge[1], edge[2] * u.zoom] };
  }, { piece: PIECE, zoom: ZOOM, want: WANT, index, overEdge: process.argv.includes('--over-edge') });
  // (--over-edge: the moments' drag too goes to the card's nearest edge and 60 px past it)
  if (process.argv.includes('--over-edge')) [DX, DY] = [(pt.edge[0] * (pt.edge[2] + 60)) / (60 * FAR), (pt.edge[1] * (pt.edge[2] + 60)) / (60 * FAR)];
  // (--vellum: the piece itself lets light through, it has no pictures of its own; rested on long enough for all of its pictures)
  if (process.argv.includes('--vellum')) {
    await page.evaluate((i) => window.__store.setState((s) => ({ project: { ...s.project, layers: s.project.layers.map((l, j) => (j === i ? { ...l, look: { ...l.look, paper: { ...l.look?.paper, type: 'vellum' } } } : l)) } })), pt.i);
    await rest(8000);
    console.log('vellum', JSON.stringify(await page.evaluate((i) => { const e = window.__engine, p = window.__store.getState().project, rl = e.renderInput(p, false, false, true).layers.find((x) => x.layer.id === p.layers[i].id); return { kind: p.layers[i].kind, paper: p.layers[i].look?.paper, lets: !!rl && e.renderer.constructor.seeThroughOf(rl, true), pieces: rl?.built?.pieces.map((q) => q.look?.paper?.type) }; }, pt.i)));
  }
  await page.mouse.move(pt.x + 200, pt.y + 40);
  await rest(1500);
  // (--grab: a quick grab and pull, the way people drag: pressed on the piece and moved at once, not picked first; every picture of the
  // first 0.5 s, its page and chip ms, and the time between pictures; works on a build without the trial too)
  if (process.argv.includes('--grab')) {
    await page.mouse.move(pt.x, pt.y);
    await rest(1000);
    await page.evaluate((split) => {
      const r = window.__engine.renderer, gl = r.kit.gl, T = (window.__G = []);
      // (a picture: renderView, or render() with the whole card in view; the outermost only)
      let depth = 0;
      const each = (was) => function (...a) {
        if (depth) return was.apply(this, a);
        depth++;
        const h = this.heldAbove, moved = h?.moved ?? 0, t0 = performance.now();
        let out;
        try { out = was.apply(this, a); } finally { depth--; }
        const t1 = performance.now();
        const e = { t0, t1, page: t1 - t0, how: (h?.moved ?? 0) > moved || this.heldLaidLast ? 'moved' : 'other', chip: null, not: (h?.moved ?? 0) > moved || this.heldLaidLast ? '' : `${this.heldMoveNot}|${h?.why}|${h?.shiftNot ?? ''}` };
        this.heldMoveNot = '';
        T.push(e);
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED ? ((e.chip = performance.now() - t1), gl.deleteSync(sync)) : setTimeout(poll, 1));
        poll();
        return out;
      };
      r.renderView = each(r.renderView);
      r.render = each(r.render);
      // (--copies: every copy of the heights or the colour made for a layer to read, by who asked, whole frame or a box, and its px)
      // (--skip-copies h|c|hc: a measurement only, the picture is wrong: the copies of the heights (h) and/or the colour (c) left out)
      if (split?.skip) for (const [c, k] of [['h', 'copyHeight'], ['c', 'copyColor']]) if (split.skip.includes(c)) r[k] = function () {};
      if (split?.copies) {
        const K = (window.__K = { pics: 0, by: {} });
        for (const k of ['copyHeight', 'copyColor']) {
          const fn = r[k];
          r[k] = function (f, box, ...a) {
            const at = new Error().stack.split('\n')[2].trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\/assets\//, '').replace(/\)$/, '');
            const whole = !box || (box[0] <= 0 && box[1] <= 0 && box[2] >= f.w && box[3] >= f.h), px = box ? Math.max(0, box[2] - box[0]) * Math.max(0, box[3] - box[1]) : f.w * f.h;
            const e = (K.by[`${k} ${whole ? 'WHOLE' : 'box'} ${at}`] ??= [0, 0]);
            e[0]++; e[1] += px;
            return fn.call(this, f, box, ...a);
          };
        }
      }
      // (--chip-split: the chip's time of each part of the pictures made at the press, the chip waited for around each; slows them down)
      // (--cap-split: the chip's time of each part of the finish of a picture laid over, by fences between them)
      if (split?.cap) {
        const opt = r.optical(), C = (window.__C = []), on = { now: null };
        const fence = (k) => on.now && on.now.push([k, gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)]);
        for (const k of ['linPass', 'glowChain', 'inBoxes', 'marks']) { const fn = opt[k]; if (fn) opt[k] = function (...a) { const out = fn.apply(this, a); fence(k); return out; }; }
        // (and what puts it on the screen: the desk and the card on it, every picture)
        const pr = r.present;
        r.present = function (...a) {
          if (!on.list) return pr.apply(this, a);
          gl.flush(); const F = [['before', gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)]];
          const out = pr.apply(this, a);
          F.push(['present', gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)]); gl.flush();
          if (C.length < 24) { const t = performance.now(), S = F.map(([k]) => [k, null]); C.push(S); const poll = () => { let left = 0; F.forEach(([, f], n) => { if (S[n][1] == null) { if (gl.getSyncParameter(f, gl.SYNC_STATUS) === gl.SIGNALED) S[n][1] = +(performance.now() - t).toFixed(1); else left++; } }); if (left) setTimeout(poll, 0); }; poll(); }
          return out;
        };
        on.list = true;
        const hm = r.heldMove;
        r.heldMove = function (...a) {
          on.now = []; fence('start');
          const out = hm.apply(this, a), F = on.now; on.now = null;
          if (F.length > 1 && C.length < 12) {
            gl.flush(); const t = performance.now(), S = F.map(([k]) => [k, null]); C.push(S);
            const poll = () => { let left = 0; F.forEach(([, f], n) => { if (S[n][1] == null) { if (gl.getSyncParameter(f, gl.SYNC_STATUS) === gl.SIGNALED) S[n][1] = +(performance.now() - t).toFixed(1); else left++; } }); if (left) setTimeout(poll, 0); };
            poll();
          }
          return out;
        };
      }
      // (--gpu-time: the chip's own time of the picture and of putting it on the screen, by timer queries where the browser has them)
      if (split?.gpuTime) {
        const X = gl.getExtension('EXT_disjoint_timer_query_webgl2'), Q = (window.__Q = { ext: !!X, pic: [], present: [] }), open = [];
        if (X) {
          // (the outermost only: one query at a time; render() is the picture with the whole card in view)
          let depth = 0;
          const timed = (fn, list) => function (...a) { if (depth) return fn.apply(this, a); depth++; const q = gl.createQuery(); gl.beginQuery(X.TIME_ELAPSED_EXT, q); try { return fn.apply(this, a); } finally { gl.endQuery(X.TIME_ELAPSED_EXT); open.push([q, list]); depth--; } };
          r.renderView = timed(r.renderView, Q.pic);
          r.render = timed(r.render, Q.pic);
          r.present = timed(r.present, Q.present);
          setInterval(() => { for (let i = open.length - 1; i >= 0; i--) { const [q, list] = open[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(X.GPU_DISJOINT_EXT)) list.push(+(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6).toFixed(2)); gl.deleteQuery(q); open.splice(i, 1); } } }, 5);
        }
      }
      // (--make-split: the chip's and the page's time of each part of making the pictures: the scene under the piece, keeping it, the piece and
      // what lies above in the first picture, the second picture, and the rest (putting aside, the frame put together again); not with --gpu-time)
      if (split?.makeSplit) {
        const X = gl.getExtension('EXT_disjoint_timer_query_webgl2'), M = (window.__MS = { ext: !!X, gpu: {}, page: {}, n: 0 }), open = [];
        let cur = null, t = 0;
        const swap = (k) => {
          const now = performance.now();
          if (cur) { if (X) gl.endQuery(X.TIME_ELAPSED_EXT), open.push([cur.q, cur.k]); M.page[cur.k] = (M.page[cur.k] ?? 0) + now - t; }
          cur = k && { k, q: X ? gl.createQuery() : null };
          if (cur && X) gl.beginQuery(X.TIME_ELAPSED_EXT, cur.q);
          t = now;
        };
        const hs = r.heldStrip;
        r.heldStrip = function (...a) { M.n++; swap('rest'); try { return hs.apply(this, a); } finally { swap(null); } };
        const ds = r.drawScene;
        r.drawScene = function (...a) { const mk = this.heldAbove?.making; if (!mk || !cur) return ds.apply(this, a); swap(mk.onto ? 'second picture' : 'under the piece'); try { return ds.apply(this, a); } finally { swap('rest'); } };
        const ku = r.keepUnder;
        r.keepUnder = function (...a) { const on = cur && this.heldAbove?.making; if (on) swap('kept'); try { return ku.apply(this, a); } finally { if (on) swap('piece and above'); } };
        if (X) setInterval(() => { for (let i = open.length - 1; i >= 0; i--) { const [q, k] = open[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(X.GPU_DISJOINT_EXT)) M.gpu[k] = (M.gpu[k] ?? 0) + gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); open.splice(i, 1); } } }, 5);
      }
      // (--trace, with --chip-split and --grab: what the held piece did at each call, and its state before and after, for finding out why a
      // drag went the way it went; printed as 'held-trace' after each grab)
      if (split?.trace) {
        const TR = (window.__TR = []), t0 = () => +(performance.now() % 100000).toFixed(1), st = (o) => ({ ready: o.heldAbove?.ready(), made: o.heldMade, past: o.heldPast, why: o.heldAbove?.why, card: o.heldCard?.map(Math.round), shown: o.drawnShown?.map(Math.round), not: o.heldMoveNot });
        for (const k of ['heldAllNow', 'heldInputFor', 'heldStrip', 'render', 'renderView']) {
          const fn = r[k];
          if (!fn) continue;
          r[k] = function (...a) { const b = st(this); const out = fn.apply(this, a); TR.push([t0(), k, k === 'heldAllNow' || k === 'heldStrip' ? ((k === 'heldAllNow' ? a[0] : undefined) ?? new Error().stack.split('\n').slice(2, 6).map((x) => x.trim().slice(0, 60)).join(' < ')) : k === 'heldInputFor' ? out?.quick : k === 'render' || k === 'renderView' ? this.heldLaidLast : '', b, st(this)]); return out; };
        }
        window.addEventListener('pointerdown', () => TR.push([t0(), 'down']), true);
      }
      // (--region: the part of the frame finished again after each picture laid over: its share of the frame, and how far the look reaches)
      if (split?.region) {
        const rr = r.renderRegion, A = (window.__A = []);
        r.renderRegion = function (...a) { const out = a[7], f = a[2]; if (out && f === this.viewFrame) A.push([this.heldReach?.px, +(out.reduce((s, b) => s + (b[2] - b[0]) * (b[3] - b[1]), 0) / (f.w * f.h)).toFixed(2), out.length]); return rr.apply(this, a); };
      }
      if (split) {
        // (a fence after each part; the chip passes them in order, the time each is passed tells what the part took there)
        const F = [], mark = (k) => F.push([k, gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)]);
        const after = (k, fn) => function (...a) { const out = fn.apply(this, a); if (this.heldAbove?.making || k === 'target') mark(k); return out; };
        r.drawScene = after('scene', r.drawScene);
        if (split.deep) {
          const making = () => r.heldAbove?.making;
          const deep = (o, k, label) => { const fn = o[k]; o[k] = function (...a) { const out = fn.apply(this, a); if (making()) mark(label); return out; }; };
          for (const k of ['drawCard', 'drawPiece', 'copyHeight', 'restoreUnder', 'keepUnder', 'putIn']) deep(r, k, k);
          for (const k of Object.getOwnPropertyNames(Object.getPrototypeOf(r.glue))) if (k !== 'constructor' && typeof r.glue[k] === 'function') deep(r.glue, k, 'glue.' + k);
        }
        r.kit.target = after('target', r.kit.target);
        const all0 = r.heldAllNow;
        r.heldAllNow = function (...a) {
          F.length = 0; mark('start');
          // (--touch: the new pictures written once, all of them, before they are drawn into: what their first use costs the chip)
          const ha = this.heldAbove;
          if (split.touch && ha && !ha.__touch) {
            const ns = ha.nextStrip;
            ha.__touch = true;
            ha.nextStrip = function (...a) { const out = ns.apply(this, a); const as = r.asideFor(r.viewFrame.w, r.viewFrame.h); for (const t of [this.c, this.mc, this.below, this.p0, this.p1, as.acc, as.out]) if (t) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); mark('touch'); return out; };
          }
          let out = all0.apply(this, a);
          // (--twice: made once more right away, into the same pictures: what the second costs is without anything new to set up)
          if (split.twice && this.heldAbove) { mark('again'); this.heldAbove.rows = 0; out = all0.apply(this, a); }
          gl.flush();
          const t = performance.now(), S = (window.__S = F.map(([k]) => [k, null]));
          const poll = () => { let left = 0; F.forEach(([, f], n) => { if (S[n][1] == null) { if (gl.getSyncParameter(f, gl.SYNC_STATUS) === gl.SIGNALED) S[n][1] = +(performance.now() - t).toFixed(1); else left++; } }); if (left) setTimeout(poll, 0); };
          poll();
          return out;
        };
      }
      // (--whole-check: the frame's scene before the pictures are made at once and after it is put together again from them)
      if (split?.wholeCheck) {
        const w0 = r.heldAllNow;
        r.heldAllNow = function (...a) {
          const f = this.viewFrame, read = () => { const a = new Float32Array(f.w * f.h * 4); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f.acc.fbo); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, f.w, f.h, gl.RGBA, gl.FLOAT, a); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); return a; };
          let before = f && read(), out = w0.apply(this, a), after = f && read();
          // (--fresh: against the scene drawn again the usual way from the same input, not against the frame as it was before)
          if (f && split.fresh && this.heldInput) { const ha = this.heldAbove, use = ha.use; ha.use = null; this.drawScene(this.heldInput, this.viewRegion, f); ha.use = use; before = after; after = read(); }
          if (f) {
            const ch = [0, 1, 2, 3].map(() => ({ max: 0, over: 0, x0: 1e9, y0: 1e9, x1: -1, y1: -1 }));
            for (let i = 0; i < before.length; i++) { const c = ch[i & 3], d = Math.abs(before[i] - after[i]); if (d > c.max) c.max = d; if (d > 1 / 512) { c.over++; const px = i >> 2, x = px % f.w, y = (px / f.w) | 0; c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); } }
            const pb = this.heldAbove.pieceBox, G = 96, grid = new Array(G * G).fill(0);
            for (let i = 0; i < before.length; i += 4) { const d = Math.max(Math.abs(before[i] - after[i]), Math.abs(before[i + 1] - after[i + 1]), Math.abs(before[i + 2] - after[i + 2])); if (d > 1 / 512) { const px = i >> 2, x = px % f.w, y = (px / f.w) | 0; grid[((y * G / f.h) | 0) * G + ((x * G / f.w) | 0)]++; } }
            window.__WG = grid;
            // (which layers the difference lies in: per layer above the piece, the share of its box that differs)
            const r = this.viewRegion, kx = r.w / (r.cx1 - r.cx0), ky = r.h / (r.cy1 - r.cy0), inp = this.heldInput, HB = this.heldNow({ ...inp }, r).boxes, lo = this.heldAbove.runNow()?.lo ?? 0;
            const bad = new Uint8Array(f.w * f.h);
            for (let i = 0; i < before.length; i += 4) bad[i >> 2] = Math.max(Math.abs(before[i] - after[i]), Math.abs(before[i + 1] - after[i + 1]), Math.abs(before[i + 2] - after[i + 2])) > 1 / 64 ? 1 : 0;
            window.__WL = inp.layers.map((rl, j) => {
              const b = HB[j]; if (!b) return null;
              const x0 = Math.max(0, Math.floor((b[0] - r.cx0) * kx)), x1 = Math.min(f.w, Math.ceil((b[2] - r.cx0) * kx)), y0 = Math.max(0, Math.floor((b[1] - r.cy0) * ky)), y1 = Math.min(f.h, Math.ceil((b[3] - r.cy0) * ky));
              let n = 0, all = 0; for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { all++; n += bad[(f.h - 1 - y) * f.w + x] || bad[y * f.w + x]; }
              const q = rl.built?.pieces?.[0];
              return { j, above: j > lo, kind: rl.layer.kind + (rl.layer.glue ? ' ' + rl.layer.glue : '') + (rl.layer.craft ? ' ' + rl.layer.craft : ''), paper: q?.paper?.type ?? q?.look?.paper ?? '', share: all ? +(n / all).toFixed(3) : 0 };
            }).filter((x) => x && x.share > 0.15).sort((p, q) => q.share - p.share).slice(0, 25);
            window.__W = { w: f.w, h: f.h, piece: pb, ch: ch.map((c) => ({ ...c, max: +c.max.toFixed(4) })) };
          }
          return out;
        };
      }
      // (the pictures made at the press, as one more entry: how long they hold the page and the chip)
      const all = r.heldAllNow;
      if (all) r.heldAllNow = function (...a) {
        const t0 = performance.now(), out = all.apply(this, a), t1 = performance.now(), e = { t0, t1, page: t1 - t0, chip: null };
        window.__P = e;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED ? ((e.chip = performance.now() - t1), gl.deleteSync(sync)) : setTimeout(poll, 1));
        poll();
        return out;
      };
    }, process.argv.includes('--chip-split') && { twice: process.argv.includes('--twice'), touch: process.argv.includes('--touch'), deep: process.argv.includes('--deep'), region: process.argv.includes('--region'), wholeCheck: process.argv.includes('--whole-check'), fresh: process.argv.includes('--fresh'), cap: process.argv.includes('--cap-split'), gpuTime: process.argv.includes('--gpu-time'), makeSplit: process.argv.includes('--make-split'), trace: process.argv.includes('--trace'), copies: process.argv.includes('--copies'), skip: flag('skip-copies', '') });
    // (--rounds n: grabbed n times in the same page, there and back: what the first grab of a page costs once, and every one after)
    const rounds = +flag('rounds', '1');
    // (each of the 60 moves: 3 and 2 px; --over-edge: towards the card's nearest edge, the pointer 60 px past it at the end)
    const V = process.argv.includes('--over-edge') ? [(pt.edge[0] * (pt.edge[2] + 60)) / 60, (pt.edge[1] * (pt.edge[2] + 60)) / 60] : [3, 2];
    for (let round = 0; round < rounds; round++) {
      const way = round % 2 ? -1 : 1, at = round % 2 ? { x: pt.x + 60 * V[0], y: pt.y + 60 * V[1] } : pt;
      await page.mouse.move(at.x, at.y);
      await rest(1000);
      await page.evaluate(() => { window.__G.length = 0; window.__P = null; if (window.__engine.renderer.heldAllMs) window.__engine.renderer.heldAllMs.length = 0; });
      // (the page's own frames from just before the press: --click, a press let go at once, shows what a press costs that is no drag)
      const click = process.argv.includes('--click');
      await page.evaluate(() => { const M = (window.__M = []); if (!window.__onMove) (window.__onMove = true), addEventListener('pointermove', (e) => window.__M.push(e.timeStamp), true); });
      await page.evaluate(() => { const R = (window.__R = []), end = performance.now() + 600, f = (t) => (R.push(t), t < end && requestAnimationFrame(f)); requestAnimationFrame(f); });
      // (GPU memory in MB, as the renderer counts it: all of it, the held pictures among it, and the place a part is put aside while drawn)
      const mem = () => page.evaluate(() => {
        const r = window.__engine.renderer, a = r.gpuAccounting(), MB = 1 << 20;
        return { total: Math.round(a.steadyBytes / MB), peak: Math.round(a.peakBytes / MB), held: Math.round((a.byKind.held ?? 0) / MB), by: Object.fromEntries(Object.entries(a.byKind).map(([k, v]) => [k, Math.round(v / MB)]).filter(([, v]) => v)), aside: r.aside ? Math.round((r.aside.w * r.aside.h * (r.floatTargets ? 20 : 12)) / MB) : 0 };
      });
      const memRest = await mem();
      // (--canvases: which 2D canvases are drawn into during the drag, how often, and the page ms it takes)
      if (process.argv.includes('--canvases')) await page.evaluate(() => {
        const D = (window.__D = {}), P = CanvasRenderingContext2D.prototype;
        if (P.__counted) return;
        P.__counted = true;
        for (const k of ['drawImage', 'clearRect', 'fillRect', 'putImageData', 'fill', 'stroke']) { const fn = P[k]; P[k] = function (...a) { const c = this.canvas, key = `${c.className || 'off'} ${c.width}x${c.height} ${k}`, t = performance.now(), out = fn.apply(this, a); const e = (window.__D[key] ??= [0, 0]); e[0]++; e[1] += performance.now() - t; return out; }; }
      });
      if (process.argv.includes('--canvases')) await page.evaluate(() => { for (const k of Object.keys(window.__D)) delete window.__D[k]; });
      // (--queued n: a measurement only: so many pictures may be on their way through the chip at once, Engine.debugFlags.mostQueued)
      if (flag('queued', '')) await page.evaluate((n) => (window.__engine.constructor.debugFlags.mostQueued = n), +flag('queued', ''));
      // (--no-desk: a measurement only: the desk's canvases hidden, to see what putting them on the screen costs the pictures)
      if (process.argv.includes('--no-desk')) await page.addStyleTag({ content: '.desk-canvas { display: none !important; }' });
      // (--no-carry: a measurement only: the overlay's lifted shadow not drawn, to see what it costs the pictures)
      if (process.argv.includes('--no-carry')) await page.evaluate(() => {
        const P = CanvasRenderingContext2D.prototype, v = document.querySelector('.viewport-canvas');
        for (const k of ['drawImage', 'clearRect']) { const fn = P[k]; P[k] = function (...a) { const c = this.canvas; if (c.isConnected && !c.className && c.width === v.width && c.height === v.height) return; return fn.apply(this, a); }; }
      });
      const down = await page.evaluate(() => performance.now());
      await page.mouse.down();
      if (click) await page.mouse.up();
      for (let s = 1; s <= (click ? 0 : 60); s++) {
        await page.mouse.move(at.x + way * V[0] * s, at.y + way * V[1] * s);
        if (STEP) await sleep(STEP);
      }
      await sleep(300);
      const memHeld = await mem();
      // (--canvases: every canvas of the page while the piece is held, its size and how often it was drawn into in the last 0.5 s)
      if (process.argv.includes('--canvases')) console.log('drawn', JSON.stringify(await page.evaluate(() => Object.fromEntries(Object.entries(window.__D).map(([k, v]) => [k, [v[0], +v[1].toFixed(1)]])))));
      if (process.argv.includes('--canvases')) console.log('canvases', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => ({ cls: c.className || c.parentElement?.className, w: c.width, h: c.height, shown: getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().width > 0, ctx: c.__ctxKind })))));
      // (--grey: how far what lies above and the piece's own pictures, onto 0 against onto 1, differ from channel to channel and in alpha)
      if (process.argv.includes('--grey')) console.log('grey', JSON.stringify(await page.evaluate(() => {
        const r = window.__engine.renderer, gl = r.kit.gl, h = r.heldAbove;
        const read = (t) => { const w = t.width ?? t.w, H = t.height ?? t.h, a = new Float32Array(w * H * 4); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.fbo); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, w, H, gl.RGBA, gl.FLOAT, a); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); return a; };
        const pair = (t0, t1) => {
          const a = read(t0), b = read(t1); let spread = 0, aMin = 9, aMax = -9, a1Min = 9, over1 = 0, neg = 0;
          for (let i = 0; i < a.length; i += 4) {
            const d0 = b[i] - a[i], d1 = b[i + 1] - a[i + 1], d2 = b[i + 2] - a[i + 2];
            spread = Math.max(spread, Math.max(d0, d1, d2) - Math.min(d0, d1, d2));
            aMin = Math.min(aMin, a[i + 3]); aMax = Math.max(aMax, a[i + 3]); a1Min = Math.min(a1Min, b[i + 3]);
            if (Math.max(a[i], a[i + 1], a[i + 2]) > 1) over1++;
            if (Math.min(d0, d1, d2) < -1e-3) neg++;
          }
          return { spread: +spread.toFixed(4), alpha0: [+aMin.toFixed(3), +aMax.toFixed(3)], alpha1Min: +a1Min.toFixed(3), over1, neg };
        };
        const sz = (t, w, H) => Object.assign(t, { w, h: H });
        const f = r.viewFrame, pb = h.pieceBox;
        return { above: pair(sz(h.c, f.w, f.h), sz(h.mc, f.w, f.h)), piece: pair(sz(h.p0, pb[2] - pb[0], pb[3] - pb[1]), sz(h.p1, pb[2] - pb[0], pb[3] - pb[1])) };
      })));
      const G = await page.evaluate((d) => window.__G.filter((e) => e.t0 >= d && e.t0 < d + 500), down);
      await page.mouse.up();
      const med = (xs) => { const v = xs.filter((x) => x != null).sort((p, q) => p - q); return v.length ? +v[v.length >> 1].toFixed(1) : null; };
      const max = (xs) => { const v = xs.filter((x) => x != null); return v.length ? +Math.max(...v).toFixed(1) : null; };
      const gaps = G.slice(1).map((e, i) => e.t1 - G[i].t1), first = G[0] ? +(G[0].t1 - down).toFixed(1) : null;
      const P = await page.evaluate((d) => window.__P && { at: +(window.__P.t0 - d).toFixed(1), page: +window.__P.page.toFixed(1), chip: window.__P.chip && +window.__P.chip.toFixed(1) }, down);
      if (process.argv.includes('--copies')) console.log('copies', JSON.stringify(await page.evaluate(() => { const K = window.__K, n = window.__G.length || 1; return { pictures: window.__G.length, perPicture: Object.fromEntries(Object.entries(K.by).sort((a, b) => b[1][1] - a[1][1]).map(([k, [c, px]]) => [k, [+(c / n).toFixed(2), +(px / n / 1e6).toFixed(2)]])) }; })));
    if (process.argv.includes('--gpu-time')) console.log('gputime', JSON.stringify(await page.evaluate(() => { const q = window.__Q, md = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? [s[s.length >> 1], s[s.length - 1], s.length] : null; }; return { ext: q.ext, pic: md(q.pic), present: md(q.present) }; })));
    if (process.argv.includes('--trace')) console.log('held-trace', JSON.stringify(await page.evaluate(() => window.__TR.splice(0))));
    if (process.argv.includes('--make-split')) console.log('make', JSON.stringify(await page.evaluate(() => { const M = window.__MS, r = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(1)])); return { ext: M.ext, strips: M.n, gpu: r(M.gpu), page: r(M.page) }; })));
    if (process.argv.includes('--cap-split')) console.log('cap', JSON.stringify(await page.evaluate(() => window.__C)));
    if (process.argv.includes('--whole-check')) console.log('whole', JSON.stringify(await page.evaluate(() => window.__W)));
    if (process.argv.includes('--whole-check')) console.log('wlayers', JSON.stringify(await page.evaluate(() => window.__WL)));
    if (process.argv.includes('--whole-check')) console.log('wgrid', JSON.stringify(await page.evaluate(() => window.__WG)));
    if (process.argv.includes('--region')) console.log('region', JSON.stringify(await page.evaluate(() => window.__A.slice(0, 6))));
    if (process.argv.includes('--chip-split')) console.log('split', JSON.stringify(await page.evaluate(() => { const S = window.__S ?? [], o = {}; S.forEach(([k, t], n) => { const d = n ? t - S[n - 1][1] : 0; (o[k] ??= [0, 0]); o[k][0] = +(o[k][0] + d).toFixed(1); o[k][1]++; }); return o; })));
      const held = await page.evaluate(() => ({ allMs: window.__engine.renderer.heldAllMs?.map((x) => +x.toFixed(1)), waits: window.__engine.renderer.heldWaits }));
      const M = await page.evaluate((d) => window.__M.filter((t) => t >= d && t < d + 500), down), moves = M.slice(1).map((t, i) => t - M[i]);
      const R = await page.evaluate((d) => window.__R.filter((t) => t >= d - 20 && t < d + 500), down), frames = R.slice(1).map((t, i) => t - R[i]);
      console.log(`grab${rounds > 1 ? round : ''}`, JSON.stringify({ hows: G.reduce((o, e) => ((o[e.how] = [...(o[e.how] ?? []), Math.round(e.chip ?? -1)]), o), {}), moveMed: med(moves), moves: M.length, memRest, memHeld, frameMax: max(frames), frameMed: med(frames), press: P, seq: G.slice(0, 6).map((e) => [+(e.t1 - down).toFixed(0), +e.page.toFixed(0), e.chip && +e.chip.toFixed(0)]), ...held, pictures: G.length, moved: G.filter((e) => e.how === 'moved').length, not: G.reduce((o, e) => (e.not && (o[e.not] = (o[e.not] ?? 0) + 1), o), {}), firstMs: first, pageMed: med(G.map((e) => e.page)), pageMax: max(G.map((e) => e.page)), chipMed: med(G.map((e) => e.chip)), chipMax: max(G.map((e) => e.chip)), gapMed: med(gaps), gapMax: max(gaps) }));
      // (--deselect: nothing stays picked between rounds, so no picture is made while the hand rests: each press makes them all)
      if (process.argv.includes('--deselect')) await page.evaluate(() => window.__store.getState().select([]));
      await sleep(1500);
    }
    await browser.close();
    process.exit(0);
  }
  // picked (a click), and the pictures made while the hand rests
  await page.mouse.move(pt.x, pt.y);
  const pickedAt = await page.evaluate(() => performance.now());
  await page.mouse.down();
  await page.mouse.up();
  const ready = await page.waitForFunction(() => { const r = window.__engine.renderer, h = r.heldAbove; return h && (h.c && h.rows >= h.c.height ? { at: performance.now(), stripMs: r.heldStripMs.map((x) => +x.toFixed(1)), waits: r.heldWaits, bytes: h.bytes() } : h.why === 'see-through sheet above' || h.why === 'nothing above' ? { why: h.why, stopAt: h.stopAt } : null); }, null, { polling: 20, timeout: 20000 }).then((h) => h.jsonValue(), () => null);
  const ahead = ready && { readyMs: ready.at ? Math.round(ready.at - pickedAt) : null, ...ready, at: undefined };
  // what lies over the piece (kinds; hot glue told apart), for the pictures of letting go
  const over = await page.evaluate((i) => {
    const H = window.__engine.renderer.viewFrame?.held, b = H?.boxes[i];
    if (!b) return null;
    const kinds = {};
    H.layers.forEach((rl, j) => {
      const o = H.boxes[j];
      if (j <= i || o[0] >= b[2] || o[2] <= b[0] || o[1] >= b[3] || o[3] <= b[1]) return;
      const k = rl.layer.kind === 'glue' ? `glue ${rl.layer.glue}` : rl.layer.kind;
      kinds[k] = (kinds[k] ?? 0) + 1;
    });
    return kinds;
  }, pt.i);
  console.log('ahead', JSON.stringify(ahead), 'over', JSON.stringify(over));
  await sleep(300);
  // every picture of the drag: page ms, how (laid over, a strip made, or the exact way), and when the chip had done it (a fence)
  // (--metrics: the page's own time per move from the browser's counters, nothing else running in it: no timing of the pictures)
  const METRICS = process.argv.includes('--metrics');
  if (!METRICS) await page.evaluate(() => {
    const r = window.__engine.renderer, gl = r.kit.gl, T = (window.__T = []);
    window.__whyNot = {};
    // (a picture: renderView, or render() with the whole card in view; the outermost only)
    let depth = 0;
    // (--finish: the chip's own time for a picture, a 1-pixel read before and after it; it holds the page up, so only for that)
    const px = new Uint8Array(4), finish = () => { const rf = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rf); };
    const each = (was) => function (...a) {
      if (depth) return was.apply(this, a);
      if (window.__finish) finish();
      const h = this.heldAbove, strips = h?.strips ?? 0, moved = h?.moved ?? 0, t0 = performance.now();
      let out;
      depth++;
      try { out = was.apply(this, a); } finally { depth--; }
      if (window.__finish) finish();
      const t1 = performance.now();
      if (window.__whyNot) (window.__whyNot[this.heldMoveNot] = (window.__whyNot[this.heldMoveNot] ?? 0) + 1), (this.heldMoveNot = '');
      const e = { t0, t1, page: t1 - t0, how: (h?.moved ?? 0) > moved || this.heldLaidLast ? 'moved' : h?.use ? 'laid' : (h?.strips ?? 0) > strips ? 'strip' : h?.why === 'peek' ? 'peek' : 'exact', chip: null };
      T.push(e);
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED ? ((e.chip = performance.now() - t1), gl.deleteSync(sync)) : setTimeout(poll, 1));
      poll();
      return out;
    };
    r.renderView = each(r.renderView);
    r.render = each(r.render);
  });
  // (--parts: the page's time of each frame of the drag by method, its own time without what it calls; and the GL work of each picture)
  if (process.argv.includes('--parts')) await page.evaluate(() => {
    const e = window.__engine, r = e.renderer, P = (window.__P = { frames: [], cur: null, stack: [] });
    const wrapAll = (o, tag) => {
      const names = new Set();
      for (let p = Object.getPrototypeOf(o); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) for (const k of Object.getOwnPropertyNames(p)) if (k !== 'constructor' && typeof Object.getOwnPropertyDescriptor(p, k)?.value === 'function') names.add(k);
      for (const k of names) {
        const was = o[k];
        o[k] = function (...a) {
          const top = tag === 'engine' && k === 'frame';
          if (top) P.cur = { parts: {}, t0: performance.now(), gl: {}, moved: r.heldAbove?.moved ?? 0 };
          const f = P.cur;
          if (!f) return was.apply(this, a);
          const n = { t0: performance.now(), kids: 0 };
          P.stack.push(n);
          try { return was.apply(this, a); } finally {
            P.stack.pop();
            const dt = performance.now() - n.t0, up = P.stack.at(-1);
            if (up) up.kids += dt;
            const key = `${tag}.${k}`;
            f.parts[key] = (f.parts[key] ?? 0) + dt - n.kids;
            if (top) { f.ms = dt; f.how = (r.heldAbove?.moved ?? 0) > f.moved ? 'moved' : r.heldAbove?.use ? 'laid' : 'other'; P.frames.push(f); P.cur = null; }
          }
        };
      }
    };
    wrapAll(e, 'engine');
    wrapAll(r, 'renderer');
    const G = WebGL2RenderingContext.prototype;
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'useProgram', 'bindFramebuffer', 'blitFramebuffer', 'texImage2D', 'texSubImage2D', 'generateMipmap', 'clear']) {
      const was = G[k];
      G[k] = function (...a) { const f = P.cur; if (f) f.gl[k] = (f.gl[k] ?? 0) + 1; return was.apply(this, a); };
    }
  });
  // (--trace: the page's main thread during the drag, by kind of task: pointer events, frames, timers; per move)
  const trace = process.argv.includes('--trace') ? await page.context().newCDPSession(page) : null, traced = [];
  if (trace) {
    trace.on('Tracing.dataCollected', (e) => traced.push(...e.value));
    const done = new Promise((r) => trace.once('Tracing.tracingComplete', r));
    trace.done = done;
    await trace.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' });
  }
  // (--profile: where the page's time goes during the drag, by function: its own time, and with what it calls; per move)
  const prof = process.argv.includes('--profile') ? await page.context().newCDPSession(page) : null;
  if (prof) {
    await prof.send('Profiler.enable');
    await prof.send('Profiler.setSamplingInterval', { interval: 100 });
    await prof.send('Profiler.start');
  }
  const cdp = METRICS ? await page.context().newCDPSession(page) : null;
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  if (cdp) await cdp.send('Performance.enable', { timeDomain: 'timeTicks' });
  const m0 = cdp && (await sleep(300), await metrics());
  // (--switch-mode m: the card's mode of moving changed right before the press, its pictures made before)
  if (flag('switch-mode', '')) await page.evaluate((m) => window.__store.setState((s) => ({ project: { ...s.project, editMode: m } })), flag('switch-mode', ''));
  // (--pending n: as if a program were still being compiled at the press and for the first n pictures of the drag: what is left of the
  // pictures is made at a later move)
  if (flag('pending', '')) await page.evaluate((n) => {
    const k = window.__engine.renderer.kit, d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(k), 'pendingCount'), r = window.__engine.renderer;
    // (the pictures made while the hand rested go: none is ready at the press)
    r.heldAbove?.forget('fault');
    let left = n;
    Object.defineProperty(k, 'pendingCount', { configurable: true, get() { return left > 0 ? 1 : d.get.call(this); } });
    for (const m of ['renderView', 'render']) { const fn = r[m]; r[m] = function (...a) { const out = fn.apply(this, a); if (k.hand?.() === 2) left--; return out; }; }
  }, +flag('pending', ''));
  const pressedAt = await page.evaluate(() => performance.now());
  const peeks = [];
  await page.mouse.down();
  const box = await page.locator('[data-testid=viewport]').boundingBox();
  const state = () => page.evaluate(() => { const h = window.__engine.renderer.heldAbove; if (!h) return null; const l = h.stopAt >= 0 ? window.__store.getState().project.layers[h.stopAt] : null; const run = h.run, H = (window.__engine.renderer.heldAt?.f ?? window.__engine.renderer.viewFrame)?.held; return { missed: h.missed.slice(-6), laid: h.laid, strips: h.strips, why: h.why, bytes: h.bytes(), stopAt: h.stopAt, stopKind: l?.kind, run, boxes: H && run && h.stopAt >= 0 ? { piece: H.boxes.slice(run.lo, run.hi + 1).map((b) => b.map(Math.round)), stop: H.boxes[h.stopAt].map(Math.round) } : null }; });
  const shots = !process.argv.includes('--no-shots');
  const both = async (k, s) => {
    if (!shots) return;
    await sleep(250);
    const was = await state();
    const p0 = await page.evaluate(() => performance.now());
    const tb = await page.screenshot({ path: join(OUT, `m${k}-trial.png`), clip: box });
    await page.evaluate(() => { window.__heldAbovePeek = true; window.__engine.renderer.exactAgain(); window.__engine.requestRender(); });
    await sleep(600);
    const eb = await page.screenshot({ path: join(OUT, `m${k}-exact.png`), clip: box });
    await page.evaluate(() => { window.__heldAbovePeek = false; });
    peeks.push([p0, await page.evaluate(() => performance.now())]);
    // (the two side by side, in the page: the largest difference of a channel, its mean, and how many px differ by more than 32 of 255)
    const diff = await page.evaluate(async ([a, b]) => {
      const px = async (b64) => { const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height).data; };
      const [p, q] = [await px(a), await px(b)];
      let mx = 0, sum = 0, over = 0;
      for (let i = 0; i < p.length; i += 4) { const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])); mx = Math.max(mx, d); sum += d; if (d > 32) over++; }
      return { max: mx, mean: +(sum / (p.length / 4)).toFixed(3), over32: over };
    }, [tb.toString('base64'), eb.toString('base64')]);
    moments.push({ k, moves: s, pointer: { x: pt.x + DX * FAR * s - box.x, y: pt.y + DY * FAR * s - box.y }, diff, ...was });
  };
  let first = false;
  for (let s = 1; s <= 60; s++) {
    await page.mouse.move(pt.x + DX * FAR * s, pt.y + DY * FAR * s);
    await sleep(16);
    if (!METRICS && !first && ((await state())?.laid ?? 0) > 0) (first = true), await both(1, s);
    if (s === 40) await both(2, s);
    if (s === 60) await both(3, s);
  }
  if (cdp) {
    const m1 = await metrics(), per = (k) => +(((m1[k] - m0[k]) * 1000) / 60).toFixed(2);
    console.log('metrics', JSON.stringify({ taskMs: per('TaskDuration'), scriptMs: per('ScriptDuration'), layoutMs: per('LayoutDuration'), styleMs: per('RecalcStyleDuration') }));
    if (process.argv.includes('--all-metrics')) console.log('all', JSON.stringify(Object.fromEntries(Object.keys(m1).map((k) => [k, +((m1[k] - m0[k]) / 60).toFixed(4)]).filter(([, v]) => v))));
  }
  if (prof) {
    const { profile } = await prof.send('Profiler.stop');
    const nodes = new Map(profile.nodes.map((n) => [n.id, n])), up = new Map();
    for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id);
    const dt = profile.timeDeltas, self = new Map(), total = new Map();
    const name = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
    profile.samples.forEach((id, i) => {
      const ms = (dt[i + 1] ?? dt[i]) / 1000, n = nodes.get(id), k = name(n);
      if (n.callFrame.functionName === '(idle)') return;
      self.set(k, (self.get(k) ?? 0) + ms);
      const seen = new Set();
      for (let at = id; at != null; at = up.get(at)) { const kk = name(nodes.get(at)); if (!seen.has(kk)) seen.add(kk), total.set(kk, (total.get(kk) ?? 0) + ms); }
    });
    const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(v / 60).toFixed(2)} ${k}`);
    console.log('profile self', JSON.stringify(top(self, 25), null, 0));
    console.log('profile total', JSON.stringify(top(total, +flag('top', '40')), null, 0));
    console.log('profile app', JSON.stringify(top(new Map([...total].filter(([k]) => !/layerOps-|\(root\)|\(anon\)/.test(k))), 60), null, 0));
  }
  if (trace) {
    await trace.send('Tracing.end');
    await trace.done;
    // the renderer's main thread: each task, named by what ran in it
    const main = traced.find((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain' && traced.some((t) => t.pid === e.pid && t.name === 'EventDispatch'));
    const on = traced.filter((e) => main && e.pid === main.pid && e.tid === main.tid && e.ph === 'X');
    const tasks = on.filter((e) => e.name === 'RunTask'), by = {};
    for (const t of tasks) {
      const inner = on.filter((e) => e !== t && e.ts >= t.ts && e.ts + (e.dur ?? 0) <= t.ts + t.dur);
      const ev = inner.find((e) => e.name === 'EventDispatch');
      const kind = ev ? `event ${ev.args?.data?.type}` : inner.some((e) => e.name === 'FireAnimationFrame') ? 'frame' : inner.some((e) => e.name === 'TimerFire') ? 'timer' : inner.some((e) => e.name === 'FunctionCall') ? 'script' : 'other';
      by[kind] = (by[kind] ?? 0) + t.dur / 1000;
    }
    const per = Object.fromEntries(Object.entries(by).map(([k, v]) => [k, +(v / 60).toFixed(2)]).sort((a, b) => b[1] - a[1]));
    console.log('trace', JSON.stringify({ perMoveMs: per, totalPerMove: +(Object.values(by).reduce((a, b) => a + b, 0) / 60).toFixed(2) }));
  }
  // the last picture of the drag, and the finished one: from letting go until the exact picture is through
  await sleep(250);
  if (shots) await page.screenshot({ path: join(OUT, 'last.png'), clip: box });
  // (--why-late: who asked for each picture after letting go, the top of the stack of Engine.requestRender)
  if (process.argv.includes('--why-late')) await page.evaluate(() => {
    const e = window.__engine, was = e.requestRender, R = (window.__R = []);
    e.requestRender = function (...a) { R.push([performance.now(), new Error().stack.split('\n').slice(2, 6).map((l) => l.trim().replace(/^at /, '').replace(/\(.*\/([^/]+)\)$/, '$1')).join(' < ')]); return was.apply(this, a); };
  });
  const upAt = await page.evaluate(() => performance.now());
  await page.mouse.up();
  await rest(1500);
  if (shots) await page.screenshot({ path: join(OUT, 'done.png'), clip: box });
  // (the check: errors of the page, pictures laid over, and the last moment beside the exact one; tests/perf/heldcheck.mjs reads it)
  // (the pictures of the drag, from the press to letting go, but those drawn for the exact references of the moments and the first after each)
  const drag = (await page.evaluate(() => window.__T.map((e) => [e.t0, e.how]))).filter(([t]) => t >= pressedAt && t < upAt);
  const counted = drag.filter(([t], i) => !peeks.some(([a, b]) => (t >= a && t <= b) || (i > 0 && drag[i - 1][0] <= b && t > b)));
  const pictures = counted.length, overlaid = counted.filter(([, how]) => how === 'moved' || how === 'laid').length;
  console.log('check', JSON.stringify({ errors, pictures, overlaid, why: moments.at(-1)?.why ?? null, last: moments.at(-1)?.diff ?? null }));
  // (the pictures drawn for the exact references between the moments are left out: 'both' draws them with the trial off)
  if (process.argv.includes('--why-late')) console.log('asked', JSON.stringify((await page.evaluate(() => window.__R)).map(([t, w]) => `${Math.round(t - upAt)} ${w}`).filter((x, i, a) => a.indexOf(x) === i).slice(0, 40)));
  const T = await page.evaluate(() => window.__T ?? []), missed = await page.evaluate(() => window.__engine.renderer.heldAbove?.missed ?? []);
  const med = (xs) => (xs.length ? +xs.sort((a, b) => a - b)[xs.length >> 1].toFixed(1) : null), max = (xs) => (xs.length ? +Math.max(...xs).toFixed(1) : null);
  const of = (how) => { const xs = T.filter((e) => e.how === how); return { n: xs.length, pageMed: med(xs.map((e) => e.page)), pageMax: max(xs.map((e) => e.page)), chipMed: med(xs.filter((e) => e.chip != null).map((e) => e.chip)), chipMax: max(xs.filter((e) => e.chip != null).map((e) => e.chip)) }; };
  const firstLaid = T.find((e) => e.how === 'laid' || e.how === 'moved');
  const after = T.filter((e) => e.t0 > upAt && e.how !== 'laid' && e.how !== 'moved'), done = after.at(-1);
  const timing = { exact: of('exact'), strip: of('strip'), laid: of('laid'), moved: of('moved'), firstLaidMs: firstLaid ? Math.round(firstLaid.t0 - pressedAt) : null, letGo: { pictures: after.length, doneMs: done?.chip != null ? Math.round(done.t1 + done.chip - upAt) : null, exactMs: ((x) => (x?.chip != null ? Math.round(x.t1 + x.chip - upAt) : null))(after.filter((e) => e.how !== 'strip').at(-1)), each: after.map((e) => `${Math.round(e.t0 - upAt)} ${e.how} ${e.page.toFixed(1)}/${e.chip?.toFixed(1)}`) }, ahead, missed, over, whyNot: await page.evaluate(() => window.__whyNot) };
  if (process.argv.includes('--parts')) {
    const parts = await page.evaluate(() => {
      const how = ['moved', 'laid', 'other'].find((h) => window.__P.frames.some((f) => f.how === h)) ?? 'laid', fs = window.__P.frames.filter((f) => f.how === how), med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? +s[s.length >> 1].toFixed(2) : null; };
      const keys = [...new Set(fs.flatMap((f) => Object.keys(f.parts)))], glk = [...new Set(fs.flatMap((f) => Object.keys(f.gl)))];
      const by = Object.fromEntries(keys.map((k) => [k, med(fs.map((f) => f.parts[k] ?? 0))]).filter(([, v]) => v >= 0.05).sort((a, b) => b[1] - a[1]));
      return { how, frames: fs.length, frameMs: med(fs.map((f) => f.ms)), by, gl: Object.fromEntries(glk.map((k) => [k, med(fs.map((f) => f.gl[k] ?? 0))])) };
    });
    console.log('parts', JSON.stringify(parts));
    timing.parts = parts;
  }
  console.log(JSON.stringify(timing));
  writeFileSync(join(OUT, 'moments.json'), JSON.stringify({ card: CARD.split(/[\\/]/).pop(), zoom: ZOOM, piece: { ...pt, kind: pt.kind }, end: { x: pt.x + DX * FAR * 60 - box.x, y: pt.y + DY * FAR * 60 - box.y }, dpr: 1.5, moments, timing }, null, 1));
  console.log(JSON.stringify(moments));
} finally {
  await browser.close();
}
