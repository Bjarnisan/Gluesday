/**
 * Hot glue on the paper it lies on (GLU-165). Real photos of set hot glue: on coated board the bead stands steep and its
 * outline runs smooth; on rough, absorbent board it lies flatter, its outline wanders a few tenths of a millimetre over one to
 * three millimetres, and the thin glue at the rim is darker and warmer where the fibres took it up, with a narrow dark line.
 * Set cold it stays clear and a little warm, with a light veil only where it is really thick: over every paper it is the same clear
 * body, and only the colour seen through it changes (table.ts glue-hot-set, clear.ts skinLight, markLook.ts SET_GLUE).
 * Only new glue (GlueLayer.laid.meet): what was saved before keeps its look. PURE.
 */
import type { getPaperType } from '../../model/papers';
import { CARD, type GluedPaper } from './free';

export interface Meet {
  /** How far the outline is moved to and fro by the fibres (mm). */
  wander: number;
  /** Slope of the glue's foot (tangent of the contact angle). */
  tan: number;
  /** 0 = the paper takes nothing in (glossy), 1 = soft, open paper. */
  soak: number;
}

export interface MeetOn {
  /** The card itself. */
  base: Meet;
  /** The pieces under the glue, lowest first: rings in the layer's local mm. */
  pieces: { rings: [number, number][][]; meet: Meet }[];
  /**
   * Glue laid since its foot goes by the paper everywhere (GlueLayer.laid.foot): over the edges of pieces (over.ts) and where a
   * piece presses it out (press.ts) too, it wicks along the corner under a cut edge, and all views draw the same narrow rim.
   */
  foot?: true;
  /** And (GlueLayer.laid.shade, only with foot): a thick bead throws a soft shadow beside it, the same in every view. */
  shade?: true;
}

/** The mean of contactTan on plain card: a paper's own angle goes by it. */
export const TAN_CARD = Math.tan((48 * Math.PI) / 180);
/** What the solver of free glue wants to know of a paper. */
export const gluedOn = (m: Meet, thickMm = CARD.thickMm): GluedPaper => ({ thickMm, rough: clamp01((m.wander - 0.02) / 0.17), soak: m.soak, cool: CARD.cool, lean: m.tan / TAN_CARD });

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export function meetOf(paper: Pick<ReturnType<typeof getPaperType>, 'roughness' | 'gloss'>): Meet {
  const soak = clamp01(1 - 2.2 * paper.gloss) * (0.55 + 0.45 * paper.roughness);
  const deg = 52 + 8 * paper.gloss - 12 * soak * paper.roughness;
  return { wander: 0.02 + 0.17 * paper.roughness, tan: Math.tan((deg * Math.PI) / 180), soak };
}

function inside(rings: readonly (readonly [number, number])[][], x: number, y: number): boolean {
  let odd = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[i], [bx, by] = r[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
    }
  return odd;
}

/** Each piece's box (x0, y0, x1, y1), four numbers a piece; made again when pieces were added. */
const boxes = new WeakMap<MeetOn, Float64Array>();
function boxesOf(on: MeetOn): Float64Array {
  let b = boxes.get(on);
  if (b?.length === 4 * on.pieces.length) return b;
  boxes.set(on, (b = new Float64Array(4 * on.pieces.length)));
  on.pieces.forEach((p, i) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of p.rings) for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    // (to the sides a hair wider: where an edge crosses is a rounded number)
    b!.set([x0 - 1e-6, y0, x1 + 1e-6, y1], 4 * i);
  });
  return b;
}

/**
 * The paper at a point of the layer (local mm). Asked for hundreds of thousands of points: a piece whose box the point is
 * outside of is not walked round (the answer is the same, a crowded card under hot glue takes seconds less).
 */
export function meetAt(on: MeetOn, x: number, y: number): Meet {
  const b = boxesOf(on);
  for (let i = on.pieces.length - 1, k = 4 * i; i >= 0; i--, k -= 4) {
    if (x < b[k] || y < b[k + 1] || x > b[k + 2] || y >= b[k + 3]) continue;
    if (inside(on.pieces[i].rings, x, y)) return on.pieces[i].meet;
  }
  return on.base;
}

const unit = (i: number, j: number, salt: number): number => {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(salt, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** -1..1, smooth, about `s` mm from one value to the next. */
function noise(x: number, y: number, s: number, salt: number): number {
  const u = x / s, v = y / s, i = Math.floor(u), j = Math.floor(v);
  let a = u - i, b = v - j;
  a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
  return 2 * ((unit(i, j, salt) * (1 - a) + unit(i + 1, j, salt) * a) * (1 - b) + (unit(i, j + 1, salt) * (1 - a) + unit(i + 1, j + 1, salt) * a) * b) - 1;
}

/**
 * Where the glue's shape is read for a point of the layer (local mm): moved to and fro as the fibres under it hold the outline
 * back here and let it run on there. Height and outline move together, so the foot stays a foot. A faultless hand (God-like)
 * gets less than a third of it: the paper is still paper.
 */
export function wanderer(on: MeetOn, skill: number): (x: number, y: number) => [number, number] {
  const calm = 1 - 0.7 * clamp01((skill - 0.75) * 4);
  // (which paper: asked once per half millimetre)
  const known = new Map<number, number>();
  return (x, y) => {
    const key = Math.round(x * 2) * 100003 + Math.round(y * 2);
    let a = known.get(key);
    if (a === undefined) known.set(key, (a = meetAt(on, x, y).wander * calm));
    return [a * (noise(x, y, 2.2, 11) + 0.3 * noise(x, y, 0.9, 12)), a * (noise(x, y, 2.2, 13) + 0.3 * noise(x, y, 0.9, 14))];
  };
}

/** The paper holds the foot, not the back of the bead: all of the wander where the glue is thin, none where it is thick. */
export const atFoot = (heightMm: number): number => 1 - clamp01((heightMm - 0.35) / 0.8);

/** For a cache: all of a MeetOn that can change a map. */
export function meetKey(on: MeetOn): string {
  let h = 2166136261;
  const mix = (v: number): void => { h = Math.imul(h ^ Math.round(v * 100), 16777619); };
  const paper = (m: Meet): void => { mix(m.wander); mix(m.tan); mix(m.soak); };
  paper(on.base);
  if (on.foot) mix(7);
  if (on.shade) mix(9);
  for (const p of on.pieces) { paper(p.meet); for (const r of p.rings) for (const [x, y] of r) { mix(x); mix(y); } }
  return `${h >>> 0}`;
}
