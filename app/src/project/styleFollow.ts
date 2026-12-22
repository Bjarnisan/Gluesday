/**
 * "Swap style any time" for lettering: text layers copy the style's font + palette when created,
 * so on their own they would keep the old style's lettering after a style switch. This watcher
 * sees the project's styleId change (from any UI: style panel, menu, ...) and lets lettering that
 * still uses the old style's font / palette follow the new style (model/styles.ts
 * letteringRestylePatch). Fonts differ a lot in width (ransom chips vs. condensed stencil), so a
 * re-fonted line keeps its WIDTH (its letter size is adjusted, within limits): lettering that
 * spanned the card does not suddenly run off its edges.
 * Patches are applied to the new state without an extra undo step, so one Undo reverts the style
 * switch together with the lettering. Loading / restoring / new projects (setProject) are left alone.
 * Installed once by project/lifecycle.ts.
 */
import { useStore } from '../state/store';
import { getStyle, letteringRestylePatch } from '../model/styles';
import { resolveLook } from '../model/look';
import type { Project, TextLayer } from '../model/types';
import { allLayers } from '../model/pages';

let installed = false;

/** Keep the width within these size factors (a narrow font must not turn a line into a poster). */
const MIN_FIT = 0.55;
const MAX_FIT = 1.45;

function needsPatch(p: Project, from: string, to: string): boolean {
  return allLayers(p).some((l) => l.kind === 'text' && !!letteringRestylePatch(l, from, to));
}

/** Approximate block width of a text layer in canvas px (font layout, no pieces). Null if unknown. */
async function layoutWidth(project: Project, layer: TextLayer): Promise<number | null> {
  try {
    const { letteringLayout } = await import('../fonts/lettering');
    const style = getStyle(project.styleId);
    const ctx = { project, style, pxPerMm: project.canvas.dpi / 25.4, buildScale: 1, look: resolveLook(project, layer, style) };
    const r = await letteringLayout(layer, ctx);
    return Number.isFinite(r.width) && r.width > 0 ? r.width : null;
  } catch (e) {
    console.warn('styleFollow: layout failed', e);
    return null;
  }
}

/**
 * Re-fonted lettering keeps its width: sizeMm is scaled by oldWidth / newWidth. `pairs` are the
 * layer before the switch (old project) and the re-fonted layer object in the current state.
 */
async function keepWidths(before: Project, after: Project, pairs: { old: TextLayer; now: TextLayer }[]): Promise<number> {
  const sizes = new Map<string, number>();
  for (const { old, now } of pairs) {
    const [w0, w1] = await Promise.all([layoutWidth(before, old), layoutWidth(after, now)]);
    if (!w0 || !w1) continue;
    const k = Math.min(MAX_FIT, Math.max(MIN_FIT, w0 / w1));
    if (Math.abs(k - 1) < 0.04) continue;
    sizes.set(now.id, Math.round(now.sizeMm * k * 10) / 10);
  }
  if (!sizes.size) return 0;
  const st = useStore.getState();
  let n = 0;
  st.updateProject(
    (d) => {
      for (const { now } of pairs) {
        const size = sizes.get(now.id);
        // only if the user has not touched (or undone) the layer meanwhile
        const cur = allLayers(st.project).find((l) => l.id === now.id);
        if (size == null || cur !== now) continue;
        const l = allLayers(d).find((x) => x.id === now.id);
        if (l && l.kind === 'text') {
          l.sizeMm = size;
          n++;
        }
      }
    },
    { noHistory: true },
  );
  return n;
}

/**
 * Patches lettering in the current project for a switch from style `from` to the current style.
 * `before` (the project before the switch) enables the keep-the-width fit. Resolves to the number
 * of re-styled layers once the fit is applied.
 */
export async function restyleLettering(from: string, before?: Project): Promise<number> {
  const st = useStore.getState();
  const to = st.project.styleId;
  if (!needsPatch(st.project, from, to)) return 0;
  const refonted: string[] = [];
  let n = 0;
  st.updateProject(
    (d) => {
      for (const l of allLayers(d)) {
        if (l.kind !== 'text') continue;
        const patch = letteringRestylePatch(l, from, to);
        if (!patch) continue;
        if (patch.fontId) {
          l.fontId = patch.fontId;
          refonted.push(l.id);
        }
        if (patch.palette) l.palette = patch.palette;
        n++;
      }
    },
    { noHistory: true },
  );
  if (before && refonted.length) {
    const after = useStore.getState().project;
    const pairs: { old: TextLayer; now: TextLayer }[] = [];
    for (const id of refonted) {
      const old = allLayers(before).find((l) => l.id === id);
      const now = allLayers(after).find((l) => l.id === id);
      if (old?.kind === 'text' && now?.kind === 'text') pairs.push({ old, now });
    }
    await keepWidths(before, after, pairs);
  }
  return n;
}

let pending: Promise<number> = Promise.resolve(0);

/** Resolves when the last automatic lettering restyle (incl. its width fit) has finished (tests). */
export function whenLetteringSettled(): Promise<number> {
  return pending;
}

export function installStyleFollow(): void {
  if (installed) return;
  installed = true;
  let prev = useStore.getState().project;
  useStore.subscribe((s) => {
    const p = s.project;
    if (p === prev) return;
    const before = prev;
    prev = p;
    if (p.styleId === before.styleId || p.id !== before.id) return;
    // setProject (open / restore / new) clears the history: that is not a style switch
    if (s.past.length === 0 && s.future.length === 0) return;
    if (!needsPatch(p, before.styleId, p.styleId)) return;
    const from = before.styleId;
    const to = p.styleId;
    pending = new Promise<number>((resolve) => {
      queueMicrotask(() => {
        if (useStore.getState().project.styleId !== to) return resolve(0);
        restyleLettering(from, before).then(resolve, (e) => {
          console.warn('styleFollow failed', e);
          resolve(0);
        });
      });
    });
  });
}
