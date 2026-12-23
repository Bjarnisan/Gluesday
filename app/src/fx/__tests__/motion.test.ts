/** DOC-140, 158, 164, 165, 167..171: closed-form motion. */
import { describe, expect, it } from 'vitest';
import { getPaperGrain } from '../../model/grain';
import { ballDiameterMm, crumpleAt, crumpleDamage, crumpleMesh, creaseNetwork, extentMm, facetStats, firstDensity, FLATTENED, RECRUMPLE, tightnessOf } from '../crumple';
import { droopShare, GRAVITY_LENGTH_MM, paperFx } from '../paperFx';
import { bendAngles, droopAngles, endDrop, foldAngleDeg, foldRestDeg, peelAngles, poseFromAngles } from '../pose';
import { crackAt, crackSteps, gapAt, leftOfPath, leftShare, offGrain, ripPath, ripToShare, sidePolygon, inRings } from '../rip';
import type { Pt } from '../types';

const rect = (w: number, h: number, x = 0, y = 0): Pt[][] => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]];

describe('peel, bend and droop', () => {
  it('DOC-175: nothing is bent before the peel starts, and the sheet keeps its length throughout', () => {
    const flat = poseFromAngles(peelAngles(24, 60, 0, 12, 2.4), 60, 0);
    expect(flat.every((s) => s.angle === 0 && s.z0 === 0 && Math.abs(s.x0 - s.s0) < 1e-9)).toBe(true);
    for (const f of [10, 30, 60]) {
      const p = poseFromAngles(peelAngles(24, 60, f, 12, 2.4), 60, f);
      for (const s of p) expect(Math.hypot(s.x1 - s.x0, s.z1 - s.z0)).toBeCloseTo(2.5, 6);
      // ahead of the front it still lies on the card
      for (const s of p) if (s.s0 >= f) expect([s.z0, s.z1]).toEqual([0, 0]);
      expect(Math.min(...p.map((s) => s.z0))).toBeGreaterThanOrEqual(-1e-9);
    }
  });
  it('DOC-164: the curl is a size in mm, so a small piece shows less of it than a large one', () => {
    const turned = (L: number) => Math.max(...peelAngles(40, L, L, paperFx('printer').curlRadiusMm, 2.6));
    expect(turned(12)).toBeLessThan(1.2);
    expect(turned(80)).toBeCloseTo(2.6);
    expect(paperFx('cardstock').curlRadiusMm).toBeGreaterThan(2 * paperFx('tissue').curlRadiusMm);
  });
  it('DOC-171: a 30 mm copy-paper piece droops under 5 % of its length, a 120 mm one over 15 %', () => {
    expect(GRAVITY_LENGTH_MM.printer).toBeGreaterThanOrEqual(47);
    expect(GRAVITY_LENGTH_MM.printer).toBeLessThanOrEqual(86);
    expect(GRAVITY_LENGTH_MM.tissue).toBeGreaterThanOrEqual(24);
    expect(GRAVITY_LENGTH_MM.tissue).toBeLessThanOrEqual(65);
    expect(GRAVITY_LENGTH_MM.cardstock).toBeGreaterThanOrEqual(110);
    expect(GRAVITY_LENGTH_MM.cardstock).toBeLessThanOrEqual(190);
    const drop = (L: number) => endDrop(poseFromAngles(droopAngles(32, droopShare('printer', L)), L, 0), L);
    expect(drop(30)).toBeLessThan(0.05);
    expect(drop(120)).toBeGreaterThan(0.15);
    expect(droopShare('tissue', 80)).toBeGreaterThan(droopShare('cardstock', 80) * 5);
  });
  it('an even bend is symmetric', () => {
    const a = bendAngles(10, 1.2);
    expect(a[0]).toBeCloseTo(-a[9]);
  });
  it('DOC-170: a released fold opens to 36-45 degrees within two frames and holds', () => {
    for (const s of [0, 0.25, 0.5, 0.75, 1]) for (const u of [0, 0.5, 1]) {
      const r = foldRestDeg(s, u);
      expect(r).toBeGreaterThanOrEqual(36);
      expect(r).toBeLessThanOrEqual(45);
      expect(foldAngleDeg(0, r)).toBe(0);
      expect(foldAngleDeg(1000 / 60 * 2, r)).toBe(r);
      expect(foldAngleDeg(5000, r)).toBe(r);
    }
    expect(foldRestDeg(1)).toBeLessThan(foldRestDeg(0));
  });
});

