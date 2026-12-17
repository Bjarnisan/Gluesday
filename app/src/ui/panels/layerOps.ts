/**
 * Layer operations used by the layer list, the properties panel, keyboard shortcuts and the
 * viewport. Everything goes through the store (undoable). OWNER: panels/viewport agent.
 */
import type { Draft } from 'immer';
import { useStore } from '../../state/store';
import type { CutParams, GlueParams, ID, Layer, LookOverrides, PaperParams, Project } from '../../model/types';
import { newId, randomSeed } from '../../util/random';
import { mmToPx } from '../../model/units';
import { createTextLayer } from '../../model/factory';
import { getStyle } from '../../model/styles';
import { requestTextFocus, useToolPrefs } from './toolPrefs';

type Section = keyof LookOverrides;
type SectionParams = { cut: CutParams; paper: PaperParams; glue: GlueParams };

const st = () => useStore.getState();

export function layerById(p: Project, id: ID): Layer | undefined {
  return p.layers.find((l) => l.id === id);
}

/** Selected layers in bottom -> top order. */
export function selectedInOrder(): Layer[] {
  const { project, selection } = st();
  return project.layers.filter((l) => selection.includes(l.id));
}

/** Deep copy with a fresh id + seed (so the copy gets its own cut), offset a little. */
export function cloneLayer(p: Project, l: Layer, offsetMm = 4): Layer {
  const c = structuredClone(l) as Layer;
  c.id = newId('l_');
  c.seed = randomSeed();
  if (c.look.cut?.seed !== undefined) c.look = { ...c.look, cut: { ...c.look.cut, seed: randomSeed() } };
  c.name = /copy( \d+)?$/.test(l.name) ? l.name : `${l.name} copy`;
  // (for glue layers the transform is an origin offset, so this moves the strokes too)
  const d = mmToPx(offsetMm, p.canvas.dpi);
  c.transform = { ...c.transform, x: c.transform.x + d, y: c.transform.y + d };
  c.locked = false;
  return c;
}

/** Duplicates the selected layers (each copy directly above its original) and selects the copies. */
export function duplicateSelection(offsetMm = 4): ID[] {
  const { project, selection } = st();
  if (!selection.length) return [];
  // clone from the frozen originals (structuredClone can't copy immer drafts)
  const clones = new Map<ID, Layer>();
  for (const l of project.layers) if (selection.includes(l.id)) clones.set(l.id, cloneLayer(project, l, offsetMm));
  const newIds = [...clones.values()].map((c) => c.id);
  st().updateProject(
    (d) => {
      // walk top -> bottom so indices stay valid while inserting
      for (let i = d.layers.length - 1; i >= 0; i--) {
        const c = clones.get(d.layers[i].id);
        if (c) d.layers.splice(i + 1, 0, c as Draft<Layer>);
      }
    },
    { label: 'Duplicate' },
  );
  st().select(newIds);
  st().setUi({ status: `Duplicated ${newIds.length} piece${newIds.length > 1 ? 's' : ''}` });
  return newIds;
}

export function deleteSelection(): void {
  const { project, selection } = st();
  const ids = selection.filter((id) => !layerById(project, id)?.locked);
  if (!ids.length) {
    if (selection.length) st().setUi({ status: 'Locked pieces cannot be deleted (unlock them first)' });
    return;
  }
  st().removeLayers(ids);
  st().setUi({ status: `Deleted ${ids.length} piece${ids.length > 1 ? 's' : ''}` });
}

/** Moves the selected layers one step up (+1) or down (-1) in the stack, or to the top/bottom. */
export function restackSelection(dir: 1 | -1 | 'top' | 'bottom'): void {
  const { selection } = st();
  if (!selection.length) return;
  st().updateProject(
    (d) => {
      const n = d.layers.length;
      const sel = (l: { id: string }) => selection.includes(l.id);
      if (dir === 'top' || dir === 'bottom') {
        const picked = d.layers.filter(sel);
        const rest = d.layers.filter((l) => !sel(l));
        d.layers = dir === 'top' ? [...rest, ...picked] : [...picked, ...rest];
        return;
      }
      if (dir === 1) {
        for (let i = n - 2; i >= 0; i--) {
          if (sel(d.layers[i]) && !sel(d.layers[i + 1])) {
            const t = d.layers[i];
            d.layers[i] = d.layers[i + 1];
            d.layers[i + 1] = t;
          }
        }
      } else {
        for (let i = 1; i < n; i++) {
          if (sel(d.layers[i]) && !sel(d.layers[i - 1])) {
            const t = d.layers[i];
            d.layers[i] = d.layers[i - 1];
            d.layers[i - 1] = t;
          }
        }
      }
    },
    { label: dir === 1 || dir === 'top' ? 'Bring forward' : 'Send backward' },
  );
}

/** Moves layer `id` so it sits directly above (`above` = true) or below the layer `targetId`. */
export function moveLayerRelative(id: ID, targetId: ID, above: boolean): void {
  const { project } = st();
  const f = project.layers.findIndex((l) => l.id === id);
  const t = project.layers.findIndex((l) => l.id === targetId);
  if (f < 0 || t < 0 || f === t) return;
  let to: number;
  if (above) to = f < t ? t : t + 1;
  else to = f < t ? t - 1 : t;
  if (to === f) return;
  st().moveLayer(id, to);
}

/**
 * A letter size (mm) at which `text` comfortably fits across the card. Cut-out fonts are wide
 * (≈1 em per letter), so a long line at the default 14 mm would run off a small card.
 */
