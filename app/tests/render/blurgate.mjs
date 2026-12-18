#!/usr/bin/env node
/**
 * The render-defaults gate runner (render defaults design A, C.6, D, F; gates G1-G3, G5-G9, G16, G17, G20, G22, G23,
 * G26). OWNER: qa-gates. Drives headless Edge (the app's playwright-core) against the running Vite dev server, or a
 * production build served by route interception (--dist), and the harness scene 'blur-gate'
 * (src/harness/scenes/blurGate.ts: the chart, the capture sources, the measuring).
 *
 *   node tests/render/blurgate.mjs [--only chart,print,demo,viewport,app,shots,checks] [--styles a,b] [--out <dir>]
 *                                  [--label after] [--dist <dir>] [--quick] [--sheets]
 *
 * Sections
 *   chart     G5 (styles) / G6 (generic + exempt) edge width x Clean at every depth slot and corner; G9 texture; G22 tone.
 *             Styles: scale 1 at the five ladder levels and the style's own skill, scale 2 at 0, own, 1.
 *             Generic (camera dslr, phone, film colour / tungsten / bw / highspeed / disposable / instant, scanner
 *             colour): scale 1 at the five levels, scale 2 at 0, .5, 1. Exempt (camera compact, scanner photocopy):
 *             scale 1 gated at 1.90, scale 2 and tone recorded (design A.7). G7's deep-chart part: acutance >= .95 at
 *             scale 1, scale 2 recorded. Explicit exemptions (EXEMPTIONS below: design A.7 and the ones proposed to
 *             the lead) are listed in gates.md under "Exempt", never passed silently.
 *   print     G23: printed edge x unprinted (inkjet on printer, photo on matte photo <= 1.10; materials skill = the
 *             future maker Materials channel: <= 1.10 from Weekend crafter up, <= 1.30 at every level).
 *   demo      G7: demo-card acutance >= 0.95 x Clean per style (own capture).
 *   viewport  G8: the chart in the app viewport (?render=1): fit <= Clean + 0.5 px at dpr 1 and 2, 100 % <= 1.30 x at
 *             dpr 1, dpr 2 at 100 % recorded.
 *   app       G16 export unchanged by the Render switch (sha256 equal, or within the export's own jitter: max step 1 on
 *             <= 0.5 % of the pixels, recorded); G17 frame time on / off, no new GPU programs; G26 zoom,
 *             pan and hit tests unchanged by a toggle. Needs engine.setRenderOn (skipped in builds without it).
 *   shots     G20: style gallery (scale 1), the app at fit for every style with render on, render off for cutglue and
 *             diorama, the switch on and off, the Render tab note.
 *   checks    G1-G3: tsc, vitest, tests/diag/crash.mjs, tests/project/roundtrip.mjs; G17 shader diff (read-only git).
 *
 * Output: <out>/<label>/results.json, gates.md, shots/, sheets/. Exit 1 when a gate fails, 2 on a runner error.
 * Default out: <os tmpdir>/gluesday-blurgate. Expected runtime: chart ~8 min, viewport ~6 min, the rest ~6 min
 * (checks: vitest ~3 min). Never restarts the dev server; reloads (HMR) are retried.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = resolve(APP, '..');
const require = createRequire(join(APP, 'package.json'));
const { chromium } = require('playwright-core');

// ------------------------------------------------------------------------------------------------ args
const argv = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? d : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true;
};
const ALL_SECTIONS = ['chart', 'print', 'demo', 'viewport', 'app', 'shots', 'checks'];
const DIST = flag('dist');
const BASE = flag('base') || (DIST ? 'http://127.0.0.1:8765' : 'http://localhost:5173');
const LABEL = flag('label') || (DIST ? 'before' : 'after');
const OUT = resolve(flag('out') || join(tmpdir(), 'gluesday-blurgate'), LABEL);
const ONLY = (flag('only') || ALL_SECTIONS.join(',')).split(',').filter((s) => ALL_SECTIONS.includes(s));
const QUICK = !!flag('quick');
const SHEETS = !!flag('sheets');
const STYLE_FILTER = flag('styles') ? String(flag('styles')).split(',') : null;
mkdirSync(OUT, { recursive: true });

const LADDER = [0, 0.25, 0.5, 0.75, 1];
const LADDER_NAME = { 0: 'Daycare', 0.25: 'Kindergarten', 0.5: 'Weekend crafter', 0.75: 'Master paper artist', 1: 'God-like' };
const GENERIC = ['camera', 'phone', 'film', 'film:tungsten', 'film:bw', 'film:highspeed', 'film:disposable', 'film:instant', 'scanner'];
const EXEMPT = ['camera:compact', 'scanner:photocopy'];
const GENERIC_CHART = 'diorama';
const ARGS = ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--enable-unsafe-swiftshader'];
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.map': 'application/json',
  '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.txt': 'text/plain',
};

const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};
const r3 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000);
const isReload = (e) => /Execution context was destroyed|Target page, context or browser has been closed|navigation|Cannot find context|__blurGate is undefined|reading 'run'/i.test(String(e?.message ?? e));

// ------------------------------------------------------------------------------------------------ browser
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ARGS });
async function newContext({ width = 1600, height = 1000, dpr = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  if (DIST) {
    if (!existsSync(join(DIST, 'index.html'))) throw new Error(`no build in ${DIST}`);
    await ctx.route(`${BASE}/**`, async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname.startsWith('/api') || u.pathname.startsWith('/references')) return route.continue();
      let p = decodeURIComponent(u.pathname);
      if (p === '/') p = '/index.html';
      const f = join(DIST, p);
      if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
      return route.fulfill({ status: 200, body: readFileSync(f), headers: { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' } });
    });
  }
  return ctx;
}
function collect(page, into) {
  page.on('console', (m) => {
    if (m.type() === 'error') into.push(`[error] ${m.text().slice(0, 400)}`);
  });
  page.on('pageerror', (e) => into.push(`[pageerror] ${e.message.slice(0, 400)}`));
}

/** The harness page with window.__blurGate; re-opened when a hot reload destroys it. */
class Harness {
  constructor(ctx, errors) {
    this.ctx = ctx;
    this.errors = errors;
    this.page = null;
  }
  async open() {
    if (this.page) await this.page.close().catch(() => {});
    this.page = await this.ctx.newPage();
    collect(this.page, this.errors);
    await this.page.goto(`${BASE}/harness.html?scene=blur-gate&capture=clean&scale=0.25&ids=fixed`, { waitUntil: 'load', timeout: 300000 });
    await this.page.waitForFunction(() => window.__harnessDone === true, null, { timeout: 600000 });
    const err = await this.page.evaluate(() => window.__harnessError ?? null);
    if (err) throw new Error(`harness: ${err}`);
    this.info = await this.page.evaluate(() => window.__blurGate.info());
    return this;
  }
  async call(fn, arg) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.page.evaluate(fn, arg);
      } catch (e) {
        if (attempt < 3 && isReload(e)) {
          log(`  harness reloaded (${String(e.message).split('\n')[0]}): re-opening`);
          await sleep(2000);
          await this.open();
          continue;
        }
        throw e;
      }
    }
  }
  run(opts) {
    return this.call((o) => window.__blurGate.run(o), opts);
  }
}

const results = { label: LABEL, base: BASE, dist: DIST, started: new Date().toISOString(), sections: ONLY, errors: [] };
const fails = [];
const saveJson = () => writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 1));
function savePng(name, b64) {
  const f = join(OUT, name);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, Buffer.from(b64, 'base64'));
  return f;
}

// ------------------------------------------------------------------------------------------------ A.11 suggestions
/** The design's A.11 tuning step for a failing capture (owner: defaults). */
function suggestion(drawn, kind) {
  if (!drawn) return 'see design A.11';
  const b = drawn.block ?? {};
  const f = (v) => Math.round(v * 1000) / 1000;
  const out = [];
  switch (drawn.mode) {
    case 'camera':
      if (kind !== 'texture') {
        if (b.depthOfField > 0) out.push(`camera.depthOfField ${b.depthOfField} -> 0 (DOF never above 0)`);
        if (b.lens > 0.04) out.push(`camera.lens ${b.lens} -> ${f(Math.max(0.04, b.lens - 0.02))}`);
        if (b.glow > 0) out.push(`camera.glow ${b.glow} -> ${f(Math.max(0, b.glow - 0.03))}`);
      }
      if (kind === 'tone' && b.vignette > 0) out.push(`camera.vignette ${b.vignette} -> ${f(Math.max(0, b.vignette - 0.05))}`);
      break;
    case 'phone':
      if (b.processing > 0.15) out.push(`phone.processing ${b.processing} -> ${f(Math.max(0.15, b.processing - 0.05))}`);
      else out.push(`phone.processing at its floor .15: flag the noise-reduction sigma floor to the lead`);
      if (kind === 'tone' && b.vignette > 0) out.push(`phone.vignette ${b.vignette} -> ${f(Math.max(0, b.vignette - 0.05))}`);
      break;
    case 'film':
      for (const k of ['halation', 'fade', 'vignette']) if (b[k] > 0) out.push(`film.${k} ${b[k]} -> ${f(Math.max(0, b[k] - 0.05))}`);
      break;
    case 'scanner':
      if (b.depthBlur > 0) out.push(`scanner.depthBlur ${b.depthBlur} -> ${f(Math.max(0, b.depthBlur - 0.005))}`);
      break;
    default:
      out.push(`${drawn.mode}: no A.11 rule; report to the lead`);
  }
  return out.length ? out.join('; ') : 'nothing left to lower: report to the lead';
}

