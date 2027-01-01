/**
 * Stencil Cut: block capitals knifed out of card the way a hand-made stencil is cut.
 *
 * The letter is built on the block skeleton (fonts/skeleton.ts), then
 *  - stencil bridges (straight knife gaps) break every counter open (O, D, B, P, R, A, 4, 6, 8...)
 *    plus the classic E/F middle-arm gap, so the letter comes out in a few separate parts;
 *  - every curve is cut as a run of straight knife drags: the outline is re-faceted with a
 *    seeded tolerance (irregular facet lengths, counters faceted on their own like a second cut)
 *    and every facet corner is nudged a hair off, so no two letters are alike.
 * The knife cut tool then follows that outline (overcuts at the inner corners etc.).
 * Characters the skeleton alphabet lacks fall back to the Stardos Stencil outlines.
 */
import type { PieceSource, Ring } from '../build/types';
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import { type GlyphBox, type LetterEnv, type PlacedGlyph, drawnByHand, pieceFromMask, pieceFromRings, pieceLook, smallPieceGlue, unionMask } from './common';
import { loadFaces, type FaceKey } from './fontFiles';
import { orientCW, rasterizeRings, simplifyRing, traceMask } from './geom';
import { profileKern, type FontImpl } from './layout';
import { blockStroke, clipBand, distorter, mapRing, onOtherStroke, placeMat, drawnSpec, skelGlyphFn, type SkelData, type SkelSpec } from './paperFonts';
import { placedRings, ttBox, ttKern } from './printFonts';
import { SMALL_CAPS, sampleStroke, smallCapsScale } from './skeleton';

export const STENCIL_SPEC: SkelSpec = { sw: 0.3, sb: 0.085, distort: 0.009, distortFreq: 2, xScale: 1.08, variant: 'block', ring: true };

/**
 * Stencil bridges: [x, y, direction of the knife cut in degrees (90 = vertical), gap width
 * multiplier (default 1)], skeleton units.
 */
type Bridge = [number, number, number, number?];

// stem joins cut at x = 0.2: just right of a stem of half width 0.15
const RING_TB = (cx: number): Bridge[] => [
  [cx, 0, 90],
  [cx, 1, 90],
];
const BRIDGES: Record<string, Bridge[]> = {
  A: [[0.43, 0, 90]],
  // the three stem gaps of B line up into one long narrow channel down the letter, which the
  // knife's notch closing bridges far more readily than a single short gap: cut them wider
  B: [
    [0.2, 0, 90, 1.5],
    [0.2, 0.49, 90, 1.5],
    [0.2, 1, 90, 1.5],
  ],
  D: [
    [0.2, 0, 90],
    [0.2, 1, 90],
  ],
  E: [[0.2, 0.5, 90]],
  F: [[0.2, 0.5, 90]],
  O: RING_TB(0.44),
  Ø: RING_TB(0.44),
  Q: [
    [0.44, 0, 90],
    [0.3, 1, 90],
  ],
  P: [
    [0.2, 0, 90],
    [0.2, 0.52, 90],
  ],
  R: [
    [0.2, 0, 90],
    [0.2, 0.52, 90],
  ],
  '0': RING_TB(0.3),
  '4': [[0.26, 0.68, 90]],
  '6': [[0.6, 0.71, 0]],
  '8': [
    [0.3, 0.01, 90],
    [0.3, 1, 90],
  ],
  '9': [[0, 0.29, 0]],
  '&': [
    [0.32, 0.04, 90],
    [0.3, 0.97, 90],
  ],
  Œ: [[0.4, 0, 90], [0.4, 1, 90]],
};

/** Bridges of a character in skeleton units (accents stripped, small caps for lowercase). */
function bridgesFor(ch: string): Bridge[] {
  const up = ch.toUpperCase();
  const base = BRIDGES[up] ? up : up.normalize('NFD').replace(/[̀-ͯ]/g, '')[0] ?? up;
  const list = BRIDGES[base] ?? [];
  const isLower = ch !== up && up.length === 1;
  if (!isLower) return list;
  const k = SMALL_CAPS;
  return list.map(([x, y, a, w]) => [x * k, y * k + (1 - k), a, w] as Bridge);
}

