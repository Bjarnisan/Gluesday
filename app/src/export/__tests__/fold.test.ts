import { describe, expect, it } from 'vitest';
import { BLEED_MM, SHEETS, SHEET_MARGIN_MM, bleedParts, cropMarks, envelopeFor, foldLayout, foldMarks, panelOf } from '../fold';
import { makePdfDoc, PT_PER_MM } from '../pdf';

const text = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

describe('folded card on a sheet', () => {
  it('puts an upright card side by side on a landscape sheet, front on the right, at true size', () => {
    const l = foldLayout(127, 178, 'a4');
    expect([l.sheetW, l.sheetH, l.scale, l.fold, l.flip]).toEqual([297, 210, 1, 'side', 'short']);
    const front = panelOf(l, 'front');
    const back = panelOf(l, 'back');
    expect([front.page, front.box.w, front.box.h]).toEqual([0, 127, 178]);
    expect(front.box.x).toBeCloseTo(back.box.x + back.box.w, 6);
    // the typed message is behind the back half, which is the right-hand side once the sheet is turned over
    expect(panelOf(l, 'insideRight')).toMatchObject({ page: 1, turned: false, box: front.box });
  });

  it('puts a wide card above and below a top fold, with the back upside down', () => {
    const l = foldLayout(178, 127, 'a4');
    expect([l.sheetW, l.sheetH, l.fold, l.flip]).toEqual([210, 297, 'top', 'short']);
    expect(panelOf(l, 'front').box.y).toBeGreaterThan(panelOf(l, 'back').box.y);
    expect(panelOf(l, 'back').turned).toBe(true);
    expect(panelOf(l, 'insideRight').turned).toBe(false);
  });

  it('makes a card that is too large smaller, and never crops it', () => {
    for (const sheet of ['a4', 'letter'] as const) {
      for (const [w, h] of [
        [148, 210],
        [210, 148],
        [210, 297],
        [150, 150],
      ]) {
        const l = foldLayout(w, h, sheet);
        const s = SHEETS[sheet];
        expect(l.scale).toBeLessThanOrEqual(1);
        expect(l.flat.x).toBeGreaterThanOrEqual(SHEET_MARGIN_MM - 1e-6);
        expect(l.flat.y).toBeGreaterThanOrEqual(SHEET_MARGIN_MM - 1e-6);
        expect([l.sheetW, l.sheetH].sort((a, b) => a - b)).toEqual([s.shortMm, s.longMm]);
        expect(panelOf(l, 'front').box.w / panelOf(l, 'front').box.h).toBeCloseTo(w / h, 6);
      }
    }
  });

  it('is the unfolded card itself for a print shop, with bleed only on cut edges', () => {
    const l = foldLayout(105, 148, null);
    expect([l.sheetW, l.sheetH, l.scale]).toEqual([210, 148, 1]);
    expect(panelOf(l, 'front').cut).toEqual({ left: false, top: true, right: true, bottom: true });
  });

  it('keeps cutting and fold marks off the card', () => {
    const l = foldLayout(127, 178, 'a4');
    const f = l.flat;
    const lines = [...cropMarks(f), ...foldMarks(l)];
    expect(lines).toHaveLength(10);
    for (const m of lines) {
      for (const [x, y] of [
        [m.x1, m.y1],
        [m.x2, m.y2],
      ]) {
        expect(x > f.x + 0.01 && x < f.x + f.w - 0.01 && y > f.y + 0.01 && y < f.y + f.h - 0.01).toBe(false);
      }
    }
  });

  it('grows a picture by mirroring its cut edges only', () => {
    const all = bleedParts(100, 60, 5, { left: true, top: true, right: true, bottom: true });
    expect([all.width, all.height, all.parts.length]).toEqual([110, 70, 9]);
    const side = bleedParts(100, 60, 5, { left: false, top: true, right: true, bottom: true });
    expect([side.width, side.height, side.parts.length]).toEqual([105, 70, 6]);
    expect(side.parts[0]).toMatchObject({ dx: 0, dy: 5, flipX: false, flipY: false });
  });

  it('names the smallest envelope the card slides into', () => {
    expect(envelopeFor(105, 148)?.name).toBe('C6');
    expect(envelopeFor(127, 178)?.name).toBe('5 × 7 inch');
    expect(envelopeFor(178, 127)?.name).toBe('5 × 7 inch');
    expect(envelopeFor(148, 210)?.name).toBe('C5');
    expect(envelopeFor(148, 148)?.name).toBe('square 160 mm');
    expect(envelopeFor(400, 400)).toBeNull();
    expect(BLEED_MM).toBe(3);
  });

  it('writes two pages with trim and bleed boxes into one PDF', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const page = { widthMm: 226, heightMm: 164, pictures: [{ jpeg, widthPx: 1, heightPx: 1, box: { x: 8, y: 8, w: 210, h: 148 } }], trim: { x: 8, y: 8, w: 210, h: 148 }, bleed: { x: 5, y: 5, w: 216, h: 154 }, lines: [{ x1: 0, y1: 8, x2: 5, y2: 8 }] };
    const pdf = text(makePdfDoc([page, page]));
    expect(pdf).toContain('/Count 2');
    expect(pdf.match(/\/TrimBox/g)).toHaveLength(2);
    expect(pdf).toContain(`/MediaBox [0 0 ${Math.round(226 * PT_PER_MM * 1000) / 1000}`);
    // every entry of the cross-reference table points at its object
    const xref = pdf.slice(pdf.lastIndexOf('\nxref\n') + 1).split('\n');
    const n = Number(xref[1].split(' ')[1]);
    for (let i = 1; i < n; i++) expect(pdf.slice(Number(xref[2 + i].slice(0, 10))).startsWith(`${i} 0 obj`)).toBe(true);
  });
});
