/** Tiny RGB raster with area sampling and a PNG writer. No dependencies. */
import { crc32, deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

export class Img {
  constructor(w, h, c = [0, 0, 0]) {
    this.w = w;
    this.h = h;
    this.d = new Float32Array(w * h * 3);
    for (let i = 0; i < w * h; i++) this.d.set(c, i * 3);
  }
  mix(i, c, a = 1) {
    for (let k = 0; k < 3; k++) this.d[i * 3 + k] += (c[k] - this.d[i * 3 + k]) * a;
  }
  /** Average blocks of f x f pixels. */
  down(f) {
    const o = new Img(Math.floor(this.w / f), Math.floor(this.h / f));
    for (let y = 0; y < o.h; y++)
      for (let x = 0; x < o.w; x++)
        for (let k = 0; k < 3; k++) {
          let s = 0;
          for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += this.d[((y * f + j) * this.w + x * f + i) * 3 + k];
          o.d[(y * o.w + x) * 3 + k] = s / f / f;
        }
    return o;
  }
  /** Repeat pixels f times. */
  up(f) {
    const o = new Img(this.w * f, this.h * f);
    for (let y = 0; y < o.h; y++)
      for (let x = 0; x < o.w; x++) for (let k = 0; k < 3; k++) o.d[(y * o.w + x) * 3 + k] = this.d[(Math.floor(y / f) * this.w + Math.floor(x / f)) * 3 + k];
    return o;
  }
  put(im, x0, y0) {
    for (let y = 0; y < im.h; y++)
      for (let x = 0; x < im.w; x++) {
        if (x + x0 >= this.w || y + y0 >= this.h) continue;
        const a = (y * im.w + x) * 3;
        this.d.set(im.d.subarray(a, a + 3), ((y + y0) * this.w + x + x0) * 3);
      }
  }
  save(file) {
    const row = this.w * 3 + 1;
    const raw = Buffer.alloc(this.h * row);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w * 3; x++) raw[y * row + 1 + x] = Math.max(0, Math.min(255, Math.round(this.d[y * this.w * 3 + x] * 255)));
    const chunk = (type, b) => {
      const o = Buffer.alloc(12 + b.length);
      o.writeUInt32BE(b.length, 0);
      o.write(type, 4, 'latin1');
      b.copy(o, 8);
      o.writeUInt32BE(crc32(o.subarray(4, 8 + b.length)) >>> 0, 8 + b.length);
      return o;
    };
    const hd = Buffer.alloc(13);
    hd.writeUInt32BE(this.w, 0);
    hd.writeUInt32BE(this.h, 4);
    hd[8] = 8;
    hd[9] = 2;
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    writeFileSync(file, Buffer.concat([sig, chunk('IHDR', hd), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  }
}

/** Mask of the parts wound the same way as the whole polygon, so inverted loops drop out (binary; supersample for smooth edges). pts in mm, K px per mm, origin ox, oy in mm. */
export function mask(w, h, pts, K, ox, oy) {
  const rows = Array.from({ length: h }, () => []);
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    const y0 = (ay - oy) * K - 0.5, y1 = (by - oy) * K - 0.5;
    if (y0 === y1) continue;
    const hi = Math.max(y0, y1);
    for (let y = Math.max(0, Math.ceil(Math.min(y0, y1))); y < h && y < hi; y++) rows[y].push([(ax + ((bx - ax) * (y - y0)) / (y1 - y0) - ox) * K, y1 > y0 ? 1 : -1]);
  }
  let area = 0;
  pts.forEach(([ax, ay], i) => { const [bx, by] = pts[(i + 1) % pts.length]; area += ax * by - bx * ay; });
  const sg = area > 0 ? -1 : 1;
  const m = new Uint8Array(w * h);
  const cx = (v) => Math.max(0, Math.min(w, Math.round(v)));
  rows.forEach((r, y) => {
    r.sort((a, b) => a[0] - b[0]);
    let wind = 0;
    for (let i = 0; i < r.length - 1; i++) {
      wind += r[i][1];
      if (wind * sg > 0) m.fill(1, y * w + cx(r[i][0]), y * w + cx(r[i + 1][0]));
    }
  });
  return m;
}

/** Keep only the largest connected part of a mask (crumbs left by crossing lines at a sharp tip go). */
export function largest(m, w) {
  const id = new Int32Array(m.length), st = [];
  let n = 0, bi = 0, bn = 0;
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || id[i]) continue;
    let c = 0;
    st.push(i);
    id[i] = ++n;
    while (st.length) {
      const k = st.pop();
      c++;
      for (const j of [k - 1, k + 1, k - w, k + w]) if (j >= 0 && j < m.length && m[j] && !id[j]) { id[j] = n; st.push(j); }
    }
    if (c > bn) { bn = c; bi = n; }
  }
  return m.map((v, i) => (id[i] === bi ? v : 0));
}
