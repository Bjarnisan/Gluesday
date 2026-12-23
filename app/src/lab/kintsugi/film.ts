/**
 * "Mended with gold": a finished card tears in two, the halves part, come back, and a bead of gold runs down the tear
 * (kintsugi). The gold is a metal in the light: it glints as the lamp moves over the desk.
 */
import type { Film } from '../kit/film';
import { Layers, polyPath, type Paint } from '../kit/layers';
import { easeInOut, easeOut, lerp, phase, roughRect, rng, range, noise1, smooth } from '../kit/math';
import { fibreTile, mottleTile, patternOf } from '../kit/paper';
import { halves, makeTear, rimBand, upTo, frontIndex, type Pt, type Tear } from './tear';

const W = 105, H = 148, CARD_H = 0.45, LAYER = 0.3;
const TILT = (-3 * Math.PI) / 180;

/** Timings, seconds. */
export const T = { ripFrom: 1.0, ripTo: 2.9, apartTo: 4.0, backFrom: 5.2, backTo: 6.6, goldFrom: 7.0, goldTo: 10.2, end: 13 };

interface Pose {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}
const ID: Pose = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const rot = (ang: number, tx: number, ty: number, px = 0, py = 0): Pose => {
  const cs = Math.cos(ang), sn = Math.sin(ang);
  // rotate about (px, py), then move by (tx, ty)
  return { a: cs, b: sn, c: -sn, d: cs, e: px - cs * px + sn * py + tx, f: py - sn * px - cs * py + ty };
};
const mix = (p: Pose, q: Pose, t: number): Pose => ({ a: lerp(p.a, q.a, t), b: lerp(p.b, q.b, t), c: lerp(p.c, q.c, t), d: lerp(p.d, q.d, t), e: lerp(p.e, q.e, t), f: lerp(p.f, q.f, t) });

/** Where each half is at time t (in the card's own frame). */
export function poses(t: number, tear: Tear): { left: Pose; right: Pose; tip: number } {
  const rip = easeInOut(phase(t, T.ripFrom, T.ripTo));
  const tipI = frontIndex(tear, rip);
  const tipY = tear.path[tipI][1];
  // while ripping: each half leans away about the front of the tear (a shear: continuous with the uncut part below)
  const k = 0.035 * rip;
  const shearL: Pose = { a: 1, b: 0, c: k, d: 1, e: -k * tipY, f: 0 };
  const shearR: Pose = { a: 1, b: 0, c: -k, d: 1, e: k * tipY, f: 0 };
  const apartL = rot(-0.035, -4.5, 0.6, -W / 2, H / 2), apartR = rot(0.022, 4.2, -0.4, W / 2, H / 2);
  const homeL = rot(0.001, -0.15, 0.1), homeR = ID;
  const apart = easeOut(phase(t, T.ripTo, T.apartTo));
  const back = easeInOut(phase(t, T.backFrom, T.backTo));
  const left = t < T.ripTo ? shearL : back > 0 ? mix(apartL, homeL, back) : mix(shearL, apartL, apart);
  const right = t < T.ripTo ? shearR : back > 0 ? mix(apartR, homeR, back) : mix(shearR, apartR, apart);
  return { left, right, tip: t < T.ripTo ? tipI : tear.path.length - 1 };
}

const GOLD: [number, number, number] = [236, 186, 92];

class Kintsugi implements Film {
  name = 'kintsugi';
  title = 'Mended with gold';
  seconds = T.end;
  stills = [0.5, 4.5, 8.6, 12.4];
  pxPerMm = 4.2;
  hmaxMm = 2.0;
  detailMm = 0.25;
  private tear = makeTear(23, W, H);
  private halves = halves(this.tear, W, H);
  private outline = roughRect(W, H, 0.12, 5);
  private paint: Record<string, Paint> = {};
  private desk: Layers | null = null;
  private fibresOut: { i: number; side: 1 | -1; len: number; ang: number }[] = [];

