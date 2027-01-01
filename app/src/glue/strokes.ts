/**
 * Glue brush strokes (GlueLayer): each stroke is rasterised on the CPU into a small low-res
 * glue texture (G = visible glue, B = bead height, A = glitter) covering the stroke's bbox.
 */
import { finish } from '../util/steps';
import { atFoot, meetAt, meetKey, wanderer, type MeetOn } from './hotSim/meet';
import { applyHotSim, hangThreads, OUT_PHOTO, shapesAt, type PlacedShape } from './hotSim/apply';
import { HOT_HEIGHT_MM } from './hotGlueCodec';
import { hotSettle, hotSimOff, knownShape, liveShape, onSettleWarm, overSeen, photoShape, pressedLive, quickOver, settleLayer, slowShape, type PressJob } from './hotSim/cache';
import { crossesEdge, gridAt, overGroup, overJob, OVER_VERSION, underPieces, type OverAsk, type OverHeights, type OverJob } from './hotSim/over';
import { HOT_SIM_CELL, jobKey, strokeJob, type StrokeJob, type StrokeShape } from './hotSim/stroke';
import type { GlueStroke, GlueTypeId } from '../model/types';
import { Rng, hashSeed } from '../util/random';
import { GlueField } from './field';
import type { HotStringStamp } from './field';
import { addCrossingPools, hotStrings, paintHotStroke } from './hotGlue';
import { pressGroup, type PressedGroup } from './hotSim/pressed';
import { pressField, stepProfile, type PressInput, type PressPiece, type StepProfile } from './hotPress';
import { handDot, handPath, type HandPath } from './handPath';
import { clamp01, fbm2, lerp, noise1, noise2, smoothstep } from './noise';
import { stampFoamPad } from './painters';
import { beadHand, pressureFactor, type BeadHand } from './strokeHand';
import { edt } from './sdf';

export interface StrokeMap {
  data: Uint8ClampedArray;
  w: number;
  h: number;
  /** Layer px per cell. */
  cell: number;
  /** Layer-local px of the texture's top-left corner. */
  x0: number;
  y0: number;
}

function resample(pts: [number, number][], step: number): [number, number][] {
  if (pts.length < 2) return pts.slice();
  const out: [number, number][] = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const L = Math.hypot(bx - ax, by - ay);
    if (L < 1e-9) continue;
    let t = step - carry;
    while (t <= L) {
      out.push([ax + ((bx - ax) * t) / L, ay + ((by - ay) * t) / L]);
      t += step;
    }
    carry = L - (t - step);
  }
  const last = pts[pts.length - 1];
  const pl = out[out.length - 1];
  // (out.length < 2: a dab, or a stroke shorter than that: it must keep one segment or nothing is drawn)
  if (out.length < 2 || Math.hypot(last[0] - pl[0], last[1] - pl[1]) > step * 0.2) out.push([last[0], last[1]]);
  return out;
}

/**
 * Strings dragged off the end of a hot-glue bead: the plain draw (0..2) plus a clumsy hand's extra strays (their own hash of
 * the stroke seed: the plain strings keep their draws); none at all for a flawless hand.
 */
function stringCount(hand: BeadHand, plain: number, sd: number): number {
  if (hand.perfect) return 0;
  return plain + (hand.stray > 0 ? Math.floor(hand.stray + new Rng(hashSeed(sd, 'bead-stray')).float()) : 0);
}

interface StrokeParam {
  /** still wet: a full dome instead of the dried, sunk one */
  wet?: boolean;
  pts: [number, number][];
  /** Distance (mm) to the polyline, arc length s and signed offset t of the nearest point, per cell. */
  best: Float32Array;
  S: Float32Array;
  T: Float32Array;
  n: number;
  halfW: number;
  total: number;
  sd: number;
  /** The hand that squeezed it (default Weekend crafter: the plain look). */
  hand?: BeadHand;
  /** What that hand did along the line (handPath.ts). */
  walk?: HandPath | null;
  /** Laid since white glue dries to a thin clear film (GlueLayer.laid.film). */
  film?: boolean;
}

/**
 * One cell of white glue that has dried (GlueLayer.laid.film): a thin clear film, flat, with a slightly raised rim where the
 * last of the water drew the glue out to as it dried from the edge inwards; a squeezed line keeps a little more of its body
 * than a brushed one. No white in it. The rim and the faint waves come from the place on the card, so no two stretches are alike;
 * a flawless hand's are even.
 */
function driedFilm(f: GlueField, k: number, c: { w: number; av: number; across: number; along: number; total: number; beadness: number; dab: boolean; q: number; hand: BeadHand; sd: number }): void {
  const { w, av, across, along, beadness, q, hand, sd } = c;
  const x = f.X(k % f.w), y = f.Y((k / f.w) | 0), inner = w - av;
  if (inner < -0.1) return;
  let cov = smoothstep(-0.08, 0.1, inner);
  const rough = hand.perfect ? 0.25 : 1;
  const slow = noise2(x * 0.33, y * 0.33, sd + 61) - 0.5, mid = noise2(x * 1.1, y * 1.1, sd + 62) - 0.5;
  // brushed: faint ridges along the stroke, and where the brush ran dry at the end it breaks into tracks
  const streak = 0.6 * noise2(across * 1.6 + 11, along * 0.04, sd) + 0.4 * noise2(across * 2.9 - 7, along * 0.09, sd + 1);
  const rimAt = 0.34 + 0.16 * slow * rough, rim = Math.exp(-(((inner - rimAt) / 0.27) ** 2)) * Math.min(1, w / 1.2);
  const flat = lerp(0.12 + 0.05 * (streak - 0.5), 0.2, beadness) + (0.09 * slow + 0.035 * mid) * rough;
  let h = (flat + rim * lerp(0.13, 0.2, beadness) * (1 + 1.3 * slow * rough + 0.6 * mid * rough)) * smoothstep(-0.08, 0.34, inner);
  if (q > 0 && beadness < 1 && !hand.perfect) {
    const drop = 1 - smoothstep(q * 0.95 + 0.12, q * 0.95 - 0.12, smoothstep(0.25, 0.75, streak));
    h *= 1 - 0.5 * q * (1 - beadness);
    cov *= lerp(1 - 0.9 * (1 - drop) * q, 1, beadness);
  }
  if (cov <= 0) return;
  if (cov > f.surf[k]) f.surf[k] = cov;
  if (h > f.height[k]) f.height[k] = h;
}

/**
 * White school glue (PVA) brushed or squeezed on. References (06-glue-adhesives, clear-glue__dried-
 * film-microbubbles-white-smears): dried PVA is almost invisible: the card shows through slightly
 * darker/saturated where it soaked in, a raised meniscus rim along the edge carries a thin
 * continuous highlight, brush tracks give a streaky sheen, microbubbles 0.3-1.5 mm, and a few
 * white hazy wisps where it was smeared thin (A channel; the PVA shader reads A as haze).
 * Narrow strokes (<= ~4 mm) are squeeze-bottle lines: a round bead instead of a flat film.
 */
