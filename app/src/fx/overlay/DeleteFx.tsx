/**
 * The layer over the card on which removed pieces leave (DOC-140..184). Mounted once, right above the engine's canvas; it
 * never takes a click, is hidden from screen readers and is empty (1 px) whenever nothing moves.
 */
import { useEffect, useRef } from 'react';
import { useStore } from '../../state/store';
import { prefersReducedMotion } from '../../ui/kit/useExit';
import { installArrivals } from '../arriveDirector';
import { installDirector } from '../director';
import { Arrivals, readyHands } from './arrivals';
import { useHands } from '../../hands/settings';
import { Mood } from '../mood';
import { watchMood } from '../moodWatch';
import { engineHost } from './host';
import { leaveHands, OverlayStage } from './stage';
import { useRenderMode } from '../../state/renderMode';

export function DeleteFx() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas?.getContext('2d')) return;
    const mood = new Mood();
    const now = (): number => performance.now();
    const stage = new OverlayStage(canvas, engineHost(() => canvas.parentElement?.querySelector<HTMLCanvasElement>('.viewport-canvas') ?? null));
    const drop = (): void => stage.dropHands();
    window.addEventListener('pointerdown', drop, true);
    leaveHands.ready();
    const stops = [() => window.removeEventListener('pointerdown', drop, true), useHands.subscribe(() => void leaveHands.ready()), installDirector(useStore, { stage, mood, now, reducedMotion: prefersReducedMotion }), watchMood(mood, now), () => stage.dispose()];
    return () => stops.forEach((f) => f());
  }, []);
  return (
    <>
      <canvas ref={ref} width={1} height={1} aria-hidden="true" data-testid="delete-fx" style={OVER} />
      <PlaceFx />
    </>
  );
}

const OVER = { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'none', pointerEvents: 'none' } as const;

/** New pieces coming down and carried ones lifting (fx/arriveMotion.ts), on a canvas of their own. */
function PlaceFx() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas?.getContext('2d')) return;
    const stage = new Arrivals(canvas, engineHost(() => canvas.parentElement?.querySelector<HTMLCanvasElement>('.viewport-canvas') ?? null));
    const off = installArrivals(useStore, stage, () => prefersReducedMotion() || !!useRenderMode.getState().orbit); // (they are drawn for straight down)
    // (the hands are there before the first piece is, if they are wanted)
    readyHands();
    const offHands = useHands.subscribe(readyHands);
    return () => {
      off();
      offHands();
      stage.finish();
    };
  }, []);
  return <canvas ref={ref} width={1} height={1} aria-hidden="true" data-testid="place-fx" style={OVER} />;
}
