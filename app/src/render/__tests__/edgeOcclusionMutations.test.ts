/**
 * Mutation tests of the pure Edge shadow model (docs/EDGE_OCCLUSION.md section 8, "Mutation tests"): each mutation below breaks
 * one thing in a reference re-implementation of the profile; the gate named for it must FAIL on the mutant and every gate must
 * PASS on the unmutated reference (which must equal edgeOcclusion.ts exactly). The shader-side mutations (same list, applied to
 * the served shader text) are in tests/edgeao/mutations.mjs and need lane E1.
 */
import { describe, expect, it } from 'vitest';
import {
  AO_CAP, EO_DH_MIN, EO_E0, EO_G0, EO_H0, EO_RCAP, EO_RK, EO_RMIN, EO_SHIFT0, EO_SHIFTR, EO_SOFTK, EO_TOP, EO_GAMMA,
  discCoverage, edgeOcclusionAo, edgeOcclusionProfile,
} from '../edgeOcclusion';

type Mut = 'none' | 'no-shift' | 'flip-shift' | 'e0-zero' | 'no-ambient' | 'dh-for-h' | 'no-g0' | 'no-clip' | 'double-draw' | 'no-cap';

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

/** A reference re-implementation with one deliberate fault. */
function model(m: Mut) {
  const E0 = m === 'e0-zero' ? 0 : EO_E0;
  const R = (h: number) => clamp(EO_RMIN + EO_RK * Math.sqrt(Math.max(h, 0) + E0), EO_RMIN, EO_RCAP);
  const O0 = (h: number) => (1 - Math.exp(-h / EO_H0)) * (m === 'no-g0' ? 1 : 1 - Math.exp(-h / EO_G0));
  const shift = (h: number, soft: number, tl: number) => {
    if (m === 'no-shift') return 0;
    const r = R(h);
    const s = (EO_SHIFT0 + (EO_SHIFTR * r) / EO_RCAP) * (1 - EO_SOFTK * soft) * Math.min(tl, 1) * r;
    return m === 'flip-shift' ? -s : s;
  };
  /** ao for a pixel: c coverage, dh step, lift, K, inside the card. */
  const ao = (c: number, dh: number, lift: number, K: number, inside = true) => {
    if (!(dh > EO_DH_MIN) || !(K > 0)) return 0;
    if (m !== 'no-clip' && !inside) return 0;
    const h = m === 'dh-for-h' ? dh : dh + lift;
    const n = Math.min(2 * c, EO_TOP) / EO_TOP;
    const raw = O0(h) * Math.pow(n, EO_GAMMA) * K * (m === 'double-draw' ? 2 : 1);
    return m === 'no-cap' ? raw : Math.min(raw, AO_CAP);
  };
  const profile = (h: number, x: number, side: 'shadow' | 'lit', L: { K: number; ambient: number; soft: number; tl: number }) => {
    const r = R(h);
    const sh = shift(h, L.soft, L.tl);
    const c = discCoverage(side === 'shadow' ? x - sh : x + sh, r);
    const a = m === 'no-ambient' ? 1 : L.ambient;
    return 1 - a * ao(c, h, 0, L.K);
  };
  return { R, O0, shift, ao, profile };
}

const LIGHTS: Record<string, { K: number; ambient: number; soft: number; tl: number }> = {
  daylight: { K: 0.85, ambient: 0.45, soft: 0.8, tl: 0.7 },
  evening: { K: 0.85, ambient: 0.25, soft: 0.45, tl: 1 },
  hardKey: { K: 0.85, ambient: 0.25, soft: 0.2, tl: 1 },
};
const SHEETS = [0.138, 0.188, 0.338, 0.488];
const BOARDS = [1.138, 1.838];

