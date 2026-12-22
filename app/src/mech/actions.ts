/** What the menus, the craft box and the panel do with mechanisms. Every step is one undo step. Loaded when it is first used. */
import { engine } from '../engine/Engine';
import { groupIndex, pruneGroups } from '../model/groups';
import { relinearise } from '../model/groupsHeal';
import type { GroupSet } from '../model/groups';
import type { ID, Layer, MechKind, MoveTag, Project, ShapeLayer, Vec2 } from '../model/types';
import { storedMode } from '../state/mode';
import { effectiveDefault } from '../state/pieceDefaults';
import { useStore } from '../state/store';
import { nextPaperColor, paperColorCycle } from '../ui/panels/layerOps';

import { makeMechanism, shapeDoor } from './make';
import { boxOfRings, type Mech } from './resolve';
import { geoOf, readCard } from './art';
import { useMech } from './state';
import { MAIN_PART, MECH_NAMES } from './tag';
import { isOpen, openOrShut } from './work';

const st = () => useStore.getState();
const say = (status: string) => st().setUi({ status });

/** Puts the layers and groups into the project as one undo step. */
function commit(layers: readonly Layer[], groups: GroupSet | undefined, label: string): void {
  const set = pruneGroups(layers, groups);
  const order = relinearise(layers, set);
  st().updateProject(
    (d) => {
      d.layers = order as typeof d.layers;
      if (set) d.groups = set as typeof d.groups;
      else delete d.groups;
    },
    { label },
  );
}

const FIRST_WORDS: Record<MechKind, string> = {
  flap: 'A door. Pull its edge to open it. Any piece you lay on it opens along with it.',
  pullup: 'A pull-up. Pull the strip up. Lay your own pieces on the figure while it is up.',
  jack: 'A jumping jack. Pull the bead. Any piece you lay on an arm or a leg moves along.',
  wheel: 'A wheel behind a window. Turn it by the edge that sticks out.',
};

/** Makes one around the picked pieces, or on the empty card. Returns its id, or null with the reason on the status line. */
export async function addMechanism(kind: MechKind, opts: { at?: Vec2; own?: boolean; ignorePick?: boolean } = {}): Promise<ID | null> {
  await engine.whenIdle();
  const { project, selection } = st();
  const gi = groupIndex(project);
  const pick = opts.ignorePick ? [] : project.layers.filter((l) => selection.includes(l.id) && gi.visible(l) && !gi.locked(l)).map((l) => l.id);
  if (pick.length && (kind === 'pullup' || kind === 'wheel') && storedMode(project) === 'keeps') {
    say('This card is glued for keeps: the piece cannot be taken off to go there. Choose Stuck down first.');
    return null;
  }
  const geo = geoOf(engine, project);
  const pal = paperColorCycle(project.styleId, project.background.color);
  const first = nextPaperColor();
  const from = pal.indexOf(first) + 1;
  const others = [...pal.slice(from), ...pal.slice(0, from)].filter((c) => c !== first);
  const made = makeMechanism(project, {
    kind,
    pick,
    boxOf: (id) => boxOfRings(geo.rings(id)),
    at: opts.at,
    color: (n) => (n === 0 ? first : (others[(n - 1) % others.length] ?? '#e0a526')),
    skill: effectiveDefault(project, 'skill'),
    own: opts.own,
    fixed: storedMode(project) === 'keeps',
  });
  if (!made.ok) {
    say(made.reason);
    return null;
  }
  commit(made.layers, made.groups, made.label);
  st().setUi({ tool: 'select', rightTab: 'layers' });
  st().select(made.ids);
  say(made.note ? `${FIRST_WORDS[kind].split('. ')[0]}. ${made.note}` : FIRST_WORDS[kind]);
  // it shows by itself what it can do
  useMech.getState().play(made.id);
  return made.id;
}

/** The mechanism a pick belongs to, and the part it rides on. */
export function mechanismOf(project: Project, ids: readonly ID[]): { mech: Mech; part: string; own: boolean } | null {
  const r = readCard(project);
  for (const id of ids) {
    const c = r.carrier.get(id);
    const mech = c && r.mechs.find((m) => m.id === c.mech);
    const t = project.layers.find((l) => l.id === id)?.moves;
    if (mech) return { mech, part: c.part, own: !!t && !t.on };
  }
  return null;
}

