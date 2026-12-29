/**
 * The small stand-ins for the piece program (src/render/shaders/pieceSmall.ts), beside the whole one.
 *
 *   node tests/perf/small.mjs --base http://127.0.0.1:8795 [--cards demo,every-kind,...] [--warp] [--draws 40]
 *
 * For the BUILT program: at every draw of a sheet the target is kept, the sheet drawn with the program's own shader, the target put back,
 * the sheet drawn with the stand-in that fits its values, and the two are compared as they lie in the target (half floats, 1 step =
 * 1/255 of the screen's scale), before anything is rounded. Then the program's own result is put back, so nothing adds up.
 * Prints per stand-in: how many draws, how long it compiled, the largest difference, how many values differ at all, how many by a step.
 * A draw no stand-in fits is named with the reason. Ends with 1 if any value is more than a step away. Where the browser has the chip's
 * timer: the chip's time for all draws of a stand-in, with the whole program and with the stand-in.
 * --warp: Windows' software graphics (only to try the script; a different compiler of the last stage, so no proof).
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(opt('base', 'http://127.0.0.1:8765')).replace(/\/$/, '');
const DRAWS = +opt('draws', 40);
const TOOLS = ['scissors', 'knife', 'torn', 'burned', 'folded', 'pinking', 'deckle', 'laser'];

const sample = (n) => {
  const z = unzipSync(new Uint8Array(readFileSync(path.join(HERE, '../../src/project/__tests__/samples', `${n}.gluesday`))));
  const { format: _f, version: _v, ...project } = JSON.parse(strFromU8(z['project.json']));
  const pictures = Object.entries(z).filter(([k]) => /^assets\/a_/.test(k)).map(([k, b]) => ({ id: path.basename(k).replace(/\.\w+$/, ''), type: k.endsWith('.jpg') ? 'image/jpeg' : 'image/png', b64: Buffer.from(b).toString('base64') }));
  return { project, pictures };
};
/** The demo card, changed. */
const demo = (change) => () => { const c = sample('1.0.0-demo'); change(c.project); return c; };
const looks = (p, look) => p.layers.forEach((l) => { l.look = { ...l.look, ...look }; });
const CARDS = {
  demo: demo(() => {}),
  'every-kind': () => sample('1.0.0-every-kind'),
  burnt: () => sample('1.0.0-burnt-crumpled-folded'),
  gold: () => sample('gold-v1'),
  holes: () => sample('holes-v2'),
  sewn: () => sample('sew-v2'),
  table: demo((p) => { p.finish.showSurface = true; }),
  'worn table': demo((p) => { p.finish.showSurface = true; p.finish.handling = 1; p.background.paper.wrinkle = 0.5; p.background.paper.aging = 0.5; }),
  ...Object.fromEntries(TOOLS.map((t) => [t, demo((p) => { looks(p, { cut: { tool: t, skill: 0.4 } }); p.finish.showSurface = true; })])),
  ...Object.fromEntries(['foil', 'tissue', 'vellum', 'construction', 'kraft', 'newspaper'].map((t) => [t, demo((p) => looks(p, { paper: { type: t } }))])),
};
const names = opt('cards', Object.keys(CARDS).join(',')).split(',');