function paintPvaStroke(f: GlueField, rng: Rng, P: StrokeParam): void {
  const { best, S, T, n, halfW, total, sd } = P;
  const hand = P.hand ?? beadHand(0.5);
  // (a small dab is a bead: there was no stroke to brush it out; a wide one stays a flat patch)
  const dab = total < halfW;
  const beadness = dab ? smoothstep(10, 7, halfW * 2) : smoothstep(6, 3.5, halfW * 2);
  const tail = Math.min(total * 0.35, rng.range(4, 8));
  // where the two ends are and which way the brush went there (x, y, unit direction)
  const endAt = (a: [number, number], rest: [number, number][], back: boolean): [number, number, number, number] => {
    const b = rest.find((p) => Math.hypot(p[0] - a[0], p[1] - a[1]) > 1.5) ?? rest[rest.length - 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, sg = back ? 1 : -1;
    return [a[0], a[1], (sg * (b[0] - a[0])) / l, (sg * (b[1] - a[1])) / l];
  };
  const ends = [endAt(P.pts[0], P.pts, true), endAt(P.pts[P.pts.length - 1], [...P.pts].reverse(), false)];
  for (let k = 0; k < n; k++) {
    const walk = P.walk;
    if (best[k] > halfW * (walk ? 2.4 : 1.9) + 1) continue; // (a dab with its start blob reaches 1.75 halfW: a tighter bound cuts it along the cells)
    const s = S[k], lv = T[k];
    const j = walk ? Math.max(0, Math.min(walk.widen.length - 1, Math.round(s / walk.ds))) : 0;
    // bottle line: lumpy width, a blob where the nozzle touched down, thinner tail
    const startBlob = 1 + 0.35 * hand.start * Math.exp(-s / 1.5) * beadness;
    const tailT = total < halfW ? 1 : clamp01((total - s) / Math.min(4, total * 0.3));
    const wob = (2 * (noise1(s * 0.22, sd) - 0.5) * lerp(0.1, 0.25, beadness) + 2 * (noise1(s * 0.9, sd + 7) - 0.5) * 0.04 * (1 - beadness)) * hand.wobble;
    const rag = hand.rag > 0 && tailT < 1 ? 1 + hand.rag * 2 * (noise1(s * 1.3, sd + 31) - 0.5) * (1 - tailT) * beadness : 1;
    // (behind the first point there is no arc length for the wobble to run on, so a wide blob's cap would be a compass
    // circle: it gets its own unevenness from the place on the card, and a weaker rim)
    const cap = (1 - smoothstep(0, halfW * 1.2, Math.min(s, total - s))) * (1 - beadness) * (dab ? 0 : 1);
    const lobe = cap > 0 ? (noise2(f.X(k % f.w) * 0.42, f.Y((k / f.w) | 0) * 0.42, sd + 40) - 0.5) * 0.55 * cap * hand.wobble : 0;
    // (a puddle of wet glue is never a compass circle: a few slow bays round it, from the place on the card)
    const bay = P.wet && dab && !hand.perfect ? (noise2(f.X(k % f.w) * 0.3, f.Y((k / f.w) | 0) * 0.3, sd + 41) - 0.5) * 0.1 : 0;
    const w = halfW * (1 + wob + lobe + bay) * startBlob * lerp(1, 0.5 + 0.5 * tailT, beadness) * rag * pressureFactor(hand, noise1(s * 0.11, sd + 21)) * (walk ? walk.widen[j] : 1);
    const av = dab ? best[k] : Math.abs(lv - (noise1(s * 0.1, sd + 3) - 0.5) * halfW * 0.3 * hand.wobble * smoothstep(0, 2, Math.min(s, total - s)));
    if (av > w + (P.wet ? 0.5 : 0.2)) continue;
    // coverage edge in mm (not relative to the width): a wide smear still has a crisp edge
    // (still wet the outline is drawn where this crosses a half, and it is crisp: a straight ramp over about four cells,
    // because a short S curve sampled on the cells comes out as a scalloped edge, like a bottle cap)
    let cov = P.wet ? clamp01(0.5 + (w - 0.08 - av) / 0.9) : smoothstep(w + 0.12, w - 0.28, av);
    if (cov <= 0) continue;
    // brushed film: bristle tracks along the stroke, a meniscus rim, a dry-brush tail that breaks up
    // beyond an end `lv` is the distance to the end point, and bristle tracks by it would be rings: there the tracks run
    // on in the direction the brush was going
    let across = lv, along = s;
    if (!dab && (s < 0.05 || total - s < 0.05)) {
      const [ex, ey, ux, uy] = s < 0.05 ? ends[0] : ends[1];
      const px = f.X(k % f.w) - ex, py = f.Y((k / f.w) | 0) - ey;
      across = px * -uy + py * ux;
      along = s + px * ux + py * uy;
    }
    if (P.film && !P.wet) {
      driedFilm(f, k, { w, av, across, along, total, beadness, dab, q: dab ? 0 : Math.max(0, Math.min(1, (along - (total - tail)) / tail)), hand, sd });
      continue;
    }
    const streak = 0.6 * noise2(across * 1.6 + 11, along * 0.04, sd) + 0.4 * noise2(across * 2.9 - 7, along * 0.09, sd + 1);
    // (brush ridges ~0.1 mm high: their slopes swing the reflection of the lamp in and out: streaky gloss)
    let hFilm = 0.09 + 0.14 * streak + 0.24 * (1 - 0.6 * cap) * Math.exp(-(((w - 0.38 - av) / (0.3 + 0.3 * cap)) ** 2));
    let sFilm = 0.6 + 0.4 * streak;
    const q = total < halfW ? 0 : Math.min(1, (along - (total - tail)) / tail);
    if (q > 0 && beadness < 1 && !hand.perfect) {
      // (each track thins out along its own length; a hard cut would leave loose islands with corners)
      const drop = 1 - 0.9 * smoothstep(q * 0.95 + 0.12, q * 0.95 - 0.12, smoothstep(0.25, 0.75, streak));
      hFilm *= (1 - 0.55 * q) * drop;
      sFilm *= drop * (1 - 0.6 * smoothstep(0.45, 1, q)); // (and ever thinner towards where the brush left the paper)
    }
    const t = Math.min(1, av / Math.max(w, 1e-3));
    const hBead = Math.sqrt(1 - t * t) * Math.min(1, w / 1.5 + 0.25);
    // dried, the bead has sunk to a thin middle with a low raised rim on both sides; wet, it is still a full dome
    const rim = Math.exp(-(((w - 0.35 - av) / 0.28) ** 2)) * Math.min(1, w);
    const hDry = P.wet ? hBead : hBead * 0.45 + 0.3 * rim;
    const h = lerp(hFilm, hDry, beadness) * cov * (walk ? walk.thick[j] * (1 - 0.3 * walk.groove[j] * Math.exp(-((av / Math.max(w, 0.2)) ** 2) * 12)) : 1);
    // (nothing brushed a dab: no bristle gaps in it)
    if (!dab) cov *= lerp(sFilm, 1, beadness);
    if (cov > f.surf[k]) f.surf[k] = cov;
    if (h > f.height[k]) f.height[k] = h;
    if (beadness < 1) {
      // white wisps where the glue was smeared thin (A = haze for PVA)
      // short feathery streaks (a few mm) dragged along the stroke, sparse
      const wx = lv * 1.7 + 0.8 * noise1(s * 0.4, sd + 11);
      const wisp = smoothstep(0.62, 0.88, noise2(wx + 3, s * 0.22, sd + 9)) * smoothstep(0.55, 0.8, noise2(lv * 0.3, s * 0.12, sd + 10));
      const v = wisp * cov * (1 - beadness) * (0.6 + 0.4 * noise2(lv * 6, s * 0.8, sd + 12));
      if (v > f.glit[k]) f.glit[k] = v;
    }
  }
  // microbubbles trapped in the film: little domes on top of it
  const area = total * halfW * 2;
  // (no trapped air under a flawless hand)
  // (dried to a film, hardly any bubble is left standing in it)
  if (P.film && P.wet) { openBubbles(f, rng, P, area, beadness); return; }
  const nB = hand.perfect ? 0 : Math.min(80, Math.round(area / (lerp(22, 60, beadness) * (P.film ? 5 : 1))));
  for (let i = 0, placed = 0; i < nB * 6 && placed < nB; i++) {
    const k0 = Math.floor(rng.float() * n);
    if (best[k0] > halfW * 0.8 || f.surf[k0] < 0.3) continue;
    placed++;
    const cx = f.X(k0 % f.w), cy = f.Y(Math.floor(k0 / f.w));
    // bubbles come in little clusters
    const m = rng.float() < 0.3 ? rng.int(2, 4) : 1;
    for (let j = 0; j < m; j++) {
      const bx = cx + (j ? rng.gauss() * 0.9 : 0), by = cy + (j ? rng.gauss() * 0.9 : 0);
      const r = rng.range(0.25, 0.6) * (j ? 0.7 : 1);
      // a bubble is close to a hemisphere: height ~ radius (normalised by PVA's 0.7 mm)
      const bh = (r / 0.7) * rng.range(0.35, 0.6) * (P.film && !P.wet ? 0.3 : 1);
      f.box(bx - r - 0.2, by - r - 0.2, bx + r + 0.2, by + r + 0.2, (k, x, y) => {
        const d = Math.hypot(x - bx, y - by) / r;
        if (d >= 1 || f.surf[k] < 0.2) return;
        f.height[k] += bh * Math.sqrt(1 - d * d);
      });
    }
  }
}

/**
 * Air in brushed glue that is still wet (GlueLayer.laid.film): here and there a small open bubble, a shallow hollow with a
 * low lip, not a pimple. A small child's brush whips in many, and some still stand closed; a flawless hand none.
 */
function openBubbles(f: GlueField, rng: Rng, P: StrokeParam, area: number, beadness: number): void {
  const { best, n, halfW } = P;
  const hand = P.hand ?? beadHand(0.5);
  if (hand.perfect) return;
  const many = smoothstep(0.35, 0, hand.skill);
  const count = Math.min(70, Math.round(area / (lerp(230, 45, many) * lerp(1, 2.5, beadness))));
  for (let i = 0, placed = 0; i < count * 6 && placed < count; i++) {
    const k0 = Math.floor(rng.float() * n);
    if (best[k0] > halfW * 0.8 || f.surf[k0] < 0.3) continue;
    placed++;
    const bx = f.X(k0 % f.w), by = f.Y(Math.floor(k0 / f.w));
    const r = rng.range(0.28, 0.48) * (1 + 0.4 * many * rng.float()), shut = rng.float() < 0.45 * many;
    const deep = (r / 0.7) * rng.range(0.16, 0.28);
    f.box(bx - 1.5 * r, by - 1.5 * r, bx + 1.5 * r, by + 1.5 * r, (k, x, y) => {
      const d = Math.hypot(x - bx, y - by) / r;
      if (d >= 1.5 || f.surf[k] < 0.2) return;
      if (shut) { if (d < 1) f.height[k] += 1.6 * deep * Math.sqrt(1 - d * d); return; }
      f.height[k] += deep * (0.45 * Math.exp(-(((d - 1) / 0.25) ** 2)) - (d < 1 ? 1 - d * d : 0));
    });
  }
}

/**
 * A swipe of a glue stick (GlueLayer.laid.film): a thin smear whose streaks run the way the stick was drawn (on past the
 * ends, never round them), ragged at its sides, with skips where the paper stood high or the stick ran dry, and small
 * crumbs torn off it, most along the sides and where it was lifted. A flawless hand leaves an even band and no crumb.
 */
function stickSwipe(f: GlueField, rng: Rng, P: StrokeParam, mess: number): void {
  const { best, S, T, n, halfW, total, sd } = P;
  const hand = P.hand ?? beadHand(0.5);
  const dirAt = (a: [number, number], rest: [number, number][]): [number, number] => {
    const b = rest.find((p) => Math.hypot(p[0] - a[0], p[1] - a[1]) > 1.5) ?? rest[rest.length - 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const first = P.pts[0], last = P.pts[P.pts.length - 1], in0 = dirAt(first, P.pts), in1 = dirAt(last, [...P.pts].reverse());
  const tail = Math.min(total * 0.4, rng.range(3, 8)), rough = hand.perfect ? 0.15 : 1;
  for (let k = 0; k < n; k++) {
    if (best[k] > halfW + 1) continue;
    const x = f.X(k % f.w), y = f.Y((k / f.w) | 0);
    let across = T[k], along = S[k], past = 0;
    if (S[k] < 0.05 || total - S[k] < 0.05) {
      const start = S[k] < 0.05, [ex, ey] = start ? first : last, [ix, iy] = start ? in0 : in1, ux = start ? ix : -ix, uy = start ? iy : -iy;
      across = (x - ex) * -uy + (y - ey) * ux;
      const on = (x - ex) * ux + (y - ey) * uy;
      along = S[k] + on;
      past = Math.max(0, start ? -on : on);
    }
    const press = pressureFactor(hand, noise1(along * 0.11, sd + 21));
    // the side of the stick: it wanders, frays in small teeth, and its ends are cut off squarer than a brush's
    const half = halfW * (1 + 0.6 * (press - 1)) * (1 + rough * (0.08 * (noise1(along * 0.22, sd) - 0.5) + 0.1 * (noise2(x * 1.6, y * 1.6, sd + 2) - 0.5)));
    const side = Math.abs(across), end = past - halfW * (0.35 + 0.3 * noise1(across * 0.6, sd + 3));
    // the wrist turns as it goes, so the streaks lean and cross instead of running side by side
    const turn = rough * (0.55 * (noise1(along * 0.07, sd + 31) - 0.5) * 2 + 0.25 * (noise1(along * 0.19, sd + 32) - 0.5) * 2);
    const lie = across * (1 + 0.35 * turn) + 2.6 * turn + rough * 1.4 * (noise2(across * 0.3, along * 0.1, sd + 33) - 0.5);
    let d = smoothstep(half + 0.1, half - 0.35, side) * smoothstep(0.3, -0.3, end);
    if (d <= 0) continue;
    const st = 0.55 * noise2(lie * 1.3 + 11, along * 0.06, sd) + 0.3 * noise2((lie + 0.17 * along * rough) * 3.3 - 7, along * 0.12, sd + 1) + 0.15 * noise2(across * 8, along * 0.3, sd + 4);
    d *= 0.25 + 0.75 * smoothstep(0.3, 0.62, st);
    // skips: the tops of the paper's tooth take the glue, the hollows are passed over, most near the sides and as the stick runs dry
    const q = total < halfW ? 0 : clamp01((along - (total - tail)) / tail);
    const dry = 0.18 + 0.45 * smoothstep(0.6 * half, half, side) + 0.4 * q * q;
    d *= 1 - rough * 0.85 * smoothstep(dry, dry - 0.16, noise2(x * 2.4, y * 2.4, sd + 5));
    d *= 1 + 0.4 * hand.start * Math.exp(-along / 1.6);
    if (press < 1) d *= press;
    // (and it is pressed harder here than there)
    d *= 1 + rough * 1.1 * (noise2(along * 0.13, across * 0.22, sd + 34) - 0.4);
    f.surf[k] = clamp01(0.85 * d);
  }
  const nL = hand.perfect ? 0 : Math.floor(mess * (1 + total / 30) + rng.float());
  for (let i = 0, placed = 0; i < nL * 40 && placed < nL; i++) {
    const k = Math.floor(rng.float() * n);
    const atEnd = S[k] > total - 2.5;
    if (best[k] > halfW + 0.3 || (!atEnd && best[k] < halfW - 1) || f.surf[k] < 0.05) continue;
    placed++;
    const r = rng.range(0.13, 0.25);
    f.stamps.push({ kind: 'blob', cx: f.X(k % f.w), cy: f.Y(Math.floor(k / f.w)), rx: r * rng.range(1.2, 2.2), ry: r, angle: rng.range(0, Math.PI), h: rng.range(0.25, 0.55), surf: 1, glit: 0, irr: 0.7, seed: rng.int(0, 1 << 30) });
  }
}

/**
 * Distances (best / S / T) beyond `near` mm of the polyline from an exact distance transform of
 * the near band: outside the band (the polyline swept by a disc of radius `near`) the distance to
 * the polyline is the distance to the band plus the band's own distance at the nearest band cell
 * (exact up to the cell size). The side sign of T and the arc length S come from that cell.
 */
function farField(f: GlueField, best: Float32Array, S: Float32Array, T: Float32Array, near: number): void {
  const n = best.length;
  const feat = new Uint8Array(n);
  let any = false;
  for (let k = 0; k < n; k++)
    if (best[k] <= near) {
      feat[k] = 1;
      any = true;
    }
  if (!any) return;
  const { dist2, nearest } = edt(feat, f.w, f.h);
  for (let k = 0; k < n; k++) {
    if (feat[k]) continue;
    const q = nearest[k];
    if (q < 0) continue;
    const d = best[q] + Math.sqrt(dist2[k]) * f.mm;
    best[k] = d;
    S[k] = S[q];
    T[k] = T[q] >= 0 ? d : -d;
  }
}

/**
 * @param mess 0..1 (the layer's resolved look.glue.mess; default 0.5): lumps / crumbs / overspray
 *   mist around the stroke. Include it in any cache key.
 * @param skill the LADDER value of the hand that laid it (model/skill.ts; default Weekend crafter = the plain look). Include it
 *   in any cache key.
 */
/** A wide stroke that goes somewhere was brushed out; a dab of any size is a blob. `pts` and `widthMm` in the same unit. */
export function brushedStroke(pts: readonly (readonly number[])[], widthMm: number): boolean {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return widthMm > 6 && len > widthMm;
}

export const buildStrokeMap = (...a: Parameters<typeof strokeMapSteps>): StrokeMap | null => finish(strokeMapSteps(...a));
/** buildStrokeMap() in small parts. */
export function* strokeMapSteps(type: GlueTypeId, stroke: GlueStroke, pxPerMm: number, seed: number, mess = 0.5, skill = 0.5, wet = false, film = false): Generator<void, StrokeMap | null> {
  if (type === 'none' || type === 'tape-corners' || !stroke.points.length) return null;
  const M = Math.max(0, Math.min(1, Number.isFinite(mess) ? mess : 0.5));
  const rng = new Rng(hashSeed(seed, 'glue-stroke', type));
  let halfW = Math.max(0.3, stroke.widthMm / 2);
  // stroke polyline in mm (layer px / pxPerMm); single points become a tiny dab
  let ptsMm = stroke.points.map(([x, y]) => [x / pxPerMm, y / pxPerMm] as [number, number]);
  if (ptsMm.length === 1) ptsMm = [ptsMm[0], [ptsMm[0][0] + 0.01, ptsMm[0][1]]];
  // white glue from a bottle is in the same hand as the hot-glue gun (handPath.ts)
  let walk: HandPath | null = null;
  let dot = 1;
  if (type === 'pva') {
    const hs = hashSeed(seed, Math.round(ptsMm[0][0] * 4), Math.round(ptsMm[0][1] * 4), 'hand');
    let len = 0;
    for (let i = 1; i < ptsMm.length; i++) len += Math.hypot(ptsMm[i][0] - ptsMm[i - 1][0], ptsMm[i][1] - ptsMm[i - 1][1]);
    if (len < stroke.widthMm / 2) {
      const d = handDot(skill, hs);
      dot = d.size;
      ptsMm = ptsMm.map(([x, y]) => [x + d.dx, y + d.dy] as [number, number]);
    } else {
      walk = handPath(ptsMm, skill, hs);
      if (walk) ptsMm = walk.pts;
    }
  }
  // still wet: where the bottle lifted it pulled a thread after it, thinning to a point
  let pull: [number, number, number][] | null = null;
  /** A dab's tip: base, bend and point (mm), base radius (mm), height (of the map's full height). */
  let tip: number[] | null = null;
  if (wet && (type === 'pva' || type === 'glitter-glue') && !(film && type === 'pva' && brushedStroke(ptsMm, stroke.widthMm))) {
    const r = new Rng(hashSeed(seed, 'pull'));
    const end = ptsMm[ptsMm.length - 1];
    let from = ptsMm[0];
    for (let i = ptsMm.length - 2; i >= 0; i--) if (Math.hypot(end[0] - ptsMm[i][0], end[1] - ptsMm[i][1]) > 2) { from = ptsMm[i]; break; }
    let a = Math.hypot(end[0] - from[0], end[1] - from[1]) > 0.5 ? Math.atan2(end[1] - from[1], end[0] - from[0]) : r.range(0, Math.PI * 2);
    // (a dab's thread is short against the dab; a line has already thinned where it ends)
    const single = from === ptsMm[0] && Math.hypot(end[0] - from[0], end[1] - from[1]) <= 2;
    // (a dab keeps no thread on the card, only a tip on top of it, below)
    const len = single ? 0 : halfW * dot * r.range(0.5, 1.3) + 1.5;
    const root = halfW * dot * 0.42;
    if (single) {
      // how stiff this squeeze came out: runny glue lies down flat, thick glue keeps the small tip the nozzle drew up.
      // Glitter glue is the thicker of the two; a big puddle is the runnier.
      const stiff = r.float() * (type === 'glitter-glue' ? 1.4 : 1) * (halfW * dot > 3.2 ? 0.7 : 1);
      if (stiff > 0.3) {
        const R = halfW * dot, off = R * r.range(0.05, 0.25), lean = R * r.range(0.45, 0.75), turn = r.range(-1, 1);
        const bx = end[0] - Math.cos(a) * off, by = end[1] - Math.sin(a) * off;
        tip = [bx, by, bx + Math.cos(a) * lean * 0.6, by + Math.sin(a) * lean * 0.6, bx + Math.cos(a + turn) * lean, by + Math.sin(a + turn) * lean, Math.max(0.6, R * 0.4), 0.4 + 0.25 * Math.min(1, stiff - 0.3)];
      }
    }
    const bend = r.range(0.6, 2.2) * (r.float() < 0.5 ? -1 : 1);
    let x = end[0], y = end[1];
    pull = [];
    for (let i = 0; i <= 14 && len > 0; i++) {
      pull.push([x, y, root * (1 - i / 14) ** 1.6 + 0.14]);
      x += (Math.cos(a) * len) / 14;
      y += (Math.sin(a) * len) / 14;
      a += bend / 14;
    }
  }
  // spray: the mist reaches a few mm past the wet band (more when sprayed sloppily)
  const mistMm = type === 'spray' ? lerp(2, 7, M) : 0;
  halfW *= dot;
  const margin = halfW + (type === 'hot-glue' ? 20 : type === 'spray' ? Math.max(6, halfW * 1.2 + mistMm * 3) : (walk || dot > 1 ? 4 + halfW : 4) + (pull ? halfW * 3 + 5 : 0));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of ptsMm) {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  minX -= margin; minY -= margin; maxX += margin; maxY += margin;
  const wPx = Math.ceil((maxX - minX) * pxPerMm);
  const hPx = Math.ceil((maxY - minY) * pxPerMm);
  // (spray is all soft gradients, its fine droplets are drawn on the GPU: a coarser grid suffices
  // for its wide mist margin)
  const f = new GlueField({ width: wPx, height: hPx, pxPerMm, maxCells: 600_000, cellMm: type === 'spray' ? 0.33 : 0.22 });
  f.setNoShape();
  const pts = resample(ptsMm.map(([x, y]) => [x - minX, y - minY] as [number, number]), 0.8);
  const n = f.w * f.h;
  // nearest-point parametrisation: s (arc length mm), t (signed offset mm)
  const best = new Float32Array(n).fill(1e9);
  const S = new Float32Array(n);
  const T = new Float32Array(n);
  // exact nearest-segment search only near the stroke (each resampled 0.8 mm segment scans a box of
  // +-reach): the spray mist further out is filled in by farField (a box of +-margin per segment
  // made spray strokes ~10x slower: 0.1-1.2 s on the main thread per stroke)
  const reach = halfW * (type === 'hot-glue' ? 1.9 : walk ? 2.2 : 1) + 2.5;
  let cum = 0;
  for (let i = 1; i < pts.length; i++) {
    if (i % 40 === 0) yield;
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const vx = bx - ax, vy = by - ay;
    const L = Math.hypot(vx, vy) || 1e-9;
    const ux = vx / L, uy = vy / L;
    const c0 = cum;
    f.box(Math.min(ax, bx) - reach, Math.min(ay, by) - reach, Math.max(ax, bx) + reach, Math.max(ay, by) + reach, (k, x, y) => {
      const px = x - ax, py = y - ay;
      let t = px * ux + py * uy;
      t = t < 0 ? 0 : t > L ? L : t;
      const dx = px - ux * t, dy = py - uy * t;
      const d = Math.hypot(dx, dy);
      if (d < best[k]) {
        best[k] = d;
        S[k] = c0 + t;
        // signed Euclidean distance: beyond the end points this gives round caps
        T[k] = dx * -uy + dy * ux >= 0 ? d : -d;
      }
    });
    cum += L;
  }
  yield;
  const total = Math.max(cum, 0.01);
  if (type === 'spray') farField(f, best, S, T, reach);
  const sd = rng.int(0, 1 << 30);
  const hand = beadHand(skill);
  switch (type) {
    case 'glue-stick': {
      if (film) { stickSwipe(f, rng, { pts, best, S, T, n, halfW, total, sd, hand }, M); break; }
      const tail = Math.min(total * 0.4, rng.range(3, 8));
      for (let k = 0; k < n; k++) {
        if (best[k] > halfW + 0.5) continue;
        const s = S[k], lv = T[k];
        const av = Math.abs(lv);
        // uneven pressure of a clumsy hand: a swath that swells and pinches (1 at Weekend crafter and above)
        const press = pressureFactor(hand, noise1(s * 0.11, sd + 21));
        const q = total < halfW ? 0 : (s - (total - tail)) / tail;
        let half = halfW * (1 + 0.03 * hand.wobble * (noise1(s * 0.35, sd) - 0.5)) * (1 + 0.6 * (press - 1));
        if (hand.rag > 0 && q > 0) half *= 1 + hand.rag * 1.4 * (noise1(s * 1.1, sd + 31) - 0.5) * Math.min(1, q);
        const e = smoothstep(half, half - Math.min(0.45, half * 0.3), av);
        if (e <= 0) continue;
        const ridge = Math.exp(-(((half - 0.7 - av) / 0.45) ** 2)) * 0.35;
        const st = 0.62 * noise2(lv * 1.5 + 11, s * 0.035, sd) + 0.38 * noise2(lv * 4.2 - 7, s * 0.07, sd + 1);
        let d = 0.8 * e * (0.3 + 0.85 * smoothstep(0.22, 0.62, st)) * (1 + ridge);
        d *= 1 + 0.5 * hand.start * Math.exp(-s / 1.6);
        // where the stick barely touched there is little glue (thin spots), where it was mashed down a fat patch
        if (press !== 1) d *= press < 1 ? press * press : press;
        if (q > 0) {
          d *= smoothstep(1.05, 0.55, q);
          // the dry end breaks up into patches; a flawless hand lifts off in one clean fade
          if (!hand.perfect && st < q * 0.85 * (1 + 0.4 * hand.rag)) d *= 0.12;
        }
        f.surf[k] = clamp01(d);
      }
      // the odd small crumb ("glue booger") rolled off the stick, left at the side of the swath or
      // where it lifted off; small (0.4-1 mm) and rare, always attached to the smear
      const nL = hand.perfect ? 0 : Math.floor(M * (0.4 + total / 45) + rng.float());
      for (let i = 0, placed = 0; i < nL * 30 && placed < nL; i++) {
        const k = Math.floor(rng.float() * n);
        const atEnd = S[k] > total - 1.5;
        if (best[k] > halfW + 0.2 || (!atEnd && best[k] < halfW - 0.6) || f.surf[k] < 0.1) continue;
        placed++;
        const r = rng.range(0.2, 0.45);
        f.stamps.push({ kind: 'blob', cx: f.X(k % f.w), cy: f.Y(Math.floor(k / f.w)), rx: r * rng.range(1, 1.6), ry: r, angle: rng.range(0, Math.PI), h: rng.range(0.5, 0.9), surf: 1, glit: 0, irr: 0.3, seed: rng.int(0, 1 << 30) });
      }
      break;
    }
    case 'pva': {
      paintPvaStroke(f, rng, { pts, best, S, T, n, halfW, total, sd, hand, walk, wet, film });
      // coils and second passes of an unsteady hand
      for (const chain of walk?.extra ?? []) {
        const r = halfW * 0.6;
        for (let i = 1; i < chain.length; i++) {
          const [ax, ay] = [chain[i - 1][0] - minX, chain[i - 1][1] - minY], [bx, by] = [chain[i][0] - minX, chain[i][1] - minY];
          const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1e-9;
          f.box(Math.min(ax, bx) - r - 0.3, Math.min(ay, by) - r - 0.3, Math.max(ax, bx) + r + 0.3, Math.max(ay, by) + r + 0.3, (k, x, y) => {
            const u = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2));
            const d = Math.hypot(x - ax - vx * u, y - ay - vy * u) / r;
            if (d >= 1) return;
            f.surf[k] = Math.max(f.surf[k], smoothstep(1, 0.7, d));
            f.height[k] = Math.max(f.height[k], (film && !wet ? 0.3 : 0.65) * Math.sqrt(1 - d * d));
          });
        }
      }
      break;
    }
    case 'hot-glue': {
      // a smooth rope with a nozzle blob at the start and a pointed tail (hotGlue.ts), and a hair or
      // two trailing from the end
      paintHotStroke(f, { best, S, total, halfW, seed: sd, hand, pts, T });
      const nStr = stringCount(hand, rng.int(0, 2), sd);
      const [ex, ey] = pts[pts.length - 1];
      const starts: [number, number, number][] = [];
      for (let i = 0; i < nStr; i++) starts.push([ex, ey, rng.range(0, Math.PI * 2)]);
      hotStrings(f, rng, { count: nStr, starts, lenScale: 0.6, margin: 1 });
      break;
    }
    case 'glitter-glue': {
      const glit = 1;
      const lumpy = 0.3;
      const film = 0;
      for (let k = 0; k < n; k++) {
        if (best[k] > halfW * 1.6 + 1.6) continue;
        const s = S[k], lv = T[k];
        // a blob where the nozzle first touched down, a thinner tail where it lifted off
        const startBlob = 1 + 0.35 * Math.exp(-s / 1.5);
        const tailT = total < halfW ? 1 : clamp01((total - s) / Math.min(4, total * 0.3));
        const w = halfW * (1 - lumpy + 2 * lumpy * noise1(s * 0.22, sd)) * startBlob * (0.5 + 0.5 * tailT);
        const av = total < halfW ? best[k] : Math.abs(lv - (noise1(s * 0.1, sd + 3) - 0.5) * halfW * 0.3 * smoothstep(0, 2, Math.min(s, total - s)));
        if (av < w) {
          const t = av / w;
          const prof = Math.sqrt(1 - t * t);
          const cov = smoothstep(1, 0.85, t);
          f.surf[k] = Math.max(f.surf[k], cov);
          f.height[k] = Math.max(f.height[k], prof * Math.min(1, w / 1.5 + 0.25));
          if (glit) f.glit[k] = Math.max(f.glit[k], cov);
        } else if (film > 0 && av < w + 1.6) {
          const v = film * smoothstep(w + 1.6, w, av) * (0.5 + 0.5 * noise2(lv * 2, s * 0.2, sd + 5));
          f.surf[k] = Math.max(f.surf[k], v);
        }
      }
      break;
    }
    case 'rubber-cement': {
      for (let k = 0; k < n; k++) {
        if (best[k] > halfW + 1) continue;
        const s = S[k], lv = T[k];
        const half = halfW * (0.85 + 0.3 * noise1(s * 0.15, sd));
        const e = smoothstep(half + 0.4, half - 0.4, Math.abs(lv));
        const x = f.X(k % f.w), y = f.Y(Math.floor(k / f.w));
        const streak = noise2(lv * 1.4, s * 0.1, sd + 3);
        f.surf[k] = e * (0.45 + 0.35 * fbm2(x * 0.5, y * 0.5, sd + 4, 2) + 0.2 * streak);
      }
      // rolled crumbs along the band edges (rubbed-off excess), more when messy
      for (let i = 0, nC = Math.floor((total * 0.12 + 1) * (0.25 + 1.2 * M) + rng.float()); i < nC * 8 && nC > 0; i++) {
        const k = Math.floor(rng.float() * n);
        if (best[k] > halfW + 1.2 || best[k] < halfW * 0.7) continue;
        nC--;
        const r = rng.range(0.13, 0.3);
        f.stamps.push({ kind: 'blob', cx: f.X(k % f.w), cy: f.Y(Math.floor(k / f.w)), rx: r * rng.range(1.8, 3.6), ry: r, angle: rng.range(0, Math.PI), h: rng.range(0.55, 1), surf: 1, glit: 0, irr: 0.25, seed: rng.int(0, 1 << 30) });
      }
      break;
    }
    case 'spray': {
      // wet band (soft-edged, mottled) + overspray mist decaying over `mistMm`, a little lopsided
      // drift: the mist carries further downwind (direction phi). Uses the direction away from the
      // stroke (distance gradient), which is continuous around the stroke's end caps (the side of
      // the stroke, sign(T), flips along the line extending the stroke: a seam in the mist)
      const phi = rng.range(0, Math.PI * 2);
      const wx = Math.cos(phi), wy = Math.sin(phi);
      // mottling is low-frequency: coarse lattice (same values as fbm2 per cell, a fraction of the cost)
      const MOT = f.lowNoise(0.18, sd, 3);
      const mist0 = 0.18 + 0.32 * M;
      const W = f.w;
      for (let k = 0; k < n; k++) {
        if (best[k] > margin) continue;
        const q = best[k] / halfW;
        const mott = 0.6 + 0.5 * MOT[k];
        const core = Math.exp(-q * q * 1.6) * mott;
        const d = Math.max(0, best[k] - halfW * 0.6);
        const i = k % W, j = (k - i) / W;
        const gx = best[i < W - 1 ? k + 1 : k] - best[i > 0 ? k - 1 : k];
        const gy = best[j < f.h - 1 ? k + W : k] - best[j > 0 ? k - W : k];
        const gl = Math.hypot(gx, gy);
        const side = 1 + 0.35 * (gl > 1e-6 ? (gx * wx + gy * wy) / gl : 0);
        const env = mist0 * Math.exp(-d / (mistMm * side));
        // (the fine mist noise only matters where the mist can beat the wet band)
        let v = core;
        if (env * (0.55 + 0.9 * mott) > core) {
          const x = f.X(k % f.w), y = f.Y(Math.floor(k / f.w));
          v = Math.max(core, env * (0.55 + 0.9 * fbm2(x * 0.5 + 9, y * 0.5, sd + 2, 2) * mott));
        }
        f.surf[k] = clamp01(v);
      }
      break;
    }
    case 'foam-pads': {
      const size = Math.max(4, Math.min(12, stroke.widthMm));
      const handCut = rng.chance(0.45);
      for (let s = size / 2; s < total; s += size * 1.7) {
        // position at arc length s
        let acc = 0;
        let px = pts[0][0], py = pts[0][1], ang = 0;
        for (let i = 1; i < pts.length; i++) {
          const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          if (acc + L >= s) {
            const t = (s - acc) / (L || 1);
            px = lerp(pts[i - 1][0], pts[i][0], t);
            py = lerp(pts[i - 1][1], pts[i][1], t);
            ang = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
            break;
          }
          acc += L;
        }
        ang += rng.gauss() * 0.12;
        stampFoamPad(f, px, py, size * rng.range(0.94, 1.06), ang, {
          handCut,
          seed: rng.int(0, 1 << 30),
          aspect: handCut ? rng.range(0.9, 1.1) : 1,
          skew: handCut ? rng.gauss() * 0.05 : 0,
        });
      }
      break;
    }
  }
  for (let i = 1; i < (pull?.length ?? 0); i++) {
    const [ax, ay, ar] = [pull![i - 1][0] - minX, pull![i - 1][1] - minY, pull![i - 1][2]];
    const [bx, by, br] = [pull![i][0] - minX, pull![i][1] - minY, pull![i][2]];
    const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1e-9;
    f.box(Math.min(ax, bx) - ar - 0.3, Math.min(ay, by) - ar - 0.3, Math.max(ax, bx) + ar + 0.3, Math.max(ay, by) + ar + 0.3, (k, x, y) => {
      const u = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2));
      const d = Math.hypot(x - ax - vx * u, y - ay - vy * u) / lerp(ar, br, u);
      if (d >= 1) return;
      f.surf[k] = Math.max(f.surf[k], smoothstep(1, 0.7, d));
      f.height[k] = Math.max(f.height[k], Math.min(0.4, lerp(ar, br, u) / 2.4) * Math.sqrt(1 - d * d));
      if (type === 'glitter-glue') f.glit[k] = Math.max(f.glit[k], smoothstep(1, 0.7, d));
    });
  }
  if (tip) {
    // a little horn leaning over: two tapering pieces added on top of the dome
    const [x0, y0, x1, y1, x2, y2, R, lift] = tip;
    const part = [[x0, y0, x1, y1, R, R * 0.55, lift, lift * 0.75], [x1, y1, x2, y2, R * 0.55, 0.2, lift * 0.75, 0.12]];
    const add = new Float32Array(f.height.length);
    for (const [px, py, qx, qy, r0, r1, h0, h1] of part) {
      const ax = px - minX, ay = py - minY, vx = qx - px, vy = qy - py, l2 = vx * vx + vy * vy || 1e-9;
      f.box(Math.min(ax, ax + vx) - r0, Math.min(ay, ay + vy) - r0, Math.max(ax, ax + vx) + r0, Math.max(ay, ay + vy) + r0, (k, x, y) => {
        const u = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2));
        const d = Math.hypot(x - ax - vx * u, y - ay - vy * u) / lerp(r0, r1, u);
        if (d < 1) add[k] = Math.max(add[k], lerp(h0, h1, u) * (1 - d * d) ** 2);
      });
    }
    // (a wet dome is already at the map's full height: the glue in the tip comes out of the dome, which sits lower)
    for (let k = 0; k < add.length; k++) f.height[k] = f.height[k] * (1 - lift) + add[k];
  }
  // (hot glue codes a distance in G: it keeps clear of the border itself, see hotGlue.finishHot)
  if (type !== 'hot-glue') f.fadeBorder(1);
  return {
    data: f.toRGBALow(),
    w: f.w,
    h: f.h,
    cell: f.cell,
    x0: minX * pxPerMm,
    y0: minY * pxPerMm,
  };
}

