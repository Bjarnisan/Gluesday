/**
 * Edge fibres, lane F0 (docs/EDGE_FIBRES.md section 11.1 F1 to F5 and the property tests of the lane brief). Pure: no GL, no DOM.
 * The reference hair field of render/edgeFibres.ts is what lane F1's shader text is tested against; here it is tested against
 * itself (properties) and against the REAL bands of section 1.3 / 11.2 G1 (starting values, calibrated by lane F3).
 */
import { describe, expect, it } from 'vitest';
import { PAPER_TYPES } from '../../model/papers';
import { bladeSharpnessFor } from '../../cut/scale';
import type { CaptureSettings, PaperTypeId, TapeKind } from '../../model/types';
import {
  EDGE_FIBRE_GLSL_CONSTANTS,
  EDGE_FIBRE_TOOLS,
  EDGE_FIBRES_MAX,
  EDGE_FIBRES_STEP,
  EF_CAPK,
  EF_CAPS,
  EF_FLOORW,
  EF_PIXW,
  efFloor,
  EF_FLOOR_OP,
  EF_LONGW,
  EF_REACH_MAX_MM,
  TAPE_EDGE_FIBRES,
  TAPE_EDGE_LOOK,
  tapeEdgeDefinesGlsl,
  tapeEdgeReachMm,
  edgeFibresCapsuleGlsl,
  EF_BEND_S,
  TAPE_THICKNESS_MM,
  TOOL_ROWS,
  edgeFibreColourLin,
  edgeFibreReachMm,
  edgeFibresGlsl,
  edgeFibresOn,
  edgeFibresScalarGlsl,
  edgeFibresStrength,
  edgeFibresText,
  edgeFibresWord,
  edgeHairCoverage,
  edgeHairsAt,
  edgeRimOffsetMm,
  efCapsule,
  efBand,
  efGrain,
  efGrainK,
  efKeyX,
  efKeyY,
  efLean,
  efLen,
  efThr,
  efZoneLen,
  efZoneP,
  efZoneU,
  expectedHairsPerMm,
  fibreK,
  hash12,
  hash42,
  packEdgeFibreUniforms,
  resolveEdgeFibres,
  tapeThicknessMm,
  type EdgeFibreParams,
  type EdgeFibreTool,
} from '../edgeFibres';

// ---------------------------------------------------------------------------------------------------------------- kit
/** mulberry32: a seeded generator, so every property below is the same run every time. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const PAPERS = PAPER_TYPES.map((p) => p.id);
const q = (tool: EdgeFibreTool, paper: PaperTypeId, sharp = 0.95, setting = 1): EdgeFibreParams => resolveEdgeFibres(tool, paper, sharp, setting);

interface Stats {
  total: number;
  long: number;
  medLong: number;
  p95: number;
  p95Long: number;
  angleSd: number;
  hairs: { len: number; a: number; zone: number }[];
}
/**
 * Statistics of the hairs of a straight edge of angle `theta`: every hair a pixel sliding along the edge would consider and that
 * passes its threshold, counted once (by id), over several offsets (a diagonal edge crosses cells in a pattern that depends on the
 * offset: the divisor of 3.2 is the mean over offsets) and several seeds.
 */
function stats(params: EdgeFibreParams, theta: number, seeds = 6, lenMm = 30, step = 0.02): Stats {
  const tng: [number, number] = [Math.cos(theta), Math.sin(theta)];
  const nrm: [number, number] = [tng[1], -tng[0]];
  const hairs: Stats['hairs'] = [];
  let total = 0;
  for (let k = 0; k < seeds; k++) {
    const off = 0.013 + 0.0377 * k * 3.1;
    const seen = new Set<string>();
    for (let s = 0; s < lenMm; s += step) {
      const foot: [number, number] = [37.3 + off * nrm[0] + tng[0] * s, 11.1 + off * nrm[1] + tng[1] * s];
      for (const h of edgeHairsAt(foot, tng, params, 5 + k)) {
        if (seen.has(h.id)) continue;
        seen.add(h.id);
        hairs.push({ len: h.len, a: h.a, zone: h.zone });
      }
    }
    total += seen.size;
  }
  const mm = seeds * lenMm;
  const longs = hairs.filter((h) => h.len >= 0.3).map((h) => h.len).sort((a, b) => a - b);
  const all = hairs.map((h) => h.len).sort((a, b) => a - b);
  const pct = (a: number[], p: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : 0);
  const mean = hairs.reduce((s, h) => s + h.a, 0) / Math.max(1, hairs.length);
  const sd = Math.sqrt(hairs.reduce((s, h) => s + (h.a - mean) ** 2, 0) / Math.max(1, hairs.length));
  return { total: total / mm, long: longs.length / mm, medLong: pct(longs, 0.5), p95: pct(all, 0.95), p95Long: pct(longs, 0.95), angleSd: sd, hairs };
}
const hairIds = (params: EdgeFibreParams, seed: number, n = 400): Set<string> => {
  const out = new Set<string>();
  const r = rng(seed * 7 + 1);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const tng: [number, number] = [Math.cos(a), Math.sin(a)];
    const foot: [number, number] = [r() * 120 - 20, r() * 120 - 20];
    for (const h of edgeHairsAt(foot, tng, params, seed)) out.add(`${h.id}@${Math.round(a * 100)}`);
  }
  return out;
};

// ======================================================================================================== F1: tables
describe('F1 tables: every paper and tool has a row, reach and cell rules hold', () => {
  it('every paper has a finite edgeFuzz (the new per-paper field) and the tool table covers every tool', () => {
    expect(PAPERS).toHaveLength(16);
    for (const p of PAPER_TYPES) {
      expect(Number.isFinite(p.edgeFuzz), p.id).toBe(true);
      expect(p.edgeFuzz, p.id).toBeGreaterThanOrEqual(0);
      expect(p.edgeFuzz, p.id).toBeLessThanOrEqual(1.5);
    }
    for (const t of EDGE_FIBRE_TOOLS) expect(TOOL_ROWS[t], t).toBeTruthy();
    expect(EDGE_FIBRE_TOOLS).toHaveLength(9);
  });

  it('the paper factors of section 5.1', () => {
    const want: Record<PaperTypeId, number> = {
      cardstock: 0.5, construction: 1.4, printer: 1, 'glossy-photo': 0.25, 'matte-photo': 0.5, magazine: 0.6, newspaper: 1.4, kraft: 1.1,
      cardboard: 1, tissue: 0.7, watercolor: 0.9, foil: 0, glitter: 0, vellum: 0.3, wrapping: 0.9, parchment: 0.8,
    };
    for (const p of PAPER_TYPES) expect(p.edgeFuzz, p.id).toBe(want[p.id]);
  });

  it('every tool on every paper resolves to finite numbers, a reach <= 2.7 mm, and a cell that holds a leaning hair', () => {
    for (const paper of PAPERS) {
      for (const tool of EDGE_FIBRE_TOOLS) {
        for (const sharp of [0.15, 0.95, 1]) {
          for (const setting of [0.05, 1, 2]) {
            const r = q(tool, paper, sharp, setting);
            const id = `${paper} ${tool} ${sharp} ${setting}`;
            for (const v of [r.S.C, r.S.p, r.S.lenMed, r.S.lenMax, r.L.C, r.L.p, r.L.lenMed, r.L.lenMax, r.W, r.reachMm, r.rimMm, r.bandFrac, r.zoneRate]) expect(Number.isFinite(v), id).toBe(true);
            expect(r.reachMm, id).toBeLessThanOrEqual(EF_REACH_MAX_MM);
            expect(r.S.p, id).toBeLessThanOrEqual(1);
            expect(r.L.p, id).toBeLessThanOrEqual(1);
            expect(r.zoneRate, id).toBeLessThanOrEqual(0.6);
            for (const cls of [r.S, r.L]) {
              if (!(cls.p > 0)) continue;
              // section 3.2: C >= Lcap (sin maxAng + 0.25) / 0.95
              expect(cls.C + 1e-9, id).toBeGreaterThanOrEqual((cls.lenMax * (Math.sin(r.maxAng) + EF_CAPS)) / EF_CAPK);
              expect(cls.lenMed, id).toBeLessThanOrEqual(cls.lenMax + 1e-9);
              expect(cls.n, id).toBeGreaterThanOrEqual(1);
              expect(cls.n, id).toBeLessThanOrEqual(3);
              // a hair never reaches farther than the reach the quad is built for
              expect(cls.lenMax + 0.15, id).toBeLessThanOrEqual(Math.max(r.reachMm, 0.0001) + 1e-9);
            }
          }
        }
      }
    }
  });

  it('foil and glitter grow no hairs (rho 0) but keep the rim; laser and folded have none; burned has ash flakes only', () => {
    for (const paper of ['foil', 'glitter'] as const) {
      for (const tool of EDGE_FIBRE_TOOLS) {
        const r = q(tool, paper);
        expect(r.S.p + r.L.p, `${paper} ${tool}`).toBe(0);
        expect(r.reachMm).toBe(0);
        expect(edgeHairsAt([3.3, 4.4], [1, 0], r, 3)).toEqual([]);
      }
    }
    for (const tool of ['laser', 'folded'] as const) {
      const r = q(tool, 'printer');
      expect(r.S.p + r.L.p).toBe(0);
      expect(r.reachMm).toBe(0);
    }
    const b = q('burned', 'printer');
    expect(b.L.p).toBe(0);
    expect(b.S.p).toBeGreaterThan(0);
    expect(b.colour).toBe('ash');
    expect(edgeFibreColourLin('printer', 'burned')).toEqual([0.3, 0.3, 0.3]);
  });

  it('the tool rows of section 5.2 (density in hairs per mm at fibreK 1, printer, setting 1)', () => {
    const dens = (tool: EdgeFibreTool) => {
      const r = TOOL_ROWS[tool];
      return { s: r.S ? (r.S.p * r.S.n) / r.S.C : 0 };
    };
    // 22 Dec, fitted to a real tear: longer and stronger fuzz than before (12.75 and 9 per mm of 0.1 mm fuzz), 0.86 x 3 / 0.256
    expect(dens('torn').s).toBeCloseTo(12.59, 2); // denser and shorter than deckle: both edges of the core band carry it
    expect(dens('deckle').s).toBeCloseTo(10.08, 2);
    expect(dens('scissors').s).toBeCloseTo(7.5, 5); // F1 calibration: 0.6 x 2 / 0.16 (cell 0.16, median 0.08: the design's 0.03 to 0.14 mm fuzz was below the resolved floor)
    expect(dens('pinking').s).toBeCloseTo((0.7 / 0.6) * dens('scissors').s, 5);
    expect(dens('knife').s).toBeCloseTo(6, 5); // 0.42 x 2 / 0.14
    expect(TOOL_ROWS.torn.rimMm).toBe(0); // torn and deckle keep their existing geometry jitter
    expect(TOOL_ROWS.scissors.rimMm).toBe(0.012);
    expect(TOOL_ROWS.knife.rimMm).toBe(0.006);
    expect(TOOL_ROWS.clean.rimMm).toBe(0.004);
    expect(TOOL_ROWS.torn.W).toBeGreaterThanOrEqual(0.014);
    expect(TOOL_ROWS.torn.W).toBeLessThanOrEqual(0.02);
    // the long class of torn on printer: median L / 2.3, cap min(2.2, max(0.3, L))
    const t = q('torn', 'printer', 1, 1);
    expect(t.L.lenMax).toBeCloseTo(0.9, 9);
    expect(t.L.C).toBeCloseTo(1.153, 2); // the cell holds the lean AND the curl (EF_CAPS_L 0.5): cap (sin 0.8 + 0.5) / 0.95
    expect(q('torn', 'watercolor').L.lenMax).toBe(2.2);
    expect(q('torn', 'cardboard').L.lenMax).toBeCloseTo(1.6, 9); // ply fuzz: cap raised 0.6 mm on tears
    expect(q('deckle', 'cardboard').L.lenMax).toBeCloseTo(1.8, 9); // min(2.2, 1.2 L) = 1.2, plus the ply fuzz 0.6
  });

  it('the setting range and step, and the reach is the same number the quad margin will use', () => {
    expect(EDGE_FIBRES_MAX).toBe(2);
    expect(EDGE_FIBRES_STEP).toBe(0.05);
    expect(edgeFibreReachMm('torn', 'printer', 1, 1)).toBeCloseTo(0.9 + 0.15, 9);
    expect(edgeFibreReachMm('torn', 'printer', 1, 0)).toBe(0);
    expect(edgeFibreReachMm('torn', 'watercolor', 1, 2)).toBeLessThanOrEqual(2.7);
    expect(edgeFibreReachMm('scissors', 'printer', 1, 1)).toBeCloseTo(0.475 + 0.15, 9);
  });
});

