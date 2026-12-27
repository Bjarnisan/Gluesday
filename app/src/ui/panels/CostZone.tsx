/**
 * Around a panel slider that can lift a stuck piece (Size, Rotation): while it is pointed at, held or focused, the sign by the
 * piece says what that will cost (DOC-098), the same sign as for a drag; once let go, what it did (DOC-103).
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { liftedBy } from '../../model/peelMarks';
import type { Layer, Project } from '../../model/types';
import { moveCost } from '../../state/moveCost';
import { useStore } from '../../state/store';
import { hideSign, showSign, tellMoveCost } from '../viewport/moveWords';

export function CostZone({ layer, resize, children }: { layer: Layer; resize?: boolean; children: ReactNode }) {
  /** The piece and the marks as they were when the slider was taken up (null: it is not in hand). */
  const from = useRef<{ layer: Layer; peels: Project['peels'] } | null>(null);
  const show = (): void => {
    const f = from.current;
    const s = useStore.getState();
    const now = s.project.layers.find((l) => l.id === layer.id);
    if (!f || !now) return;
    // (asked of the piece as it was: what it cost does not change while the slider is pulled)
    const found = moveCost({ ...s.project, layers: s.project.layers.map((l) => (l.id === layer.id ? f.layer : l)) }, [layer.id]);
    if (found) showSign({ cost: found.cost, resize: resize && !liftedBy(f.layer, now) ? 'inside' : undefined });
    else hideSign();
  };
  const take = (): void => {
    const s = useStore.getState();
    const now = s.project.layers.find((l) => l.id === layer.id);
    if (now) from.current = { layer: now, peels: s.project.peels };
    show();
  };
  const tell = (): void => {
    const f = from.current;
    if (!f) return;
    const s = useStore.getState();
    const now = s.project.layers.find((l) => l.id === layer.id);
    if (now && now !== f.layer && liftedBy(f.layer, now)) tellMoveCost(f.peels, moveCost({ ...s.project, layers: s.project.layers.map((l) => (l.id === layer.id ? f.layer : l)) }, [layer.id])?.cost ?? null);
  };
  const drop = (): void => {
    from.current = null;
    hideSign();
  };
  useEffect(() => {
    if (from.current) show();
  });
  useEffect(() => () => void (from.current && hideSign()), []);
  return (
    <div
      style={{ display: 'contents' }}
      onPointerOver={() => from.current || take()}
      onPointerOut={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null) && !e.currentTarget.contains(document.activeElement) && !e.buttons) drop();
      }}
      onPointerDown={() => {
        take();
        // (a slider is often let go beside itself)
        window.addEventListener('pointerup', () => requestAnimationFrame(tell), { once: true });
      }}
      onFocus={() => from.current || take()}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) drop();
      }}
      onKeyUp={tell}
    >
      {children}
    </div>
  );
}