/**
 * Which hot glue to make: the glue gun study's shapes; 'live' asks for missing ones and goes on, 'wait' works them out now,
 * 'photo' takes the slow ones where they are laid. Left out: today's glue, unchanged. `owner` (a layer id; live and wait):
 * the slow shapes of these strokes are worked out in the background and settled into (hotSim/cache.ts settleLayer); `end`
 * says which side of a settling the map is (cache.ts liveShape; settledHotMap blends the two).
 */
export interface HotLook { sim: 'live' | 'wait' | 'photo'; owner?: string; end?: 'from' | 'to'; /** The pieces pressed onto the slow shapes, made in the background (cache.ts pressedLive): the map is made with it. */ pressed?: PressedGroup; /** Given: a map whose shapes are not all here yet is not painted; this is told instead, and null comes back. */ wait?: () => void; /** Given: a map is made ready for a settling by this (off the page), not painted here. */ warm?: (w: MapWork) => Promise<void> }

export type HotMap = StrokeMap & {
  dome?: Uint8ClampedArray;
  /** The study's shapes this map was made from, with their true heights (the map's own thickness ends at 2.4 mm), their threads and bubbles: for the photo. Corner of each grid in mm from x0Mm, y0Mm (layer mm). */
  /** under: the cells (of cell mm, from the same corner) that lie under a piece pressed onto this glue. */
  /** outMm: how far (mm) the photo map's outline lies outside the shapes' lowest glue. */
  sim?: { parts: PlacedShape[]; x0Mm: number; y0Mm: number; outMm: number; under?: { w: number; h: number; cell: number; mask: Uint8Array; gap: Float32Array; /** Corner of the cells, mm from x0Mm, y0Mm. */ x: number; y: number }; over?: OverHeights & { x: number; y: number }; meet?: { on: MeetOn; skill: number }; /** Glue whose foot goes by its paper everywhere (MeetOn.foot). */ foot?: MeetOn };
  /** Glue that runs over the edges of pieces: the height of its surface and of what lies under it (mm over the bare card), two numbers per cell of the map. */
  steps?: Float32Array;
  /** Strokes whose shape has not come yet (the map shows today's glue; make it again when hotSimGeneration() has changed). */
  pending?: number;
  /** The hairs drawn into the map, as lines in source px (3D makes real threads of them). */
  hairs: { pts: [number, number][]; widthMm: number; thread?: HotStringStamp['thread'] }[];
};