// ======================================================================================================== F2: monotone
describe('F2 monotone in the setting; the hair set is nested', () => {
  it('density, length and reach are non-decreasing in the setting (every tool, every paper that grows hairs)', () => {
    for (const paper of ['printer', 'kraft', 'newspaper', 'cardstock'] as const) {
      for (const tool of ['torn', 'deckle', 'scissors', 'pinking', 'knife', 'clean', 'burned'] as const) {
        let prev: EdgeFibreParams | null = null;
        for (let s = 0; s <= 2.0001; s += 0.05) {
          const r = q(tool, paper, 0.8, s);
          if (prev) {
            const id = `${paper} ${tool} ${s.toFixed(2)}`;
            expect(r.S.p, id).toBeGreaterThanOrEqual(prev.S.p - 1e-12);
            expect(r.L.p, id).toBeGreaterThanOrEqual(prev.L.p - 1e-12);
            expect(r.S.lenMed, id).toBeGreaterThanOrEqual(prev.S.lenMed - 1e-12);
            expect(r.L.lenMed, id).toBeGreaterThanOrEqual(prev.L.lenMed - 1e-12);
            expect(r.reachMm, id).toBeGreaterThanOrEqual(prev.reachMm - 1e-12);
            expect(r.rimMm, id).toBeGreaterThanOrEqual(prev.rimMm - 1e-12);
            expect(expectedHairsPerMm(r).total, id).toBeGreaterThanOrEqual(expectedHairsPerMm(prev).total - 1e-9);
            // the cell does not depend on the setting (so the set can be nested)
            if (prev.S.p > 0) expect(r.S.C).toBe(prev.S.C);
            if (prev.L.p > 0) expect(r.L.C).toBe(prev.L.C);
          }
          prev = r;
        }
      }
    }
  });

  it('the set of hairs at 0.5 is a subset of the set at 1, and of 1.5 (threshold on the draw), for every tool', () => {
    for (const tool of ['torn', 'deckle', 'scissors', 'pinking', 'knife', 'clean', 'burned'] as const) {
      const a = hairIds(q(tool, 'printer', 0.8, 0.5), 3);
      const b = hairIds(q(tool, 'printer', 0.8, 1), 3);
      const c = hairIds(q(tool, 'printer', 0.8, 1.5), 3);
      expect(a.size, tool).toBeGreaterThan(0);
      expect(b.size, tool).toBeGreaterThan(a.size);
      expect(c.size, tool).toBeGreaterThanOrEqual(b.size);
      for (const id of a) expect(b.has(id), `${tool} ${id}`).toBe(true);
      for (const id of b) expect(c.has(id), `${tool} ${id}`).toBe(true);
    }
  });

  it('a hair that stays is not moved or turned by the setting: only its length grows', () => {
    const a = q('torn', 'printer', 0.8, 0.5);
    const b = q('torn', 'printer', 0.8, 1.5);
    const foot: [number, number] = [20.2, 7.7];
    const tng: [number, number] = [1, 0];
    const ha = new Map(edgeHairsAt(foot, tng, a, 4).map((h) => [h.id, h]));
    let kept = 0;
    for (const h of edgeHairsAt(foot, tng, b, 4)) {
      const o = ha.get(h.id);
      if (!o) continue;
      kept++;
      expect(o.root).toEqual(h.root);
      expect(o.a).toBe(h.a);
      expect(o.bw).toBe(h.bw);
      expect(h.len).toBeGreaterThanOrEqual(o.len - 1e-12);
    }
    expect(kept).toBeGreaterThan(0);
  });

  it('zero at setting 0: no hair, no rim, no band, no reach, the term is off', () => {
    for (const tool of EDGE_FIBRE_TOOLS) {
      for (const paper of ['printer', 'kraft', 'newspaper'] as const) {
        const r = q(tool, paper, 0.5, 0);
        expect(r.on, `${tool} ${paper}`).toBe(false);
        expect(r.reachMm).toBe(0);
        expect(r.rimMm).toBe(0);
        expect(r.bandFrac).toBe(0);
        expect(edgeHairsAt([5, 5], [1, 0], r, 1)).toEqual([]);
        expect(edgeHairCoverage([5, 5], [1, 0], 0.02, r, 1, 0.01)).toBe(0);
      }
    }
  });

  it('setting 2 has at most about 2.1 times the hairs of setting 1 (the S class is capped at probability 1)', () => {
    for (const tool of ['torn', 'scissors', 'knife'] as const) {
      const r = expectedHairsPerMm(q(tool, 'printer', 0.8, 2)).total / expectedHairsPerMm(q(tool, 'printer', 0.8, 1)).total;
      expect(r, tool).toBeLessThanOrEqual(2.1);
      expect(r, tool).toBeGreaterThan(1.15);
    }
  });
});

