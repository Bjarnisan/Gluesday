/**
 * The sign by a stuck piece (moveWords.ts). It takes no clicks and goes with the picked pieces: under them (the turning pin
 * is above), or above them for a finger, whose hand lies below; on the other side when there is no room.
 */
import { memo } from 'react';
import { layerFrame } from './geometry';
import { useStore } from '../../state/store';
import { signText, useMoveSign } from './moveWords';

/** Half the widest sign (px): it stays this far inside the sides of the viewport. */
const HALF = 130;
/** Above a piece: clear of the turning pin. */
const ABOVE = 72;

export const MoveSign = memo(function MoveSign({ width, height, near }: { width: () => number; height: () => number; near?: { x: number; y: number } | null }) {
  const sign = useMoveSign((s) => s.sign);
  // (without a sign it asks nothing of the card)
  const project = useStore((s) => (sign ? s.project : null));
  const selection = useStore((s) => (sign ? s.selection : null));
  const ui = useStore((s) => (sign ? s.ui : null));
  if (!sign || !project || !selection || !ui) return null;
  const corners = project.layers.filter((l) => selection.includes(l.id)).flatMap((l) => layerFrame(project, l)?.corners ?? []);
  if (!corners.length) return null;
  const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
  const top = Math.min(...ys) * ui.zoom + ui.panY, bottom = Math.max(...ys) * ui.zoom + ui.panY;
  const mid = ((Math.min(...xs) + Math.max(...xs)) / 2) * ui.zoom + ui.panX;
  const w = width(), h = height();
  const x = w > 2 * HALF ? Math.min(Math.max(mid, HALF), w - HALF) : w / 2;
  const above = top - ABOVE, below = bottom + 16;
  let y = sign.touch ? (above >= 4 ? above : below) : below + 28 <= h ? below : above;
  // (the figure at the pointer, "99%", is read too: the sign goes under it, not beneath it)
  if (near && y < near.y + 46 && y + 28 > near.y + 14 && Math.abs(near.x + 40 - x) < HALF) y = near.y + 50 <= h - 28 ? near.y + 50 : above;
  return (
    <div className="vp-sign-at" style={{ left: x, top: y }}>
      <div className={`vp-cost vp-cost-${sign.cost}`} role="status" data-testid="move-sign">
        {signText(sign)}
      </div>
    </div>
  );
});