export function fitLetteringSize(p: Project, text: string, letterSpacing = 0.08, maxMm = 14, frac = 0.86): number {
  const cardMm = (p.canvas.widthPx / p.canvas.dpi) * 25.4;
  const longest = Math.max(1, ...text.split('\n').map((l) => l.trim().length));
  const perLetterEm = 1.0 + letterSpacing; // measured: the demo fonts average ≈1 em per capital incl. backing
  const fit = (cardMm * frac) / (longest * perLetterEm);
  return Math.max(4, Math.min(maxMm, Math.round(fit * 2) / 2));
}

/** Relative luminance 0..1 of '#rrggbb'. */
export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/**
 * Colour for a new paper shape / freehand piece: the user's pick from the tool flyout, else the
 * next colour of the style palette (skipping near-whites and the card's own colour).
 */
export function nextPaperColor(): string {
  const pick = useToolPrefs.getState().shapeColor;
  if (pick) return pick;
  const p = st().project;
  const card = p.background.color.toLowerCase();
  const all = getStyle(p.styleId).palette;
  let pal = all.filter((c) => luminance(c) < 0.78 && c.toLowerCase() !== card);
  if (!pal.length) pal = all;
  const n = p.layers.filter((l) => l.kind === 'shape').length;
  return pal[n % Math.max(1, pal.length)] ?? '#b3202a';
}

/**
 * Adds new cut-out lettering (sized to fit the card) centred at `at` (canvas px; default: upper
 * third of the card), selects it and asks the text properties to focus their text box.
 */
export function addLettering(at?: [number, number], text = 'Merry Christmas'): ID {
  const s = st();
  const l = createTextLayer(s.project, text);
  l.sizeMm = fitLetteringSize(s.project, l.text, l.letterSpacing);
  l.transform = { ...l.transform, x: at ? at[0] : s.project.canvas.widthPx / 2, y: at ? at[1] : s.project.canvas.heightPx * 0.3 };
  s.addLayer(l);
  s.setUi({ rightTab: 'layers', tool: 'select', status: 'Type your text in the panel on the right' });
  requestTextFocus();
  return l.id;
}

let nudgeSeq = 0;
let lastNudgeT = 0;
/** Moves the selected (unlocked) layers by dx/dy canvas px. Rapid nudges merge into one undo step. */
export function nudgeSelection(dx: number, dy: number): void {
  const { project, selection } = st();
  const ids = selection.filter((id) => !layerById(project, id)?.locked);
  if (!ids.length) return;
  const now = performance.now();
  if (now - lastNudgeT > 1000) nudgeSeq++;
  lastNudgeT = now;
  st().updateProject(
    (d) => {
      for (const l of d.layers) {
        if (!ids.includes(l.id)) continue;
        l.transform.x += dx;
        l.transform.y += dy;
      }
    },
    { label: 'Nudge', coalesce: `nudge:${nudgeSeq}:${ids.join(',')}` },
  );
}

/** Writes look overrides for every given layer. `patch` keys with value undefined clear that override. */
export function setLook<S extends Section>(ids: ID[], section: S, patch: Partial<SectionParams[S]>, coalesce?: string): void {
  if (!ids.length) return;
  st().updateProject(
    (d) => {
      for (const l of d.layers) {
        if (!ids.includes(l.id)) continue;
        const cur = { ...((l.look[section] as Record<string, unknown> | undefined) ?? {}) };
        for (const [k, v] of Object.entries(patch)) {
          if (v === undefined) delete cur[k];
          else cur[k] = v;
        }
        if (Object.keys(cur).length) (l.look as Record<string, unknown>)[section] = cur;
        else delete (l.look as Record<string, unknown>)[section];
      }
    },
    { label: `Change ${section}`, coalesce: coalesce ? `look:${section}:${coalesce}:${ids.join(',')}` : undefined },
  );
}

/** Clears one look section (or all with section = null) of the given layers. */
export function resetLook(ids: ID[], section: Section | null): void {
  if (!ids.length) return;
  st().updateProject(
    (d) => {
      for (const l of d.layers) {
        if (!ids.includes(l.id)) continue;
        if (section) delete (l.look as Record<string, unknown>)[section];
        else l.look = {};
      }
    },
    { label: section ? `Reset ${section} to style` : 'Reset to style' },
  );
}

/** Edits each given layer with a recipe (one undo step; coalesced if a key is given). */
export function editLayers(ids: ID[], recipe: (l: Draft<Layer>) => void, label: string, coalesce?: string): void {
  if (!ids.length) return;
  st().updateProject(
    (d) => {
      for (const l of d.layers) if (ids.includes(l.id)) recipe(l);
    },
    { label, coalesce: coalesce ? `${coalesce}:${ids.join(',')}` : undefined },
  );
}

export function recutLayers(ids: ID[]): void {
  editLayers(
    ids,
    (l) => {
      l.look.cut = { ...(l.look.cut ?? {}), seed: randomSeed() };
    },
    'Re-cut',
  );
}

/**
 * Same layer apart from its transform? (immer keeps the identity of unchanged fields, so identity
 * checks are enough.) Used to skip re-rendering panels while a piece is being dragged.
 */
export function sameLayerExceptTransform(a: Layer, b: Layer): boolean {
  if (a === b) return true;
  const ka = Object.keys(a) as (keyof Layer)[];
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (k === 'transform') continue;
    if (a[k] !== b[k]) return false;
  }
  return true;
}

export const KIND_LABEL: Record<Layer['kind'], string> = {
  image: 'Photo cut-out',
  text: 'Lettering',
  shape: 'Paper shape',
  tape: 'Tape',
  glue: 'Glue smear',
};
