import { describe, expect, it } from 'vitest';
import { fragMap } from '../fragMap';
import { PIECE_FS } from '../shaders/piece';

const f32 = Math.fround;
/** The shader's float32 evaluation of the map at a fragment (fragCoord = pixel + 0.5 inside the tile). */
function shaderTex(g: ReturnType<typeof fragMap>, fx: number, fy: number): [number, number] {
  const gx = f32(fx + g.org[0]), gy = f32(fy + g.org[1]);
  const m = g.toTex.map(f32);
  return [f32(f32(f32(m[0] * gx) + f32(m[3] * gy)) + m[6]), f32(f32(f32(m[1] * gx) + f32(m[4] * gy)) + m[7])];
}

describe('the piece fragment position (view frame == export tile)', () => {
  it('the shader takes its texel and canvas position from gl_FragCoord, not from interpolated varyings', () => {
    expect(PIECE_FS).toContain('u_fragToTex');
    expect(PIECE_FS).toMatch(/vec2 v_tex = \(u_fragToTex \* vec3\(fragG, 1\.0\)\)\.xy;/);
    expect(PIECE_FS).not.toMatch(/\bin vec2 v_(tex|canvas)\b/);
  });

  it('the map is the exact inverse of the piece matrix at the pixel centre (doubles)', () => {
    const m = [0.8, 0.6, 0, -0.6, 0.8, 0, 130.25, 410.5, 1]; // a rotated piece, texel -> canvas px
    const reg = { cx0: 832, cy0: 1088, cx1: 1152, cy1: 1344, w: 1280, h: 1024, scale: 4 };
    const g = fragMap(m, reg);
    const [tx, ty] = shaderTex(g, 100.5, 200.5);
    const cx = (100.5 + 3328) / 4, cy = (200.5 + 4352) / 4;
    const dx = cx - m[6], dy = cy - m[7];
    const det = m[0] * m[4] - m[1] * m[3];
    expect(Math.abs(tx - (m[4] * dx - m[3] * dy) / det)).toBeLessThan(2e-4);
    expect(Math.abs(ty - (-m[1] * dx + m[0] * dy) / det)).toBeLessThan(2e-4);
  });

  it('two tiles of one pixel grid give the same float32 texel for the same pixel, bit for bit', () => {
    const m = [0.5, 0.1, 0, -0.1, 0.5, 0, 77.7, 913.3, 1];
    const a = fragMap(m, { cx0: 832, cy0: 1088, cx1: 1152, cy1: 1344, w: 1280, h: 1024, scale: 4 });
    const b = fragMap(m, { cx0: 100, cy0: 700, cx1: 612, cy1: 1212, w: 2048, h: 2048, scale: 4 });
    expect(a.org).toEqual([3328, 4352]);
    for (const [px, py] of [[3500, 4400], [3328.5 + 40, 4352.5 + 7], [4000, 5000]]) {
      const ta = shaderTex(a, px - a.org[0] + 0.5, py - a.org[1] + 0.5);
      const tb = shaderTex(b, px - b.org[0] + 0.5, py - b.org[1] + 0.5);
      expect(ta).toEqual(tb);
    }
  });
});