function fail(gate, owner, what, numbers, suggest) {
  fails.push({ gate, owner, what, numbers, suggest });
}

// ------------------------------------------------------------------------------------------------ exemptions
/**
 * Explicit exemptions. A chart row that misses a limit ONLY on an exempted measure, within the exemption's
 * allowance, is listed under "Exempt" in gates.md / results.json (never passed silently, never counted as a failure);
 * beyond the allowance it fails as usual. status 'design A.7' = written in the design; 'lead-accepted 18 Dec' = proposed by the fixer, accepted by the lead (a deliberate lo-fi look, not a defect); was awaiting the
 * lead's decision (delete the entry and the row fails again). None of these is reachable by an A.11 defaults knob.
 */
const isScanLook = (r) => r.drawn?.mode === 'scanner' && r.drawn?.block?.kind !== 'photocopy';
const EXEMPTIONS = [
  {
    id: 'lofi-tone', status: 'design A.7', gates: ['G22'], measure: /./,
    applies: (r) => r.group === 'exempt', allow: () => true,
    reason: 'exempt lo-fi chips (2000s digicam, photocopy): edges gated at 1.90 at scale 1, scale 2 and tone recorded only',
  },
  {
    id: 'scanner-clip', status: 'lead-accepted 18 Dec', gates: ['G22'], measure: /^clipping/,
    applies: isScanLook, allow: (r) => r.tone.clipDelta <= 0.08,
    reason: "the renderer's deliberate flatbed white clip ('scanClip', render/capture/uniforms.ts, ref 19); depthBlur 0 and sharpening 0 do not remove it, and uniforms.ts is outside this change (G17). Allowance: Clean + 8 %",
  },
  {
    id: 'highspeed-clip', status: 'lead-accepted 18 Dec', gates: ['G22'], measure: /^clipping/,
    applies: (r) => r.id === 'film:highspeed', allow: (r) => r.tone.clipDelta <= 0.08,
    reason: "grain .70 is the high-speed stock's character (a chip the user picks on purpose); grain .50 still clips +1.24 %. Allowance: Clean + 8 %",
  },
  {
    id: 'scanner-s2-edge', status: 'lead-accepted 18 Dec', gates: ['G5', 'G6'], measure: /^edge/,
    applies: (r) => isScanLook(r) && r.scale === 2, allow: (r) => r.edge.worst <= 1.6,
    reason: 'a fixed scanner-path edge of about 0.07 mm (0.7 px at 600 dpi) on charts whose Clean edge is very sharp: depthBlur 0 leaves zine at 1.505, sharpening 0 makes it worse; scale 1 passes (zine 1.09, silhouette 0.93). Allowance: 1.60 at scale 2',
  },
];
const exempted = [];
/** The exemptions covering failed measure `m` of row `r` for `gate` (all must allow it). */
const exemptionFor = (gate, r, m) => EXEMPTIONS.find((e) => e.gates.includes(gate) && e.measure.test(m) && e.applies(r) && e.allow(r)) ?? null;

// ------------------------------------------------------------------------------------------------ chart (G5 G6 G9 G22)
async function sectionChart(h) {
  const styles = h.info.styles.filter((s) => !STYLE_FILTER || STYLE_FILTER.includes(s.id));
  const levels = QUICK ? [0, 0.5, 1] : LADDER;
  const jobs = [];
  for (const scale of [1, 2]) {
    for (const s of styles) {
      const sk = scale === 1 ? [...levels, 'own'] : [0, 'own', 1];
      for (const k of sk) jobs.push({ group: 'style', id: s.id, style: s.id, capture: 'style', skill: k, scale });
    }
    if (!STYLE_FILTER || STYLE_FILTER.includes(GENERIC_CHART)) {
      for (const g of [...GENERIC, ...EXEMPT]) {
        const sk = scale === 1 ? levels : [0, 0.5, 1];
        for (const k of sk) jobs.push({ group: EXEMPT.includes(g) ? 'exempt' : 'generic', id: g, style: GENERIC_CHART, capture: g, skill: k, scale });
      }
    }
  }
  const rows = [];
  const t0 = Date.now();
  for (const [i, j] of jobs.entries()) {
    const opts = { mode: 'chart', style: j.style, capture: j.capture, skill: j.skill === 'own' ? '' : j.skill, scale: j.scale };
    const sheet = SHEETS && j.scale === 1 && (j.skill === 'own' || (j.group !== 'style' && j.skill === 0.5));
    const r = await h.run(sheet ? { ...opts, png: 'sheet' } : opts);
    if (!r.ok) {
      results.errors.push(`chart ${JSON.stringify(opts)}: ${r.error.split('\n')[0]}`);
      rows.push({ ...j, error: r.error.split('\n')[0] });
      continue;
    }
    if (r.png) {
      savePng(`sheets/${j.id.replace(':', '-')}_s${j.scale}_${j.skill}.png`, r.png);
      delete r.png;
    }
    const v = r.verdict;
    const row = {
      ...j,
      skillValue: r.capture.skill,
      label: r.capture.label,
      source: r.capture.source,
      skillIgnored: r.capture.skillIgnored,
      exemptEdge: r.capture.exemptEdge,
      exemptBlack: r.capture.exemptBlack,
      drawn: r.capture.drawn,
      size: r.size,
      sizeOk: r.sizeOk,
      edge: v.edge,
      edgeLo: v.edgeLo,
      markers: r.markers.map((m) => ({ slot: m.slot, kind: m.kind, top: m.top, w: m.w, clean: m.clean, ratio: m.ratio })),
      tone: { black: r.tone.black, white: r.tone.white, blackLift: r.tone.blackLift, whiteRatio: r.tone.whiteRatio, michelsonRatio: r.tone.michelsonRatio, michelsonGated: r.tone.michelsonGated, vignette: r.tone.vignette, cleanVignette: r.tone.clean.vignette, clip: r.tone.clip, clipLo: r.tone.clipLo, clipHi: r.tone.clipHi, cleanClipLo: r.tone.clean.clipLo, cleanClipHi: r.tone.clean.clipHi, clipDelta: r.tone.clipDelta, failed: v.tone.failed, pass: v.tone.pass },
      texture: { ratio: r.texture.ratio, norm: r.texture.norm, clean: r.texture.clean.norm },
      acutance: r.acutance.ratio,
    };
    rows.push(row);
    if ((i + 1) % 10 === 0 || i === jobs.length - 1) log(`  chart ${i + 1}/${jobs.length} (${Math.round((Date.now() - t0) / 1000)} s) last: ${row.label} s${j.scale} edge ${v.edge.worst}@${v.edge.where}`);
  }
  results.chart = rows;
  // ---- gates
  for (const r of rows) {
    if (r.error) {
      fail(r.group === 'style' ? 'G5' : 'G6', 'qa-gates', `${r.id} s${r.scale} @${r.skill}: chart error`, r.error, 'runner error');
      continue;
    }
    const where = `${r.group === 'style' ? 'style ' : ''}${r.id} @${r.skill === 'own' ? `own ${r.skillValue}` : r.skill} scale ${r.scale}`;
    // G5 / G6 edges: gated at scale 1 and 2, exempt chips at scale 1 only (1.90)
    const edgeGated = !(r.group === 'exempt' && r.scale === 2);
    r.gates = {};
    if (edgeGated) {
      const gate = r.group === 'style' ? 'G5' : 'G6';
      const ex = r.edge.pass ? null : exemptionFor(gate, r, 'edge');
      r.gates.edge = r.edge.pass || !!ex;
      if (ex) {
        r.edgeExempt = ex.id;
        exempted.push({ gate, exemption: ex.id, status: ex.status, where, numbers: `edge ${r.edge.worst}x Clean at ${r.edge.where} (limit ${r.edge.limit}; allowance 1.90): ${markerLine(r)}` });
      } else if (!r.edge.pass) fail(gate, 'defaults', `${where}: edge ${r.edge.worst}x Clean at ${r.edge.where} > ${r.edge.limit}`, markerLine(r), suggestion(r.drawn, 'edge'));
    }
    // G9 texture: styles at 0, own, 1; phone at 0, .25, .5 (scale 1)
    const texGated = r.scale === 1 && ((r.group === 'style' && (r.skill === 0 || r.skill === 'own' || r.skill === 1)) || (r.id === 'phone' && [0, 0.25, 0.5].includes(r.skill)));
    if (texGated) {
      r.gates.texture = r.texture.ratio >= 0.8;
      if (!r.gates.texture) fail('G9', 'defaults', `${where}: texture ${r.texture.ratio}x Clean < 0.80`, `norm ${r.texture.norm} vs Clean ${r.texture.clean}`, suggestion(r.drawn, 'texture'));
    }
    // G7, deep-chart part: acutance >= 0.95 x Clean at scale 1 (the exempt chips recorded). Scale 2 is RECORDED, not
    // gated (glow is the driver there: Cut & Glue .94 at its own .12, .958 at 0): a lead decision, listed in gates.md.
    // Instant film is not measured: its print frame makes the export a different size (2056x3276 vs Clean 1500x2100 at
    // scale 1), so Clean's edge mask does not line up with the picture (the edge markers above are located, so G6 holds)
    r.acutanceNa = r.drawn?.mode === 'film' && r.drawn?.block?.stock === 'instant' ? 'print frame: not the same pixel grid as Clean' : null;
    if (r.scale === 1 && r.group !== 'exempt' && !r.acutanceNa && Number.isFinite(r.acutance)) {
      r.gates.acutance = r.acutance >= 0.95;
      if (!r.gates.acutance) fail('G7', 'defaults', `${where}: chart acutance ${r.acutance}x Clean < 0.95`, `glow ${r.drawn?.block?.glow ?? '-'}`, suggestion(r.drawn, 'tone'));
    }
    // G22 tone: every scale-1 row (instant black recorded up to +24)
    if (r.scale === 1) {
      const numbers = `black +${r.tone.blackLift}, white x${r.tone.whiteRatio}, contrast x${r.tone.michelsonRatio}, corners ${r.tone.vignette}, clip +${r.tone.clipDelta} (channel at 0: ${r.tone.clipLo}, at 255: ${r.tone.clipHi}; Clean ${r.tone.cleanClipLo} / ${r.tone.cleanClipHi})`;
      const left = [];
      const covered = [];
      for (const m of r.tone.failed) {
        const ex = exemptionFor('G22', r, m);
        if (ex) covered.push([m, ex]);
        else left.push(m);
      }
      r.gates.tone = left.length === 0;
      if (covered.length) {
        r.toneExempt = covered.map(([m, ex]) => `${m} (${ex.id})`);
        for (const [m, ex] of covered) exempted.push({ gate: 'G22', exemption: ex.id, status: ex.status, where, numbers: `${m}: ${numbers}` });
      }
      if (left.length) fail('G22', 'defaults', `${where}: ${left.join('; ')}`, numbers, suggestion(r.drawn, 'tone'));
    }
  }
  saveJson();
}
const markerLine = (r) => r.markers.filter((m) => m.kind !== 'lo').map((m) => `${m.slot} ${m.w}/${m.clean}=${m.ratio}`).join(', ');

