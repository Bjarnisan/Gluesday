/** Export: DPI in PNG and JPEG, the PDF's page and picture in points, and what each "What is it for?" choice gives. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { canvasFromPreset } from '../../model/units';
import { resolveCapture } from '../../model/capture';
import { layoutOf } from '../../render/capture/caps';
import type { Project } from '../../model/types';
import { jpegDpi, pngChunks, pngDpi, pxPerMetre, setJpegDpi, setPngDpi } from '../imageMeta';
import { makePdf } from '../pdf';
import { CHOICES, PHOTO_TRIM_MM, cardSizeMm, defaultOptions, describePlan, exportProject, formatsFor, planExport,sizeText, type ExportChoice, type ExportOptions, type PostShape } from '../choices';

const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
};
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const latin1 = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join('');
const chunk = (type: string, data: number[]) => {
  const b = new Uint8Array(12 + data.length);
  view(b).setUint32(0, data.length);
  b.set([...type].map((c) => c.charCodeAt(0)), 4);
  b.set(data, 8);
  view(b).setUint32(8 + data.length, crc32(b.subarray(4, 8 + data.length)));
  return [...b];
};
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]), ...chunk('IDAT', [1, 2, 3]), ...chunk('IEND', [])]);
/** SOI, the JFIF header a browser writes (aspect 1:1, no unit), a scan, EOI. */
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xda, 0, 2, 9, 0xff, 0xd9]);

describe('a tilted card', () => {
  const tilted = { yawDeg: 20, tiltDeg: 40, zoom: 1, aspect: 1.4 };
  const plan = (choice: ExportChoice, over: Partial<ExportOptions> = {}, card = createProject()) => planExport(card, choice, { ...defaultOptions(choice, card), tilted, ...over });

  it('is saved tilted as a picture, never on paper', () => {
    for (const c of ['send', 'post', 'picture'] as const) {
      expect(plan(c).tilted).toEqual(tilted);
      expect(describePlan(createProject(), plan(c))).toContain('tilted as on screen');
    }
    for (const c of ['home', 'photo', 'shop'] as const) expect(plan(c).tilted ?? null).toBeNull();
    expect(plan('send', { tilted: null }).tilted ?? null).toBeNull();
  });

  it('on its table the picture has the shape of the window, a post its own', () => {
    const p = plan('send', { small: false });
    expect(p.width / p.height).toBeCloseTo(1.4, 1);
    const post = plan('post', { shape: '1:1' });
    expect([post.width, post.height]).toEqual([1080, 1080]);
  });
});

describe('DPI in the file', () => {
  it('PNG: one pHYs chunk after IHDR, 300 dpi = 11811 px per metre, with a valid CRC', () => {
    expect(pxPerMetre(300)).toBe(11811);
    expect(pngDpi(PNG)).toBeNull();
    const out = setPngDpi(PNG, 300);
    expect(pngChunks(out).map((c) => c.type)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    const p = pngChunks(out)[1];
    const b = view(out);
    expect(b.getUint32(p.start + 8)).toBe(11811);
    expect(b.getUint32(p.start + 12)).toBe(11811);
    expect(out[p.start + 16]).toBe(1);
    expect(b.getUint32(p.end - 4)).toBe(crc32(out.subarray(p.start + 4, p.end - 4)));
    // written again: still one chunk
    expect(pngChunks(setPngDpi(out, 600)).filter((c) => c.type === 'pHYs')).toHaveLength(1);
    expect(pngDpi(setPngDpi(out, 600))).toBeCloseTo(600, 1);
  });
  it('JPEG: the JFIF density is set, and added where a file has no JFIF header', () => {
    expect(jpegDpi(JPG)).toBeNull();
    const out = setJpegDpi(JPG, 300);
    expect(jpegDpi(out)).toBe(300);
    expect(out.length).toBe(JPG.length);
    const bare = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 9, 0xff, 0xd9]);
    expect(jpegDpi(setJpegDpi(bare, 254))).toBe(254);
    expect(() => setJpegDpi(PNG, 300)).toThrow();
  });
});

