/**
 * Beside the page strip, in the 3D paper mode only: Closed, Open, Standing. And, while the card is looked at, its outer
 * edge to take hold of.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRenderMode } from '../../../state/renderMode';
import { edgeAt, holdable, holdEdge, leaveCardView,onCardMove, seenNow, showCard, thetaNow, useCardView, type CardPose } from './cardView';
import { eyeProjector } from './project';
import './card3d.css';

const POSES: { id: CardPose; label: string; title: string }[] = [
  { id: 'closed', label: 'Closed', title: 'See the card folded shut' },
  { id: 'open', label: 'Open', title: 'See the card lying open; drag its outer edge to swing it' },
  { id: 'standing', label: 'Standing', title: 'See the card stood up; drag its outer edge to draw it together or apart' },
];

export function CardViewControl() {
  const offered = useRenderMode((s) => s.status.mode === 'three' && s.status.canOrbit);
  const pose = useCardView((s) => s.pose);
  const anchor = useRef<HTMLDivElement>(null);
  // the strip goes away with the fold: so does the view
  useEffect(() => () => leaveCardView(), []);
  useEffect(() => {
    if (!pose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) leaveCardView();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pose]);
  if (!offered) return null;
  const host = anchor.current?.closest('.page-strip')?.parentElement;
  return (
    <div ref={anchor} className="card3d" role="group" aria-label="Look at the folded card" data-level-chrome="">
      {POSES.map((p) => (
        <button key={p.id} type="button" aria-pressed={pose === p.id} title={p.title} onClick={() => void showCard(p.id)}>
          {p.label}
        </button>
      ))}
      {pose && host ? createPortal(<EdgeGrip />, host) : null}
    </div>
  );
}

/** A line along the free edge of the front, wide enough to take hold of. */
function EdgeGrip() {
  const ref = useRef<SVGSVGElement>(null);
  const [points, setPoints] = useState('');
  const held = useRef(false);
  const orbit = useRenderMode((s) => s.orbit);

  const project = () => {
    const seen = seenNow();
    const box = ref.current?.getBoundingClientRect();
    const o = useRenderMode.getState().orbit;
    return seen && box && o ? { at: eyeProjector({ ...seen, orbit: o, viewW: box.width, viewH: box.height }), box, seen } : null;
  };
  useEffect(() => {
    const draw = () => {
      const p = holdable() ? project() : null;
      setPoints(p ? p.seen.edge.map((q) => p.at(q).map((n) => n.toFixed(1)).join()).join(' ') : '');
    };
    draw();
    // (the first picture of a new view is drawn a frame later)
    const late = setTimeout(draw, 250);
    const off = onCardMove(draw);
    return () => {
      clearTimeout(late);
      off();
    };
  }, [orbit]);

  /** The angle that brings the middle of the edge nearest the pointer, not far from where it is. */
  const angleUnder = (x: number, y: number): number | null => {
    const p = project();
    if (!p) return null;
    const now = thetaNow();
    let best = now, near = Infinity;
    for (let i = 0; i <= 64; i++) {
      const theta = (Math.PI * i) / 64;
      if (Math.abs(theta - now) > 0.9) continue;
      const edge = edgeAt(theta);
      if (!edge) return null;
      const [sx, sy] = p.at(edge[edge.length >> 1]);
      const d = Math.hypot(sx - (x - p.box.left), sy - (y - p.box.top));
      if (d < near) {
        near = d;
        best = theta;
      }
    }
    return best;
  };
  const end = () => {
    if (!held.current) return;
    held.current = false;
    holdEdge(null);
  };

  return (
    <svg ref={ref} className="card3d-grip" aria-hidden="true">
      <polyline
        points={points}
        data-testid="card-edge"
        onPointerDown={(e) => {
          e.stopPropagation();
          held.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          holdEdge(thetaNow());
        }}
        onPointerMove={(e) => {
          if (!held.current) return;
          e.stopPropagation();
          const theta = angleUnder(e.clientX, e.clientY);
          if (theta !== null) holdEdge(theta);
        }}
        onPointerUp={end}
        onPointerCancel={end}
      />
    </svg>
  );
}
