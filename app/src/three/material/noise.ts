/**
 * CPU generators of the tileable paper height fields. Pure and seeded: no DOM, no GPU, so they run in unit tests and give the
 * same bytes on every machine. Every field is periodic (index arithmetic wraps), n is always a power of two.
 */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());
}

/** Periodic gradient noise with fx x fy cells per tile, added to `out` with amplitude amp. */
export function addNoise(out: Float32Array, n: number, fx: number, fy: number, amp: number, rnd: () => number): void {
  const gx = new Float32Array(fx * fy);
  const gy = new Float32Array(fx * fy);
  for (let i = 0; i < gx.length; i++) {
    const a = rnd() * 6.283185307;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const xi = new Int32Array(n);
  const xf = new Float32Array(n);
  const xu = new Float32Array(n);
  for (let x = 0; x < n; x++) {
    const u = ((x + 0.5) * fx) / n;
    xi[x] = Math.floor(u);
    const f = u - xi[x];
    xf[x] = f;
    xu[x] = f * f * f * (f * (f * 6 - 15) + 10);
  }
  for (let y = 0; y < n; y++) {
    const v = ((y + 0.5) * fy) / n;
    const y0 = Math.floor(v);
    const b = v - y0;
    const vb = b * b * b * (b * (b * 6 - 15) + 10);
    const r0 = (y0 % fy) * fx;
    const r1 = ((y0 + 1) % fy) * fx;
    for (let x = 0; x < n; x++) {
      const x0 = xi[x] % fx;
      const x1 = (x0 + 1) % fx;
      const a = xf[x];
      const p00 = gx[r0 + x0] * a + gy[r0 + x0] * b;
      const p10 = gx[r0 + x1] * (a - 1) + gy[r0 + x1] * b;
      const p01 = gx[r1 + x0] * a + gy[r1 + x0] * (b - 1);
      const p11 = gx[r1 + x1] * (a - 1) + gy[r1 + x1] * (b - 1);
      const t0 = p00 + (p10 - p00) * xu[x];
      const t1 = p01 + (p11 - p01) * xu[x];
      out[y * n + x] += amp * (t0 + (t1 - t0) * vb);
    }
  }
}

/** Periodic box blur (radius r px), twice: close to a gaussian of sigma ~0.82 r. */
export function blur(src: Float32Array, n: number, r: number): Float32Array {
  let a = src;
  const m = n - 1;
  const k = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++) {
    const h = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
      const o = y * n;
      let s = 0;
      for (let i = -r; i <= r; i++) s += a[o + (i & m)];
      for (let x = 0; x < n; x++) {
        h[o + x] = s * k;
        s += a[o + ((x + r + 1) & m)] - a[o + ((x - r) & m)];
      }
    }
    const v = new Float32Array(n * n);
    const col = new Float32Array(n);
    for (let i = -r; i <= r; i++) {
      const o = (i & m) * n;
      for (let x = 0; x < n; x++) col[x] += h[o + x];
    }
    for (let y = 0; y < n; y++) {
      const add = ((y + r + 1) & m) * n;
      const sub = ((y - r) & m) * n;
      const o = y * n;
      for (let x = 0; x < n; x++) {
        v[o + x] = col[x] * k;
        col[x] += h[add + x] - h[sub + x];
      }
    }
    a = v;
  }
  return a;
}

export interface FibreOpts {
  count: number;
  /** length range and radius, px */ minLen: number;
  maxLen: number;
  radius: number;
  /** fade-in at the ends, px */ taper?: number;
  /** spread of the angle around the machine direction (+x), rad; a third of the fibres lie anywhere */ spread: number;
  /** how deep the pile is, in fibre radii */ depth: number;
}

/**
 * Fibres laid over each other: every fibre is a gently bent tube at its own depth, the surface is the highest one.
 * Gives the crossing-hair relief of the raking-light photo (references/14 raking-light__coin-emboss-white-paper).
 */
export function layFibres(n: number, o: FibreOpts, rnd: () => number): Float32Array {
  const h = new Float32Array(n * n);
  const m = n - 1;
  const R = Math.max(1, Math.ceil(o.radius));
  const taper = o.taper ?? 6;
  const ir2 = 1 / (o.radius * o.radius);
  for (let i = 0; i < o.count; i++) {
    let x = rnd() * n;
    let y = rnd() * n;
    let a = rnd() < 0.33 ? rnd() * 3.14159265 : gauss(rnd) * o.spread;
    const len = o.minLen + (o.maxLen - o.minLen) * rnd() * rnd();
    const bend = (gauss(rnd) * 0.9) / len;
    const z = rnd() * o.depth;
    const steps = Math.ceil(len);
    for (let s = 0; s < steps; s++) {
      a += bend;
      x += Math.cos(a);
      y += Math.sin(a);
      const cx = Math.round(x);
      const cy = Math.round(y);
      const end = Math.min(1, Math.min(s + 0.5, steps - s) / taper);
      for (let dy = -R; dy <= R; dy++) {
        const row = ((cy + dy) & m) * n;
        const ey = cy + dy - y;
        for (let dx = -R; dx <= R; dx++) {
          const ex = cx + dx - x;
          const d = 1 - (ex * ex + ey * ey) * ir2;
          if (d <= 0) continue;
          const v = z + d * end;
          const p = row + ((cx + dx) & m);
          if (v > h[p]) h[p] = v;
        }
      }
    }
  }
  return h;
}

