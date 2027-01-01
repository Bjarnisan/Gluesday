/**
 * Small, dependency-free 2D geometry kit for lettering and paper shapes (canvas-free so it runs
 * in node unit tests and workers):
 *  - exact-area anti-aliased polygon rasterizer (nonzero winding, clamps |winding| to 1, so the
 *    union of equally-oriented polygons is just "rasterize them all")
 *  - marching-squares contour tracer (mask -> rings) + Ramer-Douglas-Peucker simplification
 *  - exact Euclidean distance transform morphology (dilate / erode / round)
 *  - ring helpers (area, orientation normalisation for even-odd sets, transforms, clipping)
 *
 * Coordinates are y-down (screen). A positive signedArea() means clockwise on screen.
 */
import type { Raster, Ring } from '../build/types';
import type { Vec2 } from '../model/types';

export type { Ring };

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

// ---------------------------------------------------------------------------------------------
// Basic ring helpers
// ---------------------------------------------------------------------------------------------

export function signedArea(r: Ring): number {
  let a = 0;
  for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}

export function boundsOf(rings: Ring[]): Rect {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  return { x0, y0, x1, y1 };
}

export function unionRect(a: Rect, b: Rect): Rect {
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}

/** 2D affine matrix [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f (canvas order). */
export type Mat = [number, number, number, number, number, number];

export const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];

export function matMul(m: Mat, n: Mat): Mat {
  // m * n (apply n first, then m)
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function matTranslate(x: number, y: number): Mat {
  return [1, 0, 0, 1, x, y];
}
export function matScale(sx: number, sy = sx): Mat {
  return [sx, 0, 0, sy, 0, 0];
}
export function matRotate(a: number): Mat {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, s, -s, c, 0, 0];
}
/** Translate(tx,ty) * Rotate(rot about (cx,cy)) * Scale(s about (cx,cy)). */
export function matTRS(tx: number, ty: number, rot: number, s: number, cx = 0, cy = 0): Mat {
  return matMul(matTranslate(tx + cx, ty + cy), matMul(matRotate(rot), matMul(matScale(s), matTranslate(-cx, -cy))));
}

export function applyMat(m: Mat, p: Vec2): Vec2 {
  return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
}

export function mapRings(rings: Ring[], m: Mat): Ring[] {
  return rings.map((r) => r.map((p) => applyMat(m, p)));
}

export function translateRings(rings: Ring[], dx: number, dy: number): Ring[] {
  return rings.map((r) => r.map(([x, y]) => [x + dx, y + dy] as Vec2));
}

export function reverseRing(r: Ring): Ring {
  return r.slice().reverse();
}

/** Orient a ring clockwise on screen (positive signedArea). */
export function orientCW(r: Ring): Ring {
  return signedArea(r) < 0 ? reverseRing(r) : r;
}

