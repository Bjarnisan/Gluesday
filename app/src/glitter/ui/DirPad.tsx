/**
 * The blow direction pad (owner answer glitter-blow-direction): eight 44 px buttons round a centre that says the picked
 * direction in words. It is one radio group: Tab reaches the picked button, the arrow keys go round the ring (right and
 * down clockwise, left and up back), Home picks Up. Picking only sets the direction; the Blow button blows.
 */
import { BLOW_DIRS, type BlowDir } from '../model';
import { GLITTER_TEXT } from '../text';
import './glitter.css';

/** Grid cell (row, column; 0..2) of each direction in the pad, by index in BLOW_DIRS. */
const CELL: readonly [number, number][] = [
  [0, 1], // up
  [0, 2], // up right
  [1, 2], // right
  [2, 2], // down right
  [2, 1], // down
  [2, 0], // down left
  [1, 0], // left
  [0, 0], // up left
];

export function DirPad(props: { value: BlowDir; onChange: (d: BlowDir) => void; ariaLabel?: string }) {
  const picked = Math.max(0, BLOW_DIRS.indexOf(props.value));
  const T = GLITTER_TEXT;
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const n = BLOW_DIRS.length;
    let to = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') to = (picked + 1) % n;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') to = (picked + n - 1) % n;
    else if (e.key === 'Home') to = 0;
    if (to < 0) return;
    e.preventDefault();
    e.stopPropagation();
    props.onChange(BLOW_DIRS[to]);
    (e.currentTarget.querySelector(`[data-dir="${BLOW_DIRS[to]}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <div className="gl-dirpad" role="radiogroup" aria-label={props.ariaLabel ?? T.dir} title={T.dirHint} onKeyDown={onKeyDown}>
      {BLOW_DIRS.map((d, i) => (
        <button
          key={d}
          type="button"
          role="radio"
          aria-checked={i === picked}
          aria-label={T.dirs[i].label}
          title={`${T.dirs[i].label}: blow ${T.dirs[i].where}`}
          data-dir={d}
          tabIndex={i === picked ? 0 : -1}
          className={`gl-dir ${i === picked ? 'is-active' : ''}`}
          style={{ gridRow: CELL[i][0] + 1, gridColumn: CELL[i][1] + 1 }}
          onClick={() => props.onChange(d)}
        >
          <span aria-hidden="true">{T.dirs[i].arrow}</span>
        </button>
      ))}
      <div className="gl-dir-name" style={{ gridRow: 2, gridColumn: 2 }} aria-hidden="true">
        {T.dirs[picked].label}
      </div>
    </div>
  );
}