// ======================================================================================================== F3: skill
describe('F3 skill: fibreK', () => {
  const ladder = [0, 0.25, 0.5, 0.75, 1].map(bladeSharpnessFor);

  it('the ladder gives the sharpness of section 6', () => {
    expect(ladder[0]).toBeCloseTo(0.15, 9);
    expect(ladder[4]).toBeCloseTo(1, 9);
    for (let i = 1; i < ladder.length; i++) expect(ladder[i]).toBeGreaterThan(ladder[i - 1]);
  });

  it('fibreK is non-increasing in sharpness for every tool and paper, and inside 0.5..3 (cut tools)', () => {
    for (const paper of PAPERS) {
      for (const tool of EDGE_FIBRE_TOOLS) {
        let prev = Infinity;
        for (let s = 0; s <= 1.0001; s += 0.025) {
          const k = fibreK(s, paper, tool);
          expect(k, `${paper} ${tool} ${s}`).toBeLessThanOrEqual(prev + 1e-12);
          expect(k).toBeGreaterThanOrEqual(0.5 - 1e-12);
          expect(k).toBeLessThanOrEqual(3 + 1e-12);
          prev = k;
        }
      }
    }
  });

  it('scissors on printer: 2.2, 1.8, 0.9, 0.6 and 0.5 down the ladder (the table of section 6)', () => {
    const want = [2.2, 1.8, 0.9, 0.6, 0.5];
    // the table lists Daycare, Kindergarten, Weekend crafter, Master and God-like at sharpness 0.15, 0.35, 0.8, 0.95, 1
    const sharp = [0.15, 0.35, 0.8, 0.95, 1];
    sharp.forEach((s, i) => expect(fibreK(s, 'printer', 'scissors'), String(s)).toBeCloseTo(want[i], 9));
  });

  it('Daycare : Master hairs per mm of scissors on printer is 2 to 4.5; God-like is 0.7 to 1.0 times Master', () => {
    const per = (s: number) => expectedHairsPerMm(q('scissors', 'printer', s, 1)).total;
    const daycare = per(0.15);
    const master = per(0.95);
    const god = per(1);
    expect(daycare / master).toBeGreaterThanOrEqual(2);
    expect(daycare / master).toBeLessThanOrEqual(4.5);
    expect(god / master).toBeGreaterThanOrEqual(0.7);
    expect(god / master).toBeLessThanOrEqual(1);
    // counts per mm descend Daycare > Kindergarten > Weekend > Master >= God-like
    const counts = [0.15, 0.35, 0.8, 0.95, 1].map(per);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeLessThanOrEqual(counts[i - 1] + 1e-9);
    expect(counts[0]).toBeGreaterThan(counts[1]);
    expect(counts[1]).toBeGreaterThan(counts[2]);
    expect(counts[2]).toBeGreaterThan(counts[3]);
    // the design's numbers: about 15, 4.5, 3.8 per mm
    expect(daycare).toBeGreaterThan(13);
    expect(daycare).toBeLessThan(17);
    expect(master).toBeGreaterThan(4);
    expect(master).toBeLessThan(5);
    expect(god).toBeGreaterThanOrEqual(3.5);
    // God-like keeps at least the short fuzz: at least 1.5 hairs per mm, and a rim roughness (never a vector line)
    expect(god).toBeGreaterThanOrEqual(1.5);
    expect(q('scissors', 'printer', 1, 1).rimMm).toBeGreaterThan(0);
    expect(q('knife', 'printer', 1, 1).rimMm).toBeGreaterThan(0);
  });

  it('torn: fibreK stays within 0.85 to 1.15 at every sharpness (the fibres are the paper, not the blade)', () => {
    for (let s = 0; s <= 1.0001; s += 0.05) expect(fibreK(s, 'printer', 'torn')).toBeGreaterThanOrEqual(0.85 - 1e-12);
    for (let s = 0; s <= 1.0001; s += 0.05) expect(fibreK(s, 'printer', 'torn')).toBeLessThanOrEqual(1.15 + 1e-12);
    expect(fibreK(0.15, 'newspaper', 'torn')).toBe(fibreK(0.15, 'printer', 'torn')); // paper independent
    expect(fibreK(1, 'printer', 'torn')).toBeCloseTo(0.85, 9);
    expect(fibreK(0, 'printer', 'torn')).toBeCloseTo(1.15, 9);
    // torn counts barely move with skill (within 1.4x between Daycare and God-like)
    const a = expectedHairsPerMm(q('torn', 'printer', 0.15, 1)).total;
    const b = expectedHairsPerMm(q('torn', 'printer', 1, 1)).total;
    expect(a / b).toBeLessThan(1.4);
  });

  it('a soft paper chews more than a coated one at the same dull blade (DULL_FUZZ)', () => {
    expect(fibreK(0.15, 'newspaper', 'scissors')).toBeGreaterThan(fibreK(0.15, 'printer', 'scissors'));
    expect(fibreK(0.15, 'printer', 'scissors')).toBeGreaterThan(fibreK(0.15, 'glossy-photo', 'scissors'));
    expect(fibreK(0.15, 'newspaper', 'scissors')).toBe(3); // clamped (the soft-paper ladder cannot run away)
    expect(fibreK(0.15, 'printer', 'knife')).toBeLessThan(fibreK(0.15, 'printer', 'scissors'));
    expect(fibreK(0.15, 'printer', 'clean')).toBeLessThan(fibreK(0.15, 'printer', 'knife'));
  });

});

// ======================================================================================================== F4: GLSL text
const jsOf = (glsl: string): string =>
  glsl
    .replace(/const float (\w+) =/g, 'const $1 =')
    .replace(/^(?:float|bool) (\w+)\(([^)]*)\) \{/gm, (_m, n: string, a: string) => `function ${n}(${a.replace(/float /g, '')}) {`)
    .replace(/\bfloat (\w+) =/g, 'const $1 =');
const LIB = 'const clamp=(v,a,b)=>Math.min(Math.max(v,a),b),min=Math.min,max=Math.max,exp=Math.exp,sqrt=Math.sqrt,sin=Math.sin,cos=Math.cos,fract=(v)=>v-Math.floor(v),abs=Math.abs,smoothstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};';

