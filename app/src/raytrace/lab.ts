/**
 * Developer page (raytracelab.html): the tracer on the hand-made scene, driven by scripts/raytrace-lab.mjs.
 * window.__rt = { tracer, testScene, exportScene, error }.
 */
import { RayTracer } from './tracer';
import { testScene } from './testScene';
import { exportScene } from './export';

const w = window as unknown as { __rt?: unknown };
const log = document.getElementById('log')!;
try {
  const t0 = performance.now();
  const tracer = await RayTracer.create();
  const createMs = performance.now() - t0;
  log.textContent = `${tracer.adapterName}, ready in ${createMs.toFixed(0)} ms`;
  w.__rt = { tracer, testScene, exportScene, createMs };
  const q = new URLSearchParams(location.search);
  if (q.has('live')) {
    const W = 750, H = 1050;
    const c = document.getElementById('out') as HTMLCanvasElement;
    c.width = W;
    c.height = H;
    const ctx = c.getContext('webgpu') as unknown as GPUCanvasContext;
    ctx.configure({ device: tracer.device, format: 'rgba8unorm' });
    tracer.setScene(testScene(q.get('live') === 'raking' ? 'raking' : 'lamp'), W, H);
    while (tracer.samples < 512) {
      await tracer.step(25, 512);
      if (tracer.hasImage) tracer.present(ctx, true);
      log.textContent = `${tracer.adapterName}: ${tracer.samples} samples per pixel, ${JSON.stringify(tracer.stats)}`;
      await new Promise(requestAnimationFrame);
    }
  }
} catch (e) {
  w.__rt = { error: e instanceof Error ? e.message : String(e) };
  log.textContent = `Ray tracing is not available: ${e instanceof Error ? e.message : String(e)}`;
}
