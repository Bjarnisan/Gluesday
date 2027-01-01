import { describe, expect, it } from 'vitest';
import { cardTear } from '../../cut/cardTear';
import { createProject } from '../../model/factory';
import { cardSheet } from '../../sheet/card';
import { CORNER_KEEP_FS, cornerStrips, dotsOnCard, straightInMm, tornStrips } from '../cornerKeep';
import { EDGE_SCENE_FS } from '../shaders/creaseEdge';
import { PIECE_FS } from '../shaders/piece';
import { SHADOW_FS } from '../shaders/shadow';
import { TABLE_FS, TABLE_LIT_FS } from '../shaders/surface';

describe('glue on a card with nothing around it', () => {
  it('is let in only where the card covers the middle of the dot, at every size', () => {
    const W = 1500, H = 2100;
    for (let scale = 0.2; scale < 2.1; scale += 0.0137) for (const room of [0, 120, 419.7, 420]) {
      const w = Math.round((W + 2 * room) * scale), h = Math.round((H + 2 * room) * scale), [x0, y0, x1, y1] = dotsOnCard({ cx0: -room, cy0: -room, scale, w, h }, W, H);
      const x = (i: number): number => (i + 0.5) / scale - room;
      expect(x(x0)).toBeGreaterThanOrEqual(-1e-6);
      expect(x(x0 - 1)).toBeLessThan(1e-6);
      expect(x(x1 - 1)).toBeLessThan(W + 1e-6);
      expect(x(x1)).toBeGreaterThanOrEqual(W - 1e-6);
      expect(x(y1 - 1)).toBeLessThan(H + 1e-6);
      expect(x(y0)).toBeGreaterThanOrEqual(-1e-6);
    }
    // (a tile that starts inside the card, or has none of it)
    expect(dotsOnCard({ cx0: 100, cy0: 100, scale: 1, w: 64, h: 64 }, W, H)).toEqual([0, 0, 64, 64]);
    expect(dotsOnCard({ cx0: 1600, cy0: 0, scale: 1, w: 64, h: 64 }, W, H)[2]).toBe(0);
  });
});

describe('what lies on the card stays on it where a corner stands up', () => {
  it('the kept strips cover all that the lifted corner leaves bare', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const p = createProject({ dpi: 100 });
      p.id = id;
      p.finish = { ...p.finish, handling: 0.25 };
      const { corner: c } = cardSheet(p)!, k = 100 / 25.4, [w, h] = [p.canvas.widthPx, p.canvas.heightPx];
      const strips = cornerStrips(c, w, h, k, 1, 1);
      const inside = (x: number, y: number) => strips.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
      let bare = 0;
      for (let x = 0; x <= w; x += 1) for (let y = 0; y <= h; y += 1) {
        // (shaders/sheet.ts cornerIn, and the guillotine's 0.05 mm)
        const near = Math.max(0, 1 - Math.hypot(x / k - c.x, y / k - c.y) / c.run), edge = Math.min(x, y, w - x, h - y) / k;
        if (near <= 0 || edge >= c.inMm * near * near + 0.05) continue;
        bare++;
        expect(inside(x, y), `${id} ${x} ${y}`).toBe(true);
      }
      expect(bare).toBeGreaterThan(50);
    }
  });

  it('the same all round a torn card: every place outside its outline is in a strip', () => {
    const p = createProject({ dpi: 100 });
    p.background = { ...p.background, edge: 'torn' };
    p.pieceDefaults = { ...p.pieceDefaults, skill: 0 };
    const t = cardTear(p)!, [w, h] = [t.widthPx, t.heightPx], strips = tornStrips(w, h, t.pxPerMm, t.inMm, 1);
    for (const [x, y] of t.rings.flat()) expect(strips.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1), `${x} ${y}`).toBe(true);
    // none of them twice (each is copied, drawn over and put back)
    let sum = 0;
    for (const [x0, y0, x1, y1] of strips) sum += (x1 - x0) * (y1 - y0);
    const d = t.inMm * t.pxPerMm + 1;
    expect(sum).toBeCloseTo(w * h - (w - 2 * d) * (h - 2 * d), 3);
  });

  it('a straight card with nothing around it: the strips are as deep as its tool can cut in, on all four sides', () => {
    // (pieces stick out of it: glue that ran to the rectangle hung in the air as a black line beside the scissors' edge)
    for (const tool of [1, 2, 3, 5, 6]) {
      const d = straightInMm(tool, null), strips = tornStrips(1500, 2100, 10, d, 1);
      expect(d).toBeGreaterThan(0);
      for (const [x, y] of [[d * 10, 900], [1500 - d * 10, 900], [700, d * 10], [700, 2100 - d * 10]]) expect(strips.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)).toBe(true);
    }
  });

  it('everything that ends at the card\'s edge asks the same torn outline', () => {
    for (const [name, fs] of Object.entries({ piece: PIECE_FS, table: TABLE_FS, tableLit: TABLE_LIT_FS, shadow: SHADOW_FS, keep: CORNER_KEEP_FS, crumpled: EDGE_SCENE_FS }))
      expect(fs.split('vec4 cardTearAt(').length, name).toBe(2);
  });
});
