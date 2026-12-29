/**
 * Which of the tape and glue programs a card draws with. At a first start the browser takes seconds over each of the large ones: a card
 * waits for its own, and not for those of a tape it does not have (GluePass.stillFor). Too many named here only costs time; one that is
 * missing here is drawn a little later than the card (gluePass.ts, there()).
 */
import { resolveLook } from '../model/look';
import { getStyle } from '../model/styles';
import type { GlueTypeId, Layer, Project, TapeKind } from '../model/types';
import { cornerTapeFor } from './tapeLook';

export function glueNeeds(project: Project, beside: readonly Layer[] = []): { tapes: Set<TapeKind>; glues: Set<GlueTypeId> } {
  const tapes = new Set<TapeKind>(), glues = new Set<GlueTypeId>(), style = getStyle(project.styleId);
  for (const l of [...project.layers, ...beside]) {
    if (l.kind === 'tape') tapes.add(l.tape);
    else if (l.kind === 'glue') glues.add(l.glue);
    else if (l.kind === 'image' || l.kind === 'shape' || l.kind === 'text') {
      const { type } = resolveLook(project, l, style).glue;
      if (type === 'tape-corners') tapes.add(cornerTapeFor(style, l.seed).kind);
      else glues.add(type);
    }
  }
  return { tapes, glues };
}
