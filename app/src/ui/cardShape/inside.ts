/**
 * What the edge of the card does to the pieces on it, in one line, and "Move them inside" (CUT-193). Nothing here happens by itself:
 * paper is cut where the scissors go. One undo step. Where pieces go is model/inside.ts.
 */
import { cardOutline } from '../../cut/cardOutline';
import { engine } from '../../engine/Engine';
import type { Ring } from '../../geometry/polygon';
import type { Unit } from '../../model/arrange';
import { sticksOut } from '../../model/cardShapes';
import { groupIndex } from '../../model/groups';
import { atEdge, moveInside } from '../../model/inside';
import type { ID, Project } from '../../model/types';
import { heldDown } from '../../state/arrange';
import { useStore } from '../../state/store';

type Outline = [number, number][][];

/** The line all this is measured from; null = nobody asks (a plain card that nothing sticks out of is trimmed as ever). */
function edgeOf(p: Project): Ring[] | null {
  const shaped = !!p.background.shape;
  if (!shaped && !p.layers.some((l) => sticksOut(p, l))) return null;
  const { widthPx: W, heightPx: H } = p.canvas;
  return cardOutline(p)?.rings ?? [[[0, 0], [W, 0], [W, H], [0, H]]];
}

const outlines = (id: ID): Outline => (engine.outlines?.(id) as Outline | undefined) ?? [];

/** What one calls a piece: what it says, or its name; a group by its largest piece. */
export function calledPiece(u: Unit): string {
  const words = u.items.find((i) => i.layer.kind === 'text')?.layer, name = words?.kind === 'text' ? words.text.replace(/\s+/g, ' ').trim() : (u.items.length === 1 ? u.items[0] : u.host).layer.name;
  // (a group goes by its largest piece, a single one by its own name)
  return `“${name.length > 24 ? `${name.slice(0, 23)}…` : name}”`;
}

/** How many things one sees there: a group is one, and tape and glue are none. */
function things(p: Project, ids: Iterable<ID>): number {
  const groups = groupIndex(p), kinds = new Map(p.layers.map((l) => [l.id, l.kind]));
  return new Set([...ids].filter((id) => kinds.get(id) !== 'tape' && kinds.get(id) !== 'glue').map((id) => groups.ancestors(id).at(-1) ?? id)).size;
}
const idsOf = (units: readonly Unit[]): ID[] => units.flatMap((u) => u.items.map((i) => i.layer.id));

export interface EdgeNote {
  text: string;
  button: string;
}

/** The line under the shapes. Null = nothing to say. On a card without a shape only what hangs beside it counts: the rest is trimmed as ever. */
export function edgeNote(p: Project): EdgeNote | null {
  const rings = edgeOf(p);
  if (!rings) return null;
  const at = atEdge(p, outlines, rings, heldDown(p).tied), cut = p.background.shape ? at.cut : [], { hanging } = at;
  if (!cut.length && !hanging.length) return null;
  const said: string[] = [], n = things(p, at.lost), one = (cut.length ? n : 0) + hanging.length === 1;
  if (cut.length) said.push(n === 1 ? `${calledPiece({ ...cut[0], items: cut[0].items.filter((i) => at.lost.has(i.layer.id)) })} is cut off by the edge.` : `${n} pieces are cut off by the edge.`);
  if (hanging.length) said.push(hanging.length === 1 ? `${calledPiece(hanging[0])} has hardly any card under it: real glue would not hold it.` : `${hanging.length} pieces have hardly any card under them: real glue would not hold them.`);

  return { text: said.join(' '), button: cut.length ? (one ? 'Move it inside' : 'Move them inside') : one ? 'Move it further in' : 'Move them further in' };
}

let busy = false;
/** Everything that is cut off goes inside, the shortest way; what hangs beside the card goes so far in that it holds. */
export async function movePiecesInside(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    await engine.whenIdle?.();
    const st = useStore.getState(), project = st.project, rings = edgeOf(project);
    if (!rings) return;
    const { stuck, tied } = heldDown(project, true);
    const source = stuck.size ? { ...project, layers: project.layers.map((l) => (stuck.has(l.id) ? { ...l, locked: true } : l)) } : project;
    const r = moveInside(source, outlines, rings, tied);
    if (r.transforms.size) st.updateProject((d) => {
      for (const l of d.layers) {
        const t = r.transforms.get(l.id);
        if (t) l.transform = { ...t };
      }
    }, { label: 'Move inside' });
    useStore.getState().setUi({ status: said(project, r) });
  } finally {
    busy = false;
  }
}

function said(p: Project, r: ReturnType<typeof moveInside>): string {
  const out: string[] = [], [n, small, held] = [r.moved, r.smaller, r.held].map((u) => things(p, idsOf(u)));
  if (n) out.push(`${n === 1 ? 'One piece' : `${n} pieces`} moved inside${!small ? '' : small === n ? `, and made ${n === 1 ? 'a little' : 'all a little'} smaller` : `, ${small} of them made a little smaller`}.`);
  if (r.noRoom.length) out.push(`No room for ${r.noRoom.slice(0, 2).map(calledPiece).join(' and ')}${r.noRoom.length > 2 ? ` and ${r.noRoom.length - 2} more` : ''}: any smaller and nobody could read or hold ${r.noRoom.length === 1 ? 'it' : 'them'}. ${r.noRoom.length === 1 ? 'It stays' : 'They stay'} cut off.`);
  if (held) out.push(`${held === 1 ? 'One is' : `${held} are`} locked or stuck down and stayed.`);
  if (n) out.push('Ctrl+Z puts it back.');
  return out.join(' ') || 'All pieces are inside already.';
}
