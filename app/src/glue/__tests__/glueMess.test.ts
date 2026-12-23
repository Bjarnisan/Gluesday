/**
 * Round-2 glue behaviour: crumbs stay attached to the piece edge, discrete mess scales with the
 * piece size (lettering ~ one piece of the same total size), fast coarse-grid upsampling, the
 * coarse noise helper, tape-corners assemblies (groupRings) and the big-rect performance budget.
 */
import { describe, expect, it } from 'vitest';
import { GlueField, upsampleBilinear } from '../field';
import { buildGlueMap, glueMapTimings, tapeAssembly, type GlueMapArgs } from '../glueMap';
import { fbm2 } from '../noise';
import { messCountScale, paintFoamPads, paintGlitterGlue, paintGlueStick, paintHotGlue, paintPva, paintRubberCement, type PaintArgs } from '../painters';
import { assemblySeed, planTapeStrips } from '../tapePlan';
import { buildStrokeMap } from '../strokes';
import { getPaperType } from '../../model/papers';
import type { GlueTypeId, PieceLook } from '../../model/types';
import type { Ring } from '../../build/types';

const PPM = 300 / 25.4;
const paper = getPaperType('cardstock');

function rect(wMm: number, hMm: number, x0 = 0, y0 = 0): Ring {
  const w = wMm * PPM, h = hMm * PPM, x = x0 * PPM, y = y0 * PPM;
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}

function look(type: GlueTypeId, mess: number, amount = 0.7): PieceLook {
  return {
    cut: { tool: 'scissors', skill: 0.6, marginMm: 0, marginFill: 'paper', fillHoles: true, roughness: 0.2, seed: 1 },
    paper: { type: 'cardstock', tint: null, printMode: 'none', halftoneLpi: 85, wrinkle: 0, aging: 0 },
    glue: { type, amount, mess, lift: 0.2 },
  };
}

/** A field over a piece rect with `padMm` around a wMm x hMm rectangle. */
function field(wMm: number, hMm: number, padMm = 10): GlueField {
  const pad = padMm * PPM;
  const f = new GlueField({ width: Math.ceil((wMm + 2 * padMm) * PPM), height: Math.ceil((hMm + 2 * padMm) * PPM), pxPerMm: PPM, maxCells: 170_000 });
  f.setShape([rect(wMm, hMm)], -pad, -pad);
  return f;
}

function args(f: GlueField, mess: number, seed: number): PaintArgs {
  return { amount: 0.7, mess, seed, paper, count: messCountScale(f.area) };
}

function blobs(f: GlueField) {
  return f.stamps.filter((s) => s.kind === 'blob') as Extract<GlueField['stamps'][number], { kind: 'blob' }>[];
}

