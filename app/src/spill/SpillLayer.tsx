/** EXPERIMENT (spill, ?spill=1): a mug of cocoa stands by the card. Lies over the viewport; table.ts does the work. */
import { useEffect, useRef, useState } from 'react';
import { effectiveDefault } from '../state/pieceDefaults';
import { useStore } from '../state/store';
import { Table } from './table';
import './spill.css';

const SKILLS: [string, number][] = [['Daycare', 0], ['Kindergarten', 0.25], ['Weekend crafter', 0.5], ['Master paper artist', 0.75], ['God-like', 1]];

export default function SpillLayer() {
  const root = useRef<HTMLDivElement>(null);
  const hit = useRef<HTMLButtonElement>(null);
  const table = useRef<Table | null>(null);
  const [text, setText] = useState('');
  const [, setTurn] = useState(0);

  useEffect(() => {
    const el = root.current!;
    const t = new Table();
    table.current = t;
    t.view.canvas.className = 'spill-canvas';
    t.mugView.canvas.className = 'spill-canvas spill-mug';
    t.towelCanvas.className = 'spill-canvas spill-towel';
    el.prepend(t.view.canvas, t.mugView.canvas, t.towelCanvas);
    t.say = setText;
    t.changed = () => setTurn((n) => n + 1);
    const skill = () => effectiveDefault(useStore.getState().project, 'skill');
    t.skill = skill();
    void t.prepare().then(() => t.changed()).catch((e) => {
      console.error('the mug could not be got ready', e);
      setText('The mug could not be got ready.');
    });
    let prev = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.max(0, Math.min(1 / 30, (now - prev) / 1000));
      prev = now;
      if (!t.chosen) t.skill = skill();
      if (!t.manual) t.tick(dt, el);
      const m = t.mugAt, b = hit.current;
      if (b) {
        b.style.left = `${m.x - m.r}px`;
        b.style.top = `${m.y - m.r}px`;
        b.style.width = b.style.height = `${m.r * 2}px`;
      }
    };
    raf = requestAnimationFrame(loop);

    const toMm = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const at = t.place();
      t.pointer = { x: (e.clientX - r.left - at.origin[0]) / at.ppm, y: (e.clientY - r.top - at.origin[1]) / at.ppm };
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || t.mode === 'idle' || (e.target as Element).closest('.spill-bar')) return;
      e.preventDefault();
      e.stopPropagation();
      toMm(e);
      if (t.mode === 'ring') t.setDown(t.pointer!.x, t.pointer!.y);
      else {
        el.setPointerCapture(e.pointerId);
        t.pressed = true;
      }
    };
    const onMove = (e: PointerEvent) => {
      if (t.mode !== 'idle') toMm(e);
    };
    const onUp = () => (t.pressed = false);
    const onKey = (e: KeyboardEvent) => {
      if (useStore.getState().ui.dialog || (e.target as Element).closest?.('input, select, textarea')) return;
      const eat = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (t.cancel()) eat();
      } else if (e.key === 'Escape' && t.mode !== 'idle') {
        eat();
        t.mode = 'idle';
        t.changed();
      } else if (e.key.startsWith('Arrow') && (t.phase === 'wet')) {
        // tipping the card
        eat();
        const d = 0.34;
        const [x, y] = t.tilt;
        const c = (v: number) => Math.max(-1, Math.min(1, Math.round(v * 100) / 100));
        t.tilt = [c(x + (e.key === 'ArrowRight' ? d : e.key === 'ArrowLeft' ? -d : 0)), c(y + (e.key === 'ArrowDown' ? d : e.key === 'ArrowUp' ? -d : 0))];
        t.changed();
      }
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey, true);
    // (for the headless filming)
    if (import.meta.env.DEV) (window as unknown as { gluesdaySpill: unknown }).gluesdaySpill = { table: t, advance: (dt: number) => t.tick(dt, el) };
    return () => {
      cancelAnimationFrame(raf);
      t.commit();
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey, true);
      t.view.canvas.remove();
      t.mugView.canvas.remove();
      t.towelCanvas.remove();
      t.dispose();
      table.current = null;
    };
  }, []);

  const t = table.current;
  const wet = t?.phase === 'wet';
  const tipBy = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!t || !(e.buttons & 1)) return;
    const r = e.currentTarget.getBoundingClientRect();
    const c = (v: number) => Math.max(-1, Math.min(1, v));
    t.tilt = [c(((e.clientX - r.left) / r.width) * 2 - 1), c(((e.clientY - r.top) / r.height) * 2 - 1)];
    t.changed();
  };
  return (
    <div className={`vp-ui spill-layer${t && t.mode !== 'idle' ? ' spill-holding' : ''}`} ref={root} data-testid="spill-layer">
      {t && t.mode === 'idle' && <button type="button" ref={hit} className="spill-hit" aria-label="Knock the mug over" title="Knock it over" onClick={() => t.knock()} />}
      <div className="spill-bar">
        {text && <span role="status">{text}</span>}
        <button type="button" onClick={() => t?.knock()}>Knock it over</button>
        <button type="button" aria-pressed={t?.mode === 'ring'} onClick={() => t?.ringMode()}>Set the mug down</button>
        <button type="button" aria-pressed={t?.mode === 'towel'} onClick={() => t?.towelMode()}>Paper towel</button>
        {wet && <button type="button" onClick={() => t?.dry()}>Let it dry</button>}
        {wet && (
          <div
            className="spill-tilt"
            title="Drag to tilt the card (or use the arrow keys)"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              tipBy(e);
            }}
            onPointerMove={tipBy}
            onPointerUp={() => {
              t!.tilt = [0, 0];
              t!.changed();
            }}
          >
            <i style={{ left: `${50 + (t?.tilt[0] ?? 0) * 40}%`, top: `${50 + (t?.tilt[1] ?? 0) * 40}%` }} />
          </div>
        )}
        <label>
          Hands
          <select
            value={t ? SKILLS.reduce((a, b) => (Math.abs(b[1] - t.skill) < Math.abs(a[1] - t.skill) ? b : a))[1] : 0.5}
            onChange={(e) => {
              if (!t) return;
              t.chosen = true;
              t.skill = +e.target.value;
              t.changed();
            }}
          >
            {SKILLS.map(([name, v]) => (
              <option key={name} value={v}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
