/**
 * Draws a craft box thing on its way off (fx/pickMotion.ts): a button or a googly eye is tugged off and leaves the blob of
 * glue it sat in, yarn is pulled off along its line, cotton comes off in one tuft and leaves a few fibres. Canvas 2D, worked
 * out from the time alone, so undo plays it backwards.
 */
import { craftSpec, eyePair, craftSkill } from '../../craftbox/model';
import { buildSprite } from '../../craftbox/sprites';
import type { CraftLayer, Project } from '../../model/types';
import { hashSeed, mulberry32 } from '../../util/random';
import { AWAY_MS, pickMs, pickPose } from '../pickMotion';
import { ringBounds } from '../rip';
import { clamp01, lerp, smooth, type Pt } from '../types';
import type { Scene } from './paint';
import { spriteOf, type Sprite, type View } from './sprites';

export { pickMs };
/** By the real clock a pick is over by then. */
export const PICK_CAP_MS = 950;

export interface CraftPlay {
  layer: CraftLayer;
  holds: number;
  seed: number;
  /** Its outlines on the card, mm, and its picture. */
  rings: Pt[][];
  sprite: Sprite;
  /** Yarn: its line, card mm. */
  line: { points: Pt[]; widthMm: number } | null;
  card: { wMm: number; hMm: number };
  /** Outlines no glue blob belongs under (a fallen eye's glue spot is on the card already). */
  dry: number;
}

/** Which outline never had glue under it: the second eye of a pair, if it fell off before the glue held. -1: none. */
export const dryRing = (project: Project, layer: CraftLayer): number => (layer.craft === 'eyes' && eyePair(layer.sizeMm, craftSkill(project, layer), layer.seed >>> 0)[1].fell ? 1 : -1);

/**
 * Cotton wool cut out of the last frame by its own coverage: its outline is only a circle or a band, and would take a
 * disc of the card along with it.
 */
export function tuftSprite(project: Project, layer: CraftLayer, shot: Parameters<typeof spriteOf>[0], view: View): Sprite {
  const pxMm = project.canvas.dpi / 25.4;
  const ppm = Math.min(view.k, 12); // (screen px per mm; a tuft needs no finer)
  const s = buildSprite(craftSpec(project, layer, ppm / pxMm), ppm);
  const mask = new OffscreenCanvas(s.w, s.h);
  const img = new ImageData(s.w, s.h);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = Math.min(255, s.alb[i] * 1.25);
  mask.getContext('2d')!.putImageData(img, 0, 0);
  const t = layer.transform;
  const c = Math.cos(t.rotation), n = Math.sin(t.rotation), fx = t.flipX ? -t.scale : t.scale;
  const at = (x: number, y: number): Pt => {
    const u = (x / ppm) * fx, v = (y / ppm) * t.scale;
    return [t.x / pxMm + u * c - v * n, t.y / pxMm + u * n + v * c];
  };
  const box: Pt[] = [at(s.x0, s.y0), at(s.x0 + s.w, s.y0), at(s.x0 + s.w, s.y0 + s.h), at(s.x0, s.y0 + s.h)];
  const out = spriteOf(shot, view, [box], null, null);
  const x = out.canvas.getContext('2d') as Ctx;
  x.globalCompositeOperation = 'destination-in';
  x.setTransform(out.k, 0, 0, out.k, -out.x * out.k, -out.y * out.k);
  x.translate(t.x / pxMm, t.y / pxMm);
  x.rotate(t.rotation);
  x.scale(fx / ppm, t.scale / ppm);
  x.drawImage(mask, s.x0, s.y0);
  x.globalCompositeOperation = 'source-over';
  return out;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The way off: towards the nearer side of the card, a little downwards, and far enough to be out of the window. */
function exit(play: CraftPlay, view: View, width: number): { dx: number; dy: number } {
  const b = ringBounds(play.rings);
  const left = (b.x0 + b.x1) / 2 < play.card.wMm / 2;
  const dx = left ? -view.ox / view.k - b.x1 - 20 : (width - view.ox) / view.k - b.x0 + 20;
  return { dx, dy: Math.abs(dx) * 0.22 };
}

function shadow(c: Ctx, scene: Scene, lift: number): void {
  const k = scene.view.k;
  c.shadowColor = 'rgba(20, 13, 8, 0.32)';
  c.shadowBlur = (1 + 0.35 * lift) * k;
  c.shadowOffsetX = -scene.light[0] * (0.4 + lift) * k;
  c.shadowOffsetY = -scene.light[1] * (0.4 + lift) * k;
}

/** The blob of glue a thing sat in: flat, milky, with one glint. */
function blob(c: Ctx, at: Pt, r: number, seed: number, alpha: number): void {
  const rnd = mulberry32(seed);
  const phase = rnd() * 7;
  c.globalAlpha = alpha;
  c.beginPath();
  for (let i = 0; i <= 24; i++) {
    const t = (i / 24) * 2 * Math.PI, d = r * (1 + 0.16 * Math.sin(3 * t + phase) + 0.08 * Math.sin(5 * t + 2 * phase));
    c.lineTo(at[0] + Math.cos(t) * d, at[1] + Math.sin(t) * d);
  }
  c.fillStyle = 'rgba(236, 233, 218, 0.78)';
  c.fill();
  c.lineWidth = r * 0.08;
  c.strokeStyle = 'rgba(120, 110, 90, 0.28)';
  c.stroke();
  c.beginPath();
  c.ellipse(at[0] - r * 0.3, at[1] - r * 0.35, r * 0.28, r * 0.13, -0.7, 0, 2 * Math.PI);
  c.fillStyle = 'rgba(255, 255, 255, 0.85)';
  c.fill();
  c.globalAlpha = 1;
}

/** A few fibres that stayed stuck. */
function fibres(c: Ctx, play: CraftPlay, alpha: number): void {
  const b = ringBounds(play.rings);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, r = Math.min(b.x1 - b.x0, b.y1 - b.y0) / 2;
  const rnd = mulberry32(hashSeed(play.seed, 'fibres'));
  c.globalAlpha = alpha;
  c.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const t = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * r * 0.7, x = cx + Math.cos(t) * d, y = cy + Math.sin(t) * d;
    const a = rnd() * 2 * Math.PI, len = r * (0.18 + 0.3 * rnd());
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + Math.cos(a + 1) * len * 0.6, y + Math.sin(a + 1) * len * 0.6, x + Math.cos(a) * len, y + Math.sin(a) * len);
    // (a grey hair under a white one, so that it shows on white card too)
    for (const [style, w] of [['rgba(130, 125, 115, 0.45)', 0.42], ['#fbfaf6', 0.22]] as const) {
      c.strokeStyle = style;
      c.lineWidth = w;
      c.stroke();
    }
  }
  c.globalAlpha = 1;
}

