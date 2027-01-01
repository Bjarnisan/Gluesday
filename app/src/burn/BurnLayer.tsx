/**
 * The match in the hand: lies over the viewport while the user holds one. Press on the card to strike it and move it
 * about; let go to take it away; Space (or the button) blows it out; Escape undoes a burn that is still going, and puts
 * the match away. One press = one undo step. Loaded only when used.
 *
 * Nothing waits after a press: the card's pictures and the fire's grid are made once, when the match is taken, and the
 * fire goes on in the same grid press after press. The live view stays on screen until the builder's real picture of
 * the burnt card is ready behind it, and can be burnt on meanwhile. Undo and redo put the grid back from memory. The marks themselves are worked
 * out beside the page after the fire is out (burn/actions.ts commit): that too is behind the live view.
 */
import { useGpuAgain } from '../ui/useGpuAgain';
import { watchGpu } from '../gpu/loss';
import { useEffect, useRef, useState } from 'react';
import { engine, layerMatrix, type Engine } from '../engine/Engine';
import type { OffscreenEngine } from '../engine/offscreen';
import { useStore } from '../state/store';
import { pxPerMm } from '../model/units';
import { asRectangle, asStraight } from '../model/cardShapes';
import { layoutOf } from '../render/capture/caps';
import type { Project } from '../model/types';
import { allGone } from '../model/burn';
import { whenFinished } from '../state/unfinished';
import { cardGrid, commit, skillNow } from './actions';
import { cardGone, type CardGrid } from './grid';
import { follow, handOf, shake } from './hand';
import { MOST, type SimState } from './sim';
import { remainsOf } from './remains';
import { LiveView } from './view';
import { matchHeld, Overlay } from './overlay';
import { putAwayMatch } from './session';
import { lazyHands, roomOf, whose } from '../hands/who';
import './burn.css';

/** View > Show hands: the match is in a hand. */
const handsNow = lazyHands(() => import('../hands/hold'));

/** The app's own pictures of the card: the card with one more stacking level each time. */
async function picturesOf(grid: CardGrid, widthPx: number, by: Engine): Promise<ImageBitmap[]> {
  const p = asStraight(grid.project); // (over the picture of the card as a rectangle, below)
  const scale = Math.min(1, widthPx / p.canvas.widthPx);
  const finish = plain(p);
  const top = Math.max(0, ...grid.level.values());
  const levels: ImageBitmap[] = [];
  for (let l = 0; l <= top; l++) levels.push(await by.exportCard(scale, { ...p, finish, layers: p.layers.filter((x) => (grid.level.get(x.id) ?? 0) <= l) }));
  return levels;
}

/** The card alone, as it is: no camera look, no table around it. */
const plain = (p: Project): Project['finish'] => ({ mode: 'clean', vignette: 0, grain: 0, showSurface: false, paperTexture: p.finish.paperTexture, handling: p.finish.handling });

/** What a hole shows: the table when it is in the picture, else the cutting mat (the renderer draws either). */
async function underPicture(p: Project, widthPx: number, by: Engine): Promise<ImageBitmap> {
  const table = layoutOf(p).surround === 'table';
  const { widthPx: W, heightPx: H } = p.canvas;
  const scale = Math.min(1, widthPx / W);
  return by.exportCard(scale, asRectangle({ ...p, finish: table ? p.finish : plain(p), layers: [], burn: allGone(W, H) }));
}

/** What is there still of each level when it has burnt away (remains.ts). */
async function remainsIn(grid: CardGrid, widthPx: number, by: Engine): Promise<(ImageBitmap | null)[]> {
  const p = asStraight(grid.project), scale = Math.min(1, widthPx / p.canvas.widthPx), finish = plain(p);
  return remainsOf(p, grid.level, scale, (layers, edit) => by.exportCard(scale, { ...p, finish, layers }, 'final', edit), (l) => layerMatrix(l, undefined));
}

interface Fire {
  flame: { x: number; y: number };
  lit: number;
  since: number;
  let: number;
  blown: number;
  full: boolean;
}

