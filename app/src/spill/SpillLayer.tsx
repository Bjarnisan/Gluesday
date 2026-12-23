/**
 * The mug of cocoa, out on the desk (Spill cocoa, spill/session.ts). Lies over the viewport with a paper slip for what
 * can be done, as the match does (burn/BurnLayer.tsx); table.ts does the work. The hands are the card's own skill.
 */
import { useGpuAgain } from '../ui/useGpuAgain';
import { watchGpu } from '../gpu/loss';
import { useEffect, useRef, useState } from 'react';
import { effectiveDefault } from '../state/pieceDefaults';
import { useStore } from '../state/store';
import { pxPerMm } from '../model/units';
import { putAwayMug } from './session';
import { Table } from './table';
import './spill.css';

export default function SpillLayer() {
  const root = useRef<HTMLDivElement>(null);
  const hit = useRef<HTMLButtonElement>(null);
  const table = useRef<Table | null>(null);
  const [text, setText] = useState('Looking at your card…');
  const [ready, setReady] = useState(false);
  const [, setTurn] = useState(0);

  // the graphics card was restarted: the mug is put away (what is spilt is kept) and got out again
  const [turn, lost] = useGpuAgain();

  useEffect(() => {
    setReady(false);
    setText('Looking at your card…');
    const el = root.current!;
    const t = new Table();
    table.current = t;
    t.view.canvas.className = 'spill-canvas';
    t.view.canvas.style.visibility = 'hidden';
    t.mugView.canvas.className = 'spill-canvas spill-mug';
    t.towelCanvas.className = 'spill-canvas spill-towel';
    el.prepend(t.view.canvas, t.mugView.canvas, t.towelCanvas);
    for (const c of [t.view.canvas, t.mugView.canvas])
      watchGpu(c, () => {
        c.style.display = 'none';
        lost();
      });
    t.say = setText;
    t.changed = () => setTurn((n) => n + 1);
    const skill = () => effectiveDefault(useStore.getState().project, 'skill');
    t.skill = skill();
    let gone = false;
    void t.prepare().then(
      () => {
        if (gone) return;
        setReady(true);
        setText('Knock it over, or set it down for a ring.');
      },
      (e) => {
        console.error('the mug could not be got ready', e);
        setText('The mug could not be got ready.');
      },
    );
    let prev = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.max(0, Math.min(1 / 30, (now - prev) / 1000));
      prev = now;
      t.skill = skill();
      t.tick(dt, el);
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
      const onButton = !!(e.target as Element).closest?.('.spill-bar button');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (t.cancel()) eat();
      } else if (e.key === 'Escape') {
        eat();
        if (t.mode !== 'idle') {
          t.mode = 'idle';
          t.pressed = false;
          t.changed();
        } else putAwayMug();
      } else if (e.key.startsWith('Arrow')) {
        const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        eat();
        if (t.mode !== 'idle') {
          // the mug or the towel, moved by key (from the middle of the card)
          const p = useStore.getState().project, k = pxPerMm(p.canvas.dpi);
          const at = t.pointer ?? { x: p.canvas.widthPx / k / 2, y: p.canvas.heightPx / k / 2 };
          t.pointer = { x: at.x + dx * 5, y: at.y + dy * 5 };
        } else if (t.phase === 'wet') {
          // tipping the card
          const c = (v: number) => Math.max(-1, Math.min(1, Math.round(v * 100) / 100));
          t.tilt = [c(t.tilt[0] + dx * 0.34), c(t.tilt[1] + dy * 0.34)];
        }
        t.changed();
      } else if (e.key === 'Enter' && !onButton) {
        eat();
        if (t.mode === 'ring') {
          if (t.pointer) t.setDown(t.pointer.x, t.pointer.y);
        } else if (t.mode === 'idle' && t.phase === 'clean') t.knock();
      } else if (e.key === ' ' && t.mode === 'towel' && !onButton) {
        eat();
        t.pressed = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') t.pressed = false;
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      t.finish();
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKeyUp, true);
      t.view.canvas.remove();
      t.mugView.canvas.remove();
      t.towelCanvas.remove();
      t.dispose();
      table.current = null;
    };
  }, [turn]);

  const t = table.current;
  const wet = t?.phase === 'wet';
  return (
    <div className={`vp-ui spill-layer${t && t.mode !== 'idle' ? ' spill-holding' : ''}`} ref={root} data-testid="spill-layer">
      {t && ready && t.mode === 'idle' && t.phase === 'clean' && <button type="button" ref={hit} className="spill-hit" aria-label="Knock the mug over" title="Knock it over" onClick={() => t.knock()} />}
      <div className="spill-bar">
        {text && <span role="status">{text}</span>}
        <button type="button" disabled={!ready} onClick={() => t?.knock()}>
          Knock it over
        </button>
        <button type="button" disabled={!ready} aria-pressed={t?.mode === 'ring'} onClick={() => t?.ringMode()}>
          Set it down
        </button>
        {(wet || t?.mode === 'towel') && (
          <button type="button" aria-pressed={t?.mode === 'towel'} onClick={() => t?.towelMode()}>
            Paper towel
          </button>
        )}
        {wet && (
          <button type="button" onClick={() => t?.dry()}>
            Let it dry
          </button>
        )}
        <button type="button" onClick={putAwayMug}>
          Put it away
        </button>
      </div>
    </div>
  );
}
