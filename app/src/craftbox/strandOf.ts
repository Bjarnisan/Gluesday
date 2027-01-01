/** A strand of yarn as the views that make a body of it need it (raytrace/shape/yarn.ts for a photo, three/scene3d/strand.ts for 3D paper): the line it lies along, and its kind. Pure. */
import type { CraftLayer } from '../model/types';
import type { YarnLook } from '../raytrace/shape/yarn';
import type { RenderInput, RenderLayer } from '../render/contracts';
import { craftSpec } from './model';
import { yarnLines, type YarnLine } from './sprites';
import { paperOver, pressedLines } from './underPaper';

export interface StrandOf {
  /** Worked out when asked for: a strand that is as it was is not asked. */
  lines(): YarnLine[];
  look: YarnLook;
  /** A point of its lines on the card, mm, y down. */
  to(x: number, y: number): [number, number];
  /** Where paper glued on over it presses its hairs flat (mm, y down); absent: nowhere. */
  under?(x: number, y: number): boolean;
}

/** Null: not a yarn that lies on the card, or one that fire went over (what it took is only in its picture; but a tinsel stem knows it itself, tinsel.ts). */
export function strandOf(input: Pick<RenderInput, 'project' | 'layers'>, rl: RenderLayer): StrandOf | null {
  const l = rl.layer, m = rl.layerMatrix;
  if (l.kind !== 'craft' || l.craft !== 'yarn' || l.handle || (l.burn && !(l.yarn === 'tinsel' && l.bodyV === 1))) return null;
  const px = input.project.canvas.dpi / 25.4, by = rl.built?.buildScale ?? 1, big = Math.abs(l.transform.scale), spec = craftSpec(input.project, l, by), over = paperOver(input.layers, rl, px);
  const to = (x: number, y: number): [number, number] => [(m[0] * x + m[3] * y) * by + m[6] / px, (m[1] * x + m[4] * y) * by + m[7] / px];
  return {
    lines: () => {
      // (from the worker that painted it, where it has come to rest)
      const own = rl.built?.craft?.lines ?? yarnLines(spec, px * by), lines = over ? pressedLines(own, l as CraftLayer, over, (x, y) => { const [X, Y] = to(x, y); return [X, -Y]; }) : own;
      return lines.map((q) => ({ ...q, lift: q.lift.map((v) => v * big), ...(q.burnt && { burnt: { char: q.burnt.char, rest: q.burnt.rest.map((v) => v * big), was: q.burnt.was.map((v) => v * big) } }) }));
    },
    look: {
      sizeMm: spec.sizeMm * big, soft: spec.yarn !== 'cord', seed: spec.seed, ...(spec.cord && { cotton: true as const }), ...(l.roundV === 2 && { tuft: true as const }), ...(l.sewV === 2 && { v: 2 as const }),
      ...((spec.yarn === 'pipe' || spec.yarn === 'tinsel') && { pipe: 1 - spec.skill }), ...(spec.yarn === 'tinsel' && { tinsel: true as const }), ...(spec.pipeV === 2 && { crisp: true as const }), ...(spec.furV === 1 && { dense: true as const }),
      ...(spec.yarn === 'tinsel' && l.stemV === 2 && { round: true as const }),
      ...(l.sewV === 2 && { poor: Math.max(0, 1 - 2 * spec.skill) }),
    },
    to,
    ...(over && { under: (x: number, y: number) => over.covers(x, -y) }),
  };
}