/** The last few maps with the study's shapes (by today's glue and the shapes), and each shape's number for that key. */
const made = new Map<string, HotMap>(), shapeIds = new WeakMap<StrokeShape, number>();
let shapeCount = 0;
/** The same for the glue of a whole group. */
const groupId = (g: Pick<PressedGroup, 'mark' | 'part'>): string => (g.mark !== undefined ? `m${g.mark}` : `${shapeId(g.part.shape)}`);
const shapeId = (s: StrokeShape): number => shapeIds.get(s) ?? (shapeIds.set(s, ++shapeCount), shapeCount);
/** The last map each view made of each layer, to make again with a slow shape that has come before it settles. */
const calls = new Map<string, { keys: string[]; again: () => void | Promise<void> }>(), CALLS_KEPT = 16;
onSettleWarm((key) => {
  const under = [...calls.values()].filter((c) => c.keys.includes(key)).map((c) => c.again()).filter((p): p is Promise<void> => !!p);
  return under.length ? Promise.all(under).then(() => {}) : undefined;
});

/** Today's hot glue of the last few layer maps, before the study's shapes went in (buildHotLayerMap). */
const today = new Map<string, { under: Float32Array; surf: Float32Array; height: Float32Array; glit: Float32Array; stamps: GlueField['stamps']; away: Float32Array; went: [number, number][][] }>();
const TODAY_KEPT = 8;

