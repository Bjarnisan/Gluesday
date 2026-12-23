/**
 * The card picture's place and zoom (owner answer card-picture-move; ledger UI-109): a small preview of the card with the picture
 * in it, under the "Choose a picture…" row. Drag the picture in the preview to move it, turn the wheel over it (or use the Zoom
 * slider) to zoom, "Fit and centre" puts it back. The card on the screen follows live and the export prints the same, because the
 * preview, the renderer and the tests all use `pictureRect` (model/cardFraming.ts). The picture always covers the whole card:
 * zoom 100 percent is the plain cover, and a move stops where an edge of the picture meets an edge of the card.
 *
 * Keys on the preview (it takes focus): arrows move the picture, + and - zoom, Home puts it back. Every change is an undo step
 * ("Move card picture", "Zoom card picture", "Reset card picture"); a whole drag, a run of wheel turns or one slider drag is one.
 * Interface level: simple (it shows only while a picture is on the card).
 */
import { useEffect, useRef } from 'react';
import type { Project } from '../../model/types';
import { DEFAULT_FRAMING, PICTURE_ZOOM_MAX, PICTURE_ZOOM_MIN, framingOf, isDefaultFraming, moveFraming, pictureRect, writeFraming, zoomFraming, type Framing } from '../../model/cardFraming';
import { endCoalesce, useStore } from '../../state/store';
import { beginDrag, endDrag } from '../../project/history/coalesce';
import { Button, Slider } from '../kit';
import { useThumb } from '../ai/sources';
import { Setting } from '../level/Setting';
import { FRAMING_HINT, FRAMING_RESET, FRAMING_RESET_HINT, FRAMING_RESET_STATUS, FRAMING_ZOOM, FRAMING_ZOOM_HINT, zoomWords } from './defaultsText';

const st = () => useStore.getState();

let gestureSeq = 0;

/** Writes a framing to the card in one undo step (steps with the same `key` in quick succession merge into one). */
function applyFraming(f: Framing, label: string, key: string): void {
  st().updateProject((d) => writeFraming(d.background, f), { label, coalesce: key });
}

export function CardPictureFraming(props: { project: Pick<Project, 'background' | 'assets' | 'canvas'> }) {
  const { background: bg, assets, canvas } = props.project;
  const id = bg.imageAssetId;
  const meta = id ? assets[id] : undefined;
  const thumb = useThumb(id, 480);
  const box = useRef<HTMLDivElement>(null);
  /** The drag of the picture: one undo step from pointer down to up, however long it rests (`token`: project/history/coalesce.ts). */
  const drag = useRef<{ pid: number; x: number; y: number; from: Framing; key: string; token: number } | null>(null);
  // taken away while the picture is held (the panel closes): no pointer up comes, so the drag ends here
  useEffect(
    () => () => {
      const g = drag.current;
      drag.current = null;
      if (g) endDrag(g.token);
    },
    [],
  );
  // the freshest values for the native wheel listener (React's own wheel handler is passive and cannot stop the page scrolling)
  const live = useRef({ imgW: 1, imgH: 1, W: 1, H: 1 });
  const W = canvas.widthPx;
  const H = canvas.heightPx;
  const imgW = meta?.width ?? 1;
  const imgH = meta?.height ?? 1;
  live.current = { imgW, imgH, W, H };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const L = live.current;
      const cur = framingOf(st().project.background);
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const anchor: [number, number] = [((e.clientX - r.left) / Math.max(1, r.width)) * L.W, ((e.clientY - r.top) / Math.max(1, r.height)) * L.H];
      const next = zoomFraming(cur, cur.zoom * factor, anchor, L.imgW, L.imgH, L.W, L.H);
      if (next.zoom === cur.zoom && next.ox === cur.ox && next.oy === cur.oy) return;
      applyFraming(next, 'Zoom card picture', 'pic-wheel');
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [id]);

  if (!id || !meta) return null;
  const f = framingOf(bg);
  const r = pictureRect(imgW, imgH, W, H, f);
  const pct = (v: number) => `${(v * 100).toFixed(3)}%`;

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    const key = `pic-move:${++gestureSeq}`;
    drag.current = { pid: e.pointerId, x: e.clientX, y: e.clientY, from: framingOf(st().project.background), key, token: beginDrag(key) };
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g || g.pid !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const k = W / Math.max(1, rect.width); // card units per screen pixel of the preview
    const next = moveFraming(g.from, (e.clientX - g.x) * k, (e.clientY - g.y) * k, imgW, imgH, W, H);
    applyFraming(next, 'Move card picture', g.key);
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (g?.pid !== e.pointerId) return;
    drag.current = null;
    endDrag(g.token);
  };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = 0.02;
    const move = (dx: number, dy: number) => {
      e.preventDefault();
      applyFraming(moveFraming(framingOf(st().project.background), dx * W, dy * H, imgW, imgH, W, H), 'Move card picture', 'pic-keys');
    };
    const zoom = (z: number) => {
      e.preventDefault();
      const cur = framingOf(st().project.background);
      applyFraming(zoomFraming(cur, z, [W / 2, H / 2], imgW, imgH, W, H), 'Zoom card picture', 'pic-keys-zoom');
    };
    if (e.key === 'ArrowLeft') move(-step, 0);
    else if (e.key === 'ArrowRight') move(step, 0);
    else if (e.key === 'ArrowUp') move(0, -step);
    else if (e.key === 'ArrowDown') move(0, step);
    else if (e.key === '+' || e.key === '=') zoom(f.zoom * 1.1);
    else if (e.key === '-' || e.key === '_') zoom(f.zoom / 1.1);
    else if (e.key === 'Home') {
      e.preventDefault();
      reset();
    }
  };
  const reset = () => {
    if (isDefaultFraming(framingOf(st().project.background))) return;
    endCoalesce();
    applyFraming({ ...DEFAULT_FRAMING }, 'Reset card picture', `pic-reset:${++gestureSeq}`);
    endCoalesce();
    st().setUi({ status: FRAMING_RESET_STATUS });
  };

  return (
    <Setting level="simple">
      <div className="sp-frame">
        <div
          ref={box}
          className="sp-frame-box"
          role="group"
          tabIndex={0}
          aria-label={FRAMING_HINT}
          title={FRAMING_HINT}
          style={{ aspectRatio: `${W} / ${H}` }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onKeyDown={onKey}
          data-zoom={f.zoom.toFixed(3)}
          data-ox={f.ox.toFixed(4)}
          data-oy={f.oy.toFixed(4)}
        >
          {thumb ? <img src={thumb} alt="" draggable={false} style={{ left: pct(r.x / W), top: pct(r.y / H), width: pct(r.w / W), height: pct(r.h / H) }} /> : null}
        </div>
        <Slider
          label={FRAMING_ZOOM}
          fx="size"
          value={f.zoom}
          min={PICTURE_ZOOM_MIN}
          max={PICTURE_ZOOM_MAX}
          step={0.01}
          format={(v) => `${Math.round(v * 100)}%`}
          valueText={zoomWords}
          ends={['Whole picture', 'Close up']}
          hint={FRAMING_ZOOM_HINT}
          onChange={(v) => applyFraming(zoomFraming(framingOf(st().project.background), v, [W / 2, H / 2], imgW, imgH, W, H), 'Zoom card picture', 'pic-zoom')}
        />
        <div className="sp-pic-actions">
          <Button icon="refresh" onClick={reset} disabled={isDefaultFraming(f)} title={FRAMING_RESET_HINT}>
            {FRAMING_RESET}
          </Button>
        </div>
      </div>
    </Setting>
  );
}
