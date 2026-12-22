/**
 * EXPERIMENT (crumple it): what happens to the sheet: squeeze into a ball, open out, smooth twice with a palm, settle.
 * Precomputed (not live): every saved frame is a copy of the vertex positions. Pure.
 */
// @ts-expect-error scripts/crumple-sim.mjs runs this file in node, which needs the extension
import { Cloth, makeSheet, mulberry, type Sheet } from './sim.ts';

export const CARD_MM = { w: 127, h: 177.8, step: 1.75 };

/** Skill 0 Daycare .. 0.5 Weekend crafter .. 1 God-like: how much of each crease the paper keeps. */
export function keepOfSkill(skill: number): { keep: number; dead: number } {
  return skill < 0.5 ? { keep: 0.9 - skill * 0.44, dead: 0.1 + skill * 0.16 } : { keep: 0.68 - (skill - 0.5) * 1.2, dead: 0.18 + (skill - 0.5) * 0.8 };
}

export interface Frame {
  phase: 'squeeze' | 'open' | 'smooth';
  /** 0..1 within the phase */
  t: number;
  pos: Float32Array;
  crease: Float32Array;
  /** palm position over the card (mm) and how hard it is down, while smoothing */
  palm: [number, number, number];
}

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The two strokes of the palm: from, to (card mm). */
export const STROKES: [number, number, number, number][] = [
  [-18, -125, 8, 105],
  [-105, 40, 100, -35],
];

