import { taskLevel } from '../model/pieceDefaults';
import type { Layer, Project } from '../model/types';
import { makerOf } from '../model/maker';
import { SLIP_SD_LIMIT, taskSkill } from '../model/skillTasks';
import { hashSeed, Rng } from '../util/random';
import { effectiveDefault } from './pieceDefaults';

/**
 * A new piece does not land quite where, or quite as straight as, it was meant: about 1 mm and 2 degrees at Weekend
 * crafter, 3 mm and 8 degrees at Daycare, exact at God-like (skill model task 'place.piece'). Call it ONCE, on a piece
 * the person has just made and before it is added to the card; the offset is plain x, y and rotation, so it can be
 * straightened by hand. Never for moves, imports, templates, paste or stickers (those have their own slip: sticker/laySlip.ts).
 */
export function placeByHand<T extends Layer>(layer: T, project: Project): T {
  const skill = layer.look?.cut?.skill ?? taskLevel(project, 'placing');
  const { posSdMm, rotSdDeg } = taskSkill(skill, 'place.piece').measures;
  // the hand decides how straight it lands, instead of the style's own creation jitter: God-like is exact
  if (!(posSdMm.value > 0) && !(rotSdDeg.value > 0)) {
    layer.transform = { ...layer.transform, rotation: 0 };
    return layer;
  }
  const rng = new Rng(hashSeed(layer.seed, 'place'));
  const gauss = (): number => {
    const g = Math.sqrt(-2 * Math.log(1 - rng.float())) * Math.cos(2 * Math.PI * rng.float());
    return Math.max(-SLIP_SD_LIMIT, Math.min(SLIP_SD_LIMIT, g));
  };
  const axisSd = (posSdMm.value / Math.SQRT2) * (project.canvas.dpi / 25.4);
  const t = layer.transform;
  // (the habit part turns every piece of one card the same way)
  const turn = makerOf(project).turnSign * rotSdDeg.habit + rotSdDeg.chance * gauss();
  layer.transform = { ...t, x: t.x + axisSd * gauss(), y: t.y + axisSd * gauss(), rotation: (turn * Math.PI) / 180 };
  return layer;
}
