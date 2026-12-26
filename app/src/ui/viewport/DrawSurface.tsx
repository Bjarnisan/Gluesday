/**
 * The drawing sheet over the card while the pen is in the hand: the stroke being drawn is previewed as a plain line;
 * on release it becomes one stroke of the drawing layer (one undo step) and is rendered with its real medium.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { packStroke, type StoredStroke } from '../../build/drawing';
import type { MarkTool } from '../../build/marks/types';
import { engine, layerMatrix } from '../../engine/Engine';
import { createTextLayer } from '../../model/factory';
import { groupIndex } from '../../model/groups';
import { resolveLook } from '../../model/look';
import { getStyle } from '../../model/styles';
import type { TextLayer } from '../../model/types';
import { useStore } from '../../state/store';
import { mat3Apply, mat3Invert, mat3Mul } from '../../render/glkit';
import { Button, ChoiceChips, ColorSwatch, Slider, CHRISTMAS_SWATCHES } from '../kit';
import { mm } from '../panels/format';
import { TIP_MM, useDraw } from './drawStore';
import './draw.css';

const PENS: { value: MarkTool; label: string }[] = [
  { value: 'crayon', label: 'Crayon' },
  { value: 'felt', label: 'Felt-tip' },
  { value: 'pencil', label: 'Pencil' },
  { value: 'poster', label: 'Paint' },
];

/** [canvas x, canvas y, pen pressure?] */
type Point = number[];

/** The cut pieces the stroke (canvas px, tip `pad` wide) crosses, topmost first, as the stroke stores them. */
function piecesUnder(drawing: TextLayer, points: Point[], pad: number): NonNullable<StoredStroke['on']> {
  const p = useStore.getState().project;
  const perMm = p.canvas.dpi / 25.4;
  const groups = groupIndex(p);
  const own = layerMatrix(drawing, null);
  const inv = mat3Invert(own);
  const xs = points.map((q) => q[0]), ys = points.map((q) => q[1]);
  const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  return [...p.layers].reverse().flatMap((l) => {
    if (!(l.kind === 'image' || l.kind === 'shape' || (l.kind === 'text' && !l.written)) || !groups.visible(l)) return [];
    const rings = engine.outlines(l.id);
    const all = rings.flat();
    if (!all.length || all.every(([x]) => x < x0) || all.every(([x]) => x > x1) || all.every(([, y]) => y < y0) || all.every(([, y]) => y > y1)) return [];
    const r = rings.map((ring) => {
      const out: number[] = [];
      let lx = Infinity, ly = Infinity;
      for (const [x, y] of ring) {
        const [u, v] = mat3Apply(inv, x, y);
        const a = Math.round((u / perMm) * 10), b = Math.round((v / perMm) * 10);
        if (Math.abs(a - lx) < 4 && Math.abs(b - ly) < 4) continue;
        out.push(a, b);
        lx = a;
        ly = b;
      }
      return out;
    }).filter((ring) => ring.length >= 6);
    const m = Array.from(mat3Mul(mat3Invert(layerMatrix(l, null)), own), (v) => Math.round(v * 1e6) / 1e6);
    return r.length ? [{ id: l.id, m, r }] : [];
  });
}

/** Adds the stroke to the drawing on top of the pile, or starts a new drawing there. */
export function addStroke(points: Point[]): void {
  const s = useStore.getState();
  const p = s.project;
  const perMm = p.canvas.dpi / 25.4;
  const { tool, color, widthMm } = useDraw.getState();
  const top = p.layers[p.layers.length - 1];
  const groups = groupIndex(p);
  const onTop = top?.kind === 'text' && top.written?.strokes && !top.sibling && !groups.locked(top) && groups.visible(top) ? top : null;
  let layer: TextLayer;
  if (onTop) layer = onTop;
  else {
    layer = createTextLayer(p, ' ');
    layer.name = 'Drawing';
    layer.text = '';
    layer.written = { v: 1, tool, strokes: [], e: 2 };
    layer.transform = { ...layer.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0, scale: 1 };
  }
  const inv = mat3Invert(layerMatrix(layer, null));
  const local = points.map(([x, y, ...f]) => {
    const [lx, ly] = mat3Apply(inv, x, y);
    return [lx / perMm, ly / perMm, ...f];
  });
  const skill = resolveLook(p, layer, getStyle(p.styleId)).cut.skill;
  const stroke = packStroke(tool, color, widthMm, local, skill, Math.floor(Math.random() * 1e6));
  const on = piecesUnder(layer, points, widthMm * perMm);
  if (on.length) stroke.on = on;
  if (onTop) s.updateProject((d) => void (d.layers.find((l) => l.id === layer.id) as TextLayer).written!.strokes!.push(stroke), { label: 'Draw' });
  else s.addLayer({ ...layer, written: { v: 1, tool, strokes: [stroke] } }, { select: false });
}

