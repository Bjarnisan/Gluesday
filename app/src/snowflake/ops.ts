/** The snowflake on the card: opening the snipping table, putting the unfolded pieces down, taking them up again. */
import { taskLevel } from '../model/pieceDefaults';
import { createShapeLayer } from '../model/factory';
import { groupIndex } from '../model/groups';
import type { ID, Layer, PaperTypeId, Project, ShapeLayer } from '../model/types';
import { placeByHand } from '../state/placeByHand';
import { effectiveDefault } from '../state/pieceDefaults';
import { useStore } from '../state/store';
import { hashSeed, newId, randomSeed, Rng } from '../util/random';
import { SNOW_VERSION, unfold, type SnowPiece, type SnowRecipe } from './geometry';

export type SnippedLayer = ShapeLayer & { snow: SnowPiece };
export const isSnipped = (l: Layer | undefined | null): l is SnippedLayer => !!l && l.kind === 'shape' && !!l.snow;

/** Opens the snipping table: with a new sheet, or with the sheet this piece was cut from. */
export function openSnowflake(layerId?: ID): void {
  const s = useStore.getState();
  if (layerId) {
    const gi = groupIndex(s.project);
    const l = s.project.layers.find((x) => x.id === layerId);
    if (l && gi.locked(l)) {
      s.setUi({ status: 'This snowflake is locked: unlock it to snip it again' });
      return;
    }
  }
  s.openDialog('snowflake', layerId ? { layerId } : {});
}

/** A fresh sheet: square, two thirds of the card's short side. */
export function newRecipe(project: Project): SnowRecipe {
  const mm = 25.4 / project.canvas.dpi;
  const short = Math.min(project.canvas.widthPx, project.canvas.heightPx) * mm;
  return { v: SNOW_VERSION, id: newId('snow_'), seed: randomSeed(), sizeMm: Math.round(Math.min(180, Math.max(60, short * 0.68))), skill: taskLevel(project, 'cutting'), snips: [] };
}

export interface FlakePaper {
  color: string;
  /** undefined = as the card's style has it. */
  paper?: PaperTypeId;
}

/**
 * Puts the unfolded sheet on the card: one piece, or all the pieces it fell into. With `from` (a piece of the same sheet
 * already on the card) the old pieces make way, and the sheet stays where it was. One undo step.
 */