export function pointInRing(p: Vec2, r: Ring): boolean {
  let inside = false;
  const [x, y] = p;
  for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Even-odd point test against a ring set. */
export function pointInRings(p: Vec2, rings: Ring[]): boolean {
  let inside = false;
  for (const r of rings) if (pointInRing(p, r)) inside = !inside;
  return inside;
}

/**
 * Re-orients a non-overlapping even-odd ring set so nonzero filling gives the same result:
 * rings at even nesting depth clockwise, odd depth (holes) counter-clockwise.
 */
export function normalizeEvenOdd(rings: Ring[]): Ring[] {
  return rings.map((r, i) => {
    // a point guaranteed inside-ish: midpoint of the first edge nudged towards the interior is
    // unreliable; use a vertex (rings don't overlap, so a vertex is not inside-and-on another ring)
    const probe = r[0];
    let depth = 0;
    for (let k = 0; k < rings.length; k++) if (k !== i && pointInRing(probe, rings[k])) depth++;
    const cw = signedArea(r) > 0;
    const wantCW = depth % 2 === 0;
    return cw === wantCW ? r : reverseRing(r);
  });
}

export function polygonCentroid(r: Ring): Vec2 {
  let a = 0,
    cx = 0,
    cy = 0;
  for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    a += f;
    cx += (r[j][0] + r[i][0]) * f;
    cy += (r[j][1] + r[i][1]) * f;
  }
  if (Math.abs(a) < 1e-12) {
    const b = boundsOf([r]);
    return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

// ---------------------------------------------------------------------------------------------
// Primitive polygons
// ---------------------------------------------------------------------------------------------

export function circleRing(cx: number, cy: number, r: number, n = 0): Ring {
  const segs = n || Math.max(12, Math.min(160, Math.ceil(Math.PI * 2 * Math.sqrt(Math.max(r, 0.5) * 4))));
  const out: Ring = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

export function ellipseRing(cx: number, cy: number, rx: number, ry: number, n = 0, rot = 0): Ring {
  const segs = n || Math.max(16, Math.min(200, Math.ceil(Math.PI * 2 * Math.sqrt(Math.max(rx, ry, 0.5) * 4))));
  const out: Ring = [];
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    out.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return out;
}

export function rectRing(x0: number, y0: number, x1: number, y1: number): Ring {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

/** Rectangle around segment a-b with half width hw, extended by ext0/ext1 beyond the ends. */
export function segmentQuad(a: Vec2, b: Vec2, hw0: number, hw1 = hw0, ext0 = 0, ext1 = 0): Ring {
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1e-9;
  dx /= len;
  dy /= len;
  const nx = -dy;
  const ny = dx;
  const ax = a[0] - dx * ext0;
  const ay = a[1] - dy * ext0;
  const bx = b[0] + dx * ext1;
  const by = b[1] + dy * ext1;
  return orientCW([
    [ax + nx * hw0, ay + ny * hw0],
    [bx + nx * hw1, by + ny * hw1],
    [bx - nx * hw1, by - ny * hw1],
    [ax - nx * hw0, ay - ny * hw0],
  ]);
}

/** Sutherland-Hodgman clip of a polygon to the half plane a*x + b*y + c >= 0. */
export function clipHalfPlane(poly: Ring, a: number, b: number, c: number): Ring {
  const out: Ring = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % n];
    const fp = a * p[0] + b * p[1] + c;
    const fq = a * q[0] + b * q[1] + c;
    if (fp >= 0) out.push(p);
    if (fp >= 0 !== fq >= 0) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

export function lineIntersection(p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 | null {
  const den = d[0] * e[1] - d[1] * e[0];
  if (Math.abs(den) < 1e-12) return null;
  const t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den;
  return [p[0] + d[0] * t, p[1] + d[1] * t];
}

// ---------------------------------------------------------------------------------------------
// Rasterizer (exact area coverage, after font-rs by Raph Levien)
// ---------------------------------------------------------------------------------------------

/**
 * Rasterizes rings (nonzero winding with |w| clamped to 1) into a width x height coverage mask.
 * Ring coordinates are in mask px, offset by (-ox, -oy). Geometry outside the mask is clipped.
 */
export function rasterizeRings(rings: Ring[], width: number, height: number, ox = 0, oy = 0): Raster {
  const w = Math.max(1, Math.ceil(width));
  const h = Math.max(1, Math.ceil(height));
  const acc = new Float32Array(w * h + 4);
  const maxX = w - 1e-4;
  for (const r of rings) {
    const n = r.length;
    if (n < 3) continue;
    for (let i = 0; i < n; i++) {
      const p = r[i];
      const q = r[(i + 1) % n];
      drawLine(acc, w, h, Math.min(maxX, Math.max(0, p[0] - ox)), p[1] - oy, Math.min(maxX, Math.max(0, q[0] - ox)), q[1] - oy);
    }
  }
  const data = new Uint8Array(w * h);
  let s = 0, now = 0;
  for (let i = 0; i < w * h; i++) {
    // (most of it is as the point before: no side goes through there)
    if (acc[i] !== 0) {
      s += acc[i];
      const v = Math.abs(s);
      now = v >= 1 ? 255 : Math.round(v * 255);
    }
    data[i] = now;
  }
  return { width: w, height: h, data };
}

function drawLine(a: Float32Array, w: number, h: number, x0: number, y0: number, x1: number, y1: number): void {
  if (y0 === y1) return;
  let dir = 1;
  if (y0 > y1) {
    dir = -1;
    let t = x0;
    x0 = x1;
    x1 = t;
    t = y0;
    y0 = y1;
    y1 = t;
  }
  const dxdy = (x1 - x0) / (y1 - y0);
  let x = x0;
  if (y0 < 0) {
    x -= y0 * dxdy;
  }
  const yStart = Math.max(0, Math.floor(y0));
  const yEnd = Math.min(h, Math.ceil(y1));
  for (let y = yStart; y < yEnd; y++) {
    const ls = y * w;
    const dy = Math.min(y + 1, y1) - Math.max(y, y0);
    const xnext = x + dxdy * dy;
    const d = dy * dir;
    let xa = x;
    let xb = xnext;
    if (xa > xb) {
      const t = xa;
      xa = xb;
      xb = t;
    }
    const x0f = Math.floor(xa);
    const x0i = x0f | 0;
    const x1c = Math.ceil(xb);
    const x1i = x1c | 0;
    if (x1i <= x0i + 1) {
      const xmf = 0.5 * (x + xnext) - x0f;
      a[ls + x0i] += d - d * xmf;
      a[ls + x0i + 1] += d * xmf;
    } else {
      const s = 1 / (xb - xa);
      const fx0 = xa - x0f;
      const a0 = 0.5 * s * (1 - fx0) * (1 - fx0);
      const fx1 = xb - x1c + 1;
      const am = 0.5 * s * fx1 * fx1;
      a[ls + x0i] += d * a0;
      if (x1i === x0i + 2) {
        a[ls + x0i + 1] += d * (1 - a0 - am);
      } else {
        const a1 = s * (1.5 - fx0);
        a[ls + x0i + 1] += d * (a1 - a0);
        for (let xi = x0i + 2; xi < x1i - 1; xi++) a[ls + xi] += d * s;
        const a2 = a1 + (x1i - x0i - 3) * s;
        a[ls + x1i - 1] += d * (1 - a2 - am);
      }
      a[ls + x1i] += d * am;
    }
    x = xnext;
  }
}

// ---------------------------------------------------------------------------------------------
// Marching squares contour tracing
// ---------------------------------------------------------------------------------------------

/**
 * Traces iso-contours of a coverage mask at `level` (0..255). Returns closed rings in mask px
 * (pixel (i,j) covers [i,i+1]x[j,j+1]). Outer boundaries are clockwise, holes counter-clockwise.
 */
export function traceMask(m: Raster, level = 127.5, simplifyTol = 0.3): Ring[] {
  const { width: w, height: h, data } = m;
  const val = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? 0 : data[j * w + i]);
  // cells from -1..w-1; a row is as long as makes whole words of four, which are passed over at once below
  const W = Math.ceil((w + 2) / 4) * 4;
  const H = h + 2;
  const inside = new Uint8Array(W * H), words = new Uint32Array(inside.buffer);
  for (let j = 0; j < h; j++) for (let i = 0, from = j * w, to = (j + 1) * W + 1; i < w; i++) if (data[from + i] > level) inside[to + i] = 1;
  // edge ids: horizontal edge between pixel (i,j) and (i+1,j), then the vertical ones between (i,j) and (i,j+1)
  const V = W * H;
  /** Where the line goes on from an edge: that edge + 1, 0 = nowhere. */
  const next = new Int32Array(W * H * 2);
  const px = new Float32Array(W * H * 2);
  const py = new Float32Array(W * H * 2);
  const used = new Uint8Array(W * H * 2);
  const setH = (i: number, j: number): number => {
    const id = (j + 1) * W + (i + 1), a = val(i, j), b = val(i + 1, j);
    px[id] = i + 0.5 + (level - a) / (b - a);
    py[id] = j + 0.5;
    return id;
  };
  const setV = (i: number, j: number): number => {
    const id = V + (j + 1) * W + (i + 1), a = val(i, j), b = val(i, j + 1);
    px[id] = i + 0.5;
    py[id] = j + 0.5 + (level - a) / (b - a);
    return id;
  };
  const starts: number[] = [];
  const link = (from: number, to: number): void => {
    next[from] = to + 1;
    starts.push(from);
  };
  for (let j = -1; j < h; j++) {
    const top = (j + 1) * W, low = top + W;
    // (`c`: 8 top left, 4 top right, 2 bottom right, 1 bottom left; `n`: the column of its right corners in `inside`)
    for (let n = 1, c = (inside[top] << 2) | (inside[low] << 1); n < w + 2; n++) {
      c = ((c & 4) << 1) | ((c & 2) >> 1) | (inside[top + n] << 2) | (inside[low + n] << 1);
      if (c === 0 || c === 15) {
        const v = c & 1, four = v * 0x01010101;
        let k = n + 1;
        while (k & 3 && inside[top + k] === v && inside[low + k] === v) k++;
        if (!(k & 3)) {
          while (k < W && words[(top + k) >> 2] === four && words[(low + k) >> 2] === four) k += 4;
          while (k < W && inside[top + k] === v && inside[low + k] === v) k++;
        }
        n = k - 1;
        continue;
      }
      const i = n - 2;
      switch (c) {
        case 1: link(setV(i, j), setH(i, j + 1)); break;
        case 2: link(setH(i, j + 1), setV(i + 1, j)); break;
        case 3: link(setV(i, j), setV(i + 1, j)); break;
        case 4: link(setV(i + 1, j), setH(i, j)); break;
        case 6: link(setH(i, j + 1), setH(i, j)); break;
        case 7: link(setV(i, j), setH(i, j)); break;
        case 8: link(setH(i, j), setV(i, j)); break;
        case 9: link(setH(i, j), setH(i, j + 1)); break;
        case 11: link(setH(i, j), setV(i + 1, j)); break;
        case 12: link(setV(i + 1, j), setV(i, j)); break;
        case 13: link(setV(i + 1, j), setH(i, j + 1)); break;
        case 14: link(setH(i, j + 1), setV(i, j)); break;
        default: {
          // (two corners across from each other: what the middle is, they are joined by)
          const middle = (val(i, j) + val(i + 1, j) + val(i + 1, j + 1) + val(i, j + 1)) / 4 > level;
          const T = setH(i, j), B = setH(i, j + 1), L = setV(i, j), R = setV(i + 1, j);
          if (c === 5) { if (middle) link(L, T), link(R, B); else link(L, B), link(R, T); }
          else if (middle) link(T, R), link(B, L);
          else link(T, L), link(B, R);
        }
      }
    }
  }
  const rings: Ring[] = [];
  for (const s of starts) {
    if (used[s]) continue;
    const ring: Ring = [];
    let e = s;
    let guard = 0;
    while (e >= 0 && !used[e] && guard++ < 1e7) {
      used[e] = 1;
      ring.push([px[e], py[e]]);
      e = next[e] - 1;
    }
    if (ring.length >= 3) {
      const simp = simplifyTol > 0 ? simplifyRing(ring, simplifyTol) : ring;
      if (simp.length >= 3 && Math.abs(signedArea(simp)) > 0.5) rings.push(simp);
    }
  }
  return rings;
}

/** Ramer-Douglas-Peucker for closed rings. */
export function simplifyRing(r: Ring, tol: number): Ring {
  const n = r.length;
  if (n <= 4) return r;
  // split at the vertex farthest from r[0]
  let far = 0;
  let fd = -1;
  for (let i = 1; i < n; i++) {
    const d = (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2;
    if (d > fd) {
      fd = d;
      far = i;
    }
  }
  const keep = new Uint8Array(n + 1);
  keep[0] = keep[far] = keep[n] = 1;
  const pt = (i: number) => r[i % n];
  const stack: [number, number][] = [
    [0, far],
    [far, n],
  ];
  const tol2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b - a < 2) continue;
    const A = pt(a);
    const B = pt(b);
    const dx = B[0] - A[0];
    const dy = B[1] - A[1];
    const len2 = dx * dx + dy * dy || 1e-12;
    let best = -1;
    let bd = tol2;
    for (let i = a + 1; i < b; i++) {
      const P = pt(i);
      let t = ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = A[0] + dx * t - P[0];
      const ey = A[1] + dy * t - P[1];
      const d = ex * ex + ey * ey;
      if (d > bd) {
        bd = d;
        best = i;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  const out: Ring = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(r[i]);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Morphology via exact Euclidean distance transform (Felzenszwalb & Huttenlocher)
// ---------------------------------------------------------------------------------------------

const INF = 1e20;

function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

/** Squared distance (px^2) from each pixel centre to the nearest pixel where seed[i] is true. */
export function edtSquared(w: number, h: number, seed: (i: number) => boolean): Float64Array {
  const g = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = seed(i) ? 0 : INF;
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) g[y * w + x] = d[x];
  }
  return g;
}

/** Copies a mask into a larger one with `pad` px of empty border. */
export function padMask(m: Raster, pad: number): Raster {
  const p = Math.max(0, Math.ceil(pad));
  const w = m.width + 2 * p;
  const h = m.height + 2 * p;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < m.height; y++) data.set(m.data.subarray(y * m.width, (y + 1) * m.width), (y + p) * w + p);
  return { width: w, height: h, data };
}

/**
 * Grows (r > 0) or shrinks (r < 0) a coverage mask by r px with round corners. The mask must
 * already have enough empty border for growth (see padMask).
 */
export function offsetMask(m: Raster, r: number): Raster {
  const { width: w, height: h, data } = m;
  const out = new Uint8Array(w * h);
  if (r >= 0) {
    const dt = edtSquared(w, h, (i) => data[i] >= 128);
    for (let i = 0; i < w * h; i++) {
      if (data[i] >= 128) {
        out[i] = 255;
        continue;
      }
      const dist = Math.sqrt(dt[i]);
      // pixel centre distance to the nearest inside centre minus half a pixel ~ distance to edge
      const cov = Math.max(0, Math.min(1, r - dist + 1));
      out[i] = Math.max(data[i], Math.round(cov * 255));
    }
  } else {
    const rr = -r;
    const dt = edtSquared(w, h, (i) => data[i] < 128);
    for (let i = 0; i < w * h; i++) {
      if (data[i] < 128) {
        out[i] = 0;
        continue;
      }
      const dist = Math.sqrt(dt[i]);
      const cov = Math.max(0, Math.min(1, dist - rr));
      out[i] = Math.min(data[i], Math.round(cov * 255));
    }
  }
  return { width: w, height: h, data: out };
}

/** Max of two equally sized masks (union). */
export function maskUnion(a: Raster, b: Raster): Raster {
  const out = new Uint8Array(a.data.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(a.data[i], b.data[i]);
  return { width: a.width, height: a.height, data: out };
}

export function maskIsEmpty(m: Raster): boolean {
  for (let i = 0; i < m.data.length; i++) if (m.data[i] > 127) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Smooth noise (1D value noise) for wobbles
// ---------------------------------------------------------------------------------------------

export function hash01(n: number, seed: number): number {
  let h = (Math.imul(n | 0, 0x27d4eb2d) ^ Math.imul(seed | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/** Smooth 1D value noise in [-1, 1]. */
export function noise1(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash01(i, seed) * 2 - 1;
  const b = hash01(i + 1, seed) * 2 - 1;
  return a + (b - a) * u;
}

/** Smooth 2D value noise in [-1, 1]. */
export function noise2(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const h = (i: number, j: number) => hash01(i * 73856093 + j * 19349663, seed) * 2 - 1;
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Fractal 1D noise in about [-1, 1]. */
export function fbm1(x: number, seed: number, octaves = 3): number {
  let s = 0;
  let amp = 1;
  let norm = 0;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    s += noise1(x * f, seed + o * 1013) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return s / norm;
}
