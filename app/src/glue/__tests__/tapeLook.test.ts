/**
 * Tape end profiles: the box-filtered mip chain the tape shader reads at its pixel footprint (critic
 * paper-J: a point-sampled hand-torn end aliased into a staircase with stray pixels at export scale).
 */
import { describe, expect, it } from 'vitest';
import type { TapeKind } from '../../model/types';
import { tapeFS } from '../shaders';
import {
  DEFAULT_TAPE_COLORS,
  DUCT_FIB_MAX,
  DUCT_LONG_FIB_MAX,
  DUCT_THREAD_MM,
  DUCT_WARP_MM,
  LONG_EDGE_N,
  ductLongEdge,
  ductLongTearPick,
  tapeLongEdges,
  DUCT_WEFT_MM,
  PROFILE_N,
  profileMips,
  scrimEnd,
  tapeProfile,
  tapeSpec,
  type TapeSpec,
} from '../tapeLook';

describe('tape profile mips', () => {
  const spec = tapeSpec('masking', 60, 19, '#e6d9b3', 0, 7);
  const pr = tapeProfile(spec);
  const mips = profileMips(pr.data, pr.n);

  it('is a complete chain down to one sample (a complete WebGL mip chain)', () => {
    expect(mips.length).toBe(Math.log2(PROFILE_N) + 1);
    mips.forEach((m, k) => expect(m.length).toBe(Math.max(1, PROFILE_N >> k) * 4));
    expect(mips[0]).toBe(pr.data);
  });

  it('keeps the mean of every channel (end offsets and fibre lengths) at every level', () => {
    const mean = (a: Float32Array, c: number) => {
      let s = 0;
      for (let i = c; i < a.length; i += 4) s += a[i];
      return s / (a.length / 4);
    };
    for (let c = 0; c < 4; c++) {
      const m0 = mean(mips[0], c);
      for (const m of mips) expect(mean(m, c)).toBeCloseTo(m0, 4);
    }
  });

  it('smooths the hand-torn end: the sample-to-sample jitter shrinks level by level', () => {
    // a torn masking end (style 2) has sub-0.1 mm wiggle: its high-frequency energy must fall
    expect(spec.ends).toContain(2);
    const c = spec.ends[0] === 2 ? 0 : 1;
    const jitter = (a: Float32Array) => {
      let s = 0;
      const n = a.length / 4;
      for (let i = 1; i < n - 1; i++) s += Math.abs(a[(i + 1) * 4 + c] - 2 * a[i * 4 + c] + a[(i - 1) * 4 + c]);
      return s / Math.max(1, n - 2);
    };
    // second differences per sample, scaled to the same mm spacing (x 4 per halving of the rate)
    const j0 = jitter(mips[0]);
    const j2 = jitter(mips[2]) / 16;
    expect(j0).toBeGreaterThan(0);
    expect(j2).toBeLessThan(j0 * 0.5);
  });

  it('fibre lengths average to their mean coverage (no isolated full-length fibres at coarse levels)', () => {
    const c = 2;
    const max0 = Math.max(...Array.from({ length: PROFILE_N }, (_, i) => mips[0][i * 4 + c]));
    const max3 = Math.max(...Array.from({ length: PROFILE_N >> 3 }, (_, i) => mips[3][i * 4 + c]));
    if (spec.ends[0] === 2) {
      expect(max0).toBeGreaterThan(0.1);
      expect(max3).toBeLessThan(max0);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
// Duct tape: scrim tear (EndStyle 4), see references/28-duct-tape-tears/NOTES.md
// ---------------------------------------------------------------------------------------------------------

/** Pure sha256 (hex), so the golden hashes below can be the ones recorded before the duct change. */
function sha256Hex(data: Uint8Array): string {
  const primes: number[] = [];
  for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p !== 0)) primes.push(n);
  const frac32 = (x: number) => Math.floor((x - Math.floor(x)) * 4294967296) >>> 0;
  const K = primes.map((p) => frac32(Math.cbrt(p)));
  const H = primes.slice(0, 8).map((p) => frac32(Math.sqrt(p)));
  const len = data.length;
  const padded = new Uint8Array(Math.ceil((len + 9) / 64) * 64);
  padded.set(data);
  padded[len] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 8, Math.floor((len * 8) / 4294967296));
  dv.setUint32(padded.length - 4, (len * 8) >>> 0);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map((v) => v.toString(16).padStart(8, '0')).join('');
}

const widthFor = (kind: TapeKind) => (kind === 'washi' ? 15 : kind === 'duct' ? 48 : 19);
const specFor = (kind: TapeKind, seed: number): TapeSpec =>
  tapeSpec(kind, 70, widthFor(kind), DEFAULT_TAPE_COLORS[kind], seed % 5, seed);

describe('other tape kinds are untouched by the duct scrim tear (golden hashes from before the change)', () => {
  // kind | seed | sha256(profile bytes)[0..16] | sha256(JSON.stringify(spec))[0..16] | ends
  const GOLDEN: [TapeKind, number, string, string, string][] = [
    ['clear', 1, '06c1e2683f0bcec2', '4b14fc69ae131ab7', '1,1'],
    ['clear', 2, '8e2f65db91311529', 'f106c5fcbcbdd15a', '1,1'],
    ['clear', 3, 'a59d0c5991772632', 'a6019c5e09cbe84e', '1,1'],
    ['clear', 7, 'e82c5239dbf59707', 'b1823d2643c6749b', '1,1'],
    ['clear', 11, '43308f6a66a31818', '01b3f172ac843796', '1,1'],
    ['clear', 23, 'e4a473c1dafe692b', '69d2f44145eeb9e7', '1,1'],
    ['masking', 1, '3877ebaffaeeac7a', 'f72548afa3bb9046', '2,2'],
    ['masking', 2, 'd320eed613b56e99', '1c011b3819af2624', '2,2'],
    ['masking', 3, 'a981d3af4f97ce72', 'b80a1851f4efa963', '2,2'],
    ['masking', 7, 'ded5a130fba548a4', '7f4855ad5c36d2df', '2,2'],
    ['masking', 11, '3913bb56082ce848', 'e297b99c32ce73e0', '2,2'],
    ['masking', 23, '34c56bc3cdfe1b4a', '746a22053b6c69be', '0,2'],
    ['washi', 1, 'b9b38a828a71fdfb', '646fd0e36aeb4280', '2,0'],
    ['washi', 2, '4a4231dfcdc96945', '09188da8a8df9472', '2,2'],
    ['washi', 3, '84e19b7bffc87225', 'bdcfc1382b8336c7', '2,2'],
    ['washi', 7, '97462dd78f14c8b5', '80496244c193b39c', '2,0'],
    ['washi', 11, '492aba25b9d5b39c', 'ea58bc34256a36b7', '2,2'],
    ['washi', 23, '23f64a19c53f5b7b', '7efae07e255cb9da', '2,2'],
    ['electrical', 1, 'd9e376f4075d51d2', 'fcdf9bf7374c315c', '0,0'],
    ['electrical', 2, '3688ebf31aaa4ab6', '9078a7c375363feb', '0,3'],
    ['electrical', 3, 'a1361da8fc790c93', '16834b1339aea140', '0,3'],
    ['electrical', 7, 'ebc9f69c82bb1073', 'edac4a10a5d029f3', '0,0'],
    ['electrical', 11, '4c49251bc46014ab', '719f22b7d5e16baf', '3,3'],
    ['electrical', 23, '62e41f7d70cb91c9', '6b4c8cac8ee84940', '3,0'],
  ];

  it('sanity: the sha256 helper matches the known test vector', () => {
    expect(sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  for (const [kind, seed, profileHash, specHash, ends] of GOLDEN) {
    it(`${kind} seed ${seed}: spec and tapeProfile() output are byte-identical to the recorded ones`, () => {
      const spec = specFor(kind, seed);
      expect(spec.ends.join(',')).toBe(ends);
      expect(sha256Hex(new TextEncoder().encode(JSON.stringify(spec))).slice(0, 16)).toBe(specHash);
      const pr = tapeProfile(spec);
      const bytes = new Uint8Array(pr.data.buffer, pr.data.byteOffset, pr.data.byteLength);
      expect(sha256Hex(bytes).slice(0, 16)).toBe(profileHash);
    });
  }

  it('no other tape kind ever gets the scrim tear style', () => {
    for (const kind of ['clear', 'masking', 'washi', 'electrical'] as TapeKind[])
      for (let seed = 1; seed <= 120; seed++) expect(specFor(kind, seed).ends).not.toContain(4);
  });
});

describe('duct tape scrim tear (EndStyle 4)', () => {
  interface DuctEnd { seed: number; side: 0 | 1; ang: number; y: Float32Array; off: Float32Array; fib: Float32Array; data: Float32Array }
  const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);
  const ends: DuctEnd[] = [];
  let totalEnds = 0;
  for (const seed of SEEDS) {
    const spec = specFor('duct', seed);
    const pr = tapeProfile(spec);
    for (const side of [0, 1] as const) {
      totalEnds++;
      if (spec.ends[side] !== 4) continue;
      const y = new Float32Array(pr.n), off = new Float32Array(pr.n), fib = new Float32Array(pr.n);
      for (let i = 0; i < pr.n; i++) {
        y[i] = -pr.halfH + ((i + 0.5) / pr.n) * 2 * pr.halfH;
        off[i] = pr.data[i * 4 + side];
        fib[i] = pr.data[i * 4 + 2 + side];
      }
      ends.push({ seed, side, ang: spec.endAngles[side], y, off, fib, data: pr.data });
    }
  }
  /** end offset with the straight-line tilt removed, and its nearest weft level */
  const resid = (e: DuctEnd) => Array.from(e.off, (o, i) => o - Math.tan(e.ang) * e.y[i]);

  it('about 15 percent of duct ends stay on the scissors style, the others are scrim tears (and nothing else)', () => {
    let scissors = 0, n = 0;
    for (let seed = 1; seed <= 600; seed++)
      for (const e of specFor('duct', seed).ends) {
        n++;
        expect([0, 4]).toContain(e);
        if (e === 0) scissors++;
      }
    expect(scissors / n).toBeGreaterThan(0.11);
    expect(scissors / n).toBeLessThan(0.19);
    expect(ends.length).toBeGreaterThan(totalEnds * 0.7);
  });

  it('the end is nearly straight: a degree or so off square, no slope worth the name', () => {
    for (const e of ends) expect(Math.abs(e.ang)).toBeLessThan(0.07);
    expect(ends.reduce((s, e) => s + Math.abs(e.ang), 0) / ends.length).toBeLessThan(0.03);
    // least-squares slope of the whole end, steps included: about a degree on average, a few at worst
    let sum = 0;
    for (const e of ends) {
      const n = e.y.length;
      const my = e.y.reduce((s, v) => s + v, 0) / n, mo = e.off.reduce((s, v) => s + v, 0) / n;
      let sxy = 0, sxx = 0;
      for (let i = 0; i < n; i++) { sxy += (e.y[i] - my) * (e.off[i] - mo); sxx += (e.y[i] - my) ** 2; }
      const slope = Math.abs(sxy / sxx);
      expect(slope).toBeLessThan(0.16);
      sum += slope;
    }
    expect(sum / ends.length).toBeLessThan(0.05);
  });

  it('is piecewise constant: flat plateaus on at most +-2 weft levels, a handful of risers', () => {
    for (const e of ends) {
      const r = resid(e);
      const lv = r.map((v) => Math.round(v / DUCT_WEFT_MM));
      r.forEach((v, i) => {
        expect(Math.abs(lv[i])).toBeLessThanOrEqual(2);
        expect(Math.abs(v - lv[i] * DUCT_WEFT_MM)).toBeLessThan(0.25); // film ripple only
      });
      let risers = 0;
      for (let i = 1; i < lv.length; i++) if (lv[i] !== lv[i - 1]) risers++;
      expect(risers).toBeLessThanOrEqual(8);
    }
    // and the whole set of ends does have steps (it is a staircase, not a ruler line)
    const withStep = ends.filter((e) => new Set(resid(e).map((v) => Math.round(v / DUCT_WEFT_MM))).size > 1).length;
    expect(withStep).toBeGreaterThan(ends.length * 0.5);
  });

  it('every step is a whole number of weft pitches (one thread, sometimes two)', () => {
    let steps = 0;
    for (const e of ends) {
      const r = resid(e);
      for (let i = 1; i < r.length; i++) {
        const d = r[i] - r[i - 1];
        if (Math.abs(d) < 0.5 * DUCT_WEFT_MM) continue;
        steps++;
        const k = Math.abs(d) / DUCT_WEFT_MM;
        expect(Math.abs(k - Math.round(k))).toBeLessThan(0.2);
        expect([1, 2]).toContain(Math.round(k));
      }
    }
    expect(steps).toBeGreaterThan(20);
  });

  it('threads poke out of only a few percent of the rows, most ends have at least one, lengths are bounded and skewed short', () => {
    let withThread = 0;
    const lengths: number[] = [];
    for (const e of ends) {
      let rows = 0;
      for (const L of e.fib) {
        if (L > 0) {
          rows++;
          lengths.push(L);
          expect(L).toBeGreaterThanOrEqual(0.5 - 1e-6);
          expect(L).toBeLessThanOrEqual(DUCT_FIB_MAX + 1e-6);
        }
      }
      expect(rows / e.fib.length).toBeLessThan(0.12);
      if (rows > 0) withThread++;
    }
    expect(withThread / ends.length).toBeGreaterThan(0.85);
    lengths.sort((a, b) => a - b);
    expect(lengths.length).toBeGreaterThan(0);
    expect(lengths[Math.floor(lengths.length / 2)]).toBeLessThan(DUCT_FIB_MAX / 2); // median under 0.9 mm
    expect(lengths[lengths.length - 1]).toBeGreaterThan(1.2); // but a few longer ones exist
  });

  it('broken threads sit on the warp rows, DUCT_WARP_MM apart', () => {
    const halfH = 24.6, n = 512, phase = 0.3;
    for (let s = 1; s <= 30; s++) {
      const { fib } = scrimEnd(n, halfH, 0, s, phase);
      let i = 0;
      while (i < n) {
        if (fib[i] <= 0) { i++; continue; }
        let j = i;
        while (j + 1 < n && fib[j + 1] > 0) j++;
        const centre = -halfH + (0.5 * (i + j) + 0.5) * ((2 * halfH) / n);
        const k = Math.round(centre / DUCT_WARP_MM - phase);
        expect(Math.abs(centre - (k + phase) * DUCT_WARP_MM)).toBeLessThan(0.2);
        i = j + 1;
      }
    }
  });

  it('is deterministic by seed (and different seeds differ)', () => {
    const a = tapeProfile(specFor('duct', 77)), b = tapeProfile(specFor('duct', 77)), c = tapeProfile(specFor('duct', 78));
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    expect(Array.from(a.data)).not.toEqual(Array.from(c.data));
    expect(Array.from(scrimEnd(512, 24.6, 0.01, 5, 0.2).off)).toEqual(Array.from(scrimEnd(512, 24.6, 0.01, 5, 0.2).off));
  });

  it('keeps a crisp staircase at export scale and a soft one when minified (profile mips)', () => {
    let risers = 0;
    for (const e of ends) {
      const r = resid(e);
      const lv = r.map((v) => Math.round(v / DUCT_WEFT_MM));
      const mips = profileMips(e.data, PROFILE_N);
      for (let i = 1; i < lv.length; i++) {
        if (lv[i] === lv[i - 1]) continue;
        // full resolution: the riser is one sample wide (no sample sits between the two plateaus)
        expect(Math.abs(r[i] - r[i - 1])).toBeGreaterThan(0.8 * DUCT_WEFT_MM);
        // 8 samples per texel: a texel that straddles the riser holds a blend of both plateaus
        if (i % 8 === 0) continue;
        risers++;
        const j = i >> 3;
        const a = e.off[8 * j], b = e.off[8 * j + 7], v = mips[3][j * 4 + e.side];
        expect(v - Math.min(a, b)).toBeGreaterThan(0.05);
        expect(Math.max(a, b) - v).toBeGreaterThan(0.05);
      }
    }
    expect(risers).toBeGreaterThan(10);
  });
  it('the duct shader and the CPU profile agree on the longest thread', () => {
    expect(tapeFS(3)).toContain(`#define FIB_MAX ${DUCT_FIB_MAX.toFixed(1)}`);
    for (let k = 0; k <= 4; k++) expect(tapeFS(k)).toContain(`#define TK ${k}`);
  });
});
describe('duct tape lengthwise rip (GLU-118, CPU side)', () => {
  const longSpec = (seed: number, len = 70) => tapeSpec('duct', len, 50, DEFAULT_TAPE_COLORS.duct, 0, seed, 0.35, undefined, true);
  const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

  it('is off by default: no flag, no longTear key, no edges; the spec equals the one made before', () => {
    for (const seed of SEEDS) {
      const plain = tapeSpec('duct', 70, 50, DEFAULT_TAPE_COLORS.duct, 0, seed);
      expect('longTear' in plain).toBe(false);
      expect(tapeLongEdges(plain)).toBeNull();
      const flagged = longSpec(seed);
      const { longTear, ...rest } = flagged;
      expect(longTear).toBeDefined();
      expect(JSON.stringify(rest)).toBe(JSON.stringify(plain)); // the flag moves no other draw
      expect(Array.from(tapeProfile(flagged).data)).toEqual(Array.from(tapeProfile(plain).data));
    }
  });

  it('other kinds ignore the flag entirely (byte-identical specs)', () => {
    for (const kind of ['clear', 'masking', 'washi', 'electrical'] as TapeKind[])
      for (const seed of [1, 2, 3, 7, 11, 23]) {
        const a = tapeSpec(kind, 70, widthFor(kind), DEFAULT_TAPE_COLORS[kind], seed % 5, seed);
        const b = tapeSpec(kind, 70, widthFor(kind), DEFAULT_TAPE_COLORS[kind], seed % 5, seed, 0.35, undefined, true);
        expect(JSON.stringify(b)).toBe(JSON.stringify(a));
        expect(tapeLongEdges(b)).toBeNull();
      }
  });

  it('picks a small share of seeds, and every flagged strip tears at least one side', () => {
    let hits = 0, both = 0, one = 0;
    for (let seed = 1; seed <= 1000; seed++) if (ductLongTearPick(seed)) hits++;
    expect(hits / 1000).toBeGreaterThan(0.07);
    expect(hits / 1000).toBeLessThan(0.18);
    for (let seed = 1; seed <= 400; seed++) {
      const lt = longSpec(seed).longTear!;
      expect(lt[0] || lt[1]).toBe(true);
      if (lt[0] && lt[1]) both++; else one++;
    }
    expect(one).toBeGreaterThan(both);
    expect(both).toBeGreaterThan(40);
  });

  it('edges exist exactly for the flagged sides, with LONG_EDGE_N samples', () => {
    for (const seed of SEEDS) {
      const spec = longSpec(seed);
      const le = tapeLongEdges(spec)!;
      expect(le.n).toBe(LONG_EDGE_N);
      for (const side of [0, 1]) {
        const e = le.edges[side];
        expect(e !== null).toBe(spec.longTear![side]);
        if (e) { expect(e.off.length).toBe(LONG_EDGE_N); expect(e.fib.length).toBe(LONG_EDGE_N); }
      }
    }
  });

  it('is deterministic by seed, and different seeds and the two sides differ', () => {
    const a = tapeLongEdges(longSpec(5))!, b = tapeLongEdges(longSpec(5))!, c = tapeLongEdges(longSpec(6))!;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
    const both = SEEDS.map((s) => tapeLongEdges(longSpec(s))!).find((l) => l.edges[0] && l.edges[1])!;
    expect(Array.from(both.edges[0]!.fib)).not.toEqual(Array.from(both.edges[1]!.fib));
  });

  it('the edge is mostly straight along x: offsets are warp-pitch levels 0..3 plus a faint lip', () => {
    for (let s = 1; s <= 40; s++) {
      const { off } = ductLongEdge(LONG_EDGE_N, 120, s);
      let risers = 0;
      for (let i = 0; i < off.length; i++) {
        expect(off[i]).toBeGreaterThanOrEqual(0);
        const lv = Math.round(off[i] / DUCT_WARP_MM);
        expect(lv).toBeGreaterThanOrEqual(0);
        expect(lv).toBeLessThanOrEqual(3);
        expect(Math.abs(off[i] - lv * DUCT_WARP_MM)).toBeLessThan(0.2);
        if (i > 0 && Math.abs(off[i] - off[i - 1]) > 0.5 * DUCT_WARP_MM) {
          risers++;
          const k = Math.abs(off[i] - off[i - 1]) / DUCT_WARP_MM;
          expect(Math.abs(k - Math.round(k))).toBeLessThan(0.25);
        }
      }
      expect(risers).toBeLessThanOrEqual(12); // 120 mm, a step every 15+ mm at the very most
    }
  });

  it('carries a dense fringe: stubs at the weft pitch, DUCT_THREAD_MM wide, up to a few mm, skewed short', () => {
    const lengths: number[] = [];
    for (let s = 1; s <= 30; s++) {
      const len = 100;
      const { fib } = ductLongEdge(LONG_EDGE_N, len, s);
      const dx = len / LONG_EDGE_N;
      const centres: number[] = [];
      let i = 0;
      while (i < fib.length) {
        if (fib[i] <= 0) { i++; continue; }
        let j = i;
        while (j + 1 < fib.length && fib[j + 1] > 0) j++;
        const width = (j - i + 1) * dx;
        expect(width).toBeLessThan(0.6); // a thread, not a flap
        for (let k = i; k <= j; k++) {
          expect(fib[k]).toBeGreaterThanOrEqual(0.4 - 1e-6);
          expect(fib[k]).toBeLessThanOrEqual(DUCT_LONG_FIB_MAX + 1e-6);
        }
        lengths.push(fib[i]);
        centres.push(-len / 2 + 0.5 * (i + j + 1) * dx);
        i = j + 1;
      }
      // dense: most weft positions carry a stub (100 mm / 1.7 mm = 59 positions)
      expect(centres.length).toBeGreaterThan(40);
      expect(centres.length).toBeLessThan(62);
      // spacing is a whole number of weft pitches (within jitter)
      for (let k = 1; k < centres.length; k++) {
        const m = (centres[k] - centres[k - 1]) / DUCT_WEFT_MM;
        expect(Math.abs(m - Math.round(m))).toBeLessThan(0.3);
      }
      expect(DUCT_THREAD_MM).toBeLessThan(DUCT_WEFT_MM);
    }
    lengths.sort((a, b) => a - b);
    expect(lengths[Math.floor(lengths.length / 2)]).toBeLessThan(DUCT_LONG_FIB_MAX * 0.5);
    expect(lengths[lengths.length - 1]).toBeGreaterThan(2.5);
  });

  it('spec.tear scales the fringe and the steps; tear 0 gives a clean straight edge', () => {
    const z = ductLongEdge(LONG_EDGE_N, 80, 9, 0);
    expect(Math.max(...z.fib)).toBe(0);
    expect(Math.max(...z.off)).toBe(0);
    const one = ductLongEdge(LONG_EDGE_N, 80, 9, 1), half = ductLongEdge(LONG_EDGE_N, 80, 9, 0.5);
    for (let i = 0; i < one.fib.length; i += 7) expect(half.fib[i]).toBeCloseTo(one.fib[i] * 0.5, 5);
  });

  it('works for any strip length (stubs run to both ends, nothing out of range)', () => {
    for (const len of [8, 30, 250]) {
      const { off, fib } = ductLongEdge(LONG_EDGE_N, len, 3);
      expect(off.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
      expect(fib.every((v) => Number.isFinite(v) && v >= 0 && v <= DUCT_LONG_FIB_MAX + 1e-6)).toBe(true);
    }
  });
});
