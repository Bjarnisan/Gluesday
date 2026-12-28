/**
 * Ransom-note lettering: every letter clipped from a different magazine or newspaper page.
 * Per letter (seeded by layer seed + character + occurrence, so letters keep their look when
 * other letters change): a random typeface, case, size and ink style, printed on a page colour
 * (or photo gradient) with stray print around it; the CHIP (a scissor-cut quadrilateral) is the
 * paper piece. Chips mix magazine, newspaper, photo and printer paper.
 */
import type { FillSpec, PieceSource, Ring } from '../build/types';
import type { PaperTypeId, RGB, Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import {
  type GlyphBox,
  type LetterEnv,
  type PlacedGlyph,
  contrastRatio,
  luminance,
  mix,
  paperThicknessMm,
  pieceFromMask,
  pieceFromRings,
  pieceLook,
  shade,
  silhouetteLook,
  silhouetteMarginMm,
  silhouettePrint,
  unionMask,
} from './common';
import { face, loadFaces, type FaceKey } from './fontFiles';
import { asPrinted, NEWS_BLACK, newsLook, pageBlock, pagePicture, textRun } from './scraps';
import { applyMat, mapRings, orientCW, type Mat } from './geom';
import type { FontImpl } from './layout';
import { tracePath, ttBox, ttGlyphRings, type TTData } from './printFonts';
import { PAPER } from '../model/paperColours';

interface RansomFace {
  key: FaceKey;
  w: number;
  /** Has distinct lowercase. */
  lower: boolean;
  size?: number;
}

export const RANSOM_FACES: RansomFace[] = [
  { key: 'abril-fatface', w: 1.2, lower: true },
  { key: 'alfa-slab-one', w: 1, lower: true },
  { key: 'anton', w: 1, lower: true },
  { key: 'archivo-black', w: 1, lower: true },
  { key: 'bebas-neue', w: 1, lower: false, size: 1.05 },
  { key: 'bowlby-one-sc', w: 0.8, lower: false },
  { key: 'bungee', w: 0.8, lower: false },
  { key: 'chewy', w: 0.7, lower: true },
  { key: 'courier-prime-700', w: 0.8, lower: true },
  { key: 'dm-serif-display', w: 1.1, lower: true },
  { key: 'lobster', w: 0.5, lower: true },
  { key: 'luckiest-guy', w: 0.7, lower: false },
  { key: 'oswald-700', w: 1, lower: true },
  { key: 'playfair-900', w: 1.1, lower: true },
  { key: 'playfair-400', w: 0.8, lower: true },
  { key: 'righteous', w: 0.7, lower: true },
  { key: 'rye', w: 0.6, lower: true },
  { key: 'special-elite', w: 0.7, lower: true },
  { key: 'staatliches', w: 0.8, lower: false },
  { key: 'ultra', w: 1, lower: true },
  { key: 'black-ops-one', w: 0.6, lower: false },
  { key: 'permanent-marker', w: 0.4, lower: false },
  { key: 'mountains-of-christmas-700', w: 0.5, lower: true },
  { key: 'berkshire-swash', w: 0.4, lower: true },
  { key: 'pacifico', w: 0.25, lower: true },
];

const BODY_FACES: FaceKey[] = ['courier-prime', 'playfair-400', 'oswald-400'];

interface PageColor {
  c: RGB;
  w: number;
  /** second colour for photo-like gradients */
  c2?: RGB;
}

const PAGES: PageColor[] = [
  { c: '#f7f5ef', w: 3 },
  { c: '#e8e1cf', w: 1.5 },
  { c: PAPER.black, w: 1.3 },
  { c: PAPER.red, w: 0.9 },
  { c: '#f4d03f', w: 0.8 },
  { c: PAPER.scrapBlue, w: 0.6 },
  { c: '#ef7fa8', w: 0.5 },
  { c: '#2e8b57', w: 0.5 },
  { c: '#c9a77c', w: 0.4 },
  { c: '#f2efe8', w: 0.5, c2: '#9fb7c9' },
  { c: '#3b2c4f', w: 0.4, c2: '#c0587e' },
  { c: '#f6e0b5', w: 0.4, c2: '#d9864a' },
  { c: '#203b2a', w: 0.4, c2: '#6d9b58' },
];

type InkStyle = 'plain' | 'shadow' | 'outline' | 'bar';

interface Fragment {
  kind: 'text' | 'neighbour' | 'rule';
  side: number;
  seed: number;
}

interface RansomData {
  tt: TTData;
  /** Offset of the glyph pen inside glyph space (cap units). */
  dx: number;
  /** Chip polygon (glyph space). */
  chip: Vec2[];
  inkStyle: InkStyle;
  paper: PaperTypeId;
  fragments: Fragment[];
  size: number;
}

interface RansomColors {
  bg: PageColor;
  bgColor: RGB;
  ink: RGB;
  accent: RGB;
  paper: PaperTypeId;
  /** Where the letter's colour went: the printed letter, or the page it was snipped from. */
  role: 'ink' | 'chip';
  /** Newsprint as it is made now: its small print is solid black. */
  solid?: boolean;
  /** A magazine scrap with a bit of a picture on it (its seed), and the edge of a colour block along one side. */
  picture?: number;
  block?: number;
}

function pickWeighted<T extends { w: number }>(arr: T[], r: Rng): T {
  const tot = arr.reduce((s, a) => s + a.w, 0);
  let x = r.float() * tot;
  for (const a of arr) {
    x -= a.w;
    if (x <= 0) return a;
  }
  return arr[arr.length - 1];
}

function chooseBg(ink: RGB, r: Rng, forced: RGB | null, pages: PageColor[] = PAGES): { page: PageColor; color: RGB } {
  if (forced) return { page: { c: forced, w: 1 }, color: forced };
  for (let t = 0; t < 10; t++) {
    const p = pickWeighted(pages, r);
    const avg = p.c2 ? mix(p.c, p.c2, 0.5) : p.c;
    if (contrastRatio(ink, avg) >= 2.6 && (!p.c2 || (contrastRatio(ink, p.c) >= 2 && contrastRatio(ink, p.c2) >= 2))) return { page: p, color: p.c };
  }
  const c = luminance(ink) > 0.4 ? PAPER.black : '#f7f5ef';
  return { page: { c, w: 1 }, color: c };
}

function ransomGlyph(ch: string, seed: number): GlyphBox | null {
  const r = new Rng(hashSeed(seed, 'ransom'));
  const f = pickWeighted(RANSOM_FACES, r);
  let c = ch;
  if (f.lower && ch.toUpperCase() !== ch.toLowerCase() && r.chance(0.32)) c = ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase();
  const ff = face(f.key);
  const isLower = c !== c.toUpperCase() && ff.hasGlyph(c.codePointAt(0)!);
  let size = (f.size ?? 1) * r.range(0.84, 1.2);
  if (isLower) size *= Math.min(1.5, (ff.capHeight / Math.max(1, ff.xHeight)) * 0.8);
  let box = ttBox(f.key, c, size, 0);
  if (!box) box = ttBox(f.key, ch, size, 0);
  if (!box) return null;
  const tt = box.data as TTData;
  const ink = box.ink;
  const w = Math.max(0.05, ink.x1 - ink.x0);
  // chip padding (cap units); sometimes one generous side showing more of the page
  const pad = () => r.range(0.06, 0.17) * Math.max(0.8, size);
  const p = [pad(), pad(), pad(), pad()]; // l t r b
  if (r.chance(0.2)) p[r.int(0, 3)] += r.range(0.15, 0.4);
  const x0 = 0;
  const x1 = w + p[0] + p[2];
  const y0 = ink.y0 - p[1];
  const y1 = ink.y1 + p[3];
  // scissor-cut quadrilateral: straight cuts that are not quite parallel to the print
  const j = () => r.range(-0.045, 0.045);
  let chip: Vec2[] = [
    [x0 + j(), y0 + j()],
    [x1 + j(), y0 + j()],
    [x1 + j(), y1 + j()],
    [x0 + j(), y1 + j()],
  ];
  if (r.chance(0.18)) {
    // a snipped-off corner
    const k = r.int(0, 3);
    const a = chip[k];
    const prev = chip[(k + 3) % 4];
    const next = chip[(k + 1) % 4];
    const t1 = r.range(0.12, 0.3);
    const t2 = r.range(0.12, 0.3);
    const c1: Vec2 = [a[0] + (prev[0] - a[0]) * t1, a[1] + (prev[1] - a[1]) * t1];
    const c2: Vec2 = [a[0] + (next[0] - a[0]) * t2, a[1] + (next[1] - a[1]) * t2];
    chip = [...chip.slice(0, k), c1, c2, ...chip.slice(k + 1)];
  }
  // rotate the cut relative to the print a little
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const a = r.range(-0.06, 0.06);
  chip = chip.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)]);

  const styleRoll = r.float();
  const inkStyle: InkStyle = styleRoll < 0.68 ? 'plain' : styleRoll < 0.8 ? 'shadow' : styleRoll < 0.9 ? 'outline' : 'bar';
  const paperRoll = r.float();
  const paper: PaperTypeId = paperRoll < 0.56 ? 'magazine' : paperRoll < 0.8 ? 'newspaper' : paperRoll < 0.9 ? 'glossy-photo' : 'printer';
  const fragments: Fragment[] = [];
  if (r.chance(0.45)) fragments.push({ kind: 'text', side: r.int(0, 3), seed: r.int(0, 1e9) });
  if (r.chance(0.22)) fragments.push({ kind: 'neighbour', side: r.chance(0.5) ? 0 : 2, seed: r.int(0, 1e9) });
  if (r.chance(0.14)) fragments.push({ kind: 'rule', side: r.int(0, 3), seed: r.int(0, 1e9) });
  const data: RansomData = { tt, dx: p[0] - ink.x0, chip, inkStyle, paper, fragments, size };
  const bx0 = Math.min(...chip.map((q) => q[0]));
  const bx1 = Math.max(...chip.map((q) => q[0]));
  const by0 = Math.min(...chip.map((q) => q[1]));
  const by1 = Math.max(...chip.map((q) => q[1]));
  return {
    advance: bx1 - bx0 + r.range(-0.06, 0.05),
    ink: { x0: bx0, y0: by0, x1: bx1, y1: by1 },
    data,
  };
}

