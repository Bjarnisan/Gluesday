/**
 * The picture in the photo window, and framing it right there: drag to go round the card, scroll or pinch to come nearer, hold Shift (or the
 * right button, or two fingers) to move the card in the frame. The keys do the same. While a new picture is being traced, the last one is shown
 * leant the way the camera has gone: the card's corners are then where the finished photo will have them.
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import type { PixelImage } from '../../../engine/renderModes';
import { LIMITS, UNFRAMED, type Framing } from '../framing';
import type { RtCamera } from '../../scene';
import { cameraNow, chooseFraming, unframe, usePhoto } from '../job';
import { leant } from './warp';

export function Picture(props: { px: PixelImage; label: string; style?: CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = props.px.width;
    c.height = props.px.height;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(props.px.data), props.px.width, props.px.height), 0, 0);
  }, [props.px]);
  return <canvas ref={ref} role="img" aria-label={props.label} style={props.style} />;
}

/** What one step of a key does. */
const KEYS: Record<string, [keyof Framing, number]> = {
  ArrowLeft: ['turn', 5], ArrowRight: ['turn', -5], ArrowUp: ['high', -3], ArrowDown: ['high', 3], '+': ['near', 1.08], '=': ['near', 1.08], '-': ['near', 1 / 1.08], '[': ['roll', -1], ']': ['roll', 1],
};
const MOVE: Record<string, [number, number]> = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, 0.02], ArrowDown: [0, -0.02] };

/** `camera`: where the camera of the picture `px` was. `live`: it may be framed. */
export function Frame(props: { px: PixelImage; label: string; camera: RtCamera | null; live: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const framing = usePhoto((s) => s.framing);
  const { live } = props;

  // where the card is in the picture that is shown, and where it is for the camera as it is framed now
  const now = live && props.camera ? cameraNow() : null;
  const el = box.current;
  const lean = now && props.camera && el ? leant(props.camera, now.camera, now.top, el.clientWidth, el.clientHeight) : undefined;

  /** The pointers that are down, and the framing when the gesture began. */
  const held = useRef(new Map<number, { x: number; y: number }>());
  const from = useRef<{ framing: Framing; x: number; y: number; wide: number; move: boolean } | null>(null);
  const middle = (): { x: number; y: number; wide: number } => {
    const p = [...held.current.values()];
    return { x: p.reduce((a, q) => a + q.x, 0) / p.length, y: p.reduce((a, q) => a + q.y, 0) / p.length, wide: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
  };
  const begin = (move: boolean): void => {
    from.current = held.current.size ? { framing: usePhoto.getState().framing, ...middle(), move } : null;
  };

  // (a listener of our own: React's cannot stop the window from scrolling)
  useEffect(() => {
    const el = box.current;
    if (!el || !live) return;
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      const f = usePhoto.getState().framing;
      chooseFraming({ ...f, near: f.near * Math.exp(-Math.max(-300, Math.min(300, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0012) });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [live]);

  return (
    <div
      ref={box}
      className={`photo-frame ${live ? 'is-live' : ''}`}
      tabIndex={live ? 0 : undefined}
      role={live ? 'group' : undefined}
      aria-label={live ? 'Framing: arrow keys go round the card and higher or lower, plus and minus come nearer or further, Shift and arrows move the card, Home goes back' : undefined}
      data-framed={framing === UNFRAMED ? undefined : ''}
      onContextMenu={live ? (e) => e.preventDefault() : undefined}
      onPointerDown={(e) => {
        if (!live) return;
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        held.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        begin(e.shiftKey || e.button === 1 || e.button === 2);
      }}
      onPointerMove={(e) => {
        const s = from.current;
        if (!s || !held.current.has(e.pointerId)) return;
        held.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const m = middle(), dx = m.x - s.x, dy = m.y - s.y, w = e.currentTarget.clientWidth || 1, h = e.currentTarget.clientHeight || 1, f = s.framing;
        if (held.current.size > 1) chooseFraming({ ...f, near: f.near * (s.wide > 8 ? m.wide / s.wide : 1), x: f.x + dx / w, y: f.y - dy / h });
        else if (s.move || e.shiftKey) chooseFraming({ ...f, x: f.x + dx / w, y: f.y - dy / h });
        // (the card follows the hand: dragged right, one goes round to the left of it; dragged down, one looks more from above)
        else chooseFraming({ ...f, turn: f.turn - (dx / w) * 110, high: f.high + (dy / h) * 80 });
      }}
      onPointerUp={(e) => {
        held.current.delete(e.pointerId);
        begin(false);
      }}
      onPointerCancel={(e) => {
        held.current.delete(e.pointerId);
        begin(false);
      }}
      onKeyDown={(e) => {
        if (!live || e.altKey || e.ctrlKey || e.metaKey) return;
        const f = usePhoto.getState().framing;
        if (e.key === 'Home' || e.key === '0') unframe();
        else if (e.shiftKey && MOVE[e.key]) chooseFraming({ ...f, x: f.x + MOVE[e.key][0], y: f.y + MOVE[e.key][1] });
        else if (KEYS[e.key]) {
          const [k, by] = KEYS[e.key];
          const to = k === 'near' ? f.near * by : f[k] + by;
          chooseFraming({ ...f, [k]: k === 'turn' && to > LIMITS.turn[1] ? to - 360 : k === 'turn' && to < LIMITS.turn[0] ? to + 360 : to });
        } else return;
        e.preventDefault();
      }}
    >
      <Picture px={props.px} label={props.label} style={lean ? { transform: lean, transformOrigin: '0 0' } : undefined} />
    </div>
  );
}