// ------------------------------------------------------------------------------------------------ print (G23)
async function sectionPrint(h) {
  const rows = [];
  for (const [skill, scale] of [['', 1], [0, 1], [0.25, 1], [0.5, 1], [0.75, 1], [1, 1], ['', 2]]) {
    const r = await h.run({ mode: 'print', skill, scale });
    if (!r.ok) {
      results.errors.push(`print skill ${skill} s${scale}: ${r.error.split('\n')[0]}`);
      fail('G23', 'qa-gates', `print chart skill ${skill} scale ${scale}: error`, r.error.split('\n')[0], 'runner error');
      continue;
    }
    rows.push({ skill: skill === '' ? null : skill, scale, rows: r.rows, verdict: r.verdict });
    const gated = scale === 1;
    if (gated && !r.verdict.pass) {
      fail('G23', 'lead (print path; Materials channel later)', `print ${r.verdict.where} ${r.verdict.worst}x unprinted > ${r.verdict.limit} (materials skill ${skill === '' ? 'none' : skill})`, JSON.stringify(r.rows.filter((x) => x.gated).map((x) => [x.mode, x.paper, x.w, x.ratio])), 'no capture value: the print path itself');
    }
  }
  results.print = rows;
  log(`  print: ${rows.map((x) => `skill ${x.skill ?? '-'} s${x.scale}: ${x.verdict.worst}@${x.verdict.where}`).join(' | ')}`);
  saveJson();
}

// ------------------------------------------------------------------------------------------------ demo (G7)
async function sectionDemo(h) {
  const rows = [];
  for (const s of h.info.styles.filter((x) => !STYLE_FILTER || STYLE_FILTER.includes(x.id))) {
    const r = await h.run({ mode: 'demo', style: s.id, capture: 'style', scale: 1, png: SHEETS ? 'full' : 'none' });
    if (!r.ok) {
      results.errors.push(`demo ${s.id}: ${r.error.split('\n')[0]}`);
      fail('G7', 'qa-gates', `demo ${s.id}: error`, r.error.split('\n')[0], 'runner error');
      continue;
    }
    if (r.png) {
      savePng(`sheets/demo_${s.id}_clean-vs-own.png`, r.png);
      delete r.png;
    }
    rows.push({ style: s.id, skill: r.capture.skill, label: r.capture.label, drawn: r.capture.drawn, ratio: r.acutance.ratio, raw: r.acutance.raw, contrast: r.acutance.contrast, maxTopMm: r.maxTopMm, pass: r.verdict.acutance.pass });
    if (!r.verdict.acutance.pass) fail('G7', 'defaults', `demo ${s.id} (${r.capture.label}): acutance ${r.acutance.ratio} < 0.95`, `edge step ${r.acutance.raw}, contrast ${r.acutance.contrast}`, suggestion(r.capture.drawn, 'edge'));
  }
  results.demo = rows;
  log(`  demo: ${rows.map((x) => `${x.style} ${x.ratio}`).join(', ')}`);
  saveJson();
}

// ------------------------------------------------------------------------------------------------ viewport (G8)
/** Installed in the app page: 10-90 widths of rects (device px) on the viewport canvas (blurGate.ts markerStats). */
function installMeasure() {
  const luma = (d, n) => {
    const L = new Float32Array(n);
    for (let i = 0, o = 0; i < n; i++, o += 4) L[i] = 0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2];
    return L;
  };
  const esf = (Y, rect, side, half) => {
    const at = (x, y) => Y.L[Math.min(Y.h - 1, Math.max(0, y)) * Y.w + Math.min(Y.w - 1, Math.max(0, x))];
    const [x0, y0, x1, y1] = rect;
    const prof = new Float64Array(2 * half + 1);
    let n = 0;
    if (side === 'l' || side === 'r') {
      const ya = Math.round(y0 + 0.2 * (y1 - y0));
      const yb = Math.round(y1 - 0.2 * (y1 - y0));
      const xe = side === 'l' ? Math.round(x0) : Math.round(x1) - 1;
      const s = side === 'l' ? 1 : -1;
      for (let y = ya; y <= yb; y++, n++) for (let i = 0; i < prof.length; i++) prof[i] += at(xe + s * (i - half), y);
    } else {
      const xa = Math.round(x0 + 0.2 * (x1 - x0));
      const xb = Math.round(x1 - 0.2 * (x1 - x0));
      const ye = side === 't' ? Math.round(y0) : Math.round(y1) - 1;
      const s = side === 't' ? 1 : -1;
      for (let x = xa; x <= xb; x++, n++) for (let i = 0; i < prof.length; i++) prof[i] += at(x, ye + s * (i - half));
    }
    for (let i = 0; i < prof.length; i++) prof[i] /= Math.max(1, n);
    return prof;
  };
  const edgeStats = (prof, plat) => {
    const N = prof.length;
    const half = (N - 1) / 2;
    let A = 0;
    let B = 0;
    for (let i = 0; i < plat; i++) A += prof[i];
    for (let i = N - plat; i < N; i++) B += prof[i];
    A /= plat;
    B /= plat;
    const step = B - A;
    if (Math.abs(step) < 1e-6) return null;
    const q = Array.from(prof, (v) => (v - A) / step);
    let c50 = null;
    let best = Infinity;
    for (let i = 0; i < N - 1; i++) {
      if ((q[i] - 0.5) * (q[i + 1] - 0.5) <= 0 && q[i] !== q[i + 1]) {
        const x = i + (0.5 - q[i]) / (q[i + 1] - q[i]);
        if (Math.abs(x - half) < best) {
          best = Math.abs(x - half);
          c50 = x;
        }
      }
    }
    if (c50 === null) return null;
    const cross = (target, dir) => {
      for (let i = dir < 0 ? Math.ceil(c50) : Math.floor(c50); i + dir >= 0 && i + dir < N; i += dir) {
        const a = q[i];
        const b = q[i + dir];
        if ((a - target) * (b - target) <= 0 && a !== b) return i + dir * ((a - target) / (a - b));
      }
      return null;
    };
    const x10 = cross(0.1, -1);
    const x90 = cross(0.9, 1);
    return x10 !== null && x90 !== null ? x90 - x10 : null;
  };
  window.__bgMeasure = {
    grab(rects, half, plat) {
      const c = document.querySelector('.viewport-canvas');
      const oc = new OffscreenCanvas(c.width, c.height);
      const g = oc.getContext('2d');
      g.drawImage(c, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const Y = { w: c.width, h: c.height, L: luma(d, c.width * c.height) };
      return rects.map((r) => {
        if (!r) return null;
        const ws = ['l', 'r', 't', 'b'].map((s) => edgeStats(esf(Y, r, s, half), plat)).filter((v) => v !== null);
        return ws.length ? ws.reduce((a, v) => a + v, 0) / ws.length : null;
      });
    },
    size() {
      const c = document.querySelector('.viewport-canvas');
      const w = document.querySelector('[data-testid="viewport"]');
      return { cw: c.width, ch: c.height, w: w.clientWidth, h: w.clientHeight, dpr: window.devicePixelRatio };
    },
  };
}

/** The app page after a dev-server full reload (another edit in the tree): wait until it is back and warm. */
async function waitAppBack(page, why) {
  log(`  app page reloaded (${String(why?.message ?? why).split('\n')[0]}): waiting for it`);
  await sleep(2000);
  await page.waitForFunction(() => !!window.__store && !!window.__engine && !!document.querySelector('.viewport-canvas'), null, { timeout: 300000 });
  await page.evaluate(() => window.__engine.whenWarm());
}

async function settle(page, quietMs = 600, maxMs = 30000) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await settleOnce(page, quietMs, maxMs);
    } catch (e) {
      if (attempt < 3 && isReload(e)) {
        await waitAppBack(page, e);
        continue;
      }
      throw e;
    }
  }
}