/** Neutral pages (white, cream, newsprint, black): the letter's own colour stands out on them. */
const NEUTRAL_PAGES: PageColor[] = PAGES.filter((p) => !p.c2 && colorfulness(p.c) < 0.12);

function colorfulness(c: RGB): number {
  const [r, g, b] = [c.slice(1, 3), c.slice(3, 5), c.slice(5, 7)].map((h) => parseInt(h, 16) / 255);
  return Math.max(r, g, b) - Math.min(r, g, b);
}

/** Black or white print, whichever reads better on `page`. */
function printOn(page: RGB): RGB {
  return contrastRatio(PAPER.black, page) >= contrastRatio('#f7f5ef', page) ? PAPER.black : '#f7f5ef';
}

/** Share of letters whose colour is the page they were cut from (the rest: the printed letter). */
const CHIP_ROLE_SHARE = 0.4;

/**
 * Colours for a placed letter. The letter's colour (palette / per-letter colour) always shows
 * up big: either as the ink of the letter, printed on a page chosen to contrast (mostly plain
 * white / newsprint / black pages so the colour reads), or as the page itself, the letter then
 * printed in black or white on it. backingColor forces every page colour (the colour is the ink).
 * The tight cut (backing 'none') only shows a sliver of page, so there the colour is the ink.
 */
