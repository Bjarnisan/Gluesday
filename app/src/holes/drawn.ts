/**
 * The card as the renderers see it when holes are poked through it (docs/HOLES.md): its `burn` becomes one map with the fire's holes and these. Everything
 * that already looks through a burnt hole then looks through a poked one. That map is in no file; what only fire does (char, thinning, curling) asks
 * for the fire's own map in it (model/burn.ts fireOf).
 */
import { getPaperType } from '../model/papers';
import { decodeBurn, emptyGrid, encodeBurn, keepDecoded, sampleBurn, type BurnMap } from '../model/burn';
import type { Poke, Pokes } from '../model/pokes';
import type { Project, Vec2 } from '../model/types';
import { pxPerMm } from '../model/units';
import { rasterizeCoverage } from '../geometry/raster';
import { grainOf, shapeIn, sheetOf } from './sheetOf';
import { holeRing, type HoleShape, type SheetGrain } from './shape';

/** The joined map is at least this fine, mm. */
const CELL_MM = 0.25;

/** The fibres of the card run along its longer side. */
export const cardGrain = (p: Pick<Project, 'canvas' | 'background'>): SheetGrain => grainOf(getPaperType(p.background.paper.type), p.canvas.heightPx > p.canvas.widthPx ? Math.PI / 2 : 0);

export interface CardHole {
  poke: Poke;
  shape: HoleShape;
  /** Canvas px. */
  ring: Vec2[];
}

/** The holes in the card itself as outlines. Those in paper that has burnt away are gone with it. */
export function cardHoles(p: Pick<Project, 'canvas' | 'background'>, pokes: Pokes, fire: BurnMap | undefined): CardHole[] {
  const bg = p.background.paper, sheet = sheetOf(getPaperType(bg.type), bg.thicknessMm), grain = cardGrain(p), k = pxPerMm(p.canvas.dpi), g = fire ? decodeBurn(fire) : null;
  return pokes.list.filter((q) => !g || sampleBurn(g, g.gone, q.x, q.y) < 0.5).map((poke) => {
    const shape = shapeIn(poke, grain, sheet);
    return { poke, shape, ring: holeRing(poke, shape, k) };
  });
}

/** Draws the holes into a picture of `texels` per canvas px whose first texel begins at (x0, y0) canvas px; `put` gets how open (0..1) each texel is. */
export function stampHoles(holes: readonly CardHole[], x0: number, y0: number, texels: number, w: number, h: number, put: (at: number, open: number) => void): void {
  for (const { ring } of holes) {
    const r = ring.map(([x, y]): Vec2 => [(x - x0) * texels, (y - y0) * texels]);
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
    for (const [x, y] of r) (a = Math.min(a, x)), (b = Math.min(b, y)), (c = Math.max(c, x)), (d = Math.max(d, y));
    const i0 = Math.max(0, Math.floor(a)), j0 = Math.max(0, Math.floor(b)), sw = Math.min(w, Math.ceil(c)) - i0, sh = Math.min(h, Math.ceil(d)) - j0;
    if (sw < 1 || sh < 1) continue;
    const cov = rasterizeCoverage([r], sw, sh, i0, j0);
    for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) if (cov[j * sw + i] > 0) put((j0 + j) * w + i0 + i, cov[j * sw + i]);
  }
}

const joined = new WeakMap<Pokes, { key: string; fire: BurnMap | undefined; map: BurnMap }>();

/** The fire's map with the holes in it. The same object as long as neither changes. */
function joinedMap(p: Project, pokes: Pokes): BurnMap {
  const fire = p.burn, key = `${p.canvas.widthPx}|${p.canvas.heightPx}|${p.canvas.dpi}|${p.background.paper.type}|${p.background.paper.thicknessMm ?? ''}`;
  const had = joined.get(pokes);
  if (had?.key === key && had.fire === fire) return had.map;
  const cell = CELL_MM * pxPerMm(p.canvas.dpi);
  // (a cell wider than the card all round, as the fire's own map is)
  const g = emptyGrid(-cell, -cell, cell, Math.ceil(p.canvas.widthPx / cell) + 2, Math.ceil(p.canvas.heightPx / cell) + 2);
  if (fire) {
    const f = decodeBurn(fire);
    for (let j = 0; j < g.h; j++)
      for (let i = 0; i < g.w; i++) {
        const x = g.x0 + (i + 0.5) * cell, y = g.y0 + (j + 0.5) * cell, k = j * g.w + i;
        g.scorch[k] = 255 * sampleBurn(f, f.scorch, x, y);
        g.gone[k] = 255 * sampleBurn(f, f.gone, x, y);
        g.melt[k] = 255 * sampleBurn(f, f.melt, x, y);
      }
  }
  stampHoles(cardHoles(p, pokes, fire), g.x0, g.y0, 1 / cell, g.w, g.h, (k, open) => (g.gone[k] = Math.max(g.gone[k], 255 * open)));
  const map: BurnMap = { ...encodeBurn(g), pokes, fire: fire ?? null };
  keepDecoded(map, g);
  joined.set(pokes, { key, fire, map });
  return map;
}

const drawn = new WeakMap<Project, Project>();
/** The card for drawing. A card without holes is handed back as it is. */
export function withHoles(p: Project): Project {
  if (!p.pokes || p.burn?.pokes) return p;
  let r = drawn.get(p);
  if (!r) drawn.set(p, (r = { ...p, burn: joinedMap(p, p.pokes) }));
  return r;
}

const other = new WeakMap<BurnMap, { fire: BurnMap; map: BurnMap }>();
/** The joined map with another map for its fire (one that runs on past the edge, render/burntShape.ts). */
export function withFire(map: BurnMap, fire: BurnMap): BurnMap {
  if (map.fire === fire) return map;
  let r = other.get(map);
  if (r?.fire !== fire) {
    r = { fire, map: { ...map, fire } };
    keepDecoded(r.map, decodeBurn(map));
    other.set(map, r);
  }
  return r.map;
}
