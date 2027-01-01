/**
 * What the time until a change is seen is made of (changes3d.mjs --when yes): who was at work from when to when, on the page and in the piece workers.
 * `watch` runs in the page before it loads anything, `hook` once the card is there, `told` gives the lines for the change that just ended.
 */
export const watch = () => {
  const book = (window.__when = { jobs: [], spans: [], done: [] }), { postMessage } = Worker.prototype;
  const kind = (m) => (m.type === 'burn' ? `burn ${m.ask.what}` : m.type);
  Worker.prototype.postMessage = function (m, ...rest) {
    if (m && typeof m === 'object' && m.id !== undefined && typeof m.type === 'string' && !['image', 'mask', 'forget', 'drop'].includes(m.type)) {
      if (!this.__heard) {
        this.__heard = new Map();
        this.addEventListener('message', (e) => { const j = this.__heard.get(e.data?.id); if (j && e.data.type !== 'ready') (j.to = performance.now()), (j.ms = e.data.ms ?? 0), this.__heard.delete(e.data.id); });
      }
      const j = { kind: kind(m), at: performance.now(), to: 0, ms: 0 };
      this.__heard.set(m.id, j);
      book.jobs.push(j);
    }
    return postMessage.call(this, m, ...rest);
  };
};

export const hook = async () => {
  const book = window.__when, now = () => performance.now(), e = window.__engine;
  /** A generator of the page, by its own time and from when to when. */
  const steps = (P, name, what) => {
    const was = P[name];
    P[name] = function* (...a) {
      const s = { what: typeof what === 'function' ? what.call(this, ...a) : what, at: now(), to: 0, own: 0, steps: 0 }, g = was.apply(this, a);
      book.spans.push(s);
      try {
        for (;;) {
          const t = now(), r = g.next();
          s.own += now() - t; s.steps++; s.to = now();
          if (r.done) return (s.over = true), r.value;
          yield;
        }
      } finally { s.to = now(); }
    };
  };
  const B = Object.getPrototypeOf(e.renderer.builder), R = Object.getPrototypeOf(e.renderer), L = Object.getPrototypeOf(e.builder);
  steps(B, 'buildSteps', function (input, o) { const own = this === e.renderer.builder; return `scene${own ? '' : ` of ${input.project.opening?.open ?? 'a page'}${o.flat ? ', flat' : ''}`} (${input.layers.length} layers${this.meshes?.size ? '' : ', from nothing'})`; });
  const wait = (P, name, what) => { const was = P[name]; P[name] = function (...a) { const s = { what, at: now(), to: 0 }; book.spans.push(s); const r = was.apply(this, a); Promise.resolve(r).finally(() => ((s.to = now()), (s.over = true))).catch(() => {}); return r; }; };
  wait(R, 'dress', 'made ready');
  const { finish, start } = L;
  L.start = function (id, st, w, preview, side) { const run = start.call(this, id, st, w, preview, side), q = side ? st.side : st.running; if (q) q.__at = now(); return run; };
  L.finish = function (id, st, run, built, err) { book.done.push({ id, main: this === e.builder, preview: run.preview, at: run.__at ?? run.started, to: now(), kept: !!built && !run.ctl.signal.aborted && this.states.get(id) === st, key: run.key }); return finish.call(this, id, st, run, built, err); };
  const { ensure } = L;
  L.ensure = function (p, l) { const d = this.done.get(l.id), r = ensure.call(this, p, l); if (this.done.get(l.id) !== d) book.done.push({ id: l.id, main: this === e.builder, at: now(), to: now(), had: true }); return r; };
  window.__store.subscribe((s, was) => { if (s.project !== was.project) book.spans.push({ what: 'the card is written', at: now(), to: now(), over: true }); });
  const { shownFor } = R;
  R.shownFor = function (input) { const had = this.scene, r = shownFor.call(this, input); if (this.scene !== had && this.scene?.raw === r) book.spans.push({ what: 'SHOWN', at: now(), to: now(), over: true }); return r; };
};

export const told = () => {
  const book = window.__when, t0 = window.__stops.t0, s = (v) => (v / 1000).toFixed(1).padStart(6), out = [];
  const end = performance.now(), by = new Map();
  for (const j of book.jobs.filter((q) => q.at >= t0)) { const o = by.get(j.kind) ?? [0, 0, Infinity, 0]; by.set(j.kind, [o[0] + 1, o[1] + (j.ms || (j.to || end) - j.at), Math.min(o[2], j.at), Math.max(o[3], j.to || end)]); }
  for (const [k, [n, ms, a, b]] of by) out.push([a, `${s(a - t0)} ${s(b - t0)}  worker: ${String(n).padStart(4)} x ${k}, ${(ms / 1000).toFixed(1)} s of work`]);
  const writes = book.spans.filter((q) => q.at >= t0 && q.what === 'the card is written');
  for (const q of book.spans.filter((q) => q.at >= t0)) out.push([q.at, `${s(q.at - t0)} ${s((q.to || end) - t0)}  page:   ${q.what}${q.own !== undefined ? `, ${(q.own / 1000).toFixed(1)} s of work` : ''}${q.over ? '' : ' (given up, or still at it)'}`]);
  for (const main of [true, false]) {
    const d = book.done.filter((q) => q.at >= t0 && q.main === main), full = d.filter((q) => !q.preview && !q.had);
    if (d.length) { const a = Math.min(...d.map((q) => q.at)), b = Math.max(...d.map((q) => q.to)); out.push([a, `${s(a - t0)} ${s(b - t0)}  pieces${main ? '' : ' of the small pictures'}: ${full.length} layers built, ${d.filter((q) => q.had).length} found, ${d.filter((q) => q.preview).length} quick looks, ${full.filter((q) => !q.kept).length} thrown away, ${full.length - new Set(full.map((q) => q.id + q.key)).size} twice`]); }
  }
  void writes;
  book.jobs.length = book.spans.length = book.done.length = 0;
  return out.sort((a, b) => a[0] - b[0]).map((q) => `      ${q[1]}`).join('\n');
};
