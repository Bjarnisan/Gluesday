/** Style tab, "The card": its shape, and what happens to pieces that reach over its edge. */
import { useState } from 'react';
import type { Project } from '../../model/types';
import { useRenderMode } from '../../state/renderMode';
import { useStore } from '../../state/store';
import { Button, Select } from '../kit';
import { Setting } from '../level/Setting';
import { anyCrosses, drawCardShape, outlineOf, setCardShape, setOverEdge, shapeFromPiece, type ShapeChoice } from './ops';
import { ShapePictures, shapeName } from './ShapePictures';
import { notShown, OVER_EDGE } from './words';

export function CardShapeRow(props: { project: Project }) {
  const { project } = props;
  const { shape } = project.background, { widthPx: w, heightPx: h } = project.canvas;
  const picked = useStore((s) => (s.selection.length === 1 ? s.selection[0] : null));
  const mode = useRenderMode((s) => s.status.mode);
  // ("My own shape" was clicked, and nothing has come of it yet: for this card with this shape only)
  const [asked, setAsked] = useState<{ card: string; shape: typeof shape } | null>(null);
  const value: ShapeChoice = asked && asked.card === project.id && asked.shape === shape ? 'own' : shape?.kind ?? 'rect';
  const piece = value === 'own' && picked ? project.layers.find((l) => l.id === picked) : undefined;
  const usable = piece && outlineOf(piece) ? piece : undefined;
  const note = notShown(project, mode);
  return (
    <>
      <Setting level="simple">
        <div className="pp-sub">
          Card shape: <span className="cs-name">{shapeName(value)}</span>
        </div>
        <ShapePictures
          value={value}
          own={shape?.kind === 'own' ? shape : undefined}
          w={w}
          h={h}
          onPick={(k) => {
            setAsked(k === 'own' ? { card: project.id, shape } : null);
            if (k !== 'own') setCardShape(k);
          }}
        />
        {value === 'own' && (
          <div className="cs-own">
            <Button size="sm" icon="scissors" onClick={drawCardShape} title="Draw a loop on the card: that is its new outline">
              Draw it
            </Button>
            <Button size="sm" disabled={!usable} onClick={() => usable && shapeFromPiece(usable.id)} title={usable ? 'The card is cut out like this piece, as large as fits' : 'Click a picture or a paper shape on the card first'}>
              {usable ? `Same as “${usable.name.length > 16 ? `${usable.name.slice(0, 15)}…` : usable.name}”` : 'Same as a piece: click one'}
            </Button>
          </div>
        )}
        {note && <p className="pp-desc">{note}</p>}
      </Setting>
      <Setting level="more" changed={project.background.overEdge === 'out'} keepWhen={anyCrosses(project)}>
        <Select label="Pieces over the edge" value={project.background.overEdge ?? 'cut'} options={OVER_EDGE} onChange={setOverEdge} hint="For every piece on the card. A single piece can differ: click it, then look under Position" />
      </Setting>
    </>
  );
}
