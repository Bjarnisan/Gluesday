/**
 * The door to fire, small enough to ship with the app: is a match in the hand, and the two menu actions. Everything
 * else (simulation, live view, the match itself) is loaded when one of them is used.
 */
import { create } from 'zustand';
import { useStore } from '../state/store';

export const BURN_TEXT = {
  match: 'Hold a match',
  matchHint: 'Strike a match and burn your own card a little. Undo puts it back.',
  edges: 'Burn the edges',
  edgesHint: 'The old treasure map look, in one go. Undo puts it back.',
} as const;

export const useBurn = create<{ on: boolean }>(() => ({ on: false }));

export function holdMatch(): void {
  const s = useStore.getState();
  s.setUi({ tool: 'select' });
  s.select([]);
  useBurn.setState({ on: true });
}

export const putAwayMatch = (): void => useBurn.setState({ on: false });

export async function burnEdges(): Promise<void> {
  const { burnTheEdges } = await import('./actions');
  await burnTheEdges();
}
