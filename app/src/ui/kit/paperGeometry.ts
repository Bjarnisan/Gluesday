/**
 * Deterministic irregular paper outlines for the UI (clip-path polygons).
 * OWNER: UI theme agent.
 *
 * Two flavours:
 *  - sheetOutline(): measured, pixel-exact outlines for big sheets (panels, dialogs, menus).
 *    Noise is a function of the absolute position along each edge, so growing a panel
 *    extends its torn edge instead of reshuffling it.
 *  - chipPolygon(): size-agnostic polygons (mixed % + px via calc) for small chips/buttons,
 *    so no measuring is needed.
 */

export type EdgeKind =
  | 'torn' // hand torn: fractal edge, white core band shows
  | 'cut' // scissors: faceted straight runs, tiny stop-notches
  | 'knife' // craft knife: almost straight
  | 'deckle' // decorative scallop scissors
  | 'pinking' // pinking shears zig-zag
  | 'perforated' // torn off a notepad along the perforation
  | 'straight'; // factory edge

export type EdgeSet = [EdgeKind, EdgeKind, EdgeKind, EdgeKind]; // top, right, bottom, left

// ---------------------------------------------------------------------------
// tiny seeded noise
// ---------------------------------------------------------------------------
export function hash32(seed: number, i: number): number {
  let h = Math.imul((i | 0) ^ Math.imul(seed | 0, 0x9e3779b1), 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function vnoise(seed: number, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash32(seed, i);
  const b = hash32(seed, i + 1);
  return a + (b - a) * u;
}

/** Fractal 1D noise in [0,1] with given wavelengths (px) and weights. */
function fbm(seed: number, t: number, waves: number[], weights: number[]): number {
  let s = 0;
  let wsum = 0;
  for (let k = 0; k < waves.length; k++) {
    s += vnoise(seed + k * 1013, t / waves[k]) * weights[k];
    wsum += weights[k];
  }
  return s / wsum;
}

export function strHash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

// ---------------------------------------------------------------------------
// edge profiles: offset (px, inward) as a function of position t along the edge
// ---------------------------------------------------------------------------
interface Profile {
  /** sample positions along the edge (px from the edge start), including 0 and L */
  ts: number[];
  d: (t: number) => number;
}

function profile(kind: EdgeKind, seed: number, L: number, amp: number): Profile {
  const lin = (step: number): number[] => {
    const n = Math.max(1, Math.ceil(L / step));
    const out: number[] = [];
    for (let i = 0; i <= n; i++) out.push((i / n) * L);
    return out;
  };
  switch (kind) {
    case 'torn': {
      const waves = [140, 46, 15, 5.5, 2.6];
      const weights = [0.32, 0.3, 0.2, 0.12, 0.06];
      return {
        ts: lin(1.4),
        d: (t) => {
          const n = fbm(seed, t, waves, weights);
          // occasional deeper bite
          const bite = Math.max(0, vnoise(seed + 77, t / 60) - 0.78) * 4.5;
          return amp * (0.15 + 1.25 * Math.max(0, n - 0.22) + bite);
        },
      };
    }
    case 'perforated': {
      return {
        ts: lin(1.6),
        d: (t) => {
          const p = (t % 5) / 5;
          const tooth = Math.abs(p - 0.5) * 2; // 1 at hole centre, 0 between
          const fib = vnoise(seed, t / 2.2);
          return amp * 0.25 + 1.6 * tooth * tooth + 0.9 * fib;
        },
      };
    }
    case 'deckle': {
      const period = 11 + amp;
      return {
        ts: lin(period / 10),
        d: (t) => {
          const ph = (t + hash32(seed, 3) * period) / period;
          const f = ph - Math.floor(ph);
          const s = Math.sin(Math.PI * f);
          const irregular = vnoise(seed, t / 30) * 0.8;
          return 0.4 + (amp * 0.75 + 1.4) * (1 - Math.sqrt(s)) + irregular;
        },
      };
    }
    case 'pinking': {
      const period = 7;
      const n = Math.max(2, Math.round(L / (period / 2)));
      const ts: number[] = [];
      for (let i = 0; i <= n; i++) ts.push((i / n) * L);
      return {
        ts,
        d: (t) => {
          const i = Math.round(t / (L / n));
          return (i % 2 === 0 ? 0.3 : 3.2) + vnoise(seed, t / 40) * 0.6;
        },
      };
    }
    case 'cut':
    case 'knife': {
      const knife = kind === 'knife';
      const ts: number[] = [0];
      const ds: number[] = [hash32(seed, 0) * amp * (knife ? 0.18 : 0.6)];
      let t = 0;
      let k = 1;
      while (t < L) {
        const step = knife ? 90 + hash32(seed, k * 7) * 260 : 20 + hash32(seed, k * 7) * 90;
        t = Math.min(L, t + step);
        ts.push(t);
        ds.push(hash32(seed, k * 13 + 1) * amp * (knife ? 0.18 : 0.6));
        // scissor stop-notch: a tiny V where the blades closed and restarted
        if (!knife && t < L - 8 && hash32(seed, k * 31) < 0.35) {
          ts.push(t + 1.2, t + 2.6);
          ds.push(ds[ds.length - 1] + 0.9 + hash32(seed, k) * 0.7, ds[ds.length - 1] * 0.6);
          t += 2.6;
        }
        k++;
      }
      const d = (q: number) => {
        // piecewise linear lookup
        let i = 1;
        while (i < ts.length - 1 && ts[i] < q) i++;
        const t0 = ts[i - 1];
        const t1 = ts[i];
        const f = t1 > t0 ? (q - t0) / (t1 - t0) : 0;
        return ds[i - 1] + (ds[i] - ds[i - 1]) * Math.min(1, Math.max(0, f));
      };
      return { ts, d };
    }
    case 'straight':
    default:
      return { ts: [0, L], d: () => 0 };
  }
}

export interface SheetOutline {
  /** clip-path of the visible paper face */
  face: string;
  /** clip-path of the (lighter) paper core showing at torn edges and as a thin lit rim */
  core: string | null;
}

const cache = new Map<string, SheetOutline>();

/** Width of the lit cut edge (paper thickness catching the light from the top-left), per side. */
const RIM: [number, number, number, number] = [1.1, 0.25, 0, 0.8];

/**
 * Outline of a w×h paper sheet. `amp` scales the edge irregularity (px).
 * `skew` makes corners slightly out of square (hand-cut look).
 * The core outline is always returned: at torn edges it shows as the white fibrous band, at cut
 * edges as a thin lit rim on the top/left sides.
 */
export function sheetOutline(w: number, h: number, seed: number, edges: EdgeSet, amp = 4, skew = 2.5): SheetOutline {
  w = Math.max(4, Math.round(w));
  h = Math.max(4, Math.round(h));
  const key = `${w}x${h}:${seed}:${edges.join(',')}:${amp}:${skew}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const face: string[] = [];
  const core: string[] = [];
  // corners: TL, TR, BR, BL
  const corners: [number, number][] = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  // per-corner inward jitter (shared between the two edges meeting there)
  const cj = [0, 1, 2, 3].map((i) => hash32(seed, 900 + i) * skew);
  const fmt = (v: number) => (Math.round(v * 10) / 10).toString();

  interface EdgeInfo {
    x0: number;
    y0: number;
    ux: number;
    uy: number;
    nx: number;
    ny: number;
    L: number;
    prof: Profile;
    /** inward offsets of the core and the face at position t */
    dc: (t: number) => number;
    df: (t: number) => number;
  }
  const info: EdgeInfo[] = [];
  for (let e = 0; e < 4; e++) {
    const kind = edges[e];
    const [x0, y0] = corners[e];
    const [x1, y1] = corners[(e + 1) % 4];
    const L = Math.hypot(x1 - x0, y1 - y0);
    const ux = (x1 - x0) / L;
    const uy = (y1 - y0) / L;
    const es = seed * 4 + e * 7919;
    const prof = profile(kind, es, L, amp);
    const torn = kind === 'torn' || kind === 'perforated';
    const ca = cj[e];
    const cb = cj[(e + 1) % 4];
    const rim = RIM[e];
    const dc = (t: number) => {
      let d = prof.d(t) + ca + (cb - ca) * (t / L);
      // loose fibres sticking out of a torn core
      if (torn) d -= Math.max(0, hash32(es + 999, Math.round(t / 1.3)) - 0.55) * 2.2;
      return d;
    };
    const df = (t: number) => {
      let d = prof.d(t) + ca + (cb - ca) * (t / L) + rim;
      if (torn) {
        // the white core band: varies in width, sometimes vanishes
        d += Math.max(0, vnoise(es + 555, t / 26) - 0.22) * 5.2 + Math.max(0, vnoise(es + 556, t / 6.5) - 0.45) * 1.8;
      }
      return d;
    };
    // inward normal for a clockwise (screen) polygon
    info.push({ x0, y0, ux, uy, nx: -uy, ny: ux, L, prof, dc, df });
  }

  for (let e = 0; e < 4; e++) {
    const E = info[e];
    const P = info[(e + 3) % 4]; // previous edge (ends at this corner)
    // corner point: offset inward by both adjoining edges (no spikes)
    const cx = E.x0;
    const cy = E.y0;
    const pc = P.dc(P.L);
    const pf = P.df(P.L);
    const ec = E.dc(0);
    const ef = E.df(0);
    core.push(`${fmt(cx + P.nx * pc + E.nx * ec)}px ${fmt(cy + P.ny * pc + E.ny * ec)}px`);
    face.push(`${fmt(cx + P.nx * pf + E.nx * ef)}px ${fmt(cy + P.ny * pf + E.ny * ef)}px`);
    const ts = E.prof.ts;
    for (let i = 1; i < ts.length - 1; i++) {
      const t = ts[i];
      const px = E.x0 + E.ux * t;
      const py = E.y0 + E.uy * t;
      const c = E.dc(t);
      const f = E.df(t);
      core.push(`${fmt(px + E.nx * c)}px ${fmt(py + E.ny * c)}px`);
      face.push(`${fmt(px + E.nx * f)}px ${fmt(py + E.ny * f)}px`);
    }
  }
  const out: SheetOutline = {
    face: `polygon(${face.join(',')})`,
    core: `polygon(${core.join(',')})`,
  };
  if (cache.size > 400) cache.clear();
  cache.set(key, out);
  return out;
}

/**
 * Size-agnostic hand-cut chip polygon: irregular quadrilateral with a facet per edge.
 * `amp` is the max inward corner offset in px (scaled by --pk-rough, at most 2.5 times and 5 px).
 */
export function chipPolygon(seed: number, amp = 2.2, facets = true): string {
  const r = (i: number) => hash32(seed, i);
  const cap = Math.min(5, amp * 2.5).toFixed(1);
  const px = (v: number) => (v < 0.05 ? '0px' : `min(${cap}px,${v.toFixed(1)}px*var(--pk-rough,1))`);
  const a = (i: number) => px(r(i) * amp);
  const f = (i: number) => px(r(i) * amp * 0.6);
  const pct = (i: number) => (25 + r(i) * 50).toFixed(0);
  const pts: string[] = [];
  // top-left
  pts.push(`${a(1)} ${a(2)}`);
  if (facets) pts.push(`${pct(3)}% ${f(4)}`);
  // top-right
  pts.push(`calc(100% - ${a(5)}) ${a(6)}`);
  if (facets) pts.push(`calc(100% - ${f(7)}) ${pct(8)}%`);
  // bottom-right
  pts.push(`calc(100% - ${a(9)}) calc(100% - ${a(10)})`);
  if (facets) pts.push(`${pct(11)}% calc(100% - ${f(12)})`);
  // bottom-left
  pts.push(`${a(13)} calc(100% - ${a(14)})`);
  if (facets) pts.push(`${f(15)} ${pct(16)}%`);
  return `polygon(${pts.join(',')})`;
}

/** Strip of tape: straight long sides, torn/zig-zag short ends (size agnostic); --pk-tape-mess scales how ragged the ends are. */
export function tapePolygon(seed: number, teeth = 5): string {
  const pts: string[] = [];
  const r = (i: number) => hash32(seed, i);
  const ragged = (x: number) => `min(10px,${x.toFixed(1)}px*var(--pk-tape-mess,1))`;
  // left end: zig-zag going down
  const left: string[] = [];
  for (let i = 0; i <= teeth; i++) {
    const y = (i / teeth) * 100;
    const x = (i % 2 === 0 ? 0 : 2.2 + r(i) * 2.5) + r(i + 50) * 1.2;
    left.push(`${ragged(x)} ${y.toFixed(1)}%`);
  }
  // right end: zig-zag going up
  const right: string[] = [];
  for (let i = 0; i <= teeth; i++) {
    const y = 100 - (i / teeth) * 100;
    const x = (i % 2 === 0 ? 0 : 2.2 + r(i + 100) * 2.5) + r(i + 150) * 1.2;
    right.push(`calc(100% - ${ragged(x)}) ${y.toFixed(1)}%`);
  }
  // clockwise: down the right end (top -> bottom), then up the left end (bottom -> top)
  pts.push(...right.slice().reverse());
  pts.push(...left.slice().reverse());
  return `polygon(${pts.join(',')})`;
}
