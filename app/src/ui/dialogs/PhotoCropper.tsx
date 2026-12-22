/**
 * The crop box of "Start from my own photo" (New card dialog, ledger UI-110): the photo with a bright rectangle on it that is
 * the card. Drag the rectangle to move it, drag a handle (corner or edge) to resize it; the rest of the photo is dimmed. The
 * card takes the shape of the rectangle. Arrow keys move the rectangle (Shift: resize from the bottom right), Home keeps the whole
 * photo. All the maths is in model/photoCard.ts (`dragCrop`, `clampCrop`).
 */
import { useRef } from 'react';
import { dragCrop, clampCrop, WHOLE_PHOTO, type Crop, type CropGrip } from '../../model/photoCard';

const HANDLES: CropGrip[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const HANDLE_NAMES: Record<CropGrip, string> = {
  move: 'Move the crop',
  n: 'Top edge',
  s: 'Bottom edge',
  e: 'Right edge',
  w: 'Left edge',
  ne: 'Top right corner',
  nw: 'Top left corner',
  se: 'Bottom right corner',
  sw: 'Bottom left corner',
};

export function PhotoCropper(props: { url: string; imgW: number; imgH: number; crop: Crop; onChange: (c: Crop) => void }) {
  const { url, imgW, imgH, crop, onChange } = props;
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pid: number; x: number; y: number; from: Crop; grip: CropGrip } | null>(null);
  const pct = (v: number) => `${(v * 100).toFixed(3)}%`;

  const start = (grip: CropGrip) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    box.current?.setPointerCapture(e.pointerId);
    box.current?.focus();
    drag.current = { pid: e.pointerId, x: e.clientX, y: e.clientY, from: crop, grip };
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g || g.pid !== e.pointerId) return;
    const r = e.currentTarget.getBoundingClientRect();
    onChange(dragCrop(g.from, g.grip, (e.clientX - g.x) / Math.max(1, r.width), (e.clientY - g.y) / Math.max(1, r.height)));
  };
  const end = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pid === e.pointerId) drag.current = null;
  };
  const key = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.altKey ? 0.002 : 0.02;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (e.key === 'Home') {
      e.preventDefault();
      onChange({ ...WHOLE_PHOTO });
    } else if (d[e.key]) {
      e.preventDefault();
      onChange(dragCrop(crop, e.shiftKey ? 'se' : 'move', d[e.key][0], d[e.key][1]));
    }
  };

  const c = clampCrop(crop);
  return (
    <div
      ref={box}
      className="pk-crop"
      role="group"
      tabIndex={0}
      aria-label="Crop: drag the bright rectangle to move it, drag its handles to resize it. Arrow keys move it, Shift and arrows resize it, Home keeps the whole photo."
      style={{ aspectRatio: `${imgW} / ${imgH}`, ['--ar' as string]: imgW / Math.max(1, imgH) }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={key}
      data-crop={`${c.x.toFixed(4)},${c.y.toFixed(4)},${c.w.toFixed(4)},${c.h.toFixed(4)}`}
    >
      <img src={url} alt="Your photo" draggable={false} />
      {/* the dimmed rest of the photo: four bars around the crop */}
      <span className="pk-crop-dim" style={{ left: 0, top: 0, width: '100%', height: pct(c.y) }} />
      <span className="pk-crop-dim" style={{ left: 0, top: pct(c.y + c.h), width: '100%', height: pct(1 - c.y - c.h) }} />
      <span className="pk-crop-dim" style={{ left: 0, top: pct(c.y), width: pct(c.x), height: pct(c.h) }} />
      <span className="pk-crop-dim" style={{ left: pct(c.x + c.w), top: pct(c.y), width: pct(1 - c.x - c.w), height: pct(c.h) }} />
      <div className="pk-crop-rect" style={{ left: pct(c.x), top: pct(c.y), width: pct(c.w), height: pct(c.h) }} onPointerDown={start('move')} title={HANDLE_NAMES.move}>
        {HANDLES.map((h) => (
          <span key={h} className={`pk-crop-handle pk-crop-${h}`} title={HANDLE_NAMES[h]} data-grip={h} onPointerDown={start(h)} />
        ))}
      </div>
    </div>
  );
}
