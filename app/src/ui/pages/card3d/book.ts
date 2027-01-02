/**
 * A folded card as one sheet, posed: pure geometry. Four ordinary page scenes (scene3d of pageProject) become the two
 * panels of the folded sheet at any opening angle, lying, standing or turned over. No three.js, no DOM.
 *
 * Everything is worked out for a card that opens at the side, the "book frame": the open card's spine at x = Wc, the
 * resting panel (inside right, the back under it) on x Wc..2Wc, the swinging panel (inside left, the front under it) on
 * x 0..Wc, y from -Hc to 0, z up. A card that opens upwards is the same book turned a quarter turn: Wc is its page
 * height, Hc its page width, and the pages keep their own upright.
 */
import { fbm2D } from '../../../geometry/noise';
import { finish } from '../../../util/steps';
import { otherFaceAxis, SHEET, type FoldKind, type PageId } from '../../../model/pages';
import type { Leaf3D, Mesh3D, Scene3D, Sheet3D, Solid3D } from '../../../three/scene3d';
import type { Rim } from '../../../three/scene3d/rim';
import { marksId, nearFireOf, PAGE_BEHIND_ID, PEELS_ID } from '../../../three/scene3d/build';
import { distanceTo } from '../../../geometry/cutAway';
import { charredSide } from '../../../three/material/charSide';
import { burntLeft, exactlyOn, fireDistance } from '../../../three/scene3d/burntRim';
import type { Ring } from '../../../geometry/polygon';
import { FINE_MM } from '../../../three/scene3d/pinched';
import { isGlueMesh, type GlueMesh } from '../../../three/scene3d/glueMesh';
import { ON_FOLD_MM as AT_FOLD_MM, type DentZ, type PageDent } from './dents';
import type { LeafBend } from './leafBend';
import { onItsLegs, type Foot } from './legs';
import { leafMesh, type LeafMesh, type Steps } from './leafMesh';
import { ACROSS, acrossAt, bendsAt, onTable, overFold, parted } from './overFold';

export interface Pose {
  /** Opening angle, radians: 0 = closed, PI = lying open flat. */
  theta: number;
  /** How far the free edge trails the hinge, radians (negative while opening). */
  lag: number;
  /** 0 = lying on the table, 1 = standing (side fold: on its bottom edge; top fold: as a tent). */
  stand: number;
  /** 0 = as it lies, 1 = the closed card turned over, the back up. */
  flip: number;
  /** At rest: the resting leaves are made for this very angle (in motion they are kept while it stays within a step, poseBook). */
  still?: boolean;
}

export interface Crease {
  /** Distance of the crease from the middle of the sheet, mm, towards the resting panel. */
  off: number;
  /** Its angle against the card's side, radians, in the book frame. */
  skew: number;
}

export interface Book {
  fold: FoldKind;
  /** The page as made, mm. */
  W: number;
  H: number;
  /** Thickness of the card, mm. */
  t: number;
  pages: Record<PageId, Scene3D>;
  crease: Crease;
  /** A card that is not a rectangle: the outline of each page, page mm, y up. */
  rims?: Record<PageId, Rim>;
  /** A card with a shape that has feet to stand on (a flat foot, or a star's tips): standing in 3D paper it settles on them. */
  rests?: boolean;
  /** Its legs give so that all of its feet are on the table (Project.leggedAs, legs.ts): how unequal they are, mm. Only a card that opens upwards. */
  legs?: number;
  /** ... and its foot, where that is narrower than the card (folded.ts footOf). */
  foot?: Foot;
  /** A page that fire went through: its outline without what burnt away, page mm, y up (three/scene3d/build.ts burntRings). The
   *  burn tool writes a burn onto both faces of the board, so both pages of a panel have the hole. */
  burnt?: Partial<Record<PageId, Ring[]>>;
  /** How far a spot is from the edge of a hole that was poked in a page (up to a mm): a cut edge, no fire made it. */
  poked?: Partial<Record<PageId, (x: number, y: number) => number>>;
  /** A card that was crumpled (or has dried in waves), or the gentle bend that any card has (bentOf). */
  crumple?: Crumple;
  /** The slight bend of the leaves while the card stands (leafBend.ts). A crumpled card has a shape of its own. */
  bend?: LeafBend;
  /** Creases and puckers put on the card (dents.ts). */
  dents?: Partial<Record<PageId, PageDent>>;
  /** For a final picture (raytrace/shape/standing.ts): the round of the fold in small steps, and both panels meet in it at every angle. */
  fine?: boolean;
  /** ... and what the fold left in the board for good (raytrace/shape/foldMark.ts). */
  mark?: FoldMark;
  /** A final picture of a card with Project.rimmedAs: standing, its fold is tight and was not pressed alike all along (raytrace/shape/rims.ts). */
  crush?: { round: number; at(along: number, s: number): number };
  /** A card with Project.crossedAs: what lies over the fold goes on over the other leaf (overFold.ts). How far from it each piece of a page leaves the page, mm; 0: none. */
  bridges?: Record<PageId, (layerId: string | null | undefined) => number>;
  /** Project.crossedAs 2, a card with an outline of its own: between its leaves one sees what lies over the fold on the outside. Under an open card that is pressed flat on the table. */
  pressed?: true;
}

/** Heights, mm, at `along` the fold (alongFold) and `s` mm from the crease. */
export interface FoldMark {
  /** On the inner face only; `side`: 0 on the swinging panel, 1 on the resting one. */
  inside(side: 0 | 1, along: number, s: number): number;
  /** Of the whole board, when the card lies open; 0 at the crease. `half`: 0 the swinging one, 1 the resting one. */
  valley(half: 0 | 1, along: number, s: number): number;
  /** Within about so many mm of the crease the slope of either half grows from nothing. */
  turn: number;
  /** A card made since the fold is a soft valley (Project.softFold): the pages give over it and little of it shows as worn. */
  soft?: boolean;
}

/** The paper of a crumpled card, page by page (page mm, y up from the top edge: 0..-H). Both faces of a panel say the same. */
export interface Crumple {
  /** How far the page's face stands out from the flat panel, and where the paper there has gone to along it. */
  at: Record<PageId, (x: number, y: number) => V3>;
  /** What scene3d laid the page's own pieces on, over the flat card. */
  ground: Record<PageId, (x: number, y: number) => number>;
  /** The highest ridge of the swinging panel, mm: lying open, it rests on it. */
  top: number;
  /** It runs out towards the fold within so many mm. */
  runMm: number;
  /** For a final picture: they run out towards the crease where it really is (it can lie some mm off the middle of the sheet), not the page's edge. */
  crease?: Crease;
  /** On screen, a card with Project.creasedAs: its creases run up to the fold and over it, and the fold gives way to them (foldGives). */
  through?: boolean;
  /** Only long bends: the usual grid will do, and what is glued on leans as the card does. */
  gentle?: boolean;
}

export type V3 = [number, number, number];
/** A point and its normal, book frame or world. */
export type Map3 = (x: number, y: number, z: number, nx: number, ny: number, nz: number, p: V3, n: V3) => void;

/** How much of the sheet the fold itself takes, mm: a scored card turns in a small round, so it never closes tight. */
const ROUND_MM = 0.8;
const STEP = 0.4, FINE_STEP = 0.04;
/** The valley at the fold of the open card: its slope (radians) and how far it reaches, mm. */
const DIP = 0.13;
const DIP_MM = 3.5;
/**
 * Final picture, a card half open. Board does not turn in its round alone: on both sides it goes on bending a little (radians) over so many mm.
 * The round is so much tighter (mm) than in a shut card: a wide smooth one caught the light, a pale line right in the shade.
 */
const SOFT = 0.2, SOFT_MM = 1.2, TIGHTER = 0.58;
/**
 * ... but a card with the mark of its fold, half open, turns over a soft valley 1 to 2 mm wide: the round is so much wider at a right angle, and both
 * halves come into it gently (no sharp edge in it anywhere: that is a bright or a dark line down the card). The resting half gives over GIVE_MM.
 */
const VALLEY_MM = 1.6, GIVE_MM = 0.5;
/** ... and lying open so much wider, against what the fold left in the board (FoldMark.turn): both halves turn alike. */
const WIDER = 0.9;
/**
 * The creases of a crumpled card run out towards the fold, so that its two panels meet: within so many mm. The heights, the
 * outline and what lifts the turned panel (placer) all by the same measure: so no ridge ever goes under the table.
 */
const FOLD_MM = 20;
/** ... and where the fold gives way to them (foldGives; photos: raytrace/shape/standing.ts) they come so close to it, and it gives so much. */
export const CLOSE_MM = 7, GIVES = 0.8;

export const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

type Page = Pick<Book, 'fold' | 'W' | 'H'>;
/** How far a place on a page is from the fold, mm. */
export function fromFold(b: Page, page: PageId, x: number, y: number): number {
  if (b.fold === 'top') return page === 'inside-left' ? b.H + y : -y;
  return page === 'inside-left' || page === 'back' ? b.W - x : x;
}

/** The same place on the other side of the paper: top and bottom change places on the panel that opens upwards, else left and right. */
const overTop = (b: Page, page: PageId): boolean => otherFaceAxis(b.fold, page) === 'y';
/** How far down the fold a place on a page is: y of the book frame, 0 to -Hc. */
export const alongFold = (b: Page, page: PageId, x: number, y: number): number => {
  const turned = SHEET[b.fold].turned.includes(page);
  return b.fold === 'top' ? (turned ? -x : x - b.W) : turned ? -b.H - y : y;
};
/** How far it is to where the creases of a crumpled card run out: the page's edge at the fold, or the crease itself. */
export function runOut(b: Page, page: PageId, x: number, y: number, crease?: Crease): number {
  const s = fromFold(b, page, x, y);
  if (!crease) return s;
  const off = crease.off + Math.tan(crease.skew) * (alongFold(b, page, x, y) + (b.fold === 'side' ? b.H : b.W) / 2);
  return page === 'front' || page === 'inside-left' ? s + off : s - off;
}
export const behind = (b: Page, page: PageId, x: number, y: number): [number, number] => (overTop(b, page) ? [x, -b.H - y] : [b.W - x, y]);

/**
 * From what each page alone says of itself: its heights (never negative, lying on its lowest point) and how its outline is moved.
 * The page that faces up in the closed card speaks for the panel, its other side is the same paper turned over.
 */
