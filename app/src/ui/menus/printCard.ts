/**
 * File > Print (Ctrl+P): prints the card itself, not the page around it. The picture is the same one Export makes (card dpi),
 * put alone on a page in a hidden frame at its real size in millimetres, and made smaller only when it does not fit the paper.
 */
import { useStore } from '../../state/store';
import { exportSize } from '../../render/capture/caps';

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
let url: string | null = null;
let printing = false;

function clear(): void {
  frame?.remove();
  frame = null;
  if (url) URL.revokeObjectURL(url);
  url = null;
}

export async function printCard(): Promise<void> {
  if (printing) return; // a second Ctrl+P while the picture is being made
  printing = true;
  const { setUi, project } = useStore.getState();
  try {
    setUi({ busy: 'Getting the card ready to print…' });
    const { engine } = await import('../../engine/Engine');
    await new Promise((r) => setTimeout(r, 30)); // (lets the spinner show)
    const blob = await engine.exportPng(1);
    const size = printSize(exportSize(project, 1), project.canvas.dpi);
    clear(); // the frame of the last print: some browsers never say that printing ended
    url = URL.createObjectURL(blob);
    const f = document.createElement('iframe');
    frame = f;
    f.setAttribute('aria-hidden', 'true');
    f.tabIndex = -1;
    f.dataset.testid = 'print-frame';
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(f);
    const doc = f.contentDocument!;
    doc.title = project.name;
    const style = doc.createElement('style');
    style.textContent = printCss(size);
    doc.head.appendChild(style);
    const img = doc.createElement('img');
    img.alt = project.name;
    img.src = url;
    doc.body.appendChild(img);
    await img.decode();
    const w = f.contentWindow!;
    w.addEventListener('afterprint', () => setTimeout(() => frame === f && clear(), 0));
    setUi({ busy: null, status: `Printing at ${size.wMm} × ${size.hMm} mm. For the real size, choose 100 % or “Actual size” in the print window.` });
    w.print(); // (no w.focus(): the keys would go to the hidden frame, and every shortcut would be dead afterwards)
    window.focus();
  } catch (e) {
    clear();
    setUi({ status: `Printing failed: ${e instanceof Error ? e.message : String(e)}` });
  } finally {
    setUi({ busy: null });
    printing = false;
  }
}
