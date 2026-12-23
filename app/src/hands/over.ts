/** The hands of holding.ts in the program itself: cut out of card at the card's skill. Loaded only when the switch is on. */
import { paint, type Who } from './hold';
import { HandsCanvas, type Grab } from './holding';
import type { Room } from './room';

export { doorFinger, handFor } from './holding';
export { COME_MS } from './room';

export class HandsOver extends HandsCanvas {
  constructor(canvas: HTMLCanvasElement, who: Who, room: (w: number, h: number, dpr: number) => Room, ask: (now: number, dpr: number) => { lead?: Grab | null; other?: Grab | null }) {
    super(canvas, who.left, (x, left, r, pose, part, outside) => paint(x, { ...who, left }, r, pose, part, outside), room, ask);
  }
}
