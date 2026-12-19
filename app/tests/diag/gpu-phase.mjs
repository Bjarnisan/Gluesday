#!/usr/bin/env node
/**
 * When does the capture stage give its two answers? Renders the bare card at scale 1 in bursts: each burst is N renders back to
 * back in ONE synchronous block (nothing else can run), the bursts are separated by an idle pause. Prints the first 6 hex digits
 * of every render's hash, bursts separated by '|', and the burst's wall time. State "a384a1" is what a first render gives; the
 * recorded baselines hold "e77189" (see tests/diag/render-state.mjs).
 *
 *   node tests/diag/gpu-phase.mjs [--plan "3:0,3:2000,3:2000,6:200,6:200"] [--runs 4]
 *   plan = comma list of N:pauseBeforeMs bursts
 */
import { flag, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const PLAN = String(flag('plan', '3:0,3:2000,3:2000,6:200,6:200')).split(',').map((s) => s.split(':').map(Number));
const RUNS = Number(flag('runs', 4));

function makeBareProbe() {
  const s = window.__store.getState();
  s.removeLayers(s.project.layers.map((l) => l.id));
  window.__store.getState().updateProject((d) => { d.finish = { ...d.finish, showSurface: true }; });
}

async function pageSide(spec) {
  const e = window.__engine, r = e.renderer, gl = r.kit.gl;
  await e.whenWarm();
  await e.whenIdle();
  const input = e.renderInput(e.project);
  const hex = async (u8) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', u8)), (b) => b.toString(16).padStart(2, '0')).join('');
  const readTex = (tex, w, h) => {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    return buf;
  };
  const out = [];
  let t00 = performance.now();
  for (const [n, pause] of spec.plan) {
    if (pause) await new Promise((res) => setTimeout(res, pause));
    const t0 = performance.now(), bufs = [], ts = [];
    for (let i = 0; i < n; i++) { r.invalidate(); const res = r.render(input, 1); bufs.push(readTex(res.texture, res.width, res.height)); ts.push(Math.round(performance.now() - t00)); }
    const ms = Math.round(performance.now() - t0);
    // run-length encoding: hash x count (first render time .. last render time since the page's first render)
    const hs = []; for (const b of bufs) hs.push((await hex(b)).slice(0, 6));
    const rle = []; for (let i = 0; i < hs.length; i++) { const l = rle[rle.length - 1]; if (l && l.h === hs[i]) { l.n++; l.t1 = ts[i]; } else rle.push({ h: hs[i], n: 1, t0: ts[i], t1: ts[i] }); }
    out.push(`${rle.map((x) => `${x.h}x${x.n}[${x.t0}-${x.t1}ms]`).join(' ')} (burst ${ms}ms @${Math.round(t0 - t00)})`);
  }
  e.requestRender();
  return out;
}

for (let run = 0; run < RUNS; run++) {
  const d = await withDemo({ width: 1920, height: 1200, dpr: 1, setup: async (h) => {
    await h.page.evaluate(makeBareProbe);
    await waitRenderIdle(h.page, { quietMs: 500 });
  } }, (h) => h.page.evaluate(pageSide, { plan: PLAN }));
  log(`run ${run}: ${d.join(' | ')}`);
}
