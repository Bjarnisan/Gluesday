/** Draws a cut-out hand on a flat canvas over the card, with the shadow of card that is held a little above the paper. */
import type { Pt } from '../motion/handMotion';
import type { CutHand } from './cut';
import { ABOVE, JOINT, JOINT2, KNUCKLES, PX, SIDE, type Limb } from './shape';

type Ctx = CanvasRenderingContext2D;

interface Drawn { picture: HTMLCanvasElement; shadow: HTMLCanvasElement }
const drawn = new WeakMap<CutHand, Drawn>();
/** The shadow is a small soft picture: px per mm, and room round it in mm. */
const SOFT = 1, ROOM = 10;

function drawnOf(h: CutHand): Drawn {
  let d = drawn.get(h);
  if (d) return d;
  const w = 2 * SIDE * PX, height = h.picture.height;
  const picture = document.createElement('canvas');
  picture.width = w;
  picture.height = height;
  const g = picture.getContext('2d')!;
  g.drawImage(h.picture, 0, 0);
  // the folds, seen from above: every part of a bent finger has a light of its own
  g.globalCompositeOperation = 'source-atop';
  const band = (from: number, to: number, colour: string): void => {
    g.fillStyle = colour;
    g.fillRect(0, (ABOVE - to) * PX, w, (to - from) * PX);
  };
  // (the thumb is under everything: a little in the shade)
  if (!h.shape.arm && h.shape.limbs.length) band(-ABOVE * 5, ABOVE, 'rgba(60, 26, 8, 0.10)');
  if (h.shape.arm) {
    band(KNUCKLES, JOINT, 'rgba(255, 246, 230, 0.10)');
    band(JOINT, JOINT2, 'rgba(60, 26, 8, 0.05)');
    band(JOINT2, ABOVE, 'rgba(60, 26, 8, 0.11)');
  }
  const shadow = document.createElement('canvas');
  shadow.width = (2 * SIDE + 2 * ROOM) * SOFT;
  shadow.height = Math.ceil((height / PX + 2 * ROOM) * SOFT);
  const s = shadow.getContext('2d')!;
  // (drawn outside the picture, so that only its shadow is in it)
  s.shadowColor = '#000';
  s.shadowBlur = 5 * SOFT;
  s.shadowOffsetX = shadow.width * 2;
  s.drawImage(picture, ROOM * SOFT - shadow.width * 2, ROOM * SOFT, 2 * SIDE * SOFT, (height / PX) * SOFT);
  drawn.set(h, (d = { picture, shadow }));
  return d;
}

export interface Held {
  /** Where its point `touch` (mm on the hand) is, px. */
  at: Pt;
  touch: Pt;
  /** 0 = fingers up, + = to the left (rad). */
  turn: number;
  left: boolean;
  /** px per mm of the hand. */
  k: number;
  /** px above the paper. */
  lift: number;
  /** Only outside this (the piece that lies over the thumb). */
  outside?: Path2D;
  /** Only this part of the hand (two round ends and what lies between, mm on it): what is drawn a second time, over a thing that goes through it. */
  only?: Limb;
  /** Below 1: one sees through it. */
  alpha?: number;
}

export function drawFlat(x: Ctx, h: CutHand, q: Held): void {
  const { picture, shadow } = drawnOf(h);
  const m = q.left ? -1 : 1;
  const set = (dx: number, dy: number): void => {
    x.setTransform(1, 0, 0, 1, q.at[0] + dx, q.at[1] + dy);
    x.rotate(-q.turn);
    x.scale(m * q.k, q.k);
    x.translate(-q.touch[0], q.touch[1]);
  };
  x.save();
  if (q.outside) x.clip(q.outside, 'evenodd');
  if (q.only) {
    const [ax, ay, bx, by, ra, rb] = q.only, edge = new Path2D(), a = Math.atan2(ay - by, bx - ax);
    set(0, 0);
    // (round one end, over to the other, round that one; y runs down in the picture)
    edge.arc(ax, -ay, ra, a + Math.PI / 2, a + Math.PI * 1.5);
    edge.arc(bx, -by, rb, a - Math.PI / 2, a + Math.PI / 2);
    edge.closePath();
    x.clip(edge);
  }
  // (the lamp is top left, as for a lifted piece)
  set(1 + q.lift * 0.55, 2 + q.lift * 1.0);
  const alpha = q.alpha ?? 1;
  x.globalAlpha = Math.max(0.16, 0.42 - q.lift * 0.004) * alpha;
  x.drawImage(shadow, -SIDE - ROOM, -ABOVE - ROOM, shadow.width / SOFT, shadow.height / SOFT);
  x.globalAlpha = alpha;
  // the thickness of the card at the side away from the lamp
  x.shadowColor = '#a88f70';
  x.shadowBlur = 0;
  x.shadowOffsetX = 0.35 * q.k;
  x.shadowOffsetY = 0.6 * q.k;
  set(0, 0);
  x.drawImage(picture, -SIDE, -ABOVE, 2 * SIDE, picture.height / PX);
  x.restore();
}
