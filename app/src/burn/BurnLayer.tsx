/**
 * The match in the hand: lies over the viewport while the user holds one. Press on the card to strike it and move it
 * about; let go to take it away; Space (or the button) blows it out; Escape undoes a burn that is still going, and puts
 * the match away. One press = one undo step. Loaded only when used.
 */
import { useEffect, useRef, useState } from 'react';
import { engine, type Engine } from '../engine/Engine';
import type { OffscreenEngine } from '../engine/offscreen';
import { useStore } from '../state/store';
import { pxPerMm } from '../model/units';
import type { Project } from '../model/types';
import { allGone } from '../model/burn';
import { cardGrid, commit, shapes, skillNow } from './actions';
import { buildGrid, cardGone, type CardGrid } from './grid';
import { follow, handOf, shake } from './hand';
import { LiveView } from './view';
import { Overlay } from './overlay';
import { putAwayMatch } from './session';
import './burn.css';

/** The whole card must never burn up: the fire goes out by itself while this much of it is still there. */
const MOST = 0.42;

/** The app's own pictures of the card: what lies under it, then the card with one more stacking level each time. */
async function picturesOf(grid: CardGrid, widthPx: number, by: Engine): Promise<{ levels: ImageBitmap[]; under: ImageBitmap }> {
  const p = grid.project;
  const scale = Math.min(1, widthPx / p.canvas.widthPx);
  const finish: Project['finish'] = { mode: 'clean', vignette: 0, grain: 0, showSurface: false, paperTexture: p.finish.paperTexture, handling: p.finish.handling };
  const shot = async (copy: Project): Promise<ImageBitmap> => createImageBitmap(await by.exportPng(scale, 'final', copy));
  const top = Math.max(0, ...grid.level.values());
  const levels: ImageBitmap[] = [];
  for (let l = 0; l <= top; l++) levels.push(await shot({ ...p, finish, layers: p.layers.filter((x) => (grid.level.get(x.id) ?? 0) <= l) }));
  const under = await shot({ ...p, finish, layers: [], burn: allGone(p.canvas.widthPx, p.canvas.heightPx) });
  return { levels, under };
}

interface Ready {
  grid: CardGrid;
}