/** Physical height (mm) a character is drawn at: lower case letters are small caps. */
function letterCapMm(ch: string, env: LetterEnv): number {
  return (env.capPx / env.pxPerMm) * smallCapsScale(ch);
}

function isSkel(b: GlyphBox): boolean {
  return !!b.data && typeof b.data === 'object' && 'skel' in (b.data as object);
}

/** Stroke polygons of a skeleton glyph in layer px (overlapping, all clockwise). */
function strokePolys(g: PlacedGlyph, spec: SkelSpec, hand: number): Ring[] {
  const d = g.box.data as SkelData;
  const hw = d.sw / 2;
  const dist = distorter(spec, g, hand);
  const out: Ring[] = [];
  const drawn = d.skel.strokes.map((st) => sampleStroke(st, { arcStepDeg: 6 }));
  for (const [k, pl] of drawn.entries()) {
    const inBand = pl.pts.every(([, y]) => y >= -0.02 && y <= 1.02);
    for (const r of blockStroke(pl.pts.map(dist), pl.closed, (d.skel.strokes[k].sw ?? d.sw) / 2, 2.2, inBand ? 1 - hand : 0, (p) => onOtherStroke(drawn, k, p))) {
      const c = inBand ? clipBand(r, -hw, 1 + hw) : r;
      if (c.length >= 3) out.push(orientCW(c));
    }
  }
  for (const p of d.skel.dots) {
    const c = dist(p);
    const s = hw * 1.1;
    out.push(
      orientCW([
        [c[0] - s, c[1] - s],
        [c[0] + s, c[1] - s],
        [c[0] + s, c[1] + s],
        [c[0] - s, c[1] + s],
      ]),
    );
  }
  const M = placeMat(g);
  return out.map((r) => mapRing(M, r));
}

/** Knife gaps (layer px rings) for a glyph. */
function bridgeBands(g: PlacedGlyph, spec: SkelSpec, gapPx: number, hand: number): Ring[] {
  const d = g.box.data as SkelData;
  const dist = distorter(spec, g, hand);
  const M = placeMat(g);
  const unit = Math.hypot(M[0], M[1]) || 1;
  const half = gapPx / 2 / unit;
  const L = d.sw * 1.25;
  const rng = new Rng(hashSeed(g.cutSeed, 'bridge'));
  // (the bridge at the top of an Å stays out of its ring)
  const top = d.skel.strokes.some((s) => s.sw) ? 1 - smallCapsScale(g.ch) - d.sw / 2 - 0.04 : -Infinity;
  return bridgesFor(g.ch).map(([x, y, ang, wMul]) => {
    const c = dist([x + rng.range(-0.012, 0.012) * hand, y]);
    const a = ((ang + rng.range(-5, 5) * hand) * Math.PI) / 180;
    const u: Vec2 = [Math.cos(a), Math.sin(a)];
    const v: Vec2 = [-u[1], u[0]];
    const h = half * (wMul ?? 1) * (1 + rng.range(-0.15, 0.15) * hand);
    const ring: Ring = [
      [c[0] - u[0] * L - v[0] * h, c[1] - u[1] * L - v[1] * h],
      [c[0] + u[0] * L - v[0] * h, c[1] + u[1] * L - v[1] * h],
      [c[0] + u[0] * L + v[0] * h, c[1] + u[1] * L + v[1] * h],
      [c[0] - u[0] * L + v[0] * h, c[1] - u[1] * L + v[1] * h],
    ];
    return mapRing(M, orientCW(top > -Infinity ? clipBand(ring, top, 2) : ring));
  });
}

