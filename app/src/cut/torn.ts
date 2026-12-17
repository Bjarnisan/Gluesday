/**
 * Torn by hand. Reference: references/03-torn-edges (NOTES.md).
 *
 * A tear is made in pulls: each pull runs fairly straight for 7-30 mm (kids short and chunky, a
 * careful adult ~2 cm "tear-and-pause" strokes), so the outline is a soft polygon whose kinks sit
 * at the pull boundaries. Tearing can't follow detail or make sharp corners: the intended line
 * is smoothed first. On top: low-frequency wander, a self-affine fractal roughness (H ~ 0.65-0.72,
 * 0.1-7 mm), occasional rip steps and tiny outward fibre teeth. Kids add thumb-pinch bites and
 * over-tears (short slits running into the paper).
 *
 * Every amplitude is clamped to a fraction of the LOCAL width of the paper (inside distance
 * field, cut/width.ts): a 2 mm torn strip of a letter keeps being a strip (people tear thin
 * things slowly), it doesn't turn into a pill or a string of blobs. Tears along the paper grain
 * wander about half as much as across it.
 * The renderer gets hints in meta: white core band width, fibre length, seed.
 */
import type { CutResult } from '../build/types';
import type { Vec2 } from '../model/types';
import { area, removeSelfIntersections, resample, signedArea, smoothRingVar, type Ring } from '../geometry/polygon';
import { LoopFbm, LoopNoise } from '../geometry/noise';
import { hashSeed, mulberry32 } from '../util/random';
import { analyzeRaw, arcAt, planStrokes } from './path';
import { grainFactor, lerp, type ToolContext } from './context';
import { insideField, ringHalfWidths } from './width';
import { inradius } from './region';

/** Fractions of the local paper width the tear may use (each side). */
const W_SMOOTH = 0.25;
const W_CHORD = 0.2;
const W_ERR = 0.12;
const W_BOW = 0.08;
const W_WANDER = 0.1;
const W_ROUGH = 0.08;
const W_RIP = 0.05;
const W_TEETH = 0.05;
const W_BITE = 0.18;
const W_OVER = 0.35;

