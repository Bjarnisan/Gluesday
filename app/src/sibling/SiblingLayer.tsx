/**
 * EXPERIMENT (little sibling): the switch, the paper hand over the card view, and the question when it is switched off.
 * Off by default; mounted once in the Viewport.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useStore } from '../state/store';
import { Switch } from '../ui/kit';
import { mmToPx } from '../model/units';
import { HAND_CARD, type HandPose } from './handShape';
import { home, sibling } from './player';
import './sibling.css';

const sprites: Partial<Record<HandPose, HTMLImageElement>> = {};
for (const pose of ['open', 'pinch', 'point'] as HandPose[]) {
  if (typeof Image === 'undefined') break;
  const img = new Image();
  img.src = `/sibling/hand-${pose}.png`;
  sprites[pose] = img;
}

export function SiblingLayer() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tag = useRef<HTMLButtonElement>(null);
  const grab = useRef<HTMLButtonElement>(null);
  const view = useSyncExternalStore(sibling.subscribe, sibling.snapshot);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let down = false;
    const press = () => (down = true);
    const release = () => (down = false);
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('pointerup', release, true);
    const draw = () => {
      const c = canvas.current;
      const g = c?.getContext('2d');
      if (!c || !g) return;
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth, h = c.clientHeight;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const hand = sibling.hand;
      const img = sprites[hand.pose];
      const t = tag.current;
      const gb = grab.current;
      if (gb) gb.style.display = 'none';
      if (!hand.visible || !img?.complete) {
        if (t) t.style.display = 'none';
        return;
      }
      const { zoom, panX, panY } = useStore.getState().ui;
      const project = useStore.getState().project;
      const pxPerMm = mmToPx(1, project.canvas.dpi) * zoom;
      const x = panX + hand.x * zoom, y = panY + hand.y * zoom;
      const [hx, hy] = home();
      // the arm points back to its own side of the table
      const angle = Math.atan2(hy + project.canvas.heightPx * 0.35 - hand.y, hx - hand.x) - Math.PI / 2;
      const sw = HAND_CARD.w * pxPerMm * 0.92, sh = HAND_CARD.h * pxPerMm * 0.92;
      g.save();
      g.translate(x, y);
      g.rotate(angle);
      // one soft shadow, further away the higher the hand is (the lamp is at the upper left)
      g.shadowColor = `rgba(45, 28, 12, ${0.42 - hand.lift * 0.14})`;
      g.shadowBlur = (1.5 + hand.lift * 5) * pxPerMm * dpr;
      g.shadowOffsetX = (1 + hand.lift * 5) * pxPerMm * dpr;
      g.shadowOffsetY = (1.4 + hand.lift * 7) * pxPerMm * dpr;
      const grip = hand.pose === 'open' ? 18 : 0;
      g.drawImage(img, (-HAND_CARD.ax / HAND_CARD.w) * sw, (-(HAND_CARD.ay + grip) / HAND_CARD.h) * sh, sw, sh);
      g.restore();
      // while it holds something of yours, the hand itself can be clicked
      if (gb && sibling.view.holding) {
        gb.style.display = 'block';
        gb.style.width = gb.style.height = `${44 * pxPerMm}px`;
        gb.style.transform = `translate(${x - 22 * pxPerMm}px, ${y - 8 * pxPerMm}px)`;
      }
      if (t) {
        t.style.display = sibling.view.says && x > 0 && x < w && y > 0 && y < h ? 'block' : 'none';
        const tx = Math.max(8, Math.min(w - 130, x - 30 * pxPerMm)), ty = Math.max(8, Math.min(h - 60, y + 3 * pxPerMm));
        t.style.transform = `translate(${tx}px, ${ty}px) rotate(-4deg)`;
      }
    };
    const loop = (now: number) => {
      if (!sibling.manual) {
        // it waits while you have the mouse button down
        if (!down) sibling.tick(Math.min(0.05, (now - last) / 1000));
        draw();
      }
      last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    if (import.meta.env.DEV) (window as unknown as { __sibling: unknown }).__sibling = { player: sibling, draw };
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('pointerup', release, true);
    };
  }, []);

  const stop = (e: React.PointerEvent) => e.stopPropagation();
  return (
    <>
      <canvas ref={canvas} className="sibling-hand" aria-hidden="true" />
      <button ref={grab} type="button" className="sibling-grab" style={{ display: 'none' }} onPointerDown={stop} onClick={() => sibling.please()} aria-label="Say please" />
      <button ref={tag} type="button" className={`sibling-says ${view.holding ? 'is-asking' : ''}`} style={{ display: 'none' }} onPointerDown={stop} onClick={() => sibling.please()} aria-label={view.holding ? 'Say please' : (view.says ?? '')}>
        {view.says}
        {view.holding && <span className="sibling-please">say please</span>}
      </button>
      <div className="sibling-switch" onPointerDown={stop}>
        <Switch label="Little sibling helps" checked={view.on} size="lg" onChange={(on) => (on ? sibling.start(Date.now() % 100000) : void sibling.stop())} />
      </div>
      {view.asking && (
        <div className="sibling-ask" role="dialog" aria-label="Your little sibling's things" onPointerDown={stop}>
          <p>Look what I made for you!</p>
          <button type="button" onClick={() => sibling.keep()}>Keep it</button>
          <button type="button" onClick={() => sibling.takeOff()}>Take it off</button>
        </div>
      )}
    </>
  );
}
