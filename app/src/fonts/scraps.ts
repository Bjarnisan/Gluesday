/**
 * A scrap with a letter on it, as scissors take it out of a printed page (lettering made from now on: TextLayer.clipV 2): four
 * straight cuts, not quite square to the print, now and then a fifth where one side took two snips or a corner was clipped off.
 * And the other print of that page which came along.
 */
import { hashSeed, Rng } from '../util/random';
import { face, type FaceKey } from './fontFiles';
import { flattenGlyph } from './ttf';
import type { PieceLook, Vec2 } from '../model/types';

type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** Newspaper black as it lies on the sheet: a dark grey (real ones reflect 0.02 to 0.3 of the paper round them), and a grey type. */
export const NEWS_BLACK = '#45423f', NEWS_GREY = '#6e6b67';

/**
 * How a newspaper scrap is printed and seen through. Its screen is too fine to see at any distance a card is looked at, so the
 * ink is drawn smooth (the drawing's own newsprint screen is coarser than a press's and saw-toothed the letters). The other
 * side comes through about half as much as through a whole page, more on one scrap than on the next. A choice of the user's own
 * stays.
 */
export function newsLook(look: PieceLook, seed: number): PieceLook {
  const p = look.paper;
  if (p.type !== 'newspaper') return look;
  return { ...look, paper: { ...p, printMode: p.printMode === 'auto' ? 'photo' : p.printMode, showThrough: p.showThrough ?? new Rng(hashSeed(seed, 'through')).range(0.04, 0.17) } };
}

/**
 * A page colour as it is printed: where the paper is as good as bare, nothing is printed at all (no screen of dots over a
 * white margin or over newsprint's own grey). Newspaper black is one dark grey.
 */
export function asPrinted(c: string, newsprint: boolean): string {
  const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  // (not quite 0: a photo takes the colour of the plates from the shares of red, green and blue, which mean nothing in none at all)
  if (v.every((x) => x < 56)) return newsprint ? NEWS_BLACK : c;
  return Math.min(...v) > (newsprint ? 200 : 235) && Math.max(...v) - Math.min(...v) < (newsprint ? 45 : 14) ? '#ffffff' : c;
}

/** Ink that lies not quite evenly on newsprint: small pale places where the sheet's hollows took less. Within the current clip. */
export function patchyInk(c: Ctx2D, seed: number, x0: number, y0: number, x1: number, y1: number): void {
  const r = new Rng(hashSeed(seed, 'patchy'));
  c.fillStyle = 'rgba(255,255,255,0.14)';
  for (let i = 0; i < 90; i++) {
    c.beginPath();
    c.ellipse(r.range(x0, x1), r.range(y0, y1), r.range(0.003, 0.012), r.range(0.002, 0.007), r.range(0, 3.14), 0, 6.2832);
    c.fill();
  }
}

/**
 * A bit of a picture from a magazine page under a letter, drawn here: colour areas out of focus, a sky with clouds, a tint
 * in coarse dots, or a stripe. It stays near the page's own lightness, on the far side from the letter's ink, so the letter
 * reads against it. `box` is in glyph space; `page` the scrap's colour; `dim` when the ink is the lighter of the two.
 */
