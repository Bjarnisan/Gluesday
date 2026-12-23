/**
 * Windows (model/candle.ts) as real holes: the card and every piece under the window end at its outline, with a cut wall, and the table or a
 * scrap of tissue paper is seen through it. The live pictures have them painted over the finished card (candle/pass.ts); a photo is
 * traced once, so they have to be there. World millimetres, y up.
 */
import { effectiveDefault } from '../../state/pieceDefaults';
import { taskSkill } from '../../model/skillTasks';
import { tissueRings } from '../../candle/tissue';
import { cutAway, distanceTo, liesWithin } from '../../geometry/cutAway';
import { fbm2D } from '../../geometry/noise';
import { bounds, nestingDepths, orient, type Ring } from '../../geometry/polygon';
import type { Project } from '../../model/types';
import type { Hole, Opening } from '../../three/scene3d/photo';
import { hashSeed, Rng } from '../../util/random';

/** The scrap behind it: cut and laid as candle/pass.ts scrap() does, from the same seeds. */
function scrapOf(o: Opening, project: Project): Ring[] {
  if (!o.tissue || !o.look) return [];
  const skill = effectiveDefault(project, 'skill'), seed = hashSeed(o.seed, 'tissue');
  const rings = tissueRings(o.rings.map((r) => r.map(([x, y]) => [x, -y])), o.look, skill, seed);
  if (!rings.length) return [];
  const b = bounds(rings), cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const most = 2.5 / (0.5 * Math.hypot(b.maxX - b.minX + 1, b.maxY - b.minY + 1)), sd = taskSkill(skill, 'place.piece').measures.rotSdDeg.value;
  const turn = Math.min(most, Math.max(-most, (new Rng(seed).float() * 2 - 1) * 1.5 * sd * (Math.PI / 180))), c = Math.cos(turn), s = Math.sin(turn);
  return rings.map((r) => r.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, -(cy + (x - cx) * s + (y - cy) * c)]));
}

export function holeOf(o: Opening, project: Project): Hole {
  // (what stood free inside the hole has fallen out)
  const all = o.rings.filter((r) => r.length > 2), depth = nestingDepths(all), rings = all.filter((_, i) => depth[i] === 0).map((r) => orient([...r], true));
  const b = bounds(rings), outside = distanceTo(rings), scrap = scrapOf({ ...o, rings }, project), seed = hashSeed(o.seed, 'tissue-lies');
  return {
    ...o, rings, outside, scrap: scrap.length ? { rings: scrap, outside: distanceTo(scrap), z: (X, Y) => {
      // (tissue is never quite flat: where the card does not press on it, long soft creases)
      const d = -outside(X, Y);
      return d <= 0 ? 0 : Math.min(1, d / 3) * 0.16 * Math.max(0, 0.4 + fbm2D(X, Y, seed, 13, 2));
    } } : null,
    key: String(hashSeed(o.at, o.tissue ?? '', ...rings.flat(2), ...scrap.flat(2))),
    cut(paper) {
      if (!rings.length || !paper.length) return null;
      const p = bounds(paper);
      if (p.maxX <= b.minX || p.minX >= b.maxX || p.maxY <= b.minY || p.minY >= b.maxY) return null;
      return liesWithin(rings, paper) ? [...paper, ...rings.map((r) => orient([...r], false))] : cutAway(rings, paper);
    },
  };
}