async function settleOnce(page, quietMs, maxMs) {
  await page.evaluate(
    async ({ quietMs, maxMs }) => {
      const e = window.__engine;
      let last = performance.now();
      const off = e.onFrame(() => {
        last = performance.now();
      });
      const t0 = performance.now();
      try {
        for (;;) {
          await new Promise((r) => setTimeout(r, 50));
          const s = e.getStatus();
          if (!s.warming && !s.building && performance.now() - last >= quietMs) break;
          if (performance.now() - t0 > maxMs) break;
        }
      } finally {
        off?.();
      }
    },
    { quietMs, maxMs },
  );
}

async function openApp(ctx, query, errors) {
  const page = await ctx.newPage();
  collect(page, errors);
  // &level=all: the full interface (the panels a screenshot or a click here touches), whatever the first-run default is
  await page.goto(`${BASE}/?${query}&level=all`, { waitUntil: 'load', timeout: 300000 });
  await page.waitForFunction(() => !!window.__store && !!window.__engine && !!document.querySelector('.viewport-canvas'), null, { timeout: 300000 });
  await page.evaluate(() => window.__engine.whenWarm());
  await settle(page, 800, 60000);
  return page;
}

async function sectionViewport(h0) {
  const styles = h0.info.styles.filter((s) => !STYLE_FILTER || STYLE_FILTER.includes(s.id));
  // variants: every style's own capture on its chart; the generic types at the anchor skill on the deep chart
  const charts = new Map();
  for (const s of styles) charts.set(s.id, [{ id: `style ${s.id}`, capture: 'style', skill: '' }]);
  if (!STYLE_FILTER || STYLE_FILTER.includes(GENERIC_CHART)) {
    const g = charts.get(GENERIC_CHART) ?? [];
    for (const t of [...GENERIC, ...EXEMPT]) g.push({ id: t, capture: t, skill: 0.5, exempt: EXEMPT.includes(t) });
    charts.set(GENERIC_CHART, g);
  }
  const rows = [];
  for (const dpr of [1, 2]) {
    const errors = [];
    const ctx = await newContext({ width: 1600, height: 1000, dpr });
    try {
      const h = await new Harness(ctx, errors).open();
      const page = await openApp(ctx, 'demo=1&ids=fixed&render=1', errors);
      await page.evaluate(installMeasure);
      const size = await page.evaluate(() => window.__bgMeasure.size());
      const show = async (p, view) => {
        await page.evaluate(
          ({ p, view }) => {
            const st = window.__store.getState();
            if (st.project?.id !== p.id || JSON.stringify(st.project.finish) !== JSON.stringify(p.finish)) st.setProject(p, { savedName: null });
            window.__store.getState().setUi(view);
          },
          { p, view },
        );
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await page.evaluate((view) => window.__store.getState().setUi(view), view);
        await settle(page, 600);
      };
      const measure = async (markers, view) => {
        const z = view.zoom * dpr;
        const half = Math.max(8, Math.round(40 * z));
        const plat = Math.max(3, Math.round(11 * z));
        const rects = markers.map((m) => {
          const r = [(m.rect[0] * view.zoom + view.panX) * dpr, (m.rect[1] * view.zoom + view.panY) * dpr, (m.rect[2] * view.zoom + view.panX) * dpr, (m.rect[3] * view.zoom + view.panY) * dpr];
          const inside = r[0] - half >= 0 && r[1] - half >= 0 && r[2] + half < size.cw && r[3] + half < size.ch;
          return inside ? r : null;
        });
        const ws = await page.evaluate(({ rects, half, plat }) => window.__bgMeasure.grab(rects, half, plat), { rects, half, plat });
        return ws.map((w) => r3(w));
      };
      // show + measure as one step: a dev-server reload in between (another edit in the tree) resets the card, so the
      // step is redone on the reloaded page (measure helper re-installed)
      const look = async (p, view, mk) => {
        for (let attempt = 0; ; attempt++) {
          try {
            await show(p, view);
            return await measure(mk, view);
          } catch (e) {
            if (attempt < 3 && isReload(e)) {
              await waitAppBack(page, e);
              await page.evaluate(installMeasure);
              continue;
            }
            throw e;
          }
        }
      };
      for (const [chartStyle, variants] of charts) {
        const clean = await h.call((o) => window.__blurGate.chartWithCapture(o), { style: chartStyle, capture: 'clean' });
        const markers = clean.markers.filter((m) => m.kind !== 'lo');
        const [x0, y0, x1, y1] = clean.fit;
        const fitView = (fit) => {
          const fw = fit[2] - fit[0];
          const fh = fit[3] - fit[1];
          const z = Math.min((size.w - 88) / fw, (size.h - 88) / fh);
          return { zoom: z, panX: (size.w - fw * z) / 2 - fit[0] * z, panY: (size.h - fh * z) / 2 - fit[1] * z };
        };
        // Clean: fit, then 100 % pans centring the markers not measured yet (the same pans for every variant)
        const cFit = fitView([x0, y0, x1, y1]);
        const cleanFit = await look(clean.p, cFit, markers);
        const pans = [];
        const cleanZ1 = markers.map(() => null);
        for (let guard = 0; guard < 12; guard++) {
          const k = cleanZ1.findIndex((w, i) => w === null && !pans.some((pp) => pp.tried.includes(i)));
          if (k < 0) break;
          const m = markers[k];
          const view = { zoom: 1, panX: Math.round(size.w / 2 - (m.rect[0] + m.rect[2]) / 2), panY: Math.round(size.h / 2 - (m.rect[1] + m.rect[3]) / 2) };
          const ws = await look(clean.p, view, markers);
          const got = [];
          ws.forEach((w, i) => {
            if (w !== null && cleanZ1[i] === null) {
              cleanZ1[i] = w;
              got.push(i);
            }
          });
          pans.push({ view, got, tried: [k] });
          if (dpr === 2) break; // dpr 2 at 100 %: one pan, recorded
        }
        for (const v of variants) {
          const c = await h.call((o) => window.__blurGate.chartWithCapture(o), { style: chartStyle, capture: v.capture, skill: v.skill });
          const vFitView = fitView(c.fit);
          const fitW = await look(c.p, vFitView, markers);
          const z1 = markers.map(() => null);
          for (const pan of pans) {
            if (!pan.got.length) continue;
            const ws = await look(c.p, pan.view, markers);
            for (const i of pan.got) z1[i] = ws[i];
          }
          const fitRows = markers.map((m, i) => ({ slot: m.slot, w: fitW[i], clean: cleanFit[i], d: fitW[i] !== null && cleanFit[i] !== null ? r3(fitW[i] - cleanFit[i]) : null }));
          const z1Rows = markers.map((m, i) => ({ slot: m.slot, w: z1[i], clean: cleanZ1[i], ratio: z1[i] !== null && cleanZ1[i] ? r3(z1[i] / cleanZ1[i]) : null }));
          const worstFit = fitRows.reduce((a, x) => (x.d !== null && (a === null || x.d > a.d) ? x : a), null);
          const worstZ1 = z1Rows.reduce((a, x) => (x.ratio !== null && (a === null || x.ratio > a.ratio) ? x : a), null);
          const sameFit = JSON.stringify(c.fit) === JSON.stringify(clean.fit);
          const row = {
            dpr, chart: chartStyle, id: v.id, label: c.capture.label, drawn: c.capture.drawn, exempt: !!v.exempt,
            zoomFit: r3(vFitView.zoom), sameFit, fit: fitRows, z1: z1Rows,
            worstFit: worstFit ? { slot: worstFit.slot, d: worstFit.d, w: worstFit.w, clean: worstFit.clean } : null,
            worstZ1: worstZ1 ? { slot: worstZ1.slot, ratio: worstZ1.ratio, w: worstZ1.w, clean: worstZ1.clean } : null,
            unmeasured: { fit: fitRows.filter((x) => x.d === null).map((x) => x.slot), z1: z1Rows.filter((x) => x.ratio === null).map((x) => x.slot) },
          };
          rows.push(row);
          // gates: fit at dpr 1 and 2 (device px, same fit zoom only; the exempt lo-fi chips keep their A.7 allowance,
          // 1.90 x Clean, there too), 100 % at dpr 1 (exempt chips 1.90)
          row.fitLimit = v.exempt ? 'max(Clean + 0.5 px, 1.90 x Clean)' : 'Clean + 0.5 px';
          const fitBad = worstFit && worstFit.d > 0.5 && !(v.exempt && worstFit.w <= 1.9 * worstFit.clean);
          row.fitPass = !(sameFit && fitBad);
          if (sameFit && fitBad) fail('G8', 'defaults', `viewport fit dpr ${dpr} ${v.id}: ${worstFit.w} px vs Clean ${worstFit.clean} px at ${worstFit.slot} (+${worstFit.d} > +0.5)`, row.fit.map((x) => `${x.slot} ${x.w}/${x.clean}`).join(', '), suggestion(c.capture.drawn, 'edge'));
          const lim = v.exempt ? 1.9 : 1.3;
          if (dpr === 1 && worstZ1 && worstZ1.ratio > lim) fail('G8', 'defaults', `viewport 100 % dpr 1 ${v.id}: ${worstZ1.ratio}x Clean at ${worstZ1.slot} > ${lim}`, row.z1.map((x) => `${x.slot} ${x.w}/${x.clean}`).join(', '), suggestion(c.capture.drawn, 'edge'));
          log(`  viewport dpr ${dpr} ${v.id}: fit worst ${worstFit ? `${worstFit.d >= 0 ? '+' : ''}${worstFit.d} px @${worstFit.slot}` : '-'}${sameFit ? '' : ' (print fit)'} | 100 % worst ${worstZ1 ? `${worstZ1.ratio}x @${worstZ1.slot}` : '-'}`);
        }
        rows.push({ dpr, chart: chartStyle, id: 'clean', fit: markers.map((m, i) => ({ slot: m.slot, w: cleanFit[i] })), z1: markers.map((m, i) => ({ slot: m.slot, w: cleanZ1[i] })), pans: pans.length, zoomFit: r3(cFit.zoom) });
      }
    } finally {
      results.errors.push(...errors.filter((e) => !/favicon|ERR_CONNECTION_REFUSED|\/api\//.test(e)).slice(0, 20).map((e) => `viewport dpr ${dpr}: ${e}`));
      await ctx.close();
    }
  }
  results.viewport = rows;
  saveJson();
}

// ------------------------------------------------------------------------------------------------ app (G16 G17 G26)
async function sectionApp() {
  const errors = [];
  const ctx = await newContext({ width: 1600, height: 1000, dpr: 1 });
  const out = {};
  try {
    for (const style of ['', 'diorama']) {
      const page = await openApp(ctx, `demo=1&ids=fixed&render=1${style ? `&style=${style}` : ''}`, errors);
      const key = style || 'default';
      const has = await page.evaluate(() => typeof window.__engine.setRenderOn === 'function');
      if (!has) {
        out[key] = { skipped: 'engine.setRenderOn missing (build without the Render switch)' };
        await page.close();
        continue;
      }
      const programs = () => page.evaluate(() => [...(window.__engine.renderer?.kit?.programs?.keys?.() ?? [])].sort());
      // every export is also kept decoded (window.__g16[tag]) so two can be compared pixel by pixel
      let nExp = 0;
      const sha = async () => {
        const tag = `e${nExp++}`;
        for (let attempt = 0; ; attempt++) {
          try {
            const h = await page.evaluate(async (tag) => {
              await window.__engine.whenIdle();
              const b = await window.__engine.exportPng(1);
              const d = await crypto.subtle.digest('SHA-256', await b.arrayBuffer());
              const bmp = await createImageBitmap(b);
              const c = new OffscreenCanvas(bmp.width, bmp.height);
              const g = c.getContext('2d');
              g.drawImage(bmp, 0, 0);
              (window.__g16 ??= {})[tag] = g.getImageData(0, 0, bmp.width, bmp.height).data;
              return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
            }, tag);
            return Object.assign(new String(h), { tag });
          } catch (e) {
            if (attempt < 3 && isReload(e)) {
              await waitAppBack(page, e);
              continue;
            }
            throw e;
          }
        }
      };
      /** Pixels that differ between two kept exports and the largest channel step (null when a page reload lost one). */
      const pxDiff = (a, b) =>
        page.evaluate(({ a, b }) => {
          const A = window.__g16?.[a];
          const B = window.__g16?.[b];
          if (!A || !B || A.length !== B.length) return null;
          let n = 0;
          let mx = 0;
          for (let i = 0; i < A.length; i += 4) {
            const m = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]), Math.abs(A[i + 3] - B[i + 3]));
            if (m) n++;
            if (m > mx) mx = m;
          }
          return { px: n, frac: n / (A.length / 4), maxStep: mx };
        }, { a, b });
      const setOn = async (on) => {
        await page.evaluate((on) => window.__engine.setRenderOn(on), on);
        await settle(page, 400);
      };
      const p0 = await programs();
      // ---- G16 (first: two equal exports with the switch on, so late builds / bakes cannot pose as a difference)
      let shaOn = await sha();
      let settled = false;
      for (let i = 0; i < 4 && !settled; i++) {
        await settle(page, 800);
        const again = await sha();
        settled = String(again) === String(shaOn);
        shaOn = again;
      }
      await setOn(false);
      const shaOff = await sha();
      await setOn(true);
      const shaOn2 = await sha();
      // Exports of this build are not bit-stable even with the switch untouched: two on exports a few seconds apart can
      // differ by 1 level in up to ~0.1 % of the pixels (measured: cutglue 131-1334 px, diorama 132-3557 px of 3.15 M,
      // max step 1; fixer F9 probe). So: equal sha256 passes; otherwise the off export must be within that jitter of an
      // on export (max step <= 1 on <= 0.5 % of the pixels). Using the working view would change far more (no lights,
      // no camera, plain environment). The jitter is recorded so it stays visible.
      const offVsOn = String(shaOff) === String(shaOn) ? { px: 0, frac: 0, maxStep: 0 } : await pxDiff(shaOn.tag, shaOff.tag);
      const offVsOn2 = String(shaOff) === String(shaOn2) ? { px: 0, frac: 0, maxStep: 0 } : await pxDiff(shaOn2.tag, shaOff.tag);
      const onVsOn2 = String(shaOn) === String(shaOn2) ? { px: 0, frac: 0, maxStep: 0 } : await pxDiff(shaOn.tag, shaOn2.tag);
      const within = (d) => !!d && d.maxStep <= 1 && d.frac <= 0.005;
      const exact = String(shaOn) === String(shaOff) && String(shaOn) === String(shaOn2);
      const g16 = {
        shaOn: String(shaOn), shaOff: String(shaOff), shaOn2: String(shaOn2), settled, exact,
        offVsOn, offVsOn2, onVsOn2,
        pass: exact || (within(offVsOn) && within(offVsOn2)),
      };
      const dl = (d) => (d ? `${d.px} px (${(d.frac * 100).toFixed(3)} %), max step ${d.maxStep}` : 'not compared');
      g16.note = exact ? 'bit-identical' : `off vs on ${dl(offVsOn)}; off vs on again ${dl(offVsOn2)}; on vs on again ${dl(onVsOn2)}`;
      if (!g16.pass) fail('G16', 'workview', `${key}: exportPng changes with the Render switch`, `${g16.shaOn.slice(0, 12)} / ${g16.shaOff.slice(0, 12)} / ${g16.shaOn2.slice(0, 12)}: ${g16.note}`, 'exportPng must always use the project, never the working view');
      // ---- G17 frame time: full re-render each frame (renderer.invalidate), GPU sync by a 1 px readPixels
      const perf = await page.evaluate(async () => {
        const e = window.__engine;
        const r = e.renderer;
        const gl = e.gl ?? r?.gl;
        const px = new Uint8Array(4);
        const one = (on, capOnly) => {
          e.setRenderOn(on);
          if (capOnly && r.invalidateCapture) r.invalidateCapture();
          else if (r.invalidate) r.invalidate();
          const t = performance.now();
          e.frame();
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          return performance.now() - t;
        };
        const res = { full: { on: [], off: [] }, capture: { on: [], off: [] } };
        for (const kind of ['full', 'capture']) {
          for (const on of [true, false]) for (let w = 0; w < 3; w++) one(on, kind === 'capture');
          for (let b = 0; b < 6; b++) {
            const on = b % 2 === 0;
            for (let i = 0; i < 10; i++) {
              res[kind][on ? 'on' : 'off'].push(one(on, kind === 'capture'));
              await new Promise((ok) => setTimeout(ok, 8));
            }
          }
        }
        e.setRenderOn(true);
        return res;
      });
      const med = (a) => r3(median(a));
      const g17 = {
        fullOn: med(perf.full.on), fullOff: med(perf.full.off), captureOn: med(perf.capture.on), captureOff: med(perf.capture.off), n: perf.full.on.length,
      };
      g17.fullGainPct = r3(((g17.fullOn - g17.fullOff) / g17.fullOn) * 100);
      g17.captureGainPct = r3(((g17.captureOn - g17.captureOff) / g17.captureOn) * 100);
      g17.fasterWordingAllowed = g17.fullGainPct >= 15;
      // an export while off, toggles: no new programs
      await setOn(false);
      await sha();
      await setOn(true);
      await setOn(false);
      await setOn(true);
      const p1 = await programs();
      g17.programsBefore = p0.length;
      g17.programsAfter = p1.length;
      g17.newPrograms = p1.filter((x) => !p0.includes(x));
      if (g17.newPrograms.length) fail('G17', 'workview', `${key}: toggling compiled new GPU programs`, g17.newPrograms.join(', '), 'the working view must reuse the Clean capture programs');
      // ---- G26: zoom / pan / hit tests unchanged by a toggle (R key and the store), at fit and at 100 %
      const snap = () =>
        page.evaluate(() => {
          const st = window.__store.getState();
          const e = window.__engine;
          const v = e.getView();
          const hits = st.project.layers.slice(0, 40).map((l) => e.hitTest(l.transform.x, l.transform.y));
          return { renderOn: st.ui.renderOn, zoom: st.ui.zoom, panX: st.ui.panX, panY: st.ui.panY, view: { zoom: v.zoom, panX: v.panX, panY: v.panY }, hits };
        });
      const g26 = { steps: [] };
      const same = (a, b) => a.zoom === b.zoom && a.panX === b.panX && a.panY === b.panY && JSON.stringify(a.view) === JSON.stringify(b.view) && JSON.stringify(a.hits) === JSON.stringify(b.hits);
      for (const at of ['fit', '100']) {
        if (at === '100') {
          await page.evaluate(() => window.__store.getState().setUi({ zoom: 1, panX: -310, panY: -420 }));
          await settle(page, 400);
        }
        const a = await snap();
        await page.mouse.move(5, 995);
        await page.keyboard.press('r');
        await settle(page, 400);
        const b = await snap();
        await page.keyboard.press('r');
        await settle(page, 400);
        const c = await snap();
        g26.steps.push({ at, before: { renderOn: a.renderOn, zoom: a.zoom, panX: a.panX, panY: a.panY }, keyToggled: a.renderOn !== b.renderOn && b.renderOn !== c.renderOn, offSame: same(a, b), backSame: same(a, c) });
      }
      g26.pass = g26.steps.every((s) => s.offSame && s.backSame);
      g26.keyToggled = g26.steps.every((s) => s.keyToggled);
      if (!g26.pass) fail('G26', 'workview', `${key}: zoom / pan / hit tests changed across a Render toggle`, JSON.stringify(g26.steps), 'the toggle must not touch the view or the builds');
      if (!g26.keyToggled) fail('G26', 'switch-ui', `${key}: the R key did not toggle ui.renderOn`, JSON.stringify(g26.steps.map((s) => s.before)), 'R must flip the Render view');
      out[key] = { g16, g17, g26 };
      log(`  app ${key}: G16 ${g16.pass ? 'PASS' : 'FAIL'} | G17 full ${g17.fullOn}/${g17.fullOff} ms (${g17.fullGainPct} %), capture ${g17.captureOn}/${g17.captureOff} ms, programs ${g17.programsBefore}->${g17.programsAfter} | G26 ${g26.pass ? 'PASS' : 'FAIL'} key ${g26.keyToggled}`);
      await page.close();
    }
  } finally {
    out.errors = errors.filter((e) => !/favicon|ERR_CONNECTION_REFUSED|\/api\//.test(e)).slice(0, 20);
    await ctx.close();
  }
  results.app = out;
  saveJson();
}

