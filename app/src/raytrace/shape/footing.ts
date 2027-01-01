/**
 * What a standing card touches the table with, and where its weight is over that. Paper does not balance: the weight of the two boards must lie
 * well inside its feet, and these must not all lie on one line.
 */
import { convexHull } from '../../geometry/polygon';
import { bookSize, leafPanel, onPage, panelSpan, type Book, type Map3, type V3 } from '../../ui/pages/card3d/book';
import type { PageId } from '../../model/pages';

/** A foot is what comes within so much of the lowest spot, mm. */
const TOUCH = 0.6;

export interface Footing {
  /** How far inside its feet the weight is, mm; below 0: outside. */
  inside: number;
  /** How broad they stand where they are narrowest, mm. */
  broad: number;
}
/** With a little to spare over what raytrace/shape/__tests__/standShaped.test.ts asks of every card. */
export const standsFirm = (f: Footing): boolean => f.inside > 1 && f.broad > 11;

/** `place`: where the card has each page (stand()), canvas axes. */
export function footingOf(book: Book, place: Record<PageId, Map3>): Footing {
  const spots: V3[] = [], n: V3 = [0, 0, 0];
  let mx = 0, my = 0, area = 0;
  for (const page of ['front', 'back'] as const) {
    const at = (x: number, y: number): V3 => {
      const p: V3 = [0, 0, 0];
      place[page](x, -y, book.t, 0, 0, 1, p, n);
      return p;
    };
    const { Hc } = bookSize(book), { edgeX, outerX } = panelSpan(book, page), local = onPage(book, page);
    const m = (book.rims && leafPanel(book, page, { first: 0.4, round: 0, grow: 0.2, most: 2 })) || { xy: [0, -Hc].flatMap((y) => [edgeX(y), outerX].flatMap((x) => local(x, y))), index: [0, 1, 3, 0, 3, 2] };
    for (let i = 0; i < m.xy.length; i += 2) spots.push(at(m.xy[i], m.xy[i + 1]));
    for (let i = 0; i < m.index.length; i += 3) {
      const [ax, ay, bx, by, cx, cy] = [0, 1, 2].flatMap((k) => [m.xy[2 * m.index[i + k]], m.xy[2 * m.index[i + k] + 1]]);
      const s = Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)), g = at((ax + bx + cx) / 3, (ay + by + cy) / 3);
      mx += s * g[0]; my += s * g[1]; area += s;
    }
  }
  const low = Math.min(...spots.map((p) => p[2])), feet = convexHull(spots.filter((p) => p[2] < low + TOUCH).map((p) => [p[0], p[1]] as [number, number]));
  if (feet.length < 3) return { inside: 0, broad: 0 };
  let inside = Infinity, broad = Infinity;
  feet.forEach(([ax, ay], i) => {
    const [bx, by] = feet[(i + 1) % feet.length], l = Math.hypot(bx - ax, by - ay) || 1, off = (x: number, y: number): number => ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / l;
    inside = Math.min(inside, off(mx / area, my / area));
    broad = Math.min(broad, Math.max(...feet.map(([x, y]) => off(x, y))));
  });
  return { inside, broad };
}