/**
 * Re-cuts traced outline rings as straight knife facets: Douglas-Peucker with a seeded tolerance
 * per ring (outer edge and counters cut separately), then every facet corner nudged a little. `hand` (fonts/common.ts
 * drawnByHand): 0 = the facets are too fine to see and nothing is nudged.
 */
export function knifeFacets(rings: Ring[], capPx: number, seed: number, hand = 1): Ring[] {
  const rng = new Rng(hashSeed(seed, 'facets'));
  const out: Ring[] = [];
  for (const r of rings) {
    const tol = Math.max(0.45, 0.014 * capPx * rng.range(0.75, 1.35) * hand);
    const s = simplifyRing(r, tol);
    if (s.length < 3) continue;
    const j = Math.min(0.9, 0.0035 * capPx) * hand;
    out.push(s.map(([x, y]) => [x + rng.range(-j, j), y + rng.range(-j, j)] as Vec2));
  }
  return out;
}

export function makeStencilFont(): FontImpl {
  const spec = STENCIL_SPEC;
  // small letters (below ~8.5 mm caps) are drawn lighter so the bowls of R, B, P, 8 stay open
  // (lower case letters are small caps: 0.76 of the cap height)
  const skelGlyph = (ch: string, env: LetterEnv) => skelGlyphFn({ ...drawnSpec(spec, ch, env), sw: spec.sw * (letterCapMm(ch, env) < 8.5 ? 0.8 : 1) })(ch, 1 - drawnByHand(env));
  const TT: FaceKey = 'stardos-stencil-700';
  return {
    id: 'stencil-cut',
    apart: true,
    spaceWidth: 0.4,
    opticalGap: 0.12,
    jitter: { rot: 0.5 },
    async prepare() {
      await loadFaces([TT]);
    },
    glyph: (ch, env) => skelGlyph(ch, env) ?? ttBox(TT, ch, 1, 0.05),
    kern: (a, b) => (isSkel(a) && isSkel(b) ? profileKern(a, b, 0.12) : !isSkel(a) && !isSkel(b) ? ttKern(a, b) : 0),
    defaultBacking: 'none',
    letterPolys: (g, env) => (isSkel(g.box) ? strokePolys(g, spec, drawnByHand(env)) : placedRings(g)),
    build(glyphs, env) {
      const out: PieceSource[] = [];
      const strokeMm = (spec.sw / (1 + spec.sw)) * (env.capPx / env.pxPerMm);
      const look = smallPieceGlue(pieceLook(env), strokeMm);
      const hand = drawnByHand(env);
      for (const g of glyphs) {
        const fill = { kind: 'color' as const, color: g.color };
        if (!isSkel(g.box)) {
          const u = unionMask(placedRings(g));
          if (!u) continue;
          const p = pieceFromMask(`g${g.index}`, u.mask, u.ox, u.oy, fill, look, { seed: g.cutSeed, marginMm: 0 });
          if (p) out.push(p);
          continue;
        }
        const u = unionMask(strokePolys(g, spec, hand), 2);
        if (!u) continue;
        const gapPx = Math.max(0.07 * g.capPx, 0.42 * env.pxPerMm);
        const bands = bridgeBands(g, spec, gapPx, hand);
        if (bands.length) {
          const cut = rasterizeRings(bands, u.mask.width, u.mask.height, u.ox, u.oy);
          const m = u.mask.data;
          for (let i = 0; i < m.length; i++) m[i] = Math.max(0, m[i] - cut.data[i]);
        }
        const traced = traceMask(u.mask, 127.5, 0.3).map((r) => r.map(([x, y]) => [x + u.ox, y + u.oy] as Vec2));
        const rings = knifeFacets(traced, g.capPx, g.cutSeed, hand);
        const p = pieceFromRings(`g${g.index}`, rings, fill, look, { seed: g.cutSeed, marginMm: 0 });
        if (p) out.push(p);
      }
      return out;
    },
  };
}
