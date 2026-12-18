/**
 * Small image helpers for the zoom gate scripts (no dependencies, Node >= 18): PNG decode / encode, luma, Gaussian
 * blur, difference-of-Gaussians band energies in CSS-px units, bilinear sampling, crops, contact sheets, and the
 * edge-profile (10-90 %) measurement. Pure functions of their arguments; nothing here touches the browser.
 */
import { inflateSync, deflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

// ------------------------------------------------------------------------------------------------ PNG
export function decodePng(bufOrPath) {
  const b = typeof bufOrPath === 'string' ? readFileSync(bufOrPath) : bufOrPath;
  let p = 8;
  let w = 0, h = 0, bd = 8, ct = 6, il = 0;
  const idat = [];
  let plte = null;
  while (p < b.length) {
    const len = b.readUInt32BE(p);
    const type = b.toString('ascii', p + 4, p + 8);
    const d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bd = d[8]; ct = d[9]; il = d[12]; }
    else if (type === 'PLTE') plte = d;
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (bd !== 8 || il !== 0) throw new Error(`unsupported PNG bd=${bd} il=${il}`);
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const out = new Uint8Array(w * h * ch);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[dst + x - ch] : 0;
      const up = y > 0 ? out[dst - stride + x] : 0;
      const c = x >= ch && y > 0 ? out[dst - stride + x - ch] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) {
        const pp = a + up - c;
        const pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      out[dst + x] = v & 255;
    }
  }
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    if (ct === 6) { rgba[i * 4] = out[i * 4]; rgba[i * 4 + 1] = out[i * 4 + 1]; rgba[i * 4 + 2] = out[i * 4 + 2]; rgba[i * 4 + 3] = out[i * 4 + 3]; }
    else if (ct === 2) { rgba[i * 4] = out[i * 3]; rgba[i * 4 + 1] = out[i * 3 + 1]; rgba[i * 4 + 2] = out[i * 3 + 2]; rgba[i * 4 + 3] = 255; }
    else if (ct === 0) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = out[i]; rgba[i * 4 + 3] = 255; }
    else if (ct === 4) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = out[i * 2]; rgba[i * 4 + 3] = out[i * 2 + 1]; }
    else if (ct === 3) { const k = out[i] * 3; rgba[i * 4] = plte[k]; rgba[i * 4 + 1] = plte[k + 1]; rgba[i * 4 + 2] = plte[k + 2]; rgba[i * 4 + 3] = 255; }
  }
  return { w, h, data: rgba };
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
export function encodePng(w, h, rgba) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
export function savePng(path, img) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, encodePng(img.w, img.h, img.data));
  return path;
}

// ------------------------------------------------------------------------------------------------ planes
/** Rec.709 luma of the sRGB-coded values (0..255). */
export function luma(img) {
  const L = new Float32Array(img.w * img.h);
  for (let i = 0; i < L.length; i++) L[i] = 0.2126 * img.data[i * 4] + 0.7152 * img.data[i * 4 + 1] + 0.0722 * img.data[i * 4 + 2];
  return L;
}
export function channel(img, c) {
  const L = new Float32Array(img.w * img.h);
  for (let i = 0; i < L.length; i++) L[i] = img.data[i * 4 + c];
  return L;
}
function kernel(sigma) {
  const r = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float32Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  return k;
}
/** Separable Gaussian blur with edge clamping. */
export function gauss(src, w, h, sigma) {
  if (sigma <= 0.01) return Float32Array.from(src);
  const k = kernel(sigma);
  const r = (k.length - 1) >> 1;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) { const xx = Math.min(w - 1, Math.max(0, x + i)); s += src[y * w + xx] * k[i + r]; }
      tmp[y * w + x] = s;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) { const yy = Math.min(h - 1, Math.max(0, y + i)); s += tmp[yy * w + x] * k[i + r]; }
      out[y * w + x] = s;
    }
  }
  return out;
}

/**
 * Band energies of a luma plane in CSS-px units: DoG bands sigma [0.5,1], [1,2], [2,4], [4,8], [8,16] CSS px (sigma
 * scaled by dpr, so a picture rendered for dpr 2 is measured at the same CSS scale as one for dpr 1). `win` is the
 * measured window {x0,y0,x1,y1} in image px (the blur runs on the whole plane first). E_fine = hypot(b0, b1): the RMS
 * of the 0.5-2 CSS px band (design gate G3).
 */