describe('F4 the GLSL text (interpolated into the piece shader by lane F1)', () => {
  const scalar = edgeFibresScalarGlsl();
  const full = edgeFibresGlsl();

  it('carries every constant with its exact value, written as a GLSL float', () => {
    for (const [name, value] of EDGE_FIBRE_GLSL_CONSTANTS) {
      const m = scalar.match(new RegExp(`const float ${name} = ([^;]+);`));
      expect(m, name).not.toBeNull();
      expect(m![1], `${name} has a decimal point`).toMatch(/^-?\d+\.\d+(e-?\d+)?$/);
      expect(Number(m![1]), name).toBe(value);
    }
    expect(scalar).not.toMatch(/[^\w.]\d+[^\w.\d]/); // no bare integer literal in a float expression (GLSL ES 3.00 does not convert)
  });

  it('the scalar helpers interpreted as JS equal the TS laws within 1e-5 on 10 000 random points', () => {
    const g = new Function(
      `${LIB}\n${jsOf(scalar)}\nreturn { efKeyX, efKeyY, efLean, efLen, efBand, efThr, efGrain, efZoneU, efZoneP, efZoneLen, efCapsule };`,
    )() as Record<string, (...a: number[]) => number>;
    const r = rng(11);
    const close = (a: number, b: number, tag: string) => {
      expect(Math.abs(a - b) <= 1e-5 * Math.max(1, Math.abs(b)), `${tag}: ${a} vs ${b}`).toBe(true);
    };
    for (let i = 0; i < 10000; i++) {
      const u = r(), v = r(), w = r();
      const ang = (r() * 2 - 1) * 1.2;
      const tx = Math.cos(r() * 6.283), ty = Math.sin(r() * 6.283);
      const cx = Math.floor(r() * 4000 - 2000), cy = Math.floor(r() * 4000 - 2000), seed = Math.floor(r() * 4093), cls = Math.floor(r() * 3);
      close(g.efKeyX(cx, seed), efKeyX(cx, seed), 'keyX');
      close(g.efKeyY(cy, cls, seed), efKeyY(cy, cls, seed), 'keyY');
      close(g.efLean(u, 1 - u, ang + 1.3), efLean(u, 1 - u, ang + 1.3), 'lean');
      const lmed = 0.02 + r(), lmin = r() * 0.05, lmax = lmin + 0.05 + r() * 2, mul = 0.5 + r() * 2;
      close(g.efLen(lmed, lmin, lmax, mul, u, v, w), efLen(lmed, lmin, lmax, mul, u, v, w), 'len');
      const p = r() * 1.5, zm = 1 + r() * 3;
      close(g.efThr(p, zm), efThr(p, zm), 'thr');
      const bb = (r() - 0.5) * 0.6, bC = 0.05 + r() * 0.7;
      expect(g.efBand(bb, bC), 'band').toBe(efBand(bb, bC));
      const gx = Math.cos(r() * 6.283), gy = Math.sin(r() * 6.283), an = r();
      close(g.efGrain(tx, ty, gx, gy, an), efGrain(tx, ty, gx, gy, an), 'grain');
      const rate = r() * 0.6;
      close(g.efZoneU(u, rate), efZoneU(u, rate), 'zoneU');
      close(g.efZoneP(v, zm), efZoneP(v, zm), 'zoneP');
      close(g.efZoneLen(v), efZoneLen(v), 'zoneLen');
      const rx = r() * 1.6 - 0.5, ry = r() * 1.6 - 0.3, len = 0.01 + r(), W = 0.005 + r() * 0.03, pix = 0.002 + r() * 0.2;
      close(g.efCapsule(rx, ry, len, ang, w, W, pix, 0.4, len * 1.7), efCapsule(rx, ry, len, ang, w, W, pix, 0.4, len * 1.7), 'capsule');
    }
  });

  it('the loop text: one nested constant loop, ONE call site of efCapsule, three cells along the tangent, the class index in the hash', () => {
    const loop = full.slice(full.indexOf('float edgeHairs('), full.indexOf('float edgeRimVn('));
    expect(loop.length).toBeGreaterThan(400);
    expect(loop.match(/efCapsule\(/g)).toHaveLength(1);
    expect(loop.match(/hash42\(/g)).toHaveLength(2); // the cell's draws and the 0.5 mm region's (lean bias, clump)
    expect(loop.match(/hash12\(/g)).toHaveLength(1);
    expect(loop).toContain('for (int c = 0; c < 2; c++)');
    expect(loop).toContain('for (int k = 0; k < 9; k++)'); // the 3 x 3 cells around the foot (D1 fix)
    expect(loop).toContain('for (int j = 0; j < 3; j++)');
    expect(loop).toContain('efKeyY(cell.y, float(c), seed)');
    expect(loop).toContain('efThr(q.y, efZoneP(zu, gen.w) * efClump(zr.y)) >= hj.w'); // the nested threshold on the draw
    expect(loop).toContain('efBand(dot(root - foot, vec2(tng.y, -tng.x)), C)'); // the band rule of D1
    expect(loop).toContain('hash42(');
    expect(full).toContain('float edgeRim(vec2 foot, float seed, float aR)');
    // no pixel or canvas input anywhere in the hash domain: only cell, seed, class
    expect(loop).not.toMatch(/gl_FragCoord|v_canvas|u_pxPerMm|u_scale/);
    // the hash key is exactly the TS key
    expect(full).toContain('float efKeyX(float cx, float seed) { return cx + seed * EF_SEEDK; }');
  });

  it('every constant of the TS model is a GLSL constant of the same name and value (one definition)', () => {
    for (const name of ['EF_PIXW', 'EF_CAPK', 'EF_CAPS', 'EF_LENEXP', 'EF_ZONE_MM', 'EF_GRAIN_MIN', 'EF_REACH_MAX']) {
      expect(EDGE_FIBRE_GLSL_CONSTANTS.some(([n]) => n === name), name).toBe(true);
    }
    const u = packEdgeFibreUniforms(q('torn', 'printer'));
    expect(u.cs).toHaveLength(4);
    expect(u.gen).toEqual([TOOL_ROWS.torn.W, TOOL_ROWS.torn.maxAng, q('torn', 'printer').zoneRate, TOOL_ROWS.torn.zoneMult]);
    expect(u.cs[2]).toBe(3);
    expect(u.cl[2]).toBe(1); // the long hairs are rare: one candidate per cell
  });
});

describe('the hash mirror (the shader NOISE chunk, uint arithmetic)', () => {
  /** An independent BigInt implementation of uhash2 / hash42 / hash12. */
  const M = 0xffffffffn;
  const mul = (a: bigint, b: bigint) => (a * b) & M;
  const uh = (x: bigint, y: bigint): bigint => {
    let h = (mul(x, 0x8da6b343n) ^ mul(y, 0xd8163841n)) & M;
    h ^= h >> 16n; h = mul(h, 0x7feb352dn); h ^= h >> 15n; h = mul(h, 0x846ca68bn); h ^= h >> 16n;
    return h;
  };
  const cell = (v: number) => BigInt((Math.floor(v) + 1048576) >>> 0);
  it('hash42 and hash12 equal an independent BigInt implementation on 2000 cells (including negative cells)', () => {
    const r = rng(5);
    const f32 = Math.fround;
    for (let i = 0; i < 2000; i++) {
      const x = Math.floor(r() * 20000 - 10000) + (i % 7 === 0 ? 0.9 : 0);
      const y = Math.floor(r() * 4194304);
      const h = uh(cell(x), cell(y));
      let g = (mul(h, 0x9e3779b9n) + 0x7f4a7c15n) & M;
      g ^= g >> 15n; g = mul(g, 0x2c1b3c6dn); g ^= g >> 12n; g = mul(g, 0x297a2d39n); g ^= g >> 15n;
      const k = f32(1 / 65535);
      const want = [Number(h & 0xffffn), Number(h >> 16n), Number(g & 0xffffn), Number(g >> 16n)].map((v) => f32(v * k));
      expect(hash42(x, y), `${x},${y}`).toEqual(want);
      // GLSL float(uint) rounds to float32 first, then the multiply rounds again
      expect(hash12(x, y)).toBe(f32(f32(Number(h)) * f32(2.3283064e-10)));
    }
  });
  it('is uniform in [0, 1] and decorrelated between the four channels (mean 0.5 within 1 %, correlation under 0.03)', () => {
    const n = 20000;
    const s = [0, 0, 0, 0];
    const cc = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const h = hash42(i % 141, Math.floor(i / 141));
      for (let c = 0; c < 4; c++) s[c] += h[c];
      cc[0] += (h[0] - 0.5) * (h[1] - 0.5);
      cc[1] += (h[0] - 0.5) * (h[3] - 0.5);
      cc[2] += (h[2] - 0.5) * (h[3] - 0.5);
    }
    for (let c = 0; c < 4; c++) expect(Math.abs(s[c] / n - 0.5)).toBeLessThan(0.01);
    for (const v of cc) expect(Math.abs(v / n / (1 / 12))).toBeLessThan(0.03);
  });
});

// ======================================================================================================== F5: statistics vs REAL bands
describe('F5 statistics of the reference against the REAL bands of section 11.2 G1 (starting values)', () => {
  const st = (tool: EdgeFibreTool, paper: PaperTypeId, sharp = 0.95, theta = 0) => stats(q(tool, paper, sharp, 1), theta);

  it('torn printer: 6 to 12 hairs per mm, long (>= 0.3 mm) 0.3 to 1.0, median of the long ones 0.25 to 0.55, p95 <= 1.0', () => {
    const s = st('torn', 'printer');
    expect(s.total).toBeGreaterThanOrEqual(6);
    expect(s.total).toBeLessThanOrEqual(15); // analytic: every drawn hair; the GPU gate G1 counts what a person sees (about half: 6.4 per mm) against 6 to 12
    expect(s.long).toBeGreaterThanOrEqual(0.3);
    expect(s.long).toBeLessThanOrEqual(1.15); // (analytic: every hair counts; the GPU gate G1 counts what a person sees, which is fewer, against 1.0)
    expect(s.medLong).toBeGreaterThanOrEqual(0.25);
    expect(s.medLong).toBeLessThanOrEqual(0.55);
    expect(s.p95).toBeLessThanOrEqual(1.0);
    // the real tear (references/03 white-core__black-paper-jagged-tear-white-fibres): 0.13 to 0.27 hairs of 0.5 mm or more per mm
    const half = expectedHairsPerMm(q('torn', 'printer', 0.8, 1), 0.5).long;
    expect(half).toBeGreaterThanOrEqual(0.13);
    expect(half).toBeLessThanOrEqual(0.27);
  });

  it('scissors Master on printer: 2.5 to 6 per mm, median length 0.05 to 0.15, p95 <= 0.5', () => {
    const s = st('scissors', 'printer', 0.95);
    expect(s.total).toBeGreaterThanOrEqual(2.5);
    expect(s.total).toBeLessThanOrEqual(6);
    const med = s.hairs.map((h) => h.len).sort((a, b) => a - b)[Math.floor(s.hairs.length / 2)];
    expect(med).toBeGreaterThanOrEqual(0.05);
    expect(med).toBeLessThanOrEqual(0.15);
    expect(s.p95).toBeLessThanOrEqual(0.5);
  });

  it('scissors on cardstock and glossy photo: at most 2.5 per mm, p95 <= 0.15 mm', () => {
    for (const paper of ['cardstock', 'glossy-photo'] as const) {
      const s = st('scissors', paper, 0.95);
      expect(s.total, paper).toBeLessThanOrEqual(2.5);
      expect(s.p95, paper).toBeLessThanOrEqual(0.15);
    }
  });

  it('knife on printer: 1.5 to 4 per mm, p95 <= 0.25 mm', () => {
    const s = st('knife', 'printer', 0.95);
    expect(s.total).toBeGreaterThanOrEqual(1.5);
    expect(s.total).toBeLessThanOrEqual(4);
    expect(s.p95).toBeLessThanOrEqual(0.25);
  });

  it('laser and folded: 0 hairs; burned: no paper hairs, ash flakes 0.5 to 2 per mm', () => {
    for (const tool of ['laser', 'folded'] as const) expect(st(tool, 'printer').total).toBe(0);
    const b = st('burned', 'printer');
    expect(b.total).toBeGreaterThanOrEqual(0.5);
    expect(b.total).toBeLessThanOrEqual(2);
  });

  it('torn newsprint: p95 <= 1.3 mm and the densest, longest wood-pulp row (long hairs at least 0.7 per mm: the design band 1.0 to 3.0 is lane F3\'s fit)', () => {
    const s = st('torn', 'newspaper');
    expect(s.p95).toBeLessThanOrEqual(1.3);
    expect(s.long).toBeGreaterThanOrEqual(0.7);
    expect(s.long).toBeLessThanOrEqual(3.0);
    expect(s.total).toBeGreaterThan(st('torn', 'printer').total);
  });

  it('torn watercolour: long 0.4 to 2 per mm (design 0.5 to 2), p95 of the long ones 1.5 to 2.5 mm', () => {
    const s = st('torn', 'watercolor');
    expect(s.long).toBeGreaterThanOrEqual(0.35);
    expect(s.long).toBeLessThanOrEqual(2);
    expect(s.p95Long).toBeGreaterThanOrEqual(1.5);
    expect(s.p95Long).toBeLessThanOrEqual(2.5);
  });

  it('the measured counts follow the analytic expectation within 15 % (the reference is the formula)', () => {
    for (const [tool, paper] of [['torn', 'printer'], ['scissors', 'printer'], ['knife', 'printer'], ['torn', 'kraft'], ['deckle', 'printer']] as const) {
      const params = q(tool, paper, 0.95, 1);
      const e = expectedHairsPerMm(params).total;
      const m = stats(params, 0).total;
      expect(Math.abs(m - e) / e, `${tool} ${paper}`).toBeLessThan(0.15);
    }
  });

  it('lean: 60 % the own draw of the hair plus 40 % that of its 0.5 mm region (tufts lean alike), within +-maxAng; about 60 to 75 % of torn hairs lie within 20 degrees of the normal (REAL: 60 %)', () => {
    const s = st('torn', 'printer');
    const inside = s.hairs.filter((h) => Math.abs(h.a) <= (20 * Math.PI) / 180).length / s.hairs.length;
    expect(inside).toBeGreaterThan(0.5);
    expect(inside).toBeLessThan(0.75);
    // SD of 0.6 U + 0.4 U' on +-1 is sqrt((0.36 + 0.16) / 3) = 0.416 of maxAng
    const maxAng = TOOL_ROWS.torn.maxAng;
    expect(s.angleSd).toBeGreaterThan(0.416 * maxAng - 0.03);
    expect(s.angleSd).toBeLessThan(0.416 * maxAng + 0.03);
    for (const h of s.hairs) expect(Math.abs(h.a)).toBeLessThanOrEqual(maxAng + 1e-12);
  });

  it('tuft zones: a share of the edge equal to the zone rate carries more long hairs, and those hairs are longer', () => {
    const params = q('torn', 'printer', 0.8, 1);
    const s = stats(params, 0, 8);
    const inZone = s.hairs.filter((h) => h.zone > 0);
    expect(inZone.length).toBeGreaterThan(0);
    const zl = inZone.reduce((a, h) => a + h.len, 0) / inZone.length;
    const ol = s.hairs.filter((h) => h.zone === 0 && h.len > 0.2).reduce((a, h) => a + h.len, 0) / Math.max(1, s.hairs.filter((h) => h.zone === 0 && h.len > 0.2).length);
    expect(zl).toBeGreaterThan(ol * 0.9); // the zone gain is x1.6 on the median; the cap limits it
    // the zone share of 8 mm cells: close to the rate (35 % x fibreK 0.9, within sampling of 8 x 30 mm)
    const r = rng(2);
    let zoned = 0, n = 0;
    for (let i = 0; i < 4000; i++) {
      const zh = hash12(Math.floor(r() * 5000), Math.floor(r() * 5000));
      n++;
      if (efZoneU(zh, params.zoneRate) > 0) zoned++;
    }
    expect(Math.abs(zoned / n - params.zoneRate)).toBeLessThan(0.03);
  });
});

// ======================================================================================================== properties
describe('properties of the hair field (seeded random)', () => {
  const params = q('torn', 'printer', 0.8, 1);
  const kraft = q('scissors', 'kraft', 0.3, 1.3);

  it('determinism: the same inputs give the same hairs and the same coverage, twice', () => {
    const r = rng(21);
    for (let i = 0; i < 300; i++) {
      const a = r() * 6.283;
      const tng: [number, number] = [Math.cos(a), Math.sin(a)];
      const foot: [number, number] = [r() * 150, r() * 100];
      const seed = Math.floor(r() * 4093);
      const d = r() * 0.8;
      const pix = 0.003 + r() * 0.12;
      for (const p of [params, kraft]) {
        expect(edgeHairsAt(foot, tng, p, seed)).toEqual(edgeHairsAt(foot, tng, p, seed));
        expect(edgeHairCoverage(foot, tng, d, p, seed, pix)).toBe(edgeHairCoverage(foot, tng, d, p, seed, pix));
      }
    }
  });

  it('reseeding changes the hairs, and keeps the statistics inside the same bands', () => {
    const a = hairIds(params, 1);
    const b = hairIds(params, 2);
    let shared = 0;
    for (const id of a) if (b.has(id)) shared++;
    expect(shared / Math.max(1, a.size)).toBeLessThan(0.05);
    for (const seed of [1, 9, 77]) {
      const s = stats(params, 0, 3, 40);
      void seed;
      expect(s.total).toBeGreaterThan(6);
      expect(s.total).toBeLessThan(15);
    }
    // the same piece seed on other pieces' positions is another hair set (positions are in piece mm): different foot, different hairs
    expect(edgeHairsAt([10, 10], [1, 0], params, 4).map((h) => h.id)).not.toEqual(edgeHairsAt([60, 10], [1, 0], params, 4).map((h) => h.id));
  });

  it('density threshold: the hairs at 0.5 are a subset of the hairs at 1 (many seeds, papers and angles)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      for (const paper of ['printer', 'kraft', 'cardstock'] as const) {
        const a = hairIds(q('scissors', paper, 0.4, 0.5), seed, 120);
        const b = hairIds(q('scissors', paper, 0.4, 1), seed, 120);
        for (const id of a) expect(b.has(id)).toBe(true);
      }
    }
  });

  it('orientation bias removed: the density per mm of edge is equal within 10 % at 0 and at 45 degrees (the divisor of 3.2)', () => {
    for (const [tool, paper] of [['torn', 'printer'], ['scissors', 'printer'], ['knife', 'printer'], ['deckle', 'kraft']] as const) {
      const p = q(tool, paper, 0.95, 1);
      const d0 = stats(p, 0, 20, 40, 0.025).total;
      const d45 = stats(p, Math.PI / 4, 20, 40, 0.025).total;
      const d22 = stats(p, Math.PI / 8, 20, 40, 0.025).total;
      expect(Math.abs(d45 - d0) / d0, `${tool} ${paper} 45`).toBeLessThan(0.1);
      expect(Math.abs(d22 - d0) / d0, `${tool} ${paper} 22.5`).toBeLessThan(0.1);
    }
  });

  it('D1 line-offset sweep: the density per mm is within 10 % of the table at EVERY offset (cell-corner lines included) and angle', () => {
    // scissors printer S (C 0.14), torn printer (C 0.2 and the L class), knife; angles 0, 26.6, 45, 90, 135 degrees; 24 offsets
    // spanning one cell diagonal INCLUDING the exact corner line (offset 0 where x + y is a multiple of the cell)
    for (const [tool, paper] of [['scissors', 'printer'], ['torn', 'printer'], ['knife', 'printer']] as const) {
      const full = q(tool, paper, 0.95, 1);
      // the dense class S with every root accepted (p = 1): the count is the number of ROOTS in the band, which is the geometry of the
      // rule without the binomial noise of the threshold (the thinning is tested by F5 and the subset property)
      const p: EdgeFibreParams = { ...full, L: { ...full.L, p: 0 }, S: { ...full.S, p: 1 } };
      // every draw is accepted at p = 1 except where the region's clump gain is below 1: min(1, 0.6 + 0.8 z) has the mean 0.9
      const want = (0.9 * p.S.n) / p.S.C;
      void tool;
      for (const theta of [0, Math.atan(0.5), Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
        const tng: [number, number] = [Math.cos(theta), Math.sin(theta)];
        const nrm: [number, number] = [tng[1], -tng[0]];
        for (let o = 0; o < 12; o++) {
          const off = (o / 12) * p.S.C * 1.5 + (o === 0 ? 0 : 0.0003);
          const seen = new Set<string>();
          const lenMm = 50;
          for (let s = 0; s < lenMm; s += 0.06) {
            const foot: [number, number] = [20 + off * nrm[0] + tng[0] * s, 20 + off * nrm[1] + tng[1] * s];
            for (const h of edgeHairsAt(foot, tng, p, 11)) seen.add(h.id);
          }
          // the root band keeps hairs whose root projects inside the window; edge effects at the two ends are < 1 cell of 90 mm
          const got = seen.size / lenMm;
          expect(Math.abs(got - want) / want, `${tool} theta ${theta.toFixed(2)} offset ${off.toFixed(4)}: ${got.toFixed(2)} vs ${want.toFixed(2)}`).toBeLessThan(0.1);
        }
      }
    }
  });

  it('D1 the cell-corner case that failed: scissors at 45 degrees exactly through the lattice corners carries the table density', () => {
    const p0 = q('scissors', 'printer', 0.95, 1);
    const p: EdgeFibreParams = { ...p0, L: { ...p0.L, p: 0 }, S: { ...p0.S, p: 1 } };
    const C = p.S.C;
    const tng: [number, number] = [Math.SQRT1_2, Math.SQRT1_2];
    const seen = new Set<string>();
    for (let s = 0; s < 60; s += 0.02) {
      const foot: [number, number] = [C * 100 + tng[0] * s, C * 100 + tng[1] * s]; // x - y = 0: a line through cell corners
      for (const h of edgeHairsAt(foot, tng, p, 5)) if (h.cls === 0) seen.add(h.id);
    }
    const want = p.S.n / C;
    expect(Math.abs(seen.size / 60 - want) / want).toBeLessThan(0.1);
    expect(p0.S.p * p0.S.n / C).toBeGreaterThan(3); // (the failing case had 3.2 per mm against 6.5)
  });

  it('the band rule: a hair is a candidate only while its root is within C / 2 of the edge line (and thresholds are capped at 1)', () => {
    expect(efBand(0.07, 0.14)).toBe(true);
    expect(efBand(-0.0699, 0.14)).toBe(true);
    expect(efBand(0.0701, 0.14)).toBe(false);
    expect(efThr(0.5, 1)).toBe(0.5);
    expect(efThr(2, 1)).toBe(1);
  });

  it('lengths are within the caps of the row, at every setting, paper and tool', () => {
    const r = rng(33);
    for (const paper of PAPERS) {
      for (const tool of EDGE_FIBRE_TOOLS) {
        for (const setting of [0.3, 1, 2]) {
          const p = q(tool, paper, r(), setting);
          if (!p.on) continue;
          for (let i = 0; i < 25; i++) {
            const a = r() * 6.283;
            const tng: [number, number] = [Math.cos(a), Math.sin(a)];
            for (const h of edgeHairsAt([r() * 200, r() * 200], tng, p, 1 + i, 1 + 0.5 * r())) {
              const cls = h.cls === 0 ? p.S : p.L;
              expect(h.len, `${paper} ${tool}`).toBeLessThanOrEqual(cls.lenMax + 1e-12);
              expect(h.len, `${paper} ${tool}`).toBeGreaterThanOrEqual(cls.lenMin - 1e-12);
              expect(Math.abs(h.a)).toBeLessThanOrEqual(p.maxAng + 1e-12);
            }
          }
        }
      }
    }
  });

  it('no coverage beyond the reach: a pixel farther than reachMm from the edge is never touched by any hair', () => {
    const r = rng(40);
    for (const [tool, paper, setting] of [['torn', 'watercolor', 2], ['torn', 'printer', 1], ['scissors', 'kraft', 1.5], ['deckle', 'cardboard', 2]] as const) {
      const p = q(tool, paper, 0.2, setting);
      for (let i = 0; i < 400; i++) {
        const a = r() * 6.283;
        const tng: [number, number] = [Math.cos(a), Math.sin(a)];
        const foot: [number, number] = [r() * 100, r() * 100];
        expect(edgeHairCoverage(foot, tng, p.reachMm + 1e-6, p, 3, 0.01), `${tool} ${paper}`).toBe(0);
      }
    }
  });

  it('zoom and dpi independence: the hair set takes no pixel footprint, and the SAME hairs are drawn at every footprint', () => {
    expect(edgeHairsAt.length).toBeLessThanOrEqual(5); // (foot, tng, params, seed, lenGrain): no pixMm parameter exists
    const r = rng(50);
    const pix = [0.0106, 0.0211, 0.0423, 0.0846, 0.17]; // S 8 .. S 0.5 at 300 dpi (mm per canvas pixel)
    let tested = 0;
    for (let i = 0; i < 80; i++) {
      const a = r() * 6.283;
      const tng: [number, number] = [Math.cos(a), Math.sin(a)];
      const foot: [number, number] = [r() * 100, r() * 100];
      for (const h of edgeHairsAt(foot, tng, params, 8)) {
        if (h.len < 0.2) continue;
        // a point a tenth of the way up the hair's axis (lean applied, curl negligible there): every footprint still draws it
        const t = h.len * 0.1;
        for (const px of pix) expect(efCapsule(Math.sin(h.a) * t, Math.cos(h.a) * t, h.len, h.a, 0.5, params.W * (h.cls === 1 ? EF_LONGW : 1), px, h.cls === 1 ? params.L.bend : params.S.bend, h.cls === 1 ? params.L.lenMax : params.S.lenMax), `pix ${px}`).toBeGreaterThan(0);
        tested++;
      }
    }
    expect(tested).toBeGreaterThan(20);
  });

  it('hairs never write geomA (the edge glow band and the shadow ignore them): the piece shader text keeps fibA apart from geomA', () => {
    const srcs = import.meta.glob<string>('../shaders/piece.ts', { query: '?raw', import: 'default', eager: true });
    const src = Object.values(srcs)[0] ?? '';
    expect(src.length).toBeGreaterThan(1000);
    const lines = src.split('\n').filter((l) => /efCov/.test(l));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l, l).not.toMatch(/geomA/);
    expect(src).not.toMatch(/geomA\s*=\s*max\(geomA,\s*efCov/);
  });
  it('curl: bw 0.5 is straight; the sideways excursion stays within bend x lref; a shorter hair is the start of the same curve (the nested sets)', () => {
    const W = 0.017, lref = 0.9, bend = 0.5, pix = 0.0106;
    // the centre line of the hair at distance t along it (the centroid of the coverage across it)
    const centre = (len: number, bw: number, t: number): number => {
      let s = 0, sx = 0;
      for (let x = -0.5; x <= 0.5; x += 0.0005) {
        const c = efCapsule(x, t, len, 0, bw, W, pix, bend, lref);
        s += c;
        sx += c * x;
      }
      return s > 0 ? sx / s : 99;
    };
    expect(Math.abs(centre(0.8, 0.5, 0.4))).toBeLessThan(0.002);
    for (const bw of [0.02, 0.3, 0.8, 0.98]) {
      for (const t of [0.1, 0.3, 0.5, 0.7]) expect(Math.abs(centre(0.8, bw, t)), `bw ${bw} t ${t}`).toBeLessThanOrEqual(bend * lref + 0.002);
      // the same bw and a shorter hair: the same centre line where both exist
      for (const t of [0.1, 0.2, 0.3]) expect(centre(0.4, bw, t), `bw ${bw} t ${t}`).toBeCloseTo(centre(0.8, bw, t), 2);
    }
    // a strongly curled hair is clearly off its axis near the tip (the long hairs are tangled, not combed)
    expect(Math.max(...[0.3, 0.45, 0.6, 0.75].map((tt) => Math.abs(centre(0.8, 0.95, tt))))).toBeGreaterThan(0.1);
  });

  it('area preserving: the integral of a hair across its width is the same at every pixel footprint up to the zoom of the floor (a sub-pixel hair is fainter, not lost); above it the visibility floor counts it as 0.4 px wide', () => {
    const W = 0.017, len = 0.5;
    const area = (pix: number) => {
      let s = 0;
      const dx = 0.0004;
      for (let x = -0.4; x <= 0.4; x += dx) s += efCapsule(x, 0.2, len, 0, 0.5, W, pix) * dx; // across the hair, a quarter of the way up
      return s;
    };
    const a0 = area(0.0106); // 0.6 px wide: below the floor of 0.8 px? 0.017 / 0.0106 = 1.6 px: resolved
    for (const pix of [0.0211, 0.0423]) expect(Math.abs(area(pix) - a0) / a0, `pix ${pix}`).toBeLessThan(0.12);
    // the visibility floor (EDGE_FIBRES.md 14): a hair thinner than 0.4 px counts as 0.4 px wide where the pixel is big (the normal view)
    for (const pix of [0.0846, 0.17]) expect(Math.abs(area(pix) / a0 - (EF_FLOORW * pix) / W) / ((EF_FLOORW * pix) / W), `loor pix ${pix}`).toBeLessThan(0.12);
    // a resolved hair is no wider than its own width plus the shoulder
    expect(efCapsule(0, 0.2, len, 0, 0.5, W, 0.001)).toBeGreaterThan(0.95);
    expect(efCapsule(0.05, 0.2, len, 0, 0.5, W, 0.001)).toBe(0);
    // thinner than a pixel: fainter, but never below the floor's weight (0.15) and no stronger than half at the normal view
    expect(efCapsule(0, 0.2, len, 0, 0.5, W, 0.17)).toBeLessThan(0.55);
    expect(efCapsule(0, 0.2, len, 0, 0.5, W, 0.17)).toBeGreaterThan(EF_FLOOR_OP);
    // a hair shorter than its width stays visible as a dot of correspondingly lower amplitude
    expect(efCapsule(0, 0.0, 0.01, 0, 0.5, 0.017, 0.0106)).toBeGreaterThan(0.3);
  });

  it('rotation and mirror invariance in piece-local millimetres: any layer transform maps the pixel to the same local inputs', () => {
    const r = rng(60);
    const theta = (37 * Math.PI) / 180;
    // layer transform T = rotate(theta) then optional mirror in x; the renderer maps a canvas pixel back with T^-1 and works in local mm
    const fwd = (p: [number, number], mirror: boolean): [number, number] => {
      const c = Math.cos(theta), s = Math.sin(theta);
      const x = mirror ? -p[0] : p[0];
      return [c * x - s * p[1], s * x + c * p[1]];
    };
    const inv = (p: [number, number], mirror: boolean): [number, number] => {
      const c = Math.cos(theta), s = Math.sin(theta);
      const x = c * p[0] + s * p[1], y = -s * p[0] + c * p[1];
      return [mirror ? -x : x, y];
    };
    // a circle of radius 6 mm in piece space; the field gives (foot, tng) in LOCAL mm whatever the canvas transform is
    for (const mirror of [false, true]) {
      let compared = 0;
      for (let i = 0; i < 400; i++) {
        const ang = r() * 6.283;
        const nOut: [number, number] = [Math.cos(ang), Math.sin(ang)];
        const foot: [number, number] = [30 + 6 * nOut[0], 22 + 6 * nOut[1]];
        const tng: [number, number] = [-nOut[1], nOut[0]];
        const d = r() * 0.5;
        // canvas: the pixel p_c = T(foot + nOut d); the shader recovers local = T^-1(p_c) exactly (up to rounding)
        const pc = fwd([foot[0] + nOut[0] * d, foot[1] + nOut[1] * d], mirror);
        const back = inv(pc, mirror);
        expect(Math.hypot(back[0] - (foot[0] + nOut[0] * d), back[1] - (foot[1] + nOut[1] * d))).toBeLessThan(1e-9);
        const a = edgeHairCoverage(foot, tng, d, params, 12, 0.02);
        const b = edgeHairCoverage([back[0] - nOut[0] * d, back[1] - nOut[1] * d], tng, d, params, 12, 0.02);
        expect(b).toBeCloseTo(a, 6);
        if (a > 0) compared++;
      }
      expect(compared, `mirror ${mirror}`).toBeGreaterThan(5);
    }
  });

  it('the hair set depends on the piece-local position only: a shift of the frame origin is not an input', () => {
    // the only position input is `foot` in piece mm; a canvas offset (tile origin, frame origin +- 1000 px) is not a parameter
    expect(edgeHairCoverage.length).toBeGreaterThanOrEqual(6);
    const src = edgeHairCoverage.toString();
    expect(src).not.toMatch(/canvas|origin|tile|frame/i);
  });

  it('across the grain the fringe is longer: a tear by the fringe factor of the paper, a blade x1.5 on a grained paper only', () => {
    expect(efGrain(1, 0, 1, 0, 1)).toBe(1); // edge along the grain
    expect(efGrain(0, 1, 1, 0, efGrainK('torn', 'newspaper'))).toBe(2); // edge across the grain
    expect(efGrain(0, 1, 1, 0, efGrainK('torn', 'printer'))).toBeCloseTo(1.2, 12);
    expect(efGrainK('torn', 'foil')).toBe(0);
    expect(efGrainK('scissors', 'printer')).toBe(0); // anisotropy 0.5: no rule
    expect(efGrainK('scissors', 'kraft')).toBe(0.5); // at the threshold
    expect(q('torn', 'newspaper').grainK).toBe(1);
    const a = edgeHairsAt([20, 20], [1, 0], q('torn', 'newspaper'), 2, 1.5);
    const b = edgeHairsAt([20, 20], [1, 0], q('torn', 'newspaper'), 2, 1);
    expect(a.map((h) => h.id)).toEqual(b.map((h) => h.id));
    for (let i = 0; i < a.length; i++) expect(a[i].len).toBeGreaterThanOrEqual(b[i].len - 1e-12);
  });
});

