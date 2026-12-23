/** Under the card's shapes: how many pieces its edge cuts off, or that a piece hangs beside it; and the button that brings them in. */
import { useEffect, useState } from 'react';
import type { Project } from '../../model/types';
import { Button } from '../kit';
import { useEngineStatus } from '../viewport/EngineStatus';
import { edgeNote, movePiecesInside, type EdgeNote } from './inside';

export function EdgeLine(props: { project: Project }) {
  const { project } = props, { layers, background, groups, canvas } = project, { building } = useEngineStatus();
  const [note, setNote] = useState<EdgeNote | null>(null);
  useEffect(() => {
    // (counted when the hand is still and all pieces are cut, not for every step of a drag)
    const t = window.setTimeout(() => setNote(building ? (n) => n : edgeNote(project)), 160);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers, background, groups, canvas, building]);
  if (!note) return null;
  return (
    <div className="cs-edge" role="status">
      <span>{note.text}</span>
      <Button size="sm" onClick={() => void movePiecesInside()} title="Brings them onto the card, the shortest way. Smaller only when there is no room">
        {note.button}
      </Button>
    </div>
  );
}
