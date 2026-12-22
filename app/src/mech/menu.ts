/** Where mechanisms are offered: the craft box and the right-click menus. The code behind them is loaded at the first click. */
import type { Layer, MechKind, Vec2 } from '../model/types';
import type { MenuItem } from '../ui/menus/NotepadMenu';
import { MECH_NAMES } from './tag';

/** The ones that are finished. */
export const MECH_READY: readonly MechKind[] = ['flap', 'pullup', 'jack', 'wheel'];

export const MECH_HINTS: Record<MechKind, string> = {
  flap: 'A paper door that opens. With a piece picked: it hides behind the door.',
  pullup: 'A strip that pulls a picture out of a pocket. With a piece picked: that is the picture.',
  jack: 'Pull the string and arms and legs go up. With a piece picked: that is the body.',
  wheel: 'Turn it, and another picture comes behind the window. With pieces picked: those are the pictures.',
};

const actions = () => import('./actions');

export async function addMoving(kind: MechKind, opts: { at?: Vec2; own?: boolean; ignorePick?: boolean } = {}): Promise<void> {
  await (await actions()).addMechanism(kind, opts);
}

const AROUND: Record<MechKind, string> = { flap: 'Hide it behind a door', pullup: 'Pull it out of a pocket', jack: 'Give it arms and legs', wheel: 'Put it on a wheel' };

/** "Make it move" for picked pieces. Nothing for a part of a mechanism, for glue and for glitter. */
export function pieceMoveItems(layers: readonly Layer[], free: boolean): MenuItem[] {
  if (!layers.length || layers.some((l) => l.kind === 'glue' || l.kind === 'glitter' || (l.kind === 'craft' && l.craft === 'pins') || (l.moves && !l.moves.on))) return [];
  const items: MenuItem[] = MECH_READY.map((k) => ({ id: `move-${k}`, label: AROUND[k], icon: k, hint: MECH_HINTS[k], action: () => void addMoving(k) }));
  if (layers.length === 1) items.splice(1, 0, { id: 'move-own', label: 'Open it like a door', hint: 'The piece itself is the door: it hangs by its left edge.', action: () => void addMoving('flap', { own: true }) });
  return [{ id: 'moves', label: 'Make it move', disabled: !free, submenu: items }];
}

export function cardMoveItems(at: Vec2): MenuItem[] {
  return [{ id: 'moves', label: 'Add something that moves', submenu: MECH_READY.map((k) => ({ id: `move-${k}`, label: MECH_NAMES[k], icon: k, hint: MECH_HINTS[k], action: () => void addMoving(k, { at, ignorePick: true }) })) }];
}