/** Sparse strokes with soft edges (light fibres, dark shives): coverage 0..1. */
export function strokes(n: number, count: number, minLen: number, maxLen: number, radius: number, rnd: () => number): Float32Array {
  return layFibres(n, { count, minLen, maxLen, radius, spread: 0.8, depth: 0, taper: 1.5 }, rnd);
}

/**
 * Crumple: at four sizes, the lower envelope of shallow bowls around scattered points. Two bowls meet in a straight, sharp
 * crease, and inside a facet the slope changes evenly, so every facet is a gradient (references/08
 * metallic-foil__crinkled-flattened-foil). Every other size is turned over: ridges as well as valleys.
 */
export function crumpleHeight(n: number, rnd: () => number): Float32Array {
  const h = new Float32Array(n * n);
  // creases wander a little; without this the facets look like cut glass
  const wx = new Float32Array(n * n);
  const wy = new Float32Array(n * n);
  for (const [w, k, a] of [[wx, 5, 0.09], [wy, 5, 0.09], [wx, 14, 0.03], [wy, 14, 0.03]] as const) addNoise(w, n, k, k, a, rnd);
  [3, 5, 9, 16].forEach((c, level) => {
    const px = new Float32Array(c * c);
    const py = new Float32Array(c * c);
    const lift = new Float32Array(c * c);
    for (let i = 0; i < px.length; i++) {
      px[i] = rnd();
      py[i] = rnd();
      lift[i] = rnd() * 0.3;
    }
    const amp = ((level & 1 ? -1 : 1) * [1, 0.9, 0.6, 0.3][level]) / c;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = (y / n + wy[y * n + x]) * c;
        const cy = Math.floor(v);
        const u = (x / n + wx[y * n + x]) * c;
        const cx = Math.floor(u);
        let best = 99;
        for (let j = -1; j <= 1; j++) {
          for (let i = -1; i <= 1; i++) {
            const k = ((cy + j + 2 * c) % c) * c + ((cx + i + 2 * c) % c);
            const dx = cx + i + px[k] - u;
            const dy = cy + j + py[k] - v;
            const d = dx * dx + dy * dy + lift[k];
            if (d < best) best = d;
          }
        }
        h[y * n + x] += amp * best;
      }
    }
  });
  return h;
}
/**
 * A sheet crumpled into a ball and flattened again: flat facets between straight folds, at three sizes (references/05
 * crumpled__white-paper-reflattened-facets). A jittered grid of heights, each cell split along a random diagonal (more jitter would make slivers so steep that they outweigh all other facets).
 */
export function facetHeight(n: number, cells: number, rnd: () => number): Float32Array {
  const h = new Float32Array(n * n);
  [1, 2.2, 4.5].forEach((k, level) => {
    const c = Math.round(cells * k);
    const px = new Float32Array(c * c), py = new Float32Array(c * c), z = new Float32Array(c * c);
    for (let i = 0; i < z.length; i++) {
      px[i] = (rnd() - 0.5) * 0.44;
      py[i] = (rnd() - 0.5) * 0.44;
      z[i] = ((rnd() - 0.5) * [1, 0.7, 0.45][level]) / c;
    }
    const layer = new Float32Array(n * n);
    const s = n / c;
    const vert = (i: number, j: number): [number, number, number] => {
      const q = ((j + c) % c) * c + ((i + c) % c);
      return [(i + px[q]) * s, (j + py[q]) * s, z[q]];
    };
    const fill = (a: number[], b: number[], d: number[]) => {
      const area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-6) return;
      for (let y = Math.floor(Math.min(a[1], b[1], d[1])); y <= Math.max(a[1], b[1], d[1]); y++) {
        for (let x = Math.floor(Math.min(a[0], b[0], d[0])); x <= Math.max(a[0], b[0], d[0]); x++) {
          const u = ((x - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (y - a[1])) / area;
          const v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
          if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
          layer[((y + n) % n) * n + ((x + n) % n)] = a[2] + u * (b[2] - a[2]) + v * (d[2] - a[2]);
        }
      }
    };
    for (let j = 0; j < c; j++) {
      for (let i = 0; i < c; i++) {
        const [a, b, d, e] = [vert(i, j), vert(i + 1, j), vert(i, j + 1), vert(i + 1, j + 1)];
        if (rnd() < 0.5) {
          fill(a, b, e);
          fill(a, e, d);
        } else {
          fill(a, b, d);
          fill(b, e, d);
        }
      }
    }
    for (let i = 0; i < h.length; i++) h[i] += layer[i];
  });
  return h;
}