export function crumpleOf(b: Page, height: Record<PageId, (x: number, y: number) => number>, shift: Record<PageId, (x: number, y: number) => [number, number]>, runMm = FOLD_MM, crease?: Crease): Crumple {
  const face = (page: 'front' | 'inside-right') => (x: number, y: number): V3 => {
    const s = runOut(b, page, x, y, crease), k = ease(s / runMm);
    if (k <= 0) return [0, 0, 0];
    // (close to the fold the paper is dented, but not drawn along)
    const [dx, dy] = shift[page](x, y), e = crease ? ease(s / FOLD_MM) : k;
    return [k * height[page](x, y), e * dx, e * dy];
  };
  const under = (page: PageId, of: (x: number, y: number) => V3) => (x: number, y: number): V3 => {
    const [h, dx, dy] = of(...behind(b, page, x, y));
    return overTop(b, page) ? [-h, dx, -dy] : [-h, -dx, dy];
  };
  const front = face('front'), right = face('inside-right');
  let top = 0;
  for (let y = 0; y >= -b.H; y -= 2) for (let x = 0; x <= b.W; x += 2) top = Math.max(top, height.front(x, y));
  return { at: { front, 'inside-right': right, 'inside-left': under('inside-left', front), back: under('back', right) }, ground: height, top, runMm, crease };
}

/** Under the panel that swings the other one is held down: it bends less, so nothing inside is touched when the card is shut. */
const HELD_DOWN = 0.5;
/** The bend of a card that was never crumpled. `height`: its panel on the table, mm, y up; the page scenes are made on a flat card. */
export function bentOf(b: Page, height: (x: number, y: number) => number): Crumple {
  const none = () => 0, still = (): [number, number] => [0, 0], held = (x: number, y: number) => HELD_DOWN * height(x, y);
  const all = <T>(v: T): Record<PageId, T> => ({ front: v, 'inside-left': v, 'inside-right': v, back: v });
  // (the scored fold is straight: the bend grows from there over most of the panel)
  return { ...crumpleOf(b, { ...all(height), 'inside-right': held }, all(still), 0.7 * (b.fold === 'side' ? b.W : b.H)), ground: all(none), gentle: true };
}

/** The page as the book frame sees it: its width (from the fold to the free edge) and its length along the fold. */
export const bookSize = (b: Pick<Book, 'fold' | 'W' | 'H'>): { Wc: number; Hc: number } => (b.fold === 'side' ? { Wc: b.W, Hc: b.H } : { Wc: b.H, Hc: b.W });

/** The swinging panel: the resting panel's frame in, the posed frame out (both the book frame). */
function swing(b: Book, pose: Pose): Map3 {
  const { t, crease } = b;
  const { Wc, Hc } = bookSize(b);
  const cs = Math.cos(crease.skew), sn = Math.sin(crease.skew);
  // the crease: through (Wc + off, -Hc / 2), along d; n points into the swinging panel
  const cx = Wc + crease.off, cy = -Hc / 2;
  const d = [sn, cs], n = [-cs, sn];
  const max = Wc * 1.25;
  const STEP_MM = b.fine ? FINE_STEP : STEP;
  const count = Math.ceil(max / STEP_MM) + 2;
  // (tables: a moving card asks for hundreds of thousands of points a picture)
  const px = new Float64Array(count), pz = new Float64Array(count), pc = new Float64Array(count), ps = new Float64Array(count);
  const soft = b.fine ? SOFT * Math.sin(pose.theta) : 0;
  const eased = b.fine && !!b.mark?.soft;
  const round = b.crush && pose.stand > 0 ? b.crush.round : b.fine ? ROUND_MM - TIGHTER * Math.sin(pose.theta) + (b.mark ? WIDER * b.mark.turn * (pose.theta / Math.PI) ** 4 : 0) + (b.mark?.soft ? VALLEY_MM * Math.sin(pose.theta) : 0) : ROUND_MM;
  const angle = (s: number): number => {
    const k = eased ? ease(s / round) : Math.min(1, s / round);
    // (open, the sheet dips into its fold: a scored crease never irons out)
    return Math.PI - (Math.PI - pose.theta) * k + pose.lag * Math.min(1.3, s / Wc) ** 2 - (DIP * Math.exp(-s / DIP_MM) * (pose.theta / Math.PI) + soft * Math.exp(-s / SOFT_MM)) * k;
  };
  for (let i = 0; i < count; i++) {
    const at = angle(i * STEP_MM);
    pc[i] = Math.cos(at);
    ps[i] = Math.sin(at);
    if (i) {
      const mid = angle((i - 0.5) * STEP_MM);
      px[i] = px[i - 1] + Math.cos(mid) * STEP_MM;
      pz[i] = pz[i - 1] + Math.sin(mid) * STEP_MM;
    }
  }
  return (x, y, z, nx, ny, nz, p, q) => {
    const rx = x - cx, ry = y - cy;
    const along = rx * d[0] + ry * d[1];
    const a = rx * n[0] + ry * n[1];
    let X: number, Z: number, c: number, s: number;
    if (a <= 0) {
      // at or behind the crease: stays with the resting panel
      c = -1;
      s = 0;
      X = -a;
      Z = 0;
    } else {
      const u = Math.min(a, max) / STEP_MM;
      const i = Math.floor(u), w = u - i;
      X = px[i] + (px[i + 1] - px[i]) * w;
      Z = pz[i] + (pz[i + 1] - pz[i]) * w;
      c = pc[i] + (pc[i + 1] - pc[i]) * w;
      s = ps[i] + (ps[i + 1] - ps[i]) * w;
    }
    const out = -(X + z * s);
    p[0] = cx + d[0] * along + n[0] * out;
    p[1] = cy + d[1] * along + n[1] * out;
    p[2] = t + Z - z * c;
    const na = nx * n[0] + ny * n[1], nd = nx * d[0] + ny * d[1];
    const mo = -(c * na + s * nz);
    q[0] = d[0] * nd + n[0] * mo;
    q[1] = d[1] * nd + n[1] * mo;
    q[2] = s * na - c * nz;
  };
}

/**
 * How far either panel is pushed out at the fold by its own creases, mm, every STEP mm down it: [the swinging one (without what lifts it when it
 * lies open), the resting one, out along its back]. Once for a card.
 */
const PUSH_STEP_MM = 0.5;
const pushesOf = new WeakMap<Crumple, [Float32Array, Float32Array]>();
function pushes(b: Book): [Float32Array, Float32Array] {
  const c = b.crumple!;
  let had = pushesOf.get(c);
  if (!had) {
    const { Hc } = bookSize(b), n = Math.ceil(Hc / PUSH_STEP_MM) + 1, one = panelSpan(b, 'front').edgeX, two = panelSpan(b, 'inside-right').edgeX, here = onPage(b, 'front'), there = onPage(b, 'inside-right');
    const at = (k: number): number => -Math.min(Hc, k * PUSH_STEP_MM);
    had = [Float32Array.from({ length: n }, (_, k) => c.ground.front(...here(one(at(k)), at(k)))), Float32Array.from({ length: n }, (_, k) => -c.ground['inside-right'](...there(two(at(k)), at(k))))];
    pushesOf.set(c, had);
  }
  return had;
}
/**
 * The creases of a crumpled card go on over its fold (Crumple.through): along the crease both panels are moved by one and the same way, so that each lies as
 * high there as its own creases want it, as nearly as both can have their way; within CLOSE_MM of it a panel goes over from that to its own height. As a photo
 * has it (raytrace/shape/standing.ts pushed). In the frame of the placers, before the card is stood up. `n` (a face's normal there) leans along.
 */
function foldGives(b: Book, page: PageId, theta: number, move: Map3, lay: Map3): Map3 | null {
  if (!b.crumple?.through || b.fine) return null;
  const { Wc, Hc } = bookSize(b), [front, right] = pushes(b), q: V3 = [0, 0, 0], a: V3 = [0, 0, 0];
  // (out of the front; the resting panel's back looks straight down)
  move(Wc / 2, -Hc / 2, 0, 0, 0, -1, q, a);
  const dot = -a[2], EASY = 1.12, det = EASY * EASY - dot * dot, swung = (b.crumple.top * theta) / Math.PI, last = front.length - 1.001;
  const push = (x: number, y: number, out: V3): boolean => {
    const w = 1 - ease(runOut(b, page, x, y, b.crease) / CLOSE_MM);
    if (w <= 0) return (out[0] = out[1] = out[2] = 0), false;
    const at = Math.min(last, Math.max(0, -alongFold(b, page, x, y) / PUSH_STEP_MM)), i = Math.floor(at), k = at - i;
    const u = front[i] + (front[i + 1] - front[i]) * k - swung, v = right[i] + (right[i + 1] - right[i]) * k;
    const s = (w * GIVES * (EASY * u - dot * v)) / det, t = (w * GIVES * (EASY * v - dot * u)) / det;
    out[0] = s * a[0]; out[1] = s * a[1]; out[2] = s * a[2] - t;
    return true;
  };
  const g: V3 = [0, 0, 0], lo: V3 = [0, 0, 0], hi: V3 = [0, 0, 0], off: V3 = [0, 0, 0], way: V3 = [0, 0, 0], E = 0.4;
  return (x, y, z, nx, ny, nz, p, n) => {
    lay(x, y, z, nx, ny, nz, p, n);
    if (!push(x, y, g)) return;
    for (let i = 0; i < 3; i++) p[i] += g[i];
    // the face leans with it: what the push grows by along the page is taken off the normal
    const mx = n[0], my = n[1], mz = n[2];
    for (let d = 0; d < 2; d++) {
      const ex = 1 - d, ey = d;
      push(x - E * ex, y - E * ey, lo);
      push(x + E * ex, y + E * ey, hi);
      const grow = ((hi[0] - lo[0]) * mx + (hi[1] - lo[1]) * my + (hi[2] - lo[2]) * mz) / (2 * E);
      lay(x, y, z, ex, ey, 0, off, way);
      for (let i = 0; i < 3; i++) n[i] -= grow * way[i];
    }
    const l = Math.sqrt(mx * mx + my * my + mz * mz) / (Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1);
    for (let i = 0; i < 3; i++) n[i] *= l;
  };
}

/** How much of their bend the leaves have (leafBend.ts): only as far as the card stands, and nothing near shut, where they would meet. */
const bentBy = (pose: Pose): number => pose.stand * ease(pose.theta / 0.7);
/** Their bend at that pose; a tent's legs give besides (legs.ts). */
const bendOf = (b: Book, pose: Pose, amp: number): LeafBend | undefined => {
  if (!(amp > 0)) return undefined;
  // (a crumpled card has a shape of its own and no bend; that its legs give is another matter)
  const bend = b.crumple && !b.crumple.gentle ? undefined : b.bend;
  return b.legs !== undefined ? onItsLegs(b, b.legs, pose.theta, bend) : bend;
};

