/**
 * The slight bend of the two leaves of a standing card. No real card stands dead straight: paper has a curl of its own, and wet glue pulls
 * the face it is on. Each leaf bends as a sheet does, mostly one way, round the fold's own direction, with a little twist. The fold stays
 * where it was and the free edge at its two ends, so the card stands where it stood and a camera set for it still fits.
 *
 * Seen in photos of 11 real standing cards: the fold is straight (within 0.3 mm), the foot touches, and an edge leaves its chord by up to
 * about 1 % of its length in the picture (that is several times as much out of the leaf, seen from a little above).
 *
 * Which cards: those made since (Project.curledAs), in photos and in 3D paper; an older one stands straight until it is updated.
 */
import { styleDefaultOf } from '../../../model/pieceDefaults';
import type { Project } from '../../../model/types';
import type { Scene3D } from '../../../three/scene3d';
import { hashSeed } from '../../../util/random';
import type { PageId } from '../../../model/pages';

/**
 * How much, by one number: how far an ordinary card's top edge leaves its chord in a photo, % of its length (middle value; from card to
 * card about 0.75 to 1.5 times that). 0.5: slight. 1: clear, as the compact-camera photos of real cards reach. 2: bolder than any seen; the owner
 * chose it from pictures of three cards ("The clear bend", 30 Dec), as 1 had to be looked for.
 */
const STRENGTH = 2;
/** The share of its width a leaf goes out of the plane for each 1 of STRENGTH (seen in a photo, an edge shows a little less of it). */
const PER_STRENGTH = 0.012, MOST_SHARE = 0.06;
/** By level, Daycare to God-like (nearly straight, not a ruler). */
const BY_SKILL = [1.2, 1.1, 1, 0.85, 0.25];

export interface LeafBend {
  /**
   * mm out of the leaf, towards the outside of the card. `x`: across from the fold as the book frame has it, `y`: 0 to -Hc along it.
   * `slope`, when given, gets how much that grows per mm of x and of y (worked out with it: a swinging card asks at every point).
   */
  (page: PageId, x: number, y: number, slope?: [number, number]): number;
}

/** The share of a page that its pieces cover: what was wet with glue. */
function covered(scene: Scene3D, W: number, H: number): number {
  let sum = 0;
  for (const s of scene.sheets.slice(1)) {
    const p = s.mesh.position;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
    }
    if (x1 > x0 && y1 > y0) sum += (x1 - x0) * (y1 - y0);
  }
  return Math.min(1, sum / (W * H));
}

export function leafBend(project: Project, book: { fold: 'side' | 'top'; W: number; H: number; t: number }, front: Scene3D): LeafBend {
  const { fold, W, H, t } = book, Wc = fold === 'side' ? W : H, Hc = fold === 'side' ? H : W;
  const dice = (k: string): number => hashSeed(project.id, 'leaf bend', k) / 4294967296, about = (k: string): number => 2 * dice(k) - 1;
  const s = 4 * Math.min(1, Math.max(0, project.pieceDefaults?.skill ?? styleDefaultOf(project.styleId, 'skill'))), i = Math.min(3, Math.floor(s));
  const hand = BY_SKILL[i] + (BY_SKILL[i + 1] - BY_SKILL[i]) * (s - i);
  // thin paper gives way (half as much again), thick card hardly does (half); a tent, resting on its two free edges, less than a card
  // that opens sideways, and a shaped one, which may stand on two tips, half of that again: bent more, its weight is no longer well over
  // them (raytrace/shape/__tests__/standShaped)
  const thin = 0.3 / Math.max(0.05, t), give = hand * (thin > 1 ? Math.min(1.5, thin ** 0.45) : Math.max(0.5, thin ** 1.15)) * (fold !== 'top' ? 1 : project.background.shape ? 0.35 : 0.7), glue = covered(front, W, H);
  // this card more or less than most (0.75 to 1.5 times, the middle 1: none stands like a ruler); and on one card in four one leaf bends less
  const r = dice('card'), much = r < 0.5 ? 0.75 + 0.5 * r : 1 + (r - 0.5), flat = dice('flat') < 0.25 ? (dice('which') < 0.5 ? 'front' : 'back') : null;
  // the front curls towards its glued face more often, and further, the more is on it; the other leaf is the same sheet: mostly alike
  const way = dice('way') < 0.5 + 0.4 * glue ? -1 : 1, alike = dice('alike') < 0.75 ? 1 : -1;
  const leaf = (name: 'front' | 'back') => {
    // (the front shows less of its bend from where a camera stands, and the wet glue on it pulls: more the more is on it)
    const own = (name === flat ? 0.6 : 0.9 + 0.2 * dice(`${name} sag`)) * (name === 'front' ? 1.25 + 0.4 * glue : 0.8);
    const sag = Math.min(Wc * MOST_SHARE, Wc * PER_STRENGTH * STRENGTH * give * much * own);
    return {
      sag: sag * way * (name === 'front' ? 1 : alike),
      lean: 0.3 * about(`${name} lean`),
      // (more towards the top than at the foot, which the table holds)
      cone: -(0.1 + 0.2 * dice(`${name} cone`)),
      // the free top corner leans out or in (a card that opens upwards has its free corners on the table)
      corner: fold === 'side' ? sag * (0.6 + 0.6 * dice(`${name} corner`)) * (dice(`${name} corner way`) < 0.5 ? -1 : 1) : 0,
      edge: 0.2 * sag * about(`${name} edge`),
      twist: Math.min(1.2, Wc * 0.012 * give) * about(`${name} twist`),
    };
  };
  const leaves = { front: leaf('front'), back: leaf('back') };
  return (page, x, y, slope) => {
    const l = leaves[page === 'front' || page === 'inside-left' ? 'front' : 'back'];
    const back = page === 'inside-left' || page === 'back', far = (back ? Wc - x : x) / Wc, down = -y / Hc;
    const u = Math.min(1, Math.max(0, far)), v = Math.min(1, Math.max(0, down));
    // (one bend between fold and free edge, leaning to one of them, more at one end of the card than at the other; then the free edge's own
    // bow, and the twist. A tent stands on its free edges: they are not twisted off the table)
    const one = 4 * u * (1 - u), lean = 1 + l.lean * (2 * u - 1), cone = 1 + l.cone * (2 * v - 1), along = 4 * v * (1 - v), twisted = fold === 'side' ? u : one;
    if (slope) {
      const du = l.sag * cone * (4 * (1 - 2 * u) * lean + one * 2 * l.lean) + l.edge * 3 * u * u * along + l.twist * (fold === 'side' ? 1 : 4 * (1 - 2 * u)) * (v - 0.5) + l.corner * 2 * u * (1 - v) * (1 - v);
      const dv = l.sag * one * lean * 2 * l.cone + l.edge * u * u * u * 4 * (1 - 2 * v) + l.twist * twisted - l.corner * u * u * 2 * (1 - v);
      slope[0] = far < 0 || far > 1 ? 0 : (back ? -du : du) / Wc;
      slope[1] = down < 0 || down > 1 ? 0 : -dv / Hc;
    }
    return l.sag * one * lean * cone + l.edge * u * u * u * along + l.twist * twisted * (v - 0.5) + l.corner * u * u * (1 - v) * (1 - v);
  };
}