/** The point `share` of the way along a line, and what is beyond it. */
function cut(points: readonly Pt[], share: number): { at: Pt; rest: Pt[] } {
  const lengths = points.map((p, i) => (i ? Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) : 0));
  let left = clamp01(share) * lengths.reduce((s, l) => s + l, 0);
  for (let i = 1; i < points.length; i++) {
    if (left <= lengths[i]) {
      const a = points[i - 1], b = points[i], k = left / (lengths[i] || 1);
      const at: Pt = [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
      return { at, rest: [at, ...points.slice(i)] };
    }
    left -= lengths[i];
  }
  const last = points[points.length - 1];
  return { at: last, rest: [last] };
}

const lengthOf = (points: readonly Pt[]): number => points.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) : 0), 0);

/** Yarn on its way off: what still lies there, where it lets go, and its loose end in the hand. */
function yarnAt(play: CraftPlay, view: View, width: number, t: number) {
  const line = play.line!;
  const off = exit(play, view, width);
  // taken by the end that is nearer the way out
  const points = (line.points[0][0] < line.points[line.points.length - 1][0]) === off.dx < 0 ? line.points : [...line.points].reverse();
  const pose = pickPose(t, play.holds);
  const { at: peel, rest } = cut(points, pose.pulled);
  // the loose end: a strand from where it still sticks to the hand, then all of it goes
  const loose = pose.pulled * lengthOf(points);
  const way = Math.sign(off.dx);
  const go = clamp01((t - (pickMs(play.holds) - AWAY_MS * 0.4)) / (AWAY_MS * 0.4)) ** 2;
  const from: Pt = [peel[0] + off.dx * go, peel[1] + off.dy * go];
  const hand: Pt = [from[0] + way * loose * 0.8, from[1] - Math.min(14, loose * 0.35) + off.dy * go * 0.3];
  return { points, pose, rest, loose, from, hand };
}

