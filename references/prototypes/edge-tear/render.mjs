/**
 * node render.mjs <out dir> [photo.gray photoWidth x0 y0 w h lines.json]
 * strip.png: real photo, today, prototype at one scale and one coarse path. heart.png: a whole piece, today | prototype.
 * The photo is not kept here: pass a raw 8-bit grey dump and the traced lines. Without them only heart.png is made.
 */
import { readFileSync } from 'node:fs';
import { hairs, noise2, PAPERS, ringOf, ringPath, rng32, tear } from './tear.mjs';
import { smooth, traceBand, twoLines } from './measure.mjs';
import { Img, largest, mask } from './raster.mjs';
import { today } from './today.mjs';

const out = process.argv[2];
const paper = PAPERS.cardstock;

/** Paint a piece from its two polygons (mm). Without `front`, bandOf(x, y) says where today's shader shows core. */
function paint({ W, H, K, ox, oy, bg, skin, core, front, back, hair, bandOf }) {
  const w = Math.round(W * K), h = Math.round(H * K), im = new Img(w, h);
  const mb = largest(mask(w, h, back, K, ox, oy), w), mf = front ? largest(mask(w, h, front, K, ox, oy), w) : null;
  const inside = (i) => mb[i] || (mf && mf[i]);
  const sh = Math.round(0.25 * K);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, X = ox + x / K, Y = oy + y / K;
      const t = 0.5 * noise2(X / 0.09, Y / 0.09, 9) + 0.5 * noise2(X / 0.3, Y / 0.3, 8);
      let c;
      if (inside(i)) c = ((mf ? mf[i] : !bandOf(X, Y)) ? skin : core).map((v) => v * (1 + 0.07 * t));
      else {
        const lit = y < sh || x < sh || !inside((y - sh) * w + x - sh) ? 1 : 0.62; // shadow on the sheet below
        c = bg.map((v) => v * lit * (1 + 0.07 * t));
      }
      im.d.set(c, i * 3);
    }
  for (const f of hair) {
    const n = Math.max(3, Math.ceil(f.l * K)), cov = 0.75 * Math.min(1, f.w * K);
    let x = f.x, y = f.y, a = Math.atan2(f.hy, f.hx);
    for (let k = 0; k < n; k++) {
      const px = Math.floor((x - ox) * K), py = Math.floor((y - oy) * K);
      if (px >= 0 && py >= 0 && px < w && py < h) im.mix(py * w + px, core, cov * (1 - (0.5 * k) / n));
      a += (f.curl * 1.4) / n;
      x += (Math.cos(a) * f.l) / n;
      y += (Math.sin(a) * f.l) / n;
    }
  }
  return im;
}

/** Today's band: a transcription of the width rule in the shader's cutEdge (value noise in place of its noise texture). */
function shaderBand(ring, coreMm) {
  const cells = new Map(), key = (x, y) => Math.floor(x) * 4096 + Math.floor(y);
  for (const p of ring) {
    const k = key(p[0], p[1]);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(p);
  }
  const n1 = (x, y, s) => 0.5 + 0.5 * noise2(x, y, s);
  return (x, y) => {
    let e = 9;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const p of cells.get(key(x + i, y + j)) ?? []) e = Math.min(e, (p[0] - x) ** 2 + (p[1] - y) ** 2);
    const nT = 0.68 * n1(x / 2.4, y / 2.4, 1) + 0.32 * n1(x / 0.9, y / 0.9, 2);
    const t = Math.max(0, Math.min(1, (n1(x / 11, y / 11, 3) - 0.12) / 0.38));
    const bw = coreMm * (0.12 + 1.3 * nT * nT) * (0.25 + 0.75 * t * t * (3 - 2 * t));
    const jit = (n1(x / 0.26, y / 0.26, 4) - 0.5 + (n1(x / 0.9, y / 0.9, 5) - 0.5) * 0.6) * 0.45 * coreMm * (0.5 + nT);
    return Math.sqrt(e) + jit < bw;
  };
}
/** Hairs on one outline only, for today's picture (same generator as the prototype, so hairs are not the difference). */
function outlineHairs(ring) {
  const p = ringPath(ring), zero = new Float64Array(Math.round(p.L / 0.05));
  return hairs(p, zero, zero, 0.05, paper, 0.3, rng32(7)).filter((f) => f.side > 0);
}

if (process.argv[3]) {
  const [file, pw, x0, y0, W0, H0] = [process.argv[3], ...process.argv.slice(4, 9).map(Number)];
  const PX = 10; // px per mm: assumed, the photo has no ruler
  const g = readFileSync(file), photo = new Img(W0, H0);
  for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) photo.d.fill(g[(y + y0) * pw + x + x0] / 255, (y * W0 + x) * 3, (y * W0 + x) * 3 + 3);
  const L = JSON.parse(readFileSync(process.argv[9], 'utf8')).A2, len = W0 / PX;
  // both models get the photo's coarse path; everything finer than about 5 mm is their own
  const c = smooth(L.top.map((t, i) => (t + L.bot[i]) / 2), 25).map((v) => (v - y0) / PX);
  const yAt = (x) => c[Math.max(0, Math.min(c.length - 1, Math.round(x * PX)))];
  const plan = Array.from({ length: Math.floor(len) + 1 }, (_, i) => [i, yAt(i)]);
  const rail = [[-10, yAt(0)], ...plan, [len + 10, yAt(len)], [len + 10, 45], [-10, 45]];
  const view = { W: len, H: H0 / PX, K: PX * 4, ox: 0, oy: 0, bg: [0.1, 0.1, 0.103], skin: [0.115, 0.115, 0.118], core: [0.86, 0.86, 0.85] };
  const td = today(rail, { seed: 4, ladder: 0.75 });
  const a = paint({ ...view, back: td.ring, bandOf: shaderBand(td.ring, td.meta.coreWidthMm), hair: outlineHairs(td.ring) }).down(4);
  const path = { L: len, closed: false, at: (s) => ({ x: s, y: yAt(s), tx: 1, ty: 0, nx: 0, ny: -1 }) };
  const t = tear(path, { seed: Number(process.env.SEED ?? 3), grain: 0.3, errMm: 0.4, showBand: 1 });
  const poly = (l) => [...ringOf(path, l, t.ds), [len, 45], [0, 45]];
  const b = paint({ ...view, back: poly(t.back), front: poly(t.front), hair: t.hairs }).down(4);
  const all = new Img(W0 * 2, H0 * 6 + 20, [1, 1, 1]);
  [photo, a, b].forEach((im, i) => all.put(im.up(2), 0, i * (H0 * 2 + 10)));
  all.save(out + '/strip.png');
  // trace all three pictures in the same way: hairs and blur then count equally
  const trace = (im) => { const g = new Uint8Array(im.w * im.h).map((_, i) => Math.min(255, im.d[i * 3] * 255)), q = traceBand(g, im.w, im.h, L.top.map((t, i) => (t + L.bot[i]) / 2 - y0)); return twoLines(q.top.map((v) => -v / PX), q.bot.map((v) => -v / PX)); };
  console.log('photo    ', JSON.stringify(trace(photo)));
  console.log('prototype', JSON.stringify(trace(b)));
  console.log('today    ', JSON.stringify(trace(a)));
  console.log('today: core setting', td.meta.coreWidthMm.toFixed(2), 'mm, tornCut', td.ms.toFixed(1), 'ms (first call)');
}

// a whole piece
const heart = Array.from({ length: 300 }, (_, i) => {
  const t = (i / 300) * 2 * Math.PI;
  return [25.6 * Math.sin(t) ** 3, -1.6 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))];
});
const v = { W: 64, H: 58, K: 30, ox: -32, oy: -26, bg: [0.33, 0.42, 0.36], skin: [0.68, 0.11, 0.12], core: [0.95, 0.93, 0.9] };
const td = today(heart, { seed: 4, ladder: 0.5 }), hp = ringPath(heart, 1.6);
const t = tear(hp, { seed: 11, grain: 0.3, errMm: 1.1, showBand: 0.75 });
const h1 = paint({ ...v, back: td.ring, bandOf: shaderBand(td.ring, td.meta.coreWidthMm), hair: outlineHairs(td.ring) }).down(3);
const h2 = paint({ ...v, back: ringOf(hp, t.back, t.ds), front: ringOf(hp, t.front, t.ds), hair: t.hairs }).down(3);
const both = new Img(h1.w * 2 + 10, h1.h, [1, 1, 1]);
both.put(h1, 0, 0);
both.put(h2, h1.w + 10, 0);
both.save(out + '/heart.png');