/** Three box blurs of radius r cells (close to a Gaussian), zero outside. */
function blurred(h: Float32Array, w: number, rows: number, r: number): Float32Array {
  let src = h;
  const tmp = new Float32Array(h.length);
  const pre = new Float64Array(Math.max(w, rows) + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < w; x++) pre[x + 1] = pre[x] + src[y * w + x];
      for (let x = 0; x < w; x++) tmp[y * w + x] = (pre[Math.min(w, x + r + 1)] - pre[Math.max(0, x - r)]) / (2 * r + 1);
    }
    const out = new Float32Array(h.length);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < rows; y++) pre[y + 1] = pre[y] + tmp[y * w + x];
      for (let y = 0; y < rows; y++) out[y * w + x] = (pre[Math.min(rows, y + r + 1)] - pre[Math.max(0, y - r)]) / (2 * r + 1);
    }
    src = out;
  }
  return src;
}

/** Cells of a map from x0, y0 up to x1, y1. */
export type Rise = [x0: number, y0: number, x1: number, y1: number];
/** Where a dome lights anything: outside of it nothing on the card is touched (the shader looks two cells to each side, between cells). Null: nowhere. */
export function riseBox(dome: Uint8ClampedArray, w: number, h: number): Rise | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0, k = 0; y < h; y++)
    for (let x = 0; x < w; x++, k += 4)
      if (dome[k]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
  return x1 < 0 ? null : [x0 - 4, y0 - 4, x1 + 5, y1 + 5];
}

/** The blurred height goes to R. */
function domeMap(h: Float32Array, w: number, rows: number, r: number): Uint8ClampedArray {
  const src = blurred(h, w, rows, r);
  const data = new Uint8ClampedArray(h.length * 4);
  for (let k = 0; k < h.length; k++) {
    data[k * 4] = src[k] * 255;
    data[k * 4 + 3] = 255;
  }
  return data;
}

/** The points where two polylines cross. */
function crossingsOf(a: [number, number][], b: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i < a.length; i++) {
    const [px, py] = a[i - 1], rx = a[i][0] - px, ry = a[i][1] - py;
    for (let j = 1; j < b.length; j++) {
      const [qx, qy] = b[j - 1], sx = b[j][0] - qx, sy = b[j][1] - qy;
      const d = rx * sy - ry * sx;
      if (Math.abs(d) < 1e-9) continue;
      const t = ((qx - px) * sy - (qy - py) * sx) / d;
      const u = ((qx - px) * ry - (qy - py) * rx) / d;
      if (t >= 0 && t < 1 && u >= 0 && u < 1) out.push([px + rx * t, py + ry * t]);
    }
  }
  return out;
}

/** The hand's factors and the steps' along one bead, as one profile. */
function withHand(step: StepProfile | null, walk: HandPath | null, total: number): StepProfile | null {
  if (!walk) return step;
  const ds = 0.25, m = Math.max(2, Math.ceil(total / ds) + 1);
  const P: StepProfile = { ds, widen: new Float32Array(m), thick: new Float32Array(m), groove: new Float32Array(m), calm: new Float32Array(m), base: new Float32Array(m) };
  for (let i = 0; i < m; i++) {
    const w = Math.min(walk.widen.length - 1, i), s = step ? Math.min(step.widen.length - 1, i) : -1;
    P.widen[i] = bounded(walk.widen[w] * (s >= 0 ? step!.widen[s] : 1));
    P.thick[i] = bounded(walk.thick[w] * (s >= 0 ? step!.thick[s] : 1));
    P.groove[i] = Math.max(walk.groove[w], s >= 0 ? step!.groove[s] : 0);
    if (s >= 0) { P.calm[i] = step!.calm[s]; P.base[i] = step!.base[s]; }
  }
  return P;
}

/** Soft ceiling for a width or thickness factor: unchanged up to 1.4, never past 1.9. */
const bounded = (v: number): number => (v <= 1.4 ? v : 1.4 + 0.5 * Math.tanh((v - 1.4) / 0.5));

/**
 * Surface tension, once, when all the beads of the map are down: the outline and the thickness relax over about half a
 * millimetre, so there is no slice left over from the sweep, no spike and no corner sharper than a molten bead can hold.
 * A thin tail is left its width (it has set before it could draw back).
 */
function relaxHot(f: GlueField, sigmaMm: number): void {
  const n = f.w * f.h;
  const r = Math.max(1, Math.round(sigmaMm / f.mm));
  // the outline relaxes fully, the dome only enough to lose the ripples: a flattened dome reads milky, not wet
  const d = blurred(f.surf, f.w, f.h, r), h = blurred(f.height, f.w, f.h, Math.min(r, 2));
  // (0.5 = the outline; 0.57 = 0.14 mm inside it)
  for (let k = 0; k < n; k++) {
    f.surf[k] = f.surf[k] > 0.5 && d[k] < 0.57 ? Math.max(d[k], Math.min(f.surf[k], 0.57)) : d[k];
    f.height[k] = h[k];
  }
}

/** The same path with fewer points: none of the left-out ones lies further than `tol` mm from it. */
function fewer(p: [number, number][], tol: number): [number, number][] {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length), stack: [number, number][] = [[0, p.length - 1]];
  keep[0] = keep[p.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop()!, vx = p[b][0] - p[a][0], vy = p[b][1] - p[a][1], l2 = vx * vx + vy * vy || 1e-12;
    let worst = tol * tol, at = -1;
    for (let i = a + 1; i < b; i++) {
      const t = Math.min(1, Math.max(0, ((p[i][0] - p[a][0]) * vx + (p[i][1] - p[a][1]) * vy) / l2));
      const d2 = (p[i][0] - p[a][0] - vx * t) ** 2 + (p[i][1] - p[a][1] - vy * t) ** 2;
      if (d2 > worst) { worst = d2; at = i; }
    }
    if (at >= 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i]);
}

