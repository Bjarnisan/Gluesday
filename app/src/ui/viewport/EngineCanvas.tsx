import { memo, useLayoutEffect, useRef, type RefObject } from 'react';
import { takeCanvas } from '../../engine/early';

/** The canvas the card is drawn on. Not made by React: it may have been begun before the view was there (engine/early.ts). */
export const EngineCanvas = memo(function EngineCanvas({ into }: { into: RefObject<HTMLCanvasElement | null> }) {
  const place = useRef<HTMLSpanElement>(null);
  const own = useRef<HTMLCanvasElement | null>(null);
  useLayoutEffect(() => {
    const c = (own.current ??= takeCanvas('viewport-canvas'));
    place.current!.append(c);
    into.current = c;
    return () => {
      c.remove();
      if (into.current === c) into.current = null;
    };
  }, [into]);
  return <span ref={place} style={{ display: 'contents' }} />;
});