// ---- the gates as predicates on a model (true = passes)
type Model = ReturnType<typeof model>;
const GATES: Record<string, (M: Model) => boolean> = {
  /** G2: nothing underneath and the smooth vanish: the ring is 0 at the discard, tiny just above it, and 0 beyond the card edge. */
  G2: (M) => M.ao(1, 0.004, 0, 1) === 0 && M.O0(0.006) < 0.01 && M.ao(1, 0.3, 0, 1, false) === 0,
  /** G4: the shadow side is never shallower than the lit side, and it is deeper than the lit side for a key light. */
  G4: (M) => {
    for (const h of [0.138, 0.338, 1.138]) for (let x = 0; x <= 3; x += 0.05) if (M.profile(h, x, 'shadow', LIGHTS.hardKey) > M.profile(h, x, 'lit', LIGHTS.hardKey) + 1e-12) return false;
    return M.profile(0.338, 0, 'shadow', LIGHTS.hardKey) < M.profile(0.338, 0, 'lit', LIGHTS.hardKey) - 0.05;
  },
  /** G6 (as a formula): the foot is not darker than 0.60 for sheets and 0.30 for boards, under every light. */
  G6: (M) => Object.values(LIGHTS).every((L) => SHEETS.every((h) => M.profile(h, 0.05, 'shadow', L) >= 0.6) && BOARDS.every((h) => M.profile(h, 0.05, 'shadow', L) >= 0.3)),
  /** G7: the lit side of a sheet is at least 0.99 from 0.5 mm under a hard key. */
  G7: (M) => SHEETS.every((h) => M.profile(h, 0.5, 'lit', LIGHTS.hardKey) >= 0.99),
  /** G10: the model equals the shipped TS profile within 0.004 (the GPU gate allows 0.01). */
  G10: (M) => {
    for (const L of Object.values(LIGHTS)) for (const h of [0.138, 0.338, 1.838]) for (const side of ['shadow', 'lit'] as const) for (const x of [0, 0.05, 0.1, 0.3, 0.75, 1.5]) {
      if (Math.abs(M.profile(h, x, side, L) - edgeOcclusionProfile({ h, x, side, ...L })) > 0.004) return false;
    }
    return true;
  },
  /** G16e: a lifted corner (lift 1 mm on a 0.14 mm sheet) has a deeper ring than the flat piece, via h = dh + lift. */
  G16e: (M) => M.ao(1, 0.14, 1, 1) > M.ao(1, 0.14, 0, 1) * 2,
  /** G9/G16c: a ring drawn once: the ring of a printer sheet at the edge is exactly the TS value (no double draw). */
  G9: (M) => Math.abs(M.ao(0.5, 0.138, 0, 0.85) - edgeOcclusionAo(0.5, 0.138, 0, 0.85)) < 1e-12,
  /** G16f: Deep (K 2) never removes more than the cap of the ambient. */
  G16f: (M) => [...SHEETS, ...BOARDS].every((h) => [0, 0.05, 0.3].every((x) => M.profile(h, x, 'shadow', { ...LIGHTS.hardKey, K: 2, ambient: 1 }) >= 1 - AO_CAP - 1e-12)),
};

const MUTANTS: Array<{ mut: Mut; gate: keyof typeof GATES; what: string }> = [
  { mut: 'no-shift', gate: 'G7', what: 'remove the shift: the lit side is darkened (and the ring is symmetric)' },
  { mut: 'flip-shift', gate: 'G4', what: 'flip the shift sign: the shadow side becomes shallower than the lit side' },
  { mut: 'e0-zero', gate: 'G10', what: 'E0 = 0: the ring is narrower (about 0.1 mm for a printer sheet) than the TS reference' },
  { mut: 'no-ambient', gate: 'G6', what: 'drop the ambient factor: a ring on the full light, too dark under a lamp or hard key' },
  { mut: 'dh-for-h', gate: 'G16e', what: 'use dh where h is meant: a lifted corner gets no deeper ring' },
  { mut: 'no-g0', gate: 'G2', what: 'drop the (1 - exp(-h/0.05)) factor: the ring jumps on at the 0.005 mm discard instead of vanishing smoothly' },
  { mut: 'no-clip', gate: 'G2', what: 'drop the clip zeroing: a ring beyond the card edge, on the table' },
  { mut: 'double-draw', gate: 'G9', what: 'double-draw for later light slots: the ring counted twice' },
  { mut: 'no-cap', gate: 'G16f', what: 'drop AO_CAP: a Deep setting removes all the ambient (a black outline)' },
];

describe('the reference model equals edgeOcclusion.ts and passes every gate', () => {
  const M = model('none');
  it('profile and ao agree with the shipped functions', () => {
    for (const L of Object.values(LIGHTS)) for (const h of [0.05, 0.138, 0.338, 1.838]) for (const side of ['shadow', 'lit'] as const) for (const x of [0, 0.1, 0.5, 2]) {
      expect(M.profile(h, x, side, L)).toBeCloseTo(edgeOcclusionProfile({ h, x, side, ...L }), 12);
    }
    for (const c of [0, 0.3, 0.75, 1]) for (const dh of [0.004, 0.01, 0.2, 2]) for (const lift of [0, 0.5]) expect(M.ao(c, dh, lift, 1.3)).toBeCloseTo(edgeOcclusionAo(c, dh, lift, 1.3), 12);
  });
  for (const [name, gate] of Object.entries(GATES)) {
    it(`${name} passes on the unmutated model`, () => expect(gate(M), name).toBe(true));
  }
});

describe('every mutation fails the gate named for it', () => {
  for (const { mut, gate, what } of MUTANTS) {
    it(`${mut} fails ${gate}: ${what}`, () => {
      expect(GATES[gate](model(mut)), `${mut} survived ${gate}`).toBe(false);
    });
  }
  it('every gate of the list has at least one mutant that it catches', () => {
    const caught = new Set(MUTANTS.map((m) => m.gate));
    for (const g of ['G2', 'G4', 'G6', 'G7', 'G10', 'G16e', 'G9', 'G16f']) expect(caught.has(g), g).toBe(true);
  });
});
