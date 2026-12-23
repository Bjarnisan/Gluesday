/**
 * The child's small mind. Pure: it looks at the card and says what it would like to do on this visit (one or two small things).
 * It has a favourite colour (purple, like its jumper), copies what you made, borrows one of your pieces and gives it back,
 * loves glitter, does not do the same thing twice running, and signs when it is proud. After signing it leaves the card alone.
 */
import { groupIndex } from '../model/groups';
import type { ID, Layer, Project } from '../model/types';
import { PAPER } from '../model/paperColours';

export const FAVOURITE = PAPER.violet;

/** Proud enough to sign once it has put this many pieces on your card. */
export const PROUD_AT = 5;

export type Wish = { kind: 'sun' | 'heart' | 'scrap' | 'glitter' | 'sign' } | { kind: 'copy' | 'take' | 'treat'; of: ID };

export interface Mind {
  /** Your pieces it has already looked at. */
  seen: ID[];
  /** How often it did each thing. */
  did: Partial<Record<Wish['kind'], number>>;
  last: Wish['kind'] | null;
  visits: number;
}

export function newMind(p: Project): Mind {
  return { seen: p.layers.map((l) => l.id), did: {}, last: null, visits: 0 };
}

const isPiece = (l: Layer): boolean => l.kind === 'image' || l.kind === 'shape' || l.kind === 'text';
const times = (m: Mind, k: Wish['kind']): number => m.did[k] ?? 0;

/** A piece of yours it could copy: coloured paper shapes and letters (never a photo, never a drawing). */
const copyable = (l: Layer): boolean => l.sibling !== 1 && ((l.kind === 'shape' && l.fill.kind === 'color') || (l.kind === 'text' && !l.written));

/** A small coloured piece of yours it may pick up, show and put back. */
export function borrowable(p: Project, selection: readonly ID[]): Layer[] {
  const card = p.canvas.widthPx * p.canvas.heightPx;
  const groups = groupIndex(p);
  return p.layers.filter((l) => l.kind === 'shape' && l.sibling !== 1 && groups.visible(l) && !groups.locked(l) && !selection.includes(l.id) && l.fill.kind === 'color' && l.width * l.height * l.transform.scale ** 2 < card * 0.12);
}

export function decide(m: Mind, p: Project, selection: readonly ID[], rnd: () => number): Wish[] {
  if (times(m, 'sign')) return [];
  const theirs = p.layers.filter((l) => l.sibling === 1).length;
  if (theirs >= PROUD_AT) return [{ kind: 'sign' }];
  const out: Wish[] = [];
  const groups = groupIndex(p);
  const canCopy = (l: Layer): boolean => groups.visible(l) && copyable(l);
  const fresh = p.layers.filter((l) => !m.seen.includes(l.id) && isPiece(l) && canCopy(l));
  const newest = fresh[fresh.length - 1] ?? (m.visits ? [...p.layers].reverse().find(canCopy) : undefined);
  if (newest && times(m, 'copy') < 2 && m.last !== 'copy') out.push({ kind: 'copy', of: newest.id });
  else if (newest && !times(m, 'treat') && m.visits) out.push({ kind: 'treat', of: newest.id });
  const loot = borrowable(p, selection);
  if (m.visits >= 1 && !times(m, 'take') && loot.length) out.push({ kind: 'take', of: loot[loot.length - 1].id });
  const agenda: Wish['kind'][] = ['sun', 'glitter', 'heart', 'scrap'];
  const next = agenda.filter((k) => times(m, k) < (k === 'sun' ? 1 : 2) && k !== m.last).sort((a, b) => times(m, a) - times(m, b))[0];
  if (next) out.push({ kind: next } as Wish);
  // one thing on the very first visit, at most two afterwards; glitter (glue and pour) is a visit's worth by itself
  const max = m.visits === 0 || out[0]?.kind === 'glitter' || rnd() < 0.4 ? 1 : 2;
  return out.slice(0, max);
}

/** Writes down what it did. */
export function remember(m: Mind, w: Wish): Mind {
  const seen = w.kind === 'copy' || w.kind === 'treat' ? [...m.seen, w.of] : m.seen;
  return { ...m, seen, did: { ...m.did, [w.kind]: times(m, w.kind) + 1 }, last: w.kind };
}
