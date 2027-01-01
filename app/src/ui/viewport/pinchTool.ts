/**
 * Placing one crease or one pucker (model/pinches.ts): the panel's button arms it, a drag (crease) or a click (pucker) on the card puts it where
 * the hand says, and it is put away again. Each change is one undo step.
 */
import { CREASE_ACROSS } from '../../model/newMarks';
import { create } from 'zustand';
import { engine, layerMatrix } from '../../engine/Engine';
import { boxRound, edgeToEdge, MOST_PINCHES, PINCH_MUCH, withPinch, type Pinch, type PinchKind, type Pinches } from '../../model/pinches';
import type { ID, Project, Vec2 } from '../../model/types';
import { mat3Apply, mat3Invert } from '../../render/glkit';
import { effectiveDefault } from '../../state/pieceDefaults';
import { useRenderMode } from '../../state/renderMode';
import { useStore } from '../../state/store';
import { effectiveLook } from '../panels/layerOps';
import { randomSeed } from '../../util/random';

/** 'card', or a piece. */
export type PinchTarget = 'card' | ID;

export const usePinchTool = create<{ armed: { kind: PinchKind; target: PinchTarget } | null }>(() => ({ armed: null }));

/** A crease shorter than this (mm) was a slip of the hand. */
const LEAST_MM = 4;
/** How far past the edge of its sheet a crease goes on: more than the stretch in which it dies away (sheet/pinch.ts foldZ). */
const PAST_MM = 12;

/** The sheet a crease goes across, canvas px. Null: not known yet. */
export function sheetBox(p: Project, target: PinchTarget): [number, number, number, number] | null {
  if (target === 'card') return [0, 0, p.canvas.widthPx, p.canvas.heightPx];
  const rings = engine.outlines(target);
  return rings.length ? boxRound(rings) : null;
}

export const pinchesOf = (p: Project, target: PinchTarget): Pinches | undefined => (target === 'card' ? p.pinches : p.layers.find((l) => l.id === target)?.pinches);

export function armPinch(kind: PinchKind, target: PinchTarget): void {
  const s = useStore.getState(), tool = usePinchTool.getState().armed;
  // (the same button again puts it away)
  if (tool?.kind === kind && tool.target === target) return dropPinch();
  if ((pinchesOf(s.project, target)?.list.length ?? 0) >= MOST_PINCHES) return s.setUi({ status: 'That sheet has as many creases as it can take.' });
  // (a line is drawn on the card as seen from straight above)
  useRenderMode.getState().setOrbit(null);
  usePinchTool.setState({ armed: { kind, target } });
  const where = target === 'card' ? 'the card' : 'the piece';
  s.setUi({ status: kind === 'crease' ? `Drag a line on ${where} where the crease goes. It runs on to both edges. Esc cancels.` : `Click on ${where} where the pucker is. Esc cancels.` });
}

export function dropPinch(): void {
  if (!usePinchTool.getState().armed) return;
  usePinchTool.setState({ armed: null });
  useStore.getState().setUi({ status: '' });
}

function change(target: PinchTarget, next: (had: Pinches | undefined) => Pinches | undefined, label: string, coalesce?: string): void {
  useStore.getState().updateProject(
    (d) => {
      const at = target === 'card' ? d : d.layers.find((l) => l.id === target);
      if (!at) return;
      const to = next(at.pinches as Pinches | undefined);
      if (to) at.pinches = to;
      else delete at.pinches;
    },
    { label, coalesce: coalesce && `${coalesce}:${target}` },
  );
}

const inRings = ([x, y]: Vec2, rings: readonly (readonly (readonly [number, number])[])[]): boolean => {
  let odd = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) odd = !odd;
  return odd;
};

/** The hand let go: from `a` to `b` in canvas px (a click: both the same). False: nothing was made, the tool stays in hand. */
export function placePinch(a: Vec2, b: Vec2): boolean {
  const armed = usePinchTool.getState().armed, s = useStore.getState(), p = s.project;
  if (!armed) return false;
  const { kind, target } = armed, mm = 25.4 / p.canvas.dpi;
  if (kind === 'crease' && Math.hypot(b[0] - a[0], b[1] - a[1]) * mm < LEAST_MM) {
    s.setUi({ status: 'Drag a longer line: a crease runs across the paper.' });
    return false;
  }
  const layer = target === 'card' ? undefined : p.layers.find((l) => l.id === target);
  if (target !== 'card' && !layer) return (dropPinch(), false);
  let from = a, to = kind === 'crease' ? b : a;
  const box = kind === 'crease' ? sheetBox(p, target) : null;
  if (layer) {
    const rings = engine.outlines(layer.id);
    const touches = Array.from({ length: 21 }, (_, i): Vec2 => [from[0] + ((to[0] - from[0]) * i) / 20, from[1] + ((to[1] - from[1]) * i) / 20]).some((q) => inRings(q, rings));
    if (rings.length && !touches) {
      s.setUi({ status: 'That is beside the piece. Try on it.' });
      return false;
    }
  }
  if (box) [from, to] = edgeToEdge(from, to, box, PAST_MM / mm);
  if (layer) {
    const inv = mat3Invert(layerMatrix(layer, null));
    (from = mat3Apply(inv, from[0], from[1])), (to = mat3Apply(inv, to[0], to[1]));
  }
  const skill = layer ? effectiveLook(p, layer).cut.skill : effectiveDefault(p, 'skill');
  const r = (v: number): number => Math.round(v * 100) / 100;
  const one: Pinch = { kind, x: r(from[0]), y: r(from[1]), ...(kind === 'crease' ? { x2: r(to[0]), y2: r(to[1]) } : {}), much: PINCH_MUCH, skill, n: randomSeed() >>> 0, ...(kind === 'crease' && target === 'card' ? { across: CREASE_ACROSS } : {}) };
  usePinchTool.setState({ armed: null });
  change(target, (had) => withPinch(had, one), kind === 'crease' ? 'Add a crease' : 'Add a pucker');
  s.setUi({ status: `${kind === 'crease' ? 'A crease' : 'A pucker'} is there. Ctrl+Z takes it back.` });
  return true;
}

/** How hard the last one was knocked. */
export function setPinchMuch(target: PinchTarget, much: number): void {
  change(target, (had) => had && { v: 1, list: had.list.map((q, i) => (i === had.list.length - 1 ? { ...q, much } : q)) }, 'Crease strength', 'pinch-much');
}

export function removeLastPinch(target: PinchTarget): void {
  change(target, (had) => (had && had.list.length > 1 ? { v: 1, list: had.list.slice(0, -1) } : undefined), 'Remove a crease');
}