/** Page coordinates (x, y, height above that page's face) -> the posed book frame. */
function placer(b: Book, page: PageId, move: Map3, pose: Pose): Map3 {
  const open = pose.theta / Math.PI;
  const { t, fold, W, H } = b;
  const { Wc, Hc } = bookSize(b);
  // (a final picture has the valley right in the crease, also where that runs a little askew)
  const askew = b.fine ? Math.tan(b.crease.skew) : 0;
  const tn: V3 = [0, 0, 0];
  const flat = b.fine ? open : 1;
  const soft = b.fine ? SOFT * Math.sin(pose.theta) : 0;
  const { mark } = b, inner = page === 'inside-left' || page === 'inside-right', half = page === 'inside-left' || page === 'front' ? 0 : 1;
  // (round only when it lies open: half open the board turns in a tight round)
  const turn = mark ? Math.max(mark.turn * open ** 4, mark.soft && b.fine ? GIVE_MM * Math.sin(pose.theta) : 0) : 0, late = (far: number): number => (turn > 1e-3 ? Math.exp(-far / turn) : 0);
  const kept = (x: number, y: number, face: boolean): number => {
    const s = Math.max(0, runOut(b, page, x, y, b.crease)), along = alongFold(b, page, x, y);
    return (inner ? 1 : -1) * open ** 4 * mark!.valley(half, along, s) + (face ? mark!.inside(page === 'inside-left' ? 0 : 1, along, s) : 0);
  };
  const turned = SHEET[fold].turned.includes(page);
  // (a crumpled panel turned over lies on what was its highest ridge)
  const rest = b.crumple && (page === 'front' || page === 'inside-left') ? b.crumple.top * open * (page === 'front' ? -1 : 1) : 0;
  const amp = bentBy(pose), bend = bendOf(b, pose, amp), lean: [number, number] = [0, 0];
  // (the outside of a standing card's fold: the front is the leaf that turns)
  const crushed = page === 'front' && pose.stand > 0 ? b.crush : undefined;
  const joint = foldPush(b, page, move);
  const lay: Map3 = (ox, oy, over, onx, ony, nz, p, n) => {
    let h = rest ? over + rest * ease(runOut(b, page, ox, oy, b.crumple!.crease) / b.crumple!.runMm) : over;
    const near = joint ? joint.near(ox, oy) : 0, [mine, shared, level] = near ? joint!.at(ox, oy, near) : NO_JOINT;
    h -= mine;
    if (mark) {
      // (the face only: the other rim of the board's cut edge belongs to the back)
      const E = 0.02, face = inner && over > -0.5 * t;
      h += kept(ox, oy, face);
      onx -= (nz * (kept(ox + E, oy, face) - kept(ox - E, oy, face))) / (2 * E);
      ony -= (nz * (kept(ox, oy + E, face) - kept(ox, oy - E, face))) / (2 * E);
    }
    if (crushed && ox < 2) {
      const E = 0.02, at = (x: number, y: number): number => crushed.at(alongFold(b, page, x, y), fromFold(b, page, x, y));
      h += at(ox, oy);
      onx -= (nz * (at(ox + E, oy) - at(ox - E, oy))) / (2 * E);
      ony -= (nz * (at(ox, oy + E) - at(ox, oy - E))) / (2 * E);
    }
    // as the page lies on the sheet, then the book frame's way up
    const px = turned ? W - ox : ox, py = turned ? -H - oy : oy;
    const pnx = turned ? -onx : onx, pny = turned ? -ony : ony;
    const top = fold === 'top';
    const x = top ? -py : px, y = top ? px - W : py;
    let nx = top ? -pny : pnx, ny = top ? pnx : pny, nz2 = nz;
    if (bend) {
      // (towards the outside: along the face of the front and the back, against that of the two insides)
      const out = inner ? -amp : amp;
      h += out * bend(page, x, y, lean);
      nx -= nz * out * lean[0];
      ny -= nz * out * lean[1];
      // (the length of the normal is made 1 again, without a slow Math.hypot at every point of a swing)
      if (nz) { const k = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= k; ny *= k; nz2 *= k; }
    }
    if (page === 'inside-right') {
      // the resting panel's side of the valley
      const far = Math.max(0, x - b.crease.off - askew * (y + Hc / 2)), fall = Math.exp(-far / DIP_MM) * open, near = soft && Math.exp(-far / SOFT_MM);
      p[0] = Wc + x; p[1] = y; p[2] = t + h + DIP * DIP_MM * (flat - fall) - DIP * open * turn * (1 - late(far)) + soft * (SOFT_MM * (1 - near) - turn * (1 - late(far)));
      const mx = nx - (DIP * (fall - open * late(far)) + soft * (near - late(far))) * nz2, len = Math.sqrt(mx * mx + ny * ny + nz2 * nz2) || 1;
      n[0] = mx / len; n[1] = ny / len; n[2] = nz2 / len;
    } else if (page === 'back') {
      // (the same sheet seen from below: it rises with the valley too)
      const far = Math.max(0, Wc - x - b.crease.off - askew * (y + Hc / 2)), fall = Math.exp(-far / DIP_MM) * open, near = soft && Math.exp(-far / SOFT_MM);
      p[0] = Wc + (Wc - x); p[1] = y; p[2] = -h + DIP * DIP_MM * (flat - fall) - DIP * open * turn * (1 - late(far)) + soft * (SOFT_MM * (1 - near) - turn * (1 - late(far)));
      const mx = -nx + (DIP * (fall - open * late(far)) + soft * (near - late(far))) * nz2, len = Math.sqrt(mx * mx + ny * ny + nz2 * nz2) || 1;
      n[0] = mx / len; n[1] = ny / len; n[2] = -nz2 / len;
    } else {
      // the swinging panel: inside left lies face up on it, the front face down under it
      const front = page === 'front';
      tn[0] = front ? -nx : nx; tn[1] = ny; tn[2] = front ? -nz2 : nz2;
      move(front ? Wc - x : x, y, front ? -t - h : h, tn[0], tn[1], tn[2], p, n);
    }
    if (shared || level) for (let i = 0; i < 3; i++) p[i] += shared * joint!.by[i] + level * joint!.out[i];
  };
  return foldGives(b, page, pose.theta, move, lay) ?? lay;
}

/** Within so many mm of the fold a panel goes over from its own height to what it has in common with the other. */
const JOINT_MM = 7, JOINT_EASE = 0.2, NO_JOINT: readonly [number, number, number] = [0, 0, 0];
/**
 * Where a crease goes through both leaves (dents.ts atFold) it meets itself at the fold: what is out on the one page is in on the page across it. Shut, that
 * is one and the same way, and the fold goes with it. Half open it is two, so along the fold both panels are moved by one and the same vector, the one that
 * gives either its height as nearly as both can have theirs (as the fold of a crumpled card, raytrace/shape/standing.ts pushed). Lying open there is none:
 * the fold stays straight, and the crease comes down to it from either side. A crease that runs straight over the fold of the open card is out on both pages: lying
 * open the fold goes with it, half open as far as both can, and shut it is pressed flat. Undefined: no crease there.
 */
function foldPush(b: Book, page: PageId, move: Map3): { near: (x: number, y: number) => number; at: (x: number, y: number, near: number) => readonly [number, number, number]; by: V3; out: V3 } | undefined {
  const out = b.dents?.[page]?.atFold;
  if (!out) return undefined;
  const { Wc, Hc } = bookSize(b), way = page === 'inside-left' || page === 'inside-right' ? 1 : -1, q: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
  // (the swinging panel's normal, away from the round of the fold; the resting one's is straight up or down)
  move(Wc / 2, -Hc / 2, 0, 0, 0, way, q, n);
  const together = 1 + n[2] * way, level = together / (together * together + JOINT_EASE * (1 - together / 2)), apart = 1 - n[2] * way, share = ((page === 'front' || page === 'inside-left' ? 1 : -1) * apart) / (apart * apart + JOINT_EASE), [ex, ey] = OUTWARD[b.fold][page];
  return {
    near: (x, y) => 1 - ease(runOut(b, page, x, y, b.crease) / JOINT_MM),
    // (what is taken off its own height, what is given along `by`, and what along `out`)
    at: (x, y, near) => { const s = runOut(b, page, x, y, b.crease), fx = x - s * ex, fy = y - s * ey, open = near * out.open(fx, fy); return [(s < -AT_FOLD_MM ? -near : near) * out.shut(fx, fy) + open, near * out.both(fx, fy), open]; },
    by: [share * n[0], share * n[1], share * (n[2] - way)],
    out: [level * n[0], level * n[1], level * (n[2] + way)],
  };
}

/** Turns (a, b) of a point by `r` about (oa, ob), in place. */
function spin(v: V3, i: 0 | 1 | 2, j: 0 | 1 | 2, oi: number, oj: number, r: number): void {
  const c = Math.cos(r), s = Math.sin(r), di = v[i] - oi, dj = v[j] - oj;
  v[i] = oi + di * c - dj * s;
  v[j] = oj + di * s + dj * c;
}

/** The pose of the whole card after the fold: standing up or turned over. Book frame in and out. */
function carry(b: Book, pose: Pose): (p: V3, n: V3) => void {
  const { Wc, Hc } = bookSize(b);
  const { stand, flip } = pose;
  return (p, n) => {
    if (flip > 0) {
      // turned over sideways, about the upright middle line of the closed card: a top fold stays at the top
      const [i, at] = b.fold === 'side' ? ([0, 1.5 * Wc] as const) : ([1, -Hc / 2] as const);
      spin(p, i, 2, at, b.t, Math.PI * flip);
      spin(n, i, 2, 0, 0, Math.PI * flip);
    }
    if (stand <= 0) return;
    if (b.fold === 'side') {
      // on its bottom edge
      spin(p, 1, 2, -Hc, 0, (stand * Math.PI) / 2);
      spin(n, 1, 2, 0, 0, (stand * Math.PI) / 2);
      p[1] += (Hc / 2) * stand;
    } else {
      // a tent: the fold on top, both free edges on the table
      // (the resting panel ends half the opening off the upright, so the other one stands as steep on its side)
      const r = (-(Math.PI + pose.theta) / 2) * stand;
      spin(p, 0, 2, Wc, b.t, r);
      spin(n, 0, 2, 0, 0, r);
    }
  };
}

/** Book frame -> world (the top fold is the book turned a quarter turn). */
function world(b: Book, p: V3, n: V3): void {
  if (b.fold === 'side') return;
  const x = p[0], y = p[1], nx = n[0], ny = n[1];
  p[0] = y + b.W;
  p[1] = -x;
  n[0] = ny;
  n[1] = -nx;
}

/** Where a posed card has each page: its coordinates (x, y up, height over its face) to the world. Not yet put down on the table. */
export function placedPages(b: Book, pose: Pose): (page: PageId) => Map3 {
  const move = swing(b, pose), after = carry(b, pose);
  return (page) => {
    const f = placer(b, page, move, pose);
    return (x, y, z, nx, ny, nz, p, n) => {
      f(x, y, z, nx, ny, nz, p, n);
      after(p, n);
      world(b, p, n);
    };
  };
}

