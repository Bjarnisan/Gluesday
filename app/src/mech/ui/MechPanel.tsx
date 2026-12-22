/** At the top of the panel of a piece that belongs to a mechanism, or lies on one: try it, open it to work on it, what would not work. */
import { useEffect, useState } from 'react';
import { engine } from '../../engine/Engine';
import type { Layer, MoveTag, Project } from '../../model/types';
import { Button, ChoiceChips, Panel } from '../../ui/kit';
import { mechanismOf, setHinge, setWorking, stickTo, stopMoving } from '../actions';
import { useMech } from '../state';
import { isOpen } from '../work';
import { PART_NAMES, STILL_PARTS } from '../tag';
import { OPEN_WORDS } from './words';
import './mech.css';

const SIDES: { value: NonNullable<MoveTag['side']>; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
];

export default function MechPanel({ project, layers }: { project: Project; layers: Layer[] }) {
  // (what lies on what is read from the cut pieces: again when one is cut)
  const [, again] = useState(0);
  useEffect(() => engine.builder.onBuilt(() => again((n) => n + 1)), []);
  const ids = layers.map((l) => l.id);
  const found = mechanismOf(project, ids);
  if (!found) return null;
  const { mech, part, own } = found;
  const open = isOpen(project, mech.id);
  const words = mech.kind === 'jack' ? null : OPEN_WORDS[mech.kind];
  const side = project.layers.find((l) => l.moves?.id === mech.id && l.moves.part === 'door' && !l.moves.on)?.moves?.side ?? 'left';
  const single = layers.length === 1 ? layers[0] : null;
  const places = [...mech.parts.keys()].filter((p) => p !== 'string');
  return (
    <div data-level-chrome="status" data-testid="mech-panel">
      <Panel tone="note" seed="pp-mech" title={mech.name}>
        <div className="mech-row">
          <Button variant="primary" disabled={open} title="It moves once by itself. Or drag the round handle on the card." onClick={() => useMech.getState().play(mech.id)}>
            Try it
          </Button>
          {words && (
            <Button title={words[2]} active={open} onClick={() => setWorking(mech, !open)}>
              {words[open ? 1 : 0]}
            </Button>
          )}
        </div>
        {mech.problems.map((s) => (
          <p key={s} className="mech-problem" role="note">
            {s}
          </p>
        ))}
        {single && !own && places.length > 0 && (
          <>
            <div className="pp-sub">This piece is stuck to</div>
            <ChoiceChips<string>
              ariaLabel="This piece is stuck to"
              value={STILL_PARTS.includes(part) ? 'still' : part}
              columns={places.length > 1 ? 3 : 2}
              options={['still', ...places].map((p) => ({ value: p, label: PART_NAMES[p] }))}
              onChange={(p) => stickTo([single.id], mech, p)}
            />
          </>
        )}
        {own && mech.kind === 'flap' && (
          <>
            <div className="pp-sub">It hangs on the</div>
            <ChoiceChips ariaLabel="It hangs on the" value={side} columns={4} options={SIDES} onChange={(v) => setHinge(mech, v)} />
          </>
        )}
        {own && (
          <Button size="sm" variant="plain" title="Keep the pieces, but as ordinary paper" onClick={() => stopMoving(mech)}>
            Make it stand still
          </Button>
        )}
      </Panel>
    </div>
  );
}
