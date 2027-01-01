/**
 * The real offscreen engine behind the History hover preview (DOC-246) and the page thumbnails: a SECOND Engine (not the live
 * singleton, engine/offscreen.ts), drawn the way the user sees the card. Created once on the first rendered hover
 * (historyRender.ts decides when), reused for every step, disposed with the panel.
 *
 * It never touches the live engine, the store or the history: the snapshot project only goes to this engine's setProject.
 * Costs: one extra shader warm-up in the background (its own GL context cannot share programs), the pieces of a step are built
 * by the shared piece workers (cached per layer inside this engine, so neighbouring steps rebuild only what differs; what the card on screen has or had is used
 * as it is).
 */
import { cutOut } from '../../crumple/record';
import { engine } from '../../engine/Engine';
import { createOffscreenEngine } from '../../engine/offscreen';
import { exportSize } from '../../render/capture/caps';
import type { Project } from '../../model/types';
import type { PreviewEngine } from './historyRender';

/** `keep`: the pieces of the last picture stay for the next one. */
export function createLivePreviewEngine(keep = true): PreviewEngine<Project, ImageBitmap> {
  const off = createOffscreenEngine(); // throws without WebGL2: the service then keeps the layout thumbnail
  const eng = off.engine;
  eng.shapes = true;
  eng.builder.borrowFrom(engine.builder);
  return {
    async render(project, width) {
      await off.follow();
      eng.setProject(cutOut(project));
      const full = exportSize(eng.asDrawn(project), 1);
      const scale = Math.min(1, Math.max(0.02, width / Math.max(1, full.w)));
      await eng.piecesReady();
      const blob = await eng.exportPng(scale, 'preview'); // (3D paper: fewer passes; the flat renderer draws the same)
      const bmp = await createImageBitmap(blob);
      eng.releaseGpu(); // textures of the pieces are freed after each render
      if (!keep) eng.builder.prune(new Set());
      return bmp;
    },
    dispose() {
      eng.builder.borrowFrom(null);
      off.dispose();
    },
  };
}