/** A bead in a hot map that may hold the beads of several layers (hotMerge.ts): its own layer's seed, index and hand. */
export type HotStroke = GlueStroke & { layerSeed?: number; index?: number; skill?: number; /** Its layer's mark: this glue goes over the edges of pieces (hotSim/over.ts). */ over?: boolean; /** And: it takes up its paper (hotSim/meet.ts). */ meet?: boolean; /** And its foot goes by it everywhere (MeetOn.foot). */ foot?: boolean; /** And it throws a soft shadow (MeetOn.shade). */ shade?: boolean; /** And a piece laid on it is pressed onto it over edges. */ bridge?: boolean; /** And its threads are drawn out of the melt (strings/). */ thread?: boolean };

/**
 * All the hot-glue strokes of one layer (or of several melted layers) in ONE map. Hot glue is a single liquid: where a bead crosses or touches an
 * older one the outlines and thicknesses melt together (hotGlue.finishHot merge), which separate per-stroke maps drawn
 * one over the other cannot do (they show as two beads lying on each other, with a dark band where they cross).
 * Each stroke keeps the look it has alone (same per-stroke seed, same shape code).
 */
/** A pressed group in a photo: the roll's steep front is the solver's own, the outline is moved out by the half cell the front lies beyond its last cell only (mm). */
const OUT_PRESSED = 0.1;
/**
 * Do fronts of glue that come near each other run together after the press (pressed.ts joinFronts)? Off: it closes the
 * groove between what was squeezed out and the roll beside it, but with the groove's outline gone the photo draws the
 * strip along the paper's side from fewer points, and the line where glue meets paper comes out stepped. On again when
 * that strip is drawn as well without an outline near it. (The harness switches it on with &join=1.)
 */
const JOIN_FRONTS = false;

/**
 * A hot map in two halves. PLANNING (planHotLayerMap) is what needs the page: which shapes of the study there are
 * (hotSim/cache.ts), what is asked for in the background, what settles. It paints nothing and is quick. PAINTING
 * (paintHotLayerMap) is the slow part and needs nothing but the plan, which is plain data: it runs here or in a worker of
 * its own (hotMapClient.ts), and gives the same map bit for bit.
 */
export interface HotPaint {
  list: HotStroke[];
  pxPerMm: number;
  layerSeed: number;
  skill: number;
  /** What presses into the glue and lies under it, as far as the painting goes by it (glue laid over a piece does not). */
  press?: PressInput;
  meets?: MeetOn;
  foot?: MeetOn;
  /** The study's shapes replace the beads; with `pressNew` the pieces are pressed onto them. */
  sim: boolean;
  pressNew: boolean;
  photo: boolean;
  parts?: PlacedShape[];
  pressed?: PressedGroup;
  under?: NonNullable<HotMap['sim']>['under'];
  lie?: NonNullable<HotMap['sim']>['over'];
  pending: number;
  late: boolean;
}
/** `made`: the same key, the same map ('': not to be kept). */
export interface HotPlan { paint: HotPaint; made: string }
/** What the worker is given: one map, or two of the same glue with the second `blend` of the way in (a settling). */
export interface MapWork { plans: HotPlan[]; blend?: number; /** For 3D paper: the heights made from it (three/scene3d/glueField.ts laidGlue), not the map. */ field?: { glue: GlueTypeId; pxPerMm: number } }
/** What comes back from it: the map's arrays and where they lie (the views' part of a HotMap). */
export type HandedMap = Pick<HotMap, 'data' | 'w' | 'h' | 'cell' | 'x0' | 'y0' | 'dome' | 'steps' | 'pending'> & { /** Where the dome is (riseBox). */ rise?: Rise | null };

/** The map of a plan, kept by its key. */
const planned = (p: HotPlan): HotMap => finish(plannedSteps(p));
function* plannedSteps(p: HotPlan): Generator<void, HotMap> {
  const hit = p.made ? made.get(p.made) : undefined;
  if (hit) return hit;
  const out = yield* hotMapSteps(p.paint);
  if (p.made) {
    made.set(p.made, out);
    if (made.size > TODAY_KEPT) made.delete(made.keys().next().value!);
  }
  return out;
}

/** A job painted where it is (on the page: a new bead, a file, no worker). */
export function paintHere(work: MapWork): HotMap | null {
  const [a, b] = work.plans.map(planned);
  if (!a) return null;
  return b && work.blend !== undefined ? blendHotMaps(a, b, work.blend) : a;
}

/** The worker's job (hotMap.worker.ts): arrays of its own, so they can be handed over and the kept map stays. */
export function paintWork(work: MapWork): HandedMap | null {
  const m = paintHere(work);
  if (!m) return null;
  return { data: m.data.slice(), w: m.w, h: m.h, cell: m.cell, x0: m.x0, y0: m.y0, ...(m.dome ? { dome: m.dome.slice(), rise: riseBox(m.dome, m.w, m.h) } : {}), ...(m.steps ? { steps: m.steps.slice() } : {}), ...(m.pending ? { pending: m.pending } : {}) };
}

/** settledHotMap, planned: what the worker is to paint for a layer that is `t` of the way onto its slow shapes. */
export function settledHotWork(plan: (end: 'from' | 'to') => HotPlan | null, t: number): MapWork | null {
  if (t <= 0) { const a = plan('from'); return a && { plans: [a] }; }
  const b = plan('to');
  if (!b) return null;
  if (t >= 1) return { plans: [b] };
  const a = plan('from');
  return a && !a.paint.pending && !b.paint.pending ? { plans: [a, b], blend: t } : { plans: [b] };
}

/** The beads in mm, and the ground their map covers. */
function ground(list: readonly HotStroke[], pxPerMm: number) {
  const items = list.filter((s) => s.points.length);
  if (!items.length) return null;
  const mm = items.map((s) => {
    let p = s.points.map(([x, y]) => [x / pxPerMm, y / pxPerMm] as [number, number]);
    if (p.length === 1) p = [p[0], [p[0][0] + 0.01, p[0][1]]];
    return p;
  });
  const margin = Math.max(...items.map((s) => Math.max(0.3, s.widthMm / 2))) + 22;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of mm) for (const [x, y] of p) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  minX -= margin; minY -= margin; maxX += margin; maxY += margin;
  return { items, mm, minX, minY, maxX, maxY };
}
type Ground = NonNullable<ReturnType<typeof ground>>;

/** Where the nozzle really went along bead `si` (handPath.ts); the drawn points stay what the handles edit. */
function nozzle(g: Ground, skill: number, layerSeed: number, si: number) {
  const stroke = g.items[si];
  const hs = stroke.skill ?? skill;
  const drawn = g.mm[si].map(([x, y]) => [x - g.minX, y - g.minY] as [number, number]);
  const walk = handPath(drawn, hs, hashSeed(stroke.layerSeed ?? layerSeed, stroke.index ?? si, 'hand'));
  const pts = resample(walk ? walk.pts : drawn, walk ? 0.6 : 0.8);
  return { hs, walk, pts, path: stroke.points.length < 2 ? [drawn[0]] : walk ? fewer(pts, 0.05) : drawn };
}

/** Today's glue of these beads, apart from what is pressed into it: the same while only the shapes change. */
const todayKeyOf = (g: Ground, pxPerMm: number, layerSeed: number, skill: number): string =>
  `${pxPerMm}|${layerSeed}|${skill}|${g.maxX - g.minX}x${g.maxY - g.minY}|${g.items.map((s) => `${s.thread ? 't' : ''}${s.layerSeed}.${s.index}.${s.skill}.${s.widthMm}.${s.points.length}:${s.points.flat().join(',')}`).join('|')}`;

/** The jobs of the solver for these beads, as a plan asks for them. */
export function hotJobs(list: readonly HotStroke[], pxPerMm: number, layerSeed: number, skill: number): StrokeJob[] {
  const at = ground(list, pxPerMm);
  return at ? at.items.map((stroke, si) => strokeJob(nozzle(at, skill, layerSeed, si).path, stroke.widthMm, stroke.skill ?? skill, hashSeed(stroke.layerSeed ?? layerSeed, stroke.index ?? si, 'sim')).job) : [];
}

export function buildHotLayerMap(list: readonly HotStroke[], pxPerMm: number, layerSeed: number, skill = 0.5, press?: PressInput, look?: HotLook): HotMap | null {
  const p = planHotLayerMap(list, pxPerMm, layerSeed, skill, press, look);
  return p && planned(p);
}
/** buildHotLayerMap() in small parts. */
export function* hotLayerMapSteps(...a: Parameters<typeof planHotLayerMap>): Generator<void, HotMap | null> {
  const p = planHotLayerMap(...a);
  return p && (yield* plannedSteps(p));
}

/** What a settling map is made with again (before it is shown): off the page when the views paint there. (A function of its own: kept, it holds
 *  what it is given and none of the grids of the plan it was asked in.) */
function madeAgain(list: readonly HotStroke[], pxPerMm: number, layerSeed: number, skill: number, given: PressInput | undefined, look: HotLook): () => void | Promise<void> {
  const to: HotLook = { ...look, end: 'to', wait: undefined, pressed: undefined };
  return () => {
    if (!look.warm) return void buildHotLayerMap(list, pxPerMm, layerSeed, skill, given, to);
    // (both ends of the blend: the picture it starts from may not have been painted off the page yet)
    const plans = (['from', 'to'] as const).flatMap((end) => planHotLayerMap(list, pxPerMm, layerSeed, skill, given, { ...to, end }) ?? []);
    return look.warm({ plans });
  };
}