describe('rip', () => {
  it('DOC-165: newsprint cracks run closer to the grain than foil', () => {
    const mean = (id: 'newspaper' | 'foil') => {
      let s = 0;
      for (let i = 0; i < 40; i++) s += offGrain(ripPath({ through: [0, 0], heading: 1.1, reachMm: 50, grainAngle: 0, paper: paperFx(id), seed: i }), 0);
      return s / 40;
    };
    expect(getPaperGrain('foil').strength).toBe(0);
    expect(mean('newspaper')).toBeLessThan(mean('foil') * 0.75);
  });
  it('DOC-165: across the grain a tear is more ragged than along it, with 2.5 mm teeth in newsprint', () => {
    const rough = (heading: number, seed: number) => {
      const p = ripPath({ through: [0, 0], heading, reachMm: 12, grainAngle: 0, paper: paperFx('newspaper'), seed, stepMm: 0.5 });
      let turn = 0;
      for (let i = 1; i < p.length - 1; i++) turn += Math.abs(Math.sin(Math.atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0]) - Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0])));
      return turn / p.length;
    };
    let along = 0, across = 0;
    for (let i = 0; i < 20; i++) { along += rough(0, i); across += rough(Math.PI / 2, i); }
    expect(across).toBeGreaterThan(along * 1.15);
  });
  it('DOC-140: the scrap is within 7 points of the share asked for, on any outline, and hole and scrap are one test', () => {
    const star: Pt[][] = [Array.from({ length: 10 }, (_, i): Pt => [40 + Math.cos((i * Math.PI) / 5) * (i % 2 ? 14 : 34), 40 + Math.sin((i * Math.PI) / 5) * (i % 2 ? 14 : 34)])];
    for (const rings of [rect(80, 50, 10, 20), rect(12, 90), star])
      for (const share of [0.05, 0.2, 0.45, 0.5])
        for (let seed = 0; seed < 6; seed++) {
          const path = ripToShare({ rings, from: [0, 0], share, grainAngle: 0.4, paper: paperFx('newspaper'), seed });
          expect(Math.abs(leftShare(rings, path) - share)).toBeLessThan(0.07);
          // the polygon the picture is cut with agrees with the point test
          const poly = [sidePolygon(path, 400, true)];
          let bad = 0, n = 0;
          for (let x = 2; x < 90; x += 4) for (let y = 2; y < 90; y += 4) { n++; if (inRings(poly, x, y) !== leftOfPath(path, [x, y])) bad++; }
          expect(bad / n).toBeLessThan(0.03);
        }
  });
  it('DOC-158: the tip advances in jumps: the largest 10 % of frames carry at least 40 %, and it waits for two frames or more', () => {
    const FRAME = 1000 / 60;
    for (let seed = 0; seed < 120; seed++)
      for (const tempo of [0, 0.5, 1])
        for (const [lengthMm, ms] of [[30, 200], [90, 260], [220, 340]] as const) {
          const c = crackSteps({ lengthMm, ms, tempo, seed });
          const phase = (seed % 7) * 2;
          const adv: number[] = [];
          for (let t = phase - FRAME; t < ms; t += FRAME) adv.push(crackAt(c, t + FRAME) - crackAt(c, t));
          expect(adv.reduce((s, v) => s + v, 0)).toBeCloseTo(lengthMm, 3);
          expect(Math.min(...adv)).toBeGreaterThanOrEqual(0);
          const top = [...adv].sort((a, b) => b - a).slice(0, Math.ceil(adv.length / 10));
          expect(top.reduce((s, v) => s + v, 0) / lengthMm).toBeGreaterThanOrEqual(0.4);
          let run = 0, most = 0;
          for (const v of adv) { run = v < 1e-9 ? run + 1 : 0; most = Math.max(most, run); }
          expect(most, `seed ${seed} tempo ${tempo} ${lengthMm}`).toBeGreaterThanOrEqual(2);
        }
  });
  it('the gap is closed at the tip and widest at the start', () => {
    expect(gapAt(0, 5, 50)).toBe(0);
    expect(gapAt(-3, 5, 50)).toBe(0);
    expect(gapAt(50, 5, 50)).toBe(5);
    expect(gapAt(25, 5, 50)).toBeLessThan(2.5);
  });
});

