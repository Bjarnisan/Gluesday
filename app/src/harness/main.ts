/**
 * Render harness: renders named test scenes (src/harness/scenes/*.ts) to images so agents
 * and tests can check visuals headlessly.
 *
 *   http://localhost:5173/harness.html?scene=<name>&scale=0.5&<any scene params>
 *
 * A scene file exports `scenes: Record<string, SceneFn>`. A SceneFn gets the URL params and
 * returns either a Project, or an array of { label, project } rendered as a labelled grid.
 * When done the page sets window.__harnessDone = true (and window.__harnessError on failure).
 * `workers=0` builds pieces on the main thread instead of the piece workers (A/B checks: the
 * images must be identical); `workers=N` sets the worker pool size.
 * Every scene is deterministic (harness/determinism.ts): ids and seeds come from a PRNG seeded by
 * the scene name, and factory-made project / layer ids are replaced by `h_<scene>_<k>` / `l<i>`.
 * `ids=fixed` (any scene): project 'p0', layers 'l0', 'l1'.., seeds 0, 1..
 * Use `npm run shot -- "scene=foo&scale=0.5" out.png` to screenshot it.
 */
import '../fonts/loadFonts';
import { engine } from '../engine/Engine';
import { getPiecePool, setPieceWorkers } from '../build/worker/pool';
import type { Project } from '../model/types';
import { setSeededRandom } from '../util/random';
import { harnessSeed, stableIds } from './determinism';

export type SceneResult = Project | { label: string; project: Project }[];
export type SceneFn = (params: URLSearchParams) => Promise<SceneResult> | SceneResult;

declare global {
  interface Window {
    __harnessDone?: boolean;
    __harnessError?: string;
  }
}

const modules = import.meta.glob<{ scenes: Record<string, SceneFn> }>('./scenes/*.ts', { eager: true });
const ALL: Record<string, SceneFn> = {};
for (const m of Object.values(modules)) Object.assign(ALL, m.scenes ?? {});

const log = (s: string) => {
  const el = document.getElementById('log')!;
  el.textContent += s + '\n';
  console.log(s);
};

async function main() {
  const params = new URLSearchParams(location.search);
  const name = params.get('scene');
  const stage = document.getElementById('stage')!;
  if (!name || !ALL[name]) {
    stage.innerHTML = `<div style="color:#fff;font:14px sans-serif;padding:16px">Scenes:<br>${Object.keys(ALL)
      .sort()
      .map((s) => `<a style="color:#9cf" href="?scene=${s}">${s}</a>`)
      .join('<br>')}</div>`;
    window.__harnessDone = true;
    return;
  }
  const scale = parseFloat(params.get('scale') ?? '0.5');
  const cols = parseInt(params.get('cols') ?? '4', 10);
  // workers=0 builds on the main thread (A/B checks: results must be identical), workers=N sets the pool size
  const workers = params.get('workers');
  if (workers !== null) {
    const n = Math.max(0, parseInt(workers, 10) || 0);
    setPieceWorkers(n);
    engine.builder.setWorkers(n > 0);
  }
  const glCanvas = document.createElement('canvas');
  glCanvas.width = 16;
  glCanvas.height = 16;
  glCanvas.style.cssText = 'position:absolute;left:-10000px;width:16px;height:16px';
  document.body.appendChild(glCanvas);
  const tw = performance.now();
  engine.attach(glCanvas);
  await document.fonts.ready;
  await engine.whenWarm();
  // mode=three|raytrace: every scene through the 3D or the Ray traced view instead of the standard one
  const mode = params.get('mode');
  if (mode === 'three' || mode === 'raytrace') {
    const got = await engine.setRenderMode(mode);
    if (!got.ok) throw new Error(`mode ${mode} is not ready: ${got.reason ?? 'no reason given'}`);
    await engine.whenWarm();
    if (engine.getRenderMode() !== mode) throw new Error(`mode ${mode} is not ready: the engine fell back to ${engine.getRenderMode()}`);
  }
  const warmMs = Math.round(performance.now() - tw);

  const t0 = performance.now();
  // deterministic ids, seeds and seed-derived placement while the scene builds (harness/determinism.ts)
  setSeededRandom(harnessSeed(name));
  const res = await ALL[name](params);
  const items = stableIds(Array.isArray(res) ? res : [{ label: '', project: res }], name, params.get('ids') === 'fixed');
  const grid = document.createElement('div');
  grid.style.cssText = `display:grid;grid-template-columns:repeat(${Math.min(cols, items.length)},auto);gap:10px;padding:10px;align-items:start;justify-content:start`;
  stage.appendChild(grid);
  for (const it of items) {
    engine.setProject(it.project);
    await engine.whenIdle();
    const blob = await engine.exportPng(scale);
    const fig = document.createElement('figure');
    fig.style.cssText = 'margin:0;color:#fff;font:13px sans-serif';
    const img = document.createElement('img');
    img.src = URL.createObjectURL(blob);
    await img.decode();
    img.style.display = 'block';
    fig.appendChild(img);
    if (it.label) {
      const cap = document.createElement('figcaption');
      cap.textContent = it.label;
      cap.style.padding = '3px 0';
      fig.appendChild(cap);
    }
    grid.appendChild(fig);
  }
  const pool = getPiecePool()?.getStats();
  log(
    `scene ${name}: ${items.length} render(s) in ${Math.round(performance.now() - t0)} ms` +
      ` (warm-up ${warmMs} ms; ${pool ? `${pool.size} piece workers, ${pool.jobs} jobs, ${pool.workerMs} ms worker time` : 'main-thread builds'})`,
  );
  window.__harnessDone = true;
}

main().catch((e) => {
  const msg = e instanceof Error ? `${e.message}\n${e.stack}` : String(e);
  log('ERROR: ' + msg);
  window.__harnessError = msg;
  window.__harnessDone = true;
});