/** Facets per tile of facetData. */
export const FACET_CELLS = 6;

/**
 * The relief of foil and of a flattened sheet, packed as packRelief. Used by 3D paper, Ray traced and Standard's foil.
 * foil: the few very steep slivers are held back (slopes above FOIL_KNEE level off at FOIL_MAX): they showed as dark splinters
 * with a dark hairline round each.
 */
export function facetData(n = 1024, foil = true): Uint8Array<ArrayBuffer> {
  const h = facetHeight(n, FACET_CELLS, mulberry32(67));
  // (foil folds sharper than crumpled paper: unsoftened, so no hairline of half-turned surface runs along each fold)
  return foil ? packRelief(h, n, [FOIL_KNEE, FOIL_MAX]) : packRelief(blur(h, n, Math.max(1, Math.round(n / 512))), n);
}
const FOIL_KNEE = 1.3, FOIL_MAX = 1.8;

/** Large faces across one tile of facesData. */
const FACES_ACROSS = 3;
/**
 * The relief of a piece of foil since Project.foiledAs 3, in Standard and 3D paper, packed as facetData and laid by the same shaders: few large faces, a little bent, with long sharp
 * folds between them, as photos draw them (raytrace/matter/body.ts foilFaces). The flat facets of facetData, three sizes of them down to 1 mm, each mirrored one spot of the room:
 * a small piece of foil flashed all over like glitter.
 */
export function facesData(n = 512): Uint8Array<ArrayBuffer> {
  const rnd = mulberry32(71), c = FACES_ACROSS, cell = n / c, h = new Float32Array(n * n), steep = (f: Float32Array): number => {
    let s = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) s += (f[y * n + ((x + 1) % n)] - f[y * n + x]) ** 2 + (f[((y + 1) % n) * n + x] - f[y * n + x]) ** 2;
    return Math.sqrt(s / (n * n)) || 1;
  };
  const add = (f: Float32Array, much: number): void => { const k = much / steep(f); for (let i = 0; i < h.length; i++) h[i] += k * f[i]; };
  // how the large faces are turned against each other: a jittered grid of heights, gone over softly
  const turned = new Float32Array(n * n);
  addNoise(turned, n, c, c, 1, rnd); addNoise(turned, n, 2 * c, 2 * c, 0.3, rnd);
  add(turned, 0.62);
  // and the folds: from scattered points three run out, each a ridge or a groove, pinched at the point, wider and flatter further out (body.ts creases)
  const folds = new Float32Array(n * n);
  for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) {
    const px = (i + rnd()) * cell, py = (j + rnd()) * cell, first = rnd();
    for (let k = 0; k < 3; k++) {
      const g = 6.2831853 * (first + (k + 0.7 * rnd()) / 3), ux = Math.cos(g), uy = Math.sin(g), long = (0.8 + 1.1 * rnd()) * cell, wide = 0.45 + 0.9 * rnd(), wave = 6 * rnd(), up = (rnd() > 0.45 ? 1 : -1) * (0.4 + 0.6 * rnd());
      const room = 1.2 * cell, x0 = Math.floor(Math.min(px, px + ux * long) - room), x1 = Math.max(px, px + ux * long) + room, y0 = Math.floor(Math.min(py, py + uy * long) - room), y1 = Math.max(py, py + uy * long) + room;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const rx = x - px, ry = y - py, t = (rx * ux + ry * uy) / long;
        if (t <= 0 || t >= 1) continue;
        const w = (0.03 + 0.3 * t * wide) * cell, across = Math.abs(ry * ux - rx * uy + 0.1 * cell * Math.sin(6 * t + wave) * t);
        if (across > 6 * w) continue;
        const o = Math.min(1, t / 0.06);
        folds[(((y % n) + n) % n) * n + (((x % n) + n) % n)] -= up * o * o * (3 - 2 * o) * (1 - t) * w * Math.exp(-across / w);
      }
    }
  }
  add(folds, 0.78);
  // (a fold is round over some tenths of a mm: as sharp as a texel it was drawn as a row of dots)
  return packRelief(blur(h, n, Math.max(1, Math.round(n / 256))), n, [FOIL_KNEE, FOIL_MAX]);
}

