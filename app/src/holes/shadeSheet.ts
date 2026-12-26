/**
 * How dark it is in the holes that were poked through a card lying on the table (docs/HOLES.md, holes of version 2), for the views whose own light does not
 * find its way into an opening of a millimetre or two (3D paper, Ray traced while one works): there it was as light as the table round the card and
 * read as a film lying on it. Each opening gets the shade its form gives (lightForm.ts, the picture Standard draws), on a flat square inside the
 * thickness of the card.
 */
import { fireOf } from '../model/burn';
import { getPaperType } from '../model/papers';
import type { Project } from '../model/types';
import { cardHoles } from './drawn';
import { pictureOf, reachOf, stampPaper } from './sheetOf';
import { isNew } from './whole';

/** Texels a mm at the best, texels a side at the most, and for all holes together. */
const BEST = 20, SIDE = 128, ROOM = 1_500_000, WIDE = 1024;
/** Over the table, mm. */
const LOW = 0.03;
/** What those views' own shadows give already is not taken twice. */
const SHARE = 0.9;

export interface ShadeSheet {
  /** RGBA, black; alpha: how much of the light is missing. */
  width: number;
  height: number;
  data: Uint8Array;
  /** Two triangles a hole: mm on the card, y down; uv with the first row of the picture at 0. */
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

const made = new WeakMap<object, ShadeSheet>();

/** null: no hole of version 2 in the card. */
export function shadeSheet(p: Project): ShadeSheet | null {
  const burn = p.burn;
  if (!burn?.pokes?.list.some(isNew)) return null;
  const had = made.get(burn);
  if (had) return had;
  const holes = cardHoles(p, burn.pokes, fireOf(burn)).filter((h) => isNew(h.poke)), paper = p.background.paper, type = getPaperType(paper.type), thick = paper.thicknessMm ?? type.thicknessMm, mm = 25.4 / p.canvas.dpi;
  const far = holes.map((h) => { const m = h.poke.m ?? [1, 0, 0, 1]; return (0.35 + Math.min(reachOf(h.shape), h.shape.far)) * Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])); });
  const best = Math.min(BEST, Math.sqrt(ROOM / Math.max(1e-6, far.reduce((n, r) => n + 4 * r * r, 0))));
  let x = 1, y = 1, row = 0;
  const pics = holes.map((h, i) => {
    const k = Math.min(best, SIDE / (2 * far[i])), n = Math.max(8, 2 * Math.ceil(far[i] * k)), m = h.poke.m ?? [1, 0, 0, 1];
    if (x + n + 1 > WIDE) { x = 1; y += row + 1; row = 0; }
    const at = [x, y] as const;
    x += n + 1; row = Math.max(row, n);
    return { h, k, n, at, s: pictureOf(h.poke, h.shape, stampPaper(type, thick), n, n, n / 2, n / 2, [m[0] * k, m[1] * k, m[2] * k, m[3] * k]) };
  });
  const height = Math.max(4, y + row + 1), data = new Uint8Array(4 * WIDE * height), positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  /** The shade in hole `c` at a place on the card; -1: it is not open there. */
  const inside = (c: (typeof pics)[number], X: number, Y: number): number => {
    const a = Math.floor((X - c.h.poke.x * mm) * c.k + c.n / 2), b = Math.floor((Y - c.h.poke.y * mm) * c.k + c.n / 2), i = b * c.n + a;
    return a >= 0 && b >= 0 && a < c.n && b < c.n && c.s.open[i] > 0 ? c.s.shade[i] : -1;
  };
  for (const [me, { h, k, n, at: [ax, ay], s }] of pics.entries()) {
    const half = n / 2 / k, X = h.poke.x * mm, Y = h.poke.y * mm, v = positions.length / 3;
    const close = pics.flatMap((c, i) => (i !== me && Math.hypot(c.h.poke.x - h.poke.x, c.h.poke.y - h.poke.y) * mm < far[i] + far[me] ? [{ c, first: i < me }] : []));
    // (all of a texel that is open at all: the edge of the opening is the paper's own. Where two holes run into each other the light comes in through both, and it is drawn once)
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) if (s.open[b * n + a] > 0) {
      let v = s.shade[b * n + a];
      for (const { c, first } of close) {
        const w = inside(c, X - half + (a + 0.5) / k, Y - half + (b + 0.5) / k);
        if (w >= 0) v = first ? 0 : Math.min(v, w);
      }
      data[4 * ((ay + b) * WIDE + ax + a) + 3] = 255 * SHARE * v;
    }
    positions.push(X - half, Y - half, LOW, X + half, Y - half, LOW, X - half, Y + half, LOW, X + half, Y + half, LOW);
    uvs.push(ax / WIDE, ay / height, (ax + n) / WIDE, ay / height, ax / WIDE, (ay + n) / height, (ax + n) / WIDE, (ay + n) / height);
    indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  const out = { width: WIDE, height, data, positions: new Float32Array(positions), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) };
  made.set(burn, out);
  return out;
}
