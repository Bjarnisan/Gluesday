/**
 * Shape layers -> paper pieces (stars, trees, hearts, snowflakes...). OWNER: fonts agent.
 *
 * Every shape is designed in a unit box and fitted to the layer's width x height (build px,
 * centred on the layer origin). Shapes are made the way a crafter makes them: a main piece in
 * the layer's paper (colour or picture) plus, for some shapes, small glued-on accent pieces
 * (tree trunk + star topper, ornament cap + band, stocking cuff + heel/toe, gift lid + ribbon +
 * bow, bell bow + clapper, candy-cane stripes). The outline drawn before cutting is a little
 * freehand (smooth seeded warp); the cut tool adds the scissor / knife / tear character.
 *
 * Snowflakes are real folded-paper snowflakes (fonts/snowflake.ts): 6-fold, mirrored snips,
 * holes, slipped layers, with the fold creases printed faintly on the paper.
 *
 * All outlines are exact (PieceSource.outline); the array order is the stacking order.
 */
import type { FillSpec, PieceSource, SourceContext } from './types';
import type { PieceLook, RGB, ShapeKind, ShapeLayer, Vec2 } from '../model/types';
import { beyondHumanScale, beyondPhysicsScale, ladderToResearch } from '../model/skill';
import { getAssetBitmap } from '../assets/assetStore';
import { hashSeed, Rng } from '../util/random';
import { boundsOf, ellipseRing, noise2, normalizeEvenOdd, orientCW, rasterizeRings, rectRing, reverseRing, signedArea, traceMask, pointInRing, type Ring } from '../fonts/geom';
import { colorDistance, MASK_PAD, paperThicknessMm, pieceFromMask, pieceFromRings, pieceFromUnion, shade } from '../fonts/common';
import { designFlake, rasterizeFlake } from '../fonts/snowflake';
import { isMotifKind, motifRings } from './motifs';
import { snowSource } from '../snowflake/source';
import type { SnowPiece } from '../snowflake/geometry';
import { PAPER } from '../model/paperColours';

// ---------------------------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------------------------

interface Part {
  key: string;
  /** Unit-space polygons: 'rings' = exact even-odd ring set, 'union' = overlapping polygons (all CW). */
  rings: Ring[];
  mode: 'rings' | 'union';
  /** The part is trimmed to these unit-space rings (e.g. a band glued across a bauble). */
  clip?: Ring[];
  /** Accent paper colour; undefined = the layer's own fill. */
  color?: RGB;
  /** Height above the card in paper thicknesses (things glued on top sit higher). */
  lift: number;
}

const GOLD = '#d9ab3c';
const SILVER = '#c3c6c9';
const RED = PAPER.red;
const GREEN = '#22774a';
const WHITE = '#f7f3ea';
const BROWN = '#7a4b2b';

/** First candidate that stands out from the main colour. */
function accent(main: RGB, candidates: RGB[], minDist = 0.28): RGB {
  for (const c of candidates) if (colorDistance(main, c) >= minDist) return c;
  let best = candidates[0];
  for (const c of candidates) if (colorDistance(main, c) > colorDistance(main, best)) best = c;
  return best;
}

const cw = (r: Ring): Ring => orientCW(r);
const ccw = (r: Ring): Ring => (signedArea(r) > 0 ? reverseRing(r) : r);