  prepare(L: Layers): void {
    const c = L.c.alb;
    const fib = fibreTile({ seed: 3, cloud: 0.22, fibres: 320, fibreStrength: 0.3 });
    const coarse = fibreTile({ seed: 4, cloud: 0.2, fibres: 120, fibreStrength: 0.35, fibreLength: 14 });
    this.paint = {
      card: { alb: patternOf(c, mottleTile(11, [242, 235, 220], 0.05), 0.25), hgt: CARD_H, det: patternOf(c, fib, 0.12), mat: 0 },
      navy: { alb: patternOf(c, mottleTile(12, [34, 52, 96], 0.12), 0.25), hgt: CARD_H + LAYER, det: patternOf(c, fib, 0.12, 30), mat: 0 },
      moon: { alb: patternOf(c, mottleTile(13, [246, 241, 226], 0.04), 0.25), hgt: CARD_H + 2 * LAYER, det: patternOf(c, fib, 0.12, 60), mat: 0 },
      red: { alb: patternOf(c, mottleTile(14, [196, 44, 40], 0.1), 0.25), hgt: CARD_H + 2 * LAYER, det: patternOf(c, fib, 0.12, 90), mat: 0 },
      wing: { alb: patternOf(c, mottleTile(15, [150, 28, 34], 0.1), 0.25), hgt: CARD_H + 3 * LAYER, det: patternOf(c, fib, 0.12, 120), mat: 0 },
      core: { alb: patternOf(c, mottleTile(16, [250, 247, 238], 0.03), 0.25), det: patternOf(c, coarse, 0.1, 15) },
      gold: { alb: patternOf(c, mottleTile(17, GOLD, 0.18), 0.2), mat: 1 },
    };
    // the grey studio paper under it all, drawn once
    const desk = new Layers(L.width, L.height, L.pxPerMm, L.hmaxMm);
    const all = new Path2D();
    all.rect(-400, -300, 800, 600);
    desk.fill(all, { alb: patternOf(desk.c.alb, mottleTile(21, [150, 148, 144], 0.06), 0.3), hgt: 0, det: patternOf(desk.c.alb, fibreTile({ seed: 22, cloud: 0.08, fibres: 60, fibreStrength: 0.08 }), 0.3), mat: 0 });
    this.desk = desk;
    // fibres that stick out of the torn edges
    const r = rng(31);
    for (let i = 2; i < this.tear.path.length - 2; i += 1) {
      if (r() < 0.55) this.fibresOut.push({ i, side: r() < 0.6 ? -1 : 1, len: range(r, 0.3, 1.3), ang: range(r, -0.9, 0.9) });
    }
  }

