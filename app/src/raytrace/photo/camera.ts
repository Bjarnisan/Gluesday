/**
 * The camera of a photo: where somebody would hold it over a card on a table. A ready angle says how far it leans and which lens it has;
 * the distance follows from the card, so that a stamp and a poster both fill the picture.
 */
import { reachOf } from '../../model/cardShapes';
import type { Project } from '../../model/types';
import type { CardPose } from '../../ui/pages/card3d/folded';
import type { RtCamera, V3 } from '../scene';

export interface PhotoAngle {
  id: string;
  name: string;
  about: string;
  /** Turn round the card (degrees, plus = away from the side the light comes from), lean away from straight above, and how crooked the camera is held. */
  yaw: number;
  tilt: number;
  roll: number;
  /** Angle of view along the long side (degrees): 40 is a 50 mm lens. */
  view: number;
  /** Table round the card, as a share of the picture. */
  margin: number;
  /** How far the card is off the middle, -1..1 of that margin across and down (casual.ts). */
  off?: [number, number];
  /** The point of the card in the middle of the picture, 0..1 across and down; none = all of the card shows. */
  at?: [number, number];
  /** How much of the card's width shows, with `at`. */
  span?: number;
  /** Exposure. With these the brightest part of a white card is about 245 of 255: white, and nothing on it is lost. */
  bright: number;
  /** The blur at the card's far corner, as a share of the picture's long side. */
  blur: number;
  /** What the camera takes for white: too warm (+) or too cool, and too green (+), -1..1 (casual.ts). */
  white?: [number, number];
  /** Of a card that stands: how far the light goes round with the camera, degrees, to fall on the side it looks at. */
  lit?: number;
  /** With the flash (flash.ts leaned): the phone leans so far to the right and down the picture, degrees, from where the angle has it; the card stays where it is in the picture. */
  lean?: [number, number];
  /** Through the phone's own lens, not one that was zoomed: that wide (degrees along the long side), from where the card is as large in the picture, but no nearer than so many mm. */
  own?: { view: number; nearest: number };
  /** No traces of a camera at all: neither grain nor its sharpening. */
  clean?: boolean;
  /** The person's own framing (framing.ts): further round and more askew, degrees, whichever side the light is on; so much nearer; so much
   *  larger by the lens alone; and the card moved in the picture, shares of it without zoom, plus = right and up. */
  turn?: number;
  twist?: number;
  near?: number;
  zoom?: number;
  shift?: [number, number];
}

/** The first one is what you get without choosing. */
export const ANGLES: readonly PhotoAngle[] = [
  { id: 'table', name: 'On the table', about: 'The whole card, seen from your chair', yaw: -3, tilt: 36, roll: -1.2, view: 42, margin: 0.09, bright: 0.93, blur: 0.0008 },
  { id: 'close', name: 'Close up', about: 'Near the card, its far end a little blurred', yaw: -12, tilt: 52, roll: -1, view: 36, margin: 0, at: [0.5, 0.62], span: 0.85, bright: 0.92, blur: 0.0035 },
  { id: 'above', name: 'From above', about: 'Straight down, with some table round it', yaw: 4, tilt: 3, roll: 0, view: 34, margin: 0.12, bright: 0.94, blur: 0.0004 },
  { id: 'card', name: 'Only the card', about: 'Straight down to its edges, for printing', yaw: 0, tilt: 0, roll: 0, view: 14, margin: 0, bright: 0.95, blur: 0, clean: true },
];

/** Of a card that stands: seen from the side, as one looks at it on a shelf or a table. There is no "only the card" of it. */
export const STANDING: readonly PhotoAngle[] = [
  { ...ANGLES[0], about: 'The card as it stands, seen from your chair', yaw: 0, tilt: 60, roll: -0.8, view: 30, margin: 0.12 },
  { ...ANGLES[1], about: 'Near the front, what is behind it a little blurred', yaw: -6, tilt: 62, roll: -0.8, view: 30, blur: 0.003 },
  { ...ANGLES[0], id: 'inside', name: 'Look inside', about: 'Into the open card, from behind', yaw: 154, tilt: 68, roll: 0.6, view: 32, margin: 0.09, lit: 130 },
  { ...ANGLES[2], name: 'From higher up', about: 'Down on the card, with more of the table', yaw: 4, tilt: 42, view: 32 },
];

