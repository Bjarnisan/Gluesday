/**
 * The sign by a stuck piece (moveWords.ts). It takes no clicks and goes with the picked pieces: under them (the turning pin
 * is above), or above them for a finger, whose hand lies below; on the other side when there is no room.
 */
import { layerFrame } from './geometry';
import { useStore } from '../../state/store';
import { signText, useMoveSign } from './moveWords';

/** Half the widest sign (px): it stays this far inside the sides of the viewport. */
const HALF = 130;
/** Above a piece: clear of the turning pin. */
const ABOVE = 72;

export function MoveSign({ width, height }: { width: () => number; height: () => number }) {
  const sign = useMoveSign((s) => s.sign);
  const project = useStore((s) => s.project);
  const selection = useStore((s) => s.selection);
  const ui = useStore((s) => s.ui);
  if (!sign) return null;
  const corners = project.layers.filter((l) => selection.includes(l.id)).flatMap((l) => layerFrame(project, l)?.corners ?? []);
  if (!corners.length) return null;
  const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
  const top = Math.min(...ys) * ui.zoom + ui.panY, bottom = Math.max(...ys) * ui.zoom + ui.panY;
  const mid = ((Math.min(...xs) + Math.max(...xs)) / 2) * ui.zoom + ui.panX;
  const w = width(), h = height();
  const x = w > 2 * HALF ? Math.min(Math.max(mid, HALF), w - HALF) : w / 2;
  const above = top - ABOVE, below = bottom + 16;
  const y = sign.touch ? (above >= 4 ? above : below) : below + 28 <= h ? below : above;
  return (
    <div className={`vp-cost vp-cost-${sign.cost}`} style={{ left: x, top: y }} role="status" data-testid="move-sign">
      {signText(sign)}
    </div>
  );
}