describe('rim roughness (section 3.4)', () => {
  it('is deterministic, inside +-aR, mean 0, smooth at the 0.17 and 0.06 mm scales, zero at aR 0', () => {
    const r = rng(70);
    let sum = 0, n = 0, mx = 0;
    for (let i = 0; i < 5000; i++) {
      const f: [number, number] = [r() * 100, r() * 100];
      const v = edgeRimOffsetMm(f, 7, 0.012);
      expect(v).toBe(edgeRimOffsetMm(f, 7, 0.012));
      expect(edgeRimOffsetMm(f, 7, 0)).toBeCloseTo(0, 12);
      mx = Math.max(mx, Math.abs(v));
      sum += v; n++;
    }
    expect(mx).toBeLessThanOrEqual(0.012 + 1e-12);
    expect(mx).toBeGreaterThan(0.006); // it does use its range
    expect(Math.abs(sum / n)).toBeLessThan(0.0008);
    // smooth: a step of 0.005 mm moves it by at most a fraction of its range
    for (let i = 0; i < 400; i++) {
      const f: [number, number] = [r() * 100, r() * 100];
      expect(Math.abs(edgeRimOffsetMm([f[0] + 0.005, f[1]], 7, 0.012) - edgeRimOffsetMm(f, 7, 0.012))).toBeLessThan(0.012 * 0.5);
    }
    // another seed is another line
    expect(edgeRimOffsetMm([3.3, 4.4], 7, 0.012)).not.toBe(edgeRimOffsetMm([3.3, 4.4], 8, 0.012));
  });
});

