/**
 * A scrap with a letter on it, as scissors take it out of a printed page (lettering made from now on: TextLayer.clipV 2): four
 * straight cuts, not quite square to the print, now and then a fifth where one side took two snips or a corner was clipped off.
 * And the other print of that page which came along.
 */
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import { face, type FaceKey } from './fontFiles';
import { flattenGlyph } from './ttf';

type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/**
 * A page colour as it is printed: where the paper is as good as bare, nothing is printed at all (no screen of dots over a
 * white margin or over newsprint's own grey). Black is the black plate alone: solid, and no coloured rim from plates out of line.
 */
export function asPrinted(c: string, newsprint: boolean): string {
  const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  // (not quite 0: a photo takes the colour of the plates from the shares of red, green and blue, which mean nothing in none at all)
  if (v.every((x) => x < 56)) return newsprint ? '#222222' : c;
  return Math.min(...v) > (newsprint ? 200 : 235) && Math.max(...v) - Math.min(...v) < (newsprint ? 45 : 14) ? '#ffffff' : c;
}

/** Ink that lies not quite evenly on newsprint: small pale places where the sheet's hollows took less. Within the current clip. */
export function patchyInk(c: Ctx2D, seed: number, x0: number, y0: number, x1: number, y1: number): void {
  const r = new Rng(hashSeed(seed, 'patchy'));
  c.fillStyle = 'rgba(255,255,255,0.3)';
  for (let i = 0; i < 110; i++) {
    c.beginPath();
    c.ellipse(r.range(x0, x1), r.range(y0, y1), r.range(0.005, 0.022), r.range(0.004, 0.012), r.range(0, 3.14), 0, 6.2832);
    c.fill();
  }
}

