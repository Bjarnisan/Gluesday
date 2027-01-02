/**
 * Die / laser cut. Scissors v2 design section 9 (laser) and the printadjust laser contract: a machine, so skill is
 * the SET-UP (focus, power, speed, registration), not a hand.
 *
 *  - kerf: the beam burns a groove of width k; the piece edge sits k/2 inside the beam path (subject + m - k/2),
 *    holes grow by k/2. Applied here on a distance field AFTER the region's island filtering (amendment g), with
 *    the web opening: webs narrower than webMin burn away (opening at webMin / 2);
 *  - registration: the print and the cut are off by a sheet-wide offset (registration(s) x U(.5, 1) along the grain
 *    + a sheet-seeded angle);
 *  - incomplete stretches (10 mm arc cells): the beam did not cut through, the piece was torn free there, the edge
 *    stands proud by k/2 with a fibrous jitter (.05 + .07 b mm at .4 mm wavelength, full grain factor);
 *  - second-pass stretches: a re-cut moved the edge .05-.2 mm into the paper over 5-30 mm, with steps at both ends;
 *  - corner over-burn: the head dwelt at turns >= 60 deg and burned a small bite (radius k/2 + (.12 + .15 b) x
 *    physics, x dose).
 * God-like: kerf .75 x the paper's kerf, registration .03 x physics, nothing else (dev from subject + m - k/2 mean
 * <= .03 mm, max <= .1 mm).
 *
 * The set-up comes from laserSetupLite (local mirror of the printadjust contract laserSetup; TODO switch to
 * model/laser.ts laserSetup when it lands). Meta: kerfMm, registrationMm, laserIncomplete, laserSecondPass,
 * webMinMm; the full LaserCutMeta rides on the result as `laser` (CutResult has no typed slot yet: handoff).
 */
import type { CutResult } from '../build/types';
import type { Vec2 } from '../model/types';
import { area, bounds, removeSelfIntersections, resample, signedArea, smoothRing, type Ring } from '../geometry/polygon';
import { rasterizeCoverage } from '../geometry/raster';
import { sdfFromCoverage } from '../geometry/edt';
import { marchingSquares } from '../geometry/contour';
import { LoopNoise } from '../geometry/noise';
import { analyzeRaw } from './path';
import { grainFactor, type ToolContext } from './context';
import { hash32, hashU01, ladderToResearch } from './scale';
import { toolSkill } from './toolRegion';

/** Kerf of a sharp, focused beam per paper (mm; printadjust contract kerf0). */
export const KERF0_MM: Readonly<Record<string, number>> = {
  cardstock: 0.15,
  'cardstock-ribbed': 0.15,
  'cardstock-canvas': 0.15,
  construction: 0.14,
  printer: 0.12,
  'glossy-photo': 0.18,
  'matte-photo': 0.15,
  magazine: 0.12,
  newspaper: 0.12,
  kraft: 0.15,
  cardboard: 0.2,
  tissue: 0.1,
  watercolor: 0.15,
  foil: 0.15,
  glitter: 0.18,
  vellum: 0.12,
  wrapping: 0.12,
  parchment: 0.13,
  recycled: 0.15,
  crepe: 0.12,
  washi: 0.12,
  laid: 0.13,
  linen: 0.15,
  greyboard: 0.22,
  'watercolor-smooth': 0.15,
  'watercolor-rough': 0.16,
};

/** The laser set-up of a cut (printadjust contract laserSetup, the parts the cut needs). */
export interface LaserSetup {
  /** Ladder value and badness b = 1 - r. */
  ladder: number;
  badness: number;
  physics: number;
  human: number;
  kerfMm: number;
  registrationMm: number;
  /** Incomplete-cut probability per 10 mm arc cell and per 100 mm. */
  incompletePerCell: number;
  incompletePer100: number;
  /** Probability that the sheet got a second pass. */
  secondPassShare: number;
  webMinMm: number;
  /** Corner over-burn dose (0 = none). */
  cornerDose: number;
}

