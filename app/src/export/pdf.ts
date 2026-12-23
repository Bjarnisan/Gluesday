/**
 * A small PDF writer: pages of a given size in millimetres, with JPEG pictures and thin lines (cutting and fold marks) on
 * them, and the trim and bleed boxes a print shop reads. The JPEG bytes are embedded as they are (DCTDecode). Pure: no
 * DOM. All positions are millimetres from the page's top-left corner.
 */

export const PT_PER_MM = 72 / 25.4;

export interface PdfPicture {
  jpeg: Uint8Array;
  widthPx: number;
  heightPx: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfPage {
  widthMm: number;
  heightMm: number;
  /** Where the picture lies (default: it fills the page). */
  box?: Box;
}

export interface PdfSheet {
  widthMm: number;
  heightMm: number;
  pictures: (PdfPicture & { box: Box; turned?: boolean })[];
  lines?: { x1: number; y1: number; x2: number; y2: number; dashed?: boolean }[];
  /** A line for a cutting machine, closed rings: a colour of its own named CutContour, which print shops look for and do not print. */
  cuts?: (readonly (readonly [number, number])[])[];
  /** Where the finished card is cut. */
  trim?: Box;
  /** How far the print runs past the cut. */
  bleed?: Box;
}

/** The colour of the cutting line: shown as magenta where nothing knows it. */
const CUT_COLOUR = '[/Separation /CutContour /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 0 0] /N 1 >>]';

const num = (v: number) => String(Math.round(v * 1000) / 1000);

/** One page with one picture. */
export function makePdf(pic: PdfPicture, page: PdfPage): Uint8Array<ArrayBuffer> {
  return makePdfDoc([{ widthMm: page.widthMm, heightMm: page.heightMm, pictures: [{ ...pic, box: page.box ?? { x: 0, y: 0, w: page.widthMm, h: page.heightMm } }] }]);
}

export function makePdfDoc(sheets: PdfSheet[]): Uint8Array<ArrayBuffer> {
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

  // object numbers: 1 catalog, 2 page tree, then for each sheet the page, its drawing and its pictures
  let next = 3;
  const ids = sheets.map((s) => {
    const page = next;
    next += 2 + s.pictures.length;
    return { page, draw: page + 1, pictures: s.pictures.map((_, i) => page + 2 + i) };
  });

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // marks the file as binary
  object(() => push('<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>'));
  object(() => push(`<< /Type /Pages /Kids [${ids.map((i) => `${i.page} 0 R`).join(' ')}] /Count ${sheets.length} >>`));

  sheets.forEach((s, n) => {
    const id = ids[n];
    const pt = (v: number) => num(v * PT_PER_MM);
    // PDF counts from the bottom-left corner
    const rect = (b: Box) => `[${pt(b.x)} ${pt(s.heightMm - b.y - b.h)} ${pt(b.x + b.w)} ${pt(s.heightMm - b.y)}]`;
    const xobjects = id.pictures.map((o, i) => `/Im${i} ${o} 0 R`).join(' ');
    const boxes = `${s.trim ? ` /TrimBox ${rect(s.trim)}` : ''}${s.bleed ? ` /BleedBox ${rect(s.bleed)}` : ''}`;
    object(() => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(s.widthMm)} ${pt(s.heightMm)}]${boxes} /Resources << /XObject << ${xobjects} >>${s.cuts?.length ? ` /ColorSpace << /Cut ${CUT_COLOUR} >> /ExtGState << /Over << /Type /ExtGState /OP true /op true /OPM 1 >> >>` : ''} >> /Contents ${id.draw} 0 R >>`));

    let draw = s.pictures
      .map((p, i) => {
        const b = p.box;
        const at = p.turned ? `-${pt(b.w)} 0 0 -${pt(b.h)} ${pt(b.x + b.w)} ${pt(s.heightMm - b.y)}` : `${pt(b.w)} 0 0 ${pt(b.h)} ${pt(b.x)} ${pt(s.heightMm - b.y - b.h)}`;
        return `q ${at} cm /Im${i} Do Q\n`;
      })
      .join('');
    for (const l of s.lines ?? []) draw += `q 0.25 w 0 G ${l.dashed ? '[3 2] 0 d ' : ''}${pt(l.x1)} ${pt(s.heightMm - l.y1)} m ${pt(l.x2)} ${pt(s.heightMm - l.y2)} l S Q\n`;
    if (s.cuts?.length) {
      const path = s.cuts.map((r) => `${r.map(([x, y], i) => `${pt(x)} ${pt(s.heightMm - y)} ${i ? 'l' : 'm'}`).join('\n')}\nh`).join('\n');
      draw += `q /Over gs /Cut CS 1 SCN 0.25 w 1 j\n${path}\nS Q\n`;
    }
    object(() => push(`<< /Length ${enc.encode(draw).length} >>\nstream\n${draw}endstream`));

    for (const p of s.pictures) {
      object(() => {
        push(`<< /Type /XObject /Subtype /Image /Width ${p.widthPx} /Height ${p.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
        push(p.jpeg);
        push('\nendstream');
      });
    }
  });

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