/** What of a page's mesh never changes with the pose, worked out once: its height over the page and its flat coordinates. */
interface Flat { dent: Lift['dent']; h: Float32Array; at: Float32Array | null; lean: Float32Array | null; dented: Float32Array | null; inkXY: Float32Array; onLeaf: Float32Array }
/** The height over the page. `now`: a crumpled card, where the place itself has gone to. */
export interface Lift { (x: number, y: number, z: number): number; now?: (x: number, y: number) => V3; gentle?: boolean; /** The page's creases, mm (already in the height). */ dent?: (x: number, y: number) => number }
/** Heights of what lies on a page of the flat scene, over the page's face. */
export function liftOf(b: Book, page: PageId): Lift {
  const { t } = b, own = b.crumple?.ground[page], now = b.crumple?.at[page];
  const lift: Lift = own && now ? (x, y, z) => z - t - own(x, y) + now(x, y)[0] : (_x, _y, z) => z - t;
  if (now) lift.now = now;
  lift.gentle = b.crumple?.gentle;
  return dentedLift(b, page, lift);
}
/** A lift with the page's creases and puckers on top. The panel itself has nothing else: `(_x, _y, z) => z`. */
function dentedLift(b: Book, page: PageId, lift: Lift): Lift {
  const own = b.dents?.[page];
  if (!own) return lift;
  const dented: Lift = (x, y, z) => lift(x, y, z) + own.z(x, y);
  dented.now = lift.now;
  dented.gentle = lift.gentle;
  dented.dent = own.z;
  return dented;
}
/** How a face leans at a spot of a page that has a crease there: read close, the ridge is narrow. */
export const dentSlope = (dent: DentZ, x: number, y: number): [number, number] => {
  // (on the fold a ridge becomes a valley, and the joint takes that step away, foldPush: there it leans as its own side does)
  const z = dent.beside?.(x, y) ?? dent;
  return [(z(x + 0.2, y) - z(x - 0.2, y)) / 0.4, (z(x, y + 0.2) - z(x, y - 0.2)) / 0.4];
};
/** Half the way over which a slope is read, mm. */
const E = 0.6;
export const slopeAt = (now: (x: number, y: number) => V3, x: number, y: number): [number, number] => [(now(x + E, y)[0] - now(x - E, y)[0]) / (2 * E), (now(x, y + E)[0] - now(x, y - E)[0]) / (2 * E)];
const flatOf = new WeakMap<Float32Array, Flat>();
function flat(src: Float32Array, lift: Lift, page: PageId): Flat {
  let made = flatOf.get(src);
  if (made && made.dent === lift.dent) return made;
  // where each point lay on its own page: what ink is placed by (Mesh3D.inkXY), and what light through paper is worked out in (onLeaf)
  made = { dent: lift.dent, dented: lift.dent ? new Float32Array((src.length / 3) * 2) : null, h: new Float32Array(src.length / 3), at: lift.now && !lift.gentle ? new Float32Array((src.length / 3) * 2) : null, lean: lift.now && lift.gentle ? new Float32Array((src.length / 3) * 2) : null, inkXY: new Float32Array((src.length / 3) * 2), onLeaf: new Float32Array((src.length / 3) * 4) };
  const leaf = LEAF_ORDER.indexOf(page) + 1;
  for (let i = 0, k = 0; i < src.length; i += 3, k++) {
    made.h[k] = lift(src[i], src[i + 1], src[i + 2]);
    if (made.at) {
      const [, dx, dy] = lift.now!(src[i], src[i + 1]);
      made.at[2 * k] = src[i] + dx;
      made.at[2 * k + 1] = src[i + 1] + dy;
    }
    if (made.lean) made.lean.set(slopeAt(lift.now!, src[i], src[i + 1]), 2 * k);
    if (made.dented) made.dented.set(dentSlope(lift.dent!, src[i], src[i + 1]), 2 * k);
    made.inkXY[2 * k] = src[i];
    made.inkXY[2 * k + 1] = src[i + 1];
    made.onLeaf[4 * k] = src[i];
    made.onLeaf[4 * k + 1] = src[i + 1];
    made.onLeaf[4 * k + 2] = leaf;
    made.onLeaf[4 * k + 3] = made.h[k];
  }
  flatOf.set(src, made);
  return made;
}

function mapped<M extends { position: Float32Array; normal: Float32Array }>(mesh: M, lift: Lift, f: Map3, page: PageId): M {
  const position = new Float32Array(mesh.position.length), normal = new Float32Array(mesh.normal.length);
  const p: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
  const src = mesh.position, sn = mesh.normal;
  const { h, at, lean, dented, inkXY, onLeaf } = flat(src, lift, page);
  for (let i = 0, k = 0; i < src.length; i += 3, k++) {
    let nx = lean ? sn[i] - lean[2 * k] * sn[i + 2] : sn[i], ny = lean ? sn[i + 1] - lean[2 * k + 1] * sn[i + 2] : sn[i + 1];
    if (dented) (nx -= dented[2 * k] * sn[i + 2]), (ny -= dented[2 * k + 1] * sn[i + 2]);
    f(at ? at[2 * k] : src[i], at ? at[2 * k + 1] : src[i + 1], h[k], nx, ny, sn[i + 2], p, n);
    if (lean || dented) {
      const l = 1 / Math.hypot(n[0], n[1], n[2]);
      n[0] *= l; n[1] *= l; n[2] *= l;
    }
    position[i] = p[0]; position[i + 1] = p[1]; position[i + 2] = p[2];
    normal[i] = n[0]; normal[i + 1] = n[1]; normal[i + 2] = n[2];
  }
  return { inkXY, onLeaf, ...mesh, position, normal };
}

/** The part of a sheet that lies past the fold. */
const overId = (id: string): string => `${id}~over the fold`;
/** Where a page is, with all that lifts it, point by point as mapped() does it for a mesh. Heights from the table of the flat card. */
function wholePage(b: Book, page: PageId, f: Map3): Map3 {
  const lift = liftOf(b, page), { now, dent, gentle } = lift;
  return (x, y, z, nx, ny, nz, p, n) => {
    const h = lift(x, y, z), at = now && !gentle ? now(x, y) : null;
    for (const [sx, sy] of [...(now && gentle ? [slopeAt(now, x, y)] : []), ...(dent ? [dentSlope(dent, x, y)] : [])]) (nx -= sx * nz), (ny -= sy * nz);
    f(at ? x + at[1] : x, at ? y + at[2] : y, h, nx, ny, nz, p, n);
  };
}

/** A posed mesh moved once more. */
function turned<M extends { position: Float32Array; normal: Float32Array }>(mesh: M, f: Map3): M {
  const position = new Float32Array(mesh.position.length), normal = new Float32Array(mesh.normal.length);
  const p: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
  const a = mesh.position, b = mesh.normal;
  for (let i = 0; i < a.length; i += 3) {
    f(a[i], a[i + 1], a[i + 2], b[i], b[i + 1], b[i + 2], p, n);
    position[i] = p[0]; position[i + 1] = p[1]; position[i + 2] = p[2];
    normal[i] = n[0]; normal[i + 1] = n[1]; normal[i + 2] = n[2];
  }
  return { ...mesh, position, normal };
}

/** From coordinates on a page turned the book's way (across from the fold, along it) to the page's own. */
export function onPage(b: Page, page: PageId): (x: number, y: number) => [number, number] {
  const { W, H, fold } = b, turned = SHEET[fold].turned.includes(page);
  return (x, y) => {
    const [px, py] = fold === 'side' ? [x, y] : [y + W, -x];
    return turned ? [W - px, -H - py] : [px, py];
  };
}

/** Where a page ends at the crease and at its outer side: x turned the book's way, at height y. */
export function panelSpan(b: Book, page: PageId): { edgeX: (y: number) => number; outerX: number } {
  const { crease } = b, { Wc, Hc } = bookSize(b);
  // the crease in sheet terms: x from the spine, at height y
  const xc = (y: number) => crease.off + Math.tan(crease.skew) * (y + Hc / 2);
  if (page === 'inside-right') return { edgeX: xc, outerX: Wc };
  // (the back's own page runs the other way across: from the spine out to the side it is read from)
  if (page === 'back') return { edgeX: (y) => Wc - xc(y), outerX: 0 };
  if (page === 'inside-left') return { edgeX: (y) => Wc + xc(y), outerX: 0 };
  return { edgeX: (y) => -xc(y), outerX: Wc };
}

/** The paper within this of the fold is drawn along to where the crease really is, mm. */
const DRAWN_MM = 20;
/** Away from the fold, on each page. */
const OUTWARD: Record<FoldKind, Record<PageId, [number, number]>> = { side: { front: [1, 0], 'inside-right': [1, 0], 'inside-left': [-1, 0], back: [-1, 0] }, top: { front: [0, -1], 'inside-right': [0, -1], back: [0, -1], 'inside-left': [0, 1] } };
/** A panel with an outline of its own: ends at the crease, `past` mm beyond it. `fine`: leafMesh.ts, by the page as it was drawn. */
export function leafPanel(b: Book, page: PageId, steps: Steps, past = 0, fine?: Parameters<typeof leafMesh>[6]): LeafMesh | null {
  const m = leafMesh(page, b.fold, b.W, b.H, b.burnt?.[page] ?? b.rims?.[page].rings ?? [[[0, 0], [0, -b.H], [b.W, -b.H], [b.W, 0]]], steps, fine);
  if (!m) return null;
  for (let i = 0; i < m.xy.length; i += 2) [m.xy[i], m.xy[i + 1]] = drawnAlong(b, page, m.xy[i], m.xy[i + 1], past);
  return m;
}
/** Where a spot of the page goes when the paper near the fold is drawn along to where the crease really is (leafPanel). */
function drawnAlong(b: Book, page: PageId, x: number, y: number, past = 0): [number, number] {
  const s = fromFold(b, page, x, y);
  if (s > DRAWN_MM) return [x, y];
  const by = (s - runOut(b, page, x, y, b.crease) - past) * (1 - ease(s / DRAWN_MM)), [ex, ey] = OUTWARD[b.fold][page];
  return [x + ex * by, y + ey * by];
}
/** A page's marks film drawn along with its panel, where the panel has an outline of its own: so it ends where the paper does. */
const drawnFilms = new WeakMap<Float32Array, { b: Book; position: Float32Array }>();
function filmAlong<M extends { position: Float32Array }>(b: Book, page: PageId, mesh: M): M {
  if (!b.rims && !b.burnt?.[page]) return mesh;
  let had = drawnFilms.get(mesh.position);
  if (!had || had.b !== b) {
    const position = mesh.position.slice();
    for (let i = 0; i < position.length; i += 3) [position[i], position[i + 1]] = drawnAlong(b, page, position[i], position[i + 1]);
    drawnFilms.set(mesh.position, (had = { b, position }));
  }
  return { ...mesh, position: had.position };
}
const MARKS_IN_MM = 1;
/**
 * Where a spot of a page takes its marks from: a millimetre or more inside the page's own outline (`own`, mm inside it), along the
 * way into it; the picture fades out over its last half millimetre or so, and a side of the paper has none of its own.
 */