function resolveColors(g: PlacedGlyph, env: LetterEnv): RansomColors {
  const d = g.box.data as RansomData;
  const r = new Rng(hashSeed(g.seed, 'ransom-col'));
  const c = g.color;
  const forced = env.layer.backingColor;
  const mode = env.layer.backing === 'font' ? 'chip' : env.layer.backing;
  const roll = r.float();
  // near-white as a page would just look like plain paper: keep it as ink on a darker page
  const role: RansomColors['role'] = !forced && mode !== 'none' && roll < CHIP_ROLE_SHARE && luminance(c) < 0.75 ? 'chip' : 'ink';
  let page: PageColor;
  let color: RGB;
  let ink: RGB;
  if (role === 'chip') {
    page = { c, w: 1 };
    color = c;
    ink = printOn(c);
  } else {
    ink = c;
    const pick = forced ? chooseBg(ink, r, forced) : chooseBg(ink, r, null, r.chance(env.layer.clipV === 2 ? 0.4 : 0.75) ? NEUTRAL_PAGES : PAGES);
    page = pick.page;
    color = pick.color;
  }
  let paper = d.paper;
  // newspaper is greyish: bright page colours come from magazines
  if (paper === 'newspaper' && luminance(color) < 0.55 && luminance(color) > 0.08) paper = 'magazine';
  if (paper === 'newspaper' && colorfulness(color) > 0.25) paper = 'magazine';
  const accent =
    role === 'chip'
      ? luminance(c) > 0.2
        ? shade(c, 0.5)
        : mix(c, '#ffffff', 0.45)
      : luminance(ink) > 0.5
        ? shade(ink, 0.35)
        : luminance(color) < 0.3
          ? '#f7f5ef'
          : PAPER.black;
  const out: RansomColors = { bg: page, bgColor: color, ink, accent, paper, role };
  if (env.layer.clipV !== 2) return out;
  const news = paper === 'newspaper';
  // a magazine page is full of pictures and colour blocks; a chosen backing colour stays plain
  const p = new Rng(hashSeed(g.seed, 'page-art')), glossy = paper === 'magazine' || paper === 'glossy-photo';
  const picture = glossy && !forced && p.chance(0.4) ? p.int(0, 1e9) : undefined;
  const block = glossy && !forced && p.chance(0.22) ? p.int(0, 1e9) : undefined;
  return { ...out, bg: { ...page, c: asPrinted(page.c, news) }, bgColor: asPrinted(color, news), ink: asPrinted(ink, news), accent: asPrinted(accent, news), solid: news, picture, block };
}

