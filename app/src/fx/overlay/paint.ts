/**
 * Draws a plan at one moment (DOC-142, 143, 158, 164, 166..171, 174, 175, 180, 184). Everything is worked out from the time
 * alone, so the same code plays a delete forwards and its undo backwards. Canvas 2D.
 */
import { getPaperType } from '../../model/papers';
import { crumpleAt } from '../crumple';
import { kinks } from '../damage';
import { droopShare } from '../paperFx';
import type { PartPlan, PiecePlan } from '../plan';
import { addAngles, droopAngles, foldAngleDeg, foldRestDeg, peelAngles, poseFromAngles, type Strip } from '../pose';
import { crackAt, gapAt, inRings, ringBounds } from '../rip';
import { posedTime } from '../timing';
import { clamp, clamp01, lerp, smooth, type Pt } from '../types';
import type { Rise } from './ground';
import { drawPick, type CraftPlay } from './pickOff';
import { makeBar, makePart, newCanvas, type Bar, type Canvas, type Ctx, type PartPicture, type Sprite, type View } from './sprites';

/** Where the light comes from (the card's main light), and the viewer: straight above the card's centre. */
export interface Scene {
  view: View;
  /** Unit vector towards the light, y down, z up. */
  light: [number, number, number];
  centre: Pt;
  /** The tilted view: how high the eye is (`centre` is the spot under it), and the card under the pieces. Absent: EYE_MM over the card. */
  tilt?: { eyeMm: number; rise: Rise };
}
/** The tilted view: nothing is lifted higher than this share of the eye's height, or a low eye would see it far away. */
const LOW_EYE = 0.3;
export const EYE_MM = 620;

export function lightVector(azimuthDeg: number, elevationDeg: number): [number, number, number] {
  const a = (azimuthDeg * Math.PI) / 180, e = (clamp(elevationDeg, 15, 85) * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(e), -Math.sin(a) * Math.cos(e), Math.sin(e)];
}

/** The pictures of one plan, made when they are first needed. */
export class Pictures {
  private bars = new Map<string, Bar>();
  private parts = new Map<number, PartPicture>();
  private balls = new Map<number, { canvas: Canvas; k: number; mm: number }>();
  private left: PartPicture | null = null;
  constructor(readonly sprite: Sprite, readonly plan: PiecePlan) {}
  /** `pull`: what comes off first. `second`: the half that is left, peeled from the other end. The rest: the sides of a tear. */
  bar(which: 'pull' | 'second' | 'whole' | 'left' | 'right'): Bar {
    let b = this.bars.get(which);
    if (!b) {
      const p = this.plan;
      if (which === 'pull' || which === 'second') {
        // (a piece torn up in the hand still comes off the card whole)
        const part = which === 'second' ? p.parts[1] : p.outcome.disposal === 'tear-up' ? null : p.parts[0];
        b = makeBar(this.sprite, p, p.pull + (which === 'second' ? Math.PI : 0), part?.sides ?? [], part?.outline);
      } else {
        const path = p.tear!.path;
        const along = Math.atan2(path[path.length - 1][1] - path[0][1], path[path.length - 1][0] - path[0][0]);
        b = makeBar(this.sprite, p, along, which === 'whole' ? [] : [{ path, left: which === 'left' }]);
      }
      this.bars.set(which, b);
    }
    return b;
  }
  part(i: number): PartPicture {
    let q = this.parts.get(i);
    if (!q) this.parts.set(i, (q = makePart(this.sprite, this.plan, this.plan.parts[i])));
    return q;
  }
  /** The corner that stays behind for a moment. */
  scrap(): PartPicture {
    const q = this.plan.scrap!;
    return (this.left ??= makePart(this.sprite, this.plan, { ...this.plan.parts[0], sides: q.sides, outline: q.outline, centre: q.centre }));
  }
  ball(i: number, make: () => { canvas: Canvas; k: number; mm: number }): { canvas: Canvas; k: number; mm: number } {
    let q = this.balls.get(i);
    if (!q) this.balls.set(i, (q = make()));
    return q;
  }
  /** Rough memory in px. */
  get px(): number {
    let n = this.sprite.canvas.width * this.sprite.canvas.height;
    for (const b of this.bars.values()) n += 2 * b.front.width * b.front.height;
    for (const p of this.parts.values()) n += p.front.width * p.front.height;
    return n;
  }
}

/** How many flat strips a bent sheet of this length is drawn in: enough to look round, few for a small letter. */
export const stripsFor = (L: number): number => clamp(2 * Math.round(L / 2.6), 10, 26);
const SHADOW_RES = 1 / 6;
const LIFT_MM = 9;
/** The darkest a bent sheet gets, next to the same paper lying flat. */
const ROOM_LIGHT = 0.72;

interface WholePose {
  strips: Strip[];
  /** Bar start (halfway up), card mm, and the bar's angle. */
  o: Pt;
  angle: number;
  /** Height added to every strip, mm. */
  z: number;
}

/** Angles of the sheet while it comes off the card, `u` 0..1 through the removal. */
export function removalAngles(p: PiecePlan, L: number, u: number): { angles: number[]; anchor: number; z: number } {
  const o = p.outcome;
  const N = stripsFor(L);
  if (u <= 0) return { angles: new Array<number>(N).fill(0), anchor: 0, z: 0 };
  // (a piece that rips is always peeled: the curl shows where it has left the card, and the tear runs under it)
  const how = o.removal === 'rip' ? 'peel' : o.removal;
  if (how === 'peel') {
    const front = L * lerp(u, u * u, 0.45);
    const tight = p.kind === 'sticker' || p.kind === 'tape' ? 0.45 : 1;
    // (a tear is watched: the sheet rolls back tighter and a little off the card, so that it is plain where it has left)
    const rips = o.removal === 'rip';
    const r = rips ? Math.min(p.paper.curlRadiusMm * tight * 0.5, L * 0.22) : Math.min(p.paper.curlRadiusMm * tight, L * 0.42);
    const most = lerp(rips ? 2.8 : 2.5, rips ? 1.4 : 0.55, smooth((u - 0.5) / 0.5));
    return { angles: peelAngles(N, L, front, r, most), anchor: front, z: rips ? 4 * smooth(u * 2) : 0 };
  }
  if (how === 'bend') {
    // it bends as one piece, then the far end lets go and it springs flat (or keeps a kink)
    const front = L * smooth(u / 0.72);
    const most = 0.8 * (1 - 0.35 * p.paper.stiffness);
    const off = clamp01((u - 0.72) / 0.28);
    const spring = off <= 0 ? 1 : Math.exp(-3.2 * off) * Math.cos(off * 5.5);
    const angles = peelAngles(N, L, front, L * 0.95, most).map((a) => a * spring);
    if (kinks(o, p.paper.id)) {
      const k = smooth((u - 0.3) / 0.3) * ((foldRestDeg(0.5) * Math.PI) / 180);
      for (let i = 0; i < N / 2; i++) angles[i] += k * (0.35 + 0.65 * spring);
    }
    return { angles, anchor: front, z: LIFT_MM * smooth(off) };
  }
  return { angles: new Array<number>(N).fill(0), anchor: 0, z: LIFT_MM * smooth(u) };
}