// ------------------------------------------------------------------------------------------------ shots (G20)
async function sectionShots(info) {
  const shots = {};
  const errors = [];
  const ctx = await newContext({ width: 1600, height: 1000, dpr: 1 });
  try {
    // style gallery at scale 1: every tile + a contact sheet
    const g = await ctx.newPage();
    collect(g, errors);
    await g.goto(`${BASE}/harness.html?scene=style-gallery&scale=1&ids=fixed`, { waitUntil: 'load', timeout: 300000 });
    await g.waitForFunction(() => window.__harnessDone === true, null, { timeout: 900000 });
    const tiles = await g.evaluate(async () => {
      const figs = [...document.querySelectorAll('figure')];
      const out = [];
      const W = 300;
      const cols = 6;
      const rows = Math.ceil(figs.length / cols);
      const imgs = figs.map((f) => f.querySelector('img'));
      const H = Math.max(...imgs.map((im) => Math.round((im.naturalHeight / im.naturalWidth) * W)));
      const sheet = new OffscreenCanvas(cols * (W + 8) + 8, rows * (H + 30) + 8);
      const sg = sheet.getContext('2d');
      sg.fillStyle = '#2b2b2b';
      sg.fillRect(0, 0, sheet.width, sheet.height);
      sg.font = '14px sans-serif';
      for (const [i, f] of figs.entries()) {
        const im = imgs[i];
        const label = f.querySelector('figcaption')?.textContent ?? `tile${i}`;
        const b = await (await fetch(im.src)).blob();
        const u8 = new Uint8Array(await b.arrayBuffer());
        let s = '';
        for (let k = 0; k < u8.length; k += 0x8000) s += String.fromCharCode.apply(null, Array.from(u8.subarray(k, k + 0x8000)));
        out.push({ label, b64: btoa(s), w: im.naturalWidth, h: im.naturalHeight });
        const x = 8 + (i % cols) * (W + 8);
        const y = 8 + Math.floor(i / cols) * (H + 30);
        sg.drawImage(im, x, y, W, Math.round((im.naturalHeight / im.naturalWidth) * W));
        sg.fillStyle = '#fff';
        sg.fillText(label.slice(0, 38), x, y + H + 18);
      }
      const sb = await sheet.convertToBlob({ type: 'image/png' });
      const u8 = new Uint8Array(await sb.arrayBuffer());
      let s = '';
      for (let k = 0; k < u8.length; k += 0x8000) s += String.fromCharCode.apply(null, Array.from(u8.subarray(k, k + 0x8000)));
      return { tiles: out, sheet: btoa(s) };
    });
    shots.gallerySheet = savePng('shots/style-gallery_s1_sheet.png', tiles.sheet);
    shots.gallery = tiles.tiles.map((t, i) => savePng(`shots/style-gallery/${String(i).padStart(2, '0')}_${t.label.replace(/[^\w.-]+/g, '_').slice(0, 40)}.png`, t.b64));
    await g.close();
    // the app at fit, every style, render on; render off for cutglue and diorama
    shots.app = {};
    for (const s of info.styles) {
      const page = await openApp(ctx, `demo=1&style=${s.id}&ids=fixed&render=1`, errors);
      const f = join(OUT, `shots/app_${s.id}_render-on.png`);
      await page.screenshot({ path: f });
      shots.app[`${s.id} on`] = f;
      await page.close();
    }
    const hasSwitch = await (async () => {
      const page = await openApp(ctx, 'demo=1&ids=fixed&render=1', errors);
      // the Render view switch (the menu bar has its own "All settings" switch, also role=switch, first in the page)
      const n = await page.locator('.vp-render-switch').count();
      const eng = await page.evaluate(() => typeof window.__engine.setRenderOn === 'function');
      await page.close();
      return n > 0 && eng;
    })();
    if (hasSwitch) {
      for (const id of ['cutglue', 'diorama']) {
        const page = await openApp(ctx, `demo=1&style=${id}&ids=fixed&render=0`, errors);
        const f = join(OUT, `shots/app_${id}_render-off.png`);
        await page.screenshot({ path: f });
        shots.app[`${id} off`] = f;
        if (id === 'cutglue') {
          const sw = page.locator('.vp-viewctl').first();
          shots.switchOff = join(OUT, 'shots/switch_off.png');
          await sw.screenshot({ path: shots.switchOff });
          await page.evaluate(() => window.__store.getState().setUi({ rightTab: 'scene' }));
          await settle(page, 500);
          shots.renderTabNote = join(OUT, 'shots/render-tab_note_render-off.png');
          await page.screenshot({ path: shots.renderTabNote });
          const note = page.locator('.sc-render-off');
          shots.renderTabNoteVisible = (await note.count()) > 0 && (await note.first().isVisible());
          if (shots.renderTabNoteVisible) {
            const box = await page.locator('.sc-render-off').first().boundingBox();
            if (box) {
              shots.renderTabNoteCrop = join(OUT, 'shots/render-tab_note_crop.png');
              await page.screenshot({ path: shots.renderTabNoteCrop, clip: { x: Math.max(0, box.x - 40), y: Math.max(0, box.y - 60), width: Math.min(560, 1600 - Math.max(0, box.x - 40)), height: Math.min(260, box.height + 160) } });
            }
          }
          await page.locator('.vp-render-switch').first().click();
          await settle(page, 500);
          shots.switchOn = join(OUT, 'shots/switch_on.png');
          await sw.screenshot({ path: shots.switchOn });
          shots.switchClickTurnsOn = await page.evaluate(() => window.__store.getState().ui.renderOn === true);
          const fOn = join(OUT, 'shots/app_cutglue_render-tab_switched-on.png');
          await page.screenshot({ path: fOn });
          shots.app['cutglue tab on'] = fOn;
        }
        await page.close();
      }
      if (!shots.renderTabNoteVisible) fail('G20', 'switch-ui', 'the Render tab shows no note while the Render view is off', '.sc-render-off not visible with ?render=0 and the Render tab open', 'show the RenderOffNote while ui.renderOn is false');
      if (!shots.switchClickTurnsOn) fail('G20', 'switch-ui', 'clicking the Render switch did not turn the Render view on', '', 'the switch must flip ui.renderOn');
    } else shots.switch = 'no Render switch in this build';
  } finally {
    shots.errors = errors.filter((e) => !/favicon|ERR_CONNECTION_REFUSED|\/api\//.test(e)).slice(0, 20);
    await ctx.close();
  }
  results.shots = shots;
  saveJson();
}

// ------------------------------------------------------------------------------------------------ checks (G1-G3, G17 diff)
function sh(cmd, args, cwd, timeout = 900000) {
  const t = Date.now();
  const r = spawnSync(cmd, args, { cwd, shell: true, encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  const text = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  return { code: r.status, ms: Date.now() - t, text };
}
const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
async function sectionChecks() {
  const c = {};
  const tsc = sh('npx', ['tsc', '--noEmit', '-p', 'tsconfig.json'], APP);
  c.tsc = { code: tsc.code, ms: tsc.ms, errors: stripAnsi(tsc.text).split('\n').filter((l) => /error TS/.test(l)).slice(0, 40) };
  if (tsc.code !== 0) fail('G1', 'lead', 'tsc --noEmit fails', c.tsc.errors.slice(0, 8).join(' | '), 'fix the type errors');
  log(`  tsc: exit ${tsc.code} (${Math.round(tsc.ms / 1000)} s)`);
  const vt = sh('npx', ['vitest', 'run'], APP, 1800000);
  const txt = stripAnsi(vt.text);
  const files = /Test Files\s+([^\n]+)/.exec(txt)?.[1]?.trim() ?? null;
  const tests = /\n\s+Tests\s+([^\n]+)/.exec(txt)?.[1]?.trim() ?? null;
  const failedTests = [...txt.matchAll(/^\s*(?:FAIL|Ã—|âœ—)\s+(.+)$/gm)].map((m) => m[1].trim()).slice(0, 30);
  c.vitest = { code: vt.code, ms: vt.ms, files, tests, failed: [...new Set(failedTests)] };
  writeFileSync(join(OUT, 'vitest.txt'), txt);
  if (vt.code !== 0) fail('G2', 'see failing files', `vitest: ${files} / ${tests}`, c.vitest.failed.slice(0, 10).join(' | '), 'see vitest.txt');
  log(`  vitest: exit ${vt.code} ${files} | ${tests} (${Math.round(vt.ms / 1000)} s)`);
  for (const [k, f] of [['crash', 'tests/diag/crash.mjs'], ['roundtrip', 'tests/project/roundtrip.mjs']]) {
    const r = sh('node', [f], APP, 900000);
    const t = stripAnsi(r.text);
    c[k] = { code: r.code, ms: r.ms, tail: t.trim().split('\n').slice(-6) };
    writeFileSync(join(OUT, `${k}.txt`), t);
    if (r.code !== 0) fail('G3', 'see output', `${f} exit ${r.code}`, c[k].tail.join(' | '), `see ${k}.txt`);
    log(`  ${f}: exit ${r.code} (${Math.round(r.ms / 1000)} s)`);
  }
  const paths = ['app/src/render/shaders', 'app/src/render/capture/CaptureStage.ts', 'app/src/render/capture/uniforms.ts'];
  const d = sh('git', ['diff', '--stat', '--', ...paths], REPO, 120000);
  const u = sh('git', ['status', '--porcelain', '--', ...paths], REPO, 120000);
  c.shaderDiff = { stat: d.text.trim(), status: u.text.trim(), empty: !d.text.trim() && !u.text.trim(), code: d.code };
  if (!c.shaderDiff.empty) fail('G17', 'lead', 'shader / capture stage files changed', `${c.shaderDiff.stat} ${c.shaderDiff.status}`, 'no shader changes in this change');
  log(`  shader diff: ${c.shaderDiff.empty ? 'empty' : c.shaderDiff.stat || c.shaderDiff.status}`);
  results.checks = c;
  saveJson();
}

// ------------------------------------------------------------------------------------------------ report
function fmtEdge(r) {
  if (!r) return '';
  if (r.error) return 'ERR';
  const x = r.edge;
  const gated = r.gates?.edge !== undefined;
  return `${x.worst ?? '-'}${gated && !r.gates.edge ? ' **FAIL**' : ''}${r.edgeExempt ? ` (exempt: ${r.edgeExempt})` : ''}${gated ? '' : ' (rec)'}`;
}
function report() {
  const L = [];
  const P = (s = '') => L.push(s);
  P(`# Render-defaults gates: ${LABEL}`);
  P();
  P(`Base ${BASE}${DIST ? ` (build ${DIST})` : ' (dev server)'}; ${results.started} to ${results.finished}; sections ${ONLY.join(', ')}.`);
  P();
  // summary
  const byGate = {};
  for (const f of fails) (byGate[f.gate] ??= []).push(f);
  const gatesRun = new Set();
  if (results.chart) ['G5', 'G6', 'G7', 'G9', 'G22'].forEach((g) => gatesRun.add(g));
  if (results.print) gatesRun.add('G23');
  if (results.demo) gatesRun.add('G7');
  if (results.viewport) gatesRun.add('G8');
  if (results.app) ['G16', 'G17', 'G26'].forEach((g) => gatesRun.add(g));
  if (results.shots) gatesRun.add('G20');
  if (results.checks) ['G1', 'G2', 'G3', 'G17'].forEach((g) => gatesRun.add(g));
  P('## Summary');
  P();
  P('| Gate | Result | Failures |');
  P('|---|---|---|');
  for (const g of ['G1', 'G2', 'G3', 'G5', 'G6', 'G7', 'G8', 'G9', 'G16', 'G17', 'G20', 'G22', 'G23', 'G26']) {
    if (!gatesRun.has(g)) continue;
    const n = byGate[g]?.length ?? 0;
    const nx = exempted.filter((x) => x.gate === g).length;
    P(`| ${g} | ${n ? 'FAIL' : 'PASS'}${nx ? ` (${nx} exempt, listed below)` : ''} | ${n} |`);
  }
  P();
  if (exempted.length) {
    P('## Exempt (explicit; not failures, not silent passes)');
    P();
    P('| Exemption | Status | Gates | Reason |');
    P('|---|---|---|---|');
    for (const e of EXEMPTIONS) if (exempted.some((x) => x.exemption === e.id)) P(`| ${e.id} | ${e.status} | ${e.gates.join(', ')} | ${e.reason} |`);
    P();
    for (const x of exempted) P(`- **${x.gate}** [${x.exemption}, ${x.status}] ${x.where}: ${x.numbers}`);
    P();
  }
  if (results.chart) {
    const levels = QUICK ? [0, 0.5, 1] : LADDER;
    const cell = (rows, id, scale, skill) => fmtEdge(rows.find((r) => r.id === id && r.scale === scale && r.skill === skill));
    P('## G5 / G6: export edge width, worst of the hi markers and corners, x Clean (limit 1.30; exempt 1.90 at scale 1)');
    P();
    P(`| Capture | ${levels.map((k) => `s1 @${k}`).join(' | ')} | s1 own | s2 @0 | s2 own / @.5 | s2 @1 |`);
    P(`|---|${levels.map(() => '---').join('|')}|---|---|---|---|`);
    const rows = results.chart;
    const ids = [...new Set(rows.map((r) => r.id))];
    for (const id of ids) {
      const grp = rows.find((r) => r.id === id)?.group;
      const own = rows.find((r) => r.id === id && r.skill === 'own');
      P(`| ${grp === 'style' ? `style ${id}` : `${id}${grp === 'exempt' ? ' (exempt)' : ''}`}${own ? ` (own ${own.skillValue})` : ''} | ${levels.map((k) => cell(rows, id, 1, k)).join(' | ')} | ${grp === 'style' ? cell(rows, id, 1, 'own') : ''} | ${cell(rows, id, 2, 0)} | ${grp === 'style' ? cell(rows, id, 2, 'own') : cell(rows, id, 2, 0.5)} | ${cell(rows, id, 2, 1)} |`);
    }
    P();
    P('Worst slot per row is in results.json (`edge.where`); lo (grey) markers are recorded (`edgeLo`), not gated: on a 13-level step the grain decides the 10-90 width.');
    P();
    P('## G22 tone (scale 1): black lift (levels) / white x / contrast x / corner:centre / clipped delta');
    P();
    P('| Capture | ' + levels.map((k) => `@${k}`).join(' | ') + ' | own |');
    P('|---|' + levels.map(() => '---').join('|') + '|---|');
    for (const id of ids) {
      const t = (k) => {
        const r = rows.find((x) => x.id === id && x.scale === 1 && x.skill === k);
        if (!r || r.error) return '';
        const o = r.tone;
        return `${o.blackLift}${r.exemptBlack ? ' (exempt, <= 24)' : ''} / ${o.whiteRatio} / ${o.michelsonRatio}${r.exemptBlack ? ` (${o.michelsonGated} at Clean black)` : ''} / ${o.vignette} / ${r3(o.clipDelta * 100)}%${r.gates?.tone === false ? ' **FAIL**' : r.toneExempt ? ' (exempt)' : ''}`;
      };
      P(`| ${id} | ${levels.map(t).join(' | ')} | ${rows.some((x) => x.id === id && x.skill === 'own') ? t('own') : ''} |`);
    }
    P();
    P('## G7 deep-chart acutance x Clean (gated >= 0.95 at scale 1; scale 2 recorded, lead decision; exempt chips recorded)');
    P();
    P(`| Capture | ${levels.map((k) => `s1 @${k}`).join(' | ')} | s1 own | s2 @0 | s2 own / @.5 | s2 @1 |`);
    P(`|---|${levels.map(() => '---').join('|')}|---|---|---|---|`);
    const ac = (id, scale, skill) => {
      const r = rows.find((x) => x.id === id && x.scale === scale && x.skill === skill);
      if (!r || r.error) return '';
      if (r.acutanceNa) return 'n/a (print frame)';
      return `${r.acutance}${r.gates?.acutance === false ? ' **FAIL**' : r.gates?.acutance === undefined ? ' (rec)' : ''}`;
    };
    for (const id of ids) {
      const grp = rows.find((r) => r.id === id)?.group;
      P(`| ${grp === 'style' ? `style ${id}` : id} | ${levels.map((k) => ac(id, 1, k)).join(' | ')} | ${grp === 'style' ? ac(id, 1, 'own') : ''} | ${ac(id, 2, 0)} | ${grp === 'style' ? ac(id, 2, 'own') : ac(id, 2, 0.5)} | ${ac(id, 2, 1)} |`);
    }
    P();
    P('## G9 texture (scale 1): bare-card high-pass sd x Clean (limit 0.80; gated: styles at 0, own, 1; phone at 0, .25, .5)');
    P();
    P('| Capture | ' + levels.map((k) => `@${k}`).join(' | ') + ' | own |');
    P('|---|' + levels.map(() => '---').join('|') + '|---|');
    for (const id of ids) {
      const t = (k) => {
        const r = rows.find((x) => x.id === id && x.scale === 1 && x.skill === k);
        if (!r || r.error) return '';
        const g = r.gates?.texture;
        return `${r.texture.ratio}${g === false ? ' **FAIL**' : g === undefined ? ' (rec)' : ''}`;
      };
      P(`| ${id} | ${levels.map(t).join(' | ')} | ${rows.some((x) => x.id === id && x.skill === 'own') ? t('own') : ''} |`);
    }
    P();
  }
  if (results.demo) {
    P('## G7 demo-card acutance x Clean (own capture, scale 1; limit 0.95)');
    P();
    P('| Style | Capture | Acutance | Edge step | Max top (mm) |');
    P('|---|---|---|---|---|');
    for (const r of results.demo) P(`| ${r.style} | ${r.label} | ${r.ratio}${r.pass ? '' : ' **FAIL**'} | ${r.raw} | ${r.maxTopMm} |`);
    P();
  }
  if (results.viewport) {
    P('## G8 viewport (?render=1): fit = worst width - Clean (device px, limit +0.5); 100 % = worst x Clean (limit 1.30, dpr 1)');
    P();
    P('| dpr | Chart | Capture | Fit zoom | Fit worst | 100 % worst | Not measured |');
    P('|---|---|---|---|---|---|---|');
    for (const r of results.viewport) {
      if (r.id === 'clean') {
        P(`| ${r.dpr} | ${r.chart} | Clean | ${r.zoomFit} | ${r.fit.map((x) => x.w).join(' ')} | ${r.z1.map((x) => x.w).join(' ')} (${r.pans} pans) | |`);
        continue;
      }
      const fw = r.worstFit;
      const zw = r.worstZ1;
      const fitBad = r.fitPass === false;
      const zBad = r.dpr === 1 && zw && zw.ratio > (r.exempt ? 1.9 : 1.3);
      P(`| ${r.dpr} | ${r.chart} | ${r.label}${r.exempt ? ' (exempt)' : ''} | ${r.zoomFit}${r.sameFit ? '' : ' (print)'} | ${fw ? `${fw.d >= 0 ? '+' : ''}${fw.d} @${fw.slot} (${fw.w}/${fw.clean})` : '-'}${fitBad ? ' **FAIL**' : ''} | ${zw ? `${zw.ratio} @${zw.slot}` : '-'}${zBad ? ' **FAIL**' : ''}${r.dpr === 2 ? ' (rec)' : ''} | ${[...r.unmeasured.fit.map((s) => `fit ${s}`), ...r.unmeasured.z1.map((s) => `100 ${s}`)].join(', ')} |`);
    }
    P();
  }
  if (results.print) {
    P('## G23 print path: printed edge x unprinted (gated: inkjet/printer, photo/matte-photo; limit 1.10, 1.30 below Weekend crafter)');
    P();
    const pr = results.print;
    const heads = pr[0]?.rows.map((x) => `${x.mode}/${x.paper}`) ?? [];
    P(`| Materials skill | scale | ${heads.join(' | ')} | Gate |`);
    P(`|---|---|${heads.map(() => '---').join('|')}|---|`);
    for (const r of pr) P(`| ${r.skill ?? 'none'} | ${r.scale} | ${r.rows.map((x) => `${x.ratio}${x.gated ? '*' : ''}`).join(' | ')} | ${r.scale === 1 ? (r.verdict.pass ? 'PASS' : '**FAIL**') : 'rec'} ${r.verdict.worst} |`);
    P();
    P('The materials skill writes project.maker = { master } (the maker mixer\'s Materials channel). Until that channel lands the print path ignores it, so the rows match.');
    P();
  }
  if (results.app) {
    P('## G16 / G17 / G26 (app, ?demo=1&ids=fixed)');
    P();
    for (const [k, v] of Object.entries(results.app)) {
      if (k === 'errors') continue;
      if (v.skipped) {
        P(`- ${k}: skipped (${v.skipped})`);
        continue;
      }
      P(`- ${k}: G16 export sha256 on/off/on ${v.g16.shaOn.slice(0, 12)} / ${v.g16.shaOff.slice(0, 12)} / ${v.g16.shaOn2.slice(0, 12)}: ${v.g16.pass ? 'PASS' : '**FAIL**'} (${v.g16.note ?? ''}${v.g16.exact === false && v.g16.pass ? '; within the export jitter: max step 1 on <= 0.5 % px' : ''})`);
      P(`- ${k}: G17 full frame ${v.g17.fullOn} ms on / ${v.g17.fullOff} ms off (${v.g17.fullGainPct} % less off); capture-only ${v.g17.captureOn} / ${v.g17.captureOff} ms (${v.g17.captureGainPct} %); n = ${v.g17.n} each; "faster" wording ${v.g17.fasterWordingAllowed ? 'allowed' : 'NOT allowed (< 15 %)'}; programs ${v.g17.programsBefore} -> ${v.g17.programsAfter}${v.g17.newPrograms.length ? ` **new: ${v.g17.newPrograms.join(', ')}**` : ' (none new)'}`);
      P(`- ${k}: G26 ${v.g26.steps.map((s) => `${s.at}: off ${s.offSame ? 'same' : '**changed**'}, back ${s.backSame ? 'same' : '**changed**'}, R toggles ${s.keyToggled}`).join('; ')}`);
    }
    if (results.app.errors?.length) P(`- console errors: ${results.app.errors.length} (${results.app.errors.slice(0, 3).join(' | ')})`);
    P();
  }
  if (results.checks) {
    const c = results.checks;
    P('## G1-G3 and the shader diff');
    P();
    P(`- G1 tsc --noEmit: exit ${c.tsc.code}${c.tsc.errors.length ? ` (${c.tsc.errors.length} errors: ${c.tsc.errors.slice(0, 3).join(' | ')})` : ''}`);
    P(`- G2 vitest run: exit ${c.vitest.code}; files ${c.vitest.files}; tests ${c.vitest.tests}${c.vitest.failed.length ? `; failed: ${c.vitest.failed.slice(0, 6).join(' | ')}` : ''} (baseline at e5443d1: 72 files passed (2 skipped), 924 tests passed (7 skipped))`);
    P(`- G3 crash.mjs exit ${c.crash.code}; roundtrip.mjs exit ${c.roundtrip.code}`);
    P(`- G17 git diff --stat shaders / CaptureStage.ts / uniforms.ts: ${c.shaderDiff.empty ? 'empty' : `**${c.shaderDiff.stat} ${c.shaderDiff.status}**`}`);
    P();
  }
  if (results.shots) {
    P('## G20 screenshots');
    P();
    const s = results.shots;
    if (s.gallerySheet) P(`- style gallery (scale 1): ${s.gallerySheet} (+ ${s.gallery?.length ?? 0} tiles in shots/style-gallery/)`);
    for (const [k, f] of Object.entries(s.app ?? {})) P(`- app ${k}: ${f}`);
    if (s.switchOn) P(`- switch on: ${s.switchOn}; off: ${s.switchOff}`);
    if (s.renderTabNote) P(`- Render tab note (render off): ${s.renderTabNote}${s.renderTabNoteCrop ? `, crop ${s.renderTabNoteCrop}` : ''} (visible: ${s.renderTabNoteVisible})`);
    if (s.switch) P(`- ${s.switch}`);
    P();
  }
  P('## Failures (owner, A.11 suggestion)');
  P();
  if (!fails.length) P('None.');
  for (const f of fails) P(`- **${f.gate}** [${f.owner}] ${f.what}. Numbers: ${f.numbers}. Suggest: ${f.suggest}`);
  if (results.errors.length) {
    P();
    P('## Runner errors');
    P();
    for (const e of results.errors) P(`- ${e}`);
  }
  writeFileSync(join(OUT, 'gates.md'), L.join('\n') + '\n');
}

// ------------------------------------------------------------------------------------------------ main
let code = 0;
try {
  log(`blurgate ${LABEL}: ${BASE}${DIST ? ` (dist ${DIST})` : ''} -> ${OUT}; sections ${ONLY.join(', ')}`);
  let info = null;
  if (ONLY.some((s) => ['chart', 'print', 'demo', 'viewport', 'shots'].includes(s))) {
    const errors = [];
    const ctx = await newContext({ width: 1200, height: 900 });
    const h = await new Harness(ctx, errors).open();
    info = h.info;
    results.info = info;
    log(`  styles ${info.styles.map((s) => `${s.id}${s.ownSkill !== null ? `@${s.ownSkill}` : ''}`).join(', ')}; skill seam ${info.seam}; styleCaptureFor ${info.styleCaptureFor}`);
    for (const s of ['chart', 'print', 'demo']) {
      if (!ONLY.includes(s)) continue;
      const t = Date.now();
      log(`section ${s}`);
      if (s === 'chart') await sectionChart(h);
      if (s === 'print') await sectionPrint(h);
      if (s === 'demo') await sectionDemo(h);
      log(`section ${s} done in ${Math.round((Date.now() - t) / 1000)} s`);
    }
    results.harnessErrors = errors.filter((e) => !/favicon|ERR_CONNECTION_REFUSED|\/api\//.test(e)).slice(0, 30);
    await ctx.close();
    if (ONLY.includes('viewport')) {
      const t = Date.now();
      log('section viewport');
      await sectionViewport(h);
      log(`section viewport done in ${Math.round((Date.now() - t) / 1000)} s`);
    }
  }
  if (ONLY.includes('app')) {
    const t = Date.now();
    log('section app');
    await sectionApp();
    log(`section app done in ${Math.round((Date.now() - t) / 1000)} s`);
  }
  if (ONLY.includes('shots')) {
    const t = Date.now();
    log('section shots');
    await sectionShots(info);
    log(`section shots done in ${Math.round((Date.now() - t) / 1000)} s`);
  }
  if (ONLY.includes('checks') && !DIST) {
    const t = Date.now();
    log('section checks');
    await sectionChecks();
    log(`section checks done in ${Math.round((Date.now() - t) / 1000)} s`);
  }
  code = fails.length ? 1 : 0;
} catch (e) {
  results.errors.push(`runner: ${e?.stack ?? e}`);
  console.error(e);
  code = 2;
} finally {
  results.finished = new Date().toISOString();
  results.fails = fails;
  results.exempted = exempted;
  results.exemptions = EXEMPTIONS.map(({ id, status, gates, reason }) => ({ id, status, gates, reason }));
  saveJson();
  report();
  await browser.close();
}
log(`${fails.length} gate failure(s); report ${join(OUT, 'gates.md')}`);
process.exit(code);
