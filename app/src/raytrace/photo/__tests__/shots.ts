/** Cards and cameras as a photo has them (RayRenderer.takePhoto), without the renderer: for the tests of framing and of who takes the photo. */
import { aim, anglesOf, ANGLES, type Body, type PhotoAngle } from '../camera';
import { casual } from '../casual';
import { framed, UNFRAMED, type Framing, type Ground } from '../framing';
import { pictureSize, type Shape } from '../job';
import type { V3 } from '../../scene';

export interface Case {
  name: string;
  w: number;
  h: number;
  top: number;
  body?: Body;
  angles: readonly PhotoAngle[];
  /** A wall or sweep behind it. */
  wall?: Ground['wall'];
}

/** A card that stands as a tent of two leaves of w x h, half open, at the middle of its own place on the table. */
function stands(w: number, h: number): Body {
  const points: V3[] = [];
  for (const [x, y] of [[0, 0], [w, 60], [w / 2, 30]]) points.push([x, y, 0.3], [x, y, h]);
  return { points, face: [w / 2, 20, h / 2], wide: w, yaw: 0 };
}

export function cardsFor(): Case[] {
  const standing = anglesOf({ pose: 'standing', fold: 'side' });
  return [
    { name: 'a lying card', w: 105, h: 148, top: 0.3, angles: ANGLES.filter((a) => !a.clean) },
    { name: 'a wide card', w: 148, h: 105, top: 0.3, angles: ANGLES.filter((a) => !a.clean) },
    { name: 'an open card', w: 210, h: 148, top: 0.3, angles: ANGLES.filter((a) => !a.clean) },
    { name: 'a standing card', w: 105, h: 90, top: 74, body: stands(105, 148), angles: standing },
    { name: 'a standing card by a wall', w: 105, h: 90, top: 74, body: stands(105, 148), angles: standing.filter((a) => !a.lit), wall: { back: [0, -1, 0], from: 260, high: 1000, half: 1500 } },
    { name: 'a pop-up card', w: 148, h: 150, top: 105, body: stands(148, 105), angles: anglesOf({ pose: 'open', popup: true }) },
  ];
}

/** The camera of shot `take`, framed so, in a picture `long` pixels along its long side. */
export function shotOf(k: Case, a: PhotoAngle, take: number, framing: Framing = UNFRAMED, long = 520, shape: Shape = 'auto'): { camera: ReturnType<typeof aim>; ground: Ground; size: { width: number; height: number } } {
  const size = pictureSize(a, k.w, k.h, long, shape), aspect = size.width / size.height;
  const plain = casual(a, 'p_test', take, { w: k.w, h: k.h, aspect, words: [], lightX: -1, standing: !!k.body });
  const camera = aim(framed(plain, framing), k.w, k.h, k.top, aspect, -1, k.body);
  const card: V3[] = k.body ? [...k.body.points] : [[0, 0, k.top], [k.w, 0, k.top], [0, k.h, k.top], [k.w, k.h, k.top]];
  return { camera, size, ground: { card, mid: k.body?.face ?? [k.w / 2, k.h / 2, k.top], wall: k.wall, ready: aim(plain, k.w, k.h, k.top, aspect, -1, k.body), zoom: framing.zoom } };
}