describe('PDF at true millimetres', () => {
  const text = latin1;
  it('A4 is 595.276 x 841.89 pt and a 127 mm side is 360 pt', () => {
    const jpeg = JPG;
    const a4 = text(makePdf({ jpeg, widthPx: 10, heightPx: 20 }, { widthMm: 210, heightMm: 297 }));
    expect(a4).toContain('/MediaBox [0 0 595.276 841.89]');
    const card = text(makePdf({ jpeg, widthPx: 1500, heightPx: 2100 }, { widthMm: 127, heightMm: 177.8 }));
    expect(card).toContain('/MediaBox [0 0 360 504]');
    expect(card).toContain('q 360 0 0 504 0 0 cm /Im0 Do Q');
    expect(card).toContain(`/Width 1500 /Height 2100 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length}`);
    expect(card).toContain('/Count 1');
    // a picture placed on a page counts from the top left
    expect(text(makePdf({ jpeg, widthPx: 1, heightPx: 1 }, { widthMm: 254, heightMm: 254, box: { x: 0, y: 0, w: 127, h: 127 } }))).toContain('q 360 0 0 360 0 360 cm');
  });
  it('the xref table points at the objects', () => {
    const s = text(makePdf({ jpeg: JPG, widthPx: 1, heightPx: 1 }, { widthMm: 10, heightMm: 10 }));
    const at = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(at, at + 4)).toBe('xref');
    const offs = [...s.slice(at).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offs.forEach((o, i) => expect(s.slice(o, o + 8)).toContain(`${i + 1} 0 obj`));
  });
});

const card = (presetId: string): Project => ({ ...createProject(), canvas: canvasFromPreset(presetId) });
const plan = (p: Project, c: ExportChoice, over: Partial<ExportOptions> = {}) => planExport(p, c, { ...defaultOptions(c, p), ...over });
const PRESETS = ['5x7-portrait', '5x7-landscape', 'a6-portrait', 'a5-landscape', 'square-6', '4x6-landscape'];

