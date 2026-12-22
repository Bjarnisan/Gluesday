/** Drawing a PaperPlan in the browser: the bleed, the typed message, the pages of the file or print-out and the preview. */
import { MM_PER_INCH, mmToPx } from '../model/units';
import { bleedParts, type Edges, type Face, type Rect } from './fold';
import { setJpegDpi } from './imageMeta';
import { bledBox, type PaperPlan } from './paperPlan';
import type { PdfSheet } from './pdf';

const FONT = "'Patrick Hand', 'Segoe Print', cursive";

/** The rendered faces of a card: the front, and its other pages where the plan has them. */
export type Faces = Partial<Record<Face, ImageBitmap>> & { front: ImageBitmap };

/** A panel's cut edges as its picture has them: one printed upside down has them upside down too. */
const cutOfPicture = ({ turned, cut }: { turned: boolean; cut: Edges }): Edges => (turned ? { left: cut.right, right: cut.left, top: cut.bottom, bottom: cut.top } : cut);

/** A face's picture with its bleed mirrored on. */
export function withBleed(img: ImageBitmap, p: PaperPlan, cut: Edges = p.cut): OffscreenCanvas {
  const b = p.bleedMm ? Math.round((img.width / p.front.w) * p.bleedMm) : 0;
  const g = bleedParts(img.width, img.height, b, cut);
  const c = new OffscreenCanvas(g.width, g.height);
  const ctx = c.getContext('2d')!;
  for (const part of g.parts) {
    if (!part.sw || !part.sh) continue;
    ctx.setTransform(part.flipX ? -1 : 1, 0, 0, part.flipY ? -1 : 1, part.dx + (part.flipX ? part.sw : 0), part.dy + (part.flipY ? part.sh : 0));
    ctx.drawImage(img, part.sx, part.sy, part.sw, part.sh, 0, 0, part.sw, part.sh);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}

/** Words to lines that fit `width`; a word wider than the line is broken. */
function wrap(ctx: OffscreenCanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      while (word.length > 1 && ctx.measureText(word).width > width) {
        let n = word.length - 1;
        while (n > 1 && ctx.measureText(word.slice(0, n)).width > width) n--;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}

/** Height of a capital in the font, as a part of its size. */
const CAP = 0.66;

/** Capitals of 5 mm for a few words, down to 4 mm for a long letter. */
export const messageCapMm = (text: string): number => 5 - Math.min(1, Math.max(0, (text.length - 60) / 140));

/**
 * The typed message, centred on its panel over two thirds of its width, on white or on the card's own face. The letters
 * only get smaller than messageCapMm when the words would not fit the page.
 */
export async function messagePicture(text: string, box: Rect, dpi: number, ground?: ImageBitmap): Promise<OffscreenCanvas> {
  await document.fonts?.load(`48px ${FONT}`).catch(() => undefined);
  const w = Math.round(mmToPx(box.w, dpi));
  const h = Math.round(mmToPx(box.h, dpi));
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  let dark = false;
  if (ground) {
    ctx.drawImage(ground, 0, 0, w, h);
    const [r, g, b] = ctx.getImageData(w >> 1, h >> 1, 1, 1).data;
    dark = 0.3 * r + 0.6 * g + 0.1 * b < 120;
  }
  // (light words on a dark card)
  ctx.fillStyle = dark ? '#fbf7ee' : '#2b2119';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const room = { w: (w * 2) / 3, h: h * 0.8 };
  let size = mmToPx(messageCapMm(text) / CAP, dpi);
  let lines: string[] = [];
  for (; ; size *= 0.92) {
    ctx.font = `${size}px ${FONT}`;
    lines = wrap(ctx, text, room.w);
    if (lines.length * size * 1.35 <= room.h || size < mmToPx(2.5, dpi)) break;
  }
  const step = size * 1.35;
  lines.forEach((line, i) => ctx.fillText(line, w / 2, h / 2 + (i - (lines.length - 1) / 2) * step));
  return c;
}

async function jpegOf(c: OffscreenCanvas, dpi: number, quality: number): Promise<Uint8Array<ArrayBuffer>> {
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality });
  return setJpegDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
}