export function planHotLayerMap(list: readonly HotStroke[], pxPerMm: number, layerSeed: number, skill = 0.5, press?: PressInput, look?: HotLook): HotPlan | null {
  const at = ground(list, pxPerMm);
  if (!at) return null;
  const { items, mm, minX, minY, maxX, maxY } = at;
  // (a photo presses the pieces onto the study's own glue, hotSim/press.ts: good and slow; the views still show today's)
  // (the views get the same once it has been worked out in the background, look.pressed; until then today's)
  // Glue over the edges of pieces (GLU-162, hotSim/over.ts): the strokes' shapes, laid over what is under them. Glue that
  // stays on one level, wholly on a piece or beside it, is glue on bare card: what is under it then does not matter, also
  // when a piece lies on it. A piece that lies ON glue that crosses an edge: pressed onto it over the edge (hotSim/pressOver.ts),
  // for glue with the mark (laid.bridge); older glue keeps today's.
  const given = press;
  /** Pieces that lie on glue over edges: the glue is laid over what is under it, then they are pressed onto it. */
  let bridged: PressPiece[] | undefined;
  let steps: PressPiece[] | null = null;
  if (look && press?.over && !hotSimOff()) {
    const beads = (wider: number) => items.map((s, i) => ({ pts: mm[i], widthMm: s.widthMm * wider }));
    if (!underPieces(beads(1), press.above)) {
      if (crossesEdge(beads(1), press.below)) steps = press.below;
      press = undefined;
    } else if (!crossesEdge(beads(2.5), press.below)) press = { ...press, below: [] }; // (room for what is squeezed out)
    else if (press.bridge) { steps = press.below; bridged = press.above; press = undefined; }
  }
  // (not where a piece is pressed onto level glue: the look of what is squeezed out there is approved as it is)
  const meets = look ? (bridged ? given?.meet : !given?.above.length ? given?.meet : undefined) : undefined;
  /** The paper, for glue whose foot goes by it everywhere, pressed out by a piece too. */
  const foot = look && given?.meet?.foot ? given.meet : undefined;
  const pressable = !!look && !hotSimOff() && !!press?.above.length && !press.below.length;
  const pressNew = pressable && (look!.sim === 'photo' || !!look!.pressed);
  // the glue gun study's shapes (hotSim/) replace the beads where nothing is pressed into them or lies under them
  const sim = !!look && !hotSimOff() && ((!press?.above.length && !press?.below.length) || pressNew);
  const paths = (): [number, number][][] => items.map((_, si) => nozzle(at, skill, layerSeed, si).path);
  const again = look && madeAgain(list, pxPerMm, layerSeed, skill, given, look);
  // (a piece pressed into it or lying under it: today's glue, so nothing of the layer settles; a job running for it stops)
  if (!sim && look?.owner && look.sim !== 'photo') {
    if (pressable) {
      // The pieces on it are pressed onto the strokes' slow shapes in the background, as one more job after the strokes'
      // own; when it has come, this map is made with it (and the views blend from today's glue to it).
      // (asked before anything is painted: when the pressed shapes are there, this map is not the one that is shown)
      const went = paths();
      const laidJobs = items.map((stroke, si) => strokeJob(went[si], stroke.widthMm, stroke.skill ?? skill, hashSeed(stroke.layerSeed ?? layerSeed, stroke.index ?? si, 'sim')));
      const gx = Math.floor(minX / HOT_SIM_CELL) * HOT_SIM_CELL, gy = Math.floor(minY / HOT_SIM_CELL) * HOT_SIM_CELL, sx = minX - gx, sy = minY - gy;
      let h = 2166136261;
      const mix = (v: number): void => { h = Math.imul(h ^ Math.round(v * 100), 16777619); };
      for (const q of press!.above) { mix(q.pressing); mix(q.mm ?? 0.3); for (const ring of q.rings) { mix(ring.length); for (const [x, y] of ring) { mix(x); mix(y); } } }
      for (const j of laidJobs) { mix(j.ox); mix(j.oy); }
      mix(minX); mix(minY);
      const key = `press|${laidJobs.map((j) => jobKey(j.job, 'slow')).join('+')}|${h >>> 0}|${press!.above.length}|${skill}|${layerSeed}${foot ? `|f${meetKey(foot)}|${press!.above.map((q) => (q.meet ? meetKey({ base: q.meet, pieces: [] }) : '')).join()}` : ''}`;
      const above = press!.above, wMm = maxX - minX + sx, hMm = maxY - minY + sy;
      const make = (): PressJob | null => {
        const placed: PlacedShape[] = [];
        for (const j of laidJobs) { const s = slowShape(j.job); if (!s) return null; placed.push({ shape: s, x: j.ox + s.x0 + sx, y: j.oy + s.y0 + sy }); }
        return { parts: placed, pieces: above, ox: gx, oy: gy, wMm, hMm, skill, seed: layerSeed, join: JOIN_FRONTS, ...(foot ? { paper: foot } : {}) };
      };
      settleLayer(look.owner, laidJobs.map((j) => j.job), { key, make });
      calls.set(`${look.owner}|${look.sim}|${pxPerMm}`, { keys: [key], again: again! });
      if (calls.size > CALLS_KEPT) calls.delete(calls.keys().next().value!);
      const g = pressedLive(key, look.end, look.owner);
      if (g) return planHotLayerMap(list, pxPerMm, layerSeed, skill, press, { ...look, pressed: g });
    } else settleLayer(look.owner, []);
  }
  let parts: PlacedShape[] | undefined, pending = 0, late = false, over: Pick<PressedGroup, 'mark' | 'part'> | undefined, madeKey = '', under: NonNullable<HotMap['sim']>['under'], lie: NonNullable<HotMap['sim']>['over'];
  /** The strokes laid over the pieces under them: a photo's now, the views' quick ones at once and the slow ones from the background. */
  const overSteps = (went: [number, number][][], pieces: PressPiece[]): { part: PlacedShape; mark?: number; over: OverHeights; x: number; y: number; under?: PressedGroup['under'] } | null => {
    // (the grid hangs on the card's own millimetres, as the press's: the same glue at every size of picture)
    const gx = Math.floor(minX / HOT_SIM_CELL) * HOT_SIM_CELL, gy = Math.floor(minY / HOT_SIM_CELL) * HOT_SIM_CELL, sx = minX - gx, sy = minY - gy;
    const laidJobs = items.map((stroke, si) => strokeJob(went[si], stroke.widthMm, stroke.skill ?? skill, hashSeed(stroke.layerSeed ?? layerSeed, stroke.index ?? si, 'sim')));
    const ask: OverAsk = {
      over: true, jobs: laidJobs.map((j) => j.job), at: laidJobs.map((j) => [j.ox + sx, j.oy + sy]), pieces, ox: gx, oy: gy, wMm: maxX - minX + sx, hMm: maxY - minY + sy,
      strokes: items.map((stroke, si) => ({ pts: went[si].map(([x, y]) => [x + sx, y + sy] as [number, number]), widthMm: stroke.widthMm, skill: stroke.skill ?? skill })),
      ...(meets?.foot ? { paper: meets } : {}),
      ...(bridged ? { above: { pieces: bridged, skill, seed: layerSeed } } : {}),
    };
    let g: PressedGroup | undefined;
    late = false;
    if (look!.sim === 'photo') g = overGroup(overJob(bridged ? { ...ask, above: { ...ask.above!, slow: true } } : ask, ask.jobs.map((j) => photoShape(j))));
    else {
      let h = 2166136261;
      const mix = (v: number): void => { h = Math.imul(h ^ Math.round(v * 100), 16777619); };
      for (const q of pieces) { mix(q.thick ?? 0); mix(q.raise ?? 0); for (const ring of q.rings) { mix(ring.length); for (const [x, y] of ring) { mix(x); mix(y); } } }
      for (const j of laidJobs) { mix(j.ox); mix(j.oy); }
      mix(minX); mix(minY);
      for (const q of bridged ?? []) { mix(q.pressing); mix(q.mm ?? 0.3); mix(q.thick ?? 0); mix(q.raise ?? 0); for (const ring of q.rings) { mix(ring.length); for (const [x, y] of ring) { mix(x); mix(y); } } }
      const on = bridged ? `|on${bridged.length}|${skill}|${layerSeed}|${bridged.map((q) => (q.meet ? meetKey({ base: q.meet, pieces: [] }) : '')).join()}` : '';
      const own = ask.jobs.map((j) => jobKey(j, 'slow')).join('+'), key = `over${OVER_VERSION}|${own}|${h >>> 0}|${pieces.length}${meets?.foot ? `|f${meetKey(meets)}` : ''}${on}`;
      const fine = (): OverJob | null => {
        const shapes = ask.jobs.map((j) => slowShape(j));
        return shapes.every((s): s is StrokeShape => !!s) ? overJob(ask, shapes) : null;
      };
      /** The job in the background and a photo press with the squeeze film; what is shown at once does not wait for it. */
      const film = (j: OverJob | null): OverJob | null => (j?.above ? { ...j, above: { ...j.above, slow: true } } : j);
      const seen = look!.owner && `${look!.owner}|${look!.sim}`, which = `${own}|${minX}|${minY}`;
      if (look!.owner) {
        settleLayer(look!.owner, ask.jobs, { key, make: () => film(fine()) });
        calls.set(`${look!.owner}|${look!.sim}|${pxPerMm}`, { keys: [key], again: again! });
        if (calls.size > CALLS_KEPT) calls.delete(calls.keys().next().value!);
        g = pressedLive(key, look!.end, look!.owner);
        if (g && !g.over) g = undefined;
        if (g && hotSettle(look!.owner) >= 1) overSeen(seen!, which, g);
      }
      if (!g) {
        const q = quickOver(`quick|${key}`, ask, look!.sim === 'wait', seen, which, fine);
        g = q?.group; late = !!q?.late;
      }
    }
    return g?.over ? { part: g.part, mark: g.mark, over: g.over, x: -sx, y: -sy, ...(g.under.mask.length ? { under: g.under } : {}) } : null;
  };
  if (sim && look) {
    parts = [];
    const jobs: StrokeJob[] = [], went = paths();
    if (steps) {
      const g = overSteps(went, steps);
      if (g) { over = g; parts = [{ ...g.part, x: g.x, y: g.y }]; lie = { ...g.over, x: g.x, y: g.y }; if (g.under) under = { ...g.under, x: g.x, y: g.y }; } else {
        // (a piece has just come under glue that lay level: that glue as it was, until it has been laid over the piece)
        for (let si = 0; si < items.length && parts; si++) {
          const { job, ox, oy } = strokeJob(went[si], items[si].widthMm, items[si].skill ?? skill, hashSeed(items[si].layerSeed ?? layerSeed, items[si].index ?? si, 'sim')), shape = knownShape(job);
          if (shape) parts.push({ shape, x: ox + shape.x0, y: oy + shape.y0 }); else parts = undefined;
        }
        if (parts) late = true; else { parts = []; pending++; }
      }
    } else if (!look.pressed) items.forEach((stroke, si) => {
      const { job, ox, oy } = strokeJob(went[si], stroke.widthMm, stroke.skill ?? skill, hashSeed(stroke.layerSeed ?? layerSeed, stroke.index ?? si, 'sim'));
      const shape = look.sim === 'photo' ? photoShape(job) : liveShape(job, look.sim === 'wait', look.end);
      if (shape) parts!.push({ shape, x: ox + shape.x0, y: oy + shape.y0 }); else pending++;
      jobs.push(job);
    });
    // (with the pressed glue that has come, what the layer shows was told above: told that it shows no stroke, that glue could be let go)
    if (look.owner && look.sim !== 'photo' && !steps && !look.pressed) {
      settleLayer(look.owner, jobs);
      calls.set(`${look.owner}|${look.sim}|${pxPerMm}`, { keys: jobs.map((j) => jobKey(j, 'slow')), again: again! });
      if (calls.size > CALLS_KEPT) calls.delete(calls.keys().next().value!);
    }
    // (the same shapes on the same glue: the same map, made before)
    // (a photo's pressed map is not kept: the pieces on it are not in this key; one from the background is told apart
    // by the pressed shape it was made with)
    madeKey = pending || (pressNew && !look.pressed) ? '' : `${todayKeyOf(at, pxPerMm, layerSeed, skill)}|${meets ? meetKey(meets) : ''}|${foot ? meetKey(foot) : ''}|${look.sim}|${late ? 'late' : ''}|${look.pressed ? `on${groupId(look.pressed)}` : over ? groupId(over) : parts.map((p) => shapeId(p.shape)).join(',')}`;
    if (look.wait && (pending || late)) { look.wait(); return null; }
  }
  return {
    made: madeKey,
    paint: { list: items, pxPerMm, layerSeed, skill, press, meets, foot, sim, pressNew, photo: look?.sim === 'photo', parts, pressed: look?.pressed, under, lie, pending, late },
  };
}