export const BANDS = [[0.5, 1], [1, 2], [2, 4], [4, 8], [8, 16]];
export function bandEnergies(L, w, h, dpr, win) {
  const x0 = win?.x0 ?? 0, y0 = win?.y0 ?? 0, x1 = win?.x1 ?? w, y1 = win?.y1 ?? h;
  const sig = [0.5, 1, 2, 4, 8, 16].map((s) => s * dpr);
  const G = sig.map((s) => gauss(L, w, h, s));
  const e = [];
  for (let b = 0; b < 5; b++) {
    let s = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const d = G[b][y * w + x] - G[b + 1][y * w + x]; s += d * d; n++; }
    e.push(Math.sqrt(s / Math.max(1, n)));
  }
  let m = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { m += L[y * w + x]; n++; }
  m /= Math.max(1, n);
  let v = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const d = L[y * w + x] - m; v += d * d; }
  return { bands: e, eFine: Math.hypot(e[0], e[1]), std: Math.sqrt(v / Math.max(1, n)), mean: m };
}
export function meanRgb(img, win) {
  const x0 = win?.x0 ?? 0, y0 = win?.y0 ?? 0, x1 = win?.x1 ?? img.w, y1 = win?.y1 ?? img.h;
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * img.w + x) * 4; r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++; }
  return [r / n, g / n, b / n];
}
/** Bilinear sample of a Float32 plane. */
export function bil(P, w, h, x, y) {
  x = Math.min(w - 1.001, Math.max(0, x)); y = Math.min(h - 1.001, Math.max(0, y));
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const i = yi * w + xi;
  return (P[i] * (1 - fx) + P[i + 1] * fx) * (1 - fy) + (P[i + w] * (1 - fx) + P[i + w + 1] * fx) * fy;
}
/** Crop of an RGBA image (outside pixels are opaque magenta). */
export function crop(img, x, y, w, h) {
  const out = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const sx = x + i, sy = y + j;
    const o = (j * w + i) * 4;
    if (sx < 0 || sy < 0 || sx >= img.w || sy >= img.h) { out[o] = 255; out[o + 2] = 255; out[o + 3] = 255; continue; }
    const s = (sy * img.w + sx) * 4;
    out[o] = img.data[s]; out[o + 1] = img.data[s + 1]; out[o + 2] = img.data[s + 2]; out[o + 3] = img.data[s + 3];
  }
  return { w, h, data: out };
}
/** Nearest-neighbour or bilinear resize of RGBA. */
export function resize(img, nw, nh, smooth = true) {
  const out = new Uint8Array(nw * nh * 4);
  const planes = [0, 1, 2].map((c) => channel(img, c));
  for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) {
    const sx = ((i + 0.5) * img.w) / nw - 0.5, sy = ((j + 0.5) * img.h) / nh - 0.5;
    const o = (j * nw + i) * 4;
    for (let c = 0; c < 3; c++) out[o + c] = smooth ? Math.round(bil(planes[c], img.w, img.h, sx, sy)) : img.data[(Math.min(img.h - 1, Math.max(0, Math.round(sy))) * img.w + Math.min(img.w - 1, Math.max(0, Math.round(sx)))) * 4 + c];
    out[o + 3] = 255;
  }
  return { w: nw, h: nh, data: out };
}
/** Contact sheet: cells in a grid, each scaled to fit (cw x ch). Labels go in the file name (no font here). */
export function sheet(imgs, cols, cw, ch, gap = 4) {
  const rows = Math.ceil(imgs.length / cols);
  const W = cols * cw + (cols + 1) * gap, H = rows * ch + (rows + 1) * gap;
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { out[i * 4] = 40; out[i * 4 + 1] = 40; out[i * 4 + 2] = 40; out[i * 4 + 3] = 255; }
  imgs.forEach((im, k) => {
    if (!im) return;
    const col = k % cols, row = Math.floor(k / cols);
    const s = Math.min(cw / im.w, ch / im.h);
    const nw = Math.max(1, Math.round(im.w * s)), nh = Math.max(1, Math.round(im.h * s));
    const r = resize(im, nw, nh, s < 1);
    const ox = gap + col * (cw + gap), oy = gap + row * (ch + gap);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const o = ((oy + y) * W + ox + x) * 4, sI = (y * nw + x) * 4; out[o] = r.data[sI]; out[o + 1] = r.data[sI + 1]; out[o + 2] = r.data[sI + 2]; out[o + 3] = 255; }
  });
  return { w: W, h: H, data: out };
}

// ------------------------------------------------------------------------------------------------ comparison
/** |a - b| statistics over an RGB window of two RGBA images (same orientation). */
export function diffStats(a, ax, ay, b, bx, by, w, h) {
  let sum = 0, max = 0, n = 0, over2 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ia = ((ay + y) * a.w + ax + x) * 4, ib = ((by + y) * b.w + bx + x) * 4;
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(a.data[ia + c] - b.data[ib + c]);
      sum += d; if (d > max) max = d; if (d > 2) over2++; n++;
    }
  }
  return { mean: sum / Math.max(1, n), max, over2, n };
}

// ------------------------------------------------------------------------------------------------ edge profile
/**
 * 10-90 % width of a straight edge, from an RGBA crop whose centre is a point on the edge's outline.
 * k = device px per canvas px (the zoom x dpr); edge = { d: unit tangent, n: unit outward normal, len } in canvas px;
 * o = { ch (0..2), tc (canvas px along n of the expected 50 % crossing), inR, outR (plateau ranges along n),
 * search, win }. Lines parallel to the edge are registered on their 50 % crossing and averaged, so a ragged cut does
 * not widen the measured width. Returns widths in canvas px and device px, and the roughness of the crossings.
 */
export function edgeProfile(img, k, edge, o) {
  const P = channel(img, o.ch);
  const cx = img.w / 2, cy = img.h / 2;
  const tMin = Math.min(o.inR[0], o.tc - o.win - 1), tMax = Math.max(o.outR[1], o.tc + o.win + 1);
  const step = 0.25 / Math.max(1, k);
  const nT = Math.round((tMax - tMin) / step) + 1;
  const lines = [];
  const ds = 1 / Math.max(1, k);
  for (let s = -edge.len * 0.45; s <= edge.len * 0.45; s += ds) {
    const prof = new Float32Array(nT); let ok = true;
    for (let i = 0; i < nT; i++) {
      const t = tMin + i * step;
      const x = cx + (s * edge.d[0] + t * edge.n[0]) * k, y = cy + (s * edge.d[1] + t * edge.n[1]) * k;
      if (x < 1 || y < 1 || x > img.w - 2 || y > img.h - 2) { ok = false; break; }
      prof[i] = bil(P, img.w, img.h, x, y);
    }
    if (ok) lines.push({ s, prof });
  }
  if (lines.length < 6) return { lines: lines.length, note: 'crop too small' };
  const idx = (t) => Math.round((t - tMin) / step);
  const avg = new Float32Array(nT); for (const l of lines) for (let i = 0; i < nT; i++) avg[i] += l.prof[i] / lines.length;
  const meanR = (a, r) => { let s = 0, n = 0; for (let i = idx(r[0]); i <= idx(r[1]); i++) { s += a[i]; n++; } return s / n; };
  const Pin = meanR(avg, o.inR), Pout = meanR(avg, o.outR), mid = (Pin + Pout) / 2;
  const regStep = step, nR = Math.round((2 * o.win) / regStep) + 1;
  const regAvg = new Float32Array(nR); let nReg = 0; const crossings = [];
  for (const l of lines) {
    let t50 = null;
    for (let i = idx(o.tc - o.search); i < idx(o.tc + o.search); i++) {
      const a = l.prof[i], b = l.prof[i + 1];
      if ((a - mid) * (b - mid) <= 0 && a !== b) { t50 = tMin + (i + (mid - a) / (b - a)) * step; break; }
    }
    if (t50 == null) continue;
    crossings.push([l.s, t50]);
    for (let j = 0; j < nR; j++) {
      const f = (t50 - o.win + j * regStep - tMin) / step; const i0 = Math.max(0, Math.min(nT - 2, Math.floor(f))); const fr = f - i0;
      regAvg[j] += l.prof[i0] * (1 - fr) + l.prof[i0 + 1] * fr;
    }
    nReg++;
  }
  if (nReg < 6) return { lines: nReg, note: 'no crossings' };
  for (let j = 0; j < nR; j++) regAvg[j] /= nReg;
  const cross = (v) => { for (let j = 0; j < nR - 1; j++) { const a = regAvg[j] - v, b = regAvg[j + 1] - v; if (a * b <= 0 && regAvg[j] !== regAvg[j + 1]) return -o.win + (j + (v - regAvg[j]) / (regAvg[j + 1] - regAvg[j])) * regStep; } return null; };
  const t10 = cross(Pin + (Pout - Pin) * 0.1), t90 = cross(Pin + (Pout - Pin) * 0.9);
  const n = crossings.length; const mx = crossings.reduce((a, c) => a + c[0], 0) / n, my = crossings.reduce((a, c) => a + c[1], 0) / n;
  let sxx = 0, sxy = 0; for (const [x, y] of crossings) { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); }
  const slope = sxy / Math.max(1e-9, sxx); let r2 = 0; for (const [x, y] of crossings) r2 += (y - my - slope * (x - mx)) ** 2;
  return {
    lines: nReg, delta: +(Pout - Pin).toFixed(1),
    w1090Canvas: t10 != null && t90 != null ? +Math.abs(t90 - t10).toFixed(3) : null,
    w1090Device: t10 != null && t90 != null ? +(Math.abs(t90 - t10) * k).toFixed(2) : null,
    roughCanvas: +Math.sqrt(r2 / n).toFixed(3),
  };
}

/** |a - b| per pixel as a grey RGBA image, amplified by `gain` (for the diff crops written next to the gate numbers). */
export function diffImage(a, b, gain = 16) {
  const w = Math.min(a.w, b.w), h = Math.min(a.h, b.h);
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ia = (y * a.w + x) * 4, ib = (y * b.w + x) * 4, o = (y * w + x) * 4;
    const d = Math.max(Math.abs(a.data[ia] - b.data[ib]), Math.abs(a.data[ia + 1] - b.data[ib + 1]), Math.abs(a.data[ia + 2] - b.data[ib + 2]));
    out[o] = out[o + 1] = out[o + 2] = Math.min(255, d * gain);
    out[o + 3] = 255;
  }
  return { w, h, data: out };
}
/**
 * E_fine of design gate G3 on a luma plane: the RMS of the difference-of-Gaussians band sigma 0.5-2 CSS px (sigma x dpr
 * device px), over the window {x0,y0,x1,y1}. Same number as bandEnergies(...).eFine, three blurs instead of six.
 */
export function eFine(L, w, h, dpr, win) {
  const g0 = gauss(L, w, h, 0.5 * dpr), g1 = gauss(L, w, h, 1 * dpr), g2 = gauss(L, w, h, 2 * dpr);
  let s0 = 0, s1 = 0, n = 0, m = 0;
  for (let y = win.y0; y < win.y1; y++) for (let x = win.x0; x < win.x1; x++) {
    const i = y * w + x;
    const d0 = g0[i] - g1[i], d1 = g1[i] - g2[i];
    s0 += d0 * d0; s1 += d1 * d1; m += L[i]; n++;
  }
  return { eFine: Math.sqrt((s0 + s1) / Math.max(1, n)), mean: m / Math.max(1, n), n };
}
/**
 * Horizontal registration: the shift t (device px, searched around `expect` in 0.01 steps) that minimises the SSD between B(x)
 * and A(x - t) (bilinear). A pan of 3 device px must give t = 3.00 (design gate G13).
 */
export function registerShift(A, B, W, H, expect, span = 0.12) {
  let best = null;
  for (let t = expect - span; t <= expect + span + 1e-9; t += 0.01) {
    let s = 0;
    for (let y = 8; y < H - 8; y += 2) for (let x = 12; x < W - 12; x++) { const d = B[y * W + x] - bil(A, W, H, x - t, y); s += d * d; }
    if (!best || s < best.s) best = { t, s };
  }
  return best.t;
}

/** Sub-pixel x of the vertical step edge of the row-averaged luma profile (50 % crossing), plateaus taken `gap` px off the guess. */
export function stepEdgeX(L, W, H, guess, gap = 5) {
  const col = new Float64Array(W);
  for (let x = 0; x < W; x++) { let s = 0; for (let y = 0; y < H; y++) s += L[y * W + x]; col[x] = s / H; }
  const g = Math.round(guess);
  const lo = (col[g - gap] + col[g - gap - 1] + col[g - gap - 2]) / 3, hi = (col[g + gap] + col[g + gap + 1] + col[g + gap + 2]) / 3;
  const mid = (lo + hi) / 2;
  for (let x = g - gap; x < g + gap; x++) {
    if ((col[x] - mid) * (col[x + 1] - mid) <= 0 && col[x] !== col[x + 1]) return x + 0.5 + (mid - col[x]) / (col[x + 1] - col[x]);
  }
  return null;
}