/** Where a hand has a thing that is picked off: the end of the yarn, or else the middle of the thing, card mm. */
export function pickHeld(play: CraftPlay, view: View, width: number, t: number): { at: Pt; lift: number } {
  const pose = pickPose(t, play.holds);
  if (play.line) return { at: yarnAt(play, view, width, Math.max(0, t)).hand, lift: 2 + pose.lift };
  const b = ringBounds(play.rings), off = exit(play, view, width);
  return { at: [(b.x0 + b.x1) / 2 + off.dx * pose.away, (b.y0 + b.y1) / 2 + off.dy * pose.away - pose.lift * 0.35], lift: pose.lift };
}

function yarn(c: Ctx, scene: Scene, play: CraftPlay, t: number, width: number): void {
  const { view } = scene;
  const line = play.line!;
  const { points, pose, rest, loose, from, hand } = yarnAt(play, view, width, t);
  const mm = (): void => c.setTransform(view.k, 0, 0, view.k, view.ox, view.oy);
  c.save();
  mm();
  // glue dabs where it has let go
  if (play.holds > 0 && pose.left > 0) {
    for (let i = 0; i < 5; i++) {
      const s = (i + 0.5) / 5;
      if (s < pose.pulled) blob(c, cut(points, s).at, line.widthMm * 0.45, hashSeed(play.seed, i), pose.left);
    }
  }
  // what still lies there is the card's own picture, narrowed to the line
  if (rest.length > 1) {
    const r = line.widthMm;
    const band = new Path2D();
    for (let i = 1; i < rest.length; i++) {
      const a = rest[i - 1], b = rest[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (r / 3)));
      for (let j = i === 1 ? 0 : 1; j <= n; j++) {
        const x = lerp(a[0], b[0], j / n), y = lerp(a[1], b[1], j / n);
        band.moveTo(x + r, y);
        band.arc(x, y, r, 0, 2 * Math.PI);
      }
    }
    c.save();
    c.clip(band);
    c.drawImage(play.sprite.canvas, play.sprite.x, play.sprite.y, play.sprite.canvas.width / play.sprite.k, play.sprite.canvas.height / play.sprite.k);
    c.restore();
  }
  if (loose > 0.5) {
    shadow(c, scene, 2 + pose.lift);
    c.lineCap = 'round';
    c.strokeStyle = play.layer.color;
    c.lineWidth = line.widthMm * 0.75;
    c.beginPath();
    c.moveTo(from[0], from[1]);
    c.quadraticCurveTo((from[0] + hand[0]) / 2, Math.max(from[1], hand[1]) + loose * 0.12, hand[0], hand[1]);
    c.stroke();
  }
  c.restore();
}

export function drawPick(c: Ctx, scene: Scene, play: CraftPlay, t: number, alpha: number): void {
  const { view } = scene;
  const width = c.canvas.width;
  const s = play.sprite;
  if (t <= 0) {
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = alpha;
    c.drawImage(s.canvas, Math.round(s.x * view.k + view.ox), Math.round(s.y * view.k + view.oy), (s.canvas.width * view.k) / s.k, (s.canvas.height * view.k) / s.k);
    c.restore();
    return;
  }
  if (play.line) return yarn(c, scene, play, t, width);
  const pose = pickPose(t, play.holds);
  const mm = (): void => c.setTransform(view.k, 0, 0, view.k, view.ox, view.oy);
  c.save();
  mm();
  if (pose.left > 0) {
    if (play.layer.craft === 'cotton') fibres(c, play, pose.left);
    else if (play.holds > 0) {
      // one blob under each button or eye
      play.rings.forEach((ring, i) => {
        if (i === play.dry) return;
        const b = ringBounds([ring]);
        blob(c, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], Math.min(b.x1 - b.x0, b.y1 - b.y0) * 0.32, hashSeed(play.seed, i), pose.left);
      });
    }
  }
  const off = exit(play, view, width);
  if (pose.away < 1) {
    const b = ringBounds(play.rings);
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const way = Math.sign(off.dx);
    // (tilted, the way off ends on the table in full view)
    if (scene.tilt) c.globalAlpha = 1 - smooth((pose.away - 0.55) / 0.45);
    shadow(c, scene, pose.lift);
    c.translate(cx + off.dx * pose.away, cy + off.dy * pose.away - pose.lift * 0.35);
    // the tug: the far edge holds, the near one comes first
    c.rotate(way * (pose.free ? 0.1 + 0.5 * pose.away : 0.06 * (pose.stretch / 0.07)));
    const grow = 1 + pose.lift / 140;
    c.scale(grow * (1 + pose.stretch), grow * (1 - pose.stretch * 0.5));
    c.translate(-cx, -cy);
    c.drawImage(s.canvas, s.x, s.y, s.canvas.width / s.k, s.canvas.height / s.k);
  }
  c.restore();
}