export function runStory(skill: number, solid: (u: number, v: number) => number, log: (s: string) => void): { sheet: Sheet; cloth: Cloth; frames: Frame[]; peak: Float64Array; rest: Float64Array } {
  const sheet = makeSheet(CARD_MM.w, CARD_MM.h, CARD_MM.step, 5);
  const cloth = new Cloth(sheet, CARD_MM.step, solid, 11);
  const n = cloth.n;
  const frames: Frame[] = [];
  const snap = (phase: Frame['phase'], t: number, palm: [number, number, number] = [0, 0, 0]) =>
    frames.push({ phase, t, pos: Float32Array.from(cloth.x), crease: cloth.vertexCrease(), palm });

  // ---- squeeze: a lumpy, turning fist that closes (re-gripping makes more ridges than one even squeeze)
  const rnd = mulberry(77);
  const lobes = Array.from({ length: 9 }, () => {
    const v = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
    const l = Math.hypot(v[0], v[1], v[2]);
    return { v: v.map((c) => c / l), a: (rnd() < 0.6 ? -1 : 0.6) * (0.14 + rnd() * 0.2) };
  });
  const SQ = 2600;
  // the first grab: fingertips dig into the middle from both sides before the fist closes
  const pokes = [[8, -6, 1], [-22, 26, -1], [20, 34, 1], [-14, -34, -1], [-30, -4, 1], [26, -20, -1]].map(([mx, my, dir]) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(sheet.mat[i * 2] - mx, sheet.mat[i * 2 + 1] - my);
      if (d < bd) (bd = d), (best = i);
    }
    return { i: best, dir };
  });
  const poked = new Float32Array(n);
  for (const p of pokes) for (let i = 0; i < n; i++) if (Math.hypot(sheet.mat[i * 2] - sheet.mat[p.i * 2], sheet.mat[i * 2 + 1] - sheet.mat[p.i * 2 + 1]) < 5) poked[i] = p.dir;
  snap('squeeze', 0);
  for (let s = 1; s <= SQ; s++) {
    const t = s / SQ;
    const R = 118 - (118 - 31) * ease(Math.min(1, t / 0.9) ** 0.8);
    const turn = Math.floor(t * 5) * 1.3 + ease((t * 5) % 1) * 0.5;
    const c = Math.cos(turn), sn = Math.sin(turn);
    const L = lobes.map((l) => ({ x: l.v[0] * c - l.v[2] * sn, y: l.v[1] * c + l.v[0] * sn * 0.3, z: l.v[0] * sn + l.v[2] * c, a: l.a }));
    // the fist is not centred on the card: it wanders, so the middle gets creased too
    const w = 1 - ease(t / 0.85);
    const ox = w * 34 * Math.sin(t * 17 + 1), oy = w * 48 * Math.sin(t * 11 + 2), oz = w * 8 * Math.sin(t * 23);
    cloth.step(
      (x, i) => {
        const px = x[i * 3] - ox, py = x[i * 3 + 1] - oy, pz = x[i * 3 + 2] - oz;
        const r = Math.sqrt(px * px + py * py + pz * pz) || 1e-6;
        if (poked[i] !== 0 && t < 0.3) x[i * 3 + 2] += poked[i] * 0.06;
        let k = 1;
        for (const l of L) {
          const d = (px * l.x + py * l.y + pz * l.z) / r;
          if (d > 0.55) k += l.a * (d - 0.55) * (d - 0.55) * 4.9;
        }
        const lim = R * Math.max(0.6, k);
        if (r > lim) {
          const m = 1 - Math.min(0.55, (r - lim) * 0.012 * Math.max(0.3, r) * 0.02) / r;
          x[i * 3] = ox + px * m;
          x[i * 3 + 1] = oy + py * m;
          x[i * 3 + 2] = oz + pz * m;
        }
      },
      { plastic: 0.14, contact: 0.7, keep: 0.82, iters: 9 },
    );
    if (s % 26 === 0) snap('squeeze', t);
  }
  const peak = Float64Array.from(cloth.peak);
  log(`squeezed: ${frames.length} frames`);

  // ---- open out: pulled by the edges; every crease keeps part of its angle, the weak ones none
  const { keep, dead } = keepOfSkill(skill);
  const kept = (p: number, share: number) => Math.sign(p) * Math.max(0, Math.abs(p) - dead * share) * (1 - (1 - keep) * share);
  const setRest = (i: number, share: number) => (cloth.rest[i] = kept(peak[i], share));
  const mat = sheet.mat;
  const edgeness = new Float32Array(n);
  for (let i = 0; i < n; i++) edgeness[i] = Math.max(Math.abs(mat[i * 2]) / (CARD_MM.w / 2), Math.abs(mat[i * 2 + 1]) / (CARD_MM.h / 2)) ** 4;
  const floor = (x: Float64Array, i: number) => {
    x[i * 3 + 2] -= 0.012;
    if (x[i * 3 + 2] < 0) x[i * 3 + 2] = 0;
  };
  // the ball rests on the table
  let low = Infinity;
  for (let i = 0; i < n; i++) low = Math.min(low, cloth.x[i * 3 + 2]);
  for (let i = 0; i < n; i++) cloth.x[i * 3 + 2] -= low;
  const OP = 1800;
  for (let s = 1; s <= OP; s++) {
    const t = s / OP;
    for (let k = 0; k < peak.length; k++) setRest(k, 0.72 * ease(t * 1.6));
    const pull = 0.00012 + 0.004 * ease((t - 0.1) / 0.9) ** 2;
    cloth.step(
      (x, i) => {
        const w = pull * (0.25 + 2.4 * edgeness[i]) * (i % 1 === 0 ? 1 : 0);
        // the upper half opens first, the lower half follows
        const lead = mat[i * 2 + 1] > 0 ? 1.35 : 0.75;
        const wx = Math.min(0.03, w * lead * (t < 0.55 && edgeness[i] < 0.3 ? 0.2 : 1));
        x[i * 3] += (mat[i * 2] - x[i * 3]) * wx;
        x[i * 3 + 1] += (mat[i * 2 + 1] - x[i * 3 + 1]) * wx;
        x[i * 3 + 2] += (8 - x[i * 3 + 2]) * wx * 0.8;
        floor(x, i);
      },
      { plastic: 0, contact: t < 0.45 ? 0.35 : 0, keep: 0.86, iters: 8 },
    );
    if (s % 30 === 0) snap('open', t);
  }
  log('opened');

  // ---- smooth: two strokes of the palm; under it the sheet is pressed down and the creases give a little
  const smoothed = new Float32Array(peak.length);
  const bend = sheet.bend;
  const SM = 700;
  STROKES.forEach(([ax, ay, bx, by], stroke) => {
    for (let s = 1; s <= SM; s++) {
      const u = s / SM;
      const px = ax + (bx - ax) * ease(u);
      const py = ay + (by - ay) * ease(u);
      const down = ease(u * 5) * ease((1 - u) * 5);
      for (let k = 0; k < peak.length; k++) {
        const e = bend[k * 4 + 2];
        const d = Math.hypot(cloth.x[e * 3] - px, cloth.x[e * 3 + 1] - py);
        if (d < 55) smoothed[k] = Math.min(1, smoothed[k] + 0.02 * down * (1 - (d / 55) ** 2));
        setRest(k, 0.72 + 0.28 * Math.max(smoothed[k], ((stroke + u) / 2) * 0.6));
      }
      cloth.step(
        (x, i) => {
          const d = Math.hypot(x[i * 3] - px, x[i * 3 + 1] - py);
          if (d < 55) x[i * 3 + 2] *= 1 - 0.07 * down * (1 - (d / 55) ** 2);
          x[i * 3] += (mat[i * 2] - x[i * 3]) * 0.0015;
          x[i * 3 + 1] += (mat[i * 2 + 1] - x[i * 3 + 1]) * 0.0015;
          floor(x, i);
        },
        { plastic: 0, contact: 0, keep: 0.85, iters: 14 },
      );
      if (s % 22 === 0) snap('smooth', (stroke + u) / 2, [px, py, down]);
    }
  });
  // ---- settle under its own weight
  for (let k = 0; k < peak.length; k++) setRest(k, 1);
  for (let s = 1; s <= 900; s++) {
    cloth.step(
      (x, i) => {
        x[i * 3] += (mat[i * 2] - x[i * 3]) * 0.002;
        x[i * 3 + 1] += (mat[i * 2 + 1] - x[i * 3 + 1]) * 0.002;
        x[i * 3 + 2] -= s < 600 ? 0.01 : 0.004;
        if (x[i * 3 + 2] < 0) x[i * 3 + 2] = 0;
      },
      { plastic: 0, contact: 0, keep: 0.8, iters: 14 },
    );
    if (s % 150 === 0) snap('smooth', 1);
  }
  return { sheet, cloth, frames, peak, rest: Float64Array.from(cloth.rest) };
}
