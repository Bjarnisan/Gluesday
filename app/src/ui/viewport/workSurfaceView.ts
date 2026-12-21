/**
 * The viewport's one hook into the work surface (docs/ZOOM_TEXTURES.md 3.7, lane W1): which cutting mat on which table
 * the card lies on, per card size and UI look. It replaces the old per-look table of render surface kinds
 * (VIEWPORT_DESK) that lived in Viewport.tsx.
 *
 *   workSurfaceOf(canvas, look)   the pure, memoised spec (render/workSurface.ts workSurfaceForCanvas)
 *   useWorkSurfaceSync()          React hook: keeps the engine's ViewState.workSurface in step with the card and the look
 *   currentWorkSurface()          the spec for the open card and the current look (viewActions: pan limit)
 */
import { useEffect } from 'react';
import { engine } from '../../engine/Engine';
import { workSurfaceForCanvas, type Handedness, type WorkSurface } from '../../render/workSurface';
import { useStore } from '../../state/store';

/** The right-handed layout (scrap lane on the right) unless the card says 'I cut with my left hand' (DOC-196, desk/). */
const HANDED: Handedness = 'right';
const handOf = (p: { desk?: { left?: true } }): Handedness => (p.desk?.left ? 'left' : HANDED);

type CanvasLike = { widthPx: number; heightPx: number; dpi: number };

let memo: { key: string; spec: WorkSurface } | null = null;

/** The surface for a card and a UI look. One entry is memoised (the viewport asks every frame of a pan). */
export function workSurfaceOf(canvas: CanvasLike, look: string, handed: Handedness = HANDED): WorkSurface {
  const key = `${canvas.widthPx}x${canvas.heightPx}@${canvas.dpi}|${look}|${handed}`;
  if (memo && memo.key === key) return memo.spec;
  const spec = workSurfaceForCanvas(canvas, handed, look);
  memo = { key, spec };
  return spec;
}

/** The surface of the open card in the current UI look. */
export function currentWorkSurface(): WorkSurface {
  const s = useStore.getState();
  return workSurfaceOf(s.project.canvas, s.ui.theme, handOf(s.project));
}

/** Pushes the surface to the engine whenever the card size, its dpi or the UI look changes. */
export function useWorkSurfaceSync(): void {
  const w = useStore((s) => s.project.canvas.widthPx);
  const h = useStore((s) => s.project.canvas.heightPx);
  const dpi = useStore((s) => s.project.canvas.dpi);
  const look = useStore((s) => s.ui.theme);
  const hand = useStore((s) => handOf(s.project));
  useEffect(() => engine.setView({ workSurface: workSurfaceOf({ widthPx: w, heightPx: h, dpi }, look, hand) }), [w, h, dpi, look, hand]);
}