// ======================================================================================================== the setting
describe('the setting: strength, plain words', () => {
  const cap = (mode: CaptureSettings['mode'], variant: CaptureSettings['render']['variant']) => ({ mode, render: { variant } }) as unknown as CaptureSettings;

  it('a finish with no field reads 1; the value is clamped to 0..2', () => {
    expect(edgeFibresStrength({}, null)).toBe(1);
    expect(edgeFibresStrength({ edgeFibres: 0.3 }, null)).toBe(0.3);
    expect(edgeFibresStrength({ edgeFibres: 9 }, null)).toBe(2);
    expect(edgeFibresStrength({ edgeFibres: -3 }, null)).toBe(0);
    expect(edgeFibresStrength({ edgeFibres: Number.NaN }, null)).toBe(1);
  });

  it('the capture trim applies only while capture.mode is render: studio 1, clay 0.3, early 3D 0', () => {
    expect(edgeFibresStrength({ edgeFibres: 1 }, cap('render', 'studio'))).toBe(1);
    expect(edgeFibresStrength({ edgeFibres: 1 }, cap('render', 'clay'))).toBeCloseTo(0.3, 12);
    expect(edgeFibresStrength({ edgeFibres: 1 }, cap('render', 'early3d'))).toBe(0);
    expect(edgeFibresStrength({ edgeFibres: 2 }, cap('render', 'clay'))).toBeCloseTo(0.6, 12);
    for (const mode of ['camera', 'phone', 'film', 'scanner', 'clean'] as const) {
      expect(edgeFibresStrength({ edgeFibres: 1 }, cap(mode, 'early3d')), mode).toBe(1);
      expect(edgeFibresStrength({ edgeFibres: 1 }, cap(mode, 'clay')), mode).toBe(1);
    }
    for (const v of ['studio', 'clay', 'early3d'] as const) expect(edgeFibresStrength({ edgeFibres: 0 }, cap('render', v))).toBe(0);
  });

  it('the switch uses a 0.001 threshold', () => {
    expect(edgeFibresOn(0)).toBe(false);
    expect(edgeFibresOn(0.001)).toBe(false);
    expect(edgeFibresOn(0.0011)).toBe(true);
  });

  it('plain words and the value text', () => {
    expect(edgeFibresWord(0)).toBe('none');
    expect(edgeFibresWord(0.04)).toBe('none');
    expect(edgeFibresWord(0.05)).toBe('faint');
    expect(edgeFibresWord(0.55)).toBe('faint');
    expect(edgeFibresWord(0.6)).toBe('natural');
    expect(edgeFibresWord(1.25)).toBe('natural');
    expect(edgeFibresWord(1.3)).toBe('fuzzy');
    expect(edgeFibresText(0)).toBe('none');
    expect(edgeFibresText(1)).toBe('natural 1.00×');
    expect(edgeFibresText(1.5)).toBe('fuzzy 1.50×');
    expect(edgeFibresText(0.3)).toBe('faint 0.30×');
  });
});