/**
 * Laser set-up at ladder value s on a paper (sheet seed reserved for the sheet-wide draws). Mirrors the printadjust
 * contract: kerf0 x physics x (1 + 1.8 b), registration .03 x physics + 2.47 b^2.5, incomplete .15 b^2 per cell,
 * second pass .6 b^2, web min (.2 + .3 b) x physics, corner dose (.1 + .6 b) x human. With kerf0 = .15 (cardstock)
 * this gives the design table: s 0 / .25 / .5 / .75 / 1 -> kerf .42 / .352 / .217 / .15 / .112 mm.
 */
export function laserSetupLite(s: number, paper: string | undefined, _sheetSeed = 0, physics?: number, human?: number): LaserSetup {
  const ladder = Math.min(1, Math.max(0, Number.isFinite(s) ? s : 0.5));
  const r = ladderToResearch(ladder);
  const b = 1 - r;
  const t = toolSkill({ skill: r, ladder, human, physics });
  const kerf0 = (paper && KERF0_MM[paper]) || 0.15;
  return {
    ladder,
    badness: b,
    physics: t.ps,
    human: t.h,
    kerfMm: kerf0 * t.ps * (1 + 1.8 * b),
    registrationMm: 0.03 * t.ps + 2.47 * Math.pow(b, 2.5),
    incompletePerCell: 0.15 * b * b,
    incompletePer100: 1.5 * b * b,
    secondPassShare: 0.6 * b * b,
    webMinMm: (0.2 + 0.3 * b) * t.ps,
    cornerDose: b > 0 ? (0.1 + 0.6 * b) * t.h : 0,
  };
}
/** printadjust-compatible name (sCut = ladder value). */
export const laserSetup = (sCut: number, seed = 0, paper = 'cardstock'): LaserSetup => laserSetupLite(sCut, paper, seed);

/** What the laser did to one piece (printadjust contract LaserCutMeta). */
export interface LaserCutMeta {
  setup: LaserSetup;
  kerfMm: number;
  registration: { dxMm: number; dyMm: number; scale: number };
  incomplete: { ring: number; startMm: number; lengthMm: number }[];
  secondPass: { dxMm: number; dyMm: number; rotDeg: number; through: boolean } | null;
}

/** Kerf offset (k/2 inward) plus the web opening (webs narrower than w burn away), on a distance field. */
function kerfAndOpen(rings: Ring[], mm: number, kerfMm: number, webMm: number): Ring[] {
  const b = bounds(rings);
  if (!isFinite(b.minX)) return [];
  const pad = 1 * mm;
  const W = b.maxX - b.minX + 2 * pad, H = b.maxY - b.minY + 2 * pad;
  // the distance field is linear across the edge, so interpolated contours stay well under .02 mm at .1-.15 mm cells;
  // at most ~.7 M cells
  const cell = Math.max(0.5, 0.1 * mm, Math.sqrt((W * H) / 0.7e6));
  const gw = Math.ceil(W / cell) + 1, gh = Math.ceil(H / cell) + 1;
  const gx0 = b.minX - pad, gy0 = b.minY - pad;
  const cov = rasterizeCoverage(rings, gw, gh, gx0, gy0, 1 / cell);
  const D = sdfFromCoverage(cov, gw, gh, 1, 'both'); // cells, + inside
  const k2 = (0.5 * kerfMm * mm) / cell, w2 = (0.5 * webMm * mm) / cell;
  let G: Float32Array;
  if (w2 > 0.75 && w2 > k2) {
    // opening: E = {D >= w/2}; final = within (w - k)/2 of E. Soft coverage of E for a sub-cell distance.
    const covE = new Float32Array(gw * gh);
    for (let i = 0; i < covE.length; i++) covE[i] = Math.min(1, Math.max(0, 0.5 + D[i] - w2));
    const SE = sdfFromCoverage(covE, gw, gh, 1, 'both');
    G = new Float32Array(gw * gh);
    for (let i = 0; i < G.length; i++) G[i] = SE[i] + (w2 - k2);
  } else {
    G = new Float32Array(gw * gh);
    for (let i = 0; i < G.length; i++) G[i] = D[i] - k2;
  }
  const raw = marchingSquares(G, gw, gh, 0, { ox: gx0 + 0.5 * cell, oy: gy0 + 0.5 * cell, cell });
  // drop crumbs (the region already filtered islands and holes)
  const minA = 0.01 * mm * mm;
  return raw.filter((r) => r.length >= 3 && area(r) >= minA);
}

export function laserCut(rings: Ring[], ctx: ToolContext): CutResult {
  const mm = ctx.pxPerMm;
  const sp = Math.max(0.5, 0.1 * mm);
  const out: CutResult = { rings: [], slits: [], creases: [], flaps: [] };
  const t = toolSkill(ctx);
  const paperId = ctx.look?.paper?.type ?? ctx.paper?.id;
  const sheetSeed = ctx.seed >>> 0; // TODO: the sheet's seed (pieces of one sheet share registration / second pass)
  const setup = laserSetupLite(t.s, paperId, sheetSeed, t.ps, t.h);
  const b = setup.badness;
  const k = setup.kerfMm;
  const ev = (kind: string, q: Vec2, spanMm?: number) => {
    if (!ctx.debug) return;
    const e: { kind: string; x: number; y: number; spanMm?: number } = { kind, x: q[0], y: q[1] };
    if (spanMm !== undefined) e.spanMm = spanMm;
    ctx.debug.events.push(e);
  };
  // 1. kerf + web opening (after the region's island filtering: punched dots survive)
  const cutRings = kerfAndOpen(rings, mm, k, setup.webMinMm);
  // 2. registration: a sheet-wide offset of the cut against the print
  const regAng = (ctx.grainAngle ?? 0) + 2 * Math.PI * hashU01(sheetSeed, 0x7265);
  const regLen = setup.registrationMm * (0.5 + 0.5 * hashU01(sheetSeed, 0x7266)) * mm;
  const dx = Math.cos(regAng) * regLen, dy = Math.sin(regAng) * regLen;
  const incomplete: LaserCutMeta['incomplete'] = [];
  let secondCount = 0;
  const second = b > 0 && hashU01(sheetSeed, 0x7370) < setup.secondPassShare;
  const along = 1; // laser: isotropic beam, but a torn stretch tears with the full grain factor
  const tornJit = (0.05 + 0.07 * b) * mm;
  cutRings.forEach((r0, ri) => {
    const isHole = signedArea(r0) < 0;
    let rr = resample(r0, sp);
    if (rr.length < 6) return;
    rr = smoothRing(rr, 0.08 * mm, sp); // (the contour's sub-cell staircase)
    rr = rr.map((q) => [q[0] + dx, q[1] + dy] as Vec2);
    const info = analyzeRaw(rr, sp);
    const n = info.n;
    if (n < 6) return;
    const disp = new Float64Array(n); // + = outward
    const L = info.L / mm;
    // 3. incomplete stretches: torn free, standing proud by k/2, fibrous
    if (setup.incompletePerCell > 0) {
      const cells = Math.floor(L / 10);
      const noise = new LoopNoise(hash32(sheetSeed, 0x696e + ri) >>> 0, info.L, 0.4 * mm);
      for (let c = 0; c < cells; c++) {
        const hs = hash32(hash32(sheetSeed, ri + 1), c);
        if (hashU01(hs, 1) >= setup.incompletePerCell) continue;
        const len = 1 + 3 * hashU01(hs, 2);
        const start = c * 10 + (10 - len) * hashU01(hs, 3);
        const i0 = Math.floor((start * mm) / sp), i1 = Math.ceil(((start + len) * mm) / sp);
        for (let i = i0; i <= i1 && i < n; i++) {
          const u = (i - i0) / Math.max(1, i1 - i0);
          const env = Math.min(1, Math.min(u, 1 - u) * 6);
          const tg = info.tan[i];
          const gf = grainFactor(Math.atan2(tg[1], tg[0]), ctx.grainAngle, along);
          disp[i] += env * (0.5 * k * mm + tornJit * gf * (noise.at(info.s[i]) / 0.5));
        }
        incomplete.push({ ring: ri, startMm: start, lengthMm: len });
        ev('incomplete', info.pts[Math.min(n - 1, i0)], len);
      }
    }
    // 4. second-pass stretches: the edge moved .05-.2 mm into the paper over 5-30 mm, steps at both ends
    if (second && !isHole) {
      const cnt = 1 + Math.floor(2 * hashU01(sheetSeed, 0x7371 + ri));
      for (let c = 0; c < cnt; c++) {
        const len = 5 + 25 * hashU01(sheetSeed, 0x7400 + 7 * ri + c);
        if (len > 0.8 * L) continue;
        const start = (L - len) * hashU01(sheetSeed, 0x7500 + 7 * ri + c);
        const depth = (0.05 + 0.15 * hashU01(sheetSeed, 0x7600 + 7 * ri + c)) * mm;
        const i0 = Math.floor((start * mm) / sp), i1 = Math.ceil(((start + len) * mm) / sp);
        for (let i = i0; i <= i1 && i < n; i++) disp[i] -= depth;
        secondCount++;
        ev('secondpass', info.pts[Math.min(n - 1, i0)], len);
      }
    }
    // 5. corner over-burn: the head dwelt at sharp turns and burned a small bite around the beam centre
    if (setup.cornerDose > 0) {
      const R = (0.5 * k + (0.12 + 0.15 * b) * setup.physics) * setup.cornerDose * mm;
      const kc = 0.5 * k * mm;
      if (R > kc + 0.01 * mm) {
        const win = Math.max(1, Math.round((0.3 * mm) / sp));
        // (a crumb's edge can have fewer points than the window or the bite is wide: more than once round)
        const round = (a: number) => ((a % n) + n) % n;
        for (let i = 0; i < n; i++) {
          let turn = 0;
          for (let d = -win; d <= win; d++) turn += info.turn[round(i + d)];
          if (Math.abs(turn) < Math.PI / 3) continue;
          // local maximum of the turn only
          let isMax = true;
          for (let d = 1; d <= win && isMax; d++) {
            let t2 = 0, t3 = 0;
            for (let e = -win; e <= win; e++) {
              t2 += info.turn[round(i + d + e)];
              t3 += info.turn[round(i - d + e)];
            }
            if (Math.abs(t2) > Math.abs(turn) || Math.abs(t3) > Math.abs(turn)) isMax = false;
          }
          if (!isMax) continue;
          // beam centre: k/2 outside the edge along the corner bisector (the local normal)
          const q = info.pts[i], nn = info.nrm[i];
          const C: Vec2 = [q[0] + nn[0] * kc, q[1] + nn[1] * kc];
          const span = Math.ceil((R + kc) / sp) + 1;
          for (let d = -span; d <= span; d++) {
            const j = round(i + d);
            const p = info.pts[j];
            const dd = Math.hypot(p[0] + info.nrm[j][0] * disp[j] - C[0], p[1] + info.nrm[j][1] * disp[j] - C[1]);
            if (dd < R) disp[j] -= R - dd;
          }
          ev('overburn', q);
        }
      }
    }
    let res: Ring = info.pts.map((q, i) => [q[0] + info.nrm[i][0] * disp[i], q[1] + info.nrm[i][1] * disp[i]] as Vec2);
    if (res.length >= 4) res = removeSelfIntersections(res);
    if (res.length < 3) return;
    const sa = signedArea(res);
    if (isHole ? sa > 0 : sa < 0) res.reverse();
    out.rings.push(res);
  });
  const meta: LaserCutMeta = {
    setup,
    kerfMm: k,
    registration: { dxMm: dx / mm, dyMm: dy / mm, scale: 1 },
    incomplete,
    secondPass: second ? { dxMm: 0, dyMm: 0, rotDeg: 0, through: b > 0.6 } : null,
  };
  out.meta = { kerfMm: k, registrationMm: regLen / mm, laserIncomplete: incomplete.length, laserSecondPass: secondCount, webMinMm: setup.webMinMm };
  (out as CutResult & { laser?: LaserCutMeta }).laser = meta;
  return out;
}
