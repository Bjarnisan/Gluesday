/**
 * EXPERIMENT (little sibling): the child's small mind. Pure: it looks at the card and says what it wants to do next.
 * Wants: a favourite colour (purple, like its jumper), copies what you just made, takes what you have picked up, works on
 * something nice put in its corner, loves glitter, gets bored of the same thing, signs when it is proud.
 */
import type { ID, Layer, Project } from '../model/types';

export const FAVOURITE = '#8a3fc0';

export type Wish =
  | { kind: 'sun' | 'scrap' | 'glue' | 'glitter' | 'sign' }
  | { kind: 'nose'; on: ID }
  | { kind: 'copy' | 'take' | 'treat'; of: ID };

export interface Mind {
  seed: number;
  /** Your pieces it has already looked at. */
  seen: ID[];
  /** Pieces it made. */
  made: ID[];
  /** How often it did each thing; more than twice is boring. */
  did: Partial<Record<Wish['kind'], number>>;
  last: Wish['kind'] | null;
  signed: boolean;
}

export function newMind(p: Project, seed: number): Mind {
  return { seed, seen: p.layers.map((l) => l.id), made: [], did: {}, last: null, signed: false };
}

const isPiece = (l: Layer): boolean => l.kind === 'image' || l.kind === 'shape' || l.kind === 'text';
const times = (m: Mind, k: Wish['kind']): number => m.did[k] ?? 0;

/** Your pieces that are new since it last looked, oldest first. */
export function news(m: Mind, p: Project): Layer[] {
  const known = new Set([...m.seen, ...m.made]);
  return p.layers.filter((l) => !known.has(l.id) && isPiece(l) && l.visible);
}

/** Lower right of the card is its side of the table. */
export function inItsCorner(p: Project, l: Layer): boolean {
  return l.transform.x > p.canvas.widthPx * 0.68 && l.transform.y > p.canvas.heightPx * 0.72;
}

export function decide(m: Mind, p: Project, selection: readonly ID[]): Wish | null {
  if (m.signed) return null;
  const fresh = news(m, p);
  const newest = fresh[fresh.length - 1];
  if (newest) {
    if (inItsCorner(p, newest)) return { kind: 'treat', of: newest.id };
    if (times(m, 'copy') < 2) return { kind: 'copy', of: newest.id };
  }
  const held = p.layers.find((l) => selection.includes(l.id) && isPiece(l) && !m.made.includes(l.id) && !l.locked);
  if (held && times(m, 'take') < 1) return { kind: 'take', of: held.id };

  if (m.made.length >= 6) return { kind: 'sign' };
  const photo = p.layers.find((l) => l.kind === 'image');
  const agenda: Wish[] = [
    { kind: 'sun' },
    ...(photo ? [{ kind: 'nose', on: photo.id } as Wish] : []),
    { kind: 'scrap' },
    { kind: 'glue' },
    { kind: 'glitter' },
  ];
  // never the thing it has just done; the least done first (the order of the agenda breaks ties)
  const next = agenda.filter((w) => times(m, w.kind) < 2 && w.kind !== m.last).sort((a, b) => times(m, a.kind) - times(m, b.kind))[0];
  // glitter goes on glue: straight after the glue puddle there is nothing it would rather do
  if (m.last === 'glue' && times(m, 'glitter') < 2) return { kind: 'glitter' };
  return next ?? { kind: 'sign' };
}

/** Writes down what it did. */
export function remember(m: Mind, w: Wish, p: Project, madeNow: ID[]): Mind {
  const seen = w.kind === 'copy' || w.kind === 'treat' ? [...m.seen, w.of] : m.seen;
  return { ...m, seen, made: [...m.made, ...madeNow].filter((id) => p.layers.some((l) => l.id === id)), did: { ...m.did, [w.kind]: times(m, w.kind) + 1 }, last: w.kind, signed: m.signed || w.kind === 'sign' };
}
