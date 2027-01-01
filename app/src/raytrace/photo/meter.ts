/**
 * The light meter of the phone. It does not know what is white: it takes in so much light that the whole comes out medium. So a card that is
 * mostly white paper comes out light grey (in real photos 150 to 240 of 255, 190 in the middle), and on a colourful card the little white there
 * is comes out white. What it measures is the paper itself, without the light on it: how much light there is, is settled already (exposure 1 =
 * white paper shows as white).
 */
import { finish } from '../../util/steps';
import type { RtCamera, RtScene, V3 } from '../scene';

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => (i <= 10.31475 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const COLS = 48, ROWS = 64;
const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How light the card is on average as `camera` sees it, 0..1 (white paper about 0.85). The scene without its table; 0.5 when nothing is seen. */
export const lightness = (...a: Parameters<typeof lightnessSteps>): number => finish(lightnessSteps(...a));
/** lightness() in small parts. */
export function* lightnessSteps(rt: Pick<RtScene, 'meshes' | 'materials' | 'textures'>, camera: RtCamera): Generator<void, number> {
  const near = new Float32Array(COLS * ROWS).fill(Infinity), light = new Float32Array(COLS * ROWS);
  const rr = dot(camera.right, camera.right), dd = dot(camera.down, camera.down);
  let some = 0;
  for (const m of rt.meshes) {
    if ((some += m.indices.length) > 600000) { some = 0; yield; }
    const mat = rt.materials[m.material];
    if (mat.film || (mat.opacity ?? 1) < 1) continue; // (tape, glue: what is below them counts)
    const tex = mat.texture === undefined ? null : rt.textures[mat.texture], n = m.positions.length / 3, at = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const p = m.positions, d: V3 = [p[3 * i] - camera.eye[0], p[3 * i + 1] - camera.eye[1], p[3 * i + 2] - camera.eye[2]], f = dot(d, camera.forward);
      at[3 * i] = ((dot(d, camera.right) / f / rr + 1) / 2) * COLS;
      at[3 * i + 1] = ((dot(d, camera.down) / f / dd + 1) / 2) * ROWS;
      at[3 * i + 2] = f;
    }
    for (let k = 0; k < m.indices.length; k += 3) {
      const a = m.indices[k], b = m.indices[k + 1], c = m.indices[k + 2], ax = at[3 * a], ay = at[3 * a + 1], bx = at[3 * b], by = at[3 * b + 1], cx = at[3 * c], cy = at[3 * c + 1];
      if (at[3 * a + 2] <= 0 || at[3 * b + 2] <= 0 || at[3 * c + 2] <= 0) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(COLS - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(ROWS - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
      if (x1 < x0 || y1 < y0) continue;
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (area === 0) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5, v = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / area, w = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / area, u = 1 - v - w, q = y * COLS + x;
        if (u < 0 || v < 0 || w < 0) continue;
        const z = u * at[3 * a + 2] + v * at[3 * b + 2] + w * at[3 * c + 2];
        if (z >= near[q]) continue;
        let r = mat.color[0], g = mat.color[1], bl = mat.color[2];
        if (tex && m.uvs) {
          const s = u * m.uvs[2 * a] + v * m.uvs[2 * b] + w * m.uvs[2 * c], t = u * m.uvs[2 * a + 1] + v * m.uvs[2 * b + 1] + w * m.uvs[2 * c + 1];
          const i = 4 * (Math.min(tex.height - 1, Math.max(0, Math.floor(t * tex.height))) * tex.width + Math.min(tex.width - 1, Math.max(0, Math.floor(s * tex.width))));
          r *= LINEAR[tex.data[i]]; g *= LINEAR[tex.data[i + 1]]; bl *= LINEAR[tex.data[i + 2]];
        }
        near[q] = z;
        light[q] = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      }
    }
  }
  let sum = 0, seen = 0;
  for (let q = 0; q < near.length; q++) if (near[q] < Infinity) (sum += light[q]), seen++;
  return seen ? sum / seen : 0.5;
}

/** A card this light is what the meter takes for medium: it is photographed as light as it is. Lighter ones come out darker, to `LEAST`. */
const MEDIUM = 0.36, HOW_MUCH = 0.65, LEAST = 0.58;
/** What the phone takes in of the light, for a card so light. Never more than all of it: nothing burns out. `night` 0..1: in a dim warm room it
 *  opens up more (or white paper would look like brown paper). */
export const metered = (light: number, night = 0): number => Math.min(1, Math.max(LEAST, (MEDIUM / Math.max(light, 1e-3)) ** HOW_MUCH)) ** (1 - 0.4 * night);
