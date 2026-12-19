#!/usr/bin/env node
/**
 * Is ONE export taken right after Undo / Redo already final? For each step ("undo", "redo", "undo+redo") on a demo card the
 * export taken at once (exportPng, which awaits Engine.whenWarm and whenIdle) is compared with the export taken after the
 * app has been quiet for 1.5 s. Layers: --kind the layer kind that is edited, --mode move|remove.
 *
 *   node tests/diag/undo-export.mjs [--runs 3] [--layers all] [--scale 0.25]
 */
import { flag, has, log, waitRenderIdle, withDemo, sleep } from '../zoom/lib.mjs';

const RUNS = Number(flag('runs', 3));
const SCALE = Number(flag('scale', 0.25));
const KIND = String(flag('kind', 'shape'));
const MODE = String(flag('mode', 'move'));

async function pageSide(spec) {
  const s = () => window.__store.getState();
  const hex = async (u8) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', u8)), (b) => b.toString(16).padStart(2, '0')).join('');
  const exp = async () => { const b = await window.__engine.exportPng(spec.scale); return (await hex(new Uint8Array(await b.arrayBuffer()))).slice(0, 10); };
  const pix = async () => { const e = window.__engine; await e.whenWarm(); await e.whenIdle(); const r = e.renderer.renderToPixels(e.renderInput(e.project), spec.scale); return r; };
  const cmp = (a, b) => { let n = 0, mx = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let i = 0; i < a.data.length; i += 4) { let m = 0; for (let c = 0; c < 4; c++) m = Math.max(m, Math.abs(a.data[i + c] - b.data[i + c])); if (m) { n++; mx = Math.max(mx, m); const q = i / 4, x = q % a.width, y = (q / a.width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } } return n ? { px: n, max: mx, box: [x0, y0, x1, y1], size: [a.width, a.height] } : null; };
  const kinds = s().project.layers.map((l) => `${l.kind}${l.source ? ':' + l.source.kind : ''}`);
  const first = s().project.layers.find((l) => l.kind === spec.kind) ?? s().project.layers[0];
  const out = { kinds: kinds.join(' ') };
  // an edit that is one undo step: move the first layer
  const edit = () => (spec.mode === 'remove' ? s().removeLayers([first.id]) : s().updateLayer(first.id, (d) => { d.transform.x += 80; }));
  const quiet = async () => { await new Promise((r) => setTimeout(r, 1500)); };
  edit();
  await quiet();
  out.base = await exp();
  s().undo();
  out.undoAtOnce = await exp();
  await quiet();
  out.undoLater = await exp();
  s().redo();
  out.redoAtOnce = await exp();
  await quiet();
  out.redoLater = await exp();
  if (spec.diff) { const A = await pix(); s().undo(); await quiet(); const U = await pix(); s().redo(); const R1 = await pix(); await quiet(); const R2 = await pix(); await quiet(); const R3 = await pix(); out.diff = { redoAtOnce_vs_later: cmp(R1, R2), later_vs_later2: cmp(R2, R3), now_vs_firstBase: cmp(A, R3) }; }
  s().undo(); s().redo();
  out.undoRedoAtOnce = await exp();
  await quiet();
  out.undoRedoLater = await exp();
  return out;
}

let bad = 0;
for (let i = 0; i < RUNS; i++) {
  const o = await withDemo({ width: 1440, height: 900, dpr: 1, settle: has('settle') }, (h) => h.page.evaluate(pageSide, { scale: SCALE, kind: KIND, mode: MODE, diff: has('diff') }));
  const ok = o.undoAtOnce === o.undoLater && o.redoAtOnce === o.redoLater && o.undoRedoAtOnce === o.undoRedoLater && o.redoLater === o.base;
  if (!ok) bad++;
  if (o.diff) log('  diff ' + JSON.stringify(o.diff));
  log(`run ${i}: ${ok ? 'OK ' : 'DIFF'} base ${o.base} | undo ${o.undoAtOnce}/${o.undoLater} | redo ${o.redoAtOnce}/${o.redoLater} | undo+redo ${o.undoRedoAtOnce}/${o.undoRedoLater}${i === 0 ? ' | ' + o.kinds : ''}`);
}
process.exit(bad ? 1 : 0);
