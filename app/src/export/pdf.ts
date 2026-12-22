/**
 * A small PDF writer: one page of a given size in millimetres with one JPEG on it. The JPEG bytes are embedded as they
 * are (DCTDecode). Pure: no DOM.
 *
 * `box` says where the picture lies on the page (default: it fills the page). Fold layouts, bleed and crop marks
 * (docs/research/PRINT_AND_SEND.md, T3) will add page boxes and drawing commands here.
 */

export const PT_PER_MM = 72 / 25.4;

export interface PdfPicture {
  jpeg: Uint8Array;
  widthPx: number;
  heightPx: number;
}

export interface PdfPage {
  widthMm: number;
  heightMm: number;
  /** Where the picture lies, mm from the page's top-left corner. */
  box?: { x: number; y: number; w: number; h: number };
}

const num = (v: number) => String(Math.round(v * 1000) / 1000);

export function makePdf(pic: PdfPicture, page: PdfPage): Uint8Array<ArrayBuffer> {
  const pw = page.widthMm * PT_PER_MM;
  const ph = page.heightMm * PT_PER_MM;
  const b = page.box ?? { x: 0, y: 0, w: page.widthMm, h: page.heightMm };
  // PDF counts from the bottom-left corner
  const draw = `q ${num(b.w * PT_PER_MM)} 0 0 ${num(b.h * PT_PER_MM)} ${num(b.x * PT_PER_MM)} ${num((page.heightMm - b.y - b.h) * PT_PER_MM)} cm /Im0 Do Q\n`;

  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (p: string | Uint8Array) => {
    const bytes = typeof p === 'string' ? enc.encode(p) : p;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: () => void) => {
    offsets.push(length);
    push(`${offsets.length} 0 obj\n`);
    body();
    push('\nendobj\n');
  };

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // marks the file as binary
  object(() => push('<< /Type /Catalog /Pages 2 0 R >>'));
  object(() => push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  object(() => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(pw)} ${num(ph)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
  object(() => {
    push(`<< /Type /XObject /Subtype /Image /Width ${pic.widthPx} /Height ${pic.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pic.jpeg.length} >>\nstream\n`);
    push(pic.jpeg);
    push('\nendstream');
  });
  object(() => push(`<< /Length ${enc.encode(draw).length} >>\nstream\n${draw}endstream`));

  const xref = length;
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const o of offsets) push(`${String(o).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