/** Sticks pieces to a part (or to the card, 'still'), wherever they lie. */
export function stickTo(ids: readonly ID[], mech: Mech, part: string): void {
  const { project } = st();
  const own = (l: Layer) => !!l.moves && !l.moves.on;
  const mine = project.layers.filter((l) => ids.includes(l.id) && !own(l));
  if (!mine.length) return;
  const tag: MoveTag = { v: 1, id: mech.id, kind: mech.kind, part, on: true };
  const parent: Record<ID, ID> = { ...(project.groups?.parent ?? {}) };
  const main = project.layers.find((l) => l.moves?.id === mech.id && !l.moves.on && l.moves.part === MAIN_PART[mech.kind]);
  const gid = main ? parent[main.id] : undefined;
  let layers = project.layers.map((l) => (mine.includes(l) ? { ...l, moves: tag } : l)) as Layer[];
  if (part !== 'still') {
    // it joins the thing, so that both move together when the thing is put elsewhere, and goes to its own side of the paper
    for (const l of mine) if (gid) parent[l.id] = gid;
    const moved = layers.filter((l) => ids.includes(l.id) && l.moves?.id === mech.id && l.moves.on);
    layers = layers.filter((l) => !moved.includes(l));
    layers.splice(slotFor(layers, mech, part), 0, ...moved);
  } else for (const l of mine) if (gid && parent[l.id] === gid) delete parent[l.id];
  commit(layers, project.groups || gid ? { v: 1, list: project.groups?.list ?? [], parent } : undefined, part === 'still' ? 'Stick it to the card' : 'Stick it to the moving part');
}

/** Where in the pile a piece stuck to `part` belongs: right on top of the part and what is on it already. */
function slotFor(layers: readonly Layer[], mech: Mech, part: string): number {
  let at = -1;
  layers.forEach((l, i) => {
    if (l.moves?.id === mech.id && l.moves.part === part) at = i;
  });
  return at < 0 ? layers.length : at + 1;
}

/** Opens it to work on, or puts it back (work.ts). */
export function setWorking(mech: Mech, open: boolean): void {
  const { project } = st();
  const words: Record<MechKind, [string, string]> = {
    flap: ['Take the door off to work behind it', 'Put the door back'],
    pullup: ['Pull it up to work on it', 'Put it back in the pocket'],
    wheel: ['Take the cover off to work on the wheel', 'Put the cover back'],
    jack: ['', ''],
  };
  const pile = openOrShut(project, geoOf(engine, project), readCard(project), mech, open);
  commit(pile.layers, pile.groups, words[mech.kind][open ? 0 : 1]);
  st().select(open ? [] : st().project.layers.filter((l) => l.moves?.id === mech.id).map((l) => l.id));
  say(open ? { flap: 'The door is off. Put behind it whatever you like, then put it back.', pullup: 'It stays up. Lay pieces on the figure, then put it back.', wheel: 'The cover is off. Lay pictures on the wheel, then put it back.', jack: '' }[mech.kind] : `${MECH_NAMES[mech.kind]}: ready to try.`);
}

/** The edge a door hangs from. */
export function setHinge(mech: Mech, side: NonNullable<MoveTag['side']>): void {
  st().updateProject(
    (d) => {
      for (const l of d.layers) {
        if (l.moves?.id !== mech.id || l.moves.on || l.moves.part !== 'door' || !l.moves.box) continue;
        l.moves = { ...l.moves, side };
        // (a door somebody made of their own piece keeps its shape)
        if (l.moves.at && l.kind === 'shape') shapeDoor(l as ShapeLayer, side, d.canvas.dpi / 25.4);
      }
    },
    { label: 'Hang the door from the other edge' },
  );
}

/** Its pieces become ordinary pieces again. */
export function stopMoving(mech: Mech): void {
  const { project } = st();
  const pile = isOpen(project, mech.id) ? openOrShut(project, geoOf(engine, project), readCard(project), mech, false) : project;
  const plain = pile.layers.map((l) => {
    if (l.moves?.id !== mech.id) return l;
    const { moves: _moves, ...rest } = l;
    return rest as Layer;
  });
  commit(plain, pile.groups, 'Make it stand still');
  say('It is ordinary paper again. Undo brings the movement back.');
}

