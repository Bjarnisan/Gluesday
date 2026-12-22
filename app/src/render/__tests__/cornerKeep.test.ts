import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { cardSheet } from '../../sheet/card';
import { cornerStrips } from '../cornerKeep';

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
});