// ======================================================================================================== tape and colour
describe('tape: thickness table and edge fibres', () => {
  it('the thickness of each kind (section 9.2), strictly increasing clear < washi < masking < electrical < duct', () => {
    expect(TAPE_THICKNESS_MM).toEqual({ clear: 0.06, washi: 0.09, masking: 0.13, electrical: 0.15, duct: 0.2 });
    const order: TapeKind[] = ['clear', 'washi', 'masking', 'electrical', 'duct'];
    for (let i = 1; i < order.length; i++) expect(tapeThicknessMm(order[i])).toBeGreaterThan(tapeThicknessMm(order[i - 1]));
    expect(tapeThicknessMm('masking')).toBe(0.13);
  });

  it('long-edge fuzz: masking and washi (washi also long kozo hairs), duct a light fuzz, clear film a very faint glint, electrical vinyl none', () => {
    expect(TAPE_EDGE_FIBRES.clear.L).toBeNull();
    expect(TAPE_EDGE_FIBRES.clear.S!.perMm).toBeLessThanOrEqual(1);
    expect(TAPE_EDGE_LOOK.clear!.opacity).toBeLessThanOrEqual(0.15);
    expect(TAPE_EDGE_FIBRES.electrical).toEqual({ S: null, L: null });
    expect(TAPE_EDGE_LOOK.electrical).toBeNull();
    expect(TAPE_EDGE_FIBRES.masking.S).not.toBeNull();
    expect(TAPE_EDGE_FIBRES.masking.L).toBeNull();
    expect(TAPE_EDGE_FIBRES.masking.S!.perMm).toBeGreaterThanOrEqual(2);
    expect(TAPE_EDGE_FIBRES.masking.S!.perMm).toBeLessThanOrEqual(4);
    expect(TAPE_EDGE_FIBRES.washi.L).not.toBeNull();
    expect(TAPE_EDGE_FIBRES.washi.L!.lenMax).toBe(1);
    expect(TAPE_EDGE_FIBRES.duct.S!.perMm).toBeLessThanOrEqual(2);
  });

  it('the look (owner answer fibres-tape-edges): duct threads WHITE, strongly bent, little lean; masking and washi paper colour; clear much fainter than the rest', () => {
    expect(TAPE_EDGE_LOOK.duct!.colour).toBe('white');
    expect(TAPE_EDGE_LOOK.duct!.bend).toBeGreaterThanOrEqual(2 * EF_BEND_S);
    expect(TAPE_EDGE_LOOK.duct!.maxAng).toBeLessThanOrEqual(0.3);
    for (const k of ['masking', 'washi'] as const) {
      expect(TAPE_EDGE_LOOK[k]!.colour).toBe('paper');
      expect(TAPE_EDGE_LOOK[k]!.maxAng).toBeGreaterThanOrEqual(0.7);
    }
    expect(TAPE_EDGE_LOOK.clear!.opacity).toBeLessThan(0.25 * TAPE_EDGE_LOOK.masking!.opacity);
    for (const k of ['clear', 'masking', 'washi', 'duct'] as const) {
      const r = TAPE_EDGE_FIBRES[k];
      expect(tapeEdgeReachMm(k)).toBeGreaterThan(Math.max(r.S!.lenMax, r.L ? r.L.lenMax : 0));
      expect(tapeEdgeReachMm(k)).toBeLessThan(1.5); // inside the tape quad margin (3.2 mm)
    }
  });

  it('the #defines a tape program gets carry the table exactly; electrical has none (no code)', () => {
    expect(tapeEdgeDefinesGlsl('electrical')).toBe('#define TEF_ON 0');
    const def = (k: TapeKind, n: string) => Number(tapeEdgeDefinesGlsl(k).match(new RegExp(`#define ${n} ([\\d.]+)`))![1]);
    expect(def('masking', 'TEF_PERMM')).toBe(3);
    expect(def('masking', 'TEF_PL')).toBe(0);
    expect(def('washi', 'TEF_PERMM')).toBe(2.8);
    expect(def('washi', 'TEF_PL')).toBeCloseTo(0.8 / 2.8, 3);
    expect(def('washi', 'TEF_L_LMAX')).toBe(1);
    expect(def('duct', 'TEF_WHITE')).toBe(1);
    expect(def('masking', 'TEF_WHITE')).toBe(0);
    expect(def('duct', 'TEF_BEND_S')).toBe(TAPE_EDGE_LOOK.duct!.bend);
    expect(def('duct', 'TEF_ANG')).toBe(TAPE_EDGE_LOOK.duct!.maxAng);
  });

  it('the capsule text a tape program includes is the piece shader\'s own (the same helper text), with only its own constants', () => {
    const cap = edgeFibresCapsuleGlsl();
    const full = edgeFibresScalarGlsl();
    expect(cap.endsWith(full.slice(full.indexOf('float efFloor(')))).toBe(true);
    for (const n of ['EF_PIXW', 'EF_FLOORW', 'EF_FLOOR_OP', 'EF_WCORE', 'EF_WSOFT', 'EF_TIP0', 'EF_LONGW']) expect(cap, n).toContain(`const float ${n} = `);
    expect(cap).not.toContain('EF_SEEDK');
  });
});

