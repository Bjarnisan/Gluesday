/**
 * look.cut.marginFill 'subject': what is printed around the subject is the subject itself, mirrored at its edge (a print shop's mirror
 * bleed), so a cut that strays outside shows no strip of the background it was photographed against, but fur, needles or wool. Pure.
 */

/** How far inside the outline a colour is trusted, mm: closer to it the photo, or a slack selection, has mixed the background in. */
export const TRUSTED_MM = 0.35;
/** The mirror looks no deeper into the subject than this, mm: else a wide strip beside a face would get an eye. */
export const DEEPEST_MM = 3;

/** 1 where at least `need` (0..1) of the texels within `r` are on; what lies outside the picture counts as on when `edge`. */
function around(on: Uint8Array, w: number, h: number, r: number, need: number, edge: boolean): Uint8Array {
  // (running sums: as quick for a wide reach as for a narrow one)
  const sum = new Int32Array((w + 1) * (h + 1)), out = new Uint8Array(w * h), W = w + 1, all = (2 * r + 1) ** 2;
  for (let y = 0; y < h; y++) for (let x = 0, line = 0; x < w; x++) sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + (line += on[y * w + x]);
  for (let y = 0; y < h; y++) {
    const a = Math.max(0, y - r) * W, b = Math.min(h, y + r + 1) * W, rows = (b - a) / W;
    for (let x = 0; x < w; x++) {
      const p = Math.max(0, x - r), q = Math.min(w, x + r + 1);
      const n = sum[b + q] - sum[b + p] - sum[a + q] + sum[a + p] + (edge ? all - rows * (q - p) : 0);
      if (n > 0 && n >= need * all) out[y * w + x] = 1;
    }
  }
  return out;
}

/** For every texel the nearest one that is `on` (its index), going over the picture twice; -1 when there is none. */
function nearestOn(on: Uint8Array, w: number, h: number): Int32Array {
  const at = new Int32Array(w * h).fill(-1), px = new Int32Array(w * h), py = new Int32Array(w * h), far = new Int32Array(w * h).fill(0x7fffffff);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (on[i]) (at[i] = i), (px[i] = x), (py[i] = y), (far[i] = 0);
  const look = (x: number, y: number, i: number, j: number): void => {
    if (at[j] < 0) return;
    const u = px[j] - x, v = py[j] - y, d = u * u + v * v;
    if (d < far[i]) (far[i] = d), (at[i] = at[j]), (px[i] = px[j]), (py[i] = py[j]);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0, i = y * w; x < w; x++, i++) {
      if (!far[i]) continue;
      if (x) look(x, y, i, i - 1);
      if (y) {
        look(x, y, i, i - w);
        if (x) look(x, y, i, i - w - 1);
        if (x < w - 1) look(x, y, i, i - w + 1);
      }
    }
    for (let x = w - 2, i = y * w + x; x >= 0; x--, i--) if (far[i]) look(x, y, i, i + 1);
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1, i = y * w + x; x >= 0; x--, i--) {
      if (!far[i]) continue;
      if (x < w - 1) look(x, y, i, i + 1);
      if (y < h - 1) {
        look(x, y, i, i + w);
        if (x) look(x, y, i, i + w - 1);
        if (x < w - 1) look(x, y, i, i + w + 1);
      }
    }
    for (let x = 1, i = y * w + 1; x < w; x++, i++) if (far[i]) look(x, y, i, i - 1);
  }
  return at;
}

/**
 * Prints the mirrored subject around itself in `data` (RGBA, w x h; its alpha is left alone). `mask`: 255 = subject, same size. What is
 * too thin to have an inside (a whisker) keeps its own colours up to its edge.
 */
export function bleedSubject(data: Uint8ClampedArray, mask: Uint8Array, w: number, h: number, pxPerMm: number): void {
  const r = Math.max(1, Math.min(12, Math.round(TRUSTED_MM * pxPerMm))), most = DEEPEST_MM * pxPerMm;
  const n = w * h, inside = new Uint8Array(n);
  for (let i = 0; i < n; i++) inside[i] = mask[i] >= 250 ? 1 : 0;
  const deep = around(inside, w, h, r, 1, true), near = around(deep, w, h, r + 1, 0, false);
  // 1: this texel's colour is the subject's own
  const own = new Uint8Array(n);
  for (let i = 0; i < n; i++) own[i] = inside[i] && (deep[i] || !near[i]) ? 1 : 0;
  const at = nearestOn(own, w, h), from = data.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, q = at[i];
      if (own[i] || q < 0) continue;
      const qx = q % w, qy = Math.floor(q / w), dx = qx - x, dy = qy - y, d = Math.hypot(dx, dy);
      // as deep inside as this is outside, less and less so further out; not so deep where the subject is thin
      let k = (most * (1 - Math.exp(-d / most))) / d, s = q;
      for (let t = 0; t < 4; t++, k /= 2) {
        const sx = Math.round(qx + dx * k), sy = Math.round(qy + dy * k);
        if (sx >= 0 && sy >= 0 && sx < w && sy < h && own[sy * w + sx]) {
          s = sy * w + sx;
          break;
        }
      }
      for (let c = 0; c < 3; c++) data[4 * i + c] = from[4 * s + c];
    }
}