/** The scrap round a letter's ink (glyph space, cap units). Its left side lies at x = 0, so the ink starts at dx. */
export function snippedScrap(ink: { x0: number; y0: number; x1: number; y1: number }, r: Rng): { chip: Vec2[]; dx: number } {
  // margins: every side its own, and now and then one side that kept much more of the page
  const p = [r.range(0.07, 0.19), r.range(0.07, 0.17), r.range(0.07, 0.19), r.range(0.07, 0.17)]; // l t r b
  if (r.chance(0.25)) p[r.int(0, 3)] += r.range(0.1, 0.26);
  const x1 = ink.x1 - ink.x0 + p[0] + p[2], y0 = ink.y0 - p[1], y1 = ink.y1 + p[3];
  const j = () => r.range(-0.045, 0.045);
  let chip: Vec2[] = [
    [j(), y0 + j()],
    [x1 + j(), y0 + j()],
    [x1 + j(), y1 + j()],
    [j(), y1 + j()],
  ];
  const k = r.int(0, 3), a = chip[k], b = chip[(k + 1) % 4], prev = chip[(k + 3) % 4];
  const toward = (from: Vec2, to: Vec2, t: number): Vec2 => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  const roll = r.float();
  if (roll < 0.14) chip = [...chip.slice(0, k), toward(a, prev, r.range(0.08, 0.16)), toward(a, b, r.range(0.12, 0.3)), ...chip.slice(k + 1)]; // a corner clipped
  else if (roll < 0.45) {
    // the second snip did not go on quite where the first one led
    const m = toward(a, b, r.range(0.3, 0.7)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, out = r.range(0.015, 0.05);
    chip = [...chip.slice(0, k + 1), [m[0] + ((b[1] - a[1]) / l) * out, m[1] - ((b[0] - a[0]) / l) * out], ...chip.slice(k + 1)];
  }
  return { chip, dx: p[0] - ink.x0 };
}

const WORDS =
  'the and winter sale new holiday gift snow merry price only free best star light home news today for with from season joy peace family recipe offer week style city club tree warm bright party night'.split(
    ' ',
  );

/** Traces one character of a face at the origin of the canvas; returns how far the pen goes on (cap units). */
function fillChar(c: Ctx2D, key: FaceKey, ch: string, sz: number, capPx: number): number {
  const ff = face(key), sc = sz / ff.capHeight, gg = ff.glyph(ff.glyphIndex(ch.codePointAt(0)!));
  if (gg.contours.length) {
    c.beginPath();
    for (const ring of flattenGlyph(gg, sc, 0.25 / Math.max(8, capPx * sz))) {
      ring.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
    }
    c.fill('nonzero');
  }
  return gg.advance * sc;
}

/** Draws a run of tiny body text from x until maxX at baseline y. */
export function textRun(c: Ctx2D, key: FaceKey, x: number, y: number, sz: number, maxX: number, r: Rng, capPx: number): void {
  const ff = face(key);
  const sc = sz / ff.capHeight;
  while (x < maxX) {
    const word = WORDS[r.int(0, WORDS.length - 1)];
    const wordW = [...word].reduce((s, ch) => s + ff.glyph(ff.glyphIndex(ch.codePointAt(0)!)).advance * sc, 0);
    if (x + wordW > maxX) break;
    for (const ch of word) {
      c.save();
      c.translate(x, y);
      x += fillChar(c, key, ch, sz, capPx);
      c.restore();
    }
    x += sz * 0.45;
  }
}

/** Small print a headline letter has beside it. */
export const PAGE_FACES: FaceKey[] = ['courier-prime', 'playfair-400', 'oswald-400'];

/**
 * What else of a newspaper page came along on a headline letter's scrap, in `ink`: lines of small print under or over it,
 * a column rule beside it, or the edge of the next letter of the headline it was cut out of. `chip` and the letter's box
 * are in glyph space.
 */
export function headlinePage(c: Ctx2D, seed: number, chip: Vec2[], letter: { x0: number; y0: number; x1: number; y1: number }, key: FaceKey, ink: string, capPx: number): void {
  const xs = chip.map((p) => p[0]), ys = chip.map((p) => p[1]);
  const cx0 = Math.min(...xs), cx1 = Math.max(...xs), cy0 = Math.min(...ys), cy1 = Math.max(...ys);
  const r = new Rng(hashSeed(seed, 'page'));
  c.fillStyle = ink;
  // the next letter of the headline, of which the scissors left a sliver
  if (r.chance(0.3)) {
    const before = r.chance(0.5), letters = 'AEINORSTHLMDC', nch = letters[r.int(0, letters.length - 1)];
    // (a sliver only, with paper between: more reads as one more letter of the word)
    const room = before ? letter.x0 - cx0 : cx1 - letter.x1, show = Math.min(room - 0.055, r.range(0.015, 0.05));
    if (show > 0.01) {
      const ff = face(key), sc = 1 / ff.capHeight, g = ff.glyph(ff.glyphIndex(nch.codePointAt(0)!));
      c.save();
      c.translate(before ? cx0 + show - g.xMax * sc : cx1 - show - g.xMin * sc, letter.y1 > 0.1 ? 0 : letter.y1);
      fillChar(c, key, nch, 1, capPx);
      c.restore();
    }
  }
  // lines of the small print under or over the headline
  if (r.chance(0.35)) {
    const under = r.chance(0.65), sz = r.range(0.07, 0.095), face_ = PAGE_FACES[r.int(1, 2)];
    for (let i = 0; i < 3; i++) {
      const y = under ? letter.y1 + 0.05 + sz + i * sz * 1.6 : letter.y0 - 0.05 - i * sz * 1.6;
      if (y - sz > cy1 + 0.1 || y < cy0 - 0.1) break;
      textRun(c, face_, cx0 - 0.3 + r.float() * 0.2, y, sz, cx1 + 0.5, r, capPx);
    }
  }
  // the rule between two columns
  if (r.chance(0.16)) {
    const left = r.chance(0.5), t = r.range(0.012, 0.02);
    const x = left ? cx0 + (letter.x0 - cx0) * r.range(0.3, 0.6) : cx1 - (cx1 - letter.x1) * r.range(0.3, 0.6);
    c.fillRect(x - t / 2, cy0 - 0.3, t, cy1 - cy0 + 0.6);
  }
}
