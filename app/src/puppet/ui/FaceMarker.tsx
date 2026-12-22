/**
 * The picture that will sing, with points to drag: the two ends of the mouth, the bottom of the chin, and the two eyes. The
 * points also move with the arrow keys.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../ui/kit';
import { getAssetBitmap, getMaskData } from '../../assets/assetStore';
import type { Face, P } from '../face';
import { jawShape } from '../jaw';
import type { Sitter } from '../sitters';

const POINTS: { key: keyof Face; name: string; eye?: boolean }[] = [
  { key: 'left', name: 'Mouth, left end' },
  { key: 'right', name: 'Mouth, right end' },
  { key: 'chin', name: 'Bottom of the chin' },
  { key: 'eyeA', name: 'One eye', eye: true },
  { key: 'eyeB', name: 'The other eye', eye: true },
];
const WIDE = 360, TALL = 340;

export function FaceMarker({ layer, face, eyes, onChange }: { layer: Sitter; face: Face; eyes: boolean; onChange: (f: Face) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<{ w: number; h: number; sw: number; sh: number } | null>(null);
  const [draft, setDraft] = useState<Face | null>(null);
  const holding = useRef<keyof Face | null>(null);
  const shown = draft ?? face;
  // a small face is shown close up, so that the points can be put where they belong. Decided when the picture is opened or
  // the button pressed, never while dragging: the view must not move under the hand.
  const [whole, setWhole] = useState(false);
  const near = useMemo(() => {
    const c = layer.crop;
    const xs = [face.left, face.right, face.chin, face.eyeA, face.eyeB].map((p) => p[0] * layer.source.width), ys = [face.left, face.right, face.chin, face.eyeA, face.eyeB].map((p) => p[1] * layer.source.height);
    const side = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 2.4;
    if (side <= 0 || side > Math.max(c.w, c.h) * 0.65) return null;
    const vw = Math.min(c.w, side), vh = Math.min(c.h, side);
    const clampTo = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
    return { x: clampTo((Math.min(...xs) + Math.max(...xs)) / 2 - vw / 2, c.x, c.x + c.w - vw), y: clampTo((Math.min(...ys) + Math.max(...ys)) / 2 - vh / 2, c.y, c.y + c.h - vh), w: vw, h: vh };
  }, [layer.id, layer.assetId]);
  const { x, y, w, h } = (!whole && near) || layer.crop;

  useEffect(() => {
    let gone = false;
    void (async () => {
      const bmp = await getAssetBitmap(layer.assetId);
      const mask = layer.maskAssetId ? await getMaskData(layer.maskAssetId) : null;
      const c = canvas.current;
      if (gone || !c) return;
      const k = Math.min(WIDE / w, TALL / h);
      c.width = Math.round(w * k * 2);
      c.height = Math.round(h * k * 2);
      const g = c.getContext('2d')!;
      g.drawImage(bmp, x, y, w, h, 0, 0, c.width, c.height);
      if (mask) {
        const m = document.createElement('canvas');
        m.width = mask.width;
        m.height = mask.height;
        const d = new ImageData(mask.width, mask.height);
        for (let i = 0; i < mask.data.length; i++) d.data[i * 4 + 3] = mask.data[i];
        m.getContext('2d')!.putImageData(d, 0, 0);
        g.globalCompositeOperation = 'destination-in';
        const fx = mask.width / bmp.width, fy = mask.height / bmp.height;
        g.drawImage(m, x * fx, y * fy, w * fx, h * fy, 0, 0, c.width, c.height);
      }
      setSize({ w: w * k, h: h * k, sw: bmp.width, sh: bmp.height });
    })();
    return () => void (gone = true);
  }, [layer.assetId, layer.maskAssetId, x, y, w, h]);

  /** Fraction of the source picture -> where it is in the view, and back. */
  const place = ([u, v]: P): P => (size ? [((u * size.sw - x) / w) * size.w, ((v * size.sh - y) / h) * size.h] : [0, 0]);
  const source = (px: number, py: number): P => (size ? [(x + (Math.min(size.w, Math.max(0, px)) / size.w) * w) / size.sw, (y + (Math.min(size.h, Math.max(0, py)) / size.h) * h) / size.sh] : [0, 0]);
  const move = (e: React.PointerEvent): void => {
    if (!holding.current) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDraft({ ...shown, [holding.current]: source(e.clientX - r.left, e.clientY - r.top) });
  };
  const drop = (): void => {
    if (holding.current && draft) onChange(draft);
    holding.current = null;
    setDraft(null);
  };

  const jaw = size ? jawShape(place(shown.left), place(shown.right), place(shown.chin)) : null;
  return (
    <>
    <div className="puppet-face" style={size ? { width: size.w, height: size.h } : undefined} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}>
      <canvas ref={canvas} style={size ? { width: size.w, height: size.h } : undefined} />
      {jaw && (
        <svg width={size!.w} height={size!.h} aria-hidden>
          <path d={`M${jaw.outline.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}Z`} />
        </svg>
      )}
      {size &&
        POINTS.filter((p) => eyes || !p.eye).map((p) => {
          const [px, py] = place(shown[p.key]);
          return (
            <button
              key={p.key}
              type="button"
              className={p.eye ? 'puppet-point puppet-point-eye' : 'puppet-point'}
              style={{ left: px, top: py }}
              aria-label={p.name}
              title={p.name}
              onPointerDown={(e) => {
                e.preventDefault();
                holding.current = p.key;
                e.currentTarget.parentElement!.setPointerCapture(e.pointerId);
              }}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 10 : 2;
                const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, P>)[e.key];
                if (!d) return;
                e.preventDefault();
                onChange({ ...face, [p.key]: source(px + d[0], py + d[1]) });
              }}
            />
          );
        })}
    </div>
    {near && (
      <Button variant="plain" onClick={() => setWhole(!whole)}>
        {whole ? 'Closer to the face' : 'Show the whole picture'}
      </Button>
    )}
    </>
  );
}
