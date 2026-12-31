/** The browser side of an export: render the plan, put the picture together, encode it, hand it over. */
import { FORMAT_EXT, SEND_LONG_PX, type ExportPlan } from './choices';
import { beyondCard } from '../model/cardShapes';
import { MM_PER_INCH } from '../model/units';
import { filmsOut, onWhitePaper } from './film';
import { onPaper, trace, trimmed, type OnPaper } from './outlineDraw';
import { shoot } from './shot';
import { setJpegDpi, setPngDpi } from './imageMeta';
import { paperPreview, paperSheets, withBleed, type Faces } from './paperDraw';
import { makePdf, makePdfDoc, type PdfSheet } from './pdf';

export interface MadeFile {
  blob: Blob;
  file: string;
  width: number;
  height: number;
}

const MIME = { png: 'image/png', jpeg: 'image/jpeg', pdf: 'application/pdf' } as const;

export function safeName(s: string): string {
  return s.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ') || 'card';
}

export function fmtBytes(n: number): string {
  if (n > 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  return `${Math.round(n / 1e3)} kB`;
}

/** Printed on the person's own paper, or by a print shop: photo prints and files to look at keep the light. */
const toPrinter = (plan: ExportPlan): boolean | 'line' => (plan.choice === 'home' || (plan.choice === 'shop' && plan.options.marks) ? 'line' : plan.choice === 'shop');

/** The plan's picture on a canvas, or the engine's own PNG when nothing has to be added. `shrink` < 1 = a preview. */
async function picture(plan: ExportPlan, flatten: boolean, shrink: number): Promise<OffscreenCanvas | Blob> {
  const png = await shoot(plan.project, plan.renderScale * shrink, toPrinter(plan), plan.tilted);
  if (!flatten && !plan.place && shrink === 1) return png;
  const bmp = await createImageBitmap(png);
  const k = shrink;
  const w = plan.place || shrink === 1 ? Math.max(1, Math.round(plan.width * k)) : bmp.width;
  const h = plan.place || shrink === 1 ? Math.max(1, Math.round(plan.height * k)) : bmp.height;
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d')!;
  // (a crumpled card, or one with a shape, can be see-through beyond its edge)
  if (flatten || plan.place || (plan.project.crease?.edge !== 'cut' && !beyondCard(plan.project))) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.imageSmoothingQuality = 'high';
  const at = plan.place;
  if (at) ctx.drawImage(bmp, Math.round(at.x * k), Math.round(at.y * k), Math.round(at.w * k), Math.round(at.h * k));
  else ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return c;
}

/** A card with an outline of its own, flat on paper. `line`: drawn into the picture (at home; a print shop gets it as a line of its own). */
async function outlined(plan: ExportPlan, shrink: number, line: boolean): Promise<OnPaper> {
  const img = await photograph(plan, plan.project, shrink), { padMm, runMm } = plan.outline!;
  const films = filmsOut(plan.project, plan.renderScale * shrink), pale = onWhitePaper(plan.project, films), white = pale && (await createImageBitmap(await shoot(pale, plan.renderScale * shrink, false)));
  const pxPerMm = (plan.dpi * shrink) / MM_PER_INCH, page = onPaper(img, { pxPerMm, padMm, runMm, line, films, white });
  img.close();
  white?.close();
  return trimmed(page, padMm, pxPerMm);
}

const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

async function encode(src: OffscreenCanvas | Blob, type: 'image/png' | 'image/jpeg', quality?: number): Promise<Uint8Array<ArrayBuffer>> {
  if (src instanceof Blob) return bytes(src);
  return bytes(await src.convertToBlob({ type, quality }));
}

async function photograph(plan: ExportPlan, project: ExportPlan['project'], shrink: number): Promise<ImageBitmap> {
  return createImageBitmap(await shoot(project, plan.renderScale * shrink, toPrinter(plan)));
}

/** The rendered faces of a paper plan: the front, and the other pages of a card that has them. */
async function facesOf(plan: ExportPlan, shrink: number): Promise<Faces> {
  const faces: Faces = { front: await photograph(plan, plan.project, shrink) };
  for (const [face, project] of Object.entries(plan.faces ?? {})) faces[face as keyof Faces] = await photograph(plan, project, shrink);
  return faces;
}

const closeAll = (faces: Faces) => Object.values(faces).forEach((b) => b.close());

/** The card opened: the two inside pages with a soft valley at the fold, on white where a post needs a border. */
async function spreadPicture(plan: ExportPlan, shrink: number): Promise<OffscreenCanvas> {
  const [a, b] = [await photograph(plan, plan.spread!.pages[0], shrink), await photograph(plan, plan.spread!.pages[1], shrink)];
  const side = plan.spread!.side;
  const w = side ? a.width + b.width : a.width;
  const h = side ? a.height : a.height + b.height;
  const c = new OffscreenCanvas(plan.place ? Math.max(w, Math.round(plan.width * shrink)) : w, plan.place ? Math.max(h, Math.round(plan.height * shrink)) : h);
  const g = c.getContext('2d')!;
  // (a card with a shape: see-through beside it, like the picture of a single page, unless the file cannot be or has a white border)
  const open = !plan.place && plan.options.format === 'png' && !!plan.spread!.pages[0].background.shape;
  g.fillStyle = '#ffffff';
  if (!open) g.fillRect(0, 0, c.width, c.height);
  const x = Math.round((c.width - w) / 2);
  const y = Math.round((c.height - h) / 2);
  g.drawImage(a, x, y);
  g.drawImage(b, x + (side ? a.width : 0), y + (side ? 0 : a.height));
  const d = Math.max(2, Math.round((side ? a.width : a.height) * 0.012));
  const at = side ? x + a.width : y + a.height;
  const shade = side ? g.createLinearGradient(at - d, 0, at + d, 0) : g.createLinearGradient(0, at - d, 0, at + d);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(0.5, 'rgba(0,0,0,0.16)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = shade;
  if (plan.spread!.pages[0].background.shape) {
    // (only on the paper: there is no valley beside it)
    const [s, q] = [new OffscreenCanvas(w, h), side ? 0 : a.height], sg = s.getContext('2d')!;
    sg.drawImage(a, 0, 0);
    sg.drawImage(b, side ? a.width : 0, q);
    sg.globalCompositeOperation = 'source-in';
    sg.translate(-x, -y);
    sg.fillStyle = shade;
    sg.fillRect(side ? at - d : x, side ? y : at - d, side ? 2 * d : w, side ? h : 2 * d);
    g.drawImage(s, x, y);
  } else g.fillRect(side ? at - d : x, side ? y : at - d, side ? 2 * d : w, side ? h : 2 * d);
  a.close();
  b.close();
  return c;
}

/** The pages of a plan that is printed on sheets: a folded card or print-shop file, or a cut-out kit. */
async function sheetsOf(plan: ExportPlan): Promise<PdfSheet[]> {
  if (plan.kit) {
    const { makeKit, kitSheets } = await import('./kitDraw');
    return kitSheets(await makeKit(plan.project, plan.kit.cardMm, plan.kit.sheet), plan.kit.sheet, plan.options.quality);
  }
  const faces = await facesOf(plan, 1);
  const sheets = await paperSheets(plan.paper!, faces, plan.options.quality);
  closeAll(faces);
  return sheets;
}

/** The first pages of a cut-out kit side by side: the guide and the first sheets of pieces. */
async function kitPreview(plan: ExportPlan, longPx: number): Promise<Blob> {
  const { makeKit } = await import('./kitDraw');
  const { pages } = await makeKit(plan.project, plan.kit!.cardMm, plan.kit!.sheet);
  const shown = pages.slice(0, 2);
  const k = longPx / shown[0].height;
  const w = Math.round(shown[0].width * k);
  const c = new OffscreenCanvas(shown.length * w + (shown.length - 1) * 8, longPx);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  shown.forEach((p, i) => ctx.drawImage(p, i * (w + 8), 0, w, longPx));
  return c.convertToBlob({ type: 'image/png' });
}

export async function previewBlob(plan: ExportPlan, longPx: number): Promise<Blob> {
  if (plan.kit) return kitPreview(plan, longPx);
  if (plan.outline) {
    const home = plan.choice === 'home', { canvas, rings } = await outlined(plan, Math.min(1, longPx / Math.max(plan.width, plan.height)), home);
    if (!home && plan.outline.line && plan.options.format === 'pdf') {
      const ctx = canvas.getContext('2d')!;
      trace(ctx, rings);
      ctx.strokeStyle = '#ec008c';
      ctx.stroke();
    }
    return canvas.convertToBlob({ type: 'image/png' });
  }
  if (plan.paper) {
    const faces = await facesOf(plan, Math.min(1, longPx / Math.max(plan.width, plan.height)));
    const page = await paperPreview(plan.paper, faces, longPx);
    closeAll(faces);
    return page.convertToBlob({ type: 'image/png' });
  }
  if (plan.spread) return (await spreadPicture(plan, Math.min(1, longPx / Math.max(plan.width, plan.height)))).convertToBlob({ type: 'image/png' });
  const src = await picture(plan, false, Math.min(1, longPx / Math.max(plan.width, plan.height)));
  return src instanceof Blob ? src : src.convertToBlob({ type: 'image/png' });
}

export async function makeFile(plan: ExportPlan, name: string): Promise<MadeFile> {
  const { format, quality } = plan.options;
  let out: Uint8Array<ArrayBuffer>;
  if (plan.zip) {
    const [{ renderPages }, { zipSync }] = await Promise.all([import('../ui/pages/savePages'), import('fflate')]);
    const files = await renderPages(plan.zip);
    const dpi = plan.zip.canvas.dpi;
    for (const k of Object.keys(files)) {
      const png = files[k] as Uint8Array<ArrayBuffer>;
      if (plan.choice !== 'send') files[k] = setPngDpi(png, dpi);
      else {
        // to be sent: JPEG like the single picture, five PNGs are far too big for a message
        delete files[k];
        files[k.replace(/png$/, 'jpg')] = await sendable(png, dpi, plan.options);
      }
    }
    // (the pictures are compressed already)
    const zip = zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>;
    return { blob: new Blob([zip], { type: 'application/zip' }), file: `${safeName(name)} - pages.zip`, width: plan.width, height: plan.height };
  }
  if (plan.kit || (plan.paper && format === 'pdf')) {
    out = makePdfDoc(await sheetsOf(plan));
  } else if (plan.outline) {
    const { canvas, rings } = await outlined(plan, 1, plan.choice === 'home'), w = canvas.width, h = canvas.height;
    if (format === 'png') out = setPngDpi(await encode(canvas, 'image/png'), plan.dpi);
    else {
      const jpeg = setJpegDpi(await encode(canvas, 'image/jpeg', quality), plan.dpi), mm = MM_PER_INCH / plan.dpi;
      const cuts = plan.choice === 'shop' && plan.outline.line ? rings.map((r) => r.map(([x, y]): [number, number] => [x * mm, y * mm])) : [];
      out = format === 'jpeg' ? jpeg : makePdfDoc([{ widthMm: w * mm, heightMm: h * mm, pictures: [{ jpeg, widthPx: w, heightPx: h, box: { x: 0, y: 0, w: w * mm, h: h * mm } }], cuts }]);
    }
    plan = { ...plan, width: w, height: h };
  } else if (plan.paper) {
    const faces = await facesOf(plan, 1);
    const grown = withBleed(faces.front, plan.paper);
    out = format === 'png' ? setPngDpi(await encode(grown, 'image/png'), plan.dpi) : setJpegDpi(await encode(grown, 'image/jpeg', quality), plan.dpi);
    closeAll(faces);
  } else if (format === 'png') {
    const src = plan.spread ? await spreadPicture(plan, 1) : await picture(plan, false, 1);
    out = setPngDpi(await encode(src, 'image/png'), plan.dpi);
  } else {
    const jpeg = setJpegDpi(await encode(plan.spread ? await spreadPicture(plan, 1) : await picture(plan, true, 1), 'image/jpeg', quality), plan.dpi);
    out = format === 'jpeg' ? jpeg : makePdf({ jpeg, widthPx: plan.width, heightPx: plan.height }, { widthMm: plan.widthMm, heightMm: plan.heightMm });
  }
  return { blob: new Blob([out], { type: MIME[format] }), file: `${safeName(name)}.${FORMAT_EXT[format]}`, width: plan.width, height: plan.height };
}

/** "Print…": the same pages the PDF would hold, straight to the browser's print window. */
export async function printPlan(plan: ExportPlan, title: string): Promise<void> {
  const { printPicture, printSheets } = await import('../ui/menus/printCard');
  if (plan.kit || plan.paper) return printSheets(await sheetsOf(plan), title);
  // a flat card: at its real size in the middle of whatever paper the printer holds
  if (plan.outline) {
    const { canvas } = await outlined(plan, 1, true), mm = MM_PER_INCH / plan.dpi;
    return printPicture(await canvas.convertToBlob({ type: 'image/png' }), { wMm: canvas.width * mm, hMm: canvas.height * mm }, title);
  }
  const src = await picture(plan, false, 1);
  const blob = src instanceof Blob ? src : await src.convertToBlob({ type: 'image/png' });
  return printPicture(blob, { wMm: plan.widthMm, hMm: plan.heightMm }, title);
}

async function sendable(png: Uint8Array<ArrayBuffer>, dpi: number, o: ExportPlan['options']): Promise<Uint8Array<ArrayBuffer>> {
  const bmp = await createImageBitmap(new Blob([png], { type: 'image/png' }));
  const k = o.small ? Math.min(1, SEND_LONG_PX / Math.max(bmp.width, bmp.height)) : 1;
  const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return setJpegDpi(await encode(c, 'image/jpeg', o.quality), dpi * k);
}

export function download(url: string, file: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = file;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function canCopy(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined';
}

/** Puts the picture on the clipboard. The clipboard takes PNG only, whatever the file format. */
export async function copyPicture(plan: ExportPlan): Promise<void> {
  const png = makeFile({ ...plan, options: { ...plan.options, format: 'png' } }, 'card').then((f) => f.blob);
  // the item is made at once, inside the click: the browser refuses a clipboard write that starts after a slow render
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

export function canShare(): boolean {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) return false;
  try {
    return navigator.canShare({ files: [new File([new Uint8Array(1)], 'card.jpg', { type: 'image/jpeg' })] });
  } catch {
    return false;
  }
}

/** 'again': rendering took so long that the browser wants a fresh click before it opens its share sheet. */
export async function shareFile(made: MadeFile): Promise<'shared' | 'closed' | 'again'> {
  try {
    await navigator.share({ files: [new File([made.blob], made.file, { type: made.blob.type })] });
    return 'shared';
  } catch (e) {
    const name = (e as Error)?.name;
    if (name === 'AbortError') return 'closed';
    if (name === 'NotAllowedError') return 'again';
    throw e;
  }
}