/** What lies on top of a leaving piece covers it until it has come free, then not at all: no half-seen paper. */
const under = (v: number): number => (v < 0.12 ? 1 : 0);

/** Taken away by hand with no place on the desk to go to. */
const inHand = (p: PiecePlan): boolean => p.outcome.disposal === 'hand' && !p.toDesk;

const mid = (s: readonly Strip[]): { x: number; z: number } => {
  let x = 0, z = 0;
  for (const q of s) {
    x += (q.x0 + q.x1) / 2 / s.length;
    z += (q.z0 + q.z1) / 2 / s.length;
  }
  return { x, z };
};

export class Painter {
  private scratch: [Canvas, Ctx] = newCanvas(1, 1);
  private shadow: [Canvas, Ctx] = newCanvas(1, 1);
  /** One strip at a time is shaded here, so that its shade never falls on the strips already drawn under it. */
  private strip: [Canvas, Ctx] = newCanvas(1, 1);
  private scene!: Scene;
  private w = 0;
  private h = 0;
  /** Device px touched on the scratch by the piece being drawn. */
  private box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  /** The same on the coarse shadow canvas. */
  private low = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private high = 0;
  /** The middle of the piece being drawn, as it lay on the card. */
  private mid: Pt = [0, 0];

  constructor(private readonly ctx: Ctx) {}