describe('glue mess (round 2)', () => {
  it('glue-stick crumbs are small and attached to the edge', () => {
    let n = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const f = field(40, 30);
      paintGlueStick(f, args(f, 1, seed));
      for (const b of blobs(f)) {
        n++;
        // centre within ~1.2 mm outside the edge (or a little under it); never loose on the card
        expect(f.sdAt(b.cx, b.cy)).toBeGreaterThan(-1.5);
        expect(f.sdAt(b.cx, b.cy)).toBeLessThan(0.5);
        expect(Math.max(b.rx, b.ry)).toBeLessThan(1.6);
      }
    }
    // rare: a couple per piece at mess 1, not dozens
    expect(n / 40).toBeGreaterThan(0.5);
    expect(n / 40).toBeLessThan(5);
  });

  it('rubber cement crumbs stay within ~3 mm of the edge', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const f = field(40, 30);
      paintRubberCement(f, args(f, 1, seed));
      for (const b of blobs(f)) expect(f.sdAt(b.cx, b.cy)).toBeGreaterThan(-3.3);
    }
  });

  it('discrete mess scales with piece size: 30 letters ~ one piece of the same area', () => {
    const count = (wMm: number, hMm: number, pieces: number, paint: (f: GlueField, a: PaintArgs) => void, what: (f: GlueField) => number) => {
      let total = 0;
      for (let rep = 0; rep < 6; rep++)
        for (let i = 0; i < pieces; i++) {
          const f = field(wMm, hMm, 8);
          paint(f, args(f, 0.9, 1000 * rep + i + 1));
          total += what(f);
        }
      return total / 6;
    };
    const nBlobs = (f: GlueField) => blobs(f).length;
    const nStamps = (f: GlueField) => f.stamps.length;
    // 30 pieces of 6 x 6 mm (1080 mm^2) vs one 33 x 33 mm piece (1089 mm^2)
    const smallStick = count(6, 6, 30, paintGlueStick, nBlobs);
    const bigStick = count(33, 33, 1, paintGlueStick, nBlobs);
    const smallHot = count(6, 6, 30, paintHotGlue, nStamps);
    const bigHot = count(33, 33, 1, paintHotGlue, nStamps);
    const smallPva = count(6, 6, 30, paintPva, nStamps);
    const bigPva = count(33, 33, 1, paintPva, nStamps);
    console.log(`crumbs: 30 small ${smallStick.toFixed(1)} vs 1 big ${bigStick.toFixed(1)}; hot-glue strings ${smallHot.toFixed(1)} vs ${bigHot.toFixed(1)}; pva prints ${smallPva.toFixed(1)} vs ${bigPva.toFixed(1)}`);
    expect(smallStick).toBeLessThan(bigStick * 2.5 + 2);
    expect(smallHot).toBeLessThan(bigHot * 2.5 + 2);
    expect(smallPva).toBeLessThan(bigPva * 2.5 + 2);
    expect(messCountScale(600)).toBeCloseTo(0.5, 5);
    expect(messCountScale(4800)).toBeCloseTo(2, 5);
  });

  it('upsampleBilinear matches a plain bilinear reference (+-1)', () => {
    const w = 23, h = 17, cell = 3.7, fullW = 80, fullH = 61;
    const lo = new Float32Array(w * h * 4);
    for (let i = 0; i < lo.length; i++) lo[i] = (i * 37) % 7 === 0 ? 0 : ((i * 7919) % 256);
    // a constant run and an empty run
    for (let i = 0; i < 6 * 4; i++) lo[i] = 200;
    const out = new Uint8ClampedArray(fullW * fullH * 4);
    upsampleBilinear(lo, w, h, cell, out, fullW, fullH);
    let maxErr = 0;
    for (let y = 0; y < fullH; y++)
      for (let x = 0; x < fullW; x++) {
        const fx = Math.max(0, Math.min(w - 1, (x + 0.5) / cell - 0.5));
        const fy = Math.max(0, Math.min(h - 1, (y + 0.5) / cell - 0.5));
        const i0 = Math.min(w - 1, Math.floor(fx)), i1 = Math.min(w - 1, i0 + 1), tx = fx - i0;
        const j0 = Math.min(h - 1, Math.floor(fy)), j1 = Math.min(h - 1, j0 + 1), ty = fy - j0;
        for (let c = 0; c < 4; c++) {
          const a = lo[(j0 * w + i0) * 4 + c] + (lo[(j0 * w + i1) * 4 + c] - lo[(j0 * w + i0) * 4 + c]) * tx;
          const b = lo[(j1 * w + i0) * 4 + c] + (lo[(j1 * w + i1) * 4 + c] - lo[(j1 * w + i0) * 4 + c]) * tx;
          const ref = Math.round(a + (b - a) * ty);
          maxErr = Math.max(maxErr, Math.abs(out[(y * fullW + x) * 4 + c] - ref));
        }
      }
    expect(maxErr).toBeLessThanOrEqual(1.01);
  });

  it('lowNoise approximates per-cell fbm2', () => {
    const f = field(60, 40);
    const N = f.lowNoise(0.08, 77, 3);
    let err = 0;
    for (let k = 0; k < N.length; k += 97) err = Math.max(err, Math.abs(N[k] - fbm2(f.X(k % f.w) * 0.08, f.Y(Math.floor(k / f.w)) * 0.08, 77, 3)));
    expect(err).toBeLessThan(0.06);
  });

  it('tape-corners: every piece of an assembly plans the same strips (groupRings)', () => {
    // a gift: box (A) + lid (B) overlapping, and a separate star (C) far away
    const A = [rect(30, 22, 0, 8)];
    const B = [rect(34, 9, -2, 0)];
    const C = [rect(15, 15, 80, 0)];
    const origins: [number, number][] = [[100, 200], [131.5, 190.25], [400, 50]];
    const cuts = [A, B, C];
    const inFrame = (i: number) => cuts.map((r, j) => r.map((ring) => ring.map(([x, y]) => [x + origins[j][0] - origins[i][0], y + origins[j][1] - origins[i][1]] as [number, number])));
    // each piece's own cut rings are in its own frame (origin subtracted)
    const own = (i: number) => cuts[i];
    const asmA = tapeAssembly({ cut: { rings: own(0), slits: [], creases: [], flaps: [] }, rectX: -50, rectY: -50, width: 10, height: 10, look: look('tape-corners', 0.3), paper, pxPerMm: PPM, seed: 5, groupRings: inFrame(0) });
    const asmB = tapeAssembly({ cut: { rings: own(1), slits: [], creases: [], flaps: [] }, rectX: -50, rectY: -50, width: 10, height: 10, look: look('tape-corners', 0.3), paper, pxPerMm: PPM, seed: 9, groupRings: inFrame(1) });
    const asmC = tapeAssembly({ cut: { rings: own(2), slits: [], creases: [], flaps: [] }, rectX: -50, rectY: -50, width: 10, height: 10, look: look('tape-corners', 0.3), paper, pxPerMm: PPM, seed: 13, groupRings: inFrame(2) });
    expect(asmA.planSeed).toBe(asmB.planSeed);
    expect(asmA.planRings.length).toBe(2);
    expect(asmA.below.length).toBe(0);
    expect(asmB.below.length).toBe(1);
    // the star stands alone: its own rings and seed
    expect(asmC.planRings.length).toBe(1);
    expect(asmC.planSeed).toBe(13);
    // strips planned in A's and B's frames are the same strips, translated
    const sA = planTapeStrips(asmA.planRings, PPM, asmA.planSeed);
    const sB = planTapeStrips(asmB.planRings, PPM, asmB.planSeed);
    expect(sA.length).toBe(sB.length);
    const dx = origins[0][0] - origins[1][0], dy = origins[0][1] - origins[1][1];
    for (let i = 0; i < sA.length; i++) {
      expect(sB[i].cx).toBeCloseTo(sA[i].cx + dx, 3);
      expect(sB[i].cy).toBeCloseTo(sA[i].cy + dy, 3);
      expect(sB[i].angle).toBeCloseTo(sA[i].angle, 6);
      expect(sB[i].seed).toBe(sA[i].seed);
    }
    // gluePass plans an assembly in the top piece's texel frame with the same geometry seed
    expect(assemblySeed(inFrame(1).slice(0, 2).flat(), PPM)).toBe(asmB.planSeed);
  });

  it('tape-corners: the lid of a taped gift is held where it lies on the box', () => {
    const A = [rect(30, 22, 0, 8)];
    const B = [rect(34, 9, -2, 0)];
    const pad = 12 * PPM;
    const a: GlueMapArgs = { cut: { rings: B, slits: [], creases: [], flaps: [] }, rectX: -2 * PPM - pad, rectY: -pad, width: Math.ceil(34 * PPM + 2 * pad), height: Math.ceil(9 * PPM + 2 * pad), look: look('tape-corners', 0.3), paper, pxPerMm: PPM, seed: 9, groupRings: [A, B] };
    const withGroup = buildGlueMap(a)!;
    // a point of the lid that lies on the box (x 15 mm, y 8.6 mm), away from the lid's own corners
    const tx = Math.round((15 + 2) * PPM + pad), ty = Math.round(8.6 * PPM + pad);
    expect(withGroup[(ty * a.width + tx) * 4]).toBeGreaterThan(200);
    // and a point of the lid that overhangs the card, not taped there: not held
    const ux = Math.round((15 + 2) * PPM + pad), uy = Math.round(4 * PPM + pad);
    expect(withGroup[(uy * a.width + ux) * 4]).toBeLessThan(255);
  });

  it('big rect (2200 x 2100 px) builds within budget', () => {
    const W = 2200, H = 2100, pad = 14 * PPM;
    const ring: Ring = [[0, 0], [W - 2 * pad, 0], [W - 2 * pad, H - 2 * pad], [0, H - 2 * pad]];
    const res: string[] = [];
    for (const type of ['glue-stick', 'pva', 'glitter-glue', 'spray'] as GlueTypeId[]) {
      let best = Infinity;
      for (let rep = 0; rep < 3; rep++) {
        const t0 = performance.now();
        buildGlueMap({ cut: { rings: [ring], slits: [], creases: [], flaps: [] }, rectX: -pad, rectY: -pad, width: W, height: H, look: look(type, 0.6), paper, pxPerMm: PPM, seed: 3 + rep });
        best = Math.min(best, performance.now() - t0);
      }
      res.push(`${type} ${best.toFixed(0)} ms (cells ${glueMapTimings.cells}, ${glueMapTimings.cellMm.toFixed(2)} mm)`);
      // ~55-75 ms in plain node / a browser worker; generous here (vitest transform + busy machine)
      expect(best).toBeLessThan(500);
    }
    console.log('big rect: ' + res.join(', '));
  });

  it('foam pads: a word shows about as much exposed foam as one piece of the same area (review)', () => {
    // 4 letter strokes of 6 x 45 mm (1080 mm^2) vs one 33 x 33 mm piece (1089 mm^2)
    const exposed = (f: GlueField) => {
      let n = 0;
      for (let k = 0; k < f.sd.length; k++) if (!f.inside[k] && f.surf[k] > 0.5) n++;
      return n * f.mm * f.mm;
    };
    for (const mess of [0.8, 1]) {
      let word = 0, one = 0;
      for (let rep = 0; rep < 12; rep++) {
        for (let i = 0; i < 4; i++) {
          const f = field(6, 45, 8);
          paintFoamPads(f, { ...args(f, mess, 100 * rep + i + 1), skill: 0 });
          word += exposed(f);
        }
        const f = field(33, 33, 8);
        paintFoamPads(f, { ...args(f, mess, 100 * rep + 7), skill: 0 });
        one += exposed(f);
      }
      // (round 2 first pass: 4.5x at mess 0.8: sloppiness scaled by cnt * 2.5)
      expect(word / 12).toBeLessThan((one / 12) * 2.5 + 15);
    }
  });

  it('glitter glue: narrow pieces ooze on part of the outline only, not a continuous rim (review)', () => {
    const beadFrac = (f: GlueField) => {
      let e = 0, b = 0;
      for (let k = 0; k < f.sd.length; k++)
        if (f.sd[k] < 0 && f.sd[k] > -0.6) {
          e++;
          if (f.glit[k] > 0.5) b++;
        }
      return b / Math.max(1, e);
    };
    let narrow = 0, wide = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const f = field(6, 45, 8);
      paintGlitterGlue(f, args(f, 0.8, seed));
      narrow += beadFrac(f) / 12;
      const g = field(33, 33, 8);
      paintGlitterGlue(g, args(g, 0.8, seed));
      wide += beadFrac(g) / 12;
    }
    // references 06: squeeze-out shows on 30-70 % of a messy piece's edge
    expect(narrow).toBeGreaterThan(0.15);
    expect(narrow).toBeLessThan(0.55);
    expect(wide).toBeGreaterThan(0.45);
  });

  it('spray brush strokes: the wide mist costs about as much as other strokes (review)', () => {
    // a wavy 150 mm stroke, 25 mm wide; the first version scanned +-margin (~45 mm) per 0.8 mm segment
    const pts: [number, number][] = [];
    for (let i = 0; i <= 40; i++) pts.push([(20 + (i / 40) * 150) * PPM, (60 + 12 * Math.sin((i / 40) * 6)) * PPM]);
    const st = { points: pts, widthMm: 25 };
    const best = (type: GlueTypeId) => {
      let b = Infinity;
      for (let rep = 0; rep < 2; rep++) {
        const t0 = performance.now();
        buildStrokeMap(type, st, PPM, 5 + rep, 1);
        b = Math.min(b, performance.now() - t0);
      }
      return b;
    };
    const tPva = best('pva');
    const tSpray = best('spray');
    console.log(`stroke maps 150 x 25 mm: spray ${tSpray.toFixed(0)} ms, pva ${tPva.toFixed(0)} ms`);
    // ratio, not absolute time (the machine is shared): ~0.8 now, 6.6 before
    expect(tSpray).toBeLessThan(tPva * 2.5);
  });

  it('spray mist has no seam along the line extending the stroke (review)', () => {
    // straight stroke along x; sample the mist across the line y = stroke axis, 8 mm past its end
    for (let seed = 1; seed <= 8; seed++) {
      const st = { points: [[0, 0], [40 * PPM, 0]] as [number, number][], widthMm: 8 };
      const m = buildStrokeMap('spray', st, PPM, seed, 1)!;
      const i = Math.round((48 * PPM - m.x0) / m.cell);
      const j0 = Math.round((0 - m.y0) / m.cell);
      const G = (j: number) => m.data[(j * m.w + i) * 4 + 1];
      let jump = 0;
      for (let j = j0 - 3; j < j0 + 3; j++) jump = Math.max(jump, Math.abs(G(j + 1) - G(j)));
      expect(jump).toBeLessThan(10);
    }
  });

  it('brush strokes take the mess level (spray mist widens with mess)', () => {
    const st = { points: [[0, 0], [60 * PPM, 0]] as [number, number][], widthMm: 10 };
    const lo = buildStrokeMap('spray', st, PPM, 4, 0)!;
    const hi = buildStrokeMap('spray', st, PPM, 4, 1)!;
    const sum = (m: { data: Uint8ClampedArray }) => m.data.reduce((s, v, i) => (i % 4 === 1 ? s + v : s), 0);
    expect(hi.w * hi.h).toBeGreaterThan(lo.w * lo.h);
    expect(sum(hi)).toBeGreaterThan(sum(lo) * 1.2);
  });
});
