/** What the stage asks of the app, answered by the engine (read only: outlines, built pieces, the last frame). */
import { engine, layerMatrix } from '../../engine/Engine';
import type { BuiltPiece } from '../../build/types';
import { useRenderMode } from '../../state/renderMode';
import { eyeNow, useCardView } from '../../ui/pages/card3d/cardSeen';
import { groupIndex } from '../../model/groups';
import type { Layer, Project } from '../../model/types';
import { resolveLook } from '../../model/look';
import { threadStrokes } from '../../craftbox/model';
import { seamLines, SEAM_INSET_MM, SEAM_THREAD } from '../../craftbox/stitches';
import { mat3Apply } from '../../render/glkit';
import type { Corner, Pt } from '../types';
import type { CardPiece, StageHost } from './stage';

/** Letters come as 'g3' with, for some styles, a backing 'chip3': together they are one piece of paper. */
const letterKey = (key: string): string => /\d+$/.exec(key)?.[0] ?? key;

function piecesOf(dpi: number, layer: Layer): CardPiece[] {
  const mm = 25.4 / dpi;
  const toMm = (rings: readonly (readonly (readonly [number, number])[])[]): Pt[][] => rings.map((r) => r.map(([x, y]): Pt => [x * mm, y * mm]));
  if (layer.kind === 'glitter') return [];
  // (a craft box thing is never peeled, but it lands, and it stays put when the paper under it leaves)
  // (holes are not a thing that is put down or carried: nothing flies in, no shadow round them)
  if (layer.kind === 'craft' && layer.craft === 'pins') return [];
  if (layer.kind === 'craft') {
    const rings = toMm(engine.outlines(layer.id));
    if (!rings.length) return [];
    const m = layerMatrix(layer, null);
    if (layer.craft === 'thread') {
      const at = threadStrokes(layer, 1 / mm).flat().map(([x, y]): Pt => { const [px, py] = mat3Apply(m, x, y); return [px * mm, py * mm]; });
      return [{ key: 'main', rings, print: null, ...(at.length > 1 ? { line: { points: at, widthMm: 6, thread: layer.color } } : {}) }];
    }
    const points = layer.path?.map(([x, y]): Pt => { const [px, py] = mat3Apply(m, x, y); return [px * mm, py * mm]; });
    return [{ key: 'main', rings, print: null, ...(points ? { line: { points, widthMm: layer.sizeMm * 1.3 * Math.abs(layer.transform.scale) } } : {}) }];
  }
  if (layer.kind === 'tape' || layer.kind === 'glue') {
    const rings = toMm(engine.outlines(layer.id));
    return rings.length ? [{ key: 'main', rings, print: null }] : [];
  }
  const built = engine.builder.latest(layer.id);
  if (!built) return [];
  const m = layerMatrix(layer, built);
  const affine: [number, number, number, number, number, number] = [m[0] * mm, m[1] * mm, m[3] * mm, m[4] * mm, m[6] * mm, m[7] * mm];
  const groups = new Map<string, BuiltPiece[]>();
  for (const p of built.pieces) {
    const k = layer.kind === 'text' ? letterKey(p.key) : 'main';
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  return [...groups].map(([key, ps]) => ({
    key,
    rings: toMm(ps.flatMap((p) => p.rings.map((r) => r.map(([x, y]) => mat3Apply(m, x, y))))),
    print: { pieces: ps.map((piece) => ({ piece, m: affine })) },
  }));
}

/** The corner of a sticker that already stands up the most (DOC-143). */
function liftedCorner(layer: Layer): Corner | undefined {
  const p = engine.builder.latest(layer.id)?.pieces[0];
  if (!p) return undefined;
  const best = [0, 0, 0, 0];
  const cx = p.width / 2, cy = p.height / 2;
  for (let y = 0; y < p.height; y += 3)
    for (let x = 0; x < p.width; x += 3) {
      const i = (y * p.width + x) * 4;
      if (p.fields[i] <= 0) continue;
      const c = y < cy ? (x < cx ? 0 : 1) : x < cx ? 3 : 2;
      best[c] = Math.max(best[c], p.fields[i + 3]);
    }
  const top = Math.max(...best);
  if (top < 0.05) return undefined;
  const c = best.indexOf(top) as Corner;
  return layer.transform.flipX ? ([1, 0, 3, 2] as const)[c] : c;
}

/** A sewn piece and the way the needle goes round it. */
function seamOf(project: Project, layer: Layer): CardPiece[] {
  const thread = resolveLook(project, layer).glue.thread ?? SEAM_THREAD;
  return piecesOf(project.canvas.dpi, layer).map((p) => ({ ...p, line: { points: seamLines(p.rings, SEAM_INSET_MM).flat(), widthMm: 5, thread } }));
}

export function engineHost(source: () => HTMLCanvasElement | null): StageHost {
  return {
    seam: seamOf,
    source,
    view: () => engine.getView(),
    tilted: () => {
      const s = useRenderMode.getState(), p = engine.getProject(), { viewportW, viewportH } = engine.getView();
      if (!s.orbit || !s.status.canOrbit || !p) return null;
      return useCardView.getState().pose ? 'posed' : eyeNow(p, viewportW, viewportH);
    },
    pieces: (p, layer) => piecesOf(p.canvas.dpi, layer),
    visible: (p) => {
      const gi = groupIndex(p);
      return (l) => gi.visible(l);
    },
    shown: () => engine.getProject(),
    built: (ids) => {
      const p = engine.getProject();
      // (they are cut out of the picture: it has to have them)
      if (!p || (engine.getRenderMode() === 'three' && !engine.pictureIsCurrent())) return false;
      return ids.every((id) => {
        const l = p.layers.find((x) => x.id === id);
        return !!l && (l.kind === 'tape' || l.kind === 'glue' || l.kind === 'glitter' || !!engine.builder.latest(id));
      });
    },
    // (3D paper too shows the card from before while a large change is put together)
    waits: () => (!!engine.getView().orbit || engine.getRenderMode() === 'three') && !engine.pictureIsCurrent(),
    onFrame: (fn) => engine.onFrame(fn),
    liftedCorner,
    now: () => performance.now(),
    raf: (fn) => requestAnimationFrame(fn),
  };
}