/** The pages of a paper plan, one or two: what goes into the PDF and what is printed. */
export async function paperSheets(p: PaperPlan, faces: Faces, quality: number): Promise<PdfSheet[]> {
  const dpi = (faces.front.width / p.front.w) * MM_PER_INCH;
  const pictures: [PdfSheet['pictures'], PdfSheet['pictures']] = [[], []];
  const add = async (page: 0 | 1, img: OffscreenCanvas, box: Rect, turned = false) => void pictures[page].push({ jpeg: await jpegOf(img, dpi, quality), widthPx: img.width, heightPx: img.height, box, turned });
  await add(0, withBleed(faces.front, p), bledBox(p));
  for (const f of p.others) {
    const img = faces[f.face];
    if (img) await add(f.page, withBleed(img, p, cutOfPicture(f)), bledBox(p, f), f.turned);
  }
  if (p.message) await add(1, await messagePicture(p.message.text, p.message.box, dpi, faces.insideRight), p.message.box);
  const sheet = (pics: PdfSheet['pictures'], lines: PdfSheet['lines']): PdfSheet => ({ widthMm: p.pageW, heightMm: p.pageH, pictures: pics, lines, trim: p.trim, bleed: p.bleed });
  return [sheet(pictures[0], p.lines), ...(pictures[1].length ? [sheet(pictures[1], [])] : [])];
}

/** What the pages look like, side by side, with the same marks the file has. `longPx` = long side of one page. */
export async function paperPreview(p: PaperPlan, faces: Faces, longPx: number): Promise<OffscreenCanvas> {
  const k = longPx / Math.max(p.pageW, p.pageH);
  const pages = p.message || p.others.some((f) => f.page === 1) ? 2 : 1;
  const gap = pages > 1 ? Math.round(6 * k) : 0;
  const pw = Math.round(p.pageW * k);
  const ph = Math.round(p.pageH * k);
  // two landscape sheets one above the other, two upright ones side by side
  const stacked = pw > ph;
  const c = new OffscreenCanvas(stacked ? pw : pw * pages + gap * (pages - 1), stacked ? ph * pages + gap * (pages - 1) : ph);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const sheet = () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pw, ph);
    ctx.strokeStyle = '#8a8a8a';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, pw - 1, ph - 1);
  };
  const draw = (img: OffscreenCanvas, b: Rect, turned = false) => {
    ctx.save();
    ctx.translate((b.x + b.w / 2) * k, (b.y + b.h / 2) * k);
    if (turned) ctx.rotate(Math.PI);
    ctx.drawImage(img, (-b.w / 2) * k, (-b.h / 2) * k, b.w * k, b.h * k);
    ctx.restore();
  };
  const face = (page: 0 | 1) => {
    for (const f of p.others) {
      const img = faces[f.face];
      if (f.page === page && img) draw(withBleed(img, p, cutOfPicture(f)), bledBox(p, f), f.turned);
    }
  };
  const line = (x1: number, y1: number, x2: number, y2: number, dash: number[]) => {
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x1 * k, y1 * k);
    ctx.lineTo(x2 * k, y2 * k);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  sheet();
  draw(withBleed(faces.front, p), bledBox(p));
  face(0);
  const flat = p.trim ?? p.layout?.flat;
  // the unfolded card's edge, so that a blank half can be seen
  if (flat && p.layout) {
    ctx.strokeStyle = '#c4c4c4';
    ctx.strokeRect(flat.x * k, flat.y * k, flat.w * k, flat.h * k);
  }
  ctx.strokeStyle = '#000000';
  for (const l of p.lines) line(l.x1, l.y1, l.x2, l.y2, l.dashed ? [3, 2] : []);
  if (pages > 1) {
    ctx.translate(stacked ? 0 : pw + gap, stacked ? ph + gap : 0);
    sheet();
    face(1);
    if (p.message) draw(await messagePicture(p.message.text, p.message.box, 150, faces.insideRight), p.message.box);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  return c;
}
