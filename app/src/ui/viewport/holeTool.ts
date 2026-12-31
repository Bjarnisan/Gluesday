/** The Holes tool on the card: a click makes a hole, a drag a row; through the card and every piece that lies there (docs/HOLES.md). */
import { taskLevel } from '../../model/pieceDefaults';
import { engine, layerMatrix } from '../../engine/Engine';
import { cardOutline } from '../../cut/cardOutline';
import { groupIndex } from '../../model/groups';
import type { Layer, Project, Vec2 } from '../../model/types';
import { mat3Apply, mat3Invert } from '../../render/glkit';
import { randomSeed } from '../../util/random';
import { effectiveDefault } from '../../state/pieceDefaults';
import { setHoleSheets } from '../../state/handleHoles';
import { useStore } from '../../state/store';
import { mended, punched } from '../../desk/dots';
import { holeTool, makeHoles, mendHoles, pokeThrough, rowPoints, type Sheet } from '../../holes/make';
import { useToolPrefs } from '../panels/toolPrefs';

/** Too hard (a pom-pom: too thick) for a pin or a punch. */
const hard = (l: Layer): boolean => l.kind === 'craft' && (l.craft === 'button' || l.craft === 'eyes' || l.craft === 'pin' || l.craft === 'pompom');
/** What a hole can be in: paper, writing, tape and wool. (Glue and glitter end at a hole in the card.) */
const canHold = (l: Layer): boolean => l.kind === 'tape' || l.kind === 'image' || l.kind === 'text' || l.kind === 'shape' || (l.kind === 'craft' && !hard(l) && l.craft !== 'pins' && !l.handle);

function sheets(p: Project): Sheet[] {
  const gi = groupIndex(p), out: Sheet[] = [];
  for (const l of p.layers) {
    if (!canHold(l) || !gi.visible(l)) continue;
    const rings = engine.outlines(l.id);
    if (!rings.length) continue;
    const inv = mat3Invert(layerMatrix(l, null));
    out.push({ id: l.id, rings, at: (x, y) => mat3Apply(inv, x, y) });
  }
  return out;
}

// (a pipe cleaner handle gets its holes in the store: state/handleHoles.ts)
setHoleSheets(sheets);

const cardRings = (p: Project): Vec2[][] => cardOutline(p)?.rings ?? [[[0, 0], [p.canvas.widthPx, 0], [p.canvas.widthPx, p.canvas.heightPx], [0, p.canvas.heightPx]]];

/** What is in hand. */
export function inHand(): { tool: ReturnType<typeof holeTool>; mm: number; gapMm: number; away: boolean } {
  const t = useToolPrefs.getState(), tool = holeTool(t.holeKind);
  return { tool, mm: t.holeSizes[tool.id] ?? tool.size, gapMm: t.holeGapMm, away: t.holeAway };
}

/** Where the holes of this drag are meant to be (canvas px): what is shown while the hand moves. */
export function plannedHoles(points: readonly Vec2[], dpi: number): Vec2[] {
  const { mm, gapMm } = inHand(), k = dpi / 25.4;
  return rowPoints(points.map(([x, y]): Vec2 => [x / k, y / k]), mm + gapMm).map(([x, y]): Vec2 => [x * k, y * k]);
}

/** A press of the tool that went through `points` (canvas px). One undo step. */
export function pokeAt(points: readonly Vec2[], zoom: number): void {
  const s = useStore.getState(), p = s.project, { tool, mm, gapMm, away } = inHand();
  if (away) {
    const { project, gone } = mendHoles(p, points, 4 / zoom, p.layers.filter((l) => l.pokes).map((l) => {
      const m = layerMatrix(l, null);
      return { id: l.id, toCard: (x: number, y: number) => mat3Apply(m, x, y) };
    }));
    if (gone) s.updateProject((d) => void (take(d, project), mended(d, p, project)), { label: gone === 1 ? 'Take a hole away' : 'Take holes away' });
    s.setUi({ status: gone ? `Took ${gone === 1 ? 'one hole' : `${gone} holes`} away: the paper is whole there` : 'No hole there. Click on a hole to take it away.' });
    return;
  }
  const onHard = p.layers.find((l) => hard(l) && groupIndex(p).visible(l) && engine.outlines(l.id).some((r) => inside(points[0], r)));
  if (onHard && points.length < 2) {
    s.setUi({ status: `No ${tool.name.toLowerCase()} goes through a ${onHard.name.toLowerCase()}. Try beside it.` });
    return;
  }
  // (a drag that hardly moved is a click)
  const far = points.reduce((n, q) => Math.max(n, Math.hypot(q[0] - points[0][0], q[1] - points[0][1])), 0);
  const holes = makeHoles(far * zoom < 5 ? [points[0]] : points, { tool: tool.id, mm, gapMm, skill: taskLevel(p, 'cutting'), seed: randomSeed(), dpi: p.canvas.dpi });
  const { project, made, pieces } = pokeThrough(p, holes, sheets(p), cardRings(p));
  if (!made) {
    s.setUi({ status: 'There is no paper there. Click on the card.' });
    return;
  }
  s.updateProject((d) => void (take(d, project), punched(d, p, project)), { label: made === 1 ? 'Poke a hole' : 'Poke holes' });
  s.setUi({ status: `${made === 1 ? 'One hole' : `${made} holes`} through the card${pieces ? ` and ${pieces === 1 ? 'a piece' : `${pieces} pieces`} on it` : ''}. Ctrl+Z takes ${made === 1 ? 'it' : 'them'} back.` });
}

/** Only what holes are in is written: the store's draft keeps everything else as it is. */
function take(d: Project, from: Project): void {
  if (from.pokes) d.pokes = from.pokes;
  else delete d.pokes;
  if (from.opening) d.opening = from.opening;
  const by = new Map(from.layers.map((l) => [l.id, l]));
  for (const l of d.layers) {
    const pokes = by.get(l.id)?.pokes;
    if (pokes) l.pokes = pokes;
    else delete l.pokes;
  }
}

function inside([x, y]: Vec2, r: readonly (readonly [number, number])[]): boolean {
  let odd = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) odd = !odd;
  return odd;
}