/**
 * GLSL (Standard and 3D paper): the facet field is one small tile, so foil takes it in irregular patches, each turned and shifted
 * its own way; nothing comes twice, and the edge of a patch is one more crease. p is in patches. Returns cos, sin, shift.
 */
export const FOIL_PATCH_GLSL = `
vec2 foilHash(vec2 c) {
  vec3 q = fract(c.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
vec4 foilPatch(vec2 p) {
  vec2 i = floor(p), f = p - i, id = i;
  float best = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y)), d = o + foilHash(i + o) - f;
    float q = dot(d, d);
    if (q < best) { best = q; id = i + o; }
  }
  float a = 6.2831853 * foilHash(id + 17.0).x;
  return vec4(cos(a), sin(a), foilHash(id + 71.0));
}
`;
/** Size of one patch of foil, mm. */
export const FOIL_PATCH_MM = 23;

/** Slopes are stored as (value * 127 + 128) / 255 with this many RMS units at full scale. */
export const SLOPE_RANGE = 4;
/** Full scale of the squared slope length (RMS units squared; its mean is 1). */
export const MOMENT_RANGE = 8;

/**
 * Packs a height field as RGBA8: RG slope (unit RMS of the vector length), B squared slope length, A height (mean 0.5,
 * SD 1/6). B is what makes the material stable at every zoom: a mip level averages it, and what the averaged slope no longer
 * explains goes into the roughness (LEAN mapping, Olano & Baker 2010).
 */
export function packRelief(h: Float32Array, n: number, level?: readonly [number, number]): Uint8Array<ArrayBuffer> {
  const m = n - 1;
  const sx = new Float32Array(n * n);
  const sy = new Float32Array(n * n);
  let s2 = 0;
  let mean = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const p = y * n + x;
      const a = (h[y * n + ((x + 1) & m)] - h[y * n + ((x - 1) & m)]) * 0.5;
      const b = (h[((y + 1) & m) * n + x] - h[((y - 1) & m) * n + x]) * 0.5;
      sx[p] = a;
      sy[p] = b;
      s2 += a * a + b * b;
      mean += h[p];
    }
  }
  mean /= n * n;
  let v = 0;
  for (let i = 0; i < h.length; i++) v += (h[i] - mean) ** 2;
  const ih = 1 / (6 * Math.sqrt(v / (n * n)) || 1);
  const is = 1 / (Math.sqrt(s2 / (n * n)) || 1);
  const out = new Uint8Array(n * n * 4);
  const lim = SLOPE_RANGE * 0.7;
  // (levelled slopes: brought back to unit RMS afterwards, so a material's slope still means what it says)
  let up = 1;
  const held = (x: number, y: number): number => {
    if (!level) return 1;
    const [knee, max] = level, len = Math.hypot(x, y);
    return len > knee ? (knee + (max - knee) * Math.tanh((len - knee) / (max - knee))) / len : 1;
  };
  if (level) {
    let q = 0;
    for (let i = 0; i < h.length; i++) q += ((sx[i] * is) ** 2 + (sy[i] * is) ** 2) * held(sx[i] * is, sy[i] * is) ** 2;
    up = 1 / Math.sqrt(q / (n * n) || 1);
  }
  for (let i = 0; i < h.length; i++) {
    const k = held(sx[i] * is, sy[i] * is) * up;
    const a = Math.max(-lim, Math.min(lim, sx[i] * is * k));
    const b = Math.max(-lim, Math.min(lim, sy[i] * is * k));
    out[i * 4] = Math.round((a / SLOPE_RANGE) * 127 + 128);
    out[i * 4 + 1] = Math.round((b / SLOPE_RANGE) * 127 + 128);
    out[i * 4 + 2] = Math.min(255, Math.round(((a * a + b * b) / MOMENT_RANGE) * 255));
    out[i * 4 + 3] = Math.max(0, Math.min(255, Math.round((0.5 + (h[i] - mean) * ih) * 255)));
  }
  return out;
}

/** Mean 0.5, SD 1/6, 8 bit. */
export function packScalar(h: Float32Array, out: Uint8Array, ch: number): void {
  let mean = 0;
  for (let i = 0; i < h.length; i++) mean += h[i];
  mean /= h.length;
  let v = 0;
  for (let i = 0; i < h.length; i++) v += (h[i] - mean) ** 2;
  const k = 1 / (6 * Math.sqrt(v / h.length) || 1);
  for (let i = 0; i < h.length; i++) out[i * 4 + ch] = Math.max(0, Math.min(255, Math.round((0.5 + (h[i] - mean) * k) * 255)));
}