function pictured(own: (x: number, y: number) => number, x: number, y: number): [number, number] {
  const d = own(x, y);
  if (d >= MARKS_IN_MM) return [x, y];
  const h = 0.05, gx = own(x + h, y) - own(x - h, y), gy = own(x, y + h) - own(x, y - h), l = Math.hypot(gx, gy);
  if (!l) return [x, y];
  return [x + ((MARKS_IN_MM - d) * gx) / l, y + ((MARKS_IN_MM - d) * gy) / l];
}
/** How far a page's marks lie over its face, mm (as the film of a flat page lies over its card). */
const MARKS_OVER_MM = 0.01;
const marksOn = new WeakMap<Float32Array, { b: Book; mesh: Mesh3D }>();
/**
 * A burnt page's marks film made of its panel's own face (cutSlab), a hair over it: the film of the flat page is traced on a coarser
 * outline and laid flat, and ended short of the paper round the fold and at the rim of a hole, where the bare page showed. Its
 * picture is placed as it was on the flat film. null: not burnt, the film is drawn along (filmAlong).
 */
function marksOnPanel(b: Book, page: PageId, film: Mesh3D): Mesh3D | null {
  if (!b.burnt?.[page]) return null;
  let had = marksOn.get(film.position);
  if (had?.b === b) return had.mesh;
  const panel = panels(b).find((q) => q.page === page)!.mesh, face = panel.groups[0];
  // the flat film's picture: uv = A (x, y, 1), from its largest triangle
  const fp = film.position, fu = film.uv, fi = film.index;
  let best = 0, tri = [0, 1, 2];
  for (let k = 0; k < fi.length; k += 3) {
    const [i, j, l] = [fi[k], fi[k + 1], fi[k + 2]];
    const area = Math.abs((fp[3 * j] - fp[3 * i]) * (fp[3 * l + 1] - fp[3 * i + 1]) - (fp[3 * l] - fp[3 * i]) * (fp[3 * j + 1] - fp[3 * i + 1]));
    if (area > best) (best = area), (tri = [i, j, l]);
  }
  const [i, j, l] = tri, x1 = fp[3 * j] - fp[3 * i], y1 = fp[3 * j + 1] - fp[3 * i + 1], x2 = fp[3 * l] - fp[3 * i], y2 = fp[3 * l + 1] - fp[3 * i + 1], det = x1 * y2 - x2 * y1;
  const uvAt = (x: number, y: number): [number, number] => {
    const dx = x - fp[3 * i], dy = y - fp[3 * i + 1], s1 = (dx * y2 - x2 * dy) / det, s2 = (x1 * dy - dx * y1) / det;
    return [0, 1].map((c) => fu[2 * i + c] + s1 * (fu[2 * j + c] - fu[2 * i + c]) + s2 * (fu[2 * l + c] - fu[2 * i + c])) as [number, number];
  };
  // the face, and the sides fire did not make (along the fold, where the paper goes round to the other panel, and the card's own
  // edge): scorched as the face beside them is
  const fs = panel.inkXY ? 2 : 3, flatAt = (v: number) => asDrawn(b, page, (panel.inkXY ?? panel.position)[fs * v], (panel.inkXY ?? panel.position)[fs * v + 1]);
  const tris: number[] = [], own = ownOutline(b, page);
  for (let k = face.start; k < face.start + face.count; k++) tris.push(panel.index[k]);
  const wall = panel.groups.find((q) => q.part === 'wall');
  if (wall)
    for (let k = wall.start; k < wall.start + wall.count; k += 3) {
      const t = [panel.index[k], panel.index[k + 1], panel.index[k + 2]];
      if (t.every((v) => charredSide(panel.edgeMm[v]) === 0)) tris.push(...t);
    }
  const markedAt = (v: number) => pictured(own, ...flatAt(v));
  const used = [...new Set(tris)], of = new Map(used.map((v, i) => [v, i])), n = used.length;
  const position = new Float32Array(3 * n), normal = new Float32Array(3 * n), uv = new Float32Array(2 * n), paperMm = new Float32Array(2 * n), edgeMm = new Float32Array(n);
  used.forEach((v, i) => {
    for (let c = 0; c < 3; c++) {
      normal[3 * i + c] = panel.normal[3 * v + c];
      position[3 * i + c] = panel.position[3 * v + c] + MARKS_OVER_MM * normal[3 * i + c];
    }
    uv.set(uvAt(...markedAt(v)), 2 * i);
    paperMm.set([panel.paperMm[2 * v], panel.paperMm[2 * v + 1]], 2 * i);
    edgeMm[i] = panel.edgeMm[v];
  });
  const index = Uint32Array.from(tris, (v) => of.get(v)!);
  const mesh: Mesh3D = { ...film, position, normal, uv, paperMm, edgeMm, index, groups: [{ ...film.groups[0], start: 0, count: index.length }], inkXY: undefined };
  marksOn.set(film.position, { b, mesh });
  return mesh;
}
/** Where a spot of leafPanel() was before the paper was drawn along. */
export function asDrawn(b: Book, page: PageId, x: number, y: number, past = 0): [number, number] {
  const to = fromFold(b, page, x, y), by = to - runOut(b, page, x, y, b.crease) - past, [ex, ey] = OUTWARD[b.fold][page];
  if (to > DRAWN_MM) return [x, y];
  let s = to;
  for (let i = 0; i < 5; i++) s = to - by * (1 - ease(s / DRAWN_MM));
  return [x + ex * (s - to), y + ey * (s - to)];
}
/** Where a page's outline runs along the fold: from, to (mm down the fold, alongFold turned round). A rectangle: all of it. */
export function heldAt(b: Book, page: PageId): [number, number][] {
  if (!b.rims) return [[0, bookSize(b).Hc]];
  const r = b.rims[page].rings[0], out: [number, number][] = [];
  r.forEach(([x, y], i) => {
    const q = r[(i + 1) % r.length];
    if (Math.abs(fromFold(b, page, x, y)) > 1e-3 || Math.abs(fromFold(b, page, q[0], q[1])) > 1e-3) return;
    const a = -alongFold(b, page, x, y), c = -alongFold(b, page, q[0], q[1]);
    if (Math.abs(a - c) > 1e-6) out.push([Math.min(a, c), Math.max(a, c)]);
  });
  return out.sort((p, q) => p[0] - q[0]);
}
/** The middle of a page's paper. */
export function middleOf(b: Book, page: PageId): [number, number] {
  if (!b.rims) return [b.W / 2, -b.H / 2];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of b.rims[page].rings[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}
/** The swinging panel's outer edge, book frame, from one end of the paper to the other. */
const outerOf = new WeakMap<Rim, [number, number][]>();
function outerEdge(b: Book): [number, number][] {
  const rim = b.rims!.front, had = outerOf.get(rim);
  if (had) return had;
  const { Wc } = bookSize(b), pts = rim.rings[0].map(([x, y]): [number, number] => [fromFold(b, 'front', x, y), alongFold(b, 'front', x, y)]);
  let lo = Infinity, hi = -Infinity;
  for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  const made = Array.from({ length: EDGE_POINTS }, (_, k): [number, number] => {
    // (not quite at its ends: there it can be a tip)
    const y = lo + (hi - lo) * (0.02 + (0.96 * k) / (EDGE_POINTS - 1));
    let far = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      if ((p[1] > y) !== (q[1] > y)) far = Math.max(far, p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]));
    }
    return [Wc - far, y];
  });
  outerOf.set(rim, made);
  return made;
}

/** How close the points of such a panel lie on screen: smooth, and creased. */
const SMOOTH: Steps = { first: 0.07, round: 0, grow: 0.14, most: 5 }, FOLDED: Steps = { first: 0.9, round: 0, grow: 0.1, most: 2.6 };
/** The points along a crease lie so close, mm (as on a flat card, three/scene3d/pinched.ts). */
export const DENT_MM = FINE_MM;
/** How far a point of a page is inside its paper, mm: its outline's, and the edge of what fire took. */
const edges = new WeakMap<Ring[] | Rim, { inside(x: number, y: number): number }>();
function edgeOf(b: Book, page: PageId): { inside(x: number, y: number): number } {
  const burnt = b.burnt?.[page];
  if (!burnt) return b.rims?.[page] ?? { inside: (x, y) => Math.min(x, b.W - x, -y, b.H + y) };
  let e = edges.get(burnt);
  if (!e) {
    const away = distanceTo(burnt, 20);
    edges.set(burnt, (e = { inside: (x, y) => -away(x, y) }));
  }
  return e;
}
/** mm inside a page's own outline, before any fire: its shape or its torn edge, else the page itself. */
function ownOutline(b: Book, page: PageId): (x: number, y: number) => number {
  const rims = b.rims?.[page], poked = b.poked?.[page];
  const own = rims ? exactlyOn(rims.rings, (x, y) => rims.inside(x, y)) : (x: number, y: number) => Math.min(x, b.W - x, -y, b.H + y);
  return poked ? (x, y) => Math.min(own(x, y), poked(x, y)) : own;
}
/** The same as slab(), for a panel with an outline. */
function cutSlab(b: Book, page: PageId, h0: number, h1: number): Mesh3D | null {
  const { W, H, fold } = b, { Wc, Hc } = bookSize(b), dent = b.dents?.[page], rim = edgeOf(b, page);
  const m = leafPanel(b, page, (b.crumple && !b.crumple.gentle) || dent ? FOLDED : SMOOTH, 0, dent && { mm: DENT_MM, at: dent.near });
  if (!m) return null;
  // burnt: thin where fire took it (each page from its own face: the two together come in from both faces alike), and its sides
  // told whether fire made them (sidesFrom), by where they were before the paper was drawn along
  const burnt = b.burnt?.[page], own = burnt && ownOutline(b, page), fire = burnt && own && fireDistance(burnt, own);
  const faceAt = (x: number, y: number, z: number) => (fire && z === h1 ? h1 - (h1 - h0) * (1 - burntLeft(fire(...asDrawn(b, page, x, y)))) : z);
  const n = m.xy.length / 2, nv = 2 * n + 2 * m.walls.length, nt = m.index.length;
  const position = new Float32Array(3 * nv), normal = new Float32Array(3 * nv), uv = new Float32Array(2 * nv), paperMm = new Float32Array(2 * nv), edgeMm = new Float32Array(nv), index = new Uint32Array(2 * nt + 3 * m.walls.length);
  let at = 0;
  const turned = SHEET[fold].turned.includes(page);
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, pu: number, pv: number) => {
    position.set([x, y, z], 3 * at);
    normal.set([nx, ny, nz], 3 * at);
    uv.set([Math.min(1, Math.max(0, x / W)), Math.min(1, Math.max(0, -y / H))], 2 * at);
    paperMm.set([pu, pv], 2 * at);
    edgeMm[at] = Math.max(0, rim.inside(x, y));
    return at++;
  };
  for (const z of [h1, h0]) for (let i = 0; i < n; i++) {
    const x = m.xy[2 * i], y = m.xy[2 * i + 1], px = turned ? W - x : x, py = turned ? -H - y : y, [u, v] = fold === 'side' ? [px, py] : [-py, px - W];
    // the card's grain runs along its long side
    if (Hc >= Wc) put(x, y, faceAt(x, y, z), 0, 0, z === h1 ? 1 : -1, v, -u);
    else put(x, y, faceAt(x, y, z), 0, 0, z === h1 ? 1 : -1, u, v);
  }
  index.set(m.index);
  for (let i = 0; i < nt; i += 3) index.set([n + m.index[i], n + m.index[i + 2], n + m.index[i + 1]], nt + i);
  let run = 0, w = 2 * nt, last = -1;
  for (let k = 0; k < m.walls.length; k += 2) {
    const i = m.walls[k], j = m.walls[k + 1], x = m.xy[2 * i], y = m.xy[2 * i + 1], x1 = m.xy[2 * j], y1 = m.xy[2 * j + 1], len = Math.hypot(x1 - x, y1 - y) || 1e-6;
    const nx = (y1 - y) / len, ny = -(x1 - x) / len;
    if (i !== last) run = 0;
    const a = put(x, y, faceAt(x, y, h1), nx, ny, 0, run, 0), c = put(x, y, h0, nx, ny, 0, run, h1 - h0);
    const d = put(x1, y1, h0, nx, ny, 0, run + len, h1 - h0), e = put(x1, y1, faceAt(x1, y1, h1), nx, ny, 0, run + len, 0);
    if (own) for (const [q, px, py] of [[a, x, y], [c, x, y], [d, x1, y1], [e, x1, y1]] as const) edgeMm[q] = Math.max(0, own(...asDrawn(b, page, px, py)));
    index.set([a, c, d, a, d, e], w);
    w += 6;
    run += len;
    last = j;
  }
  // (and the paper char close to the fire, under its marks: Mesh3D.nearFire)
  const nearFire = fire ? nearFireOf(position, 3, (x, y) => fire(...asDrawn(b, page, x, y))) : undefined;
  return creased(b, page, { position, normal, uv, paperMm, edgeMm, ...(nearFire ? { nearFire } : {}), index, groups: [{ part: 'front', start: 0, count: nt }, { part: 'back', start: nt, count: nt }, { part: 'wall', start: 2 * nt, count: 3 * m.walls.length }] });
}

