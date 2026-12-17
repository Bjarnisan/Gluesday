/**
 * Fonts built on the bundled webfonts' vector outlines (fonts/ttf.ts):
 *   headline      condensed bold headline letters printed on newsprint, cut tight with a thin rim
 *   stencil-cut   knife-cut stencil letters (bridges keep the counters attached)
 *   puffy-layered rounded bubble letters raised on foam over a welded contrasting outline layer
 *   burnt-serif   heavy old-style serif printed on parchment, cut with a margin and burned
 */
import type { FillSpec, PieceSource, Ring } from '../build/types';
import type { RGB, Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import {
  type GlyphBox,
  type LetterEnv,
  type PlacedGlyph,
  contrastRatio,
  luminance,
  mix,
  pieceFromMask,
  pieceFromRings,
  pieceLook,
  unionMask,
} from './common';
import { face, loadFaces, type FaceKey } from './fontFiles';
import { applyMat, mapRings, offsetMask, orientCW, translateRings } from './geom';
import type { FontImpl } from './layout';
import { getSkeleton } from './skeleton';
import { flattenGlyph } from './ttf';

export interface TTData {
  faceKey: FaceKey;
  gid: number;
  /** Cap units per font unit. */
  scale: number;
  /** Polygon (glyph space) for symbols the face doesn't have (heart, star). */
  fallback?: Vec2[];
}

/** Glyph box of a character in a loaded face. `sizeMul` scales the glyph (cap height = sizeMul). */
export function ttBox(faceKey: FaceKey, ch: string, sizeMul = 1, sb = 0.04): GlyphBox | null {
  const f = face(faceKey);
  const cp = ch.codePointAt(0)!;
  const gid = f.glyphIndex(cp);
  if (!gid) {
    const sk = getSkeleton(ch, 0);
    if (!sk || !sk.fills.length) return null;
    const poly = sk.fills[0].map(([x, y]) => [(x + sb) * sizeMul, (y - 1.02) * sizeMul] as Vec2);
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const [x, y] of poly) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const data: TTData = { faceKey, gid: 0, scale: sizeMul / f.capHeight, fallback: poly };
    return { advance: (sk.width + 2 * sb) * sizeMul, ink: { x0, y0, x1, y1 }, data };
  }
  const g = f.glyph(gid);
  const scale = sizeMul / f.capHeight;
  const data: TTData = { faceKey, gid, scale };
  return {
    advance: g.advance * scale,
    ink: g.contours.length ? { x0: g.xMin * scale, y0: -g.yMax * scale, x1: g.xMax * scale, y1: -g.yMin * scale } : { x0: 0, y0: -1, x1: 0, y1: 0 },
    data,
  };
}

export function ttKern(a: GlyphBox, b: GlyphBox): number {
  const da = a.data as TTData;
  const db = b.data as TTData;
  if (da.faceKey !== db.faceKey || !da.gid || !db.gid) return 0;
  return face(da.faceKey).kerning(da.gid, db.gid) * da.scale;
}

/** Glyph outline rings in glyph space (cap units); `tol` = flattening tolerance in cap units. */
export function ttGlyphRings(box: GlyphBox, tol: number): Ring[] {
  const d = box.data as TTData;
  if (d.fallback) return [d.fallback];
  return flattenGlyph(face(d.faceKey).glyph(d.gid), d.scale, tol);
}

/** Glyph rings placed in layer px. */
export function placedRings(g: PlacedGlyph): Ring[] {
  return mapRings(ttGlyphRings(g.box, 0.25 / Math.max(8, g.capPx)), g.mat);
}

export function tracePath(c: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, rings: Ring[]): void {
  c.beginPath();
  for (const r of rings) {
    r.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  }
}

// ---------------------------------------------------------------------------------------------
// Headline
// ---------------------------------------------------------------------------------------------

const HEADLINE_FACES: { key: FaceKey; w: number; size: number }[] = [
  { key: 'anton', w: 0.5, size: 1 },
  { key: 'oswald-700', w: 0.3, size: 1 },
  { key: 'bebas-neue', w: 0.2, size: 1.02 },
];

