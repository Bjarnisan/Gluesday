/** The card's shapes as small pictures, in the card's own proportions, the most used first (CUT-190). A radio group: arrows, Home, End. */
import { useMemo, useRef } from 'react';
import { stampEdge } from '../../cut/cardOutline';
import { CARD_SHAPE_KINDS, CARD_SHAPE_NAMES, CARD_SHAPE_VERSION, STAMP_HOLE_USUAL, drawnShape, type CardShape } from '../../model/cardShapes';
import { Rng } from '../../util/random';
import type { ShapeChoice } from './ops';
import './cardShape.css';

export const SHAPE_CHOICES: readonly ShapeChoice[] = ['rect', ...CARD_SHAPE_KINDS, 'own'];
/** Until somebody has drawn one: a blob that is clearly nobody's shape. */
const SOMEONES: CardShape = { v: CARD_SHAPE_VERSION, kind: 'own', aspect: 0.92, ring: [[0.1, 0.32], [0.24, 0.06], [0.5, 0.12], [0.74, 0], [0.97, 0.24], [0.88, 0.5], [1, 0.8], [0.7, 1], [0.44, 0.86], [0.14, 0.96], [0, 0.66]] };

const SIZE = 30;

/** The outline of a shape on a card of w x h (any unit), as an SVG path in a box of `size`. */
export function shapePath(kind: ShapeChoice, w: number, h: number, own?: CardShape, size = SIZE): string {
  const k = size / Math.max(w, h), W = w * k, H = h * k, x0 = (size - W) / 2, y0 = (size - H) / 2;
  // (as if the card were 22 mm: then the punched holes are few enough to be seen)
  const mm = Math.min(W, H) / 22;
  const drawn = drawnShape(kind === 'own' ? own ?? SOMEONES : { v: CARD_SHAPE_VERSION, kind: kind === 'rect' ? 'stamp' : kind }, W, H, kind === 'rounded' ? mm * 3 : mm * 5);
  const rings = kind === 'stamp' ? [stampEdge(W, H, mm, 1, new Rng(1), undefined, STAMP_HOLE_USUAL)] : drawn.rings;
  const n = (v: number) => Math.round(v * 100) / 100;
  const paths = rings.map((r) => `M${r.map(([x, y]) => `${n(x + x0)} ${n(y + y0)}`).join('L')}Z`);
  for (const { x, y, r } of drawn.punched) paths.push(`M${n(x + x0 - r)} ${n(y + y0)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`);
  return paths.join('');
}

export function ShapePictures(props: { value: ShapeChoice; own?: CardShape; w: number; h: number; onPick: (k: ShapeChoice) => void }) {
  const { value, own, w, h } = props;
  const group = useRef<HTMLDivElement>(null);
  const paths = useMemo(() => SHAPE_CHOICES.map((k) => shapePath(k, w, h, own)), [w, h, own]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const at = SHAPE_CHOICES.indexOf(value), n = SHAPE_CHOICES.length;
    const to = { ArrowRight: (at + 1) % n, ArrowDown: (at + 1) % n, ArrowLeft: (at - 1 + n) % n, ArrowUp: (at - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    props.onPick(SHAPE_CHOICES[to]);
    group.current?.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
  };
  return (
    <div ref={group} className="cs-grid" role="radiogroup" aria-label="Card shape" onKeyDown={onKey}>
      {SHAPE_CHOICES.map((k, i) => (
        <button key={k} type="button" role="radio" aria-checked={k === value} aria-label={CARD_SHAPE_NAMES[k]} title={CARD_SHAPE_NAMES[k]} tabIndex={k === value ? 0 : -1} className={`cs-shape ${k === value ? 'is-active' : ''}`} onClick={() => props.onPick(k)}>
          <svg viewBox={`-2 -2 ${SIZE + 4} ${SIZE + 4}`} width={SIZE + 4} height={SIZE + 4} aria-hidden>
            <path d={paths[i]} fillRule="evenodd" className={k === 'own' && !own ? 'is-line' : ''} />
          </svg>
        </button>
      ))}
    </div>
  );
}

export const shapeName = (k: ShapeChoice): string => CARD_SHAPE_NAMES[k];
