/**
 * Cotton wool (cotton.ts) painted for the everyday view: its dense wad, which nothing shows through, with its lumps and the grey of its folds,
 * and over it and round it its fibres, so that the rim gets thin. With the height of all of it, for the view's own lamps and its shadow.
 * In 3D paper and in a photo the same wad is a body (three/scene3d/cotton.ts, raytrace/shape/pom.ts).
 */
import { boxBlur, Canvas, clamp, hexRgb, noise, smooth, type Rgb, type Sprite } from './canvas';
import { cottonRelief } from './cotton';
import { cottonLookOf, type CraftSpec } from './model';

/** Fibres painted for a mm2 of its skin. */
const EACH = 11;

export function cottonSprite(it: CraftSpec, ppm: number, fine: number, glue: (cv: Canvas, x: number, y: number, r: number, slop: number, seed: number) => void): Sprite {
  const look = cottonLookOf(it, ppm), { box, at, fibres, form } = cottonRelief(look, EACH), base = hexRgb(it.color);
  let [x0, y0, x1, y1] = box;
  for (const f of fibres) for (const p of f.line) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const X0 = Math.floor((x0 - 0.5) * ppm), Y0 = Math.floor((y0 - 0.5) * ppm), cv = new Canvas(X0, Y0, Math.ceil((x1 + 0.5) * ppm) - X0, Math.ceil((y1 + 0.5) * ppm) - Y0, ppm), wide = Math.min(1, it.sizeMm / 20);
  cv.fine = fine;
  const middle = look.path?.[look.path.length >> 1] ?? [0, 0];
  glue(cv, middle[0] * ppm - X0, middle[1] * ppm - Y0, it.sizeMm * ppm * 0.3, look.slop, it.seed + 90);

  // the wad: dense up to a little way inside its outline
  const high = new Float32Array(cv.n), inside = new Float32Array(cv.n), deep = new Float32Array(cv.n);
  for (let y = 0, i = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++, i++) {
    const [d, h] = at((x + 0.5 + X0) / ppm, (y + 0.5 + Y0) / ppm);
    if (d > 0.7) continue;
    high[i] = h;
    // (folds are looked for away from the rim, which is lower than what is round it on one side only)
    deep[i] = smooth(-0.03 * form.W, -0.11 * form.W, d);
    inside[i] = smooth(0.38, -0.7 * wide, d + 0.3 * noise((x + X0) / ppm / 0.5, (y + Y0) / ppm / 0.5, it.seed + 3));
  }
  for (let i = 0; i < cv.n; i++) if (inside[i] > 0) cv.put(i, inside[i], base, high[i], { gloss: 0, rough: 0.9, occ: 1, wrap: 0.4, op: 1 });

  const bar = (ax: number, ay: number, bx: number, by: number, w: number, paint: (i: number, cov: number) => void): void => {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-6, pad = Math.max(w, 1) / 2 + 1;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - pad)); y <= Math.min(cv.h - 1, Math.max(ay, by) + pad); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - pad)); x <= Math.min(cv.w - 1, Math.max(ax, bx) + pad); x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay, u = (px * dx + py * dy) / l2;
      // (half open: a joint is not painted twice)
      if (u < 0 || u >= 1) continue;
      const cov = clamp(Math.max(w, 1) / 2 + 0.5 - Math.hypot(px - dx * u, py - dy * u)) * Math.min(1, w);
      if (cov > 0.01) paint(y * cv.w + x, cov);
    }
  };
  // its fibres, the lowest first
  fibres.sort((a, b) => a.line[2][2] - b.line[2][2]);
  for (const f of fibres) {
    const v = 0.87 + 1.8 * (f.tone - 0.93), c = base.map((q) => clamp(q * v)) as Rgb, w = 0.045 * ppm;
    for (let k = 1; k < f.line.length; k++) {
      const a = f.line[k - 1], b = f.line[k], z = (a[2] + b[2]) / 2;
      bar(a[0] * ppm - X0, a[1] * ppm - Y0, b[0] * ppm - X0, b[1] * ppm - Y0, w, (i, cov) => {
        if (inside[i] > 0.6 && z < high[i] - 0.7) return;
        const rim = 1 - inside[i];
        cv.put(i, cov * (0.3 + 0.3 * rim), c, 0, { gloss: 0, rough: 0.9, occ: 1, wrap: 0.6, op: 0.45 });
        if (!high[i]) cv.top[i] = Math.max(cv.top[i], z);
      });
    }
  }

  // lit as the broad thing it is: single fibres would glitter
  const r = Math.max(1, Math.round(0.45 * ppm)), soft = boxBlur(boxBlur(high, cv.w, cv.h, r), cv.w, cv.h, r);
  cv.normals(1, 1.5, soft);
  // the grey of its folds, and of its foot, where little light comes (half of it as its own colour: the view's light takes most shade off wool)
  const far = Math.max(3, Math.round(0.085 * form.W * ppm)), broad = boxBlur(boxBlur(high, cv.w, cv.h, far), cv.w, cv.h, far);
  for (let i = 0; i < cv.n; i++) {
    const low = clamp((broad[i] - soft[i]) / (0.1 * form.top)) * deep[i], foot = inside[i] * (1 - smooth(0.15, 0.6, soft[i] / form.top));
    cv.occ[i] = clamp(1 - 0.45 * low - 0.12 * foot);
    for (let k = 0; k < 3; k++) cv.col[3 * i + k] *= 1 - 0.22 * low - 0.03 * foot;
    cv.bot[i] = 0;
  }
  return cv.sprite(false);
}
