import { describe, expect, it } from 'vitest';
import {
  accordion, arcPoint, bendingStiffness, bentProfile, creaseProfile, creaseTiltAfter, curlCurvature, droopMm,
  gravityLengthMm, PAPER_BEND, parallelFoldCorner, setFreeRadiusMm, vFoldElevation,
} from '../paperBend';

const deg = (d: number) => (d * Math.PI) / 180;

describe('paper stiffness', () => {
  it('matches a board data sheet (260 g/m2, 0.33 mm: 20.8 and 9.7 mNm)', () => {
    expect(bendingStiffness(6.9, 0.33)).toBeCloseTo(0.0207, 3);
    expect(bendingStiffness(3.2, 0.33)).toBeCloseTo(0.0096, 3);
  });
  it('orders tissue < printer < card < cardboard and sets the droop', () => {
    const at = (id: keyof typeof PAPER_BEND, t: number) => bendingStiffness(PAPER_BEND[id].eGPa, t);
    expect(at('tissue', 0.03)).toBeLessThan(at('printer', 0.1));
    expect(at('printer', 0.1)).toBeLessThan(at('cardstock', 0.3));
    expect(at('cardstock', 0.3)).toBeLessThan(at('cardboard', 1.8));
    expect(droopMm(40, at('cardstock', 0.3), 250)).toBeLessThan(0.1);
    expect(droopMm(40, at('tissue', 0.03), 18)).toBeGreaterThan(5);
    expect(gravityLengthMm(at('printer', 0.1), 80)).toBeGreaterThan(50);
    expect(gravityLengthMm(at('printer', 0.1), 80)).toBeLessThan(100);
  });
  it('gives radii and curl', () => {
    expect(setFreeRadiusMm(0.1)).toBeCloseTo(12.5, 6);
    expect(1 / curlCurvature(0.1, 0.1, 0.05)).toBeCloseTo(13.33, 1);
  });
});

describe('profiles', () => {
  it('height field and mesh agree', () => {
    for (const [psi, k] of [[0, 0.05], [deg(20), 0.02], [deg(30), -0.01], [deg(15), 0]] as const) {
      const p = arcPoint(12, psi, k);
      const q = bentProfile(p.x, psi, k);
      expect(q.h).toBeCloseTo(p.z, 6);
      expect(q.s).toBeCloseTo(12, 6);
      expect(q.slope).toBeCloseTo(Math.tan(p.angle), 6);
    }
  });
  it('stays finite past vertical and flat before the hinge', () => {
    expect(Number.isFinite(bentProfile(50, 0, 0.2).h)).toBe(true);
    expect(bentProfile(-1, 1, 1).h).toBe(0);
  });
  it('slopes are the derivative of the heights', () => {
    const e = 1e-5;
    for (const d of [-1.3, -0.2, 0, 0.1, 0.8]) {
      const a = creaseProfile(d - e, deg(8), 0.3, 0.05), b = creaseProfile(d + e, deg(8), 0.3, 0.05);
      expect(creaseProfile(d, deg(8), 0.3, 0.05).slope).toBeCloseTo((b.h - a.h) / (2 * e), 5);
    }
  });
  it('relaxes slowly and never fully', () => {
    expect(creaseTiltAfter(1, 1)).toBeCloseTo(1, 9);
    expect(creaseTiltAfter(1, 100)).toBeCloseTo(0.84, 9);
    expect(creaseTiltAfter(1, 1e12)).toBe(0.5);
  });
});

describe('pop-ups', () => {
  const card = (side: 1 | -1, theta: number): number[] => [side * Math.sin(theta / 2), 0, Math.cos(theta / 2)];
  it('V-fold keeps the piece rigid at every opening', () => {
    const alpha = deg(30), beta = deg(50);
    for (const theta of [0, 40, 90, 150, 180].map(deg)) {
      const phi = vFoldElevation(theta, alpha, beta);
      const u = card(1, theta);
      const glue = [Math.sin(alpha) * u[0]!, Math.cos(alpha), Math.sin(alpha) * u[2]!];
      const fold = [0, Math.cos(phi), Math.sin(phi)];
      expect(glue[0]! * fold[0]! + glue[1]! * fold[1]! + glue[2]! * fold[2]!).toBeCloseTo(Math.cos(beta), 9);
    }
    expect(vFoldElevation(0, alpha, beta)).toBeCloseTo(alpha + beta, 9);
  });
  it('parallel fold closes flat and keeps its panel lengths', () => {
    for (const theta of [0, 90, 180].map(deg)) {
      const c = parallelFoldCorner(theta, 20, 30);
      const u = card(1, theta);
      expect(Math.hypot(c.x - 20 * u[0]!, c.z - 20 * u[2]!)).toBeCloseTo(30, 9);
    }
    expect(parallelFoldCorner(0, 20, 30).x).toBeCloseTo(0, 9);
  });
  it('accordion', () => {
    expect(accordion(10, deg(30)).height).toBeCloseTo(5, 9);
  });
});