describe('What is it for?', () => {
  it('sizes are said in mm with inches in brackets, and presets keep their own mm', () => {
    expect(cardSizeMm(card('a6-portrait').canvas)).toEqual([105, 148]);
    expect(sizeText(127, 177.8)).toBe('127 × 178 mm (5.0 × 7.0 in)');
  });
  it('printing: PDF or JPEG, flat, no table, no camera effects, even light; the card itself is not touched', () => {
    const p = card('5x7-portrait');
    p.finish = { ...p.finish, showSurface: true, mode: 'photo', vignette: 0.5, grain: 0.5, capture: undefined };
    const before = JSON.stringify(p);
    for (const c of ['home', 'photo', 'shop'] as const) {
      const q = plan(p, c);
      expect(q.project.finish.showSurface, c).toBe(false);
      const cap = resolveCapture(q.project.finish);
      expect(cap.mode).toBe('clean');
      expect(cap.clean).toEqual({ vignette: 0, grain: 0 });
      expect(layoutOf(q.project).sceneRect.map((v) => v + 0)).toEqual([0, 0, p.canvas.widthPx, p.canvas.heightPx]);
      if (p.lighting.rig) expect(q.project.lighting.rig).toMatchObject({ unevenness: 0, grade: 0, exposureEv: 0, autoWhiteBalance: true });
      expect(describePlan(p, q)).toContain('Left out for printing');
    }
    expect(JSON.stringify(p)).toBe(before);
  });
  it('home and print shop: a PDF of the card at its true size', () => {
    for (const id of PRESETS) {
      const p = card(id);
      const [w, h] = cardSizeMm(p.canvas);
      for (const c of ['home', 'shop'] as const) {
        const q = plan(p, c);
        expect(q.options.format).toBe('pdf');
        // home: the page is the card. Shop: the card is the trim box, on a page with room for bleed and marks
        if (c === 'home') expect([q.widthMm, q.heightMm]).toEqual([w, h]);
        else {
          expect(q.paper!.trim).toEqual({ x: 8, y: 8, w, h });
          expect(q.paper!.bleed).toEqual({ x: 5, y: 5, w: w + 6, h: h + 6 });
          expect([q.widthMm, q.heightMm]).toEqual([w + 16, h + 16]);
        }
        expect(Math.abs(q.width - p.canvas.widthPx)).toBeLessThanOrEqual(1);
        expect(Math.abs(q.height - p.canvas.heightPx)).toBeLessThanOrEqual(1);
        expect(q.dpi).toBeCloseTo(300, 0);
        expect(plan(p, c, { detail: 2 }).dpi).toBeCloseTo(600, 0);
      }
    }
  });
  it('folded cards are pages with marks: PDF only, the message on the second one', () => {
    const p = card(PRESETS[0]);
    const [w, h] = cardSizeMm(p.canvas);
    for (const c of ['home', 'shop'] as const) {
      expect(formatsFor(c, 'folded')).toEqual(['pdf']);
      const blank = plan(p, c, { make: 'folded', format: 'pdf', message: '   ' });
      expect(blank.paper!.message).toBeNull();
      const said = plan(p, c, { make: 'folded', format: 'pdf', message: 'Hello' });
      expect(said.paper!.message).toMatchObject({ text: 'Hello' });
      expect(said.paper!.front.w / said.paper!.front.h).toBeCloseTo(w / h, 6);
      expect(describePlan(p, said)).toContain('envelope');
    }
    expect(describePlan(p, plan(p, 'home', { make: 'folded', format: 'pdf', message: 'Hello' }))).toContain('flip on short edge');
  });
  it('the cut-out kit is a home PDF on the printer’s paper', () => {
    const p = card(PRESETS[0]);
    expect(formatsFor('home', 'kit')).toEqual(['pdf']);
    const q = plan(p, 'home', { make: 'kit', format: 'pdf', sheet: 'letter' });
    expect([q.widthMm, q.heightMm, q.dpi]).toEqual([215.9, 279.4, 300]);
    expect(q.kit).toEqual({ sheet: 'letter', cardMm: cardSizeMm(p.canvas) });
    expect(q.paper).toBeNull();
    expect(describePlan(p, q)).toContain('cut-out kit on US Letter');
    // only at home
    expect(plan(p, 'shop', { make: 'kit' }).kit).toBeNull();
  });
  it('photo prints are exactly the paper, the whole card inside a border wider than the lab trims, never enlarged', () => {
    for (const id of PRESETS)
      for (const paper of ['10x15', '13x18'] as const) {
        const q = plan(card(id), 'photo', { paper });
        const landscape = q.project.canvas.widthPx > q.project.canvas.heightPx;
        const want = paper === '10x15' ? [1200, 1800] : [1500, 2100];
        expect([q.width, q.height]).toEqual(landscape ? [want[1], want[0]] : want);
        expect(q.dpi).toBe(300);
        const at = q.place!;
        const trim = (PHOTO_TRIM_MM / 25.4) * 300;
        for (const gap of [at.x, at.y, q.width - at.x - at.w, q.height - at.y - at.h]) expect(gap, `${id} ${paper}`).toBeGreaterThan(trim);
        expect(at.w / at.h).toBeCloseTo(q.project.canvas.widthPx / q.project.canvas.heightPx, 2);
        expect(q.card!.of).toBeLessThanOrEqual(1);
      }
    expect(defaultOptions('photo', card('a6-portrait')).paper).toBe('10x15');
    expect(defaultOptions('photo', card('5x7-portrait')).paper).toBe('13x18');
  });
  it('a post has the asked shape exactly and shows the whole card on its table', () => {
    const sizes: Record<PostShape, [number, number]> = { '4:5': [1080, 1350], '1:1': [1080, 1080], '3:4': [1080, 1440], '9:16': [1080, 1920] };
    for (const id of PRESETS)
      for (const shape of Object.keys(sizes) as PostShape[]) {
        const p = card(id);
        const q = plan(p, 'post', { shape });
        expect([q.width, q.height]).toEqual(sizes[shape]);
        expect(q.place, `${id} ${shape}`).toBeNull();
        const [x0, y0, x1, y1] = layoutOf(q.project).sceneRect;
        expect(x0).toBeLessThan(0);
        expect(y0).toBeLessThan(0);
        expect(x1).toBeGreaterThan(p.canvas.widthPx);
        expect(y1).toBeGreaterThan(p.canvas.heightPx);
      }
  });
  it('a post without the table is padded with white instead, never cropped', () => {
    const q = plan(card('5x7-portrait'), 'post', { table: false });
    expect([q.width, q.height]).toEqual([1080, 1350]);
    expect(q.place!.w / q.place!.h).toBeCloseTo(5 / 7, 2);
    expect(q.place!.h).toBe(1350);
  });
  it('sending: JPEG with the table, 2048 px on the long side; every pixel when asked', () => {
    const p = card('5x7-portrait');
    const q = plan(p, 'send');
    expect(q.options.format).toBe('jpeg');
    expect(q.project.finish.showSurface).toBe(true);
    expect(Math.max(q.width, q.height)).toBe(2048);
    expect(plan(p, 'send', { small: false }).renderScale).toBe(1);
  });
  it('just the picture: the card as it is, not even copied', () => {
    const p = card('a6-portrait');
    expect(exportProject(p, 'picture', defaultOptions('picture', p))).toBe(p);
  });
  it('every choice has a default that plans a file', () => {
    for (const c of CHOICES) expect(plan(createProject(), c.id).width).toBeGreaterThan(0);
  });
});