/** The creased paper: every point goes where its place on the page has gone, and the faces lean as it does. A smooth card as it is. */
function creased(b: Book, page: PageId, mesh: Mesh3D): Mesh3D {
  const now = b.crumple?.at[page], { position, normal } = mesh, at = position.length / 3;
  if (!now) return mesh;
  const inkXY = new Float32Array(2 * at);
  for (let i = 0; i < at; i++) {
    const x = position[3 * i], y = position[3 * i + 1], nz = normal[3 * i + 2];
    const [h, dx, dy] = now(x, y);
    inkXY.set([x, y], 2 * i);
    position.set([x + dx, y + dy, position[3 * i + 2] + h], 3 * i);
    if (!nz) continue;
    const [sx, sy] = slopeAt(now, x, y);
    const len = Math.hypot(sx, sy, 1);
    normal.set([(-sx * nz) / len, (-sy * nz) / len, nz / len], 3 * i);
  }
  return { inkXY, ...mesh };
}

/**
 * One slab of a panel, in page coordinates turned the book's way: heights h0..h1 (0 = the page's face), from the crease
 * (`edgeX(y)`) to the card's own side (`outerX`). `local`: back to the page's coordinates, for its picture.
 */
function slab(b: Book, page: PageId, h0: number, h1: number, edgeX: (y: number) => number, outerX: number): Mesh3D {
  const { Wc, Hc } = bookSize(b);
  const { W, H, fold } = b;
  const { NX, NY } = grid(b);
  const now = b.crumple?.at[page];
  // (the crease is straight and the panel bends one way only: fine across, near the fold; coarse along it)
  const lo = (y: number) => Math.min(edgeX(y), outerX), hi = (y: number) => Math.max(edgeX(y), outerX);
  const nv = 2 * (NX + 1) * (NY + 1) + 4 * 2 * (NX + NY + 2);
  const position = new Float32Array(3 * nv), normal = new Float32Array(3 * nv), uv = new Float32Array(2 * nv), paperMm = new Float32Array(2 * nv), edgeMm = new Float32Array(nv);
  const front: number[] = [], back: number[] = [], wall: number[] = [];
  let at = 0;
  // (positions are kept in the page's own coordinates: the placer turns them)
  const turned = SHEET[fold].turned.includes(page);
  const local = onPage(b, page);
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, pu: number, pv: number) => {
    const [lx, ly] = local(x, y);
    position.set([lx, ly, z], 3 * at);
    const [mx, my] = fold === 'side' ? [nx, ny] : [ny, -nx];
    normal.set(turned ? [-mx, -my, nz] : [mx, my, nz], 3 * at);
    uv.set([Math.min(1, Math.max(0, lx / W)), Math.min(1, Math.max(0, -ly / H))], 2 * at);
    paperMm.set([pu, pv], 2 * at);
    edgeMm[at] = Math.max(0, Math.min(x, Wc - x, -y, Hc + y));
    return at++;
  };
  const xy = (i: number, j: number): [number, number] => {
    const y = -Hc + (Hc * j) / NY;
    // the columns run from the lower x to the higher (the faces wind that way) and crowd towards the crease
    const crease = edgeX(y), k = i / NX;
    const crowd = (q: number) => (now && !b.crumple!.gentle ? q * (0.35 + 0.65 * q) : q * q);
    return [outerX > crease ? crease + (outerX - crease) * crowd(k) : outerX + (crease - outerX) * (1 - crowd(1 - k)), y];
  };
  for (const [z, nz, list] of [[h1, 1, front], [h0, -1, back]] as const) {
    const base = at;
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        const [x, y] = xy(i, j);
        // the card's grain runs along its long side
        if (Hc >= Wc) put(x, y, z, 0, 0, nz, y, -x);
        else put(x, y, z, 0, 0, nz, x, y);
      }
    const k = (i: number, j: number) => base + j * (NX + 1) + i;
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const q = [k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j), k(i + 1, j + 1), k(i, j + 1)];
        list.push(...(nz > 0 ? q : [q[0], q[2], q[1], q[3], q[5], q[4]]));
      }
  }
  // walls, counter-clockwise round the face
  const loop: [number, number][] = [];
  for (let i = 0; i < NX; i++) loop.push(xy(i, 0));
  for (let j = 0; j < NY; j++) loop.push(xy(NX, j));
  for (let i = NX; i > 0; i--) loop.push(xy(i, NY));
  for (let j = NY; j > 0; j--) loop.push(xy(0, j));
  let run = 0;
  loop.forEach(([x, y], k) => {
    const [x1, y1] = loop[(k + 1) % loop.length];
    const len = Math.hypot(x1 - x, y1 - y) || 1e-6;
    const nx = (y1 - y) / len, ny = -(x1 - x) / len;
    const a = put(x, y, h1, nx, ny, 0, run, 0), c = put(x, y, h0, nx, ny, 0, run, h1 - h0);
    const d = put(x1, y1, h0, nx, ny, 0, run + len, h1 - h0), e = put(x1, y1, h1, nx, ny, 0, run + len, 0);
    wall.push(a, c, d, a, d, e);
    run += len;
  });
  const index = new Uint32Array(front.length + back.length + wall.length);
  index.set(front);
  index.set(back, front.length);
  index.set(wall, front.length + back.length);
  return creased(b, page, {
    position: position.subarray(0, 3 * at), normal: normal.subarray(0, 3 * at), uv: uv.subarray(0, 2 * at), paperMm: paperMm.subarray(0, 2 * at), edgeMm: edgeMm.subarray(0, at), index,
    groups: [{ part: 'front', start: 0, count: front.length }, { part: 'back', start: front.length, count: back.length }, { part: 'wall', start: front.length + back.length, count: wall.length }],
  });
}

/** The tallest thing on a page within `mm` of a distance from the spine. */
function heights(b: Book, page: PageId): Float32Array {
  const { Wc } = bookSize(b);
  const out = new Float32Array(Math.ceil(Wc) + 2);
  const s = b.pages[page];
  for (const mesh of [...s.sheets.slice(1).map((x) => x.mesh), ...s.solids.map((x) => x.mesh)]) {
    const p = mesh.position;
    for (let i = 0; i < p.length; i += 3) {
      const x = b.fold === 'side' ? p[i] : -p[i + 1];
      // inside left has the spine at its far side
      const a = Math.round(page === 'inside-left' ? Wc - x : x);
      if (a < 0 || a >= out.length) continue;
      const h = p[i + 2] - b.t - (b.crumple?.ground[page](p[i], p[i + 1]) ?? 0);
      if (h > out[a]) out[a] = h;
    }
  }
  const dent = b.dents?.[page], { Hc } = bookSize(b);
  if (dent) for (let a = 0; a < Math.min(out.length, Wc); a += 1) for (let along = 0; along <= Hc; along += 2) {
    const [x, y] = b.fold === 'side' ? [page === 'inside-left' ? b.W - a : a, -along] : [along, page === 'inside-left' ? a - b.H : -a];
    out[a] = Math.max(out[a], dent.apart(x, y));
  }
  return out;
}

/** The smallest angle the card closes to: what is glued inside keeps it open, and the crease springs back a little. */
export function restAngle(b: Book, springRad: number): number {
  const l = heights(b, 'inside-left'), r = heights(b, 'inside-right');
  let lift = 0;
  for (let a = 6; a < l.length; a++) {
    const rr = Math.max(r[a] ?? 0, r[a - 3] ?? 0, r[a + 3] ?? 0);
    const g = l[a] + rr;
    if (g > 0.15) lift = Math.max(lift, Math.atan(g / a));
  }
  return Math.min(0.2, lift + springRad);
}

/** What poseBook needs of each mesh in every pose, one a step: it finds them made. */
export function* flatSteps(b: Book): Generator<void, void> {
  for (const s of panels(b)) yield void flat(s.mesh.position, dentedLift(b, s.page, (_x, _y, z) => z), s.page);
  for (const page of LEAF_ORDER) {
    const { sheets, solids } = b.pages[page], lift = liftOf(b, page);
    for (const q of sheets.slice(1)) {
      const onFace = q.id === PEELS_ID ? marksOnPanel(b, page, q.mesh) : null;
      if (onFace) flat(onFace.position, dentedLift(b, page, (_x, _y, z) => z), page);
      else flat((q.id === PEELS_ID ? filmAlong(b, page, q.mesh) : q.mesh).position, lift, page);
      yield;
    }
    for (const q of solids) yield void flat(q.mesh.position, lift, page);
  }
}
/** The card with nothing on it: its own bounds and how it leans are those of the card with everything. */
export const bareBook = (b: Book): Book => {
  const bare = { ...b, pages: Object.fromEntries(Object.entries(b.pages).map(([page, s]) => [page, { ...s, sheets: s.sheets.slice(0, 1), solids: [], inks: [] }])) as unknown as Book['pages'] };
  slabs.set(bare, panels(b));
  return bare;
};

