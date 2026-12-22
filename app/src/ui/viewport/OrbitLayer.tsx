/**
 * The tilted view (3D render modes): a clear sheet over the viewport that turns drags into a turn and a tilt, the wheel into
 * nearer / farther. The editing overlay belongs to the straight-down view, so nothing on the card can be picked or moved here.
 * Also the small note of a renderer that is still refining its picture.
 */
import { memo, useEffect, useRef } from 'react';
import { engine } from '../../engine/Engine';
import { useRenderMode } from '../../state/renderMode';
import { useStore } from '../../state/store';
import { needsCandle } from '../../model/candle';
import { Button } from '../kit';
import { wheelPixels, wheelZoomFactor } from './wheelZoom';

const DEG_PER_PX = 0.35;
const KEY_STEP_PX = 14;

function turn(dx: number, dy: number, zoomBy = 1): void {
  const s = useRenderMode.getState();
  if (s.orbit) s.setOrbit({ yawDeg: s.orbit.yawDeg - dx * DEG_PER_PX, tiltDeg: s.orbit.tiltDeg - dy * DEG_PER_PX, zoom: s.orbit.zoom * zoomBy });
}

const leave = () => useRenderMode.getState().setOrbit(null);

export const OrbitLayer = memo(function OrbitLayer() {
  const on = useRenderMode((s) => !!s.orbit && s.status.canOrbit);
  const progress = useRenderMode((s) => s.status.progress);
  return (
    <>
      {on && <OrbitSheet />}
      {progress && progress.value < 1 && (
        <div className="vp-refining" title={progress.label}>
          Refining {Math.floor(progress.value * 100)}%
        </div>
      )}
    </>
  );
});

function OrbitSheet() {
  const ref = useRef<HTMLDivElement>(null);
  const candle = useStore((s) => needsCandle(s.project));
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    // (a React wheel handler is passive: it could not keep the viewport from zooming too)
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      turn(0, 0, wheelZoomFactor(wheelPixels(e).dy));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', wheel);
      engine.setInteracting(false);
    };
  }, []);
  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    engine.setInteracting(false);
  };
  return (
    <div
      ref={ref}
      className="vp-orbit vp-ui"
      tabIndex={0}
      role="application"
      aria-label="Tilted view of the card. Arrow keys turn it, Escape goes back to straight down."
      data-testid="orbit-sheet"
      onPointerDown={(e) => {
        e.stopPropagation();
        if ((e.target as HTMLElement).closest('button')) return;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
        engine.setInteracting(true);
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        turn(e.clientX - d.x, e.clientY - d.y);
        d.x = e.clientX;
        d.y = e.clientY;
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') leave();
        else if (e.key === 'ArrowLeft') turn(-KEY_STEP_PX, 0);
        else if (e.key === 'ArrowRight') turn(KEY_STEP_PX, 0);
        else if (e.key === 'ArrowUp') turn(0, -KEY_STEP_PX);
        else if (e.key === 'ArrowDown') turn(0, KEY_STEP_PX);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className="vp-orbit-bar">
        <span>Drag to tilt the card{candle && '. Candle and windows show straight down only'}</span>
        <Button size="sm" title="Back to the view in which you edit (Esc)" onClick={leave}>
          Straight down
        </Button>
      </div>
    </div>
  );
}
