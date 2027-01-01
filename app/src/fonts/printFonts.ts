/**
 * Fonts built on the bundled webfonts' vector outlines (fonts/ttf.ts):
 *   headline      condensed bold headline letters printed on newsprint, cut tight with a thin rim
 *   puffy-layered rounded bubble letters raised on foam over a welded contrasting outline layer
 *   burnt-serif   heavy old-style serif printed on parchment, cut with a margin and burned
 */
import type { FillSpec, PieceSource, Ring } from '../build/types';
import type { PieceLook, RGB, Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import {
  type GlyphBox,
  type LetterEnv,
  type PlacedGlyph,
  contrastRatio,
  copyWarp,
  luminance,
  mix,
  paperThicknessMm,
  pieceFromMask,
  pieceFromRings,
  pieceLook,
  silhouetteLook,
  silhouetteMarginMm,
  silhouettePrint,
  unionMask,
} from './common';
import { face, loadFaces, type FaceKey } from './fontFiles';
import { applyMat, mapRings, offsetMask, orientCW, rasterizeRings, translateRings } from './geom';
import type { FontImpl } from './layout';
import { drawnShut } from './paperFonts';
import { asPrinted, headlinePage, NEWS_BLACK, NEWS_GREY, newsLook, PAGE_FACES, patchyInk, snippedScrap } from './scraps';
import { getSkeleton } from './skeleton';
import { flattenGlyph } from './ttf';
import { PAPER } from '../model/paperColours';

export interface TTData {
  faceKey: FaceKey;
  gid: number;
  /** Cap units per font unit. */
  scale: number;
  /** Polygon (glyph space) for symbols the face doesn't have (heart, star). */
  fallback?: Vec2[];
  /** What stands over the letter (a ring, dots, an accent) where it is not the face's own, glyph space; the letter is then without. */
  marks?: Ring[];
  /** Taken off the letter all round, cap units: small ones are cut lighter. */
  thin?: number;
  /** A headline letter on its scrap of page (glyph space; the letter starts at dx). */
  scrap?: { chip: Vec2[]; dx: number };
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

/** Glyph outline rings in glyph space (cap units), without what stands over the letter where that is not the face's own. */
function letterRings(d: TTData, tol: number): Ring[] {
  if (d.fallback) return [d.fallback];
  const rings: Ring[] = flattenGlyph(face(d.faceKey).glyph(d.gid), d.scale, tol);
  return d.marks ? rings.filter((r) => !standsOver(r)) : rings;
}

/** Whether a ring of a glyph lies above the letter: a dot, an accent. */
const standsOver = (r: Ring): boolean => r.every((p) => p[1] < -0.95);

/** Glyph outline rings in glyph space (cap units); `tol` = flattening tolerance in cap units. */
export function ttGlyphRings(box: GlyphBox, tol: number): Ring[] {
  const d = box.data as TTData;
  return [...letterRings(d, tol), ...(d.marks ?? [])];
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
export function paperFor(ink: RGB, candidates: RGB[], rng: Rng, dark: RGB = PAPER.black): RGB {
  const c = rng.pick(candidates);
  if (contrastRatio(ink, c) >= 2.2) return c;
  return luminance(ink) > 0.35 ? dark : '#f4f1ea';
}

/** The headlines a clipped letter may come from: condensed and wide sans, heavy and light serif. */
const CLIPPED_FACES: { key: FaceKey; w: number; size: number; lower: boolean }[] = [
  { key: 'anton', w: 0.2, size: 1, lower: true },
  { key: 'oswald-700', w: 0.18, size: 1, lower: true },
  { key: 'bebas-neue', w: 0.08, size: 1.02, lower: false },
  { key: 'archivo-black', w: 0.12, size: 0.94, lower: true },
  { key: 'playfair-900', w: 0.2, size: 1, lower: true },
  { key: 'dm-serif-display', w: 0.1, size: 1, lower: true },
  { key: 'playfair-400', w: 0.08, size: 0.96, lower: true },
  { key: 'oswald-400', w: 0.05, size: 1, lower: true },
];

/** Are the letters scraps cut out of the page? A card saved before, a silhouette and a chosen backing keep the letter cut close. */
const scraps = (env: LetterEnv): boolean => env.layer.clipV === 2 && env.layer.backing === 'font' && !silhouettePrint(env);

/** One letter from one headline: its own face, size and case, and the piece of page round it. */
function clippedBox(ch: string, seed: number): GlyphBox | null {
  const r = new Rng(hashSeed(seed, 'headline-scrap'));
  const f = weightedPick(CLIPPED_FACES, r.float());
  const flip = f.lower && ch.toUpperCase() !== ch.toLowerCase() && r.chance(0.22);
  const c = flip ? (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()) : ch;
  const ff = face(f.key);
  // (a small letter from a bigger headline, so that it stands up beside the capitals)
  const small = c !== c.toUpperCase() && ff.hasGlyph(c.codePointAt(0)!) ? Math.min(1.4, (ff.capHeight / Math.max(1, ff.xHeight)) * 0.8) : 1;
  const box = ttBox(f.key, c, f.size * r.range(0.86, 1.14) * small, 0) ?? ttBox(f.key, ch, f.size, 0);
  if (!box) return null;
  const { chip, dx } = snippedScrap(box.ink, r);
  const xs = chip.map((p) => p[0]), ys = chip.map((p) => p[1]);
  const ink = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  return { advance: ink.x1 + r.range(-0.05, 0.05), ink, data: { ...(box.data as TTData), scrap: { chip, dx } } satisfies TTData };
}

/** The scrap of a letter in layer px. */
const scrapRing = (g: PlacedGlyph): Ring => orientCW((g.box.data as TTData).scrap!.chip.map((p) => applyMat(g.mat, p)));

/** A clipped headline letter: the scrap of newsprint with the letter and what else of the page came along. */
function scrapPiece(g: PlacedGlyph, zi: number, env: LetterEnv, look: PieceLook): PieceSource | null {
  const d = g.box.data as TTData, { chip, dx } = d.scrap!;
  const paper = asPrinted(paperFor(g.color, NEWSPRINT, new Rng(hashSeed(env.layer.seed, 'hl-paper', g.index))), true);
  // (now and then a headline printed in grey, a screen of the black)
  const black = asPrinted(g.color, true), ink = black === NEWS_BLACK && new Rng(hashSeed(g.seed, 'grey')).chance(0.18) ? NEWS_GREY : black;
  const p = pieceFromRings(`g${g.index}`, [scrapRing(g)], { kind: 'color', color: paper }, newsLook(look, g.seed), { seed: g.cutSeed, marginMm: 0, elevationMm: (zi % 3) * paperThicknessMm(look) * 0.5 });
  if (!p) return null;
  const rings = ttGlyphRings(g.box, 0.25 / Math.max(8, g.capPx)).map((ring) => ring.map(([x, y]) => [x + dx, y] as Vec2));
  const xs = rings.flat().map((q) => q[0]), ys = rings.flat().map((q) => q[1]);
  const letter = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  const m = g.mat;
  p.fill = {
    kind: 'printed',
    paperColor: paper,
    draw: (c) => {
      c.save();
      c.translate(-p.originX, -p.originY);
      c.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
      headlinePage(c, g.seed, chip, letter, d.faceKey, luminance(paper) > 0.3 ? NEWS_BLACK : '#ffffff', g.capPx);
      c.fillStyle = ink;
      tracePath(c, rings);
      c.fill('nonzero');
      c.clip();
      patchyInk(c, g.seed, letter.x0, letter.y0, letter.x1, letter.y1);
      c.restore();
    },
  };
  return p;
}

function makeHeadline(): FontImpl {
  return {
    id: 'headline',
    spaceWidth: 0.3,
    jitter: { rot: 0.6, size: 0.5 },
    async prepare() {
      await loadFaces([...HEADLINE_FACES, ...CLIPPED_FACES].map((f) => f.key).concat(PAGE_FACES));
    },
    glyph(ch, env, seed, info) {
      if (scraps(env)) return clippedBox(ch, seed);
      const r = new Rng(hashSeed(env.layer.seed, 'headline-word', info.word));
      const f = weightedPick(HEADLINE_FACES, r.float());
      const size = f.size * (1 + r.range(-0.04, 0.04));
      return ttBox(f.key, ch, size, 0.03);
    },
    kern: (a, b, env) => (scraps(env) ? 0 : ttKern(a, b)),
    defaultBacking: 'none',
    letterPolys: (g, env) => (scraps(env) ? [scrapRing(g)] : placedRings(g)),
    build(glyphs, env) {
      const out: PieceSource[] = [];
      // silhouette print: newsprint printed onto black paper is a black blob with a black rim -
      // the letters are cut close from plain paper of their colour instead
      const sil = silhouettePrint(env);
      const look = sil ? silhouetteLook(env, pieceLook(env)) : env.layer.clipV === 2 ? newsLook(pieceLook(env), env.layer.seed) : pieceLook(env);
      // (scraps are laid down nearly left to right, now and then one over its neighbour)
      const order = scraps(env) ? glyphs.map((g, i) => ({ g, k: i + new Rng(hashSeed(g.seed, 'z')).range(-1.2, 1.2) })).sort((a, b) => a.k - b.k).map((o) => o.g) : glyphs;
      for (const [zi, g] of order.entries()) {
        if (scraps(env)) {
          const p = scrapPiece(g, zi, env, look);
          if (p) out.push(p);
          continue;
        }
        const rings = placedRings(g);
        const u = unionMask(rings);
        if (!u) continue;
        const rng = new Rng(hashSeed(env.layer.seed, 'hl-paper', g.word));
        const paper = paperFor(g.color, NEWSPRINT, rng);
        const local = translateRings(rings, -u.ox, -u.oy);
        const fill: FillSpec = sil
          ? { kind: 'color', color: g.color }
          : {
              kind: 'printed',
              paperColor: paper,
              draw: (c) => {
                c.fillStyle = env.layer.clipV === 2 ? asPrinted(g.color, true) : g.color;
                tracePath(c, local);
                c.fill('nonzero');
              },
            };
        // (from drawV 7 a light letter out of dark print is cut at the letter: an even dark band inside the pale cut side was a second outline)
        const atLetter = (env.layer.drawV ?? 0) >= 7 && luminance(g.color) > luminance(paper);
        const p = pieceFromMask(`g${g.index}`, u.mask, u.ox, u.oy, fill, look, { seed: g.cutSeed, marginMm: sil ? silhouetteMarginMm(look) : atLetter ? 0.08 : 0.5 });
        if (p) out.push(p);
      }
      return out;
    },
  };
}

// (stencil-cut lives in fonts/stencil.ts: knife-cut skeleton letters with stencil bridges)

// ---------------------------------------------------------------------------------------------
// Puffy layered
// ---------------------------------------------------------------------------------------------

const PUFFY_KEY: FaceKey = 'luckiest-guy';
/** Rounding of the bubble letters (fraction of cap height). */
const PUFFY_ROUND = 0.075;
/** Width of the backing outline around the letters (fraction of cap height). */
const PUFFY_OUTLINE = 0.13;

/** Small letters are thinner by up to this, fraction of cap height, or nobody gets the scissors into their holes: all of it up to the first height (mm), nothing from the second. */
const PUFFY_THIN = 0.045, PUFFY_THIN_MM = [6, 14] as const;
/** ... but not these: the bar between their two holes is thin in the face already. */
const PUFFY_BARRED = 'Bb8';
/** The smallest foam pad a hand cuts, with a hair of the letter left round it. */
const PAD_MM = 2.4;
/** What stands over a letter: free of it by this, this much larger than the face has it; and an A's ring with the hole in it (radii). Fractions of cap height. */
const PUFFY_GAP = 0.09, PUFFY_MARK = 1.2, PUFFY_RING = 0.2, PUFFY_RING_HOLE = 0.085;
/** About half the stroke of a bubble letter, fraction of cap height: what a copy's own stroke weight (CopyShape.stroke) scales. */
const PUFFY_HALF_STROKE = 0.12;

/** A bubble letter as somebody with scissors draws it. The face has an Å in one blob with its ring, and dots too small to cut. */
function puffyBox(ch: string, env: LetterEnv): GlyphBox | null {
  const own = ttBox(PUFFY_KEY, ch, 1, 0.07);
  if (!own || drawnShut(ch, env)) return own;
  const ring = ch === 'Å' || ch === 'å', box = ring ? ttBox(PUFFY_KEY, ch === 'Å' ? 'A' : 'a', 1, 0.07)! : own, d = box.data as TTData;
  const [a, b] = PUFFY_THIN_MM, thin = PUFFY_BARRED.includes(ch) ? 0 : PUFFY_THIN * Math.max(0, Math.min(1, (b - env.capPx / env.pxPerMm) / (b - a)));
  const all = letterRings(d, 0.004), over = ring ? [] : all.filter(standsOver), top = Math.min(...all.filter((r) => !standsOver(r)).flatMap((r) => r.map((p) => p[1])));
  let marks: Ring[] | undefined;
  if (ring) {
    const x = (box.ink.x0 + box.ink.x1) / 2, y = top - PUFFY_GAP - PUFFY_RING, circle = (r: number, way: number): Ring => Array.from({ length: 48 }, (_, i) => [x + r * Math.cos((way * i * Math.PI) / 24), y + r * Math.sin((way * i * Math.PI) / 24)] as Vec2);
    marks = [circle(PUFFY_RING, 1), circle(PUFFY_RING_HOLE, -1)];
  } else if (over.length && over.length < all.length) {
    const p = over.flat(), xs = p.map((q) => q[0]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = Math.max(...p.map((q) => q[1]));
    marks = over.map((r) => r.map((q) => [x + PUFFY_MARK * (q[0] - x), top - PUFFY_GAP + PUFFY_MARK * (q[1] - y)] as Vec2));
  }
  return { ...box, ink: marks ? { ...box.ink, y0: Math.min(...marks.flat().map((p) => p[1])) } : box.ink, data: { ...d, thin, marks } satisfies TTData };
}

export function autoBackingColor(letter: RGB): RGB {
  return luminance(letter) > 0.55 ? '#23331f' : '#fbf8f1';
}

function makePuffy(): FontImpl {
  /** Glyph-space rings as this copy of the letter is cut (g.own), in layer px. */
  const own = (g: PlacedGlyph, rings: Ring[]): Ring[] => {
    const w = copyWarp(g.own, [(g.box.ink.x0 + g.box.ink.x1) / 2, -0.5]);
    return mapRings(rings.map((r) => r.map(w)), g.mat);
  };
  const ownRings = (g: PlacedGlyph): Ring[] => own(g, ttGlyphRings(g.box, 0.25 / Math.max(8, g.capPx)));
  const roundedMask = (g: PlacedGlyph) => {
    // morphological opening rounds every outside corner without closing the gaps between arms
    const r1 = PUFFY_ROUND * g.capPx;
    const u = unionMask(ownRings(g), r1 + 2);
    if (!u) return null;
    const { marks, thin = 0 } = g.box.data as TTData, part = (rings: Ring[]) => rasterizeRings(own(g, rings), u.mask.width, u.mask.height, u.ox, u.oy);
    const shrunk = offsetMask(marks ? part(letterRings(g.box.data as TTData, 0.25 / Math.max(8, g.capPx))) : u.mask, -r1);
    const m = offsetMask(shrunk, r1 * 1.08 - thin * g.capPx + (g.own.stroke - 1) * PUFFY_HALF_STROKE * g.capPx);
    if (marks) part(marks).data.forEach((v, i) => { if (v > m.data[i]) m.data[i] = v; });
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
    glyph: (ch, env) => puffyBox(ch, env),
    kern: (a, b) => ttKern(a, b) + 0.06,
    defaultBacking: 'outline',
    ownBacking: ['outline'],
    letterPolys: (g) => ownRings(g),
    build(glyphs, env) {
      const letters: PieceSource[] = [];
      const backings: PieceSource[] = [];
      const foamMm = 1.2, padPx = PAD_MM * env.pxPerMm;
      const wantOutline = (env.layer.backing === 'font' ? 'outline' : env.layer.backing) === 'outline';
      for (const g of glyphs) {
        const rm = roundedMask(g);
        if (!rm) continue;
        // (nobody cuts a pad that fits under strokes so thin: those letters are stuck flat on the layer below)
        const raised = wantOutline && offsetMask(rm.mask, -padPx / 2).data.some((v) => v > 127);
        const look = pieceLook(env, raised ? { glue: { type: 'foam-pads' } } : undefined);
        const p = pieceFromMask(`g${g.index}`, rm.mask, rm.ox, rm.oy, { kind: 'color', color: g.color }, look, {
          seed: g.cutSeed,
          marginMm: 0,
          elevationMm: raised ? foamMm : wantOutline ? paperThicknessMm(look) : 0,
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
          const rings = ws.flatMap((g) => ownRings(g));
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

/**
 * Burnt serif 'chip' mode: each letter printed on its own parchment tile, burned all round
 * (silhouette print: no tiles, the letters themselves are cut out).
 */
function burntTiles(env: LetterEnv): boolean {
  return (env.layer.backing === 'font' ? 'chip' : env.layer.backing) === 'chip' && !silhouettePrint(env);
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
    apart: true,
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
        const ink = luminance(paper) > 0.3 ? mix(g.color, '#140c06', 0.12) : g.color;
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
          const p = pieceFromRings(`g${g.index}`, [ring], { kind: 'color', color: paper }, newsLook(look, g.seed), { seed: g.cutSeed, marginMm: 0 });
          if (!p) continue;
          const local = translateRings(rings, -p.originX, -p.originY);
          p.fill = { kind: 'printed', paperColor: paper, draw: (c) => printInk(c, local) };
          out.push(p);
          continue;
        }
        const u = unionMask(rings);
        if (!u) continue;
        const local = translateRings(rings, -u.ox, -u.oy);
        // silhouette print: the letter cut close from plain paper of its colour (a wide margin
        // blurs it into a blob)
        const sil = silhouettePrint(env);
        const fill: FillSpec = sil ? { kind: 'color', color: g.color } : { kind: 'printed', paperColor: paper, draw: (c) => printInk(c, local) };
        const sLook = sil ? silhouetteLook(env, look) : look;
        const p = pieceFromMask(`g${g.index}`, u.mask, u.ox, u.oy, fill, sLook, { seed: g.cutSeed, marginMm: sil ? silhouetteMarginMm(sLook) : 1.2 });
        if (p) out.push(p);
      }
      return out;
    },
  };
}

export const PRINT_FONTS: FontImpl[] = [makeHeadline(), makePuffy(), makeBurnt()];
