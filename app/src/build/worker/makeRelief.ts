/** The worker's side of build/relief.ts: the very functions that the page would call. */
import { buildStrokeMap } from '../../glue/strokes';
import { bakeSheetMap, liftedCorner, lightSlopes, rimOf, sheetAtRest } from '../../sheet/sheet';
import type { ReliefAsk, ReliefMade } from '../relief';

export function makeRelief(ask: ReliefAsk): { made: ReliefMade; transfer: ArrayBuffer[] } {
  if (ask.what === 'stroke') {
    const map = buildStrokeMap(...ask.args);
    return { made: { what: 'stroke', map }, transfer: map ? [map.data.buffer as ArrayBuffer] : [] };
  }
  const s = sheetAtRest(ask.spec), map = bakeSheetMap(s);
  return { made: { what: 'sheet', rim: rimOf(s), corner: liftedCorner(s), slopes: lightSlopes(s), map }, transfer: [map.data.buffer as ArrayBuffer] };
}