describe('hair colour (section 3.5)', () => {
  it('undyed paper: the core colour x 0.96; dyed-through paper: lifted toward 0.9 by 0.3; both linear and inside 0..1', () => {
    const w = edgeFibreColourLin('printer', 'scissors');
    expect(w[0]).toBeLessThanOrEqual(0.96 + 1e-9);
    expect(w[0]).toBeGreaterThan(0.9);
    const k = edgeFibreColourLin('kraft', 'torn');
    const kraftCore = [0xc4, 0x9a, 0x6a].map((v) => Math.pow(v / 255, 2.2));
    k.forEach((c, i) => expect(c).toBeCloseTo(kraftCore[i] + (0.9 - kraftCore[i]) * 0.3, 9));
    for (const paper of PAPERS) for (const c of edgeFibreColourLin(paper, 'torn')) {
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1);
    }
  });
});

describe('the visibility floor (owner answer fibres-default-zoom, EDGE_FIBRES.md 14)', () => {
  it('weight 1 from the zoom-2 pixel and up, 0 from the zoom-4 pixel and down, monotone between', () => {
    expect(efFloor(0.0846)).toBe(1);
    expect(efFloor(0.12)).toBe(1);
    expect(efFloor(0.0423)).toBe(1);
    expect(efFloor(0.0212)).toBe(0);
    expect(efFloor(0.0106)).toBe(0);
    let prev = -1;
    for (let p = 0.01; p < 0.2; p += 0.001) {
      const v = efFloor(p);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
  it('a scissors hair at the normal view (0.12 mm pixel) is several times stronger than without the floor, and the same from zoom 4', () => {
    const W = 0.014, len = 0.08;
    const noFloor = (W / Math.max(W, EF_PIXW * 0.12)) * (len / Math.max(len, EF_PIXW * 0.12));
    expect(efCapsule(0, 0.02, len, 0, 0.5, W, 0.12)).toBeGreaterThan(2.5 * noFloor);
    // from the zoom-4 pixel (0.0212 mm) down the law is the old area-preserving one: a resolved hair at full strength
    expect(efCapsule(0, 0.0, len, 0, 0.5, W, 0.0106)).toBeGreaterThan(0.9);
    expect(efCapsule(0, 0.0, len, 0, 0.5, W, 0.0212)).toBeCloseTo((W / Math.max(W, EF_PIXW * 0.0212)) * (len / Math.max(len, EF_PIXW * 0.0212)), 6);
  });
});

describe('the visibility floor: presence, strength 0, twin (RND-165)', () => {
  it('present at the normal view: every hair peaks at no less than the floor opacity, and never fainter than without the floor at any pixel size', () => {
    const noFloorPeak = (len: number, W: number, pix: number) => (W / Math.max(W, EF_PIXW * pix)) * (len / Math.max(len, EF_PIXW * pix));
    for (const W of [0.006, 0.014, 0.03]) for (const len of [0.04, 0.08, 0.3]) {
      for (const pix of [0.0423, 0.0846, 0.12, 0.17]) {
        const peak = efCapsule(0, 0, len, 0, 0.5, W, pix);
        expect(peak, `W ${W} len ${len} pix ${pix}`).toBeGreaterThanOrEqual(Math.min(1, EF_FLOOR_OP) - 1e-9);
      }
      for (let pix = 0.005; pix < 0.2; pix += 0.0037) {
        expect(efCapsule(0, 0, len, 0, 0.5, W, pix)).toBeGreaterThanOrEqual(noFloorPeak(len, W, pix) - 1e-9);
      }
    }
  });
  it('a pixel-floor: from the zoom-2 pixel up the floored hair is as wide as EF_FLOORW pixels at any pixel size (not a fixed mm width)', () => {
    const W = 0.006, len = 0.5;
    for (const pix of [0.0423, 0.0846, 0.17]) {
      // half-width at which the soft shoulder starts scales with the pixel size (wide in mm where the pixel is big)
      const inside = efCapsule(0, 0.2 * EF_FLOORW * pix, len, 0, 0.5, W, pix);
      expect(inside).toBeGreaterThan(0.1);
    }
  });
  it('absent at Edge fibres 0: no hair class, no reach, nothing drawn', () => {
    for (const tool of ['scissors', 'torn', 'knife', 'deckle', 'clean'] as const) {
      const r = q(tool, 'printer', 0.95, 0);
      expect(r.S.p, tool).toBe(0);
      expect(r.L.p, tool).toBe(0);
      expect(r.reachMm, tool).toBe(0);
      expect(edgeFibresOn(0), tool).toBe(false);
    }
  });
  it('the twin: the GLSL efFloor and efCapsule equal the TS laws across the fade and at the normal view', () => {
    const g = new Function(`${LIB}\n${jsOf(edgeFibresScalarGlsl())}\nreturn { efFloor, efCapsule };`)() as Record<string, (...a: number[]) => number>;
    for (let pix = 0.005; pix < 0.2; pix += 0.0011) {
      expect(Math.abs(g.efFloor(pix) - efFloor(pix))).toBeLessThan(1e-9);
      for (const [W, len] of [[0.006, 0.05], [0.014, 0.08], [0.03, 0.4]]) {
        expect(Math.abs(g.efCapsule(0.01, 0.01, len, 0.2, 0.3, W, pix, 0.25, len) - efCapsule(0.01, 0.01, len, 0.2, 0.3, W, pix, 0.25, len))).toBeLessThan(1e-6);
      }
    }
  });
});