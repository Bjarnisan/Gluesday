import { describe, expect, it } from 'vitest';
import { vectorize, type Pt } from '../vectorize';

const W = 700, H = 500;
/** A white sheet with felt-pen strokes: round pen, `r` px. */
function sheet(strokes: { pts: Pt[]; rgb: [number, number, number]; r?: number }[]) {
  const data = new Uint8ClampedArray(W * H * 4).fill(232);
  for (const { pts, rgb, r = 6 } of strokes)
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const n = Math.ceil(Math.hypot(bx - ax, by - ay));
      for (let k = 0; k <= n; k++) {
        const cx = Math.round(ax + ((bx - ax) * k) / n), cy = Math.round(ay + ((by - ay) * k) / n);
        for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) data.set([...rgb, 255], ((cy + y) * W + cx + x) * 4);
      }
    }
  return data;
}
const ring = (cx: number, cy: number, rx: number, ry: number): Pt[] => Array.from({ length: 73 }, (_, i) => [cx + rx * Math.cos((i / 72) * 6.2832), cy + ry * Math.sin((i / 72) * 6.2832)]);
const ORANGE: [number, number, number] = [235, 120, 20];

describe('a drawing becomes pieces', () => {
  it('keeps all five legs', () => {
    const legs = [240, 300, 360, 420, 480].map((x) => ({ pts: [[x, 270], [x + 8, 400]] as Pt[], rgb: ORANGE }));
    const d = vectorize(sheet([{ pts: ring(360, 200, 180, 90), rgb: ORANGE }, ...legs]), W, H);
    expect(d.items.filter((i) => i.kind === 'fill')).toHaveLength(1);
    expect(d.items.filter((i) => i.kind === 'line')).toHaveLength(5);
  });

  it('keeps the fingers on a hand', () => {
    const arm: Pt[][] = [[[320, 250], [130, 250]], [[130, 250], [92, 214]], [[130, 250], [80, 252]], [[130, 250], [94, 290]]];
    const d = vectorize(sheet([{ pts: ring(440, 250, 120, 120), rgb: ORANGE }, ...arm.map((pts) => ({ pts, rgb: ORANGE }))]), W, H);
    const tips = [[92, 214], [80, 252], [94, 290]];
    const lines = d.items.filter((i) => i.kind === 'line');
    for (const [x, y] of tips) expect(Math.min(...lines.flatMap((l) => l.pts.map((p) => Math.hypot(p[0] - x, p[1] - y))))).toBeLessThan(16);
  });

  it("cuts along the child's own outline, lumps and all", () => {
    const outline: Pt[] = [[150, 120], [300, 150], [520, 100], [500, 380], [330, 350], [170, 400], [150, 120]];
    const d = vectorize(sheet([{ pts: outline, rgb: [40, 90, 200] }]), W, H);
    const [shape] = d.items;
    // every drawn corner is still a corner: within the pen's own width of the outline
    for (const [x, y] of outline) expect(Math.min(...shape.pts.map((p) => Math.hypot(p[0] - x, p[1] - y)))).toBeLessThan(12);
  });
});
