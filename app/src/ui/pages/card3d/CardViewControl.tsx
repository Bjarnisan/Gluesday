/**
 * Beside the page strip, in the 3D paper mode only: Closed, Open, Standing. And, while the card is looked at, its outer
 * edge to take hold of.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRenderMode } from '../../../state/renderMode';
import type { HandsOver } from '../../../hands/over';
import { useHands } from '../../../hands/settings';
import { whose } from '../../../hands/who';
import { wrist } from './motion';
import { cardHands, edgeAt, holdable, holdEdge, insideEdge, leaveCardView, onCardMove, seenNow, showCard, swung, thetaNow, useCardView, type CardPose } from './cardView';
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
  useEffect(() => (void cardHands.ready(), useHands.subscribe(() => void cardHands.ready())), []);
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
      {pose && host ? createPortal(<><EdgeGrip /><EdgeHand /></>, host) : null}
    </div>
  );
}

/** Where along the free edge the hand holds it: near its lower end, or on a card with the fold at the top near the end on the side of the hand. */
const LOW = 0.2;
/** How far in from the edge the finger tips lie on the front, mm of the card; the thumb is under it there. */
const ON_MM = 17;

/**
 * View > Show hands: the hand that swings the front holds its free edge, the fingers on it and the thumb under it, and keeps hold
 * all the way round: low, so that the arm does not lie over the picture.
 */
function EdgeHand() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    let hands: HandsOver | null = null;
    const place = () => {
      const seen = seenNow(), orbit = useRenderMode.getState().orbit;
      if (!seen || !orbit || !el.clientWidth) return null;
      const at = eyeProjector({ ...seen, orbit, viewW: el.clientWidth, viewH: el.clientHeight }), n = seen.edge.length;
      const [p, q] = [seen.edge[0], seen.edge[n - 1]], [a, b] = [at(p), at(q)], who = whose(), top = who.project.opening?.fold === 'top';
      const i = Math.round((n - 1) * (top && !who.left ? 1 - LOW : LOW)), rim = at(seen.edge[i]);
      const on = insideEdge(ON_MM), deep = insideEdge(), mid = on ? at(on[i]) : rim;
      // (the front itself, as far as it is seen: from the edge nearly to the fold)
      const paper = deep ? [...seen.edge.map(at), ...deep.map(at).reverse()] : null;
      return { mid, in: [mid[0] - rim[0], mid[1] - rim[1]] as const, paper, turn: wrist(thetaNow(), who.left ? -1 : 1, top), scale: Math.hypot(b[0] - a[0], b[1] - a[1]) / (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1) };
    };
    const wake = () => {
      const m = cardHands(), by = swung();
      if (!m || (!by && !hands)) return;
      hands ??= new m.HandsOver(el, whose(), (w, h, dpr) => ({ w, h, dpr, mm: (place()?.scale ?? 1) * dpr }), (_, dpr) => {
        const now = swung(), p = now && place();
        return { lead: p ? { at: [p.mid[0] * dpr, p.mid[1] * dpr], into: [p.in[0], p.in[1]], paper: p.paper ? [p.paper.map(([u, v]): [number, number] => [u * dpr, v * dpr])] : undefined, turn: p.turn, aimed: now === 'aimed' } : null };
      });
      hands.wake();
    };
    wake();
    const off = onCardMove(wake);
    return () => (off(), hands?.stop());
  }, []);
  return <canvas ref={ref} className="card3d-hand" aria-hidden="true" data-testid="card-hand" />;
}

/** How far one press of an arrow key turns the edge, radians. */
const KEY_STEP = 0.15;

/** A line along the free edge of the front, wide enough to take hold of. */
function EdgeGrip() {
  const ref = useRef<SVGSVGElement>(null);
  const [points, setPoints] = useState('');
  const held = useRef(false);
  // (shown while held: a finger does not hover, and the grip is unseen at rest)
  const [holding, setHolding] = useState(false);
  const keyAt = useRef<number | null>(null);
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
    keyAt.current = null;
    setHolding(false);
    holdEdge(null);
  };
  /** The arrow keys turn the edge a step at a time; letting go of the key lets go of the edge. */
  const step = (key: string): number => (key === 'ArrowRight' || key === 'ArrowUp' ? 1 : key === 'ArrowLeft' || key === 'ArrowDown' ? -1 : 0);

  return (
    <svg ref={ref} className="card3d-grip">
      <polyline
        points={points}
        data-testid="card-edge"
        className={holding ? 'held' : undefined}
        tabIndex={points ? 0 : -1}
        role="slider"
        aria-label="The edge of the card: turn it with the arrow keys"
        aria-valuemin={0}
        aria-valuemax={180}
        aria-valuenow={Math.round((thetaNow() * 180) / Math.PI)}
        onKeyDown={(e) => {
          const d = step(e.key);
          if (!d) return;
          e.preventDefault();
          e.stopPropagation();
          held.current = true;
          // (from where the last press aimed: the swing lags behind, and held keys must add up)
          keyAt.current = Math.min(Math.PI, Math.max(0, (keyAt.current ?? thetaNow()) + d * KEY_STEP));
          holdEdge(keyAt.current);
        }}
        onKeyUp={(e) => {
          if (!step(e.key)) return;
          e.stopPropagation();
          end();
        }}
        onBlur={end}
        onPointerDown={(e) => {
          e.stopPropagation();
          held.current = true;
          setHolding(true);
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
