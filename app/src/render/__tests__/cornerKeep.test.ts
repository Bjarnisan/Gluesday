import { describe, expect, it } from 'vitest';
import { cardTear } from '../../cut/cardTear';
import { createProject } from '../../model/factory';
import { cardSheet } from '../../sheet/card';
import { CORNER_KEEP_FS, cornerStrips, straightInMm, tornStrips } from '../cornerKeep';
import { EDGE_SCENE_FS } from '../shaders/creaseEdge';
import { PIECE_FS } from '../shaders/piece';
import { SHADOW_FS } from '../shaders/shadow';
import { TABLE_FS, TABLE_LIT_FS } from '../shaders/surface';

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
