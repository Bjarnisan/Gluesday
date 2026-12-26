/**
 * The finished photo, and a close look at it: click it and a dot of the photo is a dot on the screen, right there where one clicked;
 * drag to look elsewhere, click again to see all of it. The arrow keys, Enter and Escape do the same.
 */
import { useEffect, useRef, useState } from 'react';
import type { PixelImage } from '../../../engine/renderModes';
import { Picture } from './Frame';

/** The corner of the part that is seen, from the middle of it: never outside the picture. */
export const cornerOf = (mid: number, seen: number, all: number): number => Math.round(Math.max(0, Math.min(all - seen, mid - seen / 2)));

const STEPS: Record<string, [number, number]> = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] };

/** `px`: what is shown whole. `full`: the same picture with all its dots. */
export function CloseLook(props: { px: PixelImage; full: PixelImage; label: string }) {
  const { px, full } = props, box = useRef<HTMLButtonElement>(null), near = useRef<HTMLCanvasElement>(null);
  /** The middle of what is seen close up, 0..1 of the picture; null = all of it. */
  const [at, setAt] = useState<[number, number] | null>(null);
  const drag = useRef<{ x: number; y: number; at: [number, number] | null; far: boolean } | null>(null);
  useEffect(() => setAt(null), [full]);
  useEffect(() => {
    const c = near.current, b = box.current;
    if (!at || !c || !b) return;
    const by = window.devicePixelRatio || 1, w = Math.min(full.width, Math.round(b.clientWidth * by)), h = Math.min(full.height, Math.round(b.clientHeight * by));
    c.width = w;
    c.height = h;
    const x = cornerOf(at[0] * full.width, w, full.width), y = cornerOf(at[1] * full.height, h, full.height);
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(full.data.buffer as ArrayBuffer, full.data.byteOffset, full.data.length), full.width, full.height), -x, -y, x, y, w, h);
  }, [at, full]);
  /** Moves what is seen by so many dots of the screen, and stops at the edge. */
  const move = (from: [number, number], dx: number, dy: number): void => {
    const b = box.current!, by = window.devicePixelRatio || 1;
    const one = (v: number, d: number, seen: number, all: number): number => (cornerOf(v * all + d * by, seen * by, all) + (seen * by) / 2) / all;
    setAt([one(from[0], dx, b.clientWidth, full.width), one(from[1], dy, b.clientHeight, full.height)]);
  };
  return (
    <button
      ref={box}
      type="button"
      className={`photo-frame photo-close ${at ? 'is-near' : ''}`}
      aria-pressed={!!at}
      aria-label={`${props.label}. ${at ? 'Seen close up: the arrow keys look elsewhere, press it to see all of it' : 'Press it to look close'}`}
      title={at ? 'Drag to look elsewhere, click to see all of it' : 'Click to look close'}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, y: e.clientY, at, far: false };
        if (at) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d?.at) return;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.far = true;
        if (d.far) move(d.at, d.x - e.clientX, d.y - e.clientY);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onClick={(e) => {
        const d = drag.current, r = e.currentTarget.getBoundingClientRect();
        drag.current = null;
        if (d?.far) return;
        if (at) setAt(null);
        // (with the keyboard: the middle)
        else move(e.detail ? [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] : [0.5, 0.5], 0, 0);
      }}
      onKeyDown={(e) => {
        const to = STEPS[e.key];
        if (!at || !(to || e.key === 'Escape')) return;
        if (to) move(at, to[0], to[1]);
        else setAt(null);
        // (Escape goes one step back, not out of the window)
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <Picture px={px} label="" />
      {at && <canvas ref={near} className="photo-near" aria-hidden="true" />}
    </button>
  );
}
