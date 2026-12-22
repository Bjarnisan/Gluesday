/**
 * What a fire has stopped, in words. The screen, the cut-out kit and "A card they can move" all read the card with
 * resolveMechanisms, which leaves out what is burnt: this only says which that was, and why.
 */
import type { Project } from '../model/types';
import { resolveMechanisms, type Geo, type Mech } from './resolve';

const STOPPED: Record<Mech['kind'], string> = {
  flap: 'The door’s fold is burnt, so it no longer opens.',
  pullup: 'The pocket is burnt, so the strip no longer slides.',
  wheel: 'The wheel’s pin is burnt out, so it no longer turns.',
  jack: 'The jumping jack’s pins are burnt out, so it no longer moves.',
};
const LIMBS = [
  ['armL', 'left arm'],
  ['armR', 'right arm'],
  ['legL', 'left leg'],
  ['legR', 'right leg'],
] as const;

/** (what stops is found from the layers' own places and the burn: no built pieces are needed) */
const NO_PIECES: Geo = { rings: () => null };

export interface Stopped {
  /** '' when everything that moved still does */
  words: string;
  /** the mechanisms that no longer work at all */
  ids: string[];
}

export function stoppedBy(before: Project, after: Project): Stopped {
  const now = resolveMechanisms(after, NO_PIECES).mechs;
  const words: string[] = [];
  const ids: string[] = [];
  for (const m of resolveMechanisms(before, NO_PIECES).mechs) {
    const n = now.find((q) => q.id === m.id);
    if (!n) {
      words.push(STOPPED[m.kind]);
      ids.push(m.id);
    } else if (m.kind === 'jack') for (const [part, name] of LIMBS) if (m.parts.has(part) && !n.parts.has(part)) words.push(`The ${name}’s pin is burnt out, so it no longer moves.`);
  }
  return { words: words.join(' '), ids };
}
