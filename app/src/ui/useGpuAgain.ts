/** Canvases on screen after the graphics card was restarted (gpu/loss.ts, NFR-100). */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { engine as cardEngine, type Engine } from '../engine/Engine';
import { gpuReady } from '../gpu/loss';

/**
 * For a view that is made again from scratch: call `lost` when one of its canvases loses its context, and `turn` goes up as
 * soon as the graphics card answers. Put `turn` in the dependencies of the effect that makes the view (and on its canvas as key).
 */
export function useGpuAgain(): [number, () => void] {
  const [turn, setTurn] = useState(0);
  const waiting = useRef<AbortController | null>(null);
  useEffect(() => () => waiting.current?.abort(), []);
  const lost = useCallback(() => {
    if (waiting.current) return;
    const ctl = (waiting.current = new AbortController());
    // (two canvases go together; and nothing is made from inside the event)
    setTimeout(() => {
      // (and the card's own canvas: the tools that are made again take their pictures of the card with it)
      void gpuReady(ctl.signal, 60_000).then(async (ok) => {
        await cardEngine.whenRestored?.();
        waiting.current = null;
        if (ok && !ctl.signal.aborted) setTurn((n) => n + 1);
      });
    }, 100);
  }, []);
  return [turn, lost];
}

/**
 * The key of an engine's canvas element: when a lost context does not come back, the engine asks for another canvas, the key
 * changes, React makes one and the engine takes it over. `engine` null = not there yet.
 */
export function useEngineCanvas(engine: Engine | null, ref: RefObject<HTMLCanvasElement | null>): number {
  const [n, setN] = useState(0);
  useEffect(() => engine?.onDeadCanvas?.(() => setN((k) => k + 1)), [engine]);
  useEffect(() => {
    if (n && ref.current) engine?.attach(ref.current);
  }, [n]);
  return n;
}