/** The leaves in the order of the first four sheets. */
const LEAF_ORDER: PageId[] = ['inside-right', 'back', 'inside-left', 'front'];
const LEAF_OF: Record<PageId, string> = { 'inside-right': 'card', back: 'card-back', 'inside-left': 'card-inside-left', front: 'card-front' };

const restOf = new WeakMap<Float32Array, { of: Book; rest: string; dent: Lift['dent']; mesh: unknown; version: string }>();

const slabs = new WeakMap<Book, { id: string; page: PageId; mesh: Mesh3D }[]>();
function panels(b: Book): { id: string; page: PageId; mesh: Mesh3D }[] {
  return slabs.get(b) ?? finish(panelsSteps(b));
}
/** The four leaves of the card, one a step: poseBook finds them made. */
export function* panelsSteps(b: Book): Generator<void, { id: string; page: PageId; mesh: Mesh3D }[]> {
  // (each page's own height runs outwards: from half the board out to its face)
  const made: { id: string; page: PageId; mesh: Mesh3D }[] = [];
  for (const page of ['inside-right', 'back', 'inside-left', 'front'] as const) {
    const { edgeX, outerX } = panelSpan(b, page);
    made.push({ id: LEAF_OF[page], page, mesh: ((b.rims || b.burnt?.[page] || b.dents?.[page]) && cutSlab(b, page, -b.t / 2, 0)) || slab(b, page, -b.t / 2, 0, edgeX, outerX) });
    yield;
  }
  slabs.set(b, made);
  return made;
}

export interface Posed {
  scene: Scene3D;
  /** The card's own bounds in the world, mm (for the eye to aim at). */
  min: V3;
  max: V3;
  /** The swinging panel's free edge, world, from one end to the other. */
  edge: V3[];
}

/** How far the standing card is turned about the vertical through `pivot`, radians. */
export interface Turn {
  angle: number;
  pivot: [number, number];
}

const EDGE_POINTS = 9;
/** A face of the sheet: columns across, rows along the fold. */
const GRID = { NX: 44, NY: 16 }, BENT = { NX: 44, NY: 32 };
/** (creases need their points close together) */
function grid(b: Book): { NX: number; NY: number } {
  if (!b.crumple) return GRID;
  if (b.crumple.gentle) return BENT;
  const { Wc, Hc } = bookSize(b);
  return { NX: 2 * Math.ceil(Wc / 2.6), NY: 2 * Math.ceil(Hc / 3.2) };
}
const midOf = ({ NX, NY }: { NX: number; NY: number }): number => (NY / 2) * (NX + 1) + NX / 2;
/** The vertex in the middle of a face (its front is made first). */
export function faceMid(b: Book): number {
  if (!b.rims && !b.burnt?.front && !b.dents?.front) return midOf(grid(b));
  const { position: p, groups } = panels(b).find((s) => s.page === 'front')!.mesh, [x, y] = middleOf(b, 'front'), n = groups[0].count ? p.length / 3 : 0;
  let best = 0, near = Infinity;
  for (let i = 0; i < n; i++) {
    const d = (p[3 * i] - x) ** 2 + (p[3 * i + 1] - y) ** 2;
    // (the face comes first, its other side after it)
    if (d < near - 1e-9) { near = d; best = i; }
  }
  return best;
}
/** The same on a smooth card. */
export const FACE_MID = midOf(GRID);
/** The first sheets of a posed card: the four faces of the folded sheet. */
export const LEAVES = 4;

/** The swinging panel's free edge, world, from one end to the other (lying: standing also lifts it, see poseBook). `inset`: the same line so many mm in from the edge. */
export function freeEdge(b: Book, pose: Pose, inset = 0): V3[] {
  const { Hc } = bookSize(b);
  const move = swing(b, pose), after = carry(b, pose);
  const n: V3 = [0, 0, 0], outer = b.rims && outerEdge(b), { Wc } = bookSize(b);
  const amp = bentBy(pose), bend = bendOf(b, pose, amp);
  return Array.from({ length: EDGE_POINTS }, (_, i) => {
    const p: V3 = [0, 0, 0], [x, y] = outer ? outer[i] : [0, -Hc + (Hc * i) / (EDGE_POINTS - 1)];
    // (bent as the card is: its front looks to -z of this frame)
    move(x + inset, y, -b.t / 2 - (bend ? amp * bend('front', Wc - x - inset, y) : 0), 0, 0, 1, p, n);
    after(p, n);
    world(b, p, n);
    return p;
  });
}

/** A point moved as a thing that was put down is (Move). */
const leant = ([r, f, u]: Move, p: V3): void => {
  const [x, y, z] = p;
  p[0] = r[0] * x + r[1] * y + r[2] * z; p[1] = f[0] * x + f[1] * y + f[2] * z; p[2] = u[0] * x + u[1] * y + u[2] * z;
};

/**
 * A card with feet to stand on settles on them (Book.rests), as it does in a photo: scissors leave no two alike, and it leans until
 * both pages touch. Told by the outline of every page, so that a hand on the edge (edgeIn) and the card itself agree.
 */
function settleOf(b: Book, pose: Pose): Move | null {
  if (!b.rests || pose.stand <= 0) return null;
  const posed = placedPages(b, pose), feet: V3[] = [], n: V3 = [0, 0, 0];
  for (const page of LEAF_ORDER) {
    const place = posed(page), { edgeX, outerX } = panelSpan(b, page), local = onPage(b, page), { Hc } = bookSize(b);
    // (one without an outline of its own: the corners of its panels, and between them along the free edge, which can be bowed)
    const outline = b.rims?.[page].rings[0] ?? [0, 0.25, 0.5, 0.75, 1].flatMap((v) => [edgeX(-v * Hc), outerX].map((x) => local(x, -v * Hc)));
    for (const [x, y] of outline) for (const over of [0, -b.t]) {
      const p: V3 = [0, 0, 0];
      place(x, y, over, 0, 0, 1, p, n);
      feet.push(p);
    }
  }
  return putDown(feet, ease(pose.stand));
}

/**
 * The free edge where `poseBook` puts it, standing too (rested on the table, turned to the lamp), without building the
 * card: what a hand on the edge is matched against. The card's lowest point is at one of its sides' ends.
 */
export function edgeIn(b: Book, pose: Pose, turn?: Turn, inset = 0): V3[] {
  const edge = freeEdge(b, pose);
  // (a line further in is moved just as the edge is)
  const inner = inset ? freeEdge(b, pose, inset) : [];
  if (pose.stand <= 0 && pose.flip <= 0) return inset ? inner : edge;
  const { Wc, Hc } = bookSize(b);
  const after = carry(b, pose), settle = settleOf(b, pose);
  const n: V3 = [0, 0, 1];
  if (settle) for (const p of [...edge, ...inner]) leant(settle, p);
  let low = Math.min(...edge.map((p) => p[2]));
  // the spine and the resting side
  const rest: [number, number][] = b.rims ? b.rims['inside-right'].rings[0].map(([x, y]) => [Wc + fromFold(b, 'inside-right', x, y), alongFold(b, 'inside-right', x, y)]) : [Wc, 2 * Wc].flatMap((x) => [-Hc, 0].map((y): [number, number] => [x, y]));
  // (both sides bend here too: a spot of a leaf can be what the card rests on)
  const amp = bentBy(pose), bend = bendOf(b, pose, amp);
  for (const [x, y] of rest) {
    const p: V3 = [x, y, bend ? -amp * bend('inside-right', x - Wc, y) : 0];
    after(p, n);
    world(b, p, n);
    if (settle) leant(settle, p);
    low = Math.min(low, p[2]);
  }
  if (b.rims) {
    // (the other panel's lowest spot can be a tip between two of the edge's points)
    const move = swing(b, pose);
    for (const [x, y] of rest) {
      const p: V3 = [0, 0, 0];
      move(2 * Wc - x, y, bend ? -amp * bend('front', x - Wc, y) : 0, 0, 0, 1, p, n);
      after(p, n);
      world(b, p, n);
      if (settle) leant(settle, p);
      low = Math.min(low, p[2]);
    }
  }
  for (const p of [...edge, ...inner]) {
    p[2] -= low;
    if (turn) spin(p, 0, 1, turn.pivot[0], turn.pivot[1], turn.angle * pose.stand);
  }
  return inset ? inner : edge;
}

/** Rigid move: rows of the turn, then the shift. */
export type Move = [V3, V3, V3, V3];
const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** It is never tilted further than this to either side. */
const TILTS = 0.2;
/**
 * Of some points (from a middle, x y z by turns) those that can be the lowest over a plane through that middle, whatever its tilts up to TILTS: the others are never
 * asked. The tilts in squares; in each a point is left out when another lies lower there at every tilt, by more than numbers are rounded.
 */
export function lowestOnes(at: Float64Array): Float64Array {
  const SQUARES = 10, half = TILTS / SQUARES, n = at.length / 3, can = new Uint8Array(n);
  for (let i = 0; i < SQUARES; i++) for (let j = 0; j < SQUARES; j++) {
    const a = (2 * i + 1) * half - TILTS, b = (2 * j + 1) * half - TILTS;
    let least = Infinity;
    for (let k = 0; k < at.length; k += 3) least = Math.min(least, at[k + 2] - a * at[k] - b * at[k + 1] + half * (Math.abs(at[k]) + Math.abs(at[k + 1])));
    least += 1e-6;
    for (let k = 0, q = 0; k < at.length; k += 3, q++) if (at[k + 2] - a * at[k] - b * at[k + 1] - half * (Math.abs(at[k]) + Math.abs(at[k + 1])) <= least) can[q] = 1;
  }
  return at.filter((_, k) => can[Math.floor(k / 3)]);
}
/**
 * Puts a stiff thing down: it comes to rest on spots with its middle between them. That is the plane under it that is highest below its
 * middle (concave in the two tilts, so a nested search finds it; as sheet/sheet.ts rest). A crease that is askew leaves a standing card
 * leaning a little: both panels still touch the table. `part`: so much of the way there.
 */
export function putDown(points: readonly V3[], part = 1): Move {
  const mid = [0, 1].map((k) => points.reduce((s, p) => s + p[k], 0) / points.length);
  const at = lowestOnes(Float64Array.from(points.flatMap((p) => [p[0] - mid[0], p[1] - mid[1], p[2]])));
  const under = (a: number, b: number): number => {
    let m = Infinity;
    for (let k = 0; k < at.length; k += 3) m = Math.min(m, at[k + 2] - a * at[k] - b * at[k + 1]);
    return m;
  };
  const best = (f: (v: number) => number): number => {
    let lo = -TILTS, hi = TILTS;
    for (let i = 0; i < 30; i++) {
      const p = lo + (hi - lo) * 0.382, q = lo + (hi - lo) * 0.618;
      if (f(p) > f(q)) hi = q;
      else lo = p;
    }
    return (lo + hi) / 2;
  };
  const alongY = (a: number): number => best((b) => under(a, b)), found = best((v) => under(v, alongY(v))), a = part * found, b = part * alongY(found);
  const up = unit([-a, -b, 1]), right = unit([1, 0, a]), back = cross(up, right);
  return [right, back, up, [0, 0, -Math.min(...points.map((p) => up[0] * p[0] + up[1] * p[1] + up[2] * p[2]))]];
}

