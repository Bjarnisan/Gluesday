#!/usr/bin/env node
/**
 * What a small stand-in (src/render/shaders/pieceSmall.ts) would cost and gain for each cutting tool, before any is built into the start.
 *
 *   node tests/perf/standincost.mjs --base http://127.0.0.1:8766 [--tools scissors,knife,...] [--no-sheet] [--reps 3]
 *                                   [--exe <a Chromium in place of Edge>] [--soft: without a graphics card] [--json out.json]
 *
 * --base: any build of the program; its own piece program is taken from it and nothing else. Each program is made in a new browser profile
 * of its own, so nothing is kept from before. Middle of --reps:
 *   made     ms from handing it over until it is ready and has drawn once (in software most of that is the first draw)
 *   least    % of the whole program's time that is saved: how much sooner a piece cut with that tool could be there
 *   later    ms by which the whole program is ready later when the stand-in is made beside it
 *   disk     KB the browser keeps of it
 *   text     what the browser's translator makes of it, thousand letters (HLSL under Windows): the code that is left to compile
 * `plain`: a piece without print or anything special from its glue; `extras`: any piece but clear film (the one the start asks for scissors).
 * `sheet`: the card's own, blank (the start asks for it), flat and wrinkled (asked for by a card that has such a sheet).
 * The program itself gets no larger: a stand-in is made from the same text when it is asked for.
 */
import { chromium } from 'playwright-core';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:8766')).replace(/\/$/, ''), EXE = opt('exe', ''), REPS = +opt('reps', 3), OUT = opt('json', '');
/** (render/util.ts TOOL_ID) */
const ID = { scissors: 0, knife: 1, torn: 2, burned: 3, folded: 4, pinking: 5, deckle: 6, laser: 7 };
const TOOLS = opt('tools', Object.keys(ID).join(',')).split(',');
const small = await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(readFileSync(new URL('../../src/render/shaders/pieceSmall.ts', import.meta.url), 'utf8')))}`);
const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
const kept = (dir) => { try { return Math.round(Number(readFileSync(path.join(dir, 'Default/GPUCache/index')).readBigInt64LE(48)) / 1024); } catch { return 0; } };

async function browser() {
  const dir = mkdtempSync(path.join(tmpdir(), 'gluesday-standin-'));
  const ctx = await chromium.launchPersistentContext(dir, { ...(EXE ? { executablePath: EXE } : { channel: 'msedge' }), headless: true, args: has('soft') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] : ['--ignore-gpu-blocklist', '--no-proxy-server'] });
  return { dir, ctx, page: ctx.pages()[0] ?? (await ctx.newPage()) };
}

/** The program's own piece program: the one with the most text among those that draw sheets (the lean one, which every start makes). */
async function source() {
  const { dir, ctx, page } = await browser();
  await page.addInitScript(() => {
    localStorage.setItem('gluesday.startView', 'full');
    const g = WebGL2RenderingContext.prototype, text = new WeakMap(), of = new WeakMap(), src = g.shaderSource, attach = g.attachShader;
    window.__sheets = [];
    g.shaderSource = function (s, t) { text.set(s, t); return src.call(this, s, t); };
    g.attachShader = function (p, s) { of.set(p, [...(of.get(p) ?? []), text.get(s)]); const [vs, fs] = of.get(p); if (fs && /uniform float u_card;/.test(fs) && /void cutEdge\(/.test(fs) && !/const (int|float) u_\w+ = /.test(fs)) window.__sheets.push([vs, fs]); return attach.call(this, p, s); };
  });
  await page.goto(BASE);
  await page.waitForFunction(() => window.__sheets.length, null, { timeout: 60000 });
  const [vs, fs] = await page.evaluate(() => window.__sheets[0]);
  await ctx.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  return { vs, fs };
}

/** In an empty page: makes `list` at once, and says when the first of them has drawn, and what the translator made of it. */
const MAKE = async ({ vs, list, tool }) => {
  const c = document.createElement('canvas'), gl = c.getContext('webgl2');
  gl.getExtension('EXT_color_buffer_float');
  const debug = gl.getExtension('WEBGL_debug_shaders');
  const t = gl.createTexture(), f = gl.createFramebuffer(), v = gl.createBuffer();
  gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 32, 32);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, v); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.viewport(0, 0, 32, 32);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4));
  const t0 = performance.now(), made = list.map((fs) => {
    const p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([k, src]) => { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
    gl.bindAttribLocation(p, 0, 'a_unit'); gl.linkProgram(p); gl.flush();
    return { p, sh };
  });
  const [{ p, sh }] = made;
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || gl.getShaderInfoLog(sh[1]));
  gl.useProgram(p);
  const at = gl.getUniformLocation(p, 'u_tool');
  if (at) gl.uniform1i(at, tool);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4));
  const ms = performance.now() - t0, error = gl.getError();
  for (const m of made.slice(1)) gl.getProgramParameter(m.p, gl.LINK_STATUS);
  return { ms, error, text: debug ? debug.getTranslatedShaderSource(sh[1]).length : 0 };
};

async function once(vs, list, tool) {
  const { dir, ctx, page } = await browser();
  await page.route('**/empty', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><p>' }));
  await page.goto(`${BASE}/empty`);
  const r = await page.evaluate(MAKE, { vs, list, tool });
  await page.goto('about:blank');
  await ctx.close();
  const disk = kept(dir);
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  if (r.error) throw new Error(`GL error 0x${r.error.toString(16)}`);
  return { ...r, disk };
}
const many = async (...a) => { const rows = []; for (let i = 0; i < REPS; i++) rows.push(await once(...a)); return { ms: median(rows.map((r) => r.ms)), disk: median(rows.map((r) => r.disk)), text: rows[0].text, all: rows.map((r) => Math.round(r.ms)) }; };

const { vs, fs } = await source(), out = {}, k = (n) => (n / 1000).toFixed(0);
const whole = await many(vs, [fs], 0);
console.log(`${BASE}, middle of ${REPS}\nthe whole program: made ${Math.round(whole.ms)} ms (${whole.all.join(', ')}), ${whole.disk} KB on disk, text ${k(whole.text)} thousand\n${'tool'.padEnd(10)}${'stand-in'.padEnd(9)}${['made', 'least %', 'later', 'disk', 'text'].map((c) => c.padStart(9)).join('')}`);
const sheet = (name) => small.smallPieces(0).find((x) => x.name === name);
const list = [
  ...(has('no-sheet') ? [] : [['sheet', 'blank', 0, sheet('render-piece-blank')], ['sheet', 'flat', 0, sheet('render-piece-card')], ['sheet', 'wrinkled', 0, sheet('render-piece-wrinkled')]]),
  ...TOOLS.flatMap((tool) => ['plain', 'extras'].map((kind) => [tool, kind, ID[tool], small.smallPieces(ID[tool]).find((x) => x.name === `render-piece-${kind}-${ID[tool]}`)])),
];
for (const [tool, kind, id, s] of list) {
  const src = small.smallSource(fs, s), own = await many(vs, [src], id), beside = kind !== 'plain' ? await many(vs, [fs, src], id) : null;
  out[`${tool} ${kind}`] = { ...own, later: beside && beside.ms - whole.ms };
  console.log(`${tool.padEnd(10)}${kind.padEnd(9)}${[Math.round(own.ms), Math.round(100 * (1 - own.ms / whole.ms)), beside ? Math.round(beside.ms - whole.ms) : '-', own.disk, k(own.text)].map((c) => String(c).padStart(9)).join('')}   ${own.all.join(', ')}`);
  if (OUT) writeFileSync(OUT, JSON.stringify({ whole, ...out }, null, 1));
}