export function putFlake(recipe: SnowRecipe, paper: FlakePaper, from?: ID): ID[] {
  const s = useStore.getState();
  const project = s.project;
  const { parts } = unfold(recipe);
  if (!parts.length) return [];
  const pxmm = project.canvas.dpi / 25.4;
  const old = project.layers.find((l) => l.id === from);
  const base = isSnipped(old) ? old : undefined;
  // the old pieces of this sheet: of each part the one nearest the piece that was opened (a copy of the flake stays)
  const siblings = new Map<number, SnippedLayer>();
  if (base) {
    const d = (l: Layer) => Math.hypot(l.transform.x - base.transform.x, l.transform.y - base.transform.y);
    for (const l of project.layers) {
      if (!isSnipped(l) || l.snow.id !== base.snow.id) continue;
      const have = siblings.get(l.snow.part);
      if (!have || d(l) < d(have)) siblings.set(l.snow.part, l);
    }
    siblings.set(base.snow.part, base);
  }
  /** Where a point of the sheet (mm from its middle) lies, seen from a piece that is on the card. */
  const onCard = (l: SnippedLayer, at: readonly [number, number]): [number, number] => {
    const t = l.transform;
    const dx = (at[0] - l.snow.at[0]) * pxmm * t.scale * (t.aspect ?? 1) * (t.flipX ? -1 : 1);
    const dy = (at[1] - l.snow.at[1]) * pxmm * t.scale;
    const c = Math.cos(t.rotation), sn = Math.sin(t.rotation);
    return [t.x + dx * c - dy * sn, t.y + dx * sn + dy * c];
  };
  const rng = new Rng(hashSeed(recipe.seed, 'land', parts.length));
  const samePieces = !!base && siblings.size === parts.length;
  const layers: ShapeLayer[] = parts.map((part, i) => {
    const at: [number, number] = [(part.x0 + part.x1) / 2, (part.y0 + part.y1) / 2];
    const l = createShapeLayer(project, 'snowflake', paper.color);
    const was = siblings.get(i);
    if (was) l.id = was.id;
    l.name = parts.length === 1 ? 'Snowflake' : i === 0 ? 'Snowflake, big piece' : `Snowflake bit ${i}`;
    l.width = Math.max(4, Math.round((part.x1 - part.x0) * pxmm));
    l.height = Math.max(4, Math.round((part.y1 - part.y0) * pxmm));
    l.snow = { ...recipe, part: i, at };
    l.seed = recipe.seed >>> 0;
    const keep = was ?? base;
    if (keep) {
      l.look = structuredClone(keep.look);
      l.elevationMm = keep.elevationMm;
      l.opacity = keep.opacity;
      l.gluedAt = keep.gluedAt;
      l.visible = keep.visible; // own flag: the new piece takes over the old one's eye
      if (keep.sticker) l.sticker = structuredClone(keep.sticker);
      if (keep.fill.kind === 'image') l.fill = { ...keep.fill };
    }
    if (paper.paper) l.look = { ...l.look, paper: { ...l.look.paper, type: paper.paper } };
    else if (l.look.paper?.type) {
      const { type: _t, ...rest } = l.look.paper;
      l.look = { ...l.look, paper: rest };
    }
    if (base) {
      const ref = samePieces && was ? was : base;
      const [x, y] = onCard(ref, at);
      l.transform = { ...ref.transform, x, y };
    } else {
      // a whole flake is laid in the middle by hand; pieces that came apart land where they were, a little spread
      l.transform = { ...l.transform, x: project.canvas.widthPx / 2 + at[0] * pxmm, y: project.canvas.heightPx / 2 + at[1] * pxmm };
      if (parts.length === 1) placeByHand(l, project);
      else {
        const far = Math.hypot(at[0], at[1]);
        // an accident: what came loose slips down and to one side and lands crooked, so that rings inside rings (which
        // share a middle) lie plainly tumbled over each other, and the big piece has only tipped a little
        const side = i % 2 ? 1 : -1;
        const way = far > 4 ? Math.atan2(at[1], at[0]) + rng.range(-0.4, 0.4) : Math.PI / 2 - side * rng.range(0.3, 1.1);
        const push = (i ? rng.range(0.2, 0.34) * recipe.sizeMm : 0) * pxmm;
        const turn = i ? side * rng.range(0.22, 0.6) : rng.range(-0.08, 0.08);
        const clamp = (v: number, max: number) => Math.max(max * 0.12, Math.min(max * 0.88, v));
        l.transform = { ...l.transform, x: clamp(l.transform.x + Math.cos(way) * push, project.canvas.widthPx), y: clamp(l.transform.y + Math.sin(way) * push, project.canvas.heightPx), rotation: turn };
      }
    }
    return l;
  });
  const gone = new Set([...siblings.values()].map((l) => l.id));
  const label = base ? 'Snip the snowflake again' : 'Add a snowflake';
  s.updateProject(
    (d) => {
      const first = d.layers.findIndex((l) => gone.has(l.id));
      const at = first < 0 ? d.layers.length : first;
      d.layers = d.layers.filter((l) => !gone.has(l.id));
      // the biggest piece underneath, the bits it dropped on top
      d.layers.splice(at, 0, ...layers);
    },
    { label },
  );
  const ids = layers.map((l) => l.id);
  s.select(ids);
  s.setUi({
    tool: 'select',
    rightTab: 'layers',
    status: parts.length === 1 ? 'One snowflake, on your card. Double-click it to snip it again.' : `It came apart: ${parts.length} pieces, all on your card. Double-click one to snip the sheet again.`,
  });
  return ids;
}