/** The whole card at one pose. `key` names the pose (meshes are rebuilt when it changes). */
/** Whether glue lies on a page that is level: its underside (the second half of its vertices, glueMesh.ts) still looks straight down, all in all. */
function facesDown(n: Float32Array): boolean {
  let x = 0, y = 0, z = 0;
  for (let i = n.length >> 1; i < n.length; i += 3) (x += n[i]), (y += n[i + 1]), (z += n[i + 2]);
  return z < -0.7 * Math.hypot(x, y, z);
}

export function poseBook(b: Book, pose: Pose, key: string, turn?: Turn): Posed {
  const { W, H, t, fold } = b;
  const posed = placedPages(b, pose);
  const sheets: Sheet3D[] = [];
  const solids: Solid3D[] = [];
  const edge = freeEdge(b, pose);
  // The resting leaves (inside right, the back under it) do not move while the other swings; only their valley deepens. So
  // they are used again while the angle stays within a step: the same mesh and meshVersion, so nothing is made or sent anew. At rest
  // they are made for the angle itself: the card at rest is the same whatever angles it came through. (Only for this book: in another, whose glue keeps it
  // open a little further, the very same mesh of a page that did not change would be that of the angle before.)
  /** How high what comes over the fold stands on a page, mm. */
  const guests = new Map<PageId, number>();
  const wholes = new Map<PageId, Map3>(), whole = (page: PageId): Map3 => { let f = wholes.get(page); if (!f) wholes.set(page, (f = wholePage(b, page, posed(page)))); return f; };
  const rest = `${pose.still ? `=${pose.theta}` : Math.round((pose.theta / Math.PI) * 24)}|${pose.stand}|${pose.flip}|${pose.stand ? pose.theta : ''}`;
  const keep = <M extends { position: Float32Array; normal: Float32Array }>(page: PageId, src: M, lift: Lift, layerId?: string | null): { mesh: M; meshVersion: string; over?: Mesh3D } => {
    // (over the fold it goes with both leaves, and so at every angle)
    const bridge = bendsAt(b, page, layerId);
    if (bridge) {
      const two = 'groups' in src ? parted(b, page, src as unknown as Mesh3D) : null, { inkXY, onLeaf } = flat(src.position, lift, page), mesh = { inkXY, onLeaf, ...turned(src, onTable(b, page, !(pose.stand > 0 || pose.flip > 0), 0, overFold(b, page, bridge, whole(page), whole(ACROSS[page]), t))) };
      if (!two) return { mesh, meshVersion: key };
      // (where a point is on the page across)
      let most = guests.get(ACROSS[page]) ?? 0, up = 0;
      const there = new Float32Array(onLeaf.length), rises = liftOf(b, ACROSS[page]), leaf = LEAF_ORDER.indexOf(ACROSS[page]) + 1;
      for (let i = 0, k = 0; i < there.length; i += 4, k += 3) { const [x, y] = acrossAt(b, page, onLeaf[i], onLeaf[i + 1]); there.set([x, y, leaf, (up = rises(x, y, src.position[k + 2]))], i); if (up > most) most = up; }
      guests.set(ACROSS[page], most);
      return { mesh: { ...mesh, index: two.mine.index, groups: two.mine.groups }, meshVersion: key, over: { ...(mesh as unknown as Mesh3D), onLeaf: there, index: two.over.index, groups: two.over.groups } };
    }
    if (page !== 'inside-right' && page !== 'back') return { mesh: mapped(src, lift, posed(page), page), meshVersion: key };
    let had = restOf.get(src.position);
    if (!had || had.of !== b || had.rest !== rest || had.dent !== lift.dent) restOf.set(src.position, (had = { of: b, rest, dent: lift.dent, mesh: mapped(src, lift, posed(page), page), version: key }));
    return { mesh: had.mesh as M, meshVersion: had.version };
  };
  for (const s of panels(b)) {
    const src = b.pages[s.page].sheets[0];
    sheets.push({ ...src, id: s.id, ...keep(s.page, s.mesh, dentedLift(b, s.page, (_x, _y, z) => z)), materialVersion: `${src.materialVersion}|${s.id}`, material: { ...src.material, thicknessMm: t } });
  }
  // Page by page. "Draw it after this many sheets" (foam pads, ink) counts the sheets of the page it came from: each
  // page's count is moved to where its sheets stand in the one list.
  const inks: Scene3D['inks'] = [];
  for (const page of ['inside-right', 'inside-left', 'front', 'back'] as PageId[]) {
    const s = b.pages[page];
    const before = sheets.length;
    /** How many sheets are there after the first so many of the page: one that lies over the fold is two. */
    const upTo = [0], after = (n: number) => (n <= 1 ? LEAVES : before + (upTo[n - 1] ?? n - 1));
    const lift = liftOf(b, page);
    // (each page's marks are a film of its own, painted from that page: three/render/flat.ts)
    for (const sheet of s.sheets.slice(1)) {
      if (sheet.id === PAGE_BEHIND_ID) { upTo.push(upTo[upTo.length - 1] + 1); continue; }
      // (burnt: the marks lie on the panel's own face, so they reach every bit of it, round the fold and up to the holes)
      const onFace = sheet.id === PEELS_ID ? marksOnPanel(b, page, sheet.mesh) : null;
      const { over, ...at } = onFace ? keep(page, onFace, dentedLift(b, page, (_x, _y, z) => z)) : keep(page, sheet.id === PEELS_ID ? filmAlong(b, page, sheet.mesh) : sheet.mesh, lift, sheet.layerId);
      sheets.push({ ...sheet, ...(sheet.id === PEELS_ID ? { id: marksId(page) } : {}), ...at });
      if (over) sheets.push({ ...sheet, id: overId(sheet.id), mesh: over, meshVersion: key });
      upTo.push(upTo[upTo.length - 1] + (over ? 2 : 1));
    }
    for (const solid of s.solids) solids.push({ ...solid, ...keep(page, solid.mesh, lift, solid.layerId), above: solid.above === undefined ? undefined : after(solid.above) });
    // drawing and handwriting: on this page's own leaf
    for (const q of s.inks ?? []) for (const on of q.sheet === 'card' ? [LEAF_OF[page]] : [q.sheet, ...(sheets.some((o) => o.id === overId(q.sheet)) ? [overId(q.sheet)] : [])]) inks.push({ ...q, ...(on === overId(q.sheet) ? { id: overId(q.id) } : {}), sheet: on, above: after(q.above) });
  }

  // a card with a shape settles on its feet (settleOf)
  const settle = settleOf(b, pose);
  if (settle) {
    const lean: Map3 = (x, y, z, nx, ny, nz, p, n) => {
      p[0] = x; p[1] = y; p[2] = z; n[0] = nx; n[1] = ny; n[2] = nz;
      leant(settle, p);
      leant(settle, n);
    };
    for (const s of [...sheets, ...solids]) { s.mesh = turned(s.mesh, lean); s.meshVersion = key; }
    for (const p of edge) leant(settle, p);
  }

  // standing or turned over, the card rests on the table; then it may be turned to the lamp
  let low = Infinity;
  for (let i = 0; i < LEAVES; i++) {
    const p = sheets[i].mesh.position;
    for (let k = 2; k < p.length; k += 3) low = Math.min(low, p[k]);
  }
  // (lying, a creased board rests on its ridges: nothing of it goes down into the table)
  const raise = pose.stand > 0 || pose.flip > 0 ? -low : b.dents ? Math.max(0, -low) : 0;
  const angle = turn ? turn.angle * pose.stand : 0;
  const shift: Map3 = (x, y, z, nx, ny, nz, p, n) => {
    p[0] = x; p[1] = y; p[2] = z + raise;
    n[0] = nx; n[1] = ny; n[2] = nz;
    if (angle && turn) {
      spin(p, 0, 1, turn.pivot[0], turn.pivot[1], angle);
      spin(n, 0, 1, 0, 0, angle);
    }
  };
  if (raise || angle) {
    // (which page it is on stays as it was noted the first time)
    for (const s of [...sheets, ...solids]) { s.mesh = turned(s.mesh, shift); s.meshVersion = key; }
    const n: V3 = [0, 0, 0];
    for (const p of edge) shift(p[0], p[1], p[2], 0, 0, 1, p, n);
  }

  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < LEAVES; i++) {
    const p = sheets[i].mesh.position;
    for (let k = 0; k < p.length; k++) {
      const a = k % 3;
      if (p[k] < min[a]) min[a] = p[k];
      if (p[k] > max[a]) max[a] = p[k];
    }
  }
  // (the shadow of new hot glue in 3D paper is cast upwards off a card that lies: on a page that stands or swings it would go astray)
  for (const s of solids) if (isGlueMesh(s.mesh) && s.mesh.shade && !facesDown(s.mesh.normal)) s.mesh = { ...s.mesh, shade: undefined } as GlueMesh;
  let topMm = t;
  for (const m of [...sheets, ...solids]) {
    const p = m.mesh.position;
    for (let k = 2; k < p.length; k += 3) if (p[k] > topMm) topMm = p[k];
  }

  // how each page lies in the world, at its middle
  const leaves = LEAF_ORDER.map((page): Leaf3D => {
    const place = posed(page);
    const p: V3 = [0, 0, 0];
    const toLeaf = [0, 1, 2].flatMap((axis) => {
      const n: V3 = [0, 0, 0];
      place(W / 2, -H / 2, 0, +(axis === 0), +(axis === 1), +(axis === 2), p, n);
      if (settle) leant(settle, n);
      if (angle) spin(n, 0, 1, 0, 0, angle);
      return n;
    });
    return { key: b.pages[page].version, widthMm: W, heightMm: H, topMm: Math.max(0, b.pages[page].topMm - t, guests.get(page) ?? 0), toLeaf };
  });
  const base = b.pages['inside-right'];
  const widthMm = fold === 'side' ? 2 * W : W, heightMm = fold === 'side' ? H : 2 * H;
  const scene: Scene3D = {
    ...base,
    // (the room a page needs for what lies over its fold is the other page here)
    ...(b.bridges && base.roomMm ? { roomMm: undefined } : {}),
    version: `${base.version}|${key}`,
    widthMm,
    heightMm,
    topMm,
    sheets,
    solids,
    inks,
    leaves,
    // the lamps stood round one page: now round the open card
    lights: base.lights.map((l) => (l.position ? { ...l, position: [l.position[0] + (widthMm - W) / 2, l.position[1] - (heightMm - H) / 2, l.position[2]] } : l)),
    camera: { position: base.camera.position, target: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2] },
  };
  return { scene, min, max, edge };
}