export function pagePicture(c: Ctx2D, seed: number, box: { x0: number; y0: number; x1: number; y1: number }, page: string, dim: boolean): void {
  const r = new Rng(hashSeed(seed, 'picture'));
  const w = box.x1 - box.x0, h = box.y1 - box.y0;
  const base = [1, 3, 5].map((i) => parseInt(page.slice(i, i + 2), 16));
  const HUES = [[60, 110, 150], [90, 130, 70], [190, 120, 60], [160, 60, 80], [110, 90, 140], [210, 180, 90], [120, 100, 85]];
  const to = dim ? 0 : 255;
  /** The page's colour, t of the way to another, l of the way darker or lighter (away from the ink). */
  const tone = (hue: number[], t: number, l: number, a: number): string => `rgba(${base.map((v, i) => Math.round((v + (hue[i] - v) * t) * (1 - l) + to * l)).join()},${a.toFixed(2)})`;
  const patch = (x: number, y: number, rx: number, ry: number, col: string, clear: string, hard: number) => {
    c.save();
    c.translate(x, y);
    c.rotate(r.range(0, 3.14));
    c.scale(rx, ry);
    const g = c.createRadialGradient(0, 0, hard, 0, 0, 1);
    g.addColorStop(0, col);
    g.addColorStop(1, clear);
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  };
  const hue = HUES[r.int(0, HUES.length - 1)], other = HUES[r.int(0, HUES.length - 1)];
  const soft = (h_: number[], t: number, l: number, hard: number, size: number) =>
    patch(box.x0 + r.float() * w, box.y0 + r.float() * h, size * r.range(0.5, 1.5), size * r.range(0.35, 1), tone(h_, t, l, r.range(0.6, 0.95)), tone(h_, t, l, 0), hard);
  const kind = r.float();
  if (kind < 0.45) {
    // a photograph out of focus: big soft areas, a few smaller and crisper things in them
    for (let i = 0; i < 9; i++) soft(i % 3 ? hue : other, r.range(0.25, 0.75), r.range(0, 0.5), 0.1, 0.42);
    for (let i = 0; i < 16; i++) soft(r.chance(0.5) ? hue : other, r.range(0.2, 0.8), r.range(0, 0.7), 0.6, 0.085);
  } else if (kind < 0.65) {
    // a sky: deeper at the top, with clouds
    const g = c.createLinearGradient(0, box.y0, 0, box.y1);
    g.addColorStop(0, tone(HUES[0], 0.55, 0.05, 1));
    g.addColorStop(1, tone(HUES[0], 0.15, 0.3, 1));
    c.fillStyle = g;
    c.fillRect(box.x0 - 0.3, box.y0 - 0.3, w + 0.6, h + 0.6);
    for (let i = 0; i < 6; i++) patch(box.x0 + r.float() * w, box.y0 + r.float() * h, r.range(0.14, 0.34), r.range(0.05, 0.13), tone([235, 235, 235], 0.8, 0.1, 0.75), tone([235, 235, 235], 0.8, 0.1, 0), 0.25);
  } else if (kind < 0.82) {
    // a tint in coarse dots, fading to one side
    const step = r.range(0.045, 0.065), a = r.range(0, 6.28), ux = Math.cos(a), uy = Math.sin(a), reach = (Math.abs(ux) * w + Math.abs(uy) * h) / 2 || 1;
    c.fillStyle = tone(hue, 0.7, 0.25, 1);
    for (let y = box.y0 - step, row = 0; y < box.y1 + step; y += step, row++) {
      for (let x = box.x0 - step + (row % 2) * step * 0.5; x < box.x1 + step; x += step) {
        const k = 0.5 + ((x - box.x0 - w / 2) * ux + (y - box.y0 - h / 2) * uy) / reach / 2;
        const rad = step * 0.5 * Math.max(0, Math.min(1, k));
        if (rad < 0.006) continue;
        c.beginPath();
        c.arc(x, y, rad, 0, 6.2832);
        c.fill();
      }
    }
  } else {
    // stripes across the page's layout
    c.save();
    c.translate(box.x0 + w / 2, box.y0 + h / 2);
    c.rotate(r.range(-0.6, 0.6));
    for (let y = -h + r.range(0, 0.3); y < h; y += r.range(0.22, 0.5)) {
      c.fillStyle = tone(r.chance(0.5) ? hue : other, r.range(0.35, 0.85), r.range(0, 0.35), 1);
      c.fillRect(-w - h, y, 2 * (w + h), r.range(0.04, 0.16));
    }
    c.restore();
  }
}

/** The edge of the next colour block of the layout along one side of a magazine scrap, clear of the letter. */
export function pageBlock(c: Ctx2D, seed: number, box: { x0: number; y0: number; x1: number; y1: number }, letter: { x0: number; y0: number; x1: number; y1: number }): void {
  const r = new Rng(hashSeed(seed, 'block'));
  const side = r.int(0, 3), room = [letter.x0 - box.x0, letter.y0 - box.y0, box.x1 - letter.x1, box.y1 - letter.y1][side];
  const t = Math.min(room - 0.025, r.range(0.04, 0.2));
  if (t < 0.02) return;
  c.fillStyle = ['#c23a2e', '#e8b62c', '#2b62a8', '#2f8456', '#d9668f', '#f2eee4', '#26242a'][r.int(0, 6)];
  if (side === 0) c.fillRect(box.x0 - 0.8, box.y0 - 0.8, t + 0.8, box.y1 - box.y0 + 1.6);
  else if (side === 1) c.fillRect(box.x0 - 0.8, box.y0 - 0.8, box.x1 - box.x0 + 1.6, t + 0.8);
  else if (side === 2) c.fillRect(box.x1 - t, box.y0 - 0.8, t + 0.8, box.y1 - box.y0 + 1.6);
  else c.fillRect(box.x0 - 0.8, box.y1 - t, box.x1 - box.x0 + 1.6, t + 0.8);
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
