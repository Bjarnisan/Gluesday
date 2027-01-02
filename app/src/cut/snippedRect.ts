/**
 * The line of deckle or pinking scissors round a card that is a rectangle, as the flat view draws it (render/shaders/piece.ts cardDisp): mm, y up, clockwise. `fold`: a card that opens, its front;
 * it was cut while it was shut, and along its fold nothing was.
 */
import type { Ring } from '../geometry/polygon';
import { mulberry32 } from '../util/random';

/** The white noise the flat view samples (render/resources.ts createNoiseTexture). */
let noise: Uint8Array | null = null;
/** One channel of the flat view's value noise (render/shaders/common.ts vnoise4). */
function vnoise(x: number, y: number, ch: number): number {
  if (!noise) {
    const rnd = mulberry32(0x5eed1234);
    noise = new Uint8Array(256 * 256 * 4);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.floor(rnd() * 256);
  }
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const at = (a: number, b: number): number => noise![4 * (256 * (b & 255) + (a & 255)) + ch] / 255;
  const top = at(i, j) + (at(i + 1, j) - at(i, j)) * su, low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * su;
  return top + (low - top) * sv;
}

/** How far (mm) a deckle or pinking cut lies inside the rectangle at (x, y) mm from the card's middle (shaders/piece.ts cardDisp). */
function cutIn(tool: 'deckle' | 'pinking', x: number, y: number, along: number): number {
  if (tool === 'pinking') return 0.2 + 1.3 * Math.abs(along / 4.2 - Math.floor(along / 4.2) - 0.5) * 2;
  return 0.35 + 0.9 * (vnoise(x / 2 + 3, y / 2 + 3, 1) * 0.6 + vnoise(x / 9.5, y / 9.5, 2) * 0.4) + 0.25 * vnoise(x / 0.65, y / 0.65, 0);
}

const STEP_MM = 0.3;
export function snippedRect(tool: 'deckle' | 'pinking', W: number, H: number, fold?: 'side' | 'top'): Ring {
  const ring: Ring = [];
  // the four sides clockwise: `long` runs along the side, `half` is from the middle out to it
  for (const [down, sign, dir, half, long] of [[false, -1, 1, H / 2, W], [true, 1, 1, W / 2, H], [false, 1, -1, H / 2, W], [true, -1, -1, W / 2, H]] as const) {
    const whole = fold === (down ? 'side' : 'top') && sign < 0;
    const n = Math.ceil(long / STEP_MM);
    for (let i = 0; i < n; i++) {
      let along = dir * ((i / n) * long - long / 2), out = half;
      // (the noise is read at the cut line itself)
      for (let k = 0; k < (whole ? 0 : 3); k++) out = half - cutIn(tool, down ? sign * out : along, down ? along : sign * out, along);
      // at a corner the line stops where the neighbouring side's cut takes over
      const end = (s: number): number => long / 2 - (fold === (down ? 'top' : 'side') && s < 0 ? 0 : down ? cutIn(tool, sign * out, s * long / 2, sign * out) : cutIn(tool, s * long / 2, sign * out, sign * out));
      along = Math.min(Math.max(along, -end(-1)), end(1));
      const x = (down ? sign * out : along) + W / 2, y = -((down ? along : sign * out) + H / 2), last = ring[ring.length - 1];
      if (!last || Math.hypot(x - last[0], y - last[1]) > 1e-3) ring.push([x, y]);
    }
  }
  return ring;
}