/** Of an open pop-up card: from the front, low enough for its pieces to stand before the wall. */
const POPUP: readonly PhotoAngle[] = [
  { ...ANGLES[0], about: 'The open card, seen from your chair', yaw: -9, tilt: 60, roll: -0.8, view: 32, margin: 0.1 },
  { ...ANGLES[1], about: 'Near the pieces, the wall behind them a little blurred', yaw: -16, tilt: 68, roll: -0.8, view: 30, at: [0.5, 0.5], span: 0.7, blur: 0.003 },
  { ...ANGLES[2], name: 'From higher up', about: 'Down on the card, with more of the table', yaw: 6, tilt: 38, view: 32 },
];

/** How a folding card is photographed. `angle`: as far open as it was on the screen (nominal: 0 shut, PI lying open). */
export interface CardShot {
  pose: CardPose;
  angle?: number;
  /** Where it folds. (One looks into a card with its fold at the side; one that stands like a tent has its insides at the bottom.) */
  fold?: 'side' | 'top';
  /** It is a pop-up card, opened so far (popup/photo.ts). */
  popup?: true;
}
export const anglesOf = (shot: CardShot | null): readonly PhotoAngle[] => (shot?.popup ? POPUP : shot?.pose !== 'standing' ? ANGLES : shot.fold === 'top' ? STANDING.filter((a) => !a.lit) : STANDING);

/** Width and height of what the picture shows, mm: for the shape of the picture before anything is cut. */
export function shotSize(p: Pick<Project, 'canvas'> & Partial<Pick<Project, 'opening' | 'background' | 'layers' | 'groups'>>, shot: CardShot | null): [number, number] {
  const out = reachOf(p);
  if (out) return [out[2] - out[0], out[3] - out[1]];
  const mm = 25.4 / p.canvas.dpi, w = p.canvas.widthPx * mm, h = p.canvas.heightPx * mm;
  return shot?.pose !== 'open' || shot.popup || !p.opening ? [w, h] : p.opening.fold === 'side' ? [2 * w, h] : [w, 2 * h];
}

/** What is photographed when it is not one flat sheet (shape/standing.ts Stood). */
export interface Body {
  /** Its outline, mm: all of it is in the picture. */
  points: readonly V3[];
  /** The middle of what it shows, how wide that is, and where one stands to see it (degrees round, absent: it lies). */
  face: V3;
  wide: number;
  yaw?: number;
}

const D = Math.PI / 180;
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The camera for an angle over a card of w x h mm whose face is at height z, for a picture `aspect` wide per high.
 * `lightX` < 0: the light comes from the left; then the camera stands a little to the left as well, else the other way round: the light
 * falls across the card and shows how it lies, and the table has its sheen at the top. Against a low light it glares and the colours go
 * pale; from further round the sheen is gone.
 * `reach`: the box around the card and what sticks out of it (model/cardShapes.ts reachOf): all of that is in the picture then.
 * `more`: spots that have to be in it besides, at any height (an open door). */
