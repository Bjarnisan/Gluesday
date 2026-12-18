/** The shared, remembered "Real photos only" switch of the References tab and the full-screen library. */
import { Toggle } from '../kit';
import { useRefFilter } from './library';
import './references.css';

/** Disabled (and unchecked) while the backend sends no real/rendered labels. */
export function RealOnlyToggle(props: { labelled: boolean; count?: { real: number; total: number } }) {
  const realOnly = useRefFilter((s) => s.realOnly);
  const set = useRefFilter((s) => s.setRealOnly);
  const label = props.count && props.labelled ? `Real photos only (${props.count.real} of ${props.count.total})` : 'Real photos only';
  return (
    <span className="rf-realonly">
      <Toggle
        label={label}
        checked={realOnly && props.labelled}
        disabled={!props.labelled}
        onChange={set}
        hint={
          props.labelled
            ? 'Show only real photographs and scans: hides photo composites, renders, digital illustrations, AI images and screenshots'
            : 'The running backend does not label pictures as real or rendered yet: restart it (start.bat) to get the badges'
        }
      />
    </span>
  );
}
