/** Style tab, "The card": its shape, and what happens to pieces that reach over its edge. */
import { useState } from 'react';
import { FOOTED, STAMP_HOLE_USUAL } from '../../model/cardShapes';
import type { Project } from '../../model/types';

import { useStore } from '../../state/store';
import { Button, Select, Slider, Toggle } from '../kit';
import { Setting } from '../level/Setting';
import { anyCrosses, drawCardShape, outlineOf, setCardShape, setFlatFoot, setOverEdge, setStampHole, shapeFromPiece, type ShapeChoice } from './ops';
import { EdgeLine } from './EdgeLine';
import { ShapePictures, shapeName } from './ShapePictures';
import { notShown, OVER_EDGE } from './words';

/** Where the slider stands on a card from before the choice (its holes: about this size). */
const OLD_HOLE = 0.28;

export function CardShapeRow(props: { project: Project }) {
  const { project } = props;
  const { shape } = project.background, { widthPx: w, heightPx: h } = project.canvas;
  const picked = useStore((s) => (s.selection.length === 1 ? s.selection[0] : null));

  // ("My own shape" was clicked, and nothing has come of it yet: for this card with this shape only)
  const [asked, setAsked] = useState<{ card: string; shape: typeof shape } | null>(null);
  const value: ShapeChoice = asked && asked.card === project.id && asked.shape === shape ? 'own' : shape?.kind ?? 'rect';
  const piece = value === 'own' && picked ? project.layers.find((l) => l.id === picked) : undefined;
  const usable = piece && outlineOf(piece) ? piece : undefined;
  const note = notShown(project);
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
        {shape?.kind === 'stamp' && (
          <Slider label="Hole size" fx="size" min={0} max={1} step={0.02} value={shape.hole ?? OLD_HOLE} defaultValue={STAMP_HOLE_USUAL} ends={['Fine', 'Coarse']} onChange={setStampHole} />
        )}
        {project.opening && shape && FOOTED.includes(shape.kind) && (
          <Toggle label="Flat at the bottom, so it can stand" checked={!!shape.foot} onChange={setFlatFoot} />
        )}
        {note && <p className="pp-desc">{note}</p>}
        <EdgeLine project={project} />
      </Setting>
      <Setting level="more" changed={project.background.overEdge !== 'out'} keepWhen={anyCrosses(project)}>
        <Select label="Pieces over the edge" value={project.background.overEdge === 'out' ? 'out' : 'cut'} options={OVER_EDGE} onChange={setOverEdge} hint="For every piece on the card. A single piece can differ: click it, then look under Position" />
      </Setting>
    </>
  );
}