export default function BurnLayer() {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState('Getting the card ready…');
  const [burning, setBurning] = useState(false);
  const api = useRef<{ blow(): void }>({ blow() {} });

  // the graphics card was restarted: the layer is put away (what has burnt is kept) and got out again
  const [turn, lost] = useGpuAgain();

  useEffect(() => {
    const el = root.current!, canvas = top.current!;
    setBurning(false);
    setText('Getting the card ready…');
    const g = canvas.getContext('2d')!;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // (for the headless test of the automatic stop: the fire at several times its speed)
    const speed = (import.meta.env.DEV && (window as unknown as { gluesdayBurnSpeed?: number }).gluesdayBurnSpeed) || 1;
    const view = new LiveView();
    view.canvas.className = 'burn-card';
    view.canvas.style.visibility = 'hidden';
    el.prepend(view.canvas);
    watchGpu(view.canvas, () => {
      view.canvas.style.display = 'none';
      lost();
    });
    const overlay = new Overlay();
    let ready: CardGrid | null = null;
    let gone = false;
    let generation = 0;
    let pointer: { x: number; y: number } | null = null;
    let held = false;
    // the press that is still burning: from the strike until the card has kept it
    let fire: Fire | null = null;
    // the live view is on screen (while burning, and after it until the real picture is there)
    let showing = false;
    let settling = 0;
    // a press before the card was ready: the match flares meanwhile
    let flare = 0;
    let time = 0;
    let raf = 0;
    let prev = performance.now();
    let seenProject = useStore.getState().project;
    // the fire's marks after the last press, while the card has not got them yet
    let unwritten: SimState | null = null;
    // the fire's marks as they were in each project this match has seen: undo and redo need no new pictures
    let states = new WeakMap<Project, SimState>();
    // the grid has changed by other means than burning (undo, a new picture)
    let repaint = true;

    const say = (s: string) => !gone && setText(s);
    // 3D paper and Ray traced would take a minute over these pictures: the fire is always drawn from standard ones
    let off: OffscreenEngine | null = null;
    const camera = async (project: Project): Promise<Engine> => {
      if (engine.getRenderMode() === 'standard') return engine;
      off ??= (await import('../engine/offscreen')).createOffscreenEngine();
      off.engine.shapes = true;
      off.engine.setProject(project);
      return off.engine;
    };
    const READY_TEXT = 'Press on the card to strike the match. Let go to take it away, Space blows it out.';

    /** Makes the grid and the pictures; whatever was ready stays in use until the new ones are. */
    const prepare = async () => {
      const mine = ++generation;
      try {
        const grid = await cardGrid();
        const ui = useStore.getState().ui;
        const onScreen = grid.project.canvas.widthPx * ui.zoom * Math.min(window.devicePixelRatio || 1, 1.5);
        const width = Math.max(800, Math.min(1400, onScreen));
        const by = await camera(grid.project);
        const levels = await picturesOf(grid, width, by);
        const under = await underPicture(grid.project, width, by);
        const stays = await remainsIn(grid, width, by);
        if (gone || mine !== generation || fire) return;
        view.setCard(grid, levels, under, stays);
        repaint = true;
        states = new WeakMap([[grid.project, grid.sim.snapshot()]]);
        ready = grid;
        say(READY_TEXT);
        // (the button is still down: the match that flared now burns)
        if (held) strike();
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
      showing = false;
      settling++;
      view.canvas.style.visibility = 'hidden';
      setBurning(false);
    };

    /** Takes the live view away once the builder's picture of the card is on screen. */
    const settle = async () => {
      const mine = ++settling;
      await whenFinished();
      await engine.whenIdle();
      // (the real picture is on screen now, or two frames from now; the card's own burn may still be painted for it, render/burnCard.ts)
      do await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      while (!gone && mine === settling && engine.awaits());
      if (!gone && mine === settling && !fire) hide();
    };

    /** The fire is out: the card keeps what it did (one undo step). Nothing waits for it. */
    const keep = () => {
      if (!ready || !fire) return;
      const full = fire.full;
      fire = null;
      setBurning(false);
      say(full ? 'It went out by itself while there was still some card left.' : 'Out.');
      unwritten = commit(ready, 'Burn with a match', (done, was) => {
        if (unwritten === was) unwritten = null;
        if (gone) return;
        seenProject = useStore.getState().project;
        states.set(seenProject, was);
        if (done?.stopped && !fire) say(done.stopped);
      });
      // (what crumbled or fell just now)
      repaint = true;
      void settle();
    };

    const strike = () => {
      if (!pointer) return;
      if (!ready) {
        flare = 1;
        return;
      }
      // a match still smouldering from the last press: that press is done, this is a new one
      if (fire && fire.let >= 0) keep();
      if (fire) return;
      ready.sim.cool();
      fire = { flame: { ...pointer }, lit: flare > 0 ? 0.6 : 0, since: time, let: -1, blown: 0, full: false };
      flare = 0;
      showing = true;
      settling++;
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
      overlay.reset();
      hide();
      const before = unwritten ?? states.get(useStore.getState().project);
      if (ready && before) ready.sim.restore(before);
      repaint = true;
      say('Taken back.');
    };
    api.current.blow = blow;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.max(0, Math.min(1 / 30, (now - prev) / 1000));
      prev = now;
      time += dt;
      const project = useStore.getState().project;
      if (project !== seenProject) {
        // undo, redo or another edit: the card is another card now
        seenProject = project;
        fire = null;
        overlay.reset();
        hide();
        const known = states.get(project);
        repaint = true;
        if (ready && known) ready.sim.restore(known);
        else {
          ready = null;
          void prepare();
        }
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
      let flame: [number, number, number] = [0, 0, 0];
      if (fire && ready) {
        const sim = ready.sim;
        // the hand: it follows the pointer late and shaking, and a small one holds on after letting go
        const holding = fire.blown <= 0 && (fire.let < 0 || time - fire.let < hand.holds);
        if (pointer) fire.flame = follow(hand, fire.flame, pointer, dt);
        const sh = shake(hand, time);
        const x = fire.flame.x + sh.x, y = fire.flame.y + sh.y;
        fire.lit = Math.min(1, fire.lit + dt * 4);
        const after = fire.let < 0 ? 0 : time - fire.let - hand.holds;
        // blown, or the smouldering has run out (stepHeld puts it out by itself before the card is lost)
        const wind = fire.blown > 0 || (!holding && after >= hand.linger) ? 3.2 : 0;
        fire.blown = Math.max(0, fire.blown - dt);
        const flames = holding && !fire.full ? [{ x, y, power: 4 * fire.lit, radius: 3.6 }] : [];
        if (flames.length) sim.permit(x, y, hand.spread);
        for (let i = 0; i < speed; i++) fire.full = sim.stepHeld(dt, flames, wind) || fire.full;
        overlay.update(sim, ready.cellMm, dt, fire.full ? 3.2 : wind, calm);
        if (holding) match = { x, y, lit: fire.full ? 0 : fire.lit };
        flame = [x, y, holding && !fire.full ? fire.lit : 0];
        if (!holding && !sim.burning && (after > 0.35 || wind > 0 || fire.full)) keep();
      } else if (overlay.busy) overlay.update(null, 1, dt, 0, calm);
      if (showing && ready) {
        view.draw({ width: W, height: H, origin, ppm, card: at.card, flame, time, calm, changed: !!fire || repaint });
        repaint = false;
      }
      if (!match && !fire && pointer) {
        flare = Math.max(0, flare - dt * (held ? 0 : 1.2));
        match = { x: pointer.x, y: pointer.y, lit: flare };
      }
      const hands = match && handsNow();
      if (match && hands) {
        const room = roomOf(W, H, dpr, origin, ppm), held = { at: matchHeld(match, origin, ppm), pose: 'pinch' as const, lift: 14 * dpr, rot: 0, away: 0, alpha: 1 };
        hands.paint(g, whose(), room, held, 'under');
        overlay.draw(g, match, origin, ppm, time, calm);
        hands.paint(g, whose(), room, held, 'over');
      } else overlay.draw(g, match, origin, ppm, time, calm);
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
    (el as unknown as { burnState: () => unknown }).burnState = () => ({ ready: !!ready, fire: !!fire, showing, gone: ready ? cardGone(ready.sim) : 0, most: MOST });
    void prepare();
    raf = requestAnimationFrame(tick);
    return () => {
      gone = true;
      // putting the match away keeps what has burnt
      if (fire && ready) commit(ready, 'Burn with a match');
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
  }, [turn]);

  return (
    <div className="vp-ui burn-layer" ref={root} data-testid="burn-layer" data-unfinished-ok="all">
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