export function aim(a: PhotoAngle, w: number, h: number, z: number, aspect: number, lightX = -1, body?: Body, reach?: readonly [number, number, number, number], more: readonly V3[] = []): RtCamera {
  const side = lightX > 0 && body?.yaw === undefined ? -1 : 1, yaw = ((body?.yaw ?? 0) + side * a.yaw + (a.turn ?? 0)) * D, tilt = a.tilt * D, roll = (side * a.roll + (a.twist ?? 0)) * D;
  if (a.own) {
    const { view, nearest } = a.own, plain: PhotoAngle = { ...a, own: undefined, near: undefined, zoom: undefined, shift: undefined }, far = (v: number): number => { const c = aim({ ...plain, view: v }, w, h, z, aspect, lightX, body, reach, more); return Math.hypot(...add(c.eye, c.lens!.at, -1)); };
    // (from as near as it may go the lens has to be zoomed a little: a few rounds, for the card is seen askew)
    let v = view;
    for (let i = 0; i < 4; i++) { const d = far(v); if (d >= nearest && v === view) break; v = Math.min(view, (2 * Math.atan(Math.tan((v / 2) * D) * (d / nearest))) / D); }
    return aim({ ...a, own: undefined, view: v }, w, h, z, aspect, lightX, body, reach, more);
  }
  // tilt 0 = straight down with the card's top up; canvas axes (y down)
  let out: V3 = [Math.sin(tilt) * Math.sin(yaw), Math.sin(tilt) * Math.cos(yaw), Math.cos(tilt)];
  const r0: V3 = [Math.cos(yaw), -Math.sin(yaw), 0], d0: V3 = [Math.cos(tilt) * Math.sin(yaw), Math.cos(tilt) * Math.cos(yaw), -Math.sin(tilt)];
  let right = add(mul(r0, Math.cos(roll)), d0, Math.sin(roll)), down = add(mul(d0, Math.cos(roll)), r0, -Math.sin(roll));
  if (a.lean) {
    const unit = (v: V3): V3 => mul(v, 1 / Math.hypot(...v));
    out = unit(add(add(out, right, Math.tan(a.lean[0] * D)), down, Math.tan(a.lean[1] * D)));
    right = unit(add(right, out, -dot(right, out)));
    down = unit(add(add(down, out, -dot(down, out)), right, -dot(down, right)));
  }
  const forward = mul(out, -1);
  const long = Math.tan((a.view / 2) * D), hx = aspect >= 1 ? long : long * aspect, hy = aspect >= 1 ? long / aspect : long;
  const [cx0, cy0, cx1, cy1] = reach ?? [0, 0, w, h];
  const flat = body?.points ?? [[cx0, cy0], [cx1, cy0], [cx0, cy1], [cx1, cy1]].map(([x, y]): V3 => [x, y, z]), corners = a.at || !more.length ? flat : [...flat, ...more];
  let at: V3 = body ? body.face : [w * (a.at?.[0] ?? 0.5), h * (a.at?.[1] ?? 0.5), z], dist = a.at ? ((body?.wide ?? w) * (a.span ?? 1)) / (2 * hx) : (w + h) / long;
  // all four corners in the picture, as much table on both sides: a few rounds of looking and stepping
  const off = (a.off ?? [0, 0]).map((v) => v * Math.max(0, 2 * a.margin - 0.04)); // (never nearer to the edge than 2 % of the picture)
  for (let i = 0; i < 24 && !a.at; i++) {
    const eye = add(at, out, dist);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of corners) {
      const p = add(c, eye, -1), f = dot(p, forward), x = dot(p, right) / f / hx, y = dot(p, down) / f / hy;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const move = add(mul(right, ((x0 + x1 - 2 * off[0]) * hx * dist) / 2), down, ((y0 + y1 - 2 * off[1]) * hy * dist) / 2);
    at = add(add(at, move), out, -move[2] / out[2]); // (stay in the plane of the card)
    dist *= Math.max(x1 - x0, y1 - y0) / 2 / (1 - 2 * a.margin);
  }
  // the person's own: nearer or further, and the card moved in the picture (the camera goes the other way, along the card)
  if (a.near !== undefined || a.shift) {
    dist /= a.near ?? 1;
    const [sx, sy] = a.shift ?? [0, 0], move = add(mul(right, -2 * sx * hx * dist), down, 2 * sy * hy * dist);
    at = add(add(at, move), out, -move[2] / out[2]);
  }
  const eye = add(at, out, dist);
  // the lens opening that blurs the furthest corner by just so much
  let deep = 0;
  for (const c of corners) { const f = dot(add(c, eye, -1), forward); deep = Math.max(deep, Math.abs(f - dist) / f); }
  const across = 2 * long * dist;
  // (a lens that zooms: from the same place it takes in less)
  const zoom = a.zoom ?? 1;
  return { eye, forward, right: mul(right, hx / zoom), down: mul(down, hy / zoom), lens: { radius: deep > 1e-3 ? Math.min((a.blur * across) / deep / 2, dist * 0.02) : 0, at, normal: out } };
}

/** The same camera, for a part of its picture (given in dots of a picture of W x H). */
export function partOf(c: RtCamera, W: number, H: number, p: { x: number; y: number; width: number; height: number }): RtCamera {
  const x = (2 * p.x + p.width) / W - 1, y = (2 * p.y + p.height) / H - 1;
  return { ...c, forward: add(add(c.forward, c.right, x), c.down, y), right: mul(c.right, p.width / W), down: mul(c.down, p.height / H) };
}
