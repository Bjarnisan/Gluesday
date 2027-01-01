/**
 * How the page's stops are found, and what they were made of, for every script that asks (stops.mjs, onepiece.mjs). A stop is found with a
 * timer that wants to run every 4 ms, with the urgency of a key press: when it comes late, the page stood still that long.
 */
/** From here on a stop counts: shorter than one picture on the screen, nobody sees it. */
export const COUNTS_FROM = 16;

/** In the page, before anything else: the timer that finds the stops, and the regular autosave put in our hands. */
export const PROBE = () => {
  const S = (window.__S = { on: false, stops: [], from: 0 });
  let last = 0, shown = 0;
  const soon = () => void scheduler.postTask(beat, { priority: 'user-blocking', delay: 4 });
  const beat = () => {
    if (!S.on) return;
    const t = performance.now(), late = t - last - 4;
    if (late > 4) S.stops.push([last, late]);
    last = t;
    soon();
  };
  const paints = () => { if (!S.on) return; S.picture = Math.max(S.picture, performance.now() - shown); shown = performance.now(); requestAnimationFrame(paints); };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (S.from && e.startTime >= S.from - 5) S.task = Math.max(S.task, e.duration); }).observe({ type: 'longtask' });
  S.start = () => { S.task = 0; performance.mark('stops-from'); S.on = true; S.stops = []; S.picture = 0; S.from = last = shown = performance.now(); soon(); requestAnimationFrame(paints); };
  S.stop = () => { const t = performance.now(), late = t - last - 4; if (late > 4) S.stops.push([last, late]); S.on = false; performance.mark('stops-to'); return { stops: S.stops, picture: Math.max(S.picture, t - shown), whole: t - S.from }; };
  // (the autosave of every 20 seconds would come in the middle of something else: it runs when this script calls it)
  const own = window.setInterval;
  window.setInterval = function (fn, ms, ...rest) { if (ms === 20000) { window.__regular = fn; return 0; } return own.call(window, fn, ms, ...rest); };
};

/**
 * What a stop is made of: the innermost of these functions that was at work. The rest is told by its folder.
 * (path of the file, name of the function; the first that fits)
 */
const MADE_OF = [
  [/fflate/, null, 'packing and unpacking (zip)'],
  [/project\/idb|project\/autosave/, /writeTimed|writeOnHide|put/, 'handing the card to the browser’s storage (a copy of all of it)'],
  [/project\/history\/(diff|format|trim)|project\/history\/(file|record)/, /encode|side|step|diff|trim|assemble|plan|fnv|djb|hash|utf8|needs/i, 'undo steps worked out and written'],
  [/project\/history/, null, 'undo steps read'],
  [/project\/zip/, /normalize|sanitize|read|merge|kindDefaults/i, 'the card checked as it is read'],
  [/project\/zip/, null, 'the card written as text, its file put together and looked over'],
  [/assets\/cleanImage/, null, 'photos looked over for camera notes'],
  [/crumple|burn/, null, 'burnt and crumpled'],
  [/react-dom|react\/|scheduler|jsx/, null, 'the panels (React)'],
  [/src\/ui/, null, 'the panels (React)'],
  [/immer/, null, 'the change itself (immer)'],
  [/src\/state|zustand/, null, 'the store'],
  [/src\/desk/, null, 'the desk round the card'],
  [/src\/fonts/, null, 'letters drawn, to be cut'],
  [/src\/(engine|build|render|three|cut|glue|craftbox|geometry)/, null, 'the engine: what must be cut anew'],
];
/** The browser's own work (drawing excepted), by the names it gives it. */
const OWN = [[/^(UpdateLayoutTree|Layout|PrePaint|Paint|Layerize|UpdateLayer|UpdateLayerTree|Commit|IntersectionObserverController::computeIntersections|HitTest)$/, 'the browser: laying out and painting the panels'], [/GC/, 'memory cleared up']];
/** From a trace of the browser: every task of the page's thread that was a stop (from `least` ms on), and the functions that ran in it. */
export function madeOf(trace, least = COUNTS_FROM) {
  const events = JSON.parse(trace.toString()).traceEvents, main = events.find((e) => e.name === 'thread_name' && e.args.name === 'CrRendererMain' && events.some((o) => o.pid === e.pid && o.tid === e.tid && o.name === 'FunctionCall'));
  const when = (name) => events.find((e) => e.name === name)?.ts ?? 0;
  const here = events.filter((e) => e.pid === main?.pid && e.tid === main?.tid && e.ph === 'X'), tasks = here.filter((e) => /RunTask$/.test(e.name) && e.dur >= least * 1000 && e.ts > when('stops-from') && e.ts < when('stops-to')), native = OWN.map(([name, label]) => [here.filter((e) => name.test(e.name)), label]);
  const by = new Map(), up = new Map(), parts = new Map(), hot = new Map(), one = { parts: new Map(), hot: new Map() }, worst = tasks.reduce((a, e) => (e.dur > (a?.dur ?? 0) ? e : a), null), put = (m, k, ms) => m.set(k, (m.get(k) ?? 0) + ms), within = (list, t) => list.find((e) => t >= e.ts && t < e.ts + e.dur);
  // (the workers have profiles of their own)
  const mine = events.find((e) => e.name === 'Profile' && e.pid === main?.pid && e.tid === main?.tid);
  let t = mine?.args.data.startTime ?? 0;
  for (const e of events.filter((e) => e.name === 'ProfileChunk' && e.pid === mine?.pid && e.id === mine?.id)) {
    const { cpuProfile, timeDeltas = [] } = e.args.data;
    for (const n of cpuProfile?.nodes ?? []) { by.set(n.id, n); if (n.parent) up.set(n.id, n.parent); }
    (cpuProfile?.samples ?? []).forEach((id, i) => {
      const was = t;
      t += timeDeltas[i];
      const task = within(tasks, t);
      if (!task) return;
      const ms = Math.min(t - was, t - task.ts) / 1000, own = by.get(id).callFrame, had = new Set();
      let part = own.functionName === '(garbage collector)' ? 'memory cleared up' : (native.find(([list]) => within(list, t))?.[1] ?? null);
      for (let n = id; n !== undefined; n = up.get(n)) {
        const f = by.get(n).callFrame, url = (f.url ?? '').replace(/\?.*/, '');
        if (!part && url) part = MADE_OF.find(([u, name]) => u.test(url) && (!name || name.test(f.functionName)))?.[2] ?? null;
        const k = `${f.functionName || '(anonymous)'} ${url.replace(/^.*\/(src|node_modules)\//, '')}:${(f.lineNumber ?? 0) + 1}`;
        if (!had.has(k) && !/^\((root|program|idle)/.test(k)) { had.add(k); put(hot, k, ms); if (task === worst) put(one.hot, k, ms); }
      }
      put(parts, part ?? 'the browser itself, and the rest', ms);
      if (task === worst) put(one.parts, part ?? 'the browser itself, and the rest', ms);
    });
  }
  // (and the browser's own steps, each with what it called)
  for (const e of here) if (/^(UpdateLayoutTree|Layout|PrePaint|Paint|Layerize|UpdateLayer|Commit|HitTest)$/.test(e.name) && within(tasks, e.ts)) { put(hot, `browser: ${e.name}`, e.dur / 1000); if (within([worst], e.ts)) put(one.hot, `browser: ${e.name}`, e.dur / 1000); }
  return { parts, hot, one };
}
export const most = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).filter(([, ms]) => ms >= 1);
