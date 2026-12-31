/**
 * Whom a control of the properties edits, asked at the moment it is used. A section that looks the same for the piece picked now as for the
 * one before is not drawn anew (PropertiesPanel.tsx), so what its controls do must not have the old piece's id in it: they ask here. The
 * answer changes in the very step in which the panel shows the other piece, never before: what is still typed or let go for the piece in
 * sight goes to that piece.
 *
 * Several pieces, or a section drawn by itself: the pieces it was given.
 */
import { createContext, useContext } from 'react';
import type { ID, Layer } from '../../model/types';

/** The one piece the panel shows (an object of the panel's own, always the same; the panel writes the id into it). */
export const WhoContext = createContext<{ id: ID } | null>(null);

export function useWho(layers: readonly Layer[]): () => ID[] {
  const one = useContext(WhoContext);
  return () => (one && layers.length === 1 ? [one.id] : layers.map((l) => l.id));
}
