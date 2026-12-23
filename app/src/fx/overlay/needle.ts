/** The needle that shows while something is being sewn: it dips through the paper at every stitch and pulls the thread after it. */
import type { Pt } from '../types';

/** Length of one stitch as the needle is seen to make it (mm). */
const STITCH_MM = 4;

/** How long the sewing takes: longer lines longer, never a wait (ms). `pace`: the hand's (1 = everyday). */
export const sewMs = (points: readonly Pt[], pace: number): number => Math.min(3200, Math.max(900, length(points) * 11)) * pace;

export function length(points: readonly Pt[]): number {
  let n = 0;
  for (let i = 1; i < points.length; i++) n += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return n;
}

function at(points: readonly Pt[], s: number): Pt {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (s <= d || i === points.length - 1) {
      const t = d ? Math.min(1, s / d) : 0;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    s -= d;
  }
  return points[0];
}

/** Where a hand has the needle, at its far end: card mm. */
export function needleHeld(points: readonly Pt[], u: number, colour: string): Pt {
  const [x, y] = at(points, length(points) * Math.min(1, Math.max(0, u))), [dx, dy, far] = colour === 'none' ? [0.5, -0.866, 33] : [Math.cos(-0.95), Math.sin(-0.95), 25];
  return [x + dx * far, y + dy * far];
}

/** Draws the needle at share `u` of the way along `points` (card mm), with `x` already in card mm. `held`: by a hand, which
 *  does not dip as fast as the needle does by itself: it slides along at the paper. */
export function drawNeedle(x: CanvasRenderingContext2D, points: readonly Pt[], u: number, colour: string, held = false): void {
  if (u <= 0 || u >= 1 || points.length < 2) return;
  // ('none': the needle tool, which has no thread)
  if (colour === 'none') return drawPricker(x, points, u);
  const s = length(points) * u;
  const here = at(points, s);
  const phase = (s / STITCH_MM) % 1;
  // up out of one hole, over, and down into the next: half under the paper at both ends
  const lift = held ? 0.12 : Math.sin(Math.PI * phase);
  const out = held ? 1 : 0.35 + 0.65 * lift;
  const dir = -0.95 + (held ? 0 : 0.5 * (phase - 0.5));
  const dx = Math.cos(dir), dy = Math.sin(dir);
  const tip: Pt = [here[0] + dx * lift * 2.5, here[1] + dy * lift * 7];
  const len = 24 * out;
  const eye: Pt = [tip[0] + dx * len, tip[1] + dy * len];
  x.save();
  x.lineCap = 'round';
  // its shadow falls further away the higher it is
  x.strokeStyle = 'rgba(0, 0, 0, 0.22)';
  x.lineWidth = 1.1;
  x.beginPath();
  x.moveTo(here[0] + 0.5, here[1] + 0.8);
  x.lineTo(eye[0] + 1 + lift * 4, eye[1] + 3 + lift * 6);
  x.stroke();
  // the thread from the last stitch to the eye
  const back = at(points, Math.max(0, s - STITCH_MM));
  x.strokeStyle = colour;
  x.lineWidth = 0.8;
  x.beginPath();
  x.moveTo(back[0], back[1]);
  x.quadraticCurveTo(eye[0] - 4, eye[1] + 8, eye[0] - dx * 2.2, eye[1] - dy * 2.2);
  x.stroke();
  const nx = -dy, ny = dx;
  x.fillStyle = '#aeb2b8';
  x.beginPath();
  x.moveTo(tip[0], tip[1]);
  x.lineTo(eye[0] + nx * 0.75, eye[1] + ny * 0.75);
  x.arc(eye[0], eye[1], 0.75, Math.atan2(ny, nx), Math.atan2(-ny, -nx), true);
  x.lineTo(tip[0], tip[1]);
  x.fill();
  x.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  x.lineWidth = 0.3;
  x.beginPath();
  x.moveTo(tip[0] + nx * 0.1, tip[1] + ny * 0.1);
  x.lineTo(eye[0] + nx * 0.3, eye[1] + ny * 0.3);
  x.stroke();
  x.strokeStyle = '#4d5056';
  x.lineWidth = 0.35;
  x.beginPath();
  x.moveTo(eye[0] - dx * 3, eye[1] - dy * 3);
  x.lineTo(eye[0] - dx * 1, eye[1] - dy * 1);
  x.stroke();
  x.restore();
}

/**
 * The needle tool at work: a long needle in a cork, held nearly upright, pecking its way along. Big and dark-edged, since
 * it has to be seen on white card in a small film.
 */
export function drawPricker(x: CanvasRenderingContext2D, points: readonly Pt[], u: number): void {
  const here = at(points, length(points) * u);
  const lift = 5 * Math.abs(Math.sin(u * 61));
  const dx = 0.5, dy = -0.866;
  const on = (d: number, side = 0): Pt => [here[0] + dx * d - dy * side, here[1] + dy * d - lift + dx * side];
  const shape = (pts: readonly Pt[], fill: string): void => {
    x.beginPath();
    pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
    x.closePath();
    x.fillStyle = fill;
    x.fill();
    x.strokeStyle = '#26211d';
    x.lineWidth = 0.6;
    x.stroke();
  };
  x.save();
  x.lineCap = x.lineJoin = 'round';
  // the shadow stays on the card: it is what tells how high the needle is
  x.strokeStyle = 'rgba(0, 0, 0, 0.25)';
  x.lineWidth = 4;
  x.beginPath();
  x.moveTo(here[0], here[1]);
  x.lineTo(here[0] + 22 + lift, here[1] - 9 + lift * 0.4);
  x.stroke();
  shape([on(0), on(7, 1.3), on(25, 1.3), on(25, -1.3), on(7, -1.3)], '#c3c8d0');
  shape([on(21, 4.6), on(36, 5.8), on(36, -5.8), on(21, -4.6)], '#b9824a');
  x.strokeStyle = '#ffffff';
  x.lineWidth = 0.6;
  x.beginPath();
  x.moveTo(...on(5, 0.3));
  x.lineTo(...on(20, 0.4));
  x.stroke();
  x.restore();
}
