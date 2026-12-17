/**
 * The card viewport: WebGL canvas + interaction overlay. OWNER: panels/viewport agent.
 * BASIC version: mounts the engine, wheel zoom, middle/space drag pan, click to select, drag to move.
 */
import { useEffect, useRef } from 'react';
import { useStore } from '../../state/store';
import { engine } from '../../engine/Engine';

export function Viewport() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const project = useStore((s) => s.project);
  const zoom = useStore((s) => s.ui.zoom);
  const panX = useStore((s) => s.ui.panX);
  const panY = useStore((s) => s.ui.panY);

  useEffect(() => {
    if (canvas.current) engine.attach(canvas.current);
    const ro = new ResizeObserver(() => engine.requestRender());
    if (wrap.current) ro.observe(wrap.current);
    // fit the card on first mount
    const el = wrap.current;
    if (el) {
      const { widthPx, heightPx } = useStore.getState().project.canvas;
      const z = Math.min((el.clientWidth - 80) / widthPx, (el.clientHeight - 80) / heightPx);
      useStore.getState().setUi({ zoom: z, panX: (el.clientWidth - widthPx * z) / 2, panY: (el.clientHeight - heightPx * z) / 2 });
    }
    return () => ro.disconnect();
  }, []);

  useEffect(() => engine.setProject(project), [project]);
  useEffect(() => engine.setView({ zoom, panX, panY }), [zoom, panX, panY]);

  const toCanvas = (e: { clientX: number; clientY: number }) => {
    const r = wrap.current!.getBoundingClientRect();
    const { zoom, panX, panY } = useStore.getState().ui;
    return [(e.clientX - r.left - panX) / zoom, (e.clientY - r.top - panY) / zoom] as const;
  };

  const onWheel = (e: React.WheelEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    const { zoom, panX, panY } = useStore.getState().ui;
    const nz = Math.max(0.05, Math.min(8, zoom * Math.pow(1.0015, -e.deltaY)));
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    useStore.getState().setUi({ zoom: nz, panX: mx - ((mx - panX) * nz) / zoom, panY: my - ((my - panY) * nz) / zoom });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const st = useStore.getState();
    (e.target as Element).setPointerCapture(e.pointerId);
    const start = { x: e.clientX, y: e.clientY, panX: st.ui.panX, panY: st.ui.panY };
    if (e.button === 1 || st.ui.tool === 'pan') {
      const move = (ev: PointerEvent) => st.setUi({ panX: start.panX + ev.clientX - start.x, panY: start.panY + ev.clientY - start.y });
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }
    const [cx, cy] = toCanvas(e);
    const hit = engine.hitTest(cx, cy);
    st.select(hit ? [hit] : []);
    if (!hit) return;
    const layer = st.project.layers.find((l) => l.id === hit)!;
    const t0 = { ...layer.transform };
    engine.setInteracting(true);
    const move = (ev: PointerEvent) => {
      const [x, y] = toCanvas(ev);
      st.updateLayer(hit, (l) => {
        l.transform.x = t0.x + (x - cx);
        l.transform.y = t0.y + (y - cy);
      }, { coalesce: `move-${hit}`, label: 'Move' });
    };
    const up = () => {
      engine.setInteracting(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="viewport" ref={wrap} onWheel={onWheel} onPointerDown={onPointerDown}>
      <canvas ref={canvas} className="viewport-canvas" />
    </div>
  );
}