  begin(w: number, h: number, scene: Scene): void {
    this.scene = scene;
    if (this.w !== w || this.h !== h) {
      this.w = w;
      this.h = h;
      this.scratch = newCanvas(w, h);
      this.shadow = newCanvas(w * SHADOW_RES, h * SHADOW_RES);
    }
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, w, h);
  }

  /** A craft box thing on its way off (pickOff.ts). */
  pick(play: CraftPlay, t: number, alpha: number): void {
    const b = ringBounds(play.rings);
    drawPick(this.ctx, { ...this.scene, view: this.near([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]) }, play, t, alpha);
  }

  /** Tilted: where on the table a point `z` over the paper under it is seen, and how much larger. */
  private seen(px: number, py: number, z: number): [number, number, number] {
    const { centre: [cx, cy], tilt } = this.scene;
    const q = tilt!.eyeMm / (tilt!.eyeMm - Math.min(z + tilt!.rise(px, py), tilt!.eyeMm * LOW_EYE));
    return [cx + (px - cx) * q, cy + (py - cy) * q, q];
  }
  /** The view for what lies on the card round `at`: tilted, the card is a little over the table there. */
  private near(at: Pt): View {
    const { view, tilt } = this.scene;
    if (!tilt) return view;
    const [x, y, q] = this.seen(at[0], at[1], 0), k = view.k * q;
    return { k, ox: x * view.k + view.ox - at[0] * k, oy: y * view.k + view.oy - at[1] * k };
  }

  /** A picture lying still on the card. Drawn on whole pixels when the view has not changed since it was taken. */
  still(s: Sprite, alpha: number, c = this.ctx): void {
    if (alpha <= 0) return;
    const view = this.near([s.x + s.canvas.width / s.k / 2, s.y + s.canvas.height / s.k / 2]);
    const r = view.k / s.k;
    const x = s.x * view.k + view.ox, y = s.y * view.k + view.oy;
    c.globalAlpha = alpha;
    if (Math.abs(r - 1) < 1e-6) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(s.canvas, Math.round(x), Math.round(y));
    } else {
      c.setTransform(r, 0, 0, r, x, y);
      c.drawImage(s.canvas, 0, 0);
    }
    c.globalAlpha = 1;
  }

  // ---- low level: one transform for the picture and its shadow -----------------------------------------------------------

  private put(x: Ctx, res: number, at: Pt, angle: number, z: number, shadow: boolean): void {
    const { view, centre, light, tilt } = this.scene;
    let k = view.k, px = at[0], py = at[1];
    if (shadow) {
      const f = Math.min(2.2, 1 / light[2]);
      px -= light[0] * f * z;
      py -= light[1] * f * z;
    }
    if (tilt) {
      const [sx, sy, q] = this.seen(px, py, shadow ? 0 : z);
      [px, py, k] = [sx, sy, k * q];
    } else if (!shadow) {
      const q = EYE_MM / (EYE_MM - Math.min(z, EYE_MM * 0.6));
      px = centre[0] + (px - centre[0]) * q;
      py = centre[1] + (py - centre[1]) * q;
      k *= q;
    }
    const c = Math.cos(angle) * k * res, s = Math.sin(angle) * k * res;
    x.setTransform(c, s, -s, c, (px * view.k + view.ox) * res, (py * view.k + view.oy) * res);
  }

  private open(plan: PiecePlan, reachMm: number, at: Pt, z: number): void {
    const { view, tilt, centre } = this.scene, eyeMm = tilt?.eyeMm;
    this.high = Math.max(0, z);
    this.mid = plan.centre;
    const r = (reachMm * view.k * EYE_MM) / (EYE_MM - Math.min(z + reachMm, EYE_MM * 0.5)) + 8;
    const [x0, y0] = [Math.min(at[0], plan.centre[0]), Math.min(at[1], plan.centre[1])];
    const [x1, y1] = [Math.max(at[0], plan.centre[0]), Math.max(at[1], plan.centre[1])];
    // (perspective moves things away from the centre)
    const grow = eyeMm ? eyeMm / (eyeMm - Math.min(z + reachMm + 8, eyeMm * LOW_EYE)) : 1.25;
    const [cx, cy] = eyeMm ? [centre[0] * view.k + view.ox, centre[1] * view.k + view.oy] : [this.w / 2, this.h / 2];
    const X = (v: number, o: number, c: number): number => c + (v * view.k + o - c) * grow;
    this.box = {
      x0: clamp(Math.floor(Math.min(X(x0, view.ox, cx), x0 * view.k + view.ox) - r), 0, this.w),
      y0: clamp(Math.floor(Math.min(X(y0, view.oy, cy), y0 * view.k + view.oy) - r), 0, this.h),
      x1: clamp(Math.ceil(Math.max(X(x1, view.ox, cx), x1 * view.k + view.ox) + r), 0, this.w),
      y1: clamp(Math.ceil(Math.max(X(y1, view.oy, cy), y1 * view.k + view.oy) + r), 0, this.h),
    };
    const [, s] = this.scratch;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalCompositeOperation = 'source-over';
    s.globalAlpha = 1;
    s.clearRect(this.box.x0, this.box.y0, this.box.x1 - this.box.x0, this.box.y1 - this.box.y0);
    // (a shadow falls beside the paper, further away the higher it is)
    const far = Math.min(2.2, 1 / this.scene.light[2]) * (Math.max(0, z) + reachMm * 0.8) * view.k;
    const [sc, sh] = this.shadow;
    this.low = {
      x0: Math.max(0, Math.floor((this.box.x0 - far) * SHADOW_RES) - 1),
      y0: Math.max(0, Math.floor((this.box.y0 - far) * SHADOW_RES) - 1),
      x1: Math.min(sc.width, Math.ceil((this.box.x1 + far) * SHADOW_RES) + 1),
      y1: Math.min(sc.height, Math.ceil((this.box.y1 + far) * SHADOW_RES) + 1),
    };
    sh.setTransform(1, 0, 0, 1, 0, 0);
    sh.globalCompositeOperation = 'source-over';
    sh.globalAlpha = 1;
    sh.clearRect(this.low.x0, this.low.y0, this.low.x1 - this.low.x0, this.low.y1 - this.low.y0);
  }

  /** Puts the finished piece (shadow first) on the overlay. `covers`: what still lies on top of it, with its strength. */
  private close(alpha: number, covers: { path: Path2D; k: number } | null): void {
    const { x0, y0, x1, y1 } = this.box;
    const { low } = this;
    const lw = low.x1 - low.x0, lh = low.y1 - low.y0;
    if ((x1 <= x0 || y1 <= y0) && (lw <= 0 || lh <= 0)) return;
    const view = this.near(this.mid);
    const [s, sx] = this.scratch;
    const [sc, sh] = this.shadow;
    sh.setTransform(1, 0, 0, 1, 0, 0);
    sh.globalAlpha = 1;
    sh.globalCompositeOperation = 'source-in';
    sh.fillStyle = '#140d08';
    if (lw > 0 && lh > 0) sh.fillRect(low.x0, low.y0, lw, lh);
    if (covers && covers.k > 0) {
      for (const [x, res] of [[sx, 1], [sh, SHADOW_RES]] as const) {
        x.setTransform(view.k * res, 0, 0, view.k * res, view.ox * res, view.oy * res);
        x.globalCompositeOperation = 'destination-out';
        x.globalAlpha = covers.k;
        x.fill(covers.path);
        x.globalAlpha = 1;
      }
    }
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    // four shifted copies smooth the coarse shadow; it gets fainter as the paper rises
    const strength = (0.34 * alpha) / (1 + this.high / 90);
    c.globalAlpha = 1 - Math.pow(1 - strength, 1 / 4);
    const d = 0.4 / SHADOW_RES;
    for (const [dx, dy] of [[-d, -d], [d, -d], [-d, d], [d, d]]) {
      if (lw > 0 && lh > 0) c.drawImage(sc, low.x0, low.y0, lw, lh, low.x0 / SHADOW_RES + dx, low.y0 / SHADOW_RES + dy, lw / SHADOW_RES, lh / SHADOW_RES);
    }
    c.globalAlpha = alpha;
    if (x1 > x0 && y1 > y0) c.drawImage(s, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
    c.globalAlpha = 1;
  }

  /** Light on a surface with this normal, next to the same paper lying flat. */
  private lit(nx: number, ny: number, nz: number): number {
    const l = this.scene.light;
    const s = nz < 0 ? -1 : 1;
    return clamp(0.4 + (0.6 * s * (nx * l[0] + ny * l[1] + nz * l[2])) / l[2], 0.35, 1.3);
  }
  private static tone(x: Ctx, rel: number): boolean {
    if (Math.abs(rel - 1) < 0.015) return false;
    x.fillStyle = rel < 1 ? '#1a120c' : '#fffdf8';
    x.globalAlpha = rel < 1 ? (1 - rel) * 0.62 : (rel - 1) * 0.55;
    return true;
  }

  private bar(b: Bar, p: WholePose, shift?: (s: Strip) => { v: number; z: number } | null): void {
    const cs = Math.cos(p.angle), sn = Math.sin(p.angle);
    const { tilt, centre } = this.scene;
    // (tilted: the farthest from the eye first)
    const away = (s: Strip): number => { const d = (s.x0 + s.x1) / 2; return Math.hypot(p.o[0] + cs * d - centre[0], p.o[1] + sn * d - centre[1], tilt!.eyeMm - p.z - (s.z0 + s.z1) / 2); };
    const order = p.strips.map((s, i) => ({ s, i })).sort((a, c) => (tilt ? away(c.s) - away(a.s) : 0) || a.s.z0 + a.s.z1 - c.s.z0 - c.s.z1 || Math.abs(c.s.angle) - Math.abs(a.s.angle));
    const ds = b.L / p.strips.length;
    for (const pass of [0, 1] as const) {
      const [, x] = pass ? this.scratch : this.shadow;
      for (const { s } of order) {
        const m = shift?.(s);
        if (m === null) continue;
        const z = p.z + (s.z0 + s.z1) / 2 + (m?.z ?? 0);
        const slant = tilt && pass ? this.slant(p, s, ds, m) : null;
        const back = slant ? slant[0] * slant[3] < slant[1] * slant[2] : Math.cos(s.angle) < 0;
        const xa = Math.min(s.x0, s.x1), w = Math.abs(s.x1 - s.x0);
        this.put(x, pass ? 1 : SHADOW_RES, p.o, p.angle, z, !pass);
        const v = m?.v ?? 0;
        // half a device px more on both sides hides the seams
        // (a slanted strip throws its shadow as far as it is high: neighbours must still meet)
        const e = pass ? 0.6 / this.scene.view.k : Math.abs(s.z1 - s.z0) * Math.min(2.2, 1 / this.scene.light[2]) * 0.6 + 0.2;
        const src = s.s0 * b.k, sw = Math.min(ds * b.k, b.front.width - src);
        if (sw <= 0) continue;
        x.save();
        if (slant) x.setTransform(...slant);
        else if (back) {
          x.transform(-1, 0, 0, 1, 2 * xa + w, 0);
        }
        const sa = -Math.sin(s.angle);
        // (the lamp is never the only light: a side turned from it still gets the room's)
        const rel = pass ? Math.max(ROOM_LIGHT, this.lit(sa * cs, sa * sn, Math.cos(s.angle))) * (back ? 0.93 : 1) : 1;
        let img = back && pass ? b.back : b.front, from = src;
        if (Math.abs(rel - 1) >= 0.015) [img, from] = [this.shaded(img, src, sw, rel), 0];
        x.globalAlpha = pass ? 1 : clamp01(z / 4);
        if (slant) {
          const g = Math.min(ds, 0.6 / Math.max(1e-3, Math.hypot(slant[0], slant[1])));
          x.drawImage(img, from, 0, sw, b.front.height, -g, -b.W / 2, ds + 2 * g, b.W);
        } else x.drawImage(img, from, 0, sw, b.front.height, xa - e, v - b.W / 2, w + 2 * e, b.W);
        x.restore();
        x.globalAlpha = 1;
      }
    }
  }

  /** Tilted: a strip as it stands in the air, from its own mm (0..ds along, 0 = the middle across) to the canvas. */
  private slant(p: WholePose, s: Strip, ds: number, m?: { v: number; z: number } | null): [number, number, number, number, number, number] {
    const { view } = this.scene;
    const cs = Math.cos(p.angle), sn = Math.sin(p.angle), v = m?.v ?? 0, up = p.z + (m?.z ?? 0);
    const end = (d: number, z: number): [number, number, number] => this.seen(p.o[0] + cs * d - sn * v, p.o[1] + sn * d + cs * v, up + z);
    const a = end(s.x0, s.z0), b = end(s.x1, s.z1), across = ((a[2] + b[2]) / 2) * view.k;
    return [((b[0] - a[0]) / ds) * view.k, ((b[1] - a[1]) / ds) * view.k, -sn * across, cs * across, a[0] * view.k + view.ox, a[1] * view.k + view.oy];
  }

  /** The slice `src`..`src + sw` of a bar's picture in the light `rel`, at the top left of the strip canvas. */
  private shaded(img: Canvas, src: number, sw: number, rel: number): Canvas {
    const w = Math.ceil(sw), h = img.height;
    if (this.strip[0].width < w || this.strip[0].height < h) this.strip = newCanvas(Math.max(w, this.strip[0].width), Math.max(h, this.strip[0].height));
    const [c, x] = this.strip;
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 1;
    x.clearRect(0, 0, c.width, c.height);
    x.drawImage(img, src, 0, sw, h, 0, 0, sw, h);
    Painter.tone(x, rel);
    x.globalCompositeOperation = 'source-atop';
    x.fillRect(0, 0, sw, h);
    return c;
  }

  private flat(q: PartPicture, at: Pt, turn: number, z: number): void {
    for (const pass of [0, 1] as const) {
      const [, x] = pass ? this.scratch : this.shadow;
      this.put(x, pass ? 1 : SHADOW_RES, at, turn, z, !pass);
      x.globalAlpha = pass ? 1 : clamp01(z / 4);
      x.drawImage(q.front, -q.wMm / 2, -q.hMm / 2, q.wMm, q.hMm);
      x.globalAlpha = 1;
    }
  }

  private mesh(plan: PiecePlan, part: PartPlan, q: PartPicture, k: number, at: Pt, turn: number, z: number, target?: { x: Ctx; k: number; mm: number }): void {
    const m = part.mesh!;
    const pts = crumpleAt(m, k);
    const paper = getPaperType(plan.paper.id);
    const reverse = paper.dyedThrough ? (plan.tint ?? paper.backColor) : paper.backColor;
    const solid = smooth((k - 0.35) / 0.35);
    const cs = Math.cos(turn), sn = Math.sin(turn);
    // (tilted: every point of the ball where it is seen, on the table)
    const tilt = target ? undefined : this.scene.tilt, { centre } = this.scene;
    const place = ([px, py, pz]: readonly number[]): [number, number, number] => {
      const wx = at[0] + px * cs - py * sn, wy = at[1] + px * sn + py * cs, [sx, sy] = this.seen(wx, wy, Math.max(0, z + pz));
      return [sx, sy, -Math.hypot(wx - centre[0], wy - centre[1], tilt!.eyeMm - z - pz)];
    };
    const spots = tilt && pts.map(place);
    const tris = m.triangles
      .map((t) => {
        const [a, b, c] = [pts[t[0]], pts[t[1]], pts[t[2]]];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        // was it turned over? (compare with its flat orientation)
        const [fa, fb, fc] = [m.flat[t[0]], m.flat[t[1]], m.flat[t[2]]];
        const f = (fb[0] - fa[0]) * (fc[1] - fa[1]) - (fb[1] - fa[1]) * (fc[0] - fa[0]);
        const paperHere = [fa, fb, fc, [(fa[0] + fb[0] + fc[0]) / 3, (fa[1] + fb[1] + fc[1]) / 3] as const].filter(([px, py]) => inRings(part.outline, part.centre[0] + px * 0.98, part.centre[1] + py * 0.98)).length;
        const n = [nx / l, ny / l, nz / l] as const;
        if (spots) {
          const [p0, p1, p2] = [spots[t[0]], spots[t[1]], spots[t[2]]];
          const turned = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
          return { t, a: p0, b: p1, c: p2, flat: [a, b, c], in: paperHere, n, back: turned * f < 0, z: (p0[2] + p1[2] + p2[2]) / 3 };
        }
        return { t, a, b, c, flat: [a, b, c], in: paperHere, n, back: nz * f < 0, z: (a[2] + b[2] + c[2]) / 3 };
      })
      .sort((a, b) => a.z - b.z);
    if (!target && solid < 0.5) {
      // still nearly flat: the shadow of the real outline
      const [, sh] = this.shadow;
      this.put(sh, SHADOW_RES, at, turn, z, true);
      sh.globalAlpha = clamp01((z + k * 6) / 5);
      const s = 1 - 0.55 * k;
      sh.drawImage(q.front, (-q.wMm / 2) * s, (-q.hMm / 2) * s, q.wMm * s, q.hMm * s);
      sh.globalAlpha = 1;
    } else if (!target) {
      const [, sh] = this.shadow;
      this.put(sh, SHADOW_RES, at, turn, z, true);
      sh.globalAlpha = clamp01((z + k * 6) / 5);
      sh.beginPath();
      for (const { flat: [a, b, c], in: inside } of tris) {
        if (inside < 2) continue;
        sh.moveTo(a[0], a[1]);
        sh.lineTo(b[0], b[1]);
        sh.lineTo(c[0], c[1]);
        sh.closePath();
      }
      sh.fill('nonzero');
      sh.globalAlpha = 1;
    }
    const x = target?.x ?? this.scratch[1];
    if (target) x.setTransform(target.k, 0, 0, target.k, (target.mm / 2) * target.k, (target.mm / 2) * target.k);
    else if (tilt) x.setTransform(this.scene.view.k, 0, 0, this.scene.view.k, this.scene.view.ox, this.scene.view.oy);
    else this.put(x, 1, at, turn, z, false);
    const pattern = x.createPattern(q.front, 'no-repeat')!;
    const e = 0.7 / (target?.k ?? this.scene.view.k);
    for (const { t, a, b, c, n, back, in: inside } of tris) {
      const [fa, fb, fc] = [m.flat[t[0]], m.flat[t[1]], m.flat[t[2]]];
      const det = (fb[0] - fa[0]) * (fc[1] - fa[1]) - (fc[0] - fa[0]) * (fb[1] - fa[1]);
      if (Math.abs(det) < 1e-6) continue;
      // flat mm -> now
      const a11 = ((b[0] - a[0]) * (fc[1] - fa[1]) - (c[0] - a[0]) * (fb[1] - fa[1])) / det;
      const a12 = ((c[0] - a[0]) * (fb[0] - fa[0]) - (b[0] - a[0]) * (fc[0] - fa[0])) / det;
      const a21 = ((b[1] - a[1]) * (fc[1] - fa[1]) - (c[1] - a[1]) * (fb[1] - fa[1])) / det;
      const a22 = ((c[1] - a[1]) * (fb[0] - fa[0]) - (b[1] - a[1]) * (fc[0] - fa[0])) / det;
      const tx = a[0] - a11 * fa[0] - a12 * fa[1], ty = a[1] - a21 * fa[0] - a22 * fa[1];
      const gx = (a[0] + b[0] + c[0]) / 3, gy = (a[1] + b[1] + c[1]) / 3;
      const grow = ([px, py]: readonly number[]): Pt => {
        const d = Math.hypot(px - gx, py - gy) || 1;
        return [px + ((px - gx) / d) * e, py + ((py - gy) / d) * e];
      };
      const [p0, p1, p2] = [grow(a), grow(b), grow(c)];
      x.beginPath();
      x.moveTo(p0[0], p0[1]);
      x.lineTo(p1[0], p1[1]);
      x.lineTo(p2[0], p2[1]);
      x.closePath();
      if (solid > 0 && inside > 1) {
        // a ball shows both sides of the paper, and no holes
        x.globalAlpha = solid;
        x.fillStyle = back ? reverse : paper.coreColor;
        x.fill();
      }
      x.globalAlpha = back && !paper.dyedThrough ? 0.12 + 0.88 * (1 - solid) : 1;
      const iq = 1 / q.k;
      pattern.setTransform(new DOMMatrix([a11 * iq, a21 * iq, a12 * iq, a22 * iq, tx - (a11 * q.wMm) / 2 - (a12 * q.hMm) / 2, ty - (a21 * q.wMm) / 2 - (a22 * q.hMm) / 2]));
      x.fillStyle = pattern;
      x.fill();
      const rel = lerp(1, this.lit(n[0] * cs - n[1] * sn, n[0] * sn + n[1] * cs, n[2]), clamp01(k * 3));
      if (inside > 0 && Painter.tone(x, rel)) {
        x.globalCompositeOperation = 'source-atop';
        x.fill();
        x.globalCompositeOperation = 'source-over';
      }
      x.globalAlpha = 1;
    }
  }

  private ball(pics: Pictures, i: number, at: Pt, turn: number, z: number): void {
    const part = pics.plan.parts[i];
    if (this.scene.tilt) return this.mesh(pics.plan, part, pics.part(i), 1, at, turn, z);
    const b = pics.ball(i, () => {
      const mm = part.mesh!.ballMm + 2;
      const k = Math.min(this.scene.view.k, 500 / mm);
      const [canvas, x] = newCanvas(mm * k, mm * k);
      this.mesh(pics.plan, part, pics.part(i), 1, [0, 0], 0, 0, { x, k, mm });
      return { canvas, k, mm };
    });
    this.flat({ front: b.canvas, k: b.k, wMm: b.mm, hMm: b.mm }, at, turn, z);
  }

  // ---- one leaving piece ---------------------------------------------------------------------------------------------------

  /**
   * The piece `t` ms into its delete. `stepMs`: how long one pose is held (stop-motion at low skill): only the shape steps,
   * travel and fades never do. `covers`: outlines still lying on top of it.
   */
  piece(pics: Pictures, t: number, stepMs: number, covers: Path2D | null, alpha = 1): void {
    const p = pics.plan;
    if (t <= 0) {
      if (!covers) return this.still(pics.sprite, alpha);
      this.open(p, p.diagMm, p.centre, 0);
      this.still(pics.sprite, 1, this.scratch[1]);
      this.close(alpha, { path: covers, k: 1 });
      return;
    }
    const { removeMs, totalMs } = p.time;
    if (p.outcome.removal === 'wipe') return this.wipe(pics, clamp01(t / totalMs), alpha);
    // (with a corner left behind the piece is away before the second pull)
    const main = totalMs - (p.time.pullMs ?? 0);
    const v = clamp01((t - removeMs) / (main - removeMs));
    const td = posedTime(t, stepMs, t >= removeMs ? main : removeMs);
    const vd = clamp01((td - removeMs) / (main - removeMs));
    const cover = covers ? { path: covers, k: under(v) } : null;
    // paper does not fade: it lies on the desk until the desk's own scrap takes its place, in one frame (stage.ts). Only
    // what a hand carries away, with nowhere to put it down, goes out of sight
    const a = alpha * (inHand(p) ? 1 - smooth((v - 0.1) / 0.9) : 1);

    if (p.outcome.removal === 'rip') {
      if (p.outcome.parts > 1 && p.parts.length > 1) return this.halves(pics, t, td, alpha, covers);
      if (p.scrap) {
        const front = this.tearFront(pics, td);
        this.leftover(pics, t, alpha, covers, front);
        if (front !== null) this.intact(pics, front, alpha, covers);
      }
    }
    if (p.outcome.disposal === 'tear-up') {
      const f = clamp01((p.tear!.toMs - removeMs) / (totalMs - removeMs));
      if (t < p.tear!.toMs) {
        const flatten = 1 - smooth(vd / (f * 0.35));
        this.open(p, p.diagMm, p.centre, 14);
        if (flatten > 0.02) this.whole(pics, td, 0, 0, flatten);
        else this.tearing(pics, crackAt(p.tear!.crack, td - p.tear!.fromMs), LIFT_MM);
        this.close(alpha, cover);
      } else this.parts(pics, (v - f) / (1 - f), (vd - f) / (1 - f), a, cover, LIFT_MM);
      return;
    }
    if (p.outcome.disposal === 'crumple' || p.outcome.disposal === 'wad') {
      if (v < 0.1) {
        this.open(p, p.diagMm, p.centre, 14);
        this.whole(pics, td, 0, 0, 1 - smooth(vd / 0.1));
        this.close(alpha, cover);
      } else this.parts(pics, (v - 0.1) / 0.9, clamp01((vd - 0.1) / 0.9), a, cover, LIFT_MM);
      return;
    }
    const go = p.outcome.disposal === 'flick' ? 1 - (1 - v) * (1 - v) : p.outcome.disposal === 'fold' ? smooth((v - 0.3) / 0.7) : smooth(v);
    const at = this.restPoint(p, p.parts[0], go);
    this.open(p, p.diagMm, at, 40);
    this.whole(pics, td, v, go, 1);
    this.close(a, cover);
  }

  private restPoint(p: PiecePlan, part: PartPlan, go: number): Pt {
    if (inHand(p)) return part.centre;
    return [lerp(part.centre[0], part.rest.at[0], go), lerp(part.centre[1], part.rest.at[1], go)];
  }

  /** How far the sheet is off the card at `td`: a tearing one moves with its crack, in jumps and waits (DOC-158). */
  private offShare(p: PiecePlan, td: number, ms: number): number {
    const u = clamp01(td / ms);
    if (p.outcome.removal !== 'rip' || !p.tear) return u;
    // (the lift leads and the crack only catches it: one movement, not a line and then a piece that goes)
    return clamp01(lerp(u, crackAt(p.tear.crack, td) / p.tear.lengthMm, 0.2));
  }

  /**
   * A tear runs with the peel: up to where the lift has got (mm along the pulled bar, whole strips) the paper is in the
   * air and torn; from there on it still lies whole on the card. null once the first part is free.
   */
  private tearFront(pics: Pictures, td: number): number | null {
    const p = pics.plan;
    if (p.outcome.removal !== 'rip' || !p.tear || td >= p.time.removeMs || p.outcome.disposal === 'tear-up') return null;
    const b = pics.bar('pull');
    const ds = b.L / stripsFor(b.L);
    return Math.floor(Math.min(b.L, removalAngles(p, b.L, this.offShare(p, td, p.time.removeMs)).anchor) / ds + 1e-6) * ds;
  }

  /** Narrows the scratch to what is on one side of the lift: still on the card (`beyond`) or already off it. */
  private clipAt(pics: Pictures, front: number, beyond: boolean): void {
    const b = pics.bar('pull');
    const x = this.scratch[1];
    const view = this.near(pics.plan.centre);
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    const far = 20_000, to = beyond ? far : -far;
    const at = (d: number, e: number): Pt => [b.o[0] + c * d - s * e, b.o[1] + s * d + c * e];
    // (the two sides overlap by a device px or so: meeting edge to edge they would leave a hair of card showing)
    front += (beyond ? -1.5 : 1.5) / view.k;
    x.setTransform(view.k, 0, 0, view.k, view.ox, view.oy);
    x.beginPath();
    [at(front, -far), at(to, -far), at(to, far), at(front, far)].forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
    x.clip();
  }

  /** The paper the lift has not reached: whole, no crack in it. */
  private intact(pics: Pictures, front: number, alpha: number, covers: Path2D | null): void {
    const p = pics.plan;
    const x = this.scratch[1];
    this.open(p, p.diagMm, p.centre, 0);
    x.save();
    this.clipAt(pics, front, true);
    this.still(pics.sprite, 1, x);
    x.restore();
    this.close(alpha, covers ? { path: covers, k: 1 } : null);
  }

  /**
   * The sheet in one piece: coming off (v = 0) and then on its way (`go` = share of the way). `bent` scales its bend.
   * A piece torn in half: each half in turn (`half`), with its own progress off the card (`u`).
   */
  private whole(pics: Pictures, td: number, v: number, go: number, bent: number, half?: { i: 0 | 1; u: number }): void {
    const p = pics.plan;
    const b = pics.bar(half?.i ? 'second' : 'pull');
    const { removeMs } = p.time;
    const u = half ? half.u : this.offShare(p, td, removeMs);
    const N = stripsFor(b.L);
    const r = removalAngles(p, b.L, u);
    if (u < 1) {
      // (what the lift has not reached is drawn whole by `intact`, never torn)
      const front = half?.i ? null : this.tearFront(pics, td);
      this.bar(b, { strips: poseFromAngles(r.angles, b.L, r.anchor), o: b.o, angle: b.angle, z: r.z }, front === null ? undefined : (s) => (s.s0 < front - 1e-6 ? { v: 0, z: 0 } : null));
      return;
    }
    const o = p.outcome;
    const end = poseFromAngles(r.angles, b.L, b.L);
    const endMid = mid(end);
    let angles = r.angles.map((a) => a * bent * (1 - smooth(v * 2.4)));
    const hangs = Math.sin(Math.PI * clamp01(v)) * (p.outcome.disposal === 'hand' ? 0.4 : 1);
    if (hangs > 0 && o.removal !== 'lift') angles = addAngles(angles, droopAngles(N, droopShare(p.paper.id, b.L) * hangs));
    let z = lerp(Math.max(r.z, endMid.z), 0, smooth(v)) * bent + LIFT_MM * (1 - bent);
    if (o.disposal === 'aside') z += 14 * Math.sin(Math.PI * v);
    if (o.disposal === 'flick') z += 45 * Math.sin(Math.PI * v);
    if (inHand(p)) z += 70 * smooth(v);
    if (o.disposal === 'fold') {
      // the far half swings under, sticky side in, is pressed shut and opens a little again
      const shut = smooth(v / 0.32);
      const open = p.kind === 'sticker' ? foldAngleDeg((v - 0.4) * (p.time.totalMs - removeMs), foldRestDeg(0.75)) * 0.6 : 0;
      for (let i = N / 2; i < N; i++) angles[i] -= shut * (Math.PI - (open * Math.PI) / 180);
      z += 8 + 30 * Math.sin(Math.PI * smooth((v - 0.3) / 0.7));
    }
    const strips = poseFromAngles(angles, b.L, 0);
    const low = Math.min(...strips.map((s) => Math.min(s.z0, s.z1)));
    for (const s of strips) { s.z0 -= low; s.z1 -= low; }
    const m = mid(strips);
    const part = p.parts[half?.i ?? 0];
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    // the middle of the sheet as it left the card, then along the way to its rest
    const from: Pt = [b.o[0] + c * endMid.x, b.o[1] + s * endMid.x];
    const flatMid: Pt = [b.o[0] + (c * b.L) / 2, b.o[1] + (s * b.L) / 2];
    const k = inHand(p) ? 0 : go;
    const settle = Math.max(1 - bent, k);
    // it turns about the piece's own middle (not the bar's), so that it ends exactly where the desk's scrap lies
    const a = part.rest.turn * k;
    const dx = flatMid[0] - part.centre[0], dy = flatMid[1] - part.centre[1];
    const swing: Pt = [dx * Math.cos(a) - dy * Math.sin(a) - dx, dx * Math.sin(a) + dy * Math.cos(a) - dy];
    const at: Pt = [lerp(from[0], flatMid[0], settle) + (part.rest.at[0] - part.centre[0]) * k + swing[0], lerp(from[1], flatMid[1], settle) + (part.rest.at[1] - part.centre[1]) * k + swing[1]];
    const turn = b.angle + a;
    this.bar(b, { strips, o: [at[0] - Math.cos(turn) * m.x, at[1] - Math.sin(turn) * m.x], angle: turn, z });
  }

  /** Two lips parting behind the crack tip: tearing up in the hand. */
  private tearing(pics: Pictures, tip: number, z: number): void {
    const p = pics.plan;
    const whole = pics.bar('whole'), left = pics.bar('left'), right = pics.bar('right');
    const spread = clamp(p.diagMm * 0.12, 2, 9);
    // where the tear enters and leaves the piece along the bar
    const c = Math.cos(whole.angle), n = Math.sin(whole.angle);
    const along = p.tear!.path.filter(([x, y]) => inRings(p.rings, x, y)).map(([x, y]) => (x - whole.o[0]) * c + (y - whole.o[1]) * n);
    const [first, last] = along.length ? [Math.min(...along), Math.max(...along)] : [0, whole.L];
    const share = clamp01(tip / p.tear!.lengthMm);
    const at = tip <= 0 ? -1 : share >= 1 ? whole.L + 1 : lerp(first, last, share);
    const strips = poseFromAngles(new Array<number>(2 * stripsFor(whole.L)).fill(0), whole.L, 0);
    const pose = { strips, o: whole.o, angle: whole.angle, z };
    this.bar(left, pose, (s) => (s.s0 < at ? { v: -gapAt(at - s.s0, spread, whole.L) / 2, z: gapAt(at - s.s0, 2, whole.L) } : null));
    this.bar(whole, pose, (s) => (s.s0 >= at ? { v: 0, z: 0 } : null));
    this.bar(right, pose, (s) => (s.s0 < at ? { v: gapAt(at - s.s0, spread, whole.L) * 0.5, z: gapAt(at - s.s0, 8, whole.L) } : null));
  }

  /**
   * In half: the first part peels away while the tear runs, then a second quick peel takes the part that was left, and it
   * goes to lie beside the first.
   */
  private halves(pics: Pictures, t: number, td: number, alpha: number, covers: Path2D | null): void {
    const p = pics.plan;
    const { removeMs, totalMs } = p.time;
    const from2 = removeMs + 0.08 * totalMs, peel2 = 0.2 * totalMs;
    const one = (i: 0 | 1, u: number, v: number): void => {
      const go = smooth(v);
      this.open(p, p.diagMm, this.restPoint(p, p.parts[i], go), 40);
      this.whole(pics, td, v, go, 1, { i, u });
      this.close(alpha, covers ? { path: covers, k: under(v) } : null);
    };
    // (the part that is left lies underneath while the first one is lifted over it; it shows only as far as the lift is)
    const front = this.tearFront(pics, td);
    if (front === null) one(1, clamp01((td - from2) / peel2), clamp01((t - from2 - peel2) / (totalMs - from2 - peel2)));
    else {
      const x = this.scratch[1];
      this.open(p, p.diagMm, p.centre, 0);
      x.save();
      this.clipAt(pics, front, false);
      this.flat(pics.part(1), p.parts[1].centre, 0, 0);
      x.restore();
      this.close(alpha, covers ? { path: covers, k: 1 } : null);
      this.intact(pics, front, alpha, covers);
    }
    one(0, this.offShare(p, td, removeMs), clamp01((t - removeMs) / (0.3 * totalMs)));
  }

  /** The corner that stayed behind: it lies there while its piece leaves, then a second short pull takes it. */
  private leftover(pics: Pictures, t: number, alpha: number, covers: Path2D | null, front: number | null): void {
    const p = pics.plan;
    const q = p.scrap!;
    const { totalMs, pullMs = 0 } = p.time;
    const from = totalMs - pullMs;
    const v = clamp01((t - from) / pullMs);
    // a tug where it lies (it gives a little), then off the way the hand pulls
    const tug = smooth(v / 0.35), go = smooth((v - 0.35) / 0.65);
    // (it is swept in under its own piece, which already lies there: the desk has no scrap of it to hand over to)
    const to = p.parts[0].rest.at;
    const off = 3 * tug;
    const at: Pt = [lerp(q.centre[0] + Math.cos(p.pull) * off, to[0], go), lerp(q.centre[1] + Math.sin(p.pull) * off, to[1], go)];
    const z = 2 * tug * (1 - go) + 6 * Math.sin(Math.PI * go);
    this.open(p, p.diagMm, at, z);
    this.scratch[1].save();
    if (front !== null) this.clipAt(pics, front, false);
    this.flat(pics.scrap(), at, 0.25 * tug + 0.5 * go, z);
    this.scratch[1].restore();
    this.close(alpha, covers ? { path: covers, k: under(v) } : null);
  }

  /** The parts of a torn piece, or a sheet being squeezed: `v` 0..1 from now to rest. */
  private parts(pics: Pictures, v0: number, vd0: number, alpha: number, cover: { path: Path2D; k: number } | null, from: number): void {
    const p = pics.plan;
    const v = clamp01(v0), vd = clamp01(vd0);
    const balls = p.parts.some((q) => q.mesh);
    const spread = p.tear ? clamp(p.diagMm * 0.12, 2, 9) * 0.45 : 0;
    p.parts.forEach((part, i) => {
      const squeeze = balls ? clamp01(vd / 0.52) : 0;
      const go = balls ? smooth((v - 0.42) / 0.58) : p.outcome.disposal === 'flick' ? 1 - (1 - v) * (1 - v) : smooth(v);
      // parts drift apart at once, before they are thrown
      const d = Math.hypot(part.centre[0] - p.centre[0], part.centre[1] - p.centre[1]) || 1;
      const push = p.parts.length > 1 ? spread * (1 - go) * (1 + v) : 0;
      const at: Pt = [
        lerp(part.centre[0], part.rest.at[0], go) + ((part.centre[0] - p.centre[0]) / d) * push,
        lerp(part.centre[1], part.rest.at[1], go) + ((part.centre[1] - p.centre[1]) / d) * push,
      ];
      const turn = part.rest.turn * go;
      const arc = balls ? 60 : p.outcome.disposal === 'flick' ? 45 : p.outcome.disposal === 'tear-up' ? 26 : 12;
      const z = lerp(Math.max(from, 5), 0, go) + arc * Math.sin(Math.PI * go) + (balls ? 6 * Math.sin(Math.PI * squeeze) : 0);
      this.open(p, Math.max(part.radiusMm, balls && squeeze < 1 ? p.diagMm * 0.6 : 0) + 4, at, z);
      if (part.mesh && squeeze >= 1) this.ball(pics, i, at, turn, z + part.mesh.ballMm / 2);
      else if (part.mesh) this.mesh(p, part, pics.part(i), squeeze, at, turn, z);
      else this.flat(pics.part(i), at, turn, z);
      this.close(alpha, cover);
    });
  }

  /** A glue stroke is wiped off: a cloth passes over it and leaves a last thin smear. */
  private wipe(pics: Pictures, u: number, alpha: number): void {
    const p = pics.plan;
    const b = ringBounds(p.rings);
    const view = this.near(p.centre);
    const [s, x] = this.scratch;
    this.open(p, p.diagMm, p.centre, 0);
    x.setTransform(view.k, 0, 0, view.k, view.ox, view.oy);
    x.drawImage(pics.sprite.canvas, pics.sprite.x, pics.sprite.y, pics.sprite.canvas.width / pics.sprite.k, pics.sprite.canvas.height / pics.sprite.k);
    const c = Math.cos(p.pull), n = Math.sin(p.pull);
    const reach = p.diagMm / 2 + 3;
    const at = lerp(-reach, reach + 14, u);
    const [cx, cy] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const g = x.createLinearGradient(cx + c * (at - 14), cy + n * (at - 14), cx + c * at, cy + n * at);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,1)');
    x.globalCompositeOperation = 'destination-in';
    x.fillStyle = g;
    x.fillRect(b.x0 - 20, b.y0 - 20, b.x1 - b.x0 + 40, b.y1 - b.y0 + 40);
    x.globalCompositeOperation = 'source-over';
    void s;
    this.close(alpha, null);
  }
}
