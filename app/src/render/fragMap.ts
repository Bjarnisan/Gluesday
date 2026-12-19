/**
 * The piece program's position inputs. The fragment shader (shaders/piece.ts) takes its texel and canvas position from
 * gl_FragCoord through ONE affine map that depends on the global pixel only, never from the quad's interpolated varyings: the
 * interpolation of a big quad's (clipped) corners carries a rounding error that depends on the clip transform, so a view frame and an
 * export tile on the same pixel grid read the fields texture a few 1e-4 texel apart and the bilinear filter's 8-bit weights flipped
 * (an edge 1e-2 px off, 3 to 4 LSB along cut edges with Edge fibres on; the equiv.mjs rows dpr 1, S 4, top left, 19 Dec).
 */

/** The 3x3 of a Mat3 (column-major: x axis image, y axis image, translation). */
type M9 = ArrayLike<number>;

/** A render region, the part of it the map needs. */
export interface FragRegion {
  cx0: number;
  cy0: number;
  cx1: number;
  cy1: number;
  w: number;
  h: number;
  scale: number;
}

export interface FragMap {
  /** Column-major mat3: texel = M * (global pixel, 1). */
  toTex: number[];
  /** The tile's first pixel in the global pixel grid. */
  org: [number, number];
  /** Target px per canvas px. */
  scale: [number, number];
}

const snap = (v: number): number => (Math.abs(v - Math.round(v)) < 1e-4 ? Math.round(v) : v);

/** texel = inverse(m) * (global pixel / scale), composed in doubles; `m` is the texel -> canvas matrix (u_piece). */
export function fragMap(m: M9, reg: FragRegion): FragMap {
  const cw = reg.cx1 - reg.cx0, ch = reg.cy1 - reg.cy0;
  const sx = Math.abs(reg.w - cw * reg.scale) < 1e-6 ? reg.scale : reg.w / cw;
  const sy = Math.abs(reg.h - ch * reg.scale) < 1e-6 ? reg.scale : reg.h / ch;
  const [a, b, , c, d, , e, f] = m as unknown as number[];
  const id = 1 / (a * d - b * c);
  const ia = d * id, ib = -b * id, ic = -c * id, idd = a * id, ie = (c * f - d * e) * id, iff = (b * e - a * f) * id;
  return { toTex: [ia / sx, ib / sx, 0, ic / sy, idd / sy, 0, ie, iff, 1], org: [snap(reg.cx0 * sx), snap(reg.cy0 * sy)], scale: [sx, sy] };
}