/** The sheet over the viewport while a crease or pucker is in hand (pinchTool.ts): the drag shows as a line, dashed where it runs on to the edges, Esc puts it away. */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { edgeToEdge } from '../../model/pinches';
import type { Vec2 } from '../../model/types';
import { useStore } from '../../state/store';
import { dropPinch, placePinch, sheetBox, usePinchTool } from './pinchTool';

export function PinchSurface() {
  const armed = usePinchTool((s) => s.armed);
  const zoom = useStore((s) => s.ui.zoom);
  const panX = useStore((s) => s.ui.panX);
  const panY = useStore((s) => s.ui.panY);
  const appTool = useStore((s) => s.ui.tool);
  const selection = useStore((s) => s.selection);
  const from = useRef<Vec2 | null>(null);
  const [line, setLine] = useState<[Vec2, Vec2] | null>(null);

  // another tool in hand, or another piece picked: it is put away
  useEffect(() => () => dropPinch(), [appTool]);
  useEffect(() => {
    const at = usePinchTool.getState().armed;
    if (at && at.target !== 'card' && !selection.includes(at.target)) dropPinch();
  }, [selection]);
  useEffect(() => {
    if (!armed) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      from.current = null;
      setLine(null);
      dropPinch();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [armed]);

  if (!armed) return null;

  const at = (e: ReactPointerEvent): Vec2 => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left - panX) / zoom, (e.clientY - r.top - panY) / zoom];
  };
  // (thin and dashed: where it will run on to by itself)
  const box = line && armed.kind === 'crease' ? sheetBox(useStore.getState().project, armed.target) : null, whole = line && box ? edgeToEdge(line[0], line[1], box) : line;
  const end = () => {
    from.current = null;
    setLine(null);
  };
  return (
    <svg
      className="draw-surface vp-ui"
      data-testid="pinch-surface"
      onPointerDown={(e) => {
        if (e.button !== 0) return; // (the middle button still pans)
        e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        from.current = at(e);
        setLine([from.current, from.current]);
      }}
      onPointerMove={(e) => {
        if (!from.current) return;
        e.stopPropagation();
        setLine([from.current, at(e)]);
      }}
      onPointerUp={(e) => {
        if (!from.current) return;
        e.stopPropagation();
        placePinch(from.current, at(e));
        end();
      }}
      onPointerCancel={end}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {line && whole && armed.kind === 'crease' && [whole, line].map((l, i) => (
        <line key={i} x1={l[0][0] * zoom + panX} y1={l[0][1] * zoom + panY} x2={l[1][0] * zoom + panX} y2={l[1][1] * zoom + panY} stroke="#2b6cb0" strokeWidth={i ? 2 : 1.25} strokeDasharray={i ? undefined : '6 4'} />
      ))}
    </svg>
  );
}
