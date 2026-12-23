/**
 * The layer over the card on which blown glitter flies (GLU-157). Mounted once, right above the engine's canvas, like the
 * layer for removed pieces (fx/overlay/DeleteFx.tsx): it never takes a click, is hidden from screen readers and is empty
 * (1 px) whenever nothing is blown. Any change of the card that is not the blow's own result ends the show at once.
 */
import { useEffect, useRef } from 'react';
import { engine } from '../../engine/Engine';
import { useStore } from '../../state/store';
import { blowShowBuffer, blowShowPlaying, blowStirring, isBlowCommit, lastBlowShowStats, setBlowShowHost, stopBlowShow } from '../fx/blowShow';
import { warmBlowWorker } from '../blowLive';
import { blowIsReady, prepareBlow } from '../actions';
import { useToolPrefs } from '../../ui/panels/toolPrefs';

export function BlowFx() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas?.getContext('2d')) return;
    // (DEV only: a film of the show is made a frame at a time on a clock of its own, see __gluesdayBlow below)
    const film = { on: false, t: 0, next: null as (() => void) | null };
    setBlowShowHost({
      canvas: () => canvas,
      source: () => canvas.parentElement?.querySelector<HTMLCanvasElement>('.viewport-canvas') ?? null,
      view: () => engine.getView(),
      tilted: () => engine.tiltedShot() !== null,
      now: () => (film.on ? film.t : performance.now()),
      raf: (fn) => {
        if (!film.on) return requestAnimationFrame(fn);
        film.next = fn;
        return -1;
      },
      cancel: (id) => {
        if (id === -1) film.next = null;
        else cancelAnimationFrame(id);
      },
    });
    // the worker is loaded when the glitter tool is first taken up, so that the first blow starts at once
    const offTool = useStore.subscribe((s, prev) => {
      if (s.ui.tool === 'glitter' && prev.ui.tool !== 'glitter') warmBlowWorker();
    });
    if (useStore.getState().ui.tool === 'glitter') warmBlowWorker();
    // The blow is got ready ahead (card, deposits, tables, off the page), so that it starts the moment it is asked for:
    // whenever the glitter tool is in the hand or a glitter layer is picked, and the card or a Blow setting has come to
    // rest in a new state. Never while a pour or a blow runs, and not while glitter still flies.
    let timer = 0;
    const wanted = (): boolean => {
      const s = useStore.getState();
      return s.ui.tool === 'glitter' || s.selection.some((id) => s.project.layers.some((l) => l.id === id && l.kind === 'glitter'));
    };
    const soon = (ms = 140): void => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!wanted()) return;
        if (useToolPrefs.getState().glitterBusy || blowShowPlaying()) soon(300);
        else void prepareBlow();
      }, ms);
    };
    const offReady = useStore.subscribe((s, prev) => {
      if (s.project !== prev.project || s.ui.tool !== prev.ui.tool || s.selection !== prev.selection) soon();
    });
    const offStep = useToolPrefs.subscribe((s, prev) => {
      if (s.glitterStep !== prev.glitterStep || s.glitterStrength !== prev.glitterStrength || s.glitterDir !== prev.glitterDir || (prev.glitterBusy && !s.glitterBusy)) soon();
    });
    soon();
    // anything else that changes the card while the glitter still flies: the show is over, the card is as stored
    const offCard = useStore.subscribe((s, prev) => {
      if (s.project !== prev.project && (blowShowPlaying() || blowStirring()) && !isBlowCommit()) stopBlowShow();
    });
    // for tests and for looking at it, in a DEV build: __gluesdayBlow.stats(), and for a film on a busy computer
    // filmClock(true), then step(ms) draws the next frame of the show ms later on the show's own clock
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__gluesdayBlow = {
        stats: lastBlowShowStats,
        buffer: blowShowBuffer,
        playing: blowShowPlaying,
        stirring: blowStirring,
        ready: blowIsReady,
        filmClock: (on: boolean) => {
          film.on = on;
          film.t = performance.now();
        },
        step: (ms: number) => {
          const fn = film.next;
          if (!fn) return false;
          film.next = null;
          film.t += ms;
          fn();
          return true;
        },
      };
    }
    return () => {
      window.clearTimeout(timer);
      offTool();
      offReady();
      offStep();
      offCard();
      setBlowShowHost(null);
    };
  }, []);
  return <canvas ref={ref} width={1} height={1} aria-hidden="true" data-testid="blow-fx" style={OVER} />;
}

const OVER = { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'none', pointerEvents: 'none' } as const;
