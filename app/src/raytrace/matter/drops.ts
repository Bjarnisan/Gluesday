/**
 * The drops of an ink-jet printer, in a photo. A printer has no pale green: it lays drops of cyan, yellow and black side by side, each ink in its
 * own places, and on plain paper every drop is a small round stain that runs into its fibres. So seen close a colour is made of grain, and the
 * grain of one ink is not that of the next: green has bluer, yellower and blacker spots in it. (Measured on references 09
 * inkjet__horizontal-banding-color-patches-ruler: at 0.3 to 0.6 mm the colours of a patch go their own ways, r = -0.1 to 0.5.)
 *
 * One picture says in which order the places of the sheet are filled as a tone gets darker, evenly spread (blue noise), as a printer driver has
 * it. Every value lies on the same share of it, so a tone covers just the share it asks for. Each ink reads it turned and moved.
 * The mean colour stays what the card has.
 */
import { mulberry32 } from '../../util/random';

/** Side of the picture, texels in one place for a drop, places in an inch. */
export const DROP_SIDE = 1024, CELL = 8, DPI = 600;

export function dropOrder(side = DROP_SIDE): Float32Array<ArrayBuffer> {
  const n = side / CELL, N = n * n, r = mulberry32(0x0d2095), rank = new Float32Array(N);
  const evenly = (v: Float32Array): void => {
    const order = Uint32Array.from(v.keys()).sort((a, b) => v[a] - v[b]);
    order.forEach((k, i) => (v[k] = (i + 0.5) / v.length));
  };
  // the next drop goes where there is most room yet (void and cluster): no clumps, no holes, whatever the tone
  const room = Float32Array.from({ length: N }, () => 0.1 * r()), near: [number, number, number][] = [];
  for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) near.push([x, y, Math.exp(-(x * x + y * y) / 4.5)]);
  for (let t = 0; t < N; t++) {
    let next = 0, least = Infinity;
    for (let k = 0; k < N; k++) if (room[k] < least) (least = room[k]), (next = k);
    const y = Math.floor(next / n), x = next % n;
    rank[next] = (t + 0.5) / N;
    for (const [i, j, w] of near) room[((y + j + n) % n) * n + ((x + i + n) % n)] += w;
    room[next] = 1e6;
  }
  // where in its place a drop lies, and how wide it is
  const at = Float32Array.from({ length: 3 * N }, (_, i) => (i % 3 < 2 ? 0.25 + 0.5 * r() : 0.7 + 0.2 * r()));
  const out = new Float32Array(side * side);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const u = (x + 0.5) / CELL, v = (y + 0.5) / CELL, i = Math.floor(u), j = Math.floor(v);
    let first = 2;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const k = ((j + b + n) % n) * n + ((i + a + n) % n), d = Math.hypot(i + a + at[3 * k] - u, j + b + at[3 * k + 1] - v) / at[3 * k + 2];
      if (d < 1) first = Math.min(first, rank[k] + 0.12 * d * d);
    }
    out[y * side + x] = first + 1e-4 * r();
  }
  evenly(out);
  return out;
}

/** What of the light one drop lets through and back: a coloured ink of its own colour, black, and any drop of a pale tone (small ones, that run out more). */
const INK = 0.1, BLACK = 0.1, PALE = 0.35;
/** How often light that went in through a drop comes out through the same one (it goes some way in the paper): found by comparing means. */
export const SAME = 0.36;

/** from: the row of walkTex where the order starts. */
export const DROPS_WGSL = (from: number): string => /* wgsl */ `
fn dropTurn(mm: vec2f, ink: i32) -> f32 {
  let q = mm * ${((DPI * CELL) / 25.4).toFixed(4)}; var p = q;
  if (ink == 1) { p = vec2f(q.y, -q.x) + vec2f(296.0, 536.0); } else if (ink == 2) { p = -q + vec2f(712.0, 184.0); } else if (ink == 3) { p = vec2f(-q.y, q.x) + vec2f(440.0, 808.0); }
  return textureLoad(walkTex, (vec2i(floor(p)) & vec2i(${DROP_SIDE - 1})) + vec2i(0, ${from}), 0).x;
}
/** The share of the sheet an ink has to cover so that T of the light is left on average. d: what one drop takes, one way. */
fn dropShare(T: f32, d: f32) -> f32 {
  let a = d * d * ${(1 - SAME).toFixed(3)}; let b = 2.0 * d - ${SAME.toFixed(3)} * d * d;
  return clamp((b - sqrt(max(0.0, b * b - 4.0 * a * (1.0 - T)))) / (2.0 * a), 0.0, 1.0);
}
/** T: what the ink leaves of the light, there and back, as an even tone. The same as drops, at this place. */
fn dropped(T: vec3f, mm: vec2f) -> vec3f {
  // (black for the depth of dark colours, as drivers do it, never alone; and a pale grey is thin black, not three colours side by side)
  let grey = 1.0 - max(T.x, max(T.y, T.z)); let bk = mix(${PALE}, ${BLACK}, smoothstep(0.3, 0.6, grey)); let k = 1.0 - sqrt(bk);
  let black = dropShare(1.0 - 0.75 * grey, k) * (1.0 - smoothstep(0.2, 0.45, grey)) * smoothstep(0.6, 0.85, min(T.x, min(T.y, T.z)) / (1.0 - grey)) + 0.13 * smoothstep(0.62, 0.97, grey);
  let left = (1.0 - black * k) * (1.0 - black * k) + ${SAME.toFixed(3)} * black * (1.0 - black) * k * k;
  var o = select(vec3f(1.0), vec3f(bk), dropTurn(mm, 3) < black);
  for (var c = 0; c < 3; c++) {
    let t = min(1.0, T[c] / left); let one = mix(${PALE}, ${INK}, smoothstep(0.1, 0.5, 1.0 - t)); let a = dropShare(max(t, one), 1.0 - sqrt(one));
    o[c] *= select(1.0, one, dropTurn(mm, c) < a) * min(1.0, t / one);
  }
  return o;
}
`;