function weightedPick<T extends { w: number }>(arr: T[], r: number): T {
  const tot = arr.reduce((s, a) => s + a.w, 0);
  let x = r * tot;
  for (const a of arr) {
    x -= a.w;
    if (x <= 0) return a;
  }
  return arr[arr.length - 1];
}

const NEWSPRINT = ['#ece7da', '#e6dfcc', '#efebe1', '#e9e2d2'];

/** Paper colour behind printed ink: newsprint unless the ink is too light to read on it. */
export function paperFor(ink: RGB, candidates: RGB[], rng: Rng, dark: RGB = '#1e1d1b'): RGB {
  const c = rng.pick(candidates);
  if (contrastRatio(ink, c) >= 2.2) return c;
  return luminance(ink) > 0.35 ? dark : '#f4f1ea';
}

function makeHeadline(): FontImpl {
  return {
    id: 'headline',
    spaceWidth: 0.3,
    jitter: { rot: 0.6, size: 0.5 },
    async prepare() {
      await loadFaces(HEADLINE_FACES.map((f) => f.key));
    },
    glyph(ch, env, _seed, info) {
      const r = new Rng(hashSeed(env.layer.seed, 'headline-word', info.word));
      const f = weightedPick(HEADLINE_FACES, r.float());
      const size = f.size * (1 + r.range(-0.04, 0.04));
      return ttBox(f.key, ch, size, 0.03);
    },
    kern: (a, b) => ttKern(a, b),
    defaultBacking: 'none',
    letterPolys: (g) => placedRings(g),
    build(glyphs, env) {
      const out: PieceSource[] = [];
      for (const g of glyphs) {
        const rings = placedRings(g);
        const u = unionMask(rings);
        if (!u) continue;
        const rng = new Rng(hashSeed(env.layer.seed, 'hl-paper', g.word));
        const paper = paperFor(g.color, NEWSPRINT, rng);
        const local = translateRings(rings, -u.ox, -u.oy);
        const fill: FillSpec = {
          kind: 'printed',
          paperColor: paper,
          draw: (c) => {
            c.fillStyle = g.color;
            tracePath(c, local);
            c.fill('nonzero');
          },
        };
        const look = pieceLook(env);
        const p = pieceFromMask(`g${g.index}`, u.mask, u.ox, u.oy, fill, look, { seed: g.cutSeed, marginMm: 0.5 });
        if (p) out.push(p);
      }
      return out;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Stencil
// ---------------------------------------------------------------------------------------------

function makeStencil(): FontImpl {
  const key: FaceKey = 'stardos-stencil-700';
  return {
    id: 'stencil-cut',
    spaceWidth: 0.32,
    jitter: { rot: 0.5 },
    async prepare() {
      await loadFaces([key]);
    },
    glyph: (ch) => ttBox(key, ch, 1, 0.05),
    kern: (a, b) => ttKern(a, b),
    defaultBacking: 'none',
    letterPolys: (g) => placedRings(g),
    build(glyphs, env) {
      const out: PieceSource[] = [];
      for (const g of glyphs) {
        const u = unionMask(placedRings(g));
        if (!u) continue;
        const p = pieceFromMask(`g${g.index}`, u.mask, u.ox, u.oy, { kind: 'color', color: g.color }, pieceLook(env), { seed: g.cutSeed, marginMm: 0 });
        if (p) out.push(p);
      }
      return out;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Puffy layered
// ---------------------------------------------------------------------------------------------

const PUFFY_KEY: FaceKey = 'luckiest-guy';
/** Rounding of the bubble letters (fraction of cap height). */
const PUFFY_ROUND = 0.075;
/** Width of the backing outline around the letters (fraction of cap height). */
const PUFFY_OUTLINE = 0.13;

export function autoBackingColor(letter: RGB): RGB {
  return luminance(letter) > 0.55 ? '#23331f' : '#fbf8f1';
}

function makePuffy(): FontImpl {
  const roundedMask = (g: PlacedGlyph) => {
    // morphological opening rounds every outside corner without closing the gaps between arms
    const r1 = PUFFY_ROUND * g.capPx;
    const u = unionMask(placedRings(g), r1 + 2);
    if (!u) return null;
    const shrunk = offsetMask(u.mask, -r1);
    const m = offsetMask(shrunk, r1 * 1.08);
    return { mask: m, ox: u.ox, oy: u.oy };
  };
  return {
    id: 'puffy-layered',
    spaceWidth: 0.34,
    opticalGap: 0.2,
    jitter: { rot: 0.7, baseline: 0.8 },
    async prepare() {
      await loadFaces([PUFFY_KEY]);
    },
    glyph: (ch) => ttBox(PUFFY_KEY, ch, 1, 0.07),
    kern: (a, b) => ttKern(a, b) + 0.06,
    defaultBacking: 'outline',
    ownBacking: ['outline'],
    letterPolys: (g) => placedRings(g),
    build(glyphs, env) {
      const letters: PieceSource[] = [];
      const backings: PieceSource[] = [];
      const foamMm = 1.2;
      const wantOutline = (env.layer.backing === 'font' ? 'outline' : env.layer.backing) === 'outline';
      for (const g of glyphs) {
        const rm = roundedMask(g);
        if (!rm) continue;
        const look = pieceLook(env, wantOutline ? { glue: { type: 'foam-pads' } } : undefined);
        const p = pieceFromMask(`g${g.index}`, rm.mask, rm.ox, rm.oy, { kind: 'color', color: g.color }, look, {
          seed: g.cutSeed,
          marginMm: 0,
          elevationMm: wantOutline ? foamMm : 0,
        });
        if (p) letters.push(p);
      }
      if (wantOutline) {
        // one welded outline per word (how a crafter would cut the offset layer)
        const words = new Map<string, PlacedGlyph[]>();
        for (const g of glyphs) {
          const k = `${g.line}:${g.word}`;
          (words.get(k) ?? words.set(k, []).get(k)!).push(g);
        }
        for (const [k, ws] of words) {
          const cap = Math.max(...ws.map((g) => g.capPx));
          const grow = (PUFFY_ROUND * 0.45 + PUFFY_OUTLINE) * cap;
          const rings = ws.flatMap((g) => placedRings(g));
          const u = unionMask(rings, grow + 3);
          if (!u) continue;
          const m = offsetMask(u.mask, grow);
          const colors = ws.map((g) => g.color);
          const color = env.layer.backingColor ?? autoBackingColor(colors[0]);
          const p = pieceFromMask(`b${ws[0].index}`, m, u.ox, u.oy, { kind: 'color', color }, pieceLook(env), {
            seed: hashSeed(ws[0].cutSeed, 'backing', k),
            marginMm: 0,
          });
          if (p) backings.push(p);
        }
      }
      return [...backings, ...letters];
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Burnt serif
// ---------------------------------------------------------------------------------------------

const BURNT_KEY: FaceKey = 'playfair-900';
const PARCHMENT = ['#efe0bf', '#ead8b1', '#f2e5c8'];

/** Burnt serif 'chip' mode: each letter printed on its own parchment tile, burned all round. */
function burntTiles(env: LetterEnv): boolean {
  return (env.layer.backing === 'font' ? 'chip' : env.layer.backing) === 'chip';
}

/** Tile around a letter (glyph space): even height for the whole word, ragged by hand. */
function burntTile(g: PlacedGlyph): Vec2[] {
  const r = new Rng(hashSeed(g.seed, 'tile'));
  const ink = g.box.ink;
  const pad = 0.2;
  const x0 = Math.min(ink.x0, ink.x1 - 0.32) - pad * r.range(0.85, 1.15);
  const x1 = Math.max(ink.x1, ink.x0 + 0.32) + pad * r.range(0.85, 1.15);
  const y0 = Math.min(ink.y0, -1) - pad * r.range(0.9, 1.15);
  const y1 = Math.max(ink.y1, 0) + pad * r.range(0.85, 1.1);
  const j = () => r.range(-0.03, 0.03);
  let q: Vec2[] = [
    [x0 + j(), y0 + j()],
    [x1 + j(), y0 + j()],
    [x1 + j(), y1 + j()],
    [x0 + j(), y1 + j()],
  ];
  // now and then a corner was snipped off before burning
  if (r.chance(0.3)) {
    const k = r.int(0, 3);
    const a = q[k];
    const prev = q[(k + 3) % 4];
    const next = q[(k + 1) % 4];
    const t1 = r.range(0.12, 0.25);
    const t2 = r.range(0.12, 0.25);
    q = [...q.slice(0, k), [a[0] + (prev[0] - a[0]) * t1, a[1] + (prev[1] - a[1]) * t1], [a[0] + (next[0] - a[0]) * t2, a[1] + (next[1] - a[1]) * t2], ...q.slice(k + 1)];
  }
  return q;
}

function makeBurnt(): FontImpl {
  return {
    id: 'burnt-serif',
    spaceWidth: 0.34,
    opticalGap: 0.24,
    jitter: { rot: 0.6 },
    async prepare() {
      await loadFaces([BURNT_KEY]);
    },
    // tiles need room between them; cut-out letters sit close like type
    glyph: (ch, env) => ttBox(BURNT_KEY, ch, 1, burntTiles(env) ? 0.27 : 0.1),
    kern: (a, b, env) => (burntTiles(env) ? 0 : ttKern(a, b)),
    defaultBacking: 'chip',
    ownBacking: ['chip'],
    letterPolys: (g, env) => (burntTiles(env) ? [burntTile(g).map((p) => applyMat(g.mat, p))] : placedRings(g)),
    build(glyphs, env) {
      const out: PieceSource[] = [];
      const tiles = burntTiles(env);
      const look = pieceLook(env);
      for (const g of glyphs) {
        const rings = placedRings(g);
        const rng = new Rng(hashSeed(env.layer.seed, 'parch', g.index));
        const paper = paperFor(g.color, PARCHMENT, rng, '#3a2a1c');
        // printer ink on parchment: a little deeper than the swatch so it holds up next to the char
        const ink = mix(g.color, '#140c06', 0.22);
        const printInk = (c: OffscreenCanvasRenderingContext2D, local: Ring[]) => {
          // letterpress: a soft ink spread under crisp ink
          c.save();
          c.fillStyle = ink;
          c.globalAlpha = 0.35;
          c.shadowColor = ink;
          c.shadowBlur = Math.max(1, g.capPx * 0.012);
          tracePath(c, local);
          c.fill('nonzero');
          c.restore();
          c.fillStyle = ink;
          tracePath(c, local);
          c.fill('nonzero');
        };
        if (tiles) {
          const ring = orientCW(burntTile(g).map((p) => applyMat(g.mat, p)));
          const p = pieceFromRings(`g${g.index}`, [ring], { kind: 'color', color: paper }, look, { seed: g.cutSeed, marginMm: 0 });
          if (!p) continue;
          const local = translateRings(rings, -p.originX, -p.originY);
          p.fill = { kind: 'printed', paperColor: paper, draw: (c) => printInk(c, local) };
          out.push(p);
          continue;
        }
        const u = unionMask(rings);
        if (!u) continue;
        const local = translateRings(rings, -u.ox, -u.oy);
        const fill: FillSpec = { kind: 'printed', paperColor: paper, draw: (c) => printInk(c, local) };
        const p = pieceFromMask(`g${g.index}`, u.mask, u.ox, u.oy, fill, look, { seed: g.cutSeed, marginMm: 1.2 });
        if (p) out.push(p);
      }
      return out;
    },
  };
}

export const PRINT_FONTS: FontImpl[] = [makeHeadline(), makeStencil(), makePuffy(), makeBurnt()];