describe('crumple', () => {
  const mesh = (w: number, h: number, seed = 3, tempo = 0.5) => crumpleMesh({ wMm: w, hMm: h, areaMm2: w * h, paper: 'printer', grainAngle: 0, seed, tempo });
  it('DOC-164, DOC-167: ball sizes', () => {
    expect(ballDiameterMm(212)).toBeCloseTo(36);
    expect(ballDiameterMm(60)).toBeCloseTo(13, 0);
    expect(Math.abs(ballDiameterMm(Math.sqrt(210 * 297)) / 36 - 1)).toBeLessThan(0.25);
    const r = ballDiameterMm(30) / ballDiameterMm(100);
    expect(r).toBeGreaterThanOrEqual(0.3);
    expect(r).toBeLessThanOrEqual(0.35);
    for (let s = 0; s < 300; s++) {
      expect(tightnessOf(s, 0.8)).toBeGreaterThanOrEqual(0.75);
      expect(tightnessOf(s, 0.8)).toBeLessThanOrEqual(1.25);
      expect(tightnessOf(s, 0)).toBeLessThanOrEqual(2);
    }
  });
  it('DOC-167: the drawn ball has that size and does not spring back', () => {
    for (const L of [30, 100, 300]) {
      const m = mesh(L, L);
      expect(Math.abs(extentMm(crumpleAt(m, 1)) / (ballDiameterMm(L) * tightnessOf(3, 0.5)) - 1)).toBeLessThan(0.01);
      expect(crumpleAt(m, 1.4)).toEqual(crumpleAt(m, 1));
    }
    const m = mesh(80, 60);
    expect(crumpleAt(m, 0).every((p, i) => p[0] === m.flat[i][0] && p[1] === m.flat[i][1] && p[2] === 0)).toBe(true);
    expect(extentMm(crumpleAt(m, 0.6))).toBeLessThan(extentMm(crumpleAt(m, 0.2)));
  });
  it('DOC-168: facets like flattened paper: a third triangles, 4.0-4.8 corners, a wide spread of sizes', () => {
    const all = Array.from({ length: 12 }, (_, seed) => facetStats(creaseNetwork({ wMm: 150, hMm: 110, density: firstDensity('printer') * FLATTENED, seed })));
    const mean = (k: keyof (typeof all)[0]) => all.reduce((s, v) => s + v[k], 0) / all.length;
    expect(mean('triangles')).toBeGreaterThanOrEqual(0.3);
    expect(mean('corners')).toBeGreaterThanOrEqual(4);
    expect(mean('corners')).toBeLessThanOrEqual(4.8);
    expect(mean('sigmaLnArea')).toBeGreaterThanOrEqual(0.9);
  });
  it('DOC-165: creases lean towards the grain', () => {
    const off = (grain: number) => {
      let s = 0, l = 0;
      for (let seed = 0; seed < 8; seed++) for (const c of creaseNetwork({ wMm: 120, hMm: 120, density: 0.2, grainAngle: 0, grain, seed }).creases) {
        const d = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
        s += Math.abs(Math.asin((c.b[1] - c.a[1]) / d)) * d; l += d;
      }
      return s / l;
    };
    expect(off(1)).toBeLessThan(off(0) * 0.9);
  });
  it('DOC-169: a second crumple keeps the first creases and adds more, and the flattened piece is 95-98 % of its size', () => {
    const d = [1, 2, 3, 4, 5].map((n) => crumpleDamage(77, 'printer', 90, 70, n));
    d.forEach((x, i) => {
      expect(x.density / d[0].density).toBeCloseTo(RECRUMPLE[i], 0);
      expect(Math.abs(x.density / d[0].density / RECRUMPLE[i] - 1)).toBeLessThan(0.12);
      expect(x.size).toBeGreaterThanOrEqual(0.95);
      expect(x.size).toBeLessThanOrEqual(0.98);
      expect(x.creases.slice(0, d[0].creases.length)).toEqual(d[0].creases);
    });
    // the crumple on screen shows the first of the very same creases
    const shown = crumpleMesh({ wMm: 90, hMm: 70, areaMm2: 6300, paper: 'printer', grainAngle: 0, seed: 77, tempo: 0 });
    const c = d[0].creases[0];
    expect(shown.flat).toContainEqual(c.a);
    expect(shown.flat).toContainEqual(c.b);
  });
  it('the mesh covers the whole sheet', () => {
    const m = mesh(70, 50);
    const a = m.triangles.reduce((s, [i, j, k]) => s + Math.abs((m.flat[j][0] - m.flat[i][0]) * (m.flat[k][1] - m.flat[i][1]) - (m.flat[k][0] - m.flat[i][0]) * (m.flat[j][1] - m.flat[i][1])) / 2, 0);
    expect(a).toBeCloseTo(3500, 3);
  });
});