export default function BurnLayer() {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState('Getting the card ready…');
  const [burning, setBurning] = useState(false);
  const api = useRef<{ blow(): void }>({ blow() {} });

  useEffect(() => {
    const el = root.current!, canvas = top.current!;
    const g = canvas.getContext('2d')!;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const view = new LiveView();
    view.canvas.className = 'burn-card';
    view.canvas.style.visibility = 'hidden';
    el.prepend(view.canvas);
    const overlay = new Overlay();
    let ready: Ready | null = null;
    let gone = false;
    let generation = 0;
    let pointer: { x: number; y: number } | null = null;
    let held = false;
    // the press that is still burning: from the strike until the card has kept it
    let fire: { flame: { x: number; y: number }; lit: number; since: number; let: number; blown: number; full: boolean } | null = null;
    let saving = false;
    let time = 0;
    let raf = 0;
    let prev = performance.now();
    let seenProject = useStore.getState().project;

    const say = (s: string) => !gone && setText(s);
    // 3D paper and Ray traced would take a minute over these pictures: the fire is always drawn from standard ones
    let off: OffscreenEngine | null = null;
    const camera = async (project: Project): Promise<Engine> => {
      if (engine.getRenderMode() === 'standard') return engine;
      off ??= (await import('../engine/offscreen')).createOffscreenEngine();
      off.engine.setProject(project);
      return off.engine;
    };
    const READY_TEXT = 'Press on the card to strike the match. Let go to take it away, Space blows it out.';

    const prepare = async () => {
      const mine = ++generation;
      ready = null;
      try {
        const grid = await cardGrid();
        const ui = useStore.getState().ui;
        const onScreen = grid.project.canvas.widthPx * ui.zoom * Math.min(window.devicePixelRatio || 1, 1.5);
        const pics = await picturesOf(grid, Math.max(900, Math.min(1800, onScreen)), await camera(grid.project));
        if (gone || mine !== generation) return;
        view.setCard(grid, pics.levels, pics.under);
        ready = { grid };
        say(READY_TEXT);
      } catch (e) {
        console.error('the match could not be got ready', e);
        say('The match could not be got ready.');
      }
    };

    /** The card's place on the overlay (CSS px). */
    const place = () => {
      const p = useStore.getState().project;
      const { zoom, panX, panY } = useStore.getState().ui;
      const k = pxPerMm(p.canvas.dpi);
      return { origin: [panX, panY] as [number, number], ppm: zoom * k, card: [p.canvas.widthPx / k, p.canvas.heightPx / k] as [number, number] };
    };

    const hide = () => {
      view.canvas.style.visibility = 'hidden';
      overlay.reset();
      setBurning(false);
    };

    /** The fire is out: the card keeps what it did (one undo step), and the builder makes the real picture of it. */
    const keep = async () => {
      if (!ready || saving) return;
      saving = true;
      fire = null;
      const full = cardGone(ready.grid.sim) > MOST;
      const done = commit(ready.grid, 'Burn with a match');
      setBurning(false);
      seenProject = useStore.getState().project;
      say(full ? 'It went out by itself while there was still some card left.' : 'Out.');
      if (done) await engine.whenIdle();
      // (the real picture is on screen now, or two frames from now)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (gone) return;
      hide();
      saving = false;
      if (done) await prepare();
      else if (ready) {
        ready = { grid: buildGrid(useStore.getState().project, shapes) };
      }
    };

    const strike = () => {
      if (!ready || saving || !pointer) return;
      if (fire) {
        fire.let = -1;
        fire.blown = 0;
        fire.since = time;
        return;
      }
      fire = { flame: { ...pointer }, lit: 0, since: time, let: -1, blown: 0, full: false };
      view.canvas.style.visibility = 'visible';
      setBurning(true);
      say('Burning. Let go to take the match away. Space blows it out, Escape takes it back.');
    };
    const release = () => {
      held = false;
      if (fire && fire.let < 0) fire.let = time;
    };
    const blow = () => {
      if (!fire) return;
      fire.blown = 1.2;
      held = false;
      if (fire.let < 0) fire.let = time;
    };
    const cancel = () => {
      fire = null;
      held = false;
      hide();
      if (ready) ready = { grid: buildGrid(useStore.getState().project, shapes) };
      void prepare();
      say('Taken back.');
    };
    api.current.blow = blow;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.max(0, Math.min(1 / 30, (now - prev) / 1000));
      prev = now;
      time += dt;
      const project = useStore.getState().project;
      if (project !== seenProject && !saving) {
        // undo, redo or another edit: the card is another card now
        seenProject = project;
        fire = null;
        hide();
        void prepare();
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const W = Math.round(el.clientWidth * dpr), H = Math.round(el.clientHeight * dpr);
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      const at = place();
      const origin: [number, number] = [at.origin[0] * dpr, at.origin[1] * dpr];
      const ppm = at.ppm * dpr;
      g.clearRect(0, 0, W, H);
      const hand = handOf(skillNow());
      let match: { x: number; y: number; lit: number } | null = null;
      let wind = 0;
      if (fire && ready) {
        const sim = ready.grid.sim;
        // the hand: it follows the pointer late and shaking, and a small one holds on after letting go
        const holding = fire.blown <= 0 && (fire.let < 0 || time - fire.let < hand.holds);
        if (pointer) fire.flame = follow(hand, fire.flame, pointer, dt);
        const sh = shake(hand, time);
        const x = fire.flame.x + sh.x, y = fire.flame.y + sh.y;
        fire.lit = Math.min(1, fire.lit + dt * 4);
        if (cardGone(sim) > MOST) fire.full = true;
        const after = fire.let < 0 ? 0 : time - fire.let - hand.holds;
        // blown, or the smouldering has run out, or the card is about to be lost
        if (fire.full || fire.blown > 0 || (!holding && after >= hand.linger)) wind = 3.2;
        fire.blown = Math.max(0, fire.blown - dt);
        const flames = holding && !fire.full ? [{ x, y, power: 4 * fire.lit, radius: 3.6 }] : [];
        if (flames.length) sim.permit(x, y, hand.spread);
        const steps = Math.max(1, Math.ceil(dt / 0.01));
        for (let i = 0; i < steps; i++) sim.step(dt / steps, flames, wind);
        overlay.update(sim, ready.grid.cellMm, dt, wind, calm);
        if (holding) match = { x, y, lit: fire.full ? 0 : fire.lit };
        view.draw({ width: W, height: H, origin, ppm, card: at.card, flame: [x, y, holding && !fire.full ? fire.lit : 0], time, calm });
        if (!holding && !sim.burning && (after > 0.35 || wind > 0)) void keep();
      }
      if (!match && !fire && pointer && !saving) match = { x: pointer.x, y: pointer.y, lit: 0 };
      overlay.draw(g, match, origin, ppm, time, calm);
    };

    const toMm = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const at = place();
      pointer = { x: (e.clientX - r.left - at.origin[0]) / at.ppm, y: (e.clientY - r.top - at.origin[1]) / at.ppm };
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as Element).closest('.burn-bar')) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      toMm(e);
      held = true;
      strike();
    };
    const onMove = (e: PointerEvent) => ((e.target as Element).closest('.burn-bar') && !held ? (pointer = null) : toMm(e));
    const onLeave = () => {
      if (!held) pointer = null;
    };
    const onContext = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const onKey = (e: KeyboardEvent) => {
      if (useStore.getState().ui.dialog) return;
      const eat = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const z = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z';
      if (e.key === 'Escape') {
        eat();
        if (fire) cancel();
        else putAwayMatch();
      } else if (z && fire) {
        eat();
        cancel();
      } else if (e.key === ' ' && !(e.target as Element).closest?.('button')) {
        eat();
        blow();
      } else if (e.key.startsWith('Arrow') && !(e.target as Element).closest?.('input, select, textarea')) {
        // the keyboard's way: arrows move the match, Enter strikes it and takes it away
        eat();
        const at = place();
        pointer ??= { x: at.card[0] / 2, y: at.card[1] / 2 };
        const step = e.shiftKey ? 8 : 2;
        pointer = { x: pointer.x + (e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0), y: pointer.y + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0) };
      } else if (e.key === 'Enter' && !(e.target as Element).closest?.('button, input, select, textarea')) {
        eat();
        const at = place();
        pointer ??= { x: at.card[0] / 2, y: at.card[1] / 2 };
        if (fire && fire.let < 0) release();
        else {
          held = true;
          strike();
        }
      }
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('contextmenu', onContext);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', release);
    // (for the headless tests: what the fire has done so far)
    (el as unknown as { burnState: () => unknown }).burnState = () => ({ ready: !!ready, fire: !!fire, saving, gone: ready ? cardGone(ready.grid.sim) : 0 });
    void prepare();
    raf = requestAnimationFrame(tick);
    return () => {
      gone = true;
      // putting the match away keeps what has burnt
      if (fire && ready && !saving) commit(ready.grid, 'Burn with a match');
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', release);
      el.removeEventListener('pointercancel', release);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('contextmenu', onContext);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', release);
      view.canvas.remove();
      view.dispose();
      off?.dispose();
    };
  }, []);

  return (
    <div className="vp-ui burn-layer" ref={root} data-testid="burn-layer">
      <canvas ref={top} className="burn-top" />
      <div className="burn-bar" role="status">
        <span>{text}</span>
        {burning && (
          <button type="button" onClick={() => api.current.blow()}>
            Blow it out
          </button>
        )}
        <button type="button" onClick={putAwayMatch}>
          Put the match away
        </button>
      </div>
    </div>
  );
}