const SEED = async ({ project, pictures }) => {
  localStorage.setItem('gluesday.startView', 'full');
  const db = await new Promise((yes, no) => { const r = indexedDB.open('cut-paste-christmas', 1); r.onupgradeneeded = () => { r.result.createObjectStore('records'); r.result.createObjectStore('blobs'); }; r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  const tx = db.transaction(['records', 'blobs'], 'readwrite');
  const ids = [];
  for (const p of pictures) if (project.assets?.[p.id]) { ids.push(p.id); tx.objectStore('blobs').put({ meta: project.assets[p.id], blob: new Blob([Uint8Array.from(atob(p.b64), (x) => x.charCodeAt(0))], { type: p.type }) }, p.id); }
  tx.objectStore('records').put({ v: 1, project, savedName: null, savedAt: Date.now() - 5000, clean: false, assetIds: ids, session: 's-small0' }, 'autosave:s-small0');
  await new Promise((yes, no) => { tx.oncomplete = yes; tx.onerror = () => no(tx.error); });
  db.close();
};

/** In the page: `small` is pieceSmall.ts. */
const HOOK = (small, most) => {
  const P = WebGL2RenderingContext.prototype, text = new WeakMap(), of = new WeakMap(), own = new WeakMap();
  const real = { src: P.shaderSource, attach: P.attachShader, draw: P.drawArrays };
  const S = (window.__small = { by: {}, not: {}, draws: 0, last: performance.now(), full: false, bad: [], before: [] });
  P.shaderSource = function (s, t) { text.set(s, t); return real.src.call(this, s, t); };
  P.attachShader = function (g, s) { const e = of.get(g) ?? {}; e[this.getShaderParameter(s, this.SHADER_TYPE) === this.VERTEX_SHADER ? 'vs' : 'fs'] = text.get(s); of.set(g, e); return real.attach.call(this, g, s); };

  // (the small preview pictures are drawn in a WebGL context of their own: nothing made in one can be used in another)
  const each = new WeakMap(), mine = (gl) => { if (!each.has(gl)) each.set(gl, { made: new Map(), keep: null }); return each.get(gl); };
  function make(gl, vs, whole, s) {
    const key = s.name + whole.length, { made } = mine(gl);
    if (made.has(key)) return made.get(key);
    const g = gl.createProgram(), t = performance.now(), fs = small.smallSource(whole, s);
    for (const [k, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(k); real.src.call(gl, h, src); gl.compileShader(h); real.attach.call(gl, g, h); }
    gl.bindAttribLocation(g, 0, 'a_unit');
    gl.linkProgram(g);
    if (!gl.getProgramParameter(g, gl.LINK_STATUS)) throw new Error(`${s.name}: ${gl.getProgramInfoLog(g) || [...gl.getAttachedShaders(g)].map((h) => gl.getShaderInfoLog(h)).join(' ')}`);
    const r = { g, ms: Math.round(performance.now() - t) };
    made.set(key, r);
    return r;
  }
  function values(gl, g) {
    let v = own.get(g);
    if (!v) {
      v = [];
      for (let i = 0; i < gl.getProgramParameter(g, gl.ACTIVE_UNIFORMS); i++) {
        const u = gl.getActiveUniform(g, i), base = u.name.replace(/\[0\]$/, '');
        for (let k = 0; k < u.size; k++) { const n = u.size > 1 || u.name !== base ? `${base}[${k}]` : base; v.push({ base, n, type: u.type, at: gl.getUniformLocation(g, n) }); }
      }
      own.set(g, v);
    }
    return v;
  }
  const SET = { [0x1406]: 'uniform1f', [0x8b50]: 'uniform2fv', [0x8b51]: 'uniform3fv', [0x8b52]: 'uniform4fv', [0x1404]: 'uniform1i', [0x8b56]: 'uniform1i', [0x8b5e]: 'uniform1i', [0x8b53]: 'uniform2iv', [0x8b54]: 'uniform3iv', [0x8b55]: 'uniform4iv' };
  function copy(gl, from, to, s) {
    for (const u of values(gl, from)) {
      const l = gl.getUniformLocation(to, u.n.replace(u.base, small.nameIn(s, u.base)));
      if (!l) continue; // (fixed, or dropped by the compiler)
      const v = gl.getUniform(from, u.at);
      if (u.type === 0x8b5b) gl.uniformMatrix3fv(l, false, v);
      else if (u.type === 0x8b5a) gl.uniformMatrix2fv(l, false, v);
      else if (SET[u.type]) gl[SET[u.type]](l, v);
      else throw new Error(`a uniform of a kind this script does not know: ${u.n} 0x${u.type.toString(16)}`);
    }
  }
  function store(gl, w, h) {
    const my = mine(gl);
    if (my.keep && my.keep.w >= w && my.keep.h >= h) return my.keep;
    const side = () => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
    const unit = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE31);
    const was = gl.getParameter(gl.TEXTURE_BINDING_2D);
    my.keep = { w, h, a: side(), b: side() };
    gl.bindTexture(gl.TEXTURE_2D, was);
    gl.activeTexture(unit);
    return my.keep;
  }
  P.drawArrays = function (mode, first, n) {
    const gl = this, g = gl.getParameter(gl.CURRENT_PROGRAM), src = g && of.get(g);
    if (!src?.fs || n !== 6 || !/uniform float u_card;/.test(src.fs) || !/void cutEdge\(/.test(src.fs)) return real.draw.call(gl, mode, first, n);
    const vp = gl.getParameter(gl.VIEWPORT), w = vp[2], h = vp[3];
    if (w < 8 || h < 8) return real.draw.call(gl, mode, first, n); // (the warm-up's 1 x 1)
    S.last = performance.now();
    const loc = new Map(values(gl, g).map((u) => [u.n, u.at])), value = (name) => (loc.has(name) ? gl.getUniform(g, loc.get(name)) : 0);
    const s = small.smallFor(value);
    if (!s) { const why = ['u_card', 'u_tool', 'u_foil', 'u_crinkle', 'u_clear', 'u_char', 'u_transmit', 'u_print'].map((k) => `${k.slice(2)} ${+(+value(k)).toFixed(2)}`).join(', '); S.not[why] = (S.not[why] ?? 0) + 1; return real.draw.call(gl, mode, first, n); }
    if (S.draws >= most) { S.full = true; return real.draw.call(gl, mode, first, n); }
    S.draws++;
    // (an error of the program's own, from before this draw, is not ours: named apart)
    const step = (what) => { const e = gl.getError(); if (e) S.bad.push(`${what}: GL error 0x${e.toString(16)} (draw ${S.draws}, ${s.name}, target ${w} x ${h})`); };
    const before0 = gl.getError();
    if (before0) S.before.push(`0x${before0.toString(16)}`);
    try {
      const target = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), cut = gl.isEnabled(gl.SCISSOR_TEST);
      const k = store(gl, w, h);
      const move = (from, to) => { gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target); if (cut) gl.enable(gl.SCISSOR_TEST); };
      const pixels = (from) => { const px = new Float32Array(w * h * 4); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, px); return px; };
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
      step('making the stores');
      move(target, k.a);
      const before = pixels(k.a);
      step('keeping the target');
      const tx = gl.getExtension('EXT_disjoint_timer_query_webgl2'), timed = (f) => { if (!tx) return f(), null; const q = gl.createQuery(); gl.beginQuery(tx.TIME_ELAPSED_EXT, q); f(); gl.endQuery(tx.TIME_ELAPSED_EXT); return q; };
      const qOwn = timed(() => real.draw.call(gl, mode, first, n));
      step("the program's own draw");
      move(target, k.b);
      const A = pixels(k.b);
      step('reading it');
      move(k.a, target);
      step('putting the target back');
      const q = make(gl, src.vs, src.fs, s);
      gl.useProgram(q.g);
      step('making the stand-in');
      copy(gl, g, q.g, s);
      step('setting its values');
      const qSmall = timed(() => real.draw.call(gl, mode, first, n));
      step("the stand-in's draw");
      const B = pixels(target);
      step('reading that');
      // the whole program once more, after the stand-in: the first of two draws may pay for what the second finds ready
      move(k.a, target);
      gl.useProgram(g);
      const qOwn2 = timed(() => real.draw.call(gl, mode, first, n));
      if (qOwn && qSmall && qOwn2) (S.times ??= []).push({ gl, name: s.name, own: qOwn, small: qSmall, own2: qOwn2 });
      move(k.b, target);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
      const r = (S.by[s.name] ??= { draws: 0, ms: q.ms, max: 0, differ: 0, step: 0, drawn: 0, of: 0 });
      r.draws++;
      for (let i = 0; i < A.length; i++) {
        r.of++;
        if (A[i] !== before[i]) r.drawn++;
        if (A[i] === B[i]) continue;
        const d = Math.abs(A[i] - B[i]) * 255;
        r.differ++;
        if (!(d <= 1) && r.step++ < 1e9 && (r.where ??= []).length < 4) r.where.push({ draw: S.draws, x: (i >> 2) % w, y: Math.floor((i >> 2) / w), part: 'rgba'[i % 4], own: +A[i].toFixed(4), small: +B[i].toFixed(4), before: +before[i].toFixed(4) });
        if (!(d <= r.max)) r.max = d;
      }
    } catch (e) { S.bad.push(String(e.message).slice(0, 400)); }
    S.last = performance.now();
  };
};

const code = stripTypeScriptTypes(readFileSync(path.join(HERE, '../../src/render/shaders/pieceSmall.ts'), 'utf8')).replace(/^export /gm, '');
const init = `(${HOOK})((() => { ${code}\n return { smallFor, smallSource, nameIn }; })(), ${DRAWS});`;
let worst = 0, failed = false;
for (const n of names) {
  const dir = mkdtempSync(path.join(tmpdir(), 'small-'));
  const c = await chromium.launchPersistentContext(dir, { channel: 'msedge', headless: true, viewport: { width: 1440, height: 900 }, args: [process.argv.includes('--warp') ? '--use-angle=d3d11-warp' : '--use-angle=d3d11', '--ignore-gpu-blocklist', '--no-proxy-server'] });
  const p = c.pages()[0];
  const bad = [];
  p.on('pageerror', (e) => bad.push(e.message.slice(0, 160)));
  await p.goto(`${BASE}/api/projects`);
  await p.evaluate(SEED, CARDS[n]());
  await p.addInitScript({ content: init });
  await p.goto(BASE);
  try {
    await p.getByRole('button', { name: /^restore/i }).first().click({ timeout: 90000 });
    await p.waitForFunction(() => { const S = window.__small; return (S.draws > 1 || Object.keys(S.not).length) && performance.now() - S.last > 4000; }, null, { timeout: 150000, polling: 500 });
  } catch (e) { bad.push(String(e.message).split('\n')[0]); }
  // the chip's own time for both draws of each (its timer: the draws stand between reads, so each is timed alone)
  await p.evaluate(async () => {
    const S = window.__small;
    for (const t of S.times ?? []) {
      const gl = t.gl, ok = (q) => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE);
      for (let i = 0; i < 200 && !(ok(t.own) && ok(t.small) && ok(t.own2)); i++) await new Promise((r) => setTimeout(r, 5));
      if (!ok(t.own) || !ok(t.small) || !ok(t.own2) || gl.getParameter(gl.getExtension('EXT_disjoint_timer_query_webgl2').GPU_DISJOINT_EXT)) continue;
      const r = S.by[t.name];
      (r.ownMs ??= []).push(gl.getQueryParameter(t.own, gl.QUERY_RESULT) / 1e6);
      (r.smallMs ??= []).push(gl.getQueryParameter(t.small, gl.QUERY_RESULT) / 1e6);
      (r.own2Ms ??= []).push(gl.getQueryParameter(t.own2, gl.QUERY_RESULT) / 1e6);
    }
  });
  const r = await p.evaluate(() => { const { by, not, bad: b, full, before } = window.__small; return { by, not, bad: b, full, before }; });
  console.log(`${n}${r.full ? `   (the first ${DRAWS} draws)` : ''}`);
  for (const [k, v] of Object.entries(r.by)) {
    console.log(`   ${k.padEnd(28)} ${String(v.draws).padStart(3)} draws, compiled in ${String(v.ms).padStart(5)} ms, largest difference ${v.max.toFixed(4)} steps; ${v.differ} of ${v.drawn} drawn values differ, ${v.step} by more than a step`);
    if (v.ownMs?.length) { const sum = (a) => a.reduce((x, y) => x + y, 0); console.log(`      the chip's time, all ${v.ownMs.length} draws: whole program ${sum(v.ownMs).toFixed(1)} ms before the stand-in and ${sum(v.own2Ms).toFixed(1)} ms after it, stand-in ${sum(v.smallMs).toFixed(1)} ms (${Math.round((100 * sum(v.smallMs)) / sum(v.own2Ms))} % of after)`); }
    if (v.where) console.log(`      for one: ${v.where.map((q) => JSON.stringify(q)).join(' ')}`);
    worst = Math.max(worst, v.max);
    if (v.step) failed = true;
  }
  for (const [k, v] of Object.entries(r.not)) console.log(`   no stand-in, ${v} draws: ${k}`);
  if (r.before.length) console.log(`   (errors of the program's own before ${r.before.length} draws: ${[...new Set(r.before)].join(' ')})`);
  for (const b of new Set([...bad, ...r.bad])) { console.log(`   NOT RIGHT: ${b}`); failed = true; }
  await p.goto('about:blank').catch(() => {});
  await c.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 });
}
console.log(`largest difference of all: ${worst.toFixed(4)} steps${failed ? '   FAILED' : ''}`);
process.exit(failed ? 1 : 0);