export function tornCut(rings: Ring[], ctx: ToolContext): CutResult {
  const mm = ctx.pxPerMm;
  const sk = ctx.skill;
  const c = 1 - sk;
  const rf = 0.6 + 0.8 * ctx.rough;
  const paper = ctx.paper;
  const fibre = Math.max(0.3, paper.tearFiberMm);
  const rng = ctx.rng;
  const out: CutResult = { rings: [], slits: [], creases: [], flaps: [] };
  const field = insideField(rings, mm);
  // newsprint is strongly anisotropic (references/03: x0.4 along the grain), others ~x0.55
  const along = paper.id === 'newspaper' ? 0.4 : 0.55;
  rings.forEach((ring, ri) => {
    const isHole = signedArea(ring) < 0;
    const seed = hashSeed(ctx.seed, 'torn', ri);
    // 1. smooth (rounded corners), at a coarse spacing for speed
    const coarse = Math.max(1, 0.25 * mm);
    let r = resample(ring, coarse);
    if (r.length < 8) return;
    // (less smoothing when tearing right on the line, e.g. lettering, so glyphs stay readable)
    const onLine = Math.min(1, 0.4 + Math.max(0, ctx.marginMm) / 4);
    const sigBase = lerp(3.2, 1.3, sk) * onLine * mm;
    // amplitudes before the width clamps (px)
    const errAmp = lerp(1.5, 0.25, sk) * rf * onLine * mm;
    const wanderAmp = lerp(2.2, 0.9, sk) * rf * onLine * mm;
    const roughAmp = lerp(1.0, 0.32, sk) * rf * (0.65 + 0.35 * fibre) * (0.5 + 0.5 * onLine) * mm;
    const ripAmp = lerp(0.9, 0.25, sk) * rf * mm;
    const biteMax = 3.5 * c * onLine * mm;
    // widths above this never limit anything: don't measure further
    const probe = 0.5 * Math.max(sigBase / W_SMOOTH, wanderAmp / W_WANDER, roughAmp / W_ROUGH, errAmp / W_ERR, biteMax / W_BITE, 4 * mm);
    // a hole (letter counter) is also limited by its own size
    const holeW = isHole ? 2 * inradius(ring) : Infinity;
    const widths = (pts: Vec2[], nrm: Vec2[], spacing: number, stride: number): Float64Array => {
      const hw = field ? ringHalfWidths(field, pts, nrm, spacing, probe, { stride, minWinPx: 1.2 * mm }) : new Float64Array(pts.length).fill(probe);
      for (let i = 0; i < hw.length; i++) hw[i] = Math.min(2 * hw[i], holeW);
      return hw;
    };
    const info0 = analyzeRaw(r, coarse);
    const W0 = widths(r, info0.nrm, coarse, 2);
    const sig = new Float64Array(r.length);
    for (let i = 0; i < r.length; i++) sig[i] = Math.min(sigBase, W_SMOOTH * W0[i]);
    r = smoothRingVar(r, sig, coarse);
    if (r.length < 8) return;

    // 2. pulls: chords bent towards the line, with endpoint errors -> soft polygon
    const pi = analyzeRaw(r, coarse);
    const bounds = planStrokes(pi, [], rng, lerp(7, 15, sk) * onLine * mm, lerp(15, 28, sk) * onLine * mm, lerp(0.95, 0.5, sk));
    const m = bounds.length - 1;
    const follow = 1 - (1 - lerp(0.15, 0.8, Math.pow(sk, 0.8))) * onLine;
    const E = new Float64Array(m + 1);
    let e = 0;
    for (let j = 0; j < m; j++) {
      e = 0.45 * e + rng.gauss() * errAmp;
      E[j] = e;
    }
    E[m] = E[0];
    const n0 = pi.n;
    const base: Vec2[] = [];
    const kinks: number[] = []; // arc length (in base) of the pull boundaries
    let acc = 0;
    let prev: Vec2 | null = null;
    const clampAbs = (v: number, lim: number) => (v > lim ? lim : v < -lim ? -lim : v);
    for (let j = 0; j < m; j++) {
      const a = bounds[j], b = bounds[j + 1];
      const Pa = pi.pts[a % n0], Pb = pi.pts[b % n0];
      const Na = pi.nrm[a % n0], Nb = pi.nrm[b % n0];
      const Ea = clampAbs(E[j], W_ERR * W0[a % n0]), Eb = clampAbs(E[j + 1], W_ERR * W0[b % n0]);
      const A: Vec2 = [Pa[0] + Na[0] * Ea, Pa[1] + Na[1] * Ea];
      const B: Vec2 = [Pb[0] + Nb[0] * Eb, Pb[1] + Nb[1] * Eb];
      const sa = arcAt(pi, a), sb = arcAt(pi, b);
      const span = sb - sa || 1;
      // each pull also bows a little (the hand pulls in an arc)
      const bow = rng.gauss() * lerp(0.9, 0.15, sk) * rf * mm;
      kinks.push(acc);
      for (let i = a; i < b; i++) {
        const u = (arcAt(pi, i) - sa) / span;
        const k = i % n0;
        const Q = pi.pts[k], Nq = pi.nrm[k];
        const w = W0[k];
        const ee = clampAbs(E[j] + (E[j + 1] - E[j]) * u, W_ERR * w);
        const qx = Q[0] + Nq[0] * ee, qy = Q[1] + Nq[1] * ee;
        const cx = A[0] + (B[0] - A[0]) * u, cy = A[1] + (B[1] - A[1]) * u;
        // the pull's chord may not cut across a narrow part (a strip end, a thin arm)
        let dx = (1 - follow) * (cx - qx), dy = (1 - follow) * (cy - qy);
        const dl = Math.hypot(dx, dy), lim = W_CHORD * w;
        if (dl > lim) {
          dx *= lim / dl;
          dy *= lim / dl;
        }
        const bw = clampAbs(bow * 4 * u * (1 - u), W_BOW * w);
        const p: Vec2 = [qx + dx + Nq[0] * bw, qy + dy + Nq[1] * bw];
        if (prev) acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        base.push(p);
        prev = p;
      }
    }
    let br = removeSelfIntersections(base);
    if (br.length < 8) return;
    // skilled tearers' kinks are soft; kids' are abrupt
    {
      const bi = analyzeRaw(br, coarse);
      const Wb = widths(br, bi.nrm, coarse, 4);
      const s2 = new Float64Array(br.length);
      const sk2 = lerp(0.35, 1.6, sk) * mm;
      for (let i = 0; i < br.length; i++) s2[i] = Math.min(sk2, W_SMOOTH * Wb[i]);
      br = smoothRingVar(br, s2, coarse);
    }

    // 3. fine resample for the roughness
    const fine = Math.max(0.45, 0.04 * mm);
    const fr = resample(br, fine);
    const info = analyzeRaw(fr, fine);
    const L = info.L;
    const Wf = widths(fr, info.nrm, fine, Math.max(1, Math.round((0.3 * mm) / fine)));
    const wander = new LoopFbm(seed, L, { wavelength: lerp(45, 60, sk) * mm, minWavelength: 8 * mm, hurst: 0.85 });
    const rough = new LoopFbm(seed ^ 0x2545f491, L, { wavelength: lerp(5, 7, sk) * mm, minWavelength: 0.09 * mm, hurst: 0.68 });
    const teeth = new LoopNoise(seed ^ 0x68e31da4, L, 0.22 * mm);
    const teethAmp = 0.06 * fibre * mm;
    // occasional bigger "rips" where the tear jumped (steps of 0.5-2 mm over a short distance)
    const rip = new LoopNoise(seed ^ 0x1b873593, L, lerp(9, 18, sk) * mm);
    const disp = new Float64Array(info.n);
    for (let i = 0; i < info.n; i++) {
      const s = info.s[i];
      const w = Wf[i];
      // tears along the grain are straighter
      const t = info.tan[i];
      const gf = grainFactor(Math.atan2(t[1], t[0]), ctx.grainAngle, along);
      const ripv = Math.tanh(rip.at(s) * 4) * Math.min(ripAmp, W_RIP * w); // smooth-ish steps
      const tv = teeth.at(s);
      disp[i] =
        wander.at(s) * Math.min(wanderAmp * gf, W_WANDER * w) +
        rough.at(s) * Math.min(roughAmp * (0.75 + 0.25 * gf), W_ROUGH * w) +
        ripv +
        Math.max(0, tv) * tv * Math.min(teethAmp * 3, W_TEETH * w);
    }
    // kids: thumb-pinch bites (rounded V notches into the paper), never through a narrow part
    const brng = mulberry32(hashSeed(seed, 'bites'));
    if (sk < 0.55) {
      const count = Math.round((L / (45 * mm)) * (0.55 - sk) * 2.2 * rf + brng() * 0.8);
      for (let k = 0; k < count; k++) {
        const s0 = brng() * L;
        const i0 = Math.floor(s0 / fine) % info.n;
        const w = Wf[i0];
        const hw = Math.min((1.5 + brng() * 2.5) * mm, 1.2 * w);
        const depth = Math.min((1 + brng() * 2.5) * c * onLine * mm, W_BITE * w);
        if (depth < 0.15 * mm) continue;
        const span = Math.ceil(hw / fine);
        for (let di = -span; di <= span; di++) {
          const x = Math.abs(di * fine) / hw;
          if (x >= 1) continue;
          const i = (((i0 + di) % info.n) + info.n) % info.n;
          disp[i] -= depth * Math.pow(1 - x, 1.6);
        }
      }
    }
    const pts: Vec2[] = new Array(info.n);
    for (let i = 0; i < info.n; i++) {
      const q = info.pts[i], nn = info.nrm[i];
      pts[i] = [q[0] + nn[0] * disp[i], q[1] + nn[1] * disp[i]];
    }
    let res = removeSelfIntersections(pts);
    if (res.length < 3 || area(res) < Math.min(4 * mm * mm, 0.2 * area(ring))) return;
    const sa = signedArea(res);
    if (isHole ? sa > 0 : sa < 0) res = res.reverse();
    out.rings.push(res);

    // over-tears: short slits running into the paper at some pull boundaries (clumsy tearers)
    const pOver = sk < 0.6 ? lerp(0.35, 0, sk / 0.6) * rf : 0;
    if (pOver > 0 && !isHole) {
      const ratio = info.L / Math.max(1, acc);
      for (const kb of kinks) {
        if (brng() >= pOver) continue;
        const i = Math.min(info.n - 1, Math.max(0, Math.round((kb * ratio) / fine)));
        const p = pts[i], nn = info.nrm[i], t = info.tan[i];
        const len = Math.min((1.5 + brng() * 4) * mm * (0.6 + 0.6 * c) * onLine, W_OVER * Wf[i]);
        const ang = (brng() - 0.5) * 1.1;
        if (len < 0.5 * mm) continue;
        const ca = Math.cos(ang), sa2 = Math.sin(ang);
        // inward direction rotated by +-30 deg
        const dx = -nn[0] * ca + t[0] * sa2, dy = -nn[1] * ca + t[1] * sa2;
        const bend = (brng() - 0.5) * 0.4;
        const pts2: Vec2[] = [];
        for (let k = 0; k <= 4; k++) {
          const u = k / 4;
          const off = bend * len * u * u;
          pts2.push([p[0] + nn[0] * 0.3 * mm + (dx * u * len) + t[0] * off, p[1] + nn[1] * 0.3 * mm + (dy * u * len) + t[1] * off]);
        }
        out.slits.push({ points: pts2, widthPx: Math.max(0.6, 0.09 * mm) });
      }
    }
  });
  out.meta = {
    // (a 2 mm strip can't show a 1.5 mm white band on both sides)
    coreWidthMm: Math.min(paper.tearCoreMm * lerp(1.35, 0.8, sk), 0.25 * (ctx.featureMm ?? Infinity)),
    fiberMm: paper.tearFiberMm,
    tearSeed: ctx.seed % 65536,
    edgeRoughMm: lerp(1.0, 0.32, sk) * rf,
  };
  return out;
}