function glyphRings(tt: TTData, capPx: number): Ring[] {
  return ttGlyphRings({ advance: 0, ink: { x0: 0, y0: 0, x1: 0, y1: 0 }, data: tt }, 0.25 / Math.max(8, capPx));
}

type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function drawRansom(c: Ctx2D, d: RansomData, col: RansomColors, capPx: number): void {
  const xs = d.chip.map((p) => p[0]);
  const ys = d.chip.map((p) => p[1]);
  const cx0 = Math.min(...xs);
  const cx1 = Math.max(...xs);
  const cy0 = Math.min(...ys);
  const cy1 = Math.max(...ys);
  const x0 = cx0 - 0.8;
  const x1 = cx1 + 0.8;
  const y0 = cy0 - 0.8;
  const y1 = cy1 + 0.8;
  // the page
  if (col.bg.c2) {
    const gr = c.createLinearGradient(cx0, cy0, cx1, cy1);
    gr.addColorStop(0, col.bg.c);
    gr.addColorStop(1, col.bg.c2);
    c.fillStyle = gr;
  } else c.fillStyle = col.bgColor;
  c.fillRect(x0, y0, x1 - x0, y1 - y0);
  if (col.picture !== undefined) pagePicture(c, col.picture, { x0: cx0, y0: cy0, x1: cx1, y1: cy1 }, col.bgColor, luminance(col.ink) > luminance(col.bgColor));

  const ff = face(d.tt.faceKey);
  const gl = d.tt.gid ? ff.glyph(d.tt.gid) : null;
  const sc = d.tt.scale;
  const gx0 = gl ? d.dx + gl.xMin * sc : cx0;
  const gx1 = gl ? d.dx + gl.xMax * sc : cx1;
  const gy0 = gl ? -gl.yMax * sc : cy0;
  const gy1 = gl ? -gl.yMin * sc : cy1;
  const faint = col.solid ? (luminance(col.bgColor) > 0.45 ? NEWS_BLACK : '#ffffff') : luminance(col.bgColor) > 0.45 ? 'rgba(25,22,20,0.78)' : 'rgba(250,248,240,0.8)';

  // stray print around the letter (continues past the cut, as on the real page)
  for (const fr of d.fragments) {
    const r = new Rng(fr.seed);
    if (fr.kind === 'rule') {
      c.fillStyle = r.chance(0.5) ? col.accent : faint;
      const t = 0.025 + r.float() * 0.03;
      if (fr.side === 1) c.fillRect(x0, (cy0 + gy0) / 2 - t / 2, x1 - x0, t);
      else if (fr.side === 3) c.fillRect(x0, (cy1 + gy1) / 2 - t / 2, x1 - x0, t);
      else if (fr.side === 0) c.fillRect((cx0 + gx0) / 2 - t / 2, y0, t, y1 - y0);
      else c.fillRect((cx1 + gx1) / 2 - t / 2, y0, t, y1 - y0);
    } else if (fr.kind === 'text') {
      const key = BODY_FACES[r.int(0, BODY_FACES.length - 1)];
      const sz = 0.075 + r.float() * 0.04;
      const lh = sz * 1.7;
      c.fillStyle = faint;
      if (fr.side === 1) {
        for (let y = gy0 - 0.05; y > cy0 - 0.3; y -= lh) textRun(c, key, x0 + r.float() * 0.2, y, sz, x1, r, capPx);
      } else if (fr.side === 3) {
        for (let y = gy1 + 0.05 + sz; y - sz < cy1 + 0.3; y += lh) textRun(c, key, x0 + r.float() * 0.2, y, sz, x1, r, capPx);
      } else if (fr.side === 0) {
        if (gx0 - cx0 > sz * 1.5) for (let y = cy0 + sz; y < cy1 + 0.3; y += lh) textRun(c, key, x0 + r.float() * 0.3, y, sz, gx0 - 0.04, r, capPx);
      } else if (cx1 - gx1 > sz * 1.5) {
        for (let y = cy0 + sz; y < cy1 + 0.3; y += lh) textRun(c, key, gx1 + 0.05, y, sz, x1, r, capPx);
      }
    } else if (fr.kind === 'neighbour' && gl) {
      // part of the neighbouring letter of the original word, cut through by the scissors
      const letters = 'AEINORSTHLMDCaenorst';
      const nch = letters[r.int(0, letters.length - 1)];
      const gid = ff.glyphIndex(nch.codePointAt(0)!);
      if (gid) {
        const gg = ff.glyph(gid);
        const gap = 0.04 * d.size;
        const ox = fr.side === 0 ? d.dx + gl.xMin * sc - gap - gg.xMax * sc : d.dx + gl.advance * sc + gap - Math.min(0, gg.xMin * sc);
        c.save();
        c.translate(ox, 0);
        c.fillStyle = col.ink;
        tracePath(c, glyphRings({ faceKey: d.tt.faceKey, gid, scale: sc }, capPx));
        c.fill('nonzero');
        c.restore();
      }
    }
  }

  if (col.block !== undefined) pageBlock(c, col.block, { x0: cx0, y0: cy0, x1: cx1, y1: cy1 }, { x0: d.dx + gx0 - d.dx, y0: gy0, x1: gx1, y1: gy1 });
  const glyph = glyphRings(d.tt, capPx);
  // a bar behind the letter only when the letter keeps its colour on it
  const style: InkStyle = d.inkStyle === 'bar' && (col.role === 'chip' || contrastRatio(col.ink, col.accent) < 2.2) ? 'plain' : d.inkStyle;
  c.save();
  c.translate(d.dx, 0);
  if (style === 'bar' && gl) {
    c.fillStyle = col.accent;
    c.fillRect(gl.xMin * sc - 0.06, gy0 - 0.05, (gl.xMax - gl.xMin) * sc + 0.12, gy1 - gy0 + 0.1);
  }
  if (style === 'shadow') {
    c.save();
    c.translate(0.035 * d.size, 0.035 * d.size);
    c.fillStyle = col.accent;
    tracePath(c, glyph);
    c.fill('nonzero');
    c.restore();
  }
  c.fillStyle = col.ink;
  tracePath(c, glyph);
  c.fill('nonzero');
  if (style === 'outline') {
    c.lineWidth = 0.025 * d.size;
    c.lineJoin = 'round';
    c.strokeStyle = col.accent;
    tracePath(c, glyph);
    c.stroke();
  }
  c.restore();
}

