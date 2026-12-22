/** Drawing a PaperPlan in the browser: the bleed, the typed message, the pages of the PDF and the preview. */
import { MM_PER_INCH, mmToPx } from '../model/units';
import { bleedParts, type Rect } from './fold';
import { setJpegDpi } from './imageMeta';
import { bledBox, type PaperPlan } from './paperPlan';
import { makePdfDoc, type PdfSheet } from './pdf';

const FONT = "'Patrick Hand', 'Segoe Print', cursive";

/** The front picture with its bleed mirrored on. */
export function withBleed(front: CanvasImageSource, w: number, h: number, p: PaperPlan): OffscreenCanvas {
  const b = p.bleedMm ? Math.round((w / p.front.w) * p.bleedMm) : 0;
  const g = bleedParts(w, h, b, p.cut);
  const c = new OffscreenCanvas(g.width, g.height);
  const ctx = c.getContext('2d')!;
  for (const part of g.parts) {
    if (!part.sw || !part.sh) continue;
    ctx.setTransform(part.flipX ? -1 : 1, 0, 0, part.flipY ? -1 : 1, part.dx + (part.flipX ? part.sw : 0), part.dy + (part.flipY ? part.sh : 0));
    ctx.drawImage(front, part.sx, part.sy, part.sw, part.sh, 0, 0, part.sw, part.sh);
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

/** The typed message, centred on its panel; the letters shrink until everything is on it. */
export async function messagePicture(text: string, box: Rect, dpi: number): Promise<OffscreenCanvas> {
  await document.fonts?.load(`48px ${FONT}`).catch(() => undefined);
  const w = Math.round(mmToPx(box.w, dpi));
  const h = Math.round(mmToPx(box.h, dpi));
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#2b2119';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const room = { w: w * 0.8, h: h * 0.8 };
  let size = mmToPx(8, dpi);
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

/** The PDF of a paper plan. `front` is the rendered card, without bleed. */
export async function paperPdf(p: PaperPlan, front: CanvasImageSource, w: number, h: number, quality: number): Promise<Uint8Array<ArrayBuffer>> {
  const dpi = (w / p.front.w) * MM_PER_INCH;
  const grown = withBleed(front, w, h, p);
  const page = (pictures: PdfSheet['pictures'], lines: PdfSheet['lines']): PdfSheet => ({ widthMm: p.pageW, heightMm: p.pageH, pictures, lines, trim: p.trim, bleed: p.bleed });
  const sheets = [page([{ jpeg: await jpegOf(grown, dpi, quality), widthPx: grown.width, heightPx: grown.height, box: bledBox(p) }], p.lines)];
  if (p.message) {
    const m = await messagePicture(p.message.text, p.message.box, dpi);
    sheets.push(page([{ jpeg: await jpegOf(m, dpi, quality), widthPx: m.width, heightPx: m.height, box: p.message.box }], []));
  }
  return makePdfDoc(sheets);
}

/** What the pages look like, side by side, with the same marks the file has. `longPx` = long side of one page. */
export async function paperPreview(p: PaperPlan, front: CanvasImageSource, w: number, h: number, longPx: number): Promise<OffscreenCanvas> {
  const k = longPx / Math.max(p.pageW, p.pageH);
  const pages = p.message ? 2 : 1;
  const gap = pages > 1 ? Math.round(6 * k) : 0;
  const pw = Math.round(p.pageW * k);
  const ph = Math.round(p.pageH * k);
  // two landscape sheets one above the other, two upright ones side by side
  const stacked = pw > ph;
  const c = new OffscreenCanvas(stacked ? pw : pw * pages + gap, stacked ? ph * pages + gap : ph);
  const ctx = c.getContext('2d')!;
  const sheet = () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pw, ph);
    ctx.strokeStyle = '#8a8a8a';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, pw - 1, ph - 1);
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
  const grown = withBleed(front, w, h, p);
  const b = bledBox(p);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(grown, b.x * k, b.y * k, b.w * k, b.h * k);
  const flat = p.trim ?? p.layout?.flat;
  // the unfolded card's edge, so that the blank half can be seen
  if (flat && p.layout) {
    ctx.strokeStyle = '#c4c4c4';
    ctx.strokeRect(flat.x * k, flat.y * k, flat.w * k, flat.h * k);
  }
  ctx.strokeStyle = '#000000';
  for (const l of p.lines) line(l.x1, l.y1, l.x2, l.y2, l.dashed ? [3, 2] : []);
  if (p.message) {
    ctx.translate(stacked ? 0 : pw + gap, stacked ? ph + gap : 0);
    sheet();
    const m = await messagePicture(p.message.text, p.message.box, 150);
    ctx.drawImage(m, p.message.box.x * k, p.message.box.y * k, p.message.box.w * k, p.message.box.h * k);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  return c;
}
