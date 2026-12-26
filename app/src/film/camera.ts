/**
 * The making-of film's camera: a camera on a stand above the table. The whole card is always in the picture, and so is what
 * is being worked on, the fingers and the tool with it; it only steps back or to the side when the work would leave. Pure.
 */
export const W = 1280, H = 896;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** The point of the table in the middle of the picture, and how much larger than 1:1 it is shown. */
export interface Cam {
  x: number;
  y: number;
  z: number;
}

/** How far the table runs on beyond the 1:1 picture, so that the camera can step back. */
export const PAD = 320;
/** Room round the card, and the furthest the camera steps back. */
const ROOM = 28, EDGE = 14, FAR = 0.72;

/** Where the card lies on the table: a little above the middle, so that a hand below it is still in the picture. */
export function cardPlace(widthPx: number, heightPx: number): { x: number; y: number; w: number; h: number } {
  let h = Math.round(H * 0.72), w = Math.round((h * widthPx) / heightPx);
  if (w > W * 0.5) (w = Math.round(W * 0.5)), (h = Math.round((w * heightPx) / widthPx));
  return { x: Math.round((W - w) / 2), y: Math.round((H - h) * 0.38), w, h };
}

export const boxOf = (x: number, y: number, w: number, h: number): Box => ({ x0: x, y0: y, x1: x + w, y1: y + h });

export const union = (boxes: readonly Box[]): Box => ({
  x0: Math.min(...boxes.map((b) => b.x0)),
  y0: Math.min(...boxes.map((b) => b.y0)),
  x1: Math.max(...boxes.map((b) => b.x1)),
  y1: Math.max(...boxes.map((b) => b.y1)),
});

/** What the camera has in its picture. */
export const seenBy = (c: Cam): Box => boxOf(c.x - W / 2 / c.z, c.y - H / 2 / c.z, W / c.z, H / c.z);

export const holds = (view: Box, b: Box, slack = 0.5): boolean => b.x0 >= view.x0 - slack && b.y0 >= view.y0 - slack && b.x1 <= view.x1 + slack && b.y1 <= view.y1 + slack;

/** `v` kept between `lo` and `hi`; where there is no such room, halfway. */
const within = (v: number, lo: number, hi: number): number => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));

const roomRound = (b: Box, by: number): Box => ({ x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by });

/** What has to be seen: the card and the work, each with room round it (a sheet flush with the edge of the picture reads as cut off). */
export const mustSee = (card: Box, work: readonly Box[]): Box => union([roomRound(card, ROOM), ...work.map((b) => roomRound(b, EDGE))]);

/** `c` moved and stepped back as little as it takes to have all of `must` in the picture. */
export function holdIn(c: Cam, must: Box): Cam {
  const z = Math.max(FAR, Math.min(c.z, W / (must.x1 - must.x0), H / (must.y1 - must.y0)));
  // (and never past the end of the table)
  const at = (v: number, lo: number, hi: number, half: number, long: number): number => within(within(v, hi - half, lo + half), half - PAD, long + PAD - half);
  return { x: at(c.x, must.x0, must.x1, W / 2 / z, W), y: at(c.y, must.y0, must.y1, H / 2 / z, H), z };
}

/**
 * Where the camera goes for this work. `want`: 1 = as it stands, more = a little closer, onto `on` (never so close that the
 * card or the work is cut).
 */
export function frameFor(card: Box, work: readonly Box[], want = 1, on?: Box): Cam {
  const to = on ?? (want > 1 ? (work.length ? union(work) : card) : null);
  return holdIn({ x: to ? (to.x0 + to.x1) / 2 : W / 2, y: to ? (to.y0 + to.y1) / 2 : H / 2, z: want }, mustSee(card, work));
}

/**
 * How far the fingers and the tool of a hand go from the place it works at, mm at the hand's own size: down towards whoever
 * sits there (with scissors, with a tool, bare), to the sides and up. The palm and the arm may leave the picture.
 */
export const REACH = { cut: 100, tool: 85, hand: 50, side: 42, up: 14 } as const;

/** `b` with room for the hand that works on it. `px`: table px to a mm of the hand. */
export const withHand = (b: Box, px: number, how: 'cut' | 'tool' | 'hand'): Box => ({ x0: b.x0 - REACH.side * px, y0: b.y0 - REACH.up * px, x1: b.x1 + REACH.side * px, y1: b.y1 + REACH[how] * px });

/**
 * How high up the picture a piece is cut out, the middle of its sheet (`sheet` high; the piece `piece` high, its middle at
 * `at` on the card): about level with its spot, but never so low that the hand with the scissors below it leaves the picture.
 */
export function benchY(sheet: number, piece: number, at: number, px: number): number {
  const low = Math.min(H - sheet / 2 - 14, H - 12 - REACH.cut * px - piece / 2);
  return Math.max(sheet / 2 + 14, Math.min(low, H * 0.5 + (at - H / 2) * 0.5));
}

/** Table px to a mm of the hand, as film/hands.ts sizes it at 1:1. */
export const handPx = (mmPx: number): number => Math.min(mmPx * 0.8, (W * 0.3) / 82);
