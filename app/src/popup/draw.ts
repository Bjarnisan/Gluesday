/** Draws the planned sheets (sheets.ts) at print resolution and hands them over as PDF pages. */
import { SHEETS, type SheetId } from '../export/fold';
import { setJpegDpi } from '../export/imageMeta';
import type { PdfSheet } from '../export/pdf';
import { mmToPx } from '../model/units';
import { drawPopup, type PopupArt } from './preview';
import { CHECK_MM, type Group, type LineKind, type Op, type Page, type SheetPlan } from './sheets';
import type { Solution } from './solver';

export const PRINT_DPI = 300;
const FONT = "'Segoe UI', Arial, sans-serif";

/** Told apart by the dashes; the colours only help. */
const STYLE: Record<LineKind, { color: string; dash: number[] }> = {
  cut: { color: '#111111', dash: [] },
  mountain: { color: '#1757b8', dash: [4, 1.1, 0.5, 1.1] },
  valley: { color: '#b0261c', dash: [1.8, 1.4] },
};

type Ctx = OffscreenCanvasRenderingContext2D;

function words(g: Ctx, s: string, x: number, y: number, size = 3.2, bold = false): void {
  g.font = `${bold ? '600 ' : ''}${size}px ${FONT}`;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  // (a white rim keeps it readable on any picture)
  g.lineWidth = size * 0.22;
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineJoin = 'round';
  g.strokeText(s, x, y);
  g.fillStyle = '#111111';
  g.fillText(s, x, y);
}

function glue(g: Ctx, x: number, y: number, w: number, h: number, n: number): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.fill();
  g.clip();
  g.strokeStyle = 'rgba(0,0,0,0.38)';
  g.lineWidth = 0.18;
  g.beginPath();
  for (let k = -h; k < w; k += 1.6) {
    g.moveTo(x + k, y + h);
    g.lineTo(x + k + h, y);
  }
  g.stroke();
  g.restore();
  const r = Math.min(2.5, Math.max(1.8, Math.min(w, h) / 2));
  g.beginPath();
  g.arc(x + w / 2, y + h / 2, r, 0, 2 * Math.PI);
  g.fillStyle = '#ffffff';
  g.fill();
  g.lineWidth = 0.25;
  g.strokeStyle = '#111111';
  g.stroke();
  g.fillStyle = '#111111';
  g.font = `700 ${r * 1.4}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), x + w / 2, y + h / 2 + 0.1);
}

export interface Drawing {
  solution: Solution;
  art: PopupArt;
}

/** One op, in millimetres. */
function drawOp(g: Ctx, o: Op, d: Drawing): void {
  if (o.t === 'line') {
    const s = STYLE[o.kind];
    g.strokeStyle = s.color;
    g.lineWidth = 0.3;
    g.setLineDash(s.dash);
    g.beginPath();
    g.moveTo(o.x1, o.y1);
    g.lineTo(o.x2, o.y2);
    g.stroke();
    g.setLineDash([]);
  } else if (o.t === 'glue') glue(g, o.x, o.y, o.w, o.h, o.n);
  else if (o.t === 'text') words(g, o.s, o.x, o.y, o.size, o.bold);
  else if (o.t === 'face') g.drawImage(o.face === 'wall' ? d.art.wall : d.art.floor, o.x, o.y, o.w, o.h);
  else if (o.t === 'art' || o.t === 'back') {
    const u = d.art.units.get(o.unit)!;
    const p = d.solution.layers.find((l) => l.piece.id === o.unit)!.piece;
    const w = p.w * o.k, h = p.h * o.k;
    if (o.t === 'art') g.drawImage(u.img, o.x, o.y, w, h);
    else {
      // from behind: left and right change places
      g.save();
      g.translate(o.x + w, o.y);
      g.scale(-1, 1);
      g.globalAlpha = 0.16;
      g.drawImage(u.dark, 0, 0, w, h);
      g.restore();
    }
  } else {
    const c = new OffscreenCanvas(Math.round(o.w * 8), Math.round(o.h * 8));
    drawPopup(c.getContext('2d')!, c.width, c.height, d.solution, d.art, { theta: Math.PI / 2 });
    g.drawImage(c, o.x, o.y, o.w, o.h);
  }
}

function drawGroup(g: Ctx, group: Group, d: Drawing): void {
  g.save();
  if (group.turned) {
    g.translate(group.x + group.h, group.y);
    g.rotate(Math.PI / 2);
  } else g.translate(group.x, group.y);
  // the card's faces first: the lines and marks lie on them
  for (const o of group.ops) if (o.t === 'face') drawOp(g, o, d);
  for (const o of group.ops) if (o.t !== 'face') drawOp(g, o, d);
  g.restore();
}

export function drawPage(page: Page, number: number, of: number, sheet: SheetId, d: Drawing, dpi = PRINT_DPI): OffscreenCanvas {
  const s = SHEETS[sheet];
  const c = new OffscreenCanvas(Math.round(mmToPx(s.shortMm, dpi)), Math.round(mmToPx(s.longMm, dpi)));
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  const k = mmToPx(1, dpi);
  g.scale(k, k);
  words(g, `${number} of ${of}: ${page.title}`, 8, 13, 4.6, true);
  // the line that shows whether the printer kept the size
  const x1 = s.shortMm - 8, x0 = x1 - CHECK_MM;
  for (const [a, b, cc, e] of [[x0, 20, x1, 20], [x0, 18, x0, 22], [x1, 18, x1, 22]] as const) drawOp(g, { t: 'line', kind: 'cut', x1: a, y1: b, x2: cc, y2: e }, d);
  words(g, 'This line must measure 10 cm. If not, print at 100 % (“Actual size”).', x0, 16.5, 2.7);
  for (const group of page.groups) drawGroup(g, group, d);
  return c;
}

export function drawPages(plan: SheetPlan, sheet: SheetId, d: Drawing, dpi = PRINT_DPI): OffscreenCanvas[] {
  return plan.pages.map((p, i) => drawPage(p, i + 1, plan.pages.length, sheet, d, dpi));
}

export async function pdfSheets(pages: readonly OffscreenCanvas[], sheet: SheetId): Promise<PdfSheet[]> {
  const s = SHEETS[sheet];
  const out: PdfSheet[] = [];
  for (const c of pages) {
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 });
    const jpeg = setJpegDpi(new Uint8Array(await blob.arrayBuffer()), PRINT_DPI);
    out.push({ widthMm: s.shortMm, heightMm: s.longMm, pictures: [{ jpeg, widthPx: c.width, heightPx: c.height, box: { x: 0, y: 0, w: s.shortMm, h: s.longMm } }] });
  }
  return out;
}
