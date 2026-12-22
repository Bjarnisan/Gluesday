/**
 * The tag that makes ordinary pieces a mechanism (model/types MoveTag). Pure and small: this is the only mechanism code the
 * everyday program always loads.
 */
import type { ID, Layer, MechKind, MoveTag, Vec2 } from '../model/types';

export const MECH_KINDS: readonly MechKind[] = ['flap', 'pullup', 'jack', 'wheel'];
export const MECH_NAMES: Record<MechKind, string> = { flap: 'Door', pullup: 'Pull-up', jack: 'Jumping jack', wheel: 'Wheel' };

export const MECH_PARTS: Record<MechKind, readonly string[]> = {
  flap: ['door'],
  pullup: ['slider', 'pocket'],
  jack: ['body', 'armL', 'armR', 'legL', 'legR', 'string', 'pin'],
  wheel: ['disc', 'cover', 'pin'],
};

/** The part that says where the whole thing is: without it the mechanism is gone and the rest are ordinary pieces. */
export const MAIN_PART: Record<MechKind, string> = { flap: 'door', pullup: 'pocket', jack: 'body', wheel: 'disc' };

/** The parts a piece can be stuck to, with their names ('still' = the card itself). */
export const PART_NAMES: Record<string, string> = {
  still: 'The card',
  door: 'The door',
  slider: 'The pull-up strip',
  pocket: 'The pocket',
  body: 'The body',
  armL: 'Left arm',
  armR: 'Right arm',
  legL: 'Left leg',
  legR: 'Right leg',
  disc: 'The wheel',
  cover: 'The cover',
};

/** Parts that stay where they are when the thing is used. */
export const STILL_PARTS: readonly string[] = ['still', 'pocket', 'body', 'cover', 'pin'];

const SIDES = ['left', 'right', 'top', 'bottom'] as const;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6;

/** A tag from a file, or null when it is not one we know. */
export function normalizeMoveTag(raw: unknown): MoveTag | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const kind = r.kind as MechKind;
  if (r.v !== 1 || typeof r.id !== 'string' || !/^[\w-]{1,64}$/.test(r.id) || !MECH_KINDS.includes(kind)) return null;
  const part = r.part as string;
  const on = r.on === true;
  if (!MECH_PARTS[kind].includes(part) && !(on && part === 'still')) return null;
  const out: MoveTag = { v: 1, id: r.id, kind, part };
  if (on) out.on = true;
  if (SIDES.includes(r.side as never)) out.side = r.side as MoveTag['side'];
  if (Array.isArray(r.box) && r.box.length === 4 && r.box.every(num) && r.box[2] > r.box[0] && r.box[3] > r.box[1]) out.box = [r.box[0], r.box[1], r.box[2], r.box[3]];
  if (Array.isArray(r.at) && r.at.length === 2 && r.at.every(num)) out.at = [r.at[0], r.at[1]] as Vec2;
  if (r.off === true) out.off = true;
  if (num(r.up) && r.up > 0) out.up = r.up;
  return out;
}

/** Did it only slide in its pocket (held up to work on, or put back)? It is not glued to the card, so it tears nothing. */
export const slid = (l: Pick<Layer, 'moves'>, n: Pick<Layer, 'moves'> | undefined): boolean => !!n && (l.moves?.up ?? 0) !== (n.moves?.up ?? 0);

/** The pins, eyes, string and tape of the mechanisms these pieces belong to: they go where the paper goes. */
export function fixings(layers: readonly Layer[], pieces: Iterable<ID>): Set<ID> {
  const ids = new Set(pieces);
  const mechs = new Set(layers.flatMap((l) => (l.moves && !l.moves.on && ids.has(l.id) ? [l.moves.id] : [])));
  return new Set(layers.filter((l) => (l.kind === 'craft' || l.kind === 'tape') && !!l.moves && mechs.has(l.moves.id)).map((l) => l.id));
}

export const hasMechanism = (layers: readonly Layer[]): boolean => layers.some((l) => l.moves !== undefined && !l.moves.on);

/**
 * Copies (duplicate, paste) are a mechanism of their own when its main part was copied too; a piece copied alone stays with the
 * mechanism it was stuck to. Changes the given copies, before they are on the card.
 */
export function ownMechanisms(copies: Layer[]): void {
  const fresh = new Map<ID, ID>();
  for (const l of copies) if (l.moves && !l.moves.on && l.moves.part === MAIN_PART[l.moves.kind]) fresh.set(l.moves.id, `m_${l.id}`);
  for (const l of copies) {
    if (!l.moves) continue;
    const id = fresh.get(l.moves.id);
    if (id) l.moves = { ...l.moves, id };
    // (an arm copied without its body is just an arm)
    else if (!l.moves.on) delete l.moves;
  }
}
