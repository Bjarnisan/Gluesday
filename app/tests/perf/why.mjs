/**
 * What the page's thread did in its long tasks: from a processor profile, the browser's own trace and the build's source maps.
 * (tests/perf/wholeskill.mjs --why <dist>, for a build with source maps: the folder that is served.)
 *
 *   const w = await watch(page, dist);  ... do it ...;  const { table, stops } = await w.end({ from, to, over: 50 })
 *
 * Times are the page's (performance.now()). `table`: ms by kind of work, over all tasks longer than `over`; `stops`: each of them, the longest
 * first, with its kinds and its heaviest functions (at most 60; whole = with what they call, self = alone).
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { decodeMappings } from '../../scripts/symbolicate.mjs';

/** The kind of a moment, by what stands on the stack; the first that fits, innermost frame first. */
const KINDS = [
  ['uploads', (f) => /^(texImage2D|texSubImage2D|texStorage2D|bufferData|generateMipmap)$/.test(f.fn)],
  ['collecting memory', (f) => f.fn === '(garbage collector)'],
  ['React and panels', (f) => /react-dom|\/ui\/(panels|kit|level|menus|dialogs|craft|theme)\//.test(f.file)],
  ['overlay, desk', (f) => /src\/(desk|ui\/viewport)\//.test(f.file)],
  ['uploads', (f) => /render\/resources\.ts/.test(f.file)],
  ['glue', (f) => /src\/glue\//.test(f.file)],
  ['relief, shadows, marks', (f) => /render\/(imperfections|shadowMap|heldAbove|under|influence|edge\w+|thickness)\.ts/.test(f.file)],
  ['drawing (our part)', (f) => /src\/(render|engine|three)\//.test(f.file)],
  ['building pieces', (f) => /src\/(build|cut|fonts|geometry|sheet|holes|util)\//.test(f.file)],
  ['the store', (f) => /src\/(state|model|project)\/|immer|zustand/.test(f.file)],
];
/** What the browser does on that thread by itself. */
const TRACE = { UpdateLayoutTree: 'style', Layout: 'layout', PrePaint: 'painting', Paint: 'painting', Layerize: 'painting', Commit: 'painting', MinorGC: 'collecting memory', MajorGC: 'collecting memory', 'V8.GCFinalizeMC': 'collecting memory' };

export async function watch(page, dist) {
  const cdp = await page.context().newCDPSession(page), browser = await page.context().browser().newBrowserCDPSession(), events = [];
  browser.on('Tracing.dataCollected', (d) => events.push(...d.value));
  await browser.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'toplevel', 'v8.gc', 'blink.user_timing'], recordMode: 'recordContinuously', traceBufferSizeInKb: 200000 } });
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  await cdp.send('Profiler.start');
  await page.evaluate(() => performance.mark('why-zero'));
  const zero = await page.evaluate(() => performance.getEntriesByName('why-zero').at(-1).startTime);
  return {
    async end({ from = 0, to = Infinity, over = 50 } = {}) {
      const { profile } = await cdp.send('Profiler.stop'), done = new Promise((r) => browser.once('Tracing.tracingComplete', r));
      await browser.send('Tracing.end');
      await done;
      const mark = events.find((e) => e.name === 'why-zero'), at = (ts) => (ts - mark.ts) / 1000 + zero, main = (e) => e.pid === mark.pid && e.tid === mark.tid;
      // (what goes on after scheduler.yield(), as all work in steps does, is no RunTask in the trace: it stands there by itself)
      const tasks = events.filter((e) => main(e) && e.ph === 'X' && /RunTask$|PerformMicrotaskCheckpoint$/.test(e.name) && e.dur >= over * 1000).map((e) => ({ t: at(e.ts), d: e.dur / 1000 }));
      const stops = tasks.filter((s) => s.t + s.d > from && s.t < to && !tasks.some((o) => o !== s && o.t <= s.t && o.t + o.d >= s.t + s.d && o.d > s.d));
      const own = events.filter((e) => main(e) && e.ph === 'X' && TRACE[e.name]).map((e) => ({ t: at(e.ts), d: e.dur / 1000, kind: TRACE[e.name] }));
      return digest(profile, own, stops, at, dist);
    },
  };
}

function digest(profile, own, stops, at, dist) {
  const maps = new Map();
  const mapOf = (url) => {
    const f = path.basename(new URL(url).pathname);
    if (!maps.has(f)) {
      const p = path.join(dist, 'assets', `${f}.map`);
      if (!existsSync(p)) maps.set(f, null);
      else { const m = JSON.parse(readFileSync(p, 'utf8')); maps.set(f, { lines: decodeMappings(m.mappings), sources: m.sources, names: m.names }); }
    }
    return maps.get(f);
  };
  const place = ({ callFrame: c }) => {
    if (!c.url.startsWith('http')) return { file: '', fn: c.functionName || '(browser)' };
    const m = mapOf(c.url), seg = m?.lines[c.lineNumber];
    if (!seg) return { file: path.basename(c.url), fn: c.functionName };
    let i = 0; for (let k = 0; k < seg.length && seg[k] <= c.columnNumber; k += 5) i = k;
    const file = m.sources[seg[i + 1]]?.replace(/^(\.\.\/)+/, '').replace(/^.*node_modules\//, '') ?? '?';
    return { file: file.replace(/^.*?(?=src\/)/, ''), fn: `${m.names[seg[i + 4]] ?? (c.functionName || '(top)')}`, line: seg[i + 2] + 1 };
  };
  const nodes = new Map(profile.nodes.map((n) => [n.id, { ...n, ...place(n) }]));
  for (const n of nodes.values()) for (const k of n.children ?? []) nodes.get(k).up = n;
  const kindOf = (n) => { for (let x = n; x; x = x.up) for (const [k, is] of KINDS) if (is(x)) return k; return n.fn === '(program)' ? 'the browser itself' : 'other'; };
  const rows = stops.map((s) => ({ ...s, kinds: {}, whole: new Map(), self: new Map() }));
  let t = profile.startTime;
  profile.samples.forEach((id, i) => {
    t += profile.timeDeltas[i];
    const when = at(t), ms = (profile.timeDeltas[i + 1] ?? 0) / 1000, row = rows.find((r) => when >= r.t && when < r.t + r.d);
    if (!row) return;
    const n = nodes.get(id), b = own.filter((e) => when >= e.t && when < e.t + e.d).at(-1), kind = b ? b.kind : kindOf(n), add = (m, k) => m.set(k, (m.get(k) ?? 0) + ms);
    row.kinds[kind] = (row.kinds[kind] ?? 0) + ms;
    const name = (x) => (x.file ? `${x.fn} ${x.file}:${x.line}` : x.fn), seen = new Set();
    add(row.self, name(n));
    for (let x = n; x; x = x.up) seen.add(name(x));
    seen.forEach((k) => add(row.whole, k));
  });
  const table = {};
  for (const r of rows) for (const [k, v] of Object.entries(r.kinds)) table[k] = (table[k] ?? 0) + v;
  const top = (m, n) => [...m].filter(([k, v]) => v >= 2 && !/^\((root|idle)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${Math.round(v)} ${k}`);
  const sum = new Map();
  for (const r of rows) for (const [k, v] of r.whole) sum.set(k, (sum.get(k) ?? 0) + v);
  return { table, functions: top(sum, 70), stops: rows.sort((a, b) => b.d - a.d).map((r) => ({ t: r.t, d: r.d, kinds: r.kinds, whole: top(r.whole, 60), self: top(r.self, 10) })) };
}
/** One line: the kinds, the largest first. */
export const kindsLine = (k) => Object.entries(k).sort((a, b) => b[1] - a[1]).filter(([, v]) => v >= 1).map(([n, v]) => `${n} ${Math.round(v)}`).join(', ');
