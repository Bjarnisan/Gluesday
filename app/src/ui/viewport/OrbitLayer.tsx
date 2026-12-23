/**
 * The tilted view (3D render modes): a clear sheet over the viewport that turns drags into a turn and a tilt, the wheel into
 * nearer / farther. The editing overlay belongs to the straight-down view, so nothing on the card can be picked or moved here;
 * a sheet of handmade paper on the desk can be clicked, as there.
 * Also the small note of a renderer that is still refining its picture, and the way from the quick Ray traced view to a better picture.
 */
import { memo, useEffect, useRef } from 'react';
import { engine } from '../../engine/Engine';
import { useRenderMode } from '../../state/renderMode';
import { useStore } from '../../state/store';
import { needsCandle } from '../../model/candle';
import { Button } from '../kit';
import { betterQuality } from '../menus/actions';
import { wheelPixels, wheelZoomFactor } from './wheelZoom';
import { sheetSeenAt, useTiltPick } from '../../papermill/tilted';
import { layCardFlat as leave, stopTilting } from './tiltMove';

const DEG_PER_PX = 0.35;
const KEY_STEP_PX = 14;
/** Less than this is a click, not a turn. */
const CLICK_PX = 4;

function turn(dx: number, dy: number, zoomBy = 1): void {
  stopTilting();
  const s = useRenderMode.getState();
  if (s.orbit) s.setOrbit({ pan: s.orbit.pan, yawDeg: s.orbit.yawDeg - dx * DEG_PER_PX, tiltDeg: s.orbit.tiltDeg - dy * DEG_PER_PX, zoom: s.orbit.zoom * zoomBy });
}


export const OrbitLayer = memo(function OrbitLayer() {
  const on = useRenderMode((s) => !!s.orbit && s.status.canOrbit);
  const progress = useRenderMode((s) => s.status.progress);
  const traced = useRenderMode((s) => s.status.mode === 'raytrace' && s.wanted === 'raytrace');
  const refining = !!progress && progress.value < 1;
  return (
    <>
      {on && <OrbitSheet />}
      {(refining || traced) && (
        <div className={`vp-refining vp-ui ${traced ? 'has-more' : ''}`} onPointerDown={traced ? (e) => e.stopPropagation() : undefined}>
          <span title={progress?.label}>{refining ? `Refining ${Math.floor(progress.value * 100)}%` : 'Quick quality'}</span>
          {traced && (
            <Button size="sm" title="This view is quick, so that you can work in it. A photo takes minutes and is much better" onClick={() => void betterQuality()}>
              Better quality…
            </Button>
          )}
        </div>
      )}
    </>
  );
});

function OrbitSheet() {
  const ref = useRef<HTMLDivElement>(null);
  const candle = useStore((s) => needsCandle(s.project));
  const drag = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);
  const place = (e: { clientX: number; clientY: number }): [number, number] => {
    const b = ref.current!.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  const askSheet = (e: { clientX: number; clientY: number }) => {
    const [x, y] = place(e), id = sheetSeenAt(x, y, ref.current!);
    if (id) useTiltPick.setState({ menu: { id, x: x + 2, y: y + 2 } });
  };
  useEffect(() => () => useTiltPick.setState({ menu: null }), []);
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
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
        e.currentTarget.setPointerCapture(e.pointerId);
        engine.setInteracting(true);
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        const d = drag.current;
        if (!d) {
          const over = !(e.target as HTMLElement).closest('.vp-orbit-bar') && !!sheetSeenAt(...place(e), e.currentTarget);
          e.currentTarget.classList.toggle('over-sheet', over);
          e.currentTarget.title = over ? 'Handmade paper. Click to use it' : '';
          return;
        }
        if (d.id !== e.pointerId) return;
        // (a hand is never quite still in a click)
        d.moved += Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y);
        if (d.moved < CLICK_PX) return;
        turn(e.clientX - d.x, e.clientY - d.y);
        d.x = e.clientX;
        d.y = e.clientY;
      }}
      onPointerUp={(e) => {
        const click = drag.current?.id === e.pointerId && drag.current.moved < CLICK_PX;
        end();
        if (click && e.button === 0) askSheet(e);
      }}
      onPointerCancel={end}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!(e.target as HTMLElement).closest('.vp-orbit-bar')) askSheet(e);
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