export const paintHotLayerMap = (p: HotPaint): HotMap => finish(hotMapSteps(p));
/** paintHotLayerMap() in small parts: what it keeps is stored when it is whole. */
function* hotMapSteps(p: HotPaint): Generator<void, HotMap> {
  const { pxPerMm, layerSeed, skill, press, meets, foot, sim, pressNew, pending, late, lie } = p;
  const at = ground(p.list, pxPerMm)!;
  const { items, minX, minY, maxX, maxY } = at;
  let { parts, under } = p;
  const f = new GlueField({ width: Math.ceil((maxX - minX) * pxPerMm), height: Math.ceil((maxY - minY) * pxPerMm), pxPerMm, maxCells: 600_000, cellMm: 0.22 });
  f.setNoShape();
  const n = f.w * f.h;
  const warp = meets && wanderer(meets, skill);
  const moved = warp && ((x: number, y: number): [number, number] => warp(x + minX, y + minY));
  const flat = pressNew ? null : pressField(f, press, minX, minY, layerSeed);
  const laid: { pts: [number, number][]; halfW: number }[] = [];
  const away = sim ? new Float32Array(n).fill(1e9) : null;
  /** Where the nozzle went, per stroke (field mm): the study lays its glue along the same wandering path as today's glue. */
  const went: [number, number][][] = [];
  const crossings: { x: number; y: number; halfW: number }[] = [];
  // (today's glue under the study's shapes is the slow part of a map, and the same while only the shapes change: kept)
  const todayKey = sim ? todayKeyOf(at, pxPerMm, layerSeed, skill) : '';
  const kept = sim ? today.get(todayKey) : undefined;
  if (kept) {
    f.under.set(kept.under); f.surf.set(kept.surf); f.height.set(kept.height); f.glit.set(kept.glit);
    f.stamps.push(...kept.stamps.map((s) => ({ ...s })));
    away!.set(kept.away);
    went.push(...kept.went);
  } else for (const [si, stroke] of items.entries()) {
    yield;
    const hand = beadHand(stroke.skill ?? skill);
    const rng = new Rng(hashSeed(hashSeed(stroke.layerSeed ?? layerSeed, stroke.index ?? si), 'glue-stroke', 'hot-glue'));
    const halfW = Math.max(0.3, stroke.widthMm / 2);
    const { hs, walk, pts, path } = nozzle(at, skill, layerSeed, si);
    went.push(path);
    const best = new Float32Array(n).fill(1e9);
    const S = new Float32Array(n);
    const T = new Float32Array(n);
    const reach = halfW * (flat || press?.below.length || walk ? 3.4 : 1.9) + 2.5;
    let cum = 0;
    for (let i = 1; i < pts.length; i++) {
      if (i % 40 === 0) yield;
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const vx = bx - ax, vy = by - ay;
      const L = Math.hypot(vx, vy) || 1e-9;
      const ux = vx / L, uy = vy / L;
      const c0 = cum;
      f.box(Math.min(ax, bx) - reach, Math.min(ay, by) - reach, Math.max(ax, bx) + reach, Math.max(ay, by) + reach, (k, x, y) => {
        const px = x - ax, py = y - ay;
        let t = px * ux + py * uy;
        t = t < 0 ? 0 : t > L ? L : t;
        const d = Math.hypot(px - ux * t, py - uy * t);
        if (d < best[k]) { best[k] = d; S[k] = c0 + t; T[k] = (px - ux * t) * -uy + (py - uy * t) * ux >= 0 ? d : -d; }
      });
      cum += L;
    }
    // (how far a cell is outside this bead's own body: pieces of today's glue that lie wholly out there, droplets and thread blobs, stay)
    if (away) for (let k = 0; k < n; k++) away[k] = Math.min(away[k], best[k] - halfW);
    const total = Math.max(cum, 0.01);
    const sd = rng.int(0, 1 << 30);
    yield;
    const step = withHand(stepProfile(pts, press?.below ?? [], minX, minY, hs), walk, total);
    paintHotStroke(f, { best, S, total, halfW, seed: sd, hand, pts, T, press: flat, step, extra: walk?.extra, ...(stroke.thread ? { threads: true } : {}) });
    for (const o of laid)
      for (const c of crossingsOf(o.pts, pts)) {
        const w = Math.min(o.halfW, halfW);
        if (!crossings.some((q) => Math.hypot(q.x - c[0], q.y - c[1]) < w * 2)) crossings.push({ x: c[0], y: c[1], halfW: w });
      }
    laid.push({ pts, halfW });
  }
  yield;
  if (!kept) {
    addCrossingPools(f, crossings, layerSeed);
    yield;
    relaxHot(f, 0.55 + 0.35 * (1 - skill));
    if (sim) {
      today.set(todayKey, { under: f.under.slice(), surf: f.surf.slice(), height: f.height.slice(), glit: f.glit.slice(), stamps: f.stamps.map((s) => ({ ...s })), away: away!.slice(), went });
      if (today.size > TODAY_KEPT) today.delete(today.keys().next().value!);
    }
  }
  yield;
  if (parts) {
    // (a shape that has not come yet: today's simple glue is shown for the whole map until it has)
    if (!pending && pressNew) {
      // (the press's grid hangs on the card's own millimetres, not on this map's corner: the same glue at every size of picture)
      const gx = Math.floor(minX / HOT_SIM_CELL) * HOT_SIM_CELL, gy = Math.floor(minY / HOT_SIM_CELL) * HOT_SIM_CELL, sx = minX - gx, sy = minY - gy;
      const g = p.pressed ?? pressGroup(parts.map((q) => ({ ...q, x: q.x + sx, y: q.y + sy })), press!.above, gx, gy, maxX - minX + sx, maxY - minY + sy, skill, layerSeed, JOIN_FRONTS || !!(globalThis as { __hotJoin?: boolean }).__hotJoin, foot);
      parts = [{ ...g.part, x: -sx, y: -sy }];
      under = { ...g.under, x: -sx, y: -sy };
      (globalThis as { __hotPressTold?: unknown }).__hotPressTold = { volumeIn: g.volumeIn, volumeOut: g.volumeOut, onTop: g.onTop, spared: g.spared, joined: g.joined, rests: g.rests, by: g.part.shape.by };
    }
    const d = pending ? null : applyHotSim(f, parts, pressNew ? null : away, p.photo, pressNew ? OUT_PRESSED : undefined, moved);
    yield;
    // (today's threads hang on the new glue: each starts at its outline)
    if (d) hangThreads(f, d); else parts = undefined;
  }
  const out: HotMap = { data: f.toRGBALow(), w: f.w, h: f.h, cell: f.cell, x0: minX * pxPerMm, y0: minY * pxPerMm,
    hairs: f.stamps.flatMap((s) => (s.kind === 'hotstring' ? [{ widthMm: s.widthMm, pts: s.pts.map(([x, y]) => [(x + minX) * pxPerMm, (y + minY) * pxPerMm] as [number, number]), ...(s.thread ? { thread: s.thread } : {}) }] : [])),
  };
  // (how much the paper drinks where the glue meets it, for the rim: channel 0, which hot glue's shader has no other use for)
  if (foot) soakAlong(out, foot, minX, minY, f.mm);
  yield;
  // the soft dome a covering piece makes over the glue under it: the thickness there, blurred out over a couple of mm
  if (flat && press?.above.length) {
    const h = new Float32Array(n);
    let any = false;
    for (let k = 0; k < n; k++)
      if (flat.under[k] > 0 && out.data[k * 4 + 1] > 128) {
        h[k] = (out.data[k * 4 + 2] / 255) * flat.under[k];
        any = true;
      }
    if (any) out.dome = domeMap(h, f.w, f.h, Math.max(1, Math.round(1.1 / f.mm)));
  }

  if (parts) out.sim = { parts, x0Mm: minX, y0Mm: minY, outMm: pressNew ? OUT_PRESSED : OUT_PHOTO, ...(under ? { under } : {}), ...(lie ? { over: lie } : {}), ...(meets ? { meet: { on: meets, skill } } : {}), ...(foot ? { foot } : {}) };
  if (parts && lie) {
    out.steps = new Float32Array(2 * n);
    for (let j = 0, k = 0; j < f.h; j++) for (let i = 0; i < f.w; i++, k++) {
      const x = f.X(i), y = f.Y(j), w = moved?.(x, y), thin = w ? atFoot(shapesAt(parts, x, y)) : 0, t = shapesAt(parts, x + (w?.[0] ?? 0) * thin, y + (w?.[1] ?? 0) * thin);
      out.steps[2 * k] = gridAt(lie, lie.top, x, y) + Math.min(0, f.height[k] * HOT_HEIGHT_MM - t);
      out.steps[2 * k + 1] = gridAt(lie, lie.ground, x, y);
    }
  }
  if (pending || late) out.pending = pending || 1;
  return out;
}

/** Writes how much the paper drinks (0..1, meet.ts) into the map's first channel, near the outline. */
function soakAlong(m: HotMap, on: MeetOn, x0: number, y0: number, mm: number): void {
  const known = new Map<number, number>(), all = Math.round(on.base.soak * 255);
  for (let j = 0, k = 0; j < m.h; j++)
    for (let i = 0; i < m.w; i++, k++) {
      const g = m.data[4 * k + 1];
      if (!on.pieces.length || g < 2) { m.data[4 * k] = all; continue; }
      // (asked once per third of a millimetre)
      const x = x0 + (i + 0.5) * mm, y = y0 + (j + 0.5) * mm, key = Math.round(x * 3) * 100003 + Math.round(y * 3);
      let v = known.get(key);
      if (v === undefined) known.set(key, (v = Math.round(meetAt(on, x, y).soak * 255)));
      m.data[4 * k] = v;
    }
}

/**
 * The map of a layer that is settling onto its slow shapes (hotSim/cache.ts hotSettle `t`): the one before and the one
 * after, blended (both are made before the settling starts, so a step costs a blend). `build` makes the map of one end.
 */
export function settledHotMap(build: (end: 'from' | 'to') => HotMap | null, t: number): HotMap | null {
  if (t <= 0) return build('from');
  const b = build('to');
  if (t >= 1 || !b) return b;
  const a = build('from');
  return a && !a.pending && !b.pending ? blendHotMaps(a, b, t) : b;
}
/** Two maps of the same glue on the same grid, `t` of the way from `a` to `b` (eased). */
export function blendHotMaps(a: HotMap, b: HotMap, t: number): HotMap {
  if (a.w !== b.w || a.h !== b.h || a.x0 !== b.x0 || a.y0 !== b.y0) return b;
  const e = t * t * (3 - 2 * t), data = new Uint8ClampedArray(b.data.length), A = a.data, B = b.data;
  for (let k = 0; k < data.length; k++) data[k] = A[k] + (B[k] - A[k]) * e;
  // (glue over steps: its surface goes along)
  const steps = a.steps && b.steps && a.steps.length === b.steps.length ? b.steps.map((v, k) => a.steps![k] + (v - a.steps![k]) * e) : undefined;
  return { ...(e < 0.5 ? a : b), data, ...(steps ? { steps } : {}) };
}
