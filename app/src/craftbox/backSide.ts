/**
 * The reverse of what is sewn: on a card that opens, the page behind a sewn page shows the back of the stitches. These
 * layers exist only for rendering (they are in no project file); each is its original mirrored over the fold. Pure.
 */
import { groupIndex } from '../model/groups';
import { OTHER_FACE, otherFaceAxis, pageContent, type PageId } from '../model/pages';
import type { Layer, Project } from '../model/types';

export const BACK_ID = '~back';

const sewnThrough = (l: Layer): boolean =>
  l.kind === 'craft' ? l.craft === 'thread' || l.craft === 'pins' || (l.craft === 'button' && l.sewn !== undefined) : l.kind !== 'tape' && l.kind !== 'glue' && l.kind !== 'glitter' && (l.look?.glue?.type === 'stitched' || !!l.pricked);

const made = new WeakMap<Layer, { key: string; out: Layer }>();

function mirrored(l: Layer, axis: 'x' | 'y', w: number, h: number): Layer {
  const key = `${axis}|${w}|${h}`;
  const was = made.get(l);
  if (was?.key === key) return was.out;
  const t = l.transform;
  const transform = axis === 'x' ? { ...t, x: w - t.x, rotation: -t.rotation } : { ...t, y: h - t.y, rotation: Math.PI - t.rotation };
  const out = { ...l, id: l.id + BACK_ID, transform, reverse: true as const, moves: undefined };
  made.set(l, { key, out });
  return out;
}

/** What shows through from behind on the open page, to be laid under its own things. */
export function backLayers(p: Project): Layer[] {
  if (p.sewnBack) return p.sewnBack;
  const o = p.opening;
  if (!o) return [];
  const from: PageId = OTHER_FACE[o.open], page = pageContent(p, from);
  const gi = groupIndex(page);
  return page
    .layers.filter((l) => gi.visible(l) && sewnThrough(l))
    .map((l) => mirrored(l, otherFaceAxis(o.fold, from), p.canvas.widthPx, p.canvas.heightPx));
}
