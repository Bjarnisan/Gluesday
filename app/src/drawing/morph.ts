/** EXPERIMENT (drawing becomes paper): binary image operations. Pure. A mask is a Uint8Array of 0 / 1, row major. */
export type Mask = Uint8Array;

/** Squared distance from every pixel to the nearest pixel that is set (Felzenszwalb and Huttenlocher). */
export function dist2(mask: Mask, w: number, h: number): Float64Array {
  const INF = 1e12;
  const g = new Float64Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = mask[i] ? 0 : INF;
  const n = Math.max(w, h);
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const pass = (len: number, at: (i: number) => number) => {
    for (let i = 0; i < len; i++) f[i] = g[at(i)];
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) (k--, (s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])));
      v[++k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
    for (let i = 0; i < len; i++) g[at(i)] = d[i];
  };
  for (let x = 0; x < w; x++) pass(h, (y) => y * w + x);
  for (let y = 0; y < h; y++) pass(w, (x) => y * w + x);
  return g;
}

export function dilate(m: Mask, w: number, h: number, r: number): Mask {
  const d = dist2(m, w, h);
  return Uint8Array.from(d, (v) => (v <= r * r ? 1 : 0));
}

export function erode(m: Mask, w: number, h: number, r: number): Mask {
  const d = dist2(Uint8Array.from(m, (v) => (v ? 0 : 1)), w, h);
  return Uint8Array.from(d, (v) => (v > r * r ? 1 : 0));
}

export interface Comp {
  px: number[];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 8-connected components with at least `min` pixels. */
export function components(m: Mask, w: number, h: number, min = 1): Comp[] {
  const seen = new Uint8Array(m.length);
  const out: Comp[] = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    seen[s] = 1;
    const px = [s];
    const c: Comp = { px, x0: w, y0: h, x1: 0, y1: 0 };
    for (let k = 0; k < px.length; k++) {
      const x = px[k] % w, y = (px[k] / w) | 0;
      c.x0 = Math.min(c.x0, x);
      c.x1 = Math.max(c.x1, x);
      c.y0 = Math.min(c.y0, y);
      c.y1 = Math.max(c.y1, y);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy, j = yy * w + xx;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h && m[j] && !seen[j]) (seen[j] = 1), px.push(j);
        }
    }
    if (px.length >= min) out.push(c);
  }
  return out;
}

export function maskOf(c: Comp, size: number): Mask {
  const m = new Uint8Array(size);
  for (const i of c.px) m[i] = 1;
  return m;
}

/** Everything not reachable from the border through unset pixels (4-connected): the mask with its holes filled. */
export function fillHoles(m: Mask, w: number, h: number): Mask {
  const out = new Uint8Array(m.length).fill(1);
  const q: number[] = [];
  const push = (i: number) => {
    if (!m[i] && out[i]) (out[i] = 0), q.push(i);
  };
  for (let x = 0; x < w; x++) (push(x), push((h - 1) * w + x));
  for (let y = 0; y < h; y++) (push(y * w), push(y * w + w - 1));
  for (let k = 0; k < q.length; k++) {
    const i = q[k], x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < m.length - w) push(i + w);
  }
  return out;
}

/** Zhang-Suen thinning to a one pixel skeleton. */
export function skeleton(src: Mask, w: number, h: number): Mask {
  const m = src.slice();
  let list: number[] = [];
  for (let i = 0; i < m.length; i++) if (m[i]) list.push(i);
  const nb = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];
  const p = new Array<number>(8);
  for (let changed = true; changed; ) {
    changed = false;
    for (let step = 0; step < 2; step++) {
      const del: number[] = [];
      for (const i of list) {
        const x = i % w;
        if (x === 0 || x === w - 1 || i < w || i >= m.length - w) continue;
        let b = 0, a = 0;
        for (let k = 0; k < 8; k++) (p[k] = m[i + nb[k]]), (b += p[k]);
        if (b < 2 || b > 6) continue;
        for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) a++;
        if (a !== 1) continue;
        const [n, , e, , s, , we] = p;
        if (step === 0 ? n * e * s || e * s * we : n * e * we || n * s * we) continue;
        del.push(i);
      }
      if (del.length) changed = true;
      for (const i of del) m[i] = 0;
    }
    list = list.filter((i) => m[i]);
  }
  return m;
}

/** The skeleton as polylines: the longest path first, then the longest of what is left, down to `minLen` pixels. */
export function paths(skel: Mask, w: number, h: number, minLen: number): [number, number][][] {
  const left = skel.slice();
  const out: [number, number][][] = [];
  const near = (i: number) => {
    const x = i % w, y = (i / w) | 0, r: number[] = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if ((dx || dy) && xx >= 0 && yy >= 0 && xx < w && yy < h && left[yy * w + xx]) r.push(yy * w + xx);
      }
    return r;
  };
  const far = (from: number) => {
    const prev = new Map<number, number>([[from, -1]]);
    const q = [from];
    for (let k = 0; k < q.length; k++) for (const j of near(q[k])) if (!prev.has(j)) prev.set(j, q[k]), q.push(j);
    return { end: q[q.length - 1], prev, all: q };
  };
  const tried = new Uint8Array(left.length);
  // a branch off a line already taken (a finger, a hair) may be half as long
  const taken = new Uint8Array(left.length);
  const branch = (all: number[]) => all.some((i) => {
    const x = i % w, y = (i / w) | 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && taken[(y + dy) * w + x + dx]) return true;
    return false;
  });
  for (let s = 0; s < left.length; s++) {
    while (left[s] && !tried[s]) {
      const { end, all } = far(s);
      const b = far(end);
      const path: number[] = [];
      for (let i = b.end; i >= 0; i = b.prev.get(i)!) path.push(i);
      if (path.length < (branch(path) ? minLen * 0.45 : minLen)) {
        for (const i of all) tried[i] = 1;
        break;
      }
      out.push(path.map((i) => [i % w, (i / w) | 0]));
      for (const i of path) taken[i] = 1;
      // take the path and its immediate neighbours out, so a branch does not run alongside it
      for (const i of path) for (const j of [i, ...near(i)]) left[j] = 0;
    }
  }
  return out;
}
