#!/usr/bin/env node
/**
 * Cold shader compile bench (docs/ZOOM_TEXTURES.md amendment Z7, gate G11, lane N1).
 *
 * Measures the COLD compile + link time of GLSL programs on the real driver path (headless Edge, ANGLE / D3D11) in a
 * private WebGL2 context, plus the length of the translated HLSL through WEBGL_debug_shaders (a deterministic proxy of
 * the compile cost: the same source always gives the same length). Every run compiles a source that no cache has seen:
 * a unique comment is appended to both stages, which defeats the driver's program cache but not the translation, so
 * the HLSL text stays identical from run to run. Rounds interleave the programs, so a slow moment of the machine
 * is spread over all of them; the first round is a warm-up and is dropped.
 *
 *   node tests/zoom/compilebench.mjs                          measure render-piece, render-table, render-present
 *   node tests/zoom/compilebench.mjs --check                  ... and compare with golden/compile-reference.json
 *   node tests/zoom/compilebench.mjs --record [--runs 9]      ... and write the reference (--force to overwrite)
 *   node tests/zoom/compilebench.mjs --snippet file.glsl      a fragment shader file (a vertex stage is made for it)
 *   node tests/zoom/compilebench.mjs --module /src/render/shaders/desk.ts --fs DESK_FS --vs DESK_VS --label render-desk
 *
 * Options
 *   --runs N            measured rounds (default 5, at least 5 is the gate rule); medians with min / max are reported
 *   --attempts N        whole measurements, at most; stops at the first quiet one, else keeps the quietest (smallest
 *                       median-above-minimum "lift"). Default 1, --record and --check 3: the machine is shared and another
 *                       job's burst inflates a median. --record refuses a measurement whose median is over 5 % above its
 *                       minimum (--noisy accepts it)
 *   --program a,b       programs by name (default render-piece,render-table,render-present, only when there is no --snippet or
 *                       --module; with one of them an explicit --program adds those programs); names are looked up in
 *                       Renderer.RENDER_PROGRAMS, or in the shader modules of the three real programs when the
 *                       renderer cannot be imported. A program that is not in the list yet: use --module / --snippet
 *   --snippet FILE[,FILE]  GLSL fragment source (full shader; without a #version line the project header is prepended).
 *                       `in` varyings of the snippet get a generated vertex stage; --vs FILE gives one of its own
 *   --module PATH --fs EXPORT [--vs EXPORT] [--label NAME]   a Vite-served module that exports the sources as strings
 *   --versus a,b        also measure these programs and print snippet / program ratios (same session, interleaved)
 *   --ref FILE          reference JSON (default tests/zoom/golden/compile-reference.json); --record --ref before.json
 *                       before an edit and --check --ref before.json after it gives "no slower than before the lane"
 *   --limit name=R      allowed ratio against the reference for a program (default 1 + tolerance = 1.05; the lane
 *                       rule "render-piece <= 1.20 x reference" is --limit render-piece=1.20)
 *   --json FILE         write the measured numbers
 *   --base URL          dev server (default http://localhost:5173; it must already run, nothing is started here)
 *   --headed            show the browser
 *
 * Exit code: 0 ok, 1 a check failed (a program over its limit by HLSL length, or by median time on a quiet machine),
 * 2 runner error, 3 inconclusive (the machine was busy and even the fastest run is over the limit: run again).
 * Ratios, not absolute milliseconds, are the gate: the figures depend on the machine and its load. The reference file
 * records the renderer string it was measured on; --check warns when that differs. A quiet machine has every median
 * within 5 % of its minimum; on a busy one the minimum decides the time gate (a regression raises every run).
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const require = createRequire(join(APP, 'package.json'));
const { chromium } = require('playwright-core');

// ------------------------------------------------------------------------------------------------ args
const argv = process.argv.slice(2);
const has = (k) => argv.includes(`--${k}`);
const opt = (k, d = null) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? d : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true;
};
if (has('help') || has('h')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^#!.*\n/, '').replace(/^\/\*\*\n?/, '').replace(/^ \* ?/gm, ''));
  process.exit(0);
}
const BASE = String(opt('base', 'http://localhost:5173')).replace(/\/$/, '');
const REF = resolve(String(opt('ref', join(HERE, 'golden', 'compile-reference.json'))));
const DEFAULT_REF = resolve(join(HERE, 'golden', 'compile-reference.json'));
const RECORD = has('record');
const CHECK = has('check');
const RUNS = Math.max(1, Number(opt('runs', 5)) | 0);
const WARMUP = 1;
/** Whole measurements to take; the quietest one is kept (--record defaults to 3 so the reference is not load-inflated). */
const ATTEMPTS = Math.max(1, Number(opt('attempts', RECORD || CHECK ? 3 : 1)) | 0);
const TOLERANCE = 0.05;
/** A reference is only recorded when every median is within this many percent of its minimum (a quiet machine). */
const QUIET_LIFT_PCT = 5;
const DEFAULT_CAPS = { 'render-piece': 1.2 };
const REAL = ['render-piece', 'render-table', 'render-present'];
const PROGRAMS = String(opt('program', REAL.join(','))).split(',').filter(Boolean);
const LIMITS = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--limit' && argv[i + 1]) {
    const [n, r] = argv[i + 1].split('=');
    LIMITS[n] = Number(r);
  }
}
const VERSUS = String(opt('versus', '')).split(',').filter(Boolean);
if (RECORD && CHECK) {
  console.error('--record and --check exclude each other');
  process.exit(2);
}
if (RUNS < 5) console.error(`note: --runs ${RUNS} is below the 5 runs the gate rule asks for`);

const log = (...a) => console.log(...a);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};
const r3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);

// ------------------------------------------------------------------------------------------------ what to measure
/** The explicit sources (snippet / module) and the named programs of this run. */
const specs = []; // { label, kind: 'name' | 'module' | 'snippet', ... }
// named programs: the default set, or --program; with --snippet / --module only an explicit --program adds them
for (const n of PROGRAMS) if (has('program') || (!opt('snippet') && !opt('module'))) specs.push({ label: n, kind: 'name', name: n });
if (opt('module')) {
  if (!opt('fs')) throw new Error('--module needs --fs EXPORT');
  specs.push({ label: String(opt('label', basename(String(opt('module'))))), kind: 'module', module: String(opt('module')), fs: String(opt('fs')), vs: opt('vs') ? String(opt('vs')) : null });
}
if (opt('snippet')) {
  const files = String(opt('snippet')).split(',').filter(Boolean).map((f) => resolve(f));
  for (const f of files) {
    if (!existsSync(f)) throw new Error(`--snippet ${f}: no such file`);
    specs.push({ label: files.length === 1 ? String(opt('label', basename(f))) : basename(f), kind: 'snippet', fs: readFileSync(f, 'utf8'), vs: opt('vs') ? readFileSync(resolve(String(opt('vs'))), 'utf8') : null });
  }
}
for (const n of VERSUS) if (!specs.some((s) => s.label === n)) specs.push({ label: n, kind: 'name', name: n, versus: true });

// ------------------------------------------------------------------------------------------------ page side
/** Runs inside the blank page: builds the sources, owns the private context, compiles on request. */
async function pageSetup(specs) {
  const out = { errors: [] };
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 4;
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no WebGL2 context');
  const dbg = gl.getExtension('WEBGL_debug_shaders');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  out.renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
  out.glVersion = gl.getParameter(gl.VERSION);
  out.debugShaders = !!dbg;

  // sources
  const sources = {};
  let renderPrograms = null;
  let renderSource = 'Renderer.RENDER_PROGRAMS';
  const needNames = specs.filter((s) => s.kind === 'name');
  if (needNames.length) {
    try {
      renderPrograms = Object.fromEntries((await import('/src/render/Renderer.ts')).RENDER_PROGRAMS.map((p) => [p[0], [p[1], p[2]]]));
    } catch (e) {
      renderSource = 'direct shader modules (Renderer.ts did not import: ' + String(e?.message ?? e).slice(0, 160) + ')';
      const piece = await import('/src/render/shaders/piece.ts');
      const surface = await import('/src/render/shaders/surface.ts');
      const finish = await import('/src/render/shaders/finish.ts');
      renderPrograms = {
        'render-piece': [piece.PIECE_VS, piece.PIECE_FS],
        'render-table': [surface.TABLE_VS, surface.TABLE_FS],
        'render-present': [finish.PRESENT_VS, finish.PRESENT_FS],
      };
    }
  }
  out.source = renderSource;
  const HEADER = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';
  const autoVs = (fs) => {
    const decl = [];
    const set = [];
    for (const m of fs.matchAll(/^\s*(flat\s+)?in\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)\s*;/gm)) {
      const [, flat, type, name] = m;
      const isInt = /^[iu]/.test(type) || type === 'int';
      decl.push(`${isInt ? 'flat ' : flat ?? ''}out ${type} ${name};`);
      set.push(`${name} = ${type}(${isInt ? 'int(a_unit.x * 8.0)' : 'a_unit.x'});`);
    }
    return `#version 300 es\nin vec2 a_unit;\n${decl.join('\n')}\nvoid main() { ${set.join(' ')} gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }\n`;
  };
  const list = [];
  for (const s of specs) {
    let vs;
    let fs;
    if (s.kind === 'name') {
      const p = renderPrograms[s.name];
      if (!p) {
        out.errors.push(`no program named ${s.name} (have ${Object.keys(renderPrograms).join(', ')}); use --module or --snippet for a program that is not registered yet`);
        continue;
      }
      [vs, fs] = p;
    } else if (s.kind === 'module') {
      const m = await import(/* @vite-ignore */ s.module);
      fs = m[s.fs];
      vs = s.vs ? m[s.vs] : null;
      if (typeof fs !== 'string') {
        out.errors.push(`${s.module} has no string export ${s.fs} (exports: ${Object.keys(m).join(', ')})`);
        continue;
      }
      if (s.vs && typeof vs !== 'string') {
        out.errors.push(`${s.module} has no string export ${s.vs}`);
        continue;
      }
    } else {
      fs = s.fs;
      vs = s.vs;
    }
    if (!/^\s*#version/.test(fs)) fs = HEADER + fs;
    if (!vs) vs = autoVs(fs);
    sources[s.label] = [vs, fs];
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(vs + '\u0000' + fs));
    const hash = [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
    list.push({ label: s.label, srcHash: hash, vsChars: vs.length, fsChars: fs.length });
  }
  out.programs = list;
  window.__cb = {
    /** One cold compile + link: ms (wall clock around compile, link and the link-status read that blocks), HLSL lengths. */
    compile(label, nonce) {
      const [vsSrc, fsSrc] = sources[label];
      const bust = `\n// compilebench nonce ${nonce}\n`;
      const t0 = performance.now();
      const v = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(v, vsSrc + bust);
      gl.compileShader(v);
      const f = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(f, fsSrc + bust);
      gl.compileShader(f);
      const p = gl.createProgram();
      gl.attachShader(p, v);
      gl.attachShader(p, f);
      gl.bindAttribLocation(p, 0, 'a_unit');
      gl.linkProgram(p);
      const ok = gl.getProgramParameter(p, gl.LINK_STATUS);
      const ms = performance.now() - t0;
      const res = { ms, ok: !!ok, hlslFs: null, hlslVs: null, log: '' };
      if (dbg) {
        res.hlslFs = (dbg.getTranslatedShaderSource(f) || '').length;
        res.hlslVs = (dbg.getTranslatedShaderSource(v) || '').length;
      }
      if (!ok) res.log = ((gl.getShaderInfoLog(f) || '') + (gl.getShaderInfoLog(v) || '') + (gl.getProgramInfoLog(p) || '')).slice(0, 1500);
      gl.deleteProgram(p);
      gl.deleteShader(v);
      gl.deleteShader(f);
      return res;
    },
    trivial() {
      const nonce = Math.random();
      const v = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(v, `#version 300 es\nin vec2 a_unit; void main(){ gl_Position = vec4(a_unit, 0.0, 1.0); } // ${nonce}`);
      gl.compileShader(v);
      const f = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(f, `#version 300 es\nprecision highp float; out vec4 o; void main(){ o = vec4(${nonce}); }`);
      gl.compileShader(f);
      const p = gl.createProgram();
      gl.attachShader(p, v);
      gl.attachShader(p, f);
      gl.linkProgram(p);
      gl.getProgramParameter(p, gl.LINK_STATUS);
      gl.deleteProgram(p);
    },
  };
  return out;
}

// ------------------------------------------------------------------------------------------------ run
async function measure() {
  const browser = await chromium.launch({ channel: 'msedge', headless: !has('headed'), args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 300 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.error('[pageerror]', String(e.message).slice(0, 400)));
    // a blank page on the dev server's origin: the modules are fetched from the server by dynamic import, the app is not loaded
    await page.route(`${BASE}/__compilebench.html`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>compilebench</title><body></body>' }));
    await page.goto(`${BASE}/__compilebench.html`, { waitUntil: 'load', timeout: 60000 });
    const setup = await page.evaluate(pageSetup, specs.map((s) => ({ ...s })));
    if (setup.errors.length) throw new Error(setup.errors.join('\n'));
    const env = { renderer: setup.renderer, glVersion: setup.glVersion, browser: `${browser.browserType().name()} ${browser.version()}`, source: setup.source, debugShaders: setup.debugShaders };
    log(`renderer: ${env.renderer}`);
    log(`browser ${env.browser}; program sources from ${env.source}; WEBGL_debug_shaders ${env.debugShaders ? 'yes' : 'NO (HLSL length not available)'}`);
    if (!/Direct3D11/i.test(env.renderer)) log('WARNING: the renderer is not ANGLE/D3D11; compile figures are not comparable with the reference');
    const labels = setup.programs.map((p) => p.label);
    await page.evaluate(() => window.__cb.trivial());
    const t0 = Date.now();
    /** One attempt: a warm-up round and RUNS measured rounds, programs interleaved; returns the statistics per program. */
    const attempt = async (a) => {
      const raw = Object.fromEntries(labels.map((l) => [l, []]));
      for (let round = -WARMUP; round < RUNS; round++) {
        const row = [];
        for (const l of labels) {
          const r = await page.evaluate(({ l, n }) => window.__cb.compile(l, n), { l, n: `${Date.now()}_${Math.random()}` });
          if (!r.ok) throw new Error(`${l}: link failed\n${r.log}`);
          if (round >= 0) raw[l].push(r);
          row.push(`${l} ${Math.round(r.ms)} ms`);
        }
        log(`  ${ATTEMPTS > 1 ? `attempt ${a}/${ATTEMPTS} ` : ''}${round < 0 ? 'warm-up' : `round ${round + 1}/${RUNS}`} (${Math.round((Date.now() - t0) / 1000)} s): ${row.join(' | ')}`);
      }
      // statistics; a run whose HLSL length differs from the usual one was a cache hit (or a different source): dropped
      const results = {};
      for (const p of setup.programs) {
        const runs = raw[p.label];
        const counts = new Map();
        for (const r of runs) counts.set(r.hlslFs, (counts.get(r.hlslFs) ?? 0) + 1);
        const usual = [...counts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
        const good = runs.filter((r) => r.hlslFs === usual);
        const ms = good.map((r) => r.ms);
        results[p.label] = {
          runs: ms.map((v) => Math.round(v)),
          median: Math.round(median(ms)),
          min: Math.round(Math.min(...ms)),
          max: Math.round(Math.max(...ms)),
          spreadPct: r3(((Math.max(...ms) - Math.min(...ms)) / median(ms)) * 100),
          liftPct: r3((median(ms) / Math.min(...ms) - 1) * 100),
          hlslFs: usual,
          hlslVs: good[0]?.hlslVs ?? null,
          droppedRuns: runs.length - good.length,
          srcHash: p.srcHash,
          vsChars: p.vsChars,
          fsChars: p.fsChars,
        };
      }
      return results;
    };
    // The machine is shared: another job's burst inflates a median. liftPct = how far the median sits above the minimum;
    // with --attempts N the attempt with the smallest worst lift (the quietest) is the one reported and recorded.
    const attempts = [];
    const score = (res) => Math.max(...Object.values(res).map((r) => r.liftPct ?? 0));
    for (let a = 1; a <= ATTEMPTS; a++) {
      attempts.push(await attempt(a));
      if (score(attempts[a - 1]) <= QUIET_LIFT_PCT) break; // a quiet measurement: no need for another attempt
    }
    let best = 0;
    attempts.forEach((res, i) => {
      if (score(res) < score(attempts[best])) best = i;
    });
    if (attempts.length > 1) log(`  attempts: ${attempts.map((res, i) => `#${i + 1} worst median lift ${score(res)}%${i === best ? ' (kept)' : ''}`).join(', ')}`);
    return { env, results: attempts[best] };
  } finally {
    await browser.close();
  }
}

// ------------------------------------------------------------------------------------------------ report
const fmt = (v, w) => String(v ?? '-').padStart(w);
function table(results, ref, mainLabels) {
  const lines = [];
  lines.push(`${'program'.padEnd(18)}${fmt('runs', 5)}${fmt('median', 9)}${fmt('min', 7)}${fmt('max', 7)}${fmt('lift', 7)}${fmt('HLSL fs', 10)}${fmt('HLSL vs', 9)}${ref ? '   vs reference (time / HLSL)' : ''}`);
  for (const l of mainLabels) {
    const r = results[l];
    let tail = '';
    if (ref) {
      const e = ref.programs?.[l];
      tail = e ? `   ${(r.median / e.median).toFixed(3)} / ${r.hlslFs && e.hlslFs ? (r.hlslFs / e.hlslFs).toFixed(3) : '-'}${e.srcHash === r.srcHash ? '  (same source)' : '  (source changed)'}` : '   (no reference entry)';
    }
    lines.push(`${l.padEnd(18)}${fmt(r.runs.length, 5)}${fmt(`${r.median} ms`, 9)}${fmt(r.min, 7)}${fmt(r.max, 7)}${fmt(`${Math.round(r.liftPct)}%`, 7)}${fmt(r.hlslFs, 10)}${fmt(r.hlslVs, 9)}${tail}`);
    if (r.droppedRuns) lines.push(`${''.padEnd(18)}note: ${r.droppedRuns} run(s) dropped (HLSL length differed: a driver cache hit?)`);
  }
  return lines.join('\n');
}

let code = 0;
try {
  log(`compilebench: ${specs.map((s) => s.label).join(', ')}; ${RUNS} measured round(s) after ${WARMUP} warm-up round; server ${BASE}`);
  const { env, results } = await measure();
  const mainLabels = specs.filter((s) => !s.versus).map((s) => s.label);
  const all = specs.map((s) => s.label);
  let ref = null;
  if (CHECK) {
    if (!existsSync(REF)) throw new Error(`no reference at ${REF}; record one with --record`);
    ref = JSON.parse(readFileSync(REF, 'utf8'));
  }
  log('');
  log(table(results, ref, all));
  log('');
  if (VERSUS.length) {
    for (const l of mainLabels) {
      for (const v of VERSUS) {
        if (l === v || !results[l] || !results[v]) continue;
        log(`${l} / ${v}: time ${(results[l].median / results[v].median).toFixed(3)}, HLSL fs ${results[l].hlslFs && results[v].hlslFs ? (results[l].hlslFs / results[v].hlslFs).toFixed(3) : '-'}`);
      }
    }
    log('');
  }
  if (opt('json')) {
    writeFileSync(resolve(String(opt('json'))), JSON.stringify({ env, runs: RUNS, results }, null, 2) + '\n');
    log(`wrote ${resolve(String(opt('json')))}`);
  }

  if (RECORD) {
    if (existsSync(REF) && !has('force') && REF === DEFAULT_REF) throw new Error(`${REF} exists: pass --force to overwrite the golden reference`);
    if (RUNS < 5) throw new Error('a reference needs at least 5 runs');
    const noisy = Object.entries(results).filter(([, r]) => r.liftPct > QUIET_LIFT_PCT).map(([l, r]) => `${l} median ${r.liftPct} % above its minimum`);
    if (noisy.length && !has('noisy')) throw new Error(`too noisy to be a reference (a quiet machine has every median within ${QUIET_LIFT_PCT} % of its minimum: ${noisy.join(', ')}). Another job is using the machine: run again when it is quiet, with more --attempts, or pass --noisy to accept it`);
    let doc = { schema: 1, programs: {} };
    if (existsSync(REF) && PROGRAMS.length < REAL.length) doc = JSON.parse(readFileSync(REF, 'utf8')); // a partial record merges
    doc.schema = 1;
    doc.about =
      'Cold compile + link of the real render programs on ANGLE/D3D11 (headless Edge, private WebGL2 context, nonce-busted source), ' +
      'as the median of the measured rounds with min / max, and the translated-HLSL length (WEBGL_debug_shaders), which is deterministic. ' +
      'Written by tests/zoom/compilebench.mjs --record; read by --check. Gate G11 compares ratios against this file, not absolute times: ' +
      'a program passes when median time and HLSL length are within its limit (default 1 + tolerance; render-piece may grow to caps["render-piece"]).';
    doc.recorded = new Date().toISOString();
    doc.environment = { renderer: env.renderer, browser: env.browser, runs: RUNS, attempts: ATTEMPTS, warmupRounds: WARMUP, programSource: env.source };
    doc.tolerance = TOLERANCE;
    doc.caps = { ...DEFAULT_CAPS, ...(doc.caps ?? {}) };
    for (const l of mainLabels) {
      const r = results[l];
      doc.programs[l] = { median: r.median, min: r.min, max: r.max, runs: r.runs, hlslFs: r.hlslFs, hlslVs: r.hlslVs, srcHash: r.srcHash, vsChars: r.vsChars, fsChars: r.fsChars };
    }
    mkdirSync(dirname(REF), { recursive: true });
    writeFileSync(REF, JSON.stringify(doc, null, 2) + '\n');
    log(`recorded ${mainLabels.join(', ')} -> ${REF}`);
  }

  if (CHECK) {
    const tol = ref.tolerance ?? TOLERANCE;
    const caps = { ...DEFAULT_CAPS, ...(ref.caps ?? {}) };
    if (ref.environment?.renderer && ref.environment.renderer !== env.renderer) {
      log(`WARNING: the reference was measured on "${ref.environment.renderer}", this run on "${env.renderer}": time ratios are not meaningful`);
    }
    // Three outcomes per program. The translated HLSL length is deterministic and decides alone: over the limit is FAIL.
    // The time is judged on the MEDIAN when the machine was quiet (median within 5 % of the minimum). When it was busy a
    // burst of another job inflates the median but never the fastest run, so the MINIMUM decides: a minimum within the limit
    // passes (a real regression raises every run, the minimum too); a minimum over the limit cannot be told from load and is
    // INCONCLUSIVE (run again when the machine is quiet); it is not a FAIL.
    let failed = 0;
    let inconclusive = 0;
    for (const l of mainLabels) {
      const r = results[l];
      const e = ref.programs?.[l];
      if (!e) {
        log(`SKIP ${l}: no entry in the reference`);
        continue;
      }
      // the lane rule: the default limit is the tolerance; a program with a cap in the reference (render-piece 1.20) is NOT
      // allowed to grow to it by default (the cap is passed with --limit by the lane that is allowed to spend it)
      const limit = LIMITS[l] ?? 1 + tol;
      const cap = caps[l];
      const tRatio = r.median / e.median;
      const mRatio = r.min / e.min;
      const hRatio = r.hlslFs && e.hlslFs ? r.hlslFs / e.hlslFs : null;
      const busy = r.liftPct > QUIET_LIFT_PCT;
      const timeRatio = busy ? mRatio : tRatio; // the figure the time gate uses
      const bad = [];
      const unsure = [];
      const notes = [];
      if (hRatio !== null && hRatio > limit) bad.push(`HLSL length ${r.hlslFs} is ${hRatio.toFixed(3)} x the reference ${e.hlslFs} (limit ${limit})`);
      if (cap && hRatio !== null && hRatio > cap) bad.push(`HLSL over the ledger cap ${cap} x`);
      if (timeRatio > limit) {
        const msg = `${busy ? 'minimum' : 'median'} time ${busy ? r.min : r.median} ms is ${timeRatio.toFixed(3)} x the reference ${busy ? e.min : e.median} ms (limit ${limit})`;
        (busy ? unsure : bad).push(msg);
      }
      if (cap && timeRatio > cap) (busy ? unsure : bad).push(`time over the ledger cap ${cap} x`);
      if (busy) notes.push(`busy machine: the median is ${r.liftPct} % above the minimum, so the minimum decides (median ${tRatio.toFixed(3)} x, minimum ${mRatio.toFixed(3)} x)`);
      if (e.srcHash === r.srcHash && hRatio !== null && hRatio !== 1) notes.push('same source but a different HLSL length: the driver or browser changed');
      if (timeRatio < 1 - tol) notes.push(`faster than the reference by more than ${tol * 100} %`);
      const verdict = bad.length ? 'FAIL' : unsure.length ? 'WAIT' : 'ok  ';
      log(`${verdict} ${l}: time ${timeRatio.toFixed(3)} x, HLSL ${hRatio === null ? 'n/a' : `${hRatio.toFixed(3)} x`}, limit ${limit}${notes.length ? ` (${notes.join('; ')})` : ''}`);
      for (const b of bad) log(`       ${b}`);
      for (const u of unsure) log(`       ${u}: not provable on a busy machine, run again when it is quiet`);
      if (bad.length) failed++;
      else if (unsure.length) inconclusive++;
    }
    log(failed ? `${failed} program(s) over the limit` : inconclusive ? `compile gate: INCONCLUSIVE for ${inconclusive} program(s) (machine busy, exit 3)` : 'compile gate: ok');
    code = failed ? 1 : inconclusive ? 3 : 0;
  }
} catch (e) {
  console.error(String(e?.stack ?? e));
  code = 2;
}
process.exit(code);
