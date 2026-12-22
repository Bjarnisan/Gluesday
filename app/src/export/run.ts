/** The browser side of an export: render the plan, put the picture together, encode it, hand it over. */
import { FORMAT_EXT, type ExportPlan } from './choices';
import { setJpegDpi, setPngDpi } from './imageMeta';
import { paperPdf, paperPreview, withBleed } from './paperDraw';
import { makePdf } from './pdf';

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

/** The plan's picture on a canvas, or the engine's own PNG when nothing has to be added. `shrink` < 1 = a preview. */
async function picture(plan: ExportPlan, flatten: boolean, shrink: number): Promise<OffscreenCanvas | Blob> {
  const { engine } = await import('../engine/Engine');
  const png = await engine.exportPng(plan.renderScale * shrink, plan.project);
  if (!flatten && !plan.place && shrink === 1) return png;
  const bmp = await createImageBitmap(png);
  const k = shrink;
  const w = plan.place || shrink === 1 ? Math.max(1, Math.round(plan.width * k)) : bmp.width;
  const h = plan.place || shrink === 1 ? Math.max(1, Math.round(plan.height * k)) : bmp.height;
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  const at = plan.place;
  if (at) ctx.drawImage(bmp, Math.round(at.x * k), Math.round(at.y * k), Math.round(at.w * k), Math.round(at.h * k));
  else ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return c;
}

const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

async function encode(src: OffscreenCanvas | Blob, type: 'image/png' | 'image/jpeg', quality?: number): Promise<Uint8Array<ArrayBuffer>> {
  if (src instanceof Blob) return bytes(src);
  return bytes(await src.convertToBlob({ type, quality }));
}

/** The rendered front of a paper plan (folded card, print-shop file). */
async function front(plan: ExportPlan, shrink: number): Promise<ImageBitmap> {
  const { engine } = await import('../engine/Engine');
  return createImageBitmap(await engine.exportPng(plan.renderScale * shrink, plan.project));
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
  if (plan.paper) {
    const bmp = await front(plan, Math.min(1, longPx / Math.max(plan.width, plan.height)));
    const page = await paperPreview(plan.paper, bmp, bmp.width, bmp.height, longPx);
    bmp.close();
    return page.convertToBlob({ type: 'image/png' });
  }
  const src = await picture(plan, false, Math.min(1, longPx / Math.max(plan.width, plan.height)));
  return src instanceof Blob ? src : src.convertToBlob({ type: 'image/png' });
}

export async function makeFile(plan: ExportPlan, name: string): Promise<MadeFile> {
  const { format, quality } = plan.options;
  let out: Uint8Array<ArrayBuffer>;
  if (plan.kit) {
    const { makeKit, kitPdf } = await import('./kitDraw');
    out = await kitPdf(await makeKit(plan.project, plan.kit.cardMm, plan.kit.sheet), plan.kit.sheet, quality);
  } else if (plan.paper) {
    const bmp = await front(plan, 1);
    if (format === 'pdf') out = await paperPdf(plan.paper, bmp, bmp.width, bmp.height, quality);
    else {
      const grown = withBleed(bmp, bmp.width, bmp.height, plan.paper);
      out = format === 'png' ? setPngDpi(await encode(grown, 'image/png'), plan.dpi) : setJpegDpi(await encode(grown, 'image/jpeg', quality), plan.dpi);
    }
    bmp.close();
  } else if (format === 'png') {
    out = setPngDpi(await encode(await picture(plan, false, 1), 'image/png'), plan.dpi);
  } else {
    const jpeg = setJpegDpi(await encode(await picture(plan, true, 1), 'image/jpeg', quality), plan.dpi);
    out = format === 'jpeg' ? jpeg : makePdf({ jpeg, widthPx: plan.width, heightPx: plan.height }, { widthMm: plan.widthMm, heightMm: plan.heightMm });
  }
  return { blob: new Blob([out], { type: MIME[format] }), file: `${safeName(name)}.${FORMAT_EXT[format]}`, width: plan.width, height: plan.height };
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
