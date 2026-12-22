/**
 * Printing from the browser: the card itself, not the program around it, from a hidden frame at its real size in
 * millimetres. File > Print and Ctrl+P open the Save or send dialog on printing; its "Print…" button ends up here.
 */
import type { PdfSheet } from '../../export/pdf';
import type { Project } from '../../model/types';
import { useStore } from '../../state/store';

export interface PrintSize {
  wMm: number;
  hMm: number;
}

/** The size the card prints at (mm): the exported frame at the card's dpi. */
export function printSize(px: { w: number; h: number }, dpi: number): PrintSize {
  const mm = (v: number) => Math.round((v / dpi) * 254) / 10;
  return { wMm: mm(px.w), hMm: mm(px.h) };
}

/** The style of the printed page. The paper size stays the printer's own; only the direction follows the card. */
export function printCss({ wMm, hMm }: PrintSize): string {
  return [
    `@page { size: ${wMm > hMm ? 'landscape' : 'portrait'}; margin: 10mm; }`,
    'html, body { margin: 0; padding: 0; height: 100%; }',
    'body { display: flex; align-items: center; justify-content: center; }',
    `img { display: block; width: ${wMm}mm; height: ${hMm}mm; max-width: 100%; max-height: 100%; object-fit: contain; }`,
  ].join('\n');
}

let frame: HTMLIFrameElement | null = null;
let urls: string[] = [];
let printing = false;

function clear(): void {
  frame?.remove();
  frame = null;
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
}

const urlOf = (b: Blob): string => {
  const u = URL.createObjectURL(b);
  urls.push(u);
  return u;
};

/** Fills a hidden frame with `css` and what `body` adds, waits for the pictures and opens the print window. */
async function printFrame(title: string, css: string, body: (doc: Document) => HTMLImageElement[], status: string): Promise<void> {
  if (printing) return; // a second press while the pages are being made
  printing = true;
  const { setUi } = useStore.getState();
  try {
    clear(); // the frame of the last print: some browsers never say that printing ended
    const f = document.createElement('iframe');
    frame = f;
    f.setAttribute('aria-hidden', 'true');
    f.tabIndex = -1;
    f.dataset.testid = 'print-frame';
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(f);
    const doc = f.contentDocument!;
    doc.title = title;
    const style = doc.createElement('style');
    style.textContent = css;
    doc.head.appendChild(style);
    await Promise.all(body(doc).map((img) => img.decode()));
    const w = f.contentWindow!;
    w.addEventListener('afterprint', () => setTimeout(() => frame === f && clear(), 0));
    setUi({ status });
    w.print(); // (no w.focus(): the keys would go to the hidden frame, and every shortcut would be dead afterwards)
    window.focus();
  } catch (e) {
    clear();
    setUi({ status: `Printing failed: ${e instanceof Error ? e.message : String(e)}` });
  } finally {
    printing = false;
  }
}

/**
 * The print path without a dialog, for a caller that has only a card (the minimal interface): the card flat, at its real
 * size, with the settings "Print at home" starts with. A card with pages gives its front.
 */
export async function printCard(project: Project = useStore.getState().project): Promise<void> {
  const [{ defaultOptions, planExport }, { printPlan }] = await Promise.all([import('../../export/choices'), import('../../export/run')]);
  const options = { ...defaultOptions('home', project), make: 'flat' as const };
  const { setUi } = useStore.getState();
  try {
    setUi({ busy: 'Getting the card ready to print…' });
    await printPlan(planExport(project, 'home', options), project.name);
  } catch (e) {
    setUi({ status: `Printing failed: ${e instanceof Error ? e.message : String(e)}` });
  } finally {
    setUi({ busy: null });
  }
}

/** A flat card: the picture alone,at its real size, smaller only when it does not fit the paper. */
export async function printPicture(blob: Blob, size: PrintSize, title: string): Promise<void> {
  const mm = { wMm: Math.round(size.wMm * 10) / 10, hMm: Math.round(size.hMm * 10) / 10 };
  await printFrame(
    title,
    printCss(mm),
    (doc) => {
      const img = doc.createElement('img');
      img.alt = title;
      img.src = urlOf(blob);
      doc.body.appendChild(img);
      return [img];
    },
    `Printing at ${mm.wMm} × ${mm.hMm} mm. For the real size, choose 100 % or “Actual size” in the print window.`,
  );
}

/** Whole pages (a folded card, a cut-out kit), laid out as in the PDF: pictures and thin marks, in millimetres. */
export async function printSheets(sheets: PdfSheet[], title: string): Promise<void> {
  const [first] = sheets;
  await printFrame(
    title,
    [
      `@page { size: ${first.widthMm}mm ${first.heightMm}mm; margin: 0; }`,
      'html, body { margin: 0; padding: 0; }',
      `section { position: relative; width: ${first.widthMm}mm; height: ${first.heightMm - 0.5}mm; overflow: hidden; break-after: page; }`,
      'section:last-child { break-after: auto; }',
      'img, svg { position: absolute; display: block; }',
      'svg { left: 0; top: 0; }',
    ].join('\n'),
    (doc) => {
      const images: HTMLImageElement[] = [];
      for (const s of sheets) {
        const page = doc.createElement('section');
        for (const p of s.pictures) {
          const img = doc.createElement('img');
          img.alt = '';
          img.src = urlOf(new Blob([p.jpeg as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }));
          img.style.cssText = `left:${p.box.x}mm;top:${p.box.y}mm;width:${p.box.w}mm;height:${p.box.h}mm${p.turned ? ';transform:rotate(180deg)' : ''}`;
          page.appendChild(img);
          images.push(img);
        }
        const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', `0 0 ${s.widthMm} ${s.heightMm}`);
        svg.style.cssText = `width:${s.widthMm}mm;height:${s.heightMm}mm`;
        for (const l of s.lines ?? []) {
          const line = doc.createElementNS('http://www.w3.org/2000/svg', 'line');
          for (const k of ['x1', 'y1', 'x2', 'y2'] as const) line.setAttribute(k, String(l[k]));
          line.setAttribute('stroke', '#000');
          line.setAttribute('stroke-width', '0.1');
          if (l.dashed) line.setAttribute('stroke-dasharray', '1 0.7');
          svg.appendChild(line);
        }
        page.appendChild(svg);
        doc.body.appendChild(page);
      }
      return images;
    },
    'In the print window choose 100 % or “Actual size”.',
  );
}
