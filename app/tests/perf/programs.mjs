#!/usr/bin/env node
/**
 * Which starts really make drawing programs, and which find them kept by the browser. The program's own log cannot say that: a kept
 * program is also ready late when the graphics process is busy. Edge's own trace can: every program made anew is a D3DCompile there.
 *
 *   node tests/perf/programs.mjs --base http://127.0.0.1:8795 [--card file.gluesday] [--starts 3] [--open 90] [--wait 3]
 *                                [--profile <new empty dir, kept>] [--window] [--json out.json] [--soft: without the graphics card]
 *
 * One new browser profile, one page after another; Edge is closed the ordinary way in between and has ended before the next start.
 * At every start the card is dropped on the window once the start's own programs are there (without --card: the demo card of version
 * 1.0.0). --open: so many s the page stays open after that. Long enough for the longest program: one that is not finished is not
 * kept, and start 2 makes it again (30 s was too short once on a PC with an RTX 3080). --wait: so many s between two starts.
 * --window: with a real window, as at home. Nothing is saved through the helper.
 *
 * Expected: tens of seconds of D3DCompile, over several threads, at start 1, none from start 2 on. Windows only (D3D). A trace costs
 * some speed: the times of the start itself are start.mjs's business.
 */
import { chromium } from 'playwright-core';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const opt = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const BASE = String(opt('base', 'http://127.0.0.1:8765')).replace(/\/$/, '');
const CARD = opt('card', path.join(HERE, '../../src/project/__tests__/samples/1.0.0-demo.gluesday'));
const STARTS = +opt('starts', 3), OPEN = +opt('open', 90), WAIT = +opt('wait', 3), OUT = opt('json', '');
const KEPT = opt('profile', ''), CARD_B64 = readFileSync(CARD).toString('base64');
const dir = KEPT || mkdtempSync(path.join(tmpdir(), 'gluesday-programs-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** In the page: when the start's programs were ready and what our log says of each, and every program handed over. */
const PROBE = () => {
  // (a new profile would stop at "How do you want to start?", where no card is drawn)
  if (!localStorage.getItem('gluesday.startView')) localStorage.setItem('gluesday.startView', 'full');
  const P = (window.__programs = { ready: 0, times: {}, links: [], direct: [] }), info = console.info, g = WebGL2RenderingContext.prototype;
  const link = g.linkProgram, source = g.shaderSource, attach = g.attachShader, text = new WeakMap(), of = new WeakMap(), known = new Set();
  g.shaderSource = function (s, t) {
    text.set(s, t);
    return source.call(this, s, t);
  };
  g.attachShader = function (p, s) {
    of.set(p, [...(of.get(p) ?? []), text.get(s)]);
    return attach.call(this, p, s);
  };
  g.linkProgram = function (p) {
    const card = this.canvas?.className === 'viewport-canvas', src = of.get(p) ?? [], key = src.join('');
    P.links.push([Math.round(performance.now()), card ? 'card' : 'second']);
    // (after the start on the card's canvas alone: the browser does not keep those, glkit.ts. By size and what they read, they have no name)
    if (card && P.ready && !known.has(key)) P.direct.push(`${key.length} letters: ${[...(src[1] ?? '').matchAll(/uniform \w+ (\w+)/g)].slice(0, 5).map((m) => m[1]).join(' ')}`);
    known.add(key);
    return link.call(this, p);
  };
  console.info = (...a) => {
    if (String(a[0]).startsWith('[renderer] shaders ready')) {
      P.ready ||= Math.round(performance.now());
      P.times = JSON.parse(a[1]);
    }
    return info.apply(console, a);
  };
};

/** The browser's own store of programs. */
function store() {
  const at = path.join(dir, 'Default', 'GPUCache');
  try {
    const all = readdirSync(at).map((n) => ({ n, ...statSync(path.join(at, n)) })), big = readdirSync(at).filter((n) => n.startsWith('f_')).length;
    return all.map((f) => [f.n.startsWith('f_') ? 'f_*' : f.n, f.size]).reduce((m, [k, v]) => ((m[k] = (m[k] ?? 0) + Math.round(v / 1024)), m), { large: big });
  } catch {
    return 'not there';
  }
}

const rows = [];
try {
  for (let n = 1; n <= STARTS; n++) {
    const c = await chromium.launchPersistentContext(dir, { channel: 'msedge', headless: !process.argv.includes('--window'), viewport: { width: 1440, height: 900 }, args: ['--ignore-gpu-blocklist', process.argv.includes('--soft') ? '--use-angle=d3d11-warp' : '--use-angle=d3d11', '--no-proxy-server'] });
    const p = c.pages()[0] ?? (await c.newPage());
    // nothing is written to the computer's own cards
    await p.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
    await p.addInitScript(PROBE);
    const cdp = await c.browser().newBrowserCDPSession(), events = [];
    cdp.on('Tracing.dataCollected', (d) => events.push(...d.value));
    await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['gpu.angle', 'gpu'], recordMode: 'recordContinuously', traceBufferSizeInKb: 400000 } });
    await p.goto(BASE);
    await p.waitForFunction(() => window.__programs.ready, null, { timeout: 180000 });
    await p.evaluate((b64) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (q) => q.charCodeAt(0))], 'card.gluesday'));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, CARD_B64);
    await sleep(OPEN * 1000);
    const P = await p.evaluate(() => window.__programs), done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.end');
    await done;
    await c.close();
    await sleep(WAIT * 1000);
    const made = events.filter((e) => e.name === 'D3DCompile' && e.ph === 'X').sort((a, b) => b.dur - a.dur), ms = (e) => Math.round(e.dur / 1000);
    // (the graphics process has one thread that both takes the page's drawing and shows the frames: what runs long there holds everything)
    const threads = new Map(events.filter((e) => e.ph === 'M' && e.name === 'thread_name').map((e) => [`${e.pid} ${e.tid}`, e.args?.name]));
    const main = events.filter((e) => e.ph === 'X' && e.dur > 100000 && threads.get(`${e.pid} ${e.tid}`) === 'CrGpuMain').sort((a, b) => b.dur - a.dur);
    // (of tasks within tasks the innermost that is still as long says what it was)
    const tasks = main.filter((e) => !main.some((o) => o !== e && o.tid === e.tid && o.ts <= e.ts && o.ts + o.dur >= e.ts + e.dur && (o.dur > e.dur || main.indexOf(o) < main.indexOf(e))));
    const what = (t) => main.filter((e) => e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur && e.dur > 0.8 * t.dur).at(-1)?.name ?? t.name;
    const here = made.filter((e) => threads.get(`${e.pid} ${e.tid}`) === 'CrGpuMain');
    const slow = Object.entries(P.times).filter(([k]) => k.startsWith('render-')).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const row = { start: n, made: made.length, madeMs: made.reduce((m, e) => m + ms(e), 0), longest: made.slice(0, 6).map(ms), ready: P.ready, handedOver: P.links.length, inSecond: P.links.filter((l) => l[1] === 'second').length, direct: P.direct, mainThread: { made: here.length, ms: here.reduce((m, e) => m + ms(e), 0), long: tasks.slice(0, 6).map((t) => [ms(t), what(t)]) }, slowestByLog: slow, store: store() };
    rows.push(row);
    console.log(`start ${n}: ${row.made ? `${row.made} pieces of program MADE ANEW, ${row.madeMs} ms in all, the longest ${row.longest.join(', ')} ms` : 'nothing made anew, all of them kept'}`);
    console.log(`  handed over ${row.handedOver} programs, ${row.inSecond} of them in the second canvas; the start's were ready after ${row.ready} ms; slowest by our log: ${slow.map((s) => s.join(' ')).join(', ')}`);
    console.log(`  the thread that shows the frames: ${row.mainThread.ms} ms of making (${row.mainThread.made} pieces); held over 0.1 s ${tasks.length} times, the longest ${row.mainThread.long.map((t) => t.join(' ')).join(', ') || 'none'}`);
    console.log(`  kept on disk, KB: ${JSON.stringify(row.store)}`);
    if (P.direct.length) console.log(`  made after the start on the card's canvas alone: ${P.direct.length}\n    ${P.direct.join('\n    ')}`);
  }
} finally {
  if (OUT) writeFileSync(OUT, JSON.stringify(rows, null, 1));
  try {
    if (!KEPT) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch {
    console.log(`(Edge still holds its folder, it can be deleted by hand: ${dir})`);
  }
}
