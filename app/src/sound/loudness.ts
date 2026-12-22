/** EXPERIMENT (sound of paper): loudness as ITU-R BS.1770 measures it (K weighting, 400 ms blocks), at 48 kHz. Pure. */
import { SR } from './dsp';

function iir(x: Float32Array, b: readonly number[], a: readonly number[]): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
    (x2 = x1), (x1 = x[i]), (y2 = y1), (y1 = v);
    y[i] = v;
  }
  return y;
}
const weigh = (x: Float32Array): Float32Array =>
  iir(iir(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]), [1, -2, 1], [1, -1.99004745483398, 0.99007225036621]);

/** Mean square of each 400 ms block (hop 100 ms), channels added. A shorter signal counts as one block, padded with silence. */
function blocks(channels: readonly Float32Array[]): number[] {
  const k = channels.map(weigh), n = k[0].length, len = Math.round(0.4 * SR), hop = Math.round(0.1 * SR);
  const out: number[] = [];
  for (let at = 0; at === 0 || at + len <= n; at += hop) {
    let s = 0;
    for (const c of k) for (let i = at; i < Math.min(n, at + len); i++) s += c[i] * c[i];
    out.push(s / len);
  }
  return out;
}
const lufs = (ms: number): number => -0.691 + 10 * Math.log10(ms + 1e-15);

/** The loudest 400 ms. */
export const momentaryMax = (...channels: Float32Array[]): number => lufs(Math.max(...blocks(channels)));

/** Gated integrated loudness. */
export function integrated(...channels: Float32Array[]): number {
  const all = blocks(channels).filter((m) => lufs(m) > -70);
  if (!all.length) return -Infinity;
  const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
  const gate = lufs(mean(all)) - 10;
  return lufs(mean(all.filter((m) => lufs(m) > gate)));
}