export function DrawSurface() {
  const { on, tool, color, widthMm, set } = useDraw();
  const appTool = useStore((s) => s.ui.tool);
  const zoom = useStore((s) => s.ui.zoom);
  const panX = useStore((s) => s.ui.panX);
  const panY = useStore((s) => s.ui.panY);
  const dpi = useStore((s) => s.project.canvas.dpi);
  const cardW = useStore((s) => s.project.canvas.widthPx);
  const cardH = useStore((s) => s.project.canvas.heightPx);
  const points = useRef<Point[] | null>(null);
  const [live, setLive] = useState<Point[]>([]);

  // picking another tool puts the pen down; so does Escape
  useEffect(() => {
    if (appTool !== 'text') set({ on: false });
  }, [appTool, set]);
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      set({ on: false });
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [on, set]);

  if (!on) return null;

  const at = (e: ReactPointerEvent): Point => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(cardW, (e.clientX - r.left - panX) / zoom));
    const y = Math.max(0, Math.min(cardH, (e.clientY - r.top - panY) / zoom));
    return e.pointerType === 'pen' && e.pressure > 0 ? [x, y, e.pressure] : [x, y];
  };
  const finish = () => {
    const drawn = points.current;
    points.current = null;
    if (!drawn) return;
    addStroke(drawn);
    // the preview stays a moment, until the real stroke has been rendered under it
    setTimeout(() => {
      if (!points.current) setLive([]);
    }, 450);
  };
  const width = Math.max(1, widthMm * (dpi / 25.4) * zoom);
  return (
    <>
      <svg
        className="draw-surface"
        data-testid="draw-surface"
        onPointerDown={(e) => {
          if (e.button !== 0) return; // (the middle button still pans)
          e.stopPropagation();
          e.currentTarget.setPointerCapture?.(e.pointerId);
          points.current = [at(e)];
          setLive(points.current);
        }}
        onPointerMove={(e) => {
          if (!points.current) return;
          e.stopPropagation();
          points.current = [...points.current, at(e)];
          setLive(points.current);
        }}
        onPointerUp={(e) => {
          if (!points.current) return;
          e.stopPropagation();
          finish();
        }}
        onPointerCancel={finish}
      >
        {live.length > 0 && (
          <polyline
            points={[...live, live[live.length - 1]].map(([x, y]) => `${x * zoom + panX},${y * zoom + panY}`).join(' ')}
            fill="none"
            stroke={color}
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={tool === 'pencil' ? 0.7 : 0.85}
          />
        )}
      </svg>
      <div className="draw-bar" role="toolbar" aria-label="Drawing" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
        <ChoiceChips<MarkTool> ariaLabel="Draw with" value={tool} columns={4} options={PENS} onChange={(v) => set({ tool: v, widthMm: TIP_MM[v] })} />
        <ColorSwatch color={color} swatches={[...new Set([...CHRISTMAS_SWATCHES, '#1c3f94', '#1a1a1a'])]} label="Drawing colour" onChange={(c) => set({ color: c })} />
        <div className="draw-width">
          <Slider label="Tip width" fx="brush" value={widthMm} min={0.4} max={12} step={0.1} format={mm} onChange={(v) => set({ widthMm: v })} />
        </div>
        <Button size="sm" onClick={() => set({ on: false })}>
          Done
        </Button>
      </div>
    </>
  );
}
