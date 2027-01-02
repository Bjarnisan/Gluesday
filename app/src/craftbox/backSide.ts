/**
 * The reverse of what is sewn: on a card that opens, the page behind a sewn page shows the back of the stitches. And of what was written with a hard pen
 * on thin paper (build/marks/throughSheet.ts): its dent stands up as a ridge there. These
 * layers exist only for rendering (they are in no project file); each is its original mirrored over the fold. Pure.
 */
import { groupIndex } from '../model/groups';
import { OTHER_FACE, otherFaceAxis, pageContent, type PageId } from '../model/pages';
import { dents } from '../model/newMarks';
import type { Layer, Project } from '../model/types';
import { ridgeThrough } from '../model/throughSheet';

export const BACK_ID = '~back';

const sewnThrough = (l: Layer): boolean =>
  l.kind === 'craft' ? l.craft === 'thread' || l.craft === 'pins' || (l.craft === 'button' && l.sewn !== undefined) : l.kind !== 'tape' && l.kind !== 'glue' && l.kind !== 'glitter' && (l.look?.glue?.type === 'stitched' || !!l.pricked);

/** Writing and pencil strokes that pressed the card's own sheet, where that is thin enough for it to come out behind. What was written on a piece stays in the piece. */
function pressedThrough(layers: readonly Layer[], l: Layer, seen: (l: Layer) => boolean): boolean {
  if (l.kind !== 'text' || !l.written) return false;
  if (l.written.strokes ? !l.written.strokes.some((s) => s.dent === 2 && !s.on) : !(l.written.dent === 2 && dents(l.written.tool))) return false;
  const { x, y } = l.transform;
  return !layers.slice(0, layers.indexOf(l)).some((q) => q.kind === 'shape' && seen(q) && Math.abs(x - q.transform.x) < (q.width * q.transform.scale) / 2 && Math.abs(y - q.transform.y) < (q.height * q.transform.scale) / 2);
}

const made = new WeakMap<Layer, { key: string; out: Layer }>();

function mirrored(l: Layer, axis: 'x' | 'y', w: number, h: number): Layer {
  const key = `${axis}|${w}|${h}`;
  const was = made.get(l);
  if (was?.key === key) return was.out;
  const t = l.transform;
  const transform = axis === 'x' ? { ...t, x: w - t.x, rotation: -t.rotation } : { ...t, y: h - t.y, rotation: Math.PI - t.rotation };
  const out = { ...l, id: l.id + BACK_ID, transform, reverse: true as const, moves: undefined };
  // (letters are mirrored, a seam has its own other side; and they are laid out where they stand, for writing is kept on its card)
  if (l.kind === 'text' && l.written) Object.assign(out, { transform: { ...transform, flipX: !t.flipX }, writtenAt: [t.x, t.y], ...(l.written.strokes ? { written: { ...l.written, strokes: l.written.strokes.filter((s) => s.dent === 2 && !s.on) } } : {}) });
  made.set(l, { key, out });
  return out;
}

/** What shows through from behind on the open page, to be laid under its own things. */
export function backLayers(p: Project): Layer[] {
  if (p.sewnBack) return p.sewnBack;
  const o = p.opening;
  if (!o) return [];
  const from: PageId = OTHER_FACE[o.open], page = pageContent(p, from);
  const gi = groupIndex(page), thin = ridgeThrough(p.background.paper) > 0;
  return page
    .layers.filter((l) => gi.visible(l) && (sewnThrough(l) || (thin && pressedThrough(page.layers, l, (q) => gi.visible(q)))))
    .map((l) => mirrored(l, otherFaceAxis(o.fold, from), p.canvas.widthPx, p.canvas.heightPx));
}
