/** One crease or one pucker, under Wrinkles: put it where you want it, set how hard the knock was, take it off again. */
import { useStore } from '../../state/store';
import { Button, Slider } from '../kit';
import { armPinch, pinchesOf, removeLastPinch, setPinchMuch, usePinchTool, type PinchTarget } from '../viewport/pinchTool';
import { pct, pctText } from './format';

export function PinchRow({ target }: { target: PinchTarget }) {
  const list = useStore((s) => pinchesOf(s.project, target)?.list);
  const armed = usePinchTool((s) => (s.armed?.target === target ? s.armed.kind : null));
  const last = list?.[list.length - 1];
  const what = last?.kind === 'pucker' ? 'pucker' : 'crease';
  return (
    <>
      <div className="pp-actions">
        <Button size="sm" aria-pressed={armed === 'crease'} title="One crease from edge to edge, where you want it: then drag a line" onClick={() => armPinch('crease', target)}>
          Add one crease
        </Button>
        <Button size="sm" aria-pressed={armed === 'pucker'} title="A bump where glue pulled the paper, or where it was poked: then click the spot" onClick={() => armPinch('pucker', target)}>
          Add one pucker
        </Button>
      </div>
      {armed && <p className="pp-desc">{armed === 'crease' ? 'Now drag a line where the crease goes. It runs on to both edges.' : 'Now click the spot.'} Esc cancels.</p>}
      {last && (
        <>
          <Slider
            label={what === 'crease' ? 'Crease depth' : 'Pucker height'}
            fx="wrinkles"
            value={last.much}
            min={0}
            max={1}
            step={0.01}
            ends={what === 'crease' ? ['Faint', 'Sharp'] : ['Low', 'High']}
            format={pct}
            valueText={pctText}
            hint={`To the right the ${what} is stronger${list!.length > 1 ? ' (the last one you made)' : ''}`}
            onChange={(v) => setPinchMuch(target, v)}
          />
          <div className="pp-actions">
            <Button size="sm" variant="plain" icon="trash" onClick={() => removeLastPinch(target)}>
              {list!.length > 1 ? `Remove the last ${what} (${list!.length} here)` : `Remove the ${what}`}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