function makeFill(g: PlacedGlyph, d: RansomData, col: RansomColors, ox: number, oy: number): FillSpec {
  const m: Mat = g.mat;
  return {
    kind: 'printed',
    paperColor: col.bgColor,
    draw: (c) => {
      c.save();
      c.translate(-ox, -oy);
      c.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
      drawRansom(c, d, col, g.capPx);
      c.restore();
    },
  };
}

function matShift(m: Mat, dx: number): Mat {
  return [m[0], m[1], m[2], m[3], m[4] + m[0] * dx, m[5] + m[1] * dx];
}

function mapRingPts(m: Mat, pts: Vec2[]): Ring {
  return pts.map((p) => applyMat(m, p));
}

export function makeRansom(): FontImpl {
  return {
    id: 'ransom',
    spaceWidth: 0.36,
    jitter: { rot: 1.1, baseline: 1.4, size: 0.6, min: 0.3 },
    async prepare() {
      await loadFaces([...RANSOM_FACES.map((f) => f.key), ...BODY_FACES]);
    },
    glyph: (ch, _env, seed) => ransomGlyph(ch, seed),
    kern: () => 0,
    defaultBacking: 'chip',
    ownBacking: ['chip', 'outline'],
    letterPolys: (g) => [mapRingPts(g.mat, (g.box.data as RansomData).chip)],
    build(glyphs, env) {
      // silhouette print: a chip would be a plain black rectangle - cut the letters out instead
      const silhouette = silhouettePrint(env);
      const mode = silhouette ? 'none' : env.layer.backing === 'font' ? 'chip' : env.layer.backing;
      const out: PieceSource[] = [];
      const under: PieceSource[] = [];
      // collage order: mostly left to right, with a few swaps
      const order = glyphs.map((g, i) => ({ g, k: i + new Rng(hashSeed(g.seed, 'z')).range(-1.2, 1.2) })).sort((a, b) => a.k - b.k);
      order.forEach(({ g }, zi) => {
        const d = g.box.data as RansomData;
        const col = resolveColors(g, env);
        // (silhouette: plain paper of the style / layer, not a magazine page)
        const own = silhouette ? silhouetteLook(env, pieceLook(env)) : pieceLook(env, { paper: { type: col.paper } });
        const look = !silhouette && env.layer.clipV === 2 ? newsLook(own, g.seed) : own;
        const th = paperThicknessMm(look);
        if (mode === 'none') {
          // cut tightly around the printed letter instead of a chip
          const rings = mapRings(glyphRings(d.tt, g.capPx), matShift(g.mat, d.dx));
          const u = unionMask(rings);
          if (!u) return;
          // (silhouette: the letter cut from plain paper of its colour, close round the shape)
          const fill: FillSpec = silhouette ? { kind: 'color', color: g.color } : makeFill(g, d, col, u.ox, u.oy);
          const p = pieceFromMask(`g${g.index}`, u.mask, u.ox, u.oy, fill, look, { seed: g.cutSeed, marginMm: silhouette ? silhouetteMarginMm(look) : 0.7 });
          if (p) out.push(p);
          return;
        }
        const ring = orientCW(mapRingPts(g.mat, d.chip));
        const p = pieceFromRings(`g${g.index}`, [ring], { kind: 'color', color: col.bgColor }, look, {
          seed: g.cutSeed,
          marginMm: 0,
          elevationMm: (zi % 3) * th * 0.5,
        });
        if (!p) return;
        p.fill = makeFill(g, d, col, p.originX, p.originY);
        out.push(p);
        if (mode === 'outline') {
          // mounted on a slightly bigger contrasting chip
          const r = new Rng(hashSeed(g.seed, 'mat'));
          const grow = (0.07 + r.float() * 0.05) * g.capPx;
          let cx = 0;
          let cy = 0;
          for (const [x, y] of ring) {
            cx += x / ring.length;
            cy += y / ring.length;
          }
          const big = ring.map(([x, y]) => {
            const dx = x - cx;
            const dy = y - cy;
            const l = Math.hypot(dx, dy) || 1;
            return [x + (dx / l) * grow * 1.3 + r.range(-0.2, 0.2) * grow, y + (dy / l) * grow * 1.3 + r.range(-0.2, 0.2) * grow] as Vec2;
          });
          const matColor = env.layer.backingColor ? (luminance(col.bgColor) > 0.5 ? PAPER.black : '#f7f5ef') : luminance(col.bgColor) > 0.5 ? PAPER.black : '#f7f5ef';
          const q = pieceFromRings(`b${g.index}`, [orientCW(big)], { kind: 'color', color: matColor }, pieceLook(env), {
            seed: hashSeed(g.cutSeed, 'b'),
            marginMm: 0,
          });
          if (q) under.push(q);
        }
      });
      return [...under, ...out];
    },
  };
}
