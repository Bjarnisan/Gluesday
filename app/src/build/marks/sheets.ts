/** Which part of its sheet a piece shows, and the card: for everything that catches on the bumps of a paper (relief.ts): writing (build/settle.ts), rubbed-off colour (src/marks). */
import type { Project } from '../../model/types';
import type { RenderLayer } from '../../render/contracts';
import { paperGrainAngle, paperSpot } from '../../render/paperGrainAngle';
import { hash01 } from '../../render/util';
import type { BuiltPiece } from '../types';
import type { SheetSpot } from './relief';

export function sheetOf(rl: RenderLayer, p: BuiltPiece): SheetSpot {
  const angle = paperGrainAngle(p, (hash01(rl.layer.id, 'grain') < 0.5 ? 0 : Math.PI / 2) + (hash01(rl.layer.id, p.key, 'gw') - 0.5) * 0.07);
  return { paper: p.paper.id, spot: paperSpot(rl.layer.id, p.key), grain: [Math.cos(angle), Math.sin(angle)] };
}
export const cardSheet = ({ id, background, canvas }: Project): SheetSpot => ({
  paper: background.paper.type, spot: [hash01(id, 'bx') * 300, hash01(id, 'by') * 300], grain: canvas.widthPx >= canvas.heightPx ? [1, 0] : [0, 1],
});