  /** Everything printed and glued on the card, in card coordinates (also under the tear, which cuts it). */
  private content(L: Layers): void {
    L.fill(polyPath(this.outline), this.paint.card);
    const sky = new Path2D();
    sky.ellipse(-2, -18, 38, 38, 0, 0, Math.PI * 2);
    L.fill(sky, this.paint.navy);
    const disc = new Path2D();
    disc.arc(-14, -32, 13, 0, Math.PI * 2);
    const moon = new Path2D(disc);
    moon.arc(-8, -36, 11, 0, Math.PI * 2, true);
    L.save();
    L.clip(disc);
    L.fill(moon, this.paint.moon);
    L.restore();
    // the bird: body, head, beak and tail as one red piece, a wing on top
    const bird = new Path2D();
    bird.ellipse(6, 14, 17, 10.5, -0.15, 0, Math.PI * 2);
    bird.ellipse(19, 2, 7.2, 7, 0, 0, Math.PI * 2);
    bird.moveTo(25, 0);
    bird.lineTo(32, 3);
    bird.lineTo(25.5, 5.5);
    bird.moveTo(-6, 12);
    bird.lineTo(-24, 5);
    bird.lineTo(-21, 16);
    bird.lineTo(-25, 25);
    bird.lineTo(-5, 21);
    L.fill(bird, this.paint.red);
    const wing = new Path2D();
    wing.moveTo(-4, 11);
    wing.quadraticCurveTo(8, 0, 16, 10);
    wing.quadraticCurveTo(6, 22, -4, 11);
    L.fill(wing, this.paint.wing);
    const eye = new Path2D();
    eye.arc(21, 1, 1.1, 0, Math.PI * 2);
    L.fill(eye, { alb: '#1d1a1a' });
    // a few small stars
    const r = rng(77);
    for (let k = 0; k < 14; k++) {
      const x = range(r, -34, 30), y = range(r, -52, -2), s = range(r, 1.2, 2.2);
      if (Math.hypot(x + 2, y + 18) > 33 || Math.hypot(x + 14, y + 32) < 16 || y > -2) continue;
      const star = new Path2D();
      for (let j = 0; j < 10; j++) {
        const a = (j * Math.PI) / 5 - Math.PI / 2, rr = j % 2 ? s * 0.45 : s;
        j ? star.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : star.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      star.closePath();
      L.fill(star, this.paint.moon);
    }
  }

  private half(L: Layers, side: 1 | -1, pose: Pose, tip: number, above?: number): void {
    const outline = side < 0 ? this.halves.left : this.halves.right;
    L.save();
    L.each((c) => c.transform(pose.a, pose.b, pose.c, pose.d, pose.e, pose.f));
    if (above !== undefined) {
      const r = new Path2D();
      r.rect(-W, -H, 2 * W, above + H);
      L.clip(r);
    }
    L.clip(polyPath(outline));
    this.content(L);
    // the torn core shows white beside the tear, only where it has torn
    if (tip > 0) {
      const torn: Tear = { ...this.tear, path: this.tear.path.slice(0, tip + 1) };
      const widths = (side < 0 ? this.tear.rimLeft : this.tear.rimRight).slice(0, tip + 1);
      const band = rimBand(torn, side, widths);
      L.fill(polyPath(band), { ...this.paint.core, alpha: 0.92 });
      // the very edge is thinner: a slightly lower line
      L.stroke(polyPath(torn.path, false), 0.35, { hgt: CARD_H * 0.75 });
    }
    L.restore();
    // loose fibres over the edge
    L.save();
    L.each((c) => c.transform(pose.a, pose.b, pose.c, pose.d, pose.e, pose.f));
    for (const f of this.fibresOut) {
      if (f.side !== side || f.i > tip) continue;
      const [x, y] = this.tear.path[f.i];
      const p = new Path2D();
      p.moveTo(x - side * 0.4, y);
      p.lineTo(x + side * Math.cos(f.ang) * f.len * 0.9, y + Math.sin(f.ang) * f.len);
      L.stroke(p, 0.22, { alb: 'rgb(244,240,230)', hgt: CARD_H * 0.6, det: 0.1, alpha: 0.8 });
    }
    L.restore();
  }

  private gold(L: Layers, t: number): void {
    const run = easeInOut(phase(t, T.goldFrom, T.goldTo));
    if (run <= 0) return;
    const pts = upTo(this.tear, run * this.tear.length + 1.5);
    if (pts.length < 2) return;
    L.save();
    L.clip(polyPath(this.outline));
    const wid = noise1(91, 128);
    const width = (i: number): number => 2.0 + 0.9 * wid((pts[i]?.[1] ?? 0) / 8);
    // a rounded bead: narrower strokes lie higher
    const levels: [number, number, number][] = [
      [1.25, CARD_H + 0.06, 0.95],
      [0.9, CARD_H + 0.16, 1],
      [0.6, CARD_H + 0.24, 1],
      [0.3, CARD_H + 0.3, 1],
    ];
    for (const [k, h, a] of levels) {
      for (let i = 1; i < pts.length; i++) {
        const seg = new Path2D();
        seg.moveTo(...pts[i - 1]);
        seg.lineTo(...pts[i]);
        L.stroke(seg, width(i) * k, { ...this.paint.gold, hgt: h, det: 0, alpha: a });
      }
    }
    // the wet front: a slightly fuller drop
    if (run < 1) {
      const [x, y] = pts[pts.length - 1];
      for (const [k, h] of [
        [1.5, CARD_H + 0.1],
        [1.0, CARD_H + 0.28],
        [0.55, CARD_H + 0.4],
      ] as const) {
        const d = new Path2D();
        d.ellipse(x, y - 0.4, width(pts.length - 1) * k * 0.62, width(pts.length - 1) * k * 0.75, 0, 0, Math.PI * 2);
        L.fill(d, { ...this.paint.gold, hgt: h, det: 0 });
      }
    }
    L.restore();
  }

  draw(t: number, L: Layers): ReturnType<Film['draw']> {
    if (this.desk) L.copy(this.desk);
    L.save();
    L.rotate(TILT);
    L.translate(0, 2);
    const p = poses(t, this.tear);
    if (t < T.ripTo) {
      // below the front of the tear the card is still whole
      const tipY = this.tear.path[p.tip][1];
      L.save();
      const r = new Path2D();
      r.rect(-W, tipY, 2 * W, H);
      L.clip(r);
      this.content(L);
      L.restore();
      this.half(L, -1, p.left, p.tip, tipY);
      this.half(L, 1, p.right, p.tip, tipY);
    } else {
      this.half(L, -1, p.left, p.tip);
      this.half(L, 1, p.right, p.tip);
    }
    this.gold(L, t);
    L.restore();
    // the lamp drifts, then sweeps across at the end so the gold catches it
    const sweep = smooth(phase(t, 10.2, 12.8));
    return {
      azimuth: lerp(128, 138, smooth(phase(t, 0, 10))) + lerp(0, -95, sweep),
      elevation: lerp(32, 26, sweep),
      key: [1.75, 1.62, 1.45],
      ambient: [0.42, 0.45, 0.5],
      exposure: 1.15,
      softness: 0.07,
    };
  }
}

export const film: Film = new Kintsugi();
export type { Pt };