/** Closed Catmull-Rom spline through control points (repeat a point to make a corner). */
function smoothClosed(ctrl: Vec2[], perSeg = 10): Ring {
  const n = ctrl.length;
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    if (p1[0] === p2[0] && p1[1] === p2[1]) continue;
    for (let k = 0; k < perSeg; k++) {
      const t = k / perSeg, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

function starRing(cx: number, cy: number, R: number, ri: number, points: number, rng?: Rng, rot = -90): Ring {
  const out: Ring = [];
  for (let i = 0; i < points * 2; i++) {
    const outerPt = i % 2 === 0;
    const r = (outerPt ? R : R * ri) * (rng ? 1 + rng.range(-0.035, 0.035) : 1);
    const a = ((rot + (180 / points) * i + (rng ? rng.range(-1.6, 1.6) : 0)) * Math.PI) / 180;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

function heartRing(cx: number, cy: number, s: number, n = 120): Ring {
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    out.push([cx + (x / 34) * s, cy + (y / 34) * s]);
  }
  return cw(out);
}

/** Polygon around a centreline with round caps (no self intersections for gentle curves). */
function strokeRing(line: Vec2[], hw: number): Ring {
  const n = line.length;
  const normals: Vec2[] = line.map((p, i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
  const left: Vec2[] = line.map((p, i) => [p[0] + normals[i][0] * hw, p[1] + normals[i][1] * hw]);
  const right: Vec2[] = line.map((p, i) => [p[0] - normals[i][0] * hw, p[1] - normals[i][1] * hw]);
  const cap = (c: Vec2, nrm: Vec2, sign: number): Vec2[] => {
    const out: Vec2[] = [];
    const a0 = Math.atan2(nrm[1], nrm[0]);
    for (let k = 1; k < 10; k++) {
      const a = a0 + sign * Math.PI * (k / 10);
      out.push([c[0] + Math.cos(a) * hw, c[1] + Math.sin(a) * hw]);
    }
    return out;
  };
  const ring: Ring = [...left, ...cap(line[n - 1], normals[n - 1], -1), ...right.reverse(), ...cap(line[0], [-normals[0][0], -normals[0][1]], -1)];
  return cw(ring);
}

/** Ribbon tail hanging from the knot to `end`, widening a little, with a fishtail (V) cut end. */
function ribbonTail(knot: Vec2, end: Vec2, w0: number, w1: number): Ring {
  const dx = end[0] - knot[0], dy = end[1] - knot[1];
  const l = Math.hypot(dx, dy) || 1;
  const t: Vec2 = [dx / l, dy / l];
  const n: Vec2 = [-t[1], t[0]];
  const notch = w1 * 0.8;
  return cw([
    [knot[0] + n[0] * w0, knot[1] + n[1] * w0],
    [end[0] + n[0] * w1, end[1] + n[1] * w1],
    [end[0] - t[0] * notch, end[1] - t[1] * notch],
    [end[0] - n[0] * w1, end[1] - n[1] * w1],
    [knot[0] - n[0] * w0, knot[1] - n[1] * w0],
  ]);
}

/** Teardrop loop (ribbon bow) from the knot towards `dir`, length l, width w. */
function bowLoop(knot: Vec2, dirDeg: number, l: number, w: number): Ring {
  const out: Ring = [];
  const a = (dirDeg * Math.PI) / 180;
  const ux: Vec2 = [Math.cos(a), Math.sin(a)];
  const uy: Vec2 = [-ux[1], ux[0]];
  for (let i = 0; i < 28; i++) {
    const t = (i / 28) * Math.PI * 2;
    const x = (1 - Math.cos(t)) / 2; // 0..1 along the loop
    const y = Math.sin(t) * Math.pow(x, 0.7) * (1 - 0.35 * x);
    out.push([knot[0] + ux[0] * x * l + uy[0] * y * w, knot[1] + ux[1] * x * l + uy[1] * y * w]);
  }
  return cw(out);
}

// ---------------------------------------------------------------------------------------------
// Shape designs (unit-ish space, y down; fitted to the layer box afterwards)
// ---------------------------------------------------------------------------------------------

function designShape(kind: ShapeKind, main: RGB, rng: Rng): Part[] {
  switch (kind) {
    case 'rect':
      return [{ key: 'main', rings: [cw(rectRing(-0.5, -0.5, 0.5, 0.5))], mode: 'rings', lift: 0 }];
    case 'circle':
      return [{ key: 'main', rings: [cw(ellipseRing(0, 0, 0.5, 0.5, 120))], mode: 'rings', lift: 0 }];
    case 'star':
      return [{ key: 'main', rings: [cw(starRing(0, 0, 0.5, rng.range(0.42, 0.5), 5, rng))], mode: 'rings', lift: 0 }];
    case 'heart':
      return [{ key: 'main', rings: [heartRing(0, 0, 1)], mode: 'rings', lift: 0 }];
    case 'moon':
      return [{ key: 'main', rings: [cw(crescent(0.5, [0.2, -0.13], 0.42))], mode: 'rings', lift: 0 }];
    case 'tree':
      return treeParts(main, rng);
    case 'ornament':
      return ornamentParts(main, rng);
    case 'stocking':
      return stockingParts(main, rng);
    case 'bell':
      return bellParts(main, rng);
    case 'candy-cane':
      return caneParts(main, rng);
    case 'gift':
      return giftParts(main, rng);
    default:
      if (isMotifKind(kind)) return [{ key: 'main', rings: normalizeEvenOdd(motifRings(kind)), mode: 'rings', lift: 0 }];
      return [{ key: 'main', rings: [cw(rectRing(-0.5, -0.5, 0.5, 0.5))], mode: 'rings', lift: 0 }];
  }
}

/** Crescent: circle (0,0,r1) minus circle (c2, r2). */
function crescent(r1: number, c2: Vec2, r2: number): Ring {
  const d = Math.hypot(c2[0], c2[1]);
  const phi = Math.atan2(c2[1], c2[0]);
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const delta = Math.acos(Math.max(-1, Math.min(1, a / r1)));
  const out: Ring = [];
  const N = 90;
  // outer arc: the long way round, away from the bite
  for (let i = 0; i <= N; i++) {
    const t = phi + delta + ((2 * Math.PI - 2 * delta) * i) / N;
    out.push([r1 * Math.cos(t), r1 * Math.sin(t)]);
  }
  // inner arc: from the end intersection back to the start, through the side facing the centre
  const P0: Vec2 = [r1 * Math.cos(phi - delta), r1 * Math.sin(phi - delta)];
  const P1: Vec2 = [r1 * Math.cos(phi + delta), r1 * Math.sin(phi + delta)];
  const b0 = Math.atan2(P0[1] - c2[1], P0[0] - c2[0]);
  const b1 = Math.atan2(P1[1] - c2[1], P1[0] - c2[0]);
  let sweep = b0 - b1;
  while (sweep < 0) sweep += Math.PI * 2;
  while (sweep >= Math.PI * 2) sweep -= Math.PI * 2;
  for (let i = 1; i < N; i++) {
    const t = b0 - (sweep * i) / N;
    out.push([c2[0] + r2 * Math.cos(t), c2[1] + r2 * Math.sin(t)]);
  }
  return out;
}

function treeParts(main: RGB, rng: Rng): Part[] {
  const n = rng.chance(0.55) ? 3 : 4;
  const zig = rng.chance(0.5);
  const span = 0.8;
  const h = span * (n === 3 ? 0.47 : 0.38);
  const step = (span - h) / (n - 1);
  const parts: Part[] = [];
  let lastBottom = 0;
  const tiers: Part[] = [];
  for (let i = 0; i < n; i++) {
    const top = -0.4 + i * step;
    const bot = top + h;
    lastBottom = bot;
    const w = 0.2 + (0.29 * (i + 1)) / n + rng.range(-0.015, 0.015);
    const pts: Ring = [[rng.range(-0.01, 0.01), top]];
    // right side: slightly concave, ending in a branch tip that flicks out a little
    const dip = 0.022;
    for (let k = 1; k < 6; k++) {
      const t = k / 6;
      pts.push([w * t - dip * Math.sin(Math.PI * t), top + (bot - top) * t]);
    }
    pts.push([w + 0.018, bot + 0.008]);
    if (zig) {
      // pine-branch teeth along the bottom; tips at both corners
      const teeth = 2 + i;
      for (let k = 1; k < teeth * 2; k++) {
        const t = k / (teeth * 2);
        const x = w + 0.018 - t * (2 * w + 0.036);
        pts.push([x, k % 2 ? bot - 0.045 : bot + 0.004]);
      }
    } else {
      for (let k = 1; k < 8; k++) {
        const t = k / 8;
        pts.push([w + 0.018 - t * (2 * w + 0.036), bot - 0.04 * Math.sin(Math.PI * t)]);
      }
    }
    pts.push([-w - 0.018, bot + 0.008]);
    for (let k = 5; k >= 1; k--) {
      const t = k / 6;
      pts.push([-w * t + dip * Math.sin(Math.PI * t), top + (bot - top) * t]);
    }
    tiers.push({ key: `tier${i}`, rings: [cw(pts)], mode: 'rings', lift: n - 1 - i });
  }
  const trunkW = rng.range(0.06, 0.08);
  parts.push({ key: 'trunk', rings: [cw(rectRing(-trunkW, lastBottom - 0.06, trunkW, lastBottom + 0.12))], mode: 'rings', color: BROWN, lift: 0 });
  // lower tiers first so the upper ones overlap them
  for (let i = tiers.length - 1; i >= 0; i--) parts.push(tiers[i]);
  parts.push({ key: 'topper', rings: [cw(starRing(0, -0.42, 0.1, 0.45, 5, rng))], mode: 'rings', color: accent(main, [GOLD, RED, WHITE]), lift: n });
  return parts;
}

function ornamentParts(main: RGB, rng: Rng): Part[] {
  const ball = cw(ellipseRing(0, 0.08, 0.42, 0.42, 120));
  const parts: Part[] = [{ key: 'main', rings: [ball], mode: 'rings', lift: 0 }];
  const bandColor = accent(main, [WHITE, GOLD, RED, GREEN]);
  const clip = [cw(ellipseRing(0, 0.08, 0.415, 0.415, 120))];
  const v = rng.float();
  if (v < 0.5) {
    // zigzag band
    const teeth = rng.int(6, 8);
    const amp = rng.range(0.03, 0.05);
    const half = rng.range(0.05, 0.075);
    const top: Ring = [];
    const bot: Ring = [];
    for (let k = 0; k <= teeth * 2; k++) {
      const x = -0.5 + k / (teeth * 2);
      const dy = k % 2 ? -amp : amp;
      top.push([x, 0.08 - half + dy]);
      bot.push([x, 0.08 + half + dy]);
    }
    parts.push({ key: 'band', rings: [cw([...top, ...bot.reverse()])], mode: 'rings', clip, color: bandColor, lift: 1 });
  } else if (v < 0.75) {
    // two straight stripes
    const g = rng.range(0.1, 0.14);
    const sw = rng.range(0.04, 0.06);
    parts.push({ key: 'band', rings: [cw(rectRing(-0.5, 0.08 - g - sw, 0.5, 0.08 - g + sw)), cw(rectRing(-0.5, 0.08 + g - sw, 0.5, 0.08 + g + sw))], mode: 'union', clip, color: bandColor, lift: 1 });
  } else {
    // wavy band
    const half = rng.range(0.05, 0.07);
    const waves = rng.range(1.5, 2.5);
    const top: Ring = [];
    const bot: Ring = [];
    for (let k = 0; k <= 40; k++) {
      const x = -0.5 + k / 40;
      const dy = 0.04 * Math.sin(x * Math.PI * 2 * waves);
      top.push([x, 0.08 - half + dy]);
      bot.push([x, 0.08 + half + dy]);
    }
    parts.push({ key: 'band', rings: [cw([...top, ...bot.reverse()])], mode: 'rings', clip, color: bandColor, lift: 1 });
  }
  const capColor = accent(main, [GOLD, SILVER], 0.2);
  const capW = rng.range(0.1, 0.13);
  const cap = cw(smoothClosed([[-capW, -0.42], [-capW, -0.42], [capW, -0.42], [capW, -0.42], [capW + 0.01, -0.3], [capW + 0.01, -0.3], [-capW - 0.01, -0.3], [-capW - 0.01, -0.3]], 4));
  const loopOuter = cw(ellipseRing(0, -0.47, 0.065, 0.065, 40));
  const loopHole = ccw(ellipseRing(0, -0.475, 0.034, 0.034, 30));
  parts.push({ key: 'cap', rings: [cap, loopOuter, loopHole], mode: 'union', color: capColor, lift: 1 });
  return parts;
}

function stockingParts(main: RGB, rng: Rng): Part[] {
  const toe = rng.range(0.42, 0.48);
  const body = cw(
    smoothClosed(
      [
        [-0.27, -0.44],
        [-0.27, -0.44],
        [0.12, -0.44],
        [0.12, -0.44],
        [0.13, -0.02],
        [0.2, 0.13],
        [toe - 0.08, 0.2],
        [toe, 0.32],
        [toe - 0.05, 0.44],
        [0.26, 0.5],
        [0.02, 0.48],
        [-0.2, 0.41],
        [-0.29, 0.24],
        [-0.28, 0.0],
      ],
      10,
    ),
  );
  const parts: Part[] = [{ key: 'main', rings: [body], mode: 'rings', lift: 0 }];
  const cuffColor = accent(main, [WHITE, RED, GOLD]);
  const patchColor = accent(main, [cuffColor === WHITE ? GREEN : WHITE, RED, GOLD].filter((c) => c !== cuffColor));
  const clip = [cw(smoothClosed([[-0.26, -0.43], [0.11, -0.43], [0.12, -0.02], [0.2, 0.14], [toe - 0.085, 0.21], [toe - 0.01, 0.32], [toe - 0.055, 0.43], [0.26, 0.49], [0.02, 0.47], [-0.19, 0.4], [-0.28, 0.24], [-0.27, 0]], 10))];
  parts.push({ key: 'heel', rings: [cw(ellipseRing(-0.24, 0.43, 0.15, 0.14, 50))], mode: 'rings', clip, color: patchColor, lift: 1 });
  parts.push({ key: 'toe', rings: [cw(ellipseRing(toe + 0.01, 0.38, 0.15, 0.15, 50))], mode: 'rings', clip, color: patchColor, lift: 1 });
  // fluffy cuff: wavy bottom edge, a bit wider than the leg
  const cuff: Ring = [[-0.33, -0.52], [0.18, -0.52]];
  const scallops = rng.int(4, 5);
  for (let k = 0; k <= 30; k++) {
    const t = k / 30;
    const x = 0.18 - t * 0.51;
    cuff.push([x, -0.3 + 0.025 * Math.abs(Math.sin(t * Math.PI * scallops)) + rng.range(-0.004, 0.004)]);
  }
  parts.push({ key: 'cuff', rings: [cw(cuff)], mode: 'rings', color: cuffColor, lift: 1 });
  return parts;
}

function bellParts(main: RGB, rng: Rng): Part[] {
  const flare = rng.range(0.43, 0.48);
  const half: Vec2[] = [
    [0.09, -0.39],
    [0.16, -0.33],
    [0.2, -0.22],
    [0.22, -0.08],
    [0.25, 0.06],
    [0.31, 0.17],
    [flare - 0.06, 0.25],
    [flare, 0.29],
    [flare, 0.29],
    [flare - 0.01, 0.33],
    [flare - 0.01, 0.33],
  ];
  const ctrl: Vec2[] = [[0, -0.405], ...half, [0, 0.345], ...half.map(([x, y]) => [-x, y] as Vec2).reverse()];
  const body = cw(smoothClosed(ctrl, 8));
  const parts: Part[] = [];
  parts.push({ key: 'clapper', rings: [cw(ellipseRing(0, 0.37, 0.085, 0.085, 40))], mode: 'rings', color: shade(main, 0.55), lift: 0 });
  parts.push({ key: 'main', rings: [body], mode: 'rings', lift: 1 });
  if (rng.chance(0.6)) {
    const y0 = rng.range(0.15, 0.19);
    const band: Ring = [];
    for (let k = 0; k <= 20; k++) band.push([-0.5 + k / 20, y0 - 0.02 * Math.sin((k / 20) * Math.PI)]);
    for (let k = 20; k >= 0; k--) band.push([-0.5 + k / 20, y0 + 0.058 - 0.02 * Math.sin((k / 20) * Math.PI)]);
    parts.push({ key: 'band', rings: [cw(band)], mode: 'rings', clip: [body], color: accent(main, [GOLD, WHITE]), lift: 2 });
  }
  const bowColor = accent(main, [RED, GREEN, GOLD]);
  const knot: Vec2 = [0, -0.43];
  const bow: Ring[] = [
    bowLoop(knot, 200, 0.24, 0.17),
    bowLoop(knot, -20, 0.24, 0.17),
    ribbonTail(knot, [-0.12 + rng.range(-0.02, 0.02), -0.25], 0.03, 0.042),
    ribbonTail(knot, [0.12 + rng.range(-0.02, 0.02), -0.24], 0.03, 0.042),
    cw(ellipseRing(knot[0], knot[1], 0.05, 0.045, 24)),
  ];
  parts.push({ key: 'bow', rings: bow, mode: 'union', color: bowColor, lift: 3 });
  return parts;
}

function caneLine(): Vec2[] {
  const line: Vec2[] = [];
  for (let y = 0.5; y > -0.2; y -= 0.05) line.push([0.12, y]);
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI;
    line.push([-0.06 + 0.18 * Math.cos(a), -0.2 - 0.18 * Math.sin(a)]);
  }
  line.push([-0.24, -0.14], [-0.24, -0.08]);
  return line;
}

function caneParts(main: RGB, rng: Rng): Part[] {
  const line = caneLine();
  const hw = 0.085;
  const body = strokeRing(line, hw);
  const stripeColor = accent(main, [WHITE, RED]);
  // stripes: tilted bands across the cane, every `period` along its length
  const lens: number[] = [0];
  for (let i = 1; i < line.length; i++) lens.push(lens[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const L = lens[lens.length - 1];
  const period = rng.range(0.13, 0.16);
  const sw = period * rng.range(0.38, 0.5);
  const tilt = rng.range(0.55, 0.8);
  // position + normal along the centreline at arc length s (straight beyond the ends)
  const frame = (s: number): { p: Vec2; nr: Vec2 } => {
    let i = 1;
    while (i < lens.length - 1 && lens[i] < s) i++;
    const a = line[i - 1], b = line[i];
    const dl = Math.max(1e-6, lens[i] - lens[i - 1]);
    const t = (s - lens[i - 1]) / dl;
    const tg: Vec2 = [(b[0] - a[0]) / dl, (b[1] - a[1]) / dl];
    return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], nr: [-tg[1], tg[0]] };
  };
  // stripes follow the cane round the hook: edges are lines s = s0 + tilt * n in cane coordinates
  const stripes: Ring[] = [];
  const ext = hw * 1.2;
  for (let s0 = period * 0.5; s0 < L - 0.05; s0 += period) {
    const edge = (s1: number): Vec2[] => {
      const pts: Vec2[] = [];
      for (let k = 0; k <= 8; k++) {
        const n = -ext + (2 * ext * k) / 8;
        const { p, nr } = frame(s1 + tilt * n);
        pts.push([p[0] + nr[0] * n, p[1] + nr[1] * n]);
      }
      return pts;
    };
    stripes.push(cw([...edge(s0), ...edge(s0 + sw).reverse()]));
  }
  return [
    { key: 'main', rings: [body], mode: 'rings', lift: 0 },
    { key: 'stripes', rings: stripes, mode: 'union', clip: [strokeRing(line, hw * 0.93)], color: stripeColor, lift: 1 },
  ];
}

function giftParts(main: RGB, rng: Rng): Part[] {
  const ribbon = accent(main, [GOLD, RED, WHITE, GREEN]);
  const rw = rng.range(0.055, 0.075);
  const bodyW = rng.range(0.37, 0.41);
  const parts: Part[] = [
    { key: 'main', rings: [cw(rectRing(-bodyW, -0.13, bodyW, 0.5))], mode: 'rings', lift: 0 },
    { key: 'ribbon', rings: [cw(rectRing(-rw, -0.11, rw, 0.49))], mode: 'rings', color: ribbon, lift: 1 },
    { key: 'lid', rings: [cw(rectRing(-bodyW - 0.05, -0.27, bodyW + 0.05, -0.09))], mode: 'rings', color: shade(main, 0.86), lift: 1 },
    { key: 'lid-ribbon', rings: [cw(rectRing(-rw, -0.265, rw, -0.095))], mode: 'rings', color: ribbon, lift: 2 },
  ];
  const knot: Vec2 = [0, -0.29];
  const loopL = rng.range(0.22, 0.27);
  parts.push({
    key: 'bow',
    rings: [
      bowLoop(knot, 200 + rng.range(-6, 6), loopL, 0.19),
      bowLoop(knot, -20 + rng.range(-6, 6), loopL, 0.19),
      ribbonTail(knot, [-0.17 + rng.range(-0.02, 0.02), -0.12], 0.035, 0.05),
      ribbonTail(knot, [0.17 + rng.range(-0.02, 0.02), -0.11], 0.035, 0.05),
      cw(ellipseRing(knot[0], knot[1], 0.055, 0.05, 24)),
    ],
    mode: 'union',
    color: ribbon,
    lift: 3,
  });
  return parts;
}

// ---------------------------------------------------------------------------------------------
// Fitting + warping
// ---------------------------------------------------------------------------------------------

const WARP: Partial<Record<ShapeKind, number>> = {
  rect: 0.004,
  circle: 0.007,
  star: 0.01,
  heart: 0.01,
  tree: 0.009,
  ornament: 0.006,
  stocking: 0.012,
  bell: 0.009,
  'candy-cane': 0.008,
  gift: 0.005,
  moon: 0.01,
};

/** Maps unit-space parts into layer build px: fit the union bbox to the box, then a freehand warp. */
function fitter(parts: Part[], W: number, H: number, kind: ShapeKind, seed: number): (r: Ring) => Ring {
  const b = boundsOf(parts.flatMap((p) => p.rings.filter((r) => signedArea(r) > 0)));
  const bw = Math.max(1e-6, b.x1 - b.x0);
  const bh = Math.max(1e-6, b.y1 - b.y0);
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  // motifs keep their proportions inside the box (an egg must not become a circle)
  const even = isMotifKind(kind) ? Math.min(W / bw, H / bh) : 0;
  const amp = WARP[kind] ?? (even ? 0.006 : 0);
  const f = 1.6;
  return (r) =>
    r.map(([x, y]) => {
      let ux = (x - cx) / bw;
      let uy = (y - cy) / bh;
      if (amp > 0) {
        const dx = amp * noise2(ux * f + 4.3, uy * f + 1.7, seed);
        const dy = amp * noise2(ux * f - 2.9, uy * f + 8.1, seed + 77);
        ux += dx;
        uy += dy;
      }
      return (even ? [ux * bw * even, uy * bh * even] : [ux * W, uy * H]) as Vec2;
    });
}

// ---------------------------------------------------------------------------------------------
// Fills
// ---------------------------------------------------------------------------------------------

interface ImageCover {
  image: CanvasImageSource;
  iw: number;
  ih: number;
}

async function loadCover(layer: ShapeLayer): Promise<ImageCover | null> {
  if (layer.fill.kind !== 'image') return null;
  try {
    const bmp = await getAssetBitmap(layer.fill.assetId);
    return { image: bmp, iw: bmp.width, ih: bmp.height };
  } catch {
    return null;
  }
}

/** The picture covers the layer box (centre crop), drawn in the piece's mask px. */
function coverFill(c: ImageCover, W: number, H: number, originX: number, originY: number): FillSpec {
  const s = Math.max(W / c.iw, H / c.ih);
  const dw = c.iw * s;
  const dh = c.ih * s;
  return { kind: 'image', image: c.image, sx: 0, sy: 0, sw: c.iw, sh: c.ih, dx: -dw / 2 - originX, dy: -dh / 2 - originY, dw, dh };
}

// ---------------------------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------------------------

function shapeLook(look: PieceLook): PieceLook {
  // Shapes are cut on the drawn line from (usually) unprinted paper: no margin, keep every hole.
  return { ...look, cut: { ...look.cut, marginMm: 0, fillHoles: false } };
}

function intersectPiece(key: string, ringsPx: Ring[], mode: Part['mode'], clipPx: Ring[], fill: FillSpec, look: PieceLook, opts: { elevationMm: number; seed: number }): PieceSource | null {
  const polys = mode === 'rings' ? normalizeEvenOdd(ringsPx) : ringsPx;
  const b = boundsOf(polys.filter((r) => signedArea(r) > 0));
  if (!isFinite(b.x0)) return null;
  const ox = Math.floor(b.x0) - MASK_PAD;
  const oy = Math.floor(b.y0) - MASK_PAD;
  const w = Math.ceil(b.x1) - ox + MASK_PAD;
  const h = Math.ceil(b.y1) - oy + MASK_PAD;
  const a = rasterizeRings(polys, w, h, ox, oy);
  const c = rasterizeRings(normalizeEvenOdd(clipPx), w, h, ox, oy);
  for (let i = 0; i < a.data.length; i++) a.data[i] = Math.round((a.data[i] * c.data[i]) / 255);
  return pieceFromMask(key, a, ox, oy, fill, look, { marginMm: 0, ...opts });
}

/**
 * The lines a shape is going to be cut along, layer px, before anything is cut: one entry per piece of paper (its rings with their holes).
 * The hand strays from them by a mm or less. Null = not known before the paper is folded and snipped (a snowflake).
 */
export function drawnShape(layer: ShapeLayer): Ring[][] | null {
  if (layer.snow || layer.shape === 'snowflake') return null;
  const W = Math.max(4, layer.width), H = Math.max(4, layer.height);
  if (layer.shape === 'polygon') return [[(layer.points?.length ?? 0) >= 3 ? (layer.points as Ring) : rectRing(-W / 2, -H / 2, W / 2, H / 2)]];
  const parts = designShape(layer.shape, layer.fill.kind === 'color' ? layer.fill.color : '#d8cfc0', new Rng(hashSeed(layer.seed >>> 0, 'design', layer.shape)));
  const fit = fitter(parts, W, H, layer.shape, hashSeed(layer.seed >>> 0, 'warp'));
  // (what is trimmed to another part lies on that one)
  return parts.filter((q) => !q.clip).flatMap((q) => (q.mode === 'union' ? q.rings.map((r) => [fit(r)]) : [q.rings.map(fit)]));
}

export async function shapeSources(layer: ShapeLayer, ctx: SourceContext): Promise<PieceSource[]> {
  const W = Math.max(4, layer.width * ctx.buildScale);
  const H = Math.max(4, layer.height * ctx.buildScale);
  const look = shapeLook(ctx.look);
  // (a page: its ink is drawn smooth, a screen of dots would saw-tooth the small print, and its other side with it: more on one piece than on the next)
  if (look.paper.used === 'page') {
    const p = look.paper;
    look.paper = { ...p, printMode: p.printMode === 'auto' ? 'photo' : p.printMode, usedThrough: p.showThrough ?? new Rng(hashSeed(layer.seed >>> 0, 'through')).range(0.05, 0.16), showThrough: 0 };
  }
  const main: RGB = layer.fill.kind === 'color' ? layer.fill.color : '#d8cfc0';
  const cover = await loadCover(layer);
  const thick = paperThicknessMm(look);
  const pieceSeed = (key: string) => hashSeed(layer.seed >>> 0, 'shape', key);

  const finish = (p: PieceSource | null, isMain: boolean): PieceSource | null => {
    if (!p) return null;
    if (isMain && cover) p.fill = coverFill(cover, W, H, p.originX, p.originY);
    return p;
  };

  // folded, snipped and unfolded by the user (snowflake/)
  if (layer.snow) {
    const p = finish(await snowSource(layer as ShapeLayer & { snow: SnowPiece }, ctx, { kind: 'color', color: main }, look, pieceSeed('main')), true);
    return p ? [p] : [];
  }

  if (layer.shape === 'snowflake') {
    const p = finish(snowflakePiece(layer, ctx, W, H, main, look, pieceSeed('main')), true);
    return p ? [p] : [];
  }

  if (layer.shape === 'polygon') {
    const pts = (layer.points ?? []).map(([x, y]) => [x * ctx.buildScale, y * ctx.buildScale] as Vec2);
    const ring = pts.length >= 3 ? pts : rectRing(-W / 2, -H / 2, W / 2, H / 2);
    const p = finish(pieceFromUnion('main', [cw(ring)], { kind: 'color', color: main }, look, { marginMm: 0, seed: pieceSeed('main') }), true);
    return p ? [p] : [];
  }

  const rng = new Rng(hashSeed(layer.seed >>> 0, 'design', layer.shape));
  const parts = designShape(layer.shape, main, rng);
  const fit = fitter(parts, W, H, layer.shape, hashSeed(layer.seed >>> 0, 'warp'));
  const out: PieceSource[] = [];
  // (the trunk of a tree, the bow of a bell: of another paper, which was not round anything before)
  const { used, ...bare } = ctx.look.paper, other = used ? { ...look, paper: bare } : look;
  for (const part of parts) {
    const isMain = part.color === undefined, own = isMain ? look : other;
    const fill: FillSpec = { kind: 'color', color: part.color ?? main };
    const ringsPx = part.rings.map(fit);
    const opts = { elevationMm: part.lift * thick, marginMm: 0, seed: pieceSeed(part.key) };
    let p: PieceSource | null;
    if (part.clip) p = intersectPiece(part.key, ringsPx, part.mode, part.clip.map(fit), fill, own, opts);
    else if (part.mode === 'rings') p = pieceFromRings(part.key, ringsPx, fill, own, opts);
    else p = pieceFromUnion(part.key, ringsPx, fill, own, opts);
    const done = finish(p, isMain);
    if (done) out.push(done);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Snowflake
// ---------------------------------------------------------------------------------------------

/**
 * The smallest snip a pair of scissors manages (mm): the 1.8 + 2.8 mm rule is calibrated on the research index, wider
 * for clumsy hands; the scissors' physical limit x beyondPhysicsScale (.75 at God-like, 1 up to Master paper artist).
 */
export function snowflakeMinCutMm(research: number, ladderSkill: number): number {
  return (1.8 + (1 - research) * 2.8) * beyondPhysicsScale(ladderSkill);
}

function snowflakePiece(layer: ShapeLayer, ctx: SourceContext, W: number, H: number, main: RGB, look: PieceLook, seed: number): PieceSource | null {
  const rx = W / 2;
  const ry = H / 2;
  const pxPerMm = ctx.pxPerMm * ctx.buildScale;
  const radiusMm = Math.min(rx, ry) / Math.max(1e-6, pxPerMm);
  // the smallest snip a pair of scissors manages at this size (wider for clumsy hands). look.cut.skill is a LADDER
  // value (model/skill.ts); the 1.8 + 2.8 mm rule is calibrated on the research index
  const skill = ladderToResearch(look.cut.skill);
  const ladder = look.cut.skill; // the LADDER value, for beyondHumanScale / beyondPhysicsScale
  const minCutMm = snowflakeMinCutMm(skill, ladder);
  const minW = Math.min(0.15, Math.max(0.045, minCutMm / Math.max(1, radiusMm)));
  const complexity = Math.max(0.25, Math.min(1, (radiusMm - 6) / 30));
  const design = designFlake(hashSeed(layer.seed >>> 0, 'flake'), complexity, minW, beyondHumanScale(ladder));
  const ox = Math.floor(-rx * 1.08) - MASK_PAD;
  const oy = Math.floor(-ry * 1.08) - MASK_PAD;
  const w = Math.ceil(rx * 1.08) - ox + MASK_PAD;
  const h = Math.ceil(ry * 1.08) - oy + MASK_PAD;
  const raw = rasterizeFlake(design, rx, ry, w, h, ox, oy);
  // keep the largest piece of paper (anything that fell off when unfolding is gone) + its holes
  const traced = traceMask(raw, 127.5, 0.25);
  const outers = traced.filter((r) => signedArea(r) > 0);
  if (!outers.length) return null;
  let best = outers[0];
  for (const r of outers) if (signedArea(r) > signedArea(best)) best = r;
  const holes = traced.filter((r) => signedArea(r) < 0 && pointInRing(r[0], best) && Math.abs(signedArea(r)) > 2);
  const ringsPx = [best, ...holes].map((r) => r.map(([x, y]) => [x + ox, y + oy] as Vec2));
  const creases = (g: OffscreenCanvasRenderingContext2D, originX: number, originY: number) => {
    const cx = -originX;
    const cy = -originY;
    const R = Math.max(rx, ry) * 1.05;
    g.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      const a = (-90 + 30 * k + design.slip[k].rot) * (Math.PI / 180);
      const dx = Math.cos(a) * R;
      const dy = Math.sin(a) * R;
      const valley = k % 2 === 0;
      g.lineWidth = Math.max(0.8, R * 0.006);
      g.strokeStyle = valley ? 'rgba(0,0,0,0.075)' : 'rgba(255,255,255,0.22)';
      g.beginPath();
      g.moveTo(cx - dx, cy - dy);
      g.lineTo(cx + dx, cy + dy);
      g.stroke();
      // the other side of a crease catches the light the other way
      g.strokeStyle = valley ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.05)';
      const nx = -Math.sin(a) * g.lineWidth;
      const ny = Math.cos(a) * g.lineWidth;
      g.beginPath();
      g.moveTo(cx - dx + nx, cy - dy + ny);
      g.lineTo(cx + dx + nx, cy + dy + ny);
      g.stroke();
    }
  };
  const p = pieceFromRings('main', ringsPx, { kind: 'color', color: main }, look, { marginMm: 0, seed });
  if (!p) return null;
  if (layer.fill.kind === 'color') {
    const ox2 = p.originX;
    const oy2 = p.originY;
    p.fill = {
      kind: 'printed',
      paperColor: main,
      draw: (g) => creases(g, ox2, oy2),
    };
  }
  return p;
}
