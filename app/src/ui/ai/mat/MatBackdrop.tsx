/** A static green cutting mat filling its parent (background of the AI dialogs). OWNER: AI frontend agent. */
import { useEffect, useRef } from 'react';
import { drawCuttingMat } from './matBackground';

export function MatBackdrop(props: { seed?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    let last = '';
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const k = `${Math.round(r.width)}x${Math.round(r.height)}@${dpr}`;
      if (k === last || !cv.current) return;
      last = k;
      drawCuttingMat(cv.current, r.width, r.height, dpr, props.seed);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [props.seed]);
  return (
    <div className="cm-mat" ref={ref} aria-hidden>
      <canvas ref={cv} className="cm-mat-bg" />
    </div>
  );
}
