/**
 * Hover preview for the History tab (pure parts, tested with fakes in __tests__/historyPreview.test.ts).
 *
 * There is no offscreen render of a Project (the engine only draws the live scene, and a built piece lives in the engine),
 * so the preview is a cheap VECTOR thumbnail: each piece as a coloured, rotated box laid out from the step's project.
 * It shows the layout, not the paper / cut / glue look. A rendered preview needs engine work (a headless render of a Project).
 *
 * Nothing here touches the store, the engine or the undo history: a step's project is read from the entries already kept.
 */
import { shiftHistory } from '../../project/history/nav';
import type { HistoryEntryV2 } from '../../project/history/format';
import type { Layer, Project } from '../../model/types';
import { groupIndex } from '../../model/groups';

/** The project as it was at a History row (offset as in HistoryRow.offset: 0 = now). null if out of range. Never mutates. */
export function stepProjectAt<P>(past: readonly HistoryEntryV2<P>[], future: readonly HistoryEntryV2<P>[], project: P, offset: number): P | null {
  if (offset === 0) return project;
  const r = shiftHistory(past, future, project, offset);
  return r ? r.project : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Thumbnail layout

export interface PreviewItem {
  id: string;
  kind: Layer['kind'];
  /** Centre, thumbnail px. */
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** Radians. */
  rot: number;
  /** CSS colour (or null: draw as a neutral picture box). */
  fill: string | null;
  /** Text pieces: the words, drawn as a label. */
  label?: string;
  /** Tape / glue: drawn translucent. */
  faint?: boolean;
}

export interface PreviewLayout {
  /** Thumbnail size, px. */
  width: number;
  height: number;
  background: string;
  items: PreviewItem[];
}

const FALLBACK_BG = '#f4efe6';

function size(l: Layer, pxPerMm: number): { w: number; h: number; fill: string | null; label?: string; faint?: boolean } {
  const t = l.transform;
  const sx = t.scale * (t.aspect ?? 1);
  const sy = t.scale;
  switch (l.kind) {
    case 'shape':
      return { w: l.width * sx, h: l.height * sy, fill: l.fill.kind === 'color' ? l.fill.color : null };
    case 'image':
      return { w: l.crop.w * l.sourceScale * sx, h: l.crop.h * l.sourceScale * sy, fill: null };
    case 'text': {
      const lines = l.text.split('\n');
      const chars = Math.max(1, ...lines.map((s) => s.length));
      const cap = l.sizeMm * pxPerMm;
      return {
        w: chars * cap * (0.75 + Math.max(0, l.letterSpacing)) * sx,
        h: lines.length * cap * Math.max(1, l.lineSpacing) * sy,
        fill: l.palette[0] ?? '#444444',
        label: l.text.replace(/\s+/g, ' ').trim().slice(0, 24),
      };
    }
    case 'tape':
      return { w: l.lengthMm * pxPerMm * sx, h: l.widthMm * pxPerMm * sy, fill: l.color, faint: true };
    case 'glue':
    case 'glitter':
    default:
      return { w: 0, h: 0, fill: null };
  }
}

/** Lay the project's visible pieces out inside a box of at most maxW x maxH px, the card's aspect ratio kept. Pure. */
export function layoutPreview(p: Pick<Project, 'canvas' | 'background' | 'layers' | 'groups'>, maxW: number, maxH: number): PreviewLayout {
  const cw = p.canvas.widthPx > 0 ? p.canvas.widthPx : 1;
  const ch = p.canvas.heightPx > 0 ? p.canvas.heightPx : 1;
  const k = Math.min(maxW / cw, maxH / ch);
  const width = Math.max(1, Math.round(cw * k));
  const height = Math.max(1, Math.round(ch * k));
  const pxPerMm = (p.canvas.dpi > 0 ? p.canvas.dpi : 96) / 25.4;
  const items: PreviewItem[] = [];
  const gi = groupIndex(p); // a hidden group hides its pieces too
  for (const l of p.layers) {
    if (!gi.visible(l)) continue;
    const s = size(l, pxPerMm);
    const w = s.w * k;
    const h = s.h * k;
    if (!(w > 0.5 && h > 0.5) || !Number.isFinite(w + h + l.transform.x + l.transform.y)) continue;
    items.push({
      id: l.id,
      kind: l.kind,
      cx: l.transform.x * k,
      cy: l.transform.y * k,
      w,
      h,
      rot: l.transform.rotation || 0,
      fill: s.fill,
      label: s.label,
      faint: s.faint,
    });
  }
  return { width, height, background: p.background?.color || FALLBACK_BG, items };
}

/** Draw a layout on a 2D context (kept apart from layoutPreview so the layout stays pure). */
export function drawPreview(g: CanvasRenderingContext2D, lay: PreviewLayout): void {
  g.clearRect(0, 0, lay.width, lay.height);
  g.fillStyle = lay.background;
  g.fillRect(0, 0, lay.width, lay.height);
  for (const it of lay.items) {
    g.save();
    g.translate(it.cx, it.cy);
    g.rotate(it.rot);
    g.globalAlpha = it.faint ? 0.6 : 1;
    if (it.kind === 'text') {
      g.fillStyle = it.fill ?? '#444';
      g.font = `${Math.max(6, Math.min(it.h, 14))}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(it.label ?? '', 0, 0, Math.max(8, it.w));
    } else {
      g.fillStyle = it.fill ?? 'rgba(120,110,100,0.35)';
      g.fillRect(-it.w / 2, -it.h / 2, it.w, it.h);
      g.strokeStyle = 'rgba(0,0,0,0.35)';
      g.lineWidth = 1;
      g.strokeRect(-it.w / 2, -it.h / 2, it.w, it.h);
    }
    g.restore();
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// One-line summary: what the card at this step differs in, compared with now

const T_KEYS = ['x', 'y', 'rotation', 'scale', 'aspect', 'flipX'] as const;

function sameTransform(a: Layer['transform'], b: Layer['transform']): boolean {
  return T_KEYS.every((k) => (a[k] ?? (k === 'aspect' ? 1 : 0)) === (b[k] ?? (k === 'aspect' ? 1 : 0)));
}

function sameBesidesTransform(a: Layer, b: Layer): boolean {
  if (a === b) return true;
  const { transform: _ta, ...ra } = a;
  const { transform: _tb, ...rb } = b;
  return JSON.stringify(ra) === JSON.stringify(rb);
}

const n = (c: number, one: string, many: string): string => `${c} ${c === 1 ? one : many}`;

/** "2 pieces moved, 1 added" - how `step` differs from `now`. '' when they match (or a part is missing). */
export function diffSummary(step: Pick<Project, 'layers' | 'background' | 'styleId'> | null, now: Pick<Project, 'layers' | 'background' | 'styleId'> | null): string {
  if (!step || !now) return '';
  const before = new Map(now.layers.map((l) => [l.id, l] as const));
  const seen = new Set<string>();
  let added = 0;
  let moved = 0;
  let changed = 0;
  for (const l of step.layers) {
    seen.add(l.id);
    const o = before.get(l.id);
    if (!o) {
      added++;
      continue;
    }
    if (o === l) continue;
    if (!sameTransform(o.transform, l.transform)) moved++;
    else if (!sameBesidesTransform(o, l)) changed++;
  }
  let removed = 0;
  for (const id of before.keys()) if (!seen.has(id)) removed++;
  const parts: string[] = [];
  if (added) parts.push(`${n(added, 'piece', 'pieces')} not on the card now`);
  if (removed) parts.push(`${n(removed, 'piece', 'pieces')} added since`);
  if (moved) parts.push(`${n(moved, 'piece', 'pieces')} moved`);
  if (changed) parts.push(`${n(changed, 'piece', 'pieces')} changed`);
  if (step.styleId !== now.styleId || JSON.stringify(step.background) !== JSON.stringify(now.background)) parts.push('card paper or style differs');
  return parts.join(', ');
}

// ---------------------------------------------------------------------------------------------------------------------
// Hover timing and cache

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const HOVER_DELAY_MS = 250;

/**
 * Hover intent: `enter(key)` shows after `delayMs` of resting, `leave()` / `cancel()` (scroll, Escape, blur) hides at once.
 * Moving to another key restarts the wait (and hides the old one). Re-entering the same shown key does nothing.
 */
export function createHoverGate(opts: { delayMs?: number; timers: Timers; onShow: (key: string) => void; onHide: () => void }) {
  const delay = opts.delayMs ?? HOVER_DELAY_MS;
  let pending: unknown = null;
  let shown: string | null = null;
  let want: string | null = null;
  const stop = (): void => {
    if (pending !== null) opts.timers.clear(pending);
    pending = null;
  };
  const hide = (): void => {
    stop();
    want = null;
    if (shown !== null) {
      shown = null;
      opts.onHide();
    }
  };
  return {
    enter(key: string, immediate = false): void {
      if (key === shown || (key === want && pending !== null)) return;
      if (shown !== null) {
        shown = null;
        opts.onHide();
      }
      stop();
      want = key;
      const fire = (): void => {
        pending = null;
        shown = key;
        opts.onShow(key);
      };
      if (immediate) fire();
      else pending = opts.timers.set(fire, delay);
    },
    leave: hide,
    cancel: hide,
    shownKey: (): string | null => shown,
  };
}

/** A small keyed cache (oldest out first) so re-hovering a step does not lay it out again. */
export function createPreviewCache<V>(max = 24) {
  const m = new Map<string, V>();
  return {
    get(key: string, make: () => V): V {
      const hit = m.get(key);
      if (hit !== undefined) {
        m.delete(key);
        m.set(key, hit);
        return hit;
      }
      const v = make();
      m.set(key, v);
      if (m.size > max) m.delete(m.keys().next().value as string);
      return v;
    },
    size: (): number => m.size,
    clear: (): void => m.clear(),
  };
}

