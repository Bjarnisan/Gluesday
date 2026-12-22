/**
 * Draws new pieces coming down, and the shadow of a carried one, on a canvas of its own over the card. The engine's picture
 * already has the piece on its spot: while one comes down, a patch of the frame from before hides it. Nothing here edits
 * the project, takes a click or lasts past the next edit.
 */
import { glueZigzag, liftShadow, liftView, lineUpTo } from '../../motion/handMotion';
import type { ID, Layer, Project } from '../../model/types';
import { resolveLook } from '../../model/look';
import { arrivePose, arriveStarts, dropPose, stickPose, type How, carryLift, GLUE_MS, IN_AIR, mannerOf, SETTLE_MS, settlePose, type Manner } from '../arriveMotion';
import { ringBounds } from '../rip';
import { clamp01, smooth, type Pt } from '../types';
import { patchOf, ringsPath, spriteOf, takeShot, type Canvas, type Sprite, type View } from './sprites';
import type { StageHost } from './stage';
import { drawNeedle, sewMs } from './needle';

const WAIT_MS = 600;
/** The picture from before gives way at the end, so the piece's own shadow does not pop in. */
const FADE_MS = 90;
const MM_IN = 25.4;

interface Piece {
  sprite: Sprite;
  cover: Sprite | null;
  rings: Pt[][];
  startMs: number;
  glue: boolean;
  tape: number | null; // the turn of a strip that is rolled down
  how: How;
  line: { points: Pt[]; widthMm: number; thread?: string } | null;
  ms: number;
}

/** Pen ink is not a thing that is put down (ink on a piece comes and goes with that piece's own picture). */
const isInk = (l: Layer): boolean => l.kind === 'text' && !!l.written;

const howOf = (l: Layer, line: boolean): How => (l.kind === 'craft' ? (l.craft === 'thread' && line ? 'sew' : line ? 'lay' : 'drop') : (l.kind === 'image' || l.kind === 'text' || l.kind === 'shape') && l.sticker ? 'stick' : 'hand');

/** The first `share` of a line as a band: what of a thread is down already. */
function laid(line: { points: Pt[]; widthMm: number }, share: number): Path2D {
  const r = line.widthMm / 2;
  const lengths = line.points.map((p, i) => (i ? Math.hypot(p[0] - line.points[i - 1][0], p[1] - line.points[i - 1][1]) : 0));
  let left = share * lengths.reduce((s, l) => s + l, 0);
  const path = new Path2D();
  const dot = (x: number, y: number): void => {
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, 2 * Math.PI);
  };
  dot(line.points[0][0], line.points[0][1]);
  for (let i = 1; i < line.points.length && left > 0; i++) {
    const a = line.points[i - 1], b = line.points[i], k = Math.min(1, left / (lengths[i] || 1));
    const n = Math.ceil((lengths[i] * k) / Math.max(0.2, r / 2));
    for (let j = 1; j <= n; j++) dot(a[0] + ((b[0] - a[0]) * k * j) / n, a[1] + ((b[1] - a[1]) * k * j) / n);
    left -= lengths[i];
  }
  return path;
}
interface Arrival {
  ids: ID[];
  project: Project;
  before: Canvas;
  view: View;
  manner: Manner;
  bornAt: number;
  pieces: Piece[] | null;
  /** The pieces were there already: they are only being sewn on. */
  sewing?: boolean;
  t0: number;
  totalMs: number;
}
interface Carry {
  ids: ID[];
  t0: number;
  stuck: boolean;
  /** Let go: when, and from how high. */
  down: { at: number; lift: number } | null;
}

export class Arrivals {
  private arrival: Arrival | null = null;
  private carried: Carry | null = null;
  private raf = 0;
  private unlisten: (() => void) | null = null;

  constructor(private readonly canvas: Canvas, private readonly host: StageHost) {}

  private view(dpi: number): View {
    const v = this.host.view();
    return { k: (v.zoom * v.dpr * dpi) / MM_IN, ox: v.panX * v.dpr, oy: v.panY * v.dpr };
  }

  /** Called at once after the edit, while the engine's picture is still the one from before. */
  arrive(project: Project, ids: ID[], skill: number): void {
    this.finish();
    const src = this.host.source();
    if (!src || src.width <= 1) return;
    this.arrival = { ids, project, before: takeShot(src), view: this.view(project.canvas.dpi), manner: mannerOf(skill), bornAt: this.host.now(), pieces: null, t0: 0, totalMs: 0 };
    this.start();
  }

  /** Pieces that lay there have just been sewn on: the needle goes round them. */
  sew(project: Project, ids: ID[], skill: number): void {
    this.arrive(project, ids, skill);
    if (this.arrival) this.arrival.sewing = true;
  }

  /** A press anywhere ends the sewing at once (it takes longer than the other animations). */
  skipSewing(): void {
    if (this.arrival?.pieces?.some((p) => p.how === 'sew')) {
      this.arrival = null;
      this.draw();
    }
  }

  grab(project: Project, ids: ID[], stuck: boolean): void {
    this.finish();
    if (!project || !ids.length) return;
    this.carried = { ids, t0: this.host.now(), stuck, down: null };
    this.start();
  }
  release(): void {
    const c = this.carried;
    if (c && !c.down) c.down = { at: this.host.now(), lift: carryLift(this.host.now() - c.t0, c.stuck) };
  }

  /** Whatever is moving is where it belongs already: just stop drawing it. */
  finish(): void {
    this.arrival = null;
    this.carried = null;
    this.stop();
  }

  private start(): void {
    this.unlisten ??= this.host.onFrame(() => this.draw(true));
    if (!this.raf) this.raf = this.host.raf(() => this.frame());
  }
  private stop(): void {
    this.unlisten?.();
    this.unlisten = null;
    this.canvas.style.display = 'none';
    this.canvas.width = this.canvas.height = 1;
  }
  private frame(): void {
    this.raf = 0;
    this.draw();
    if (this.arrival || this.carried) this.raf = this.host.raf(() => this.frame());
  }

  /** `engineDrew`: the engine's canvas has just been drawn, so a piece that is built is on it. */
  private draw(engineDrew = false): void {
    try {
      this.paint(this.host.now(), engineDrew);
    } catch (e) {
      console.warn('placing animation stopped', e); // decoration only
      this.finish();
    }
  }

  private prepare(a: Arrival, now: number): void {
    const shown = this.host.shown();
    const src = this.host.source();
    if (!src || !shown || !a.ids.every((id) => shown.layers.some((l) => l.id === id)) || !this.host.built(a.ids)) return;
    const seen = this.host.visible(shown);
    const found = shown.layers.filter((l) => a.ids.includes(l.id) && seen(l) && !isInk(l)).flatMap((layer) => (a.sewing && layer.kind !== 'craft' ? (this.host.seam?.(shown, layer) ?? []) : this.host.pieces(shown, layer)).map((piece) => ({ layer, piece })));
    if (!found.length) return;
    const starts = arriveStarts(found.length, a.manner);
    const shot = takeShot(src);
    a.pieces = found.map(({ layer, piece }, i): Piece => {
      const how: How = a.sewing ? 'sew' : howOf(layer, !!piece.line);
      // (a sticker has its own glue; craft box things are dabbed where it cannot be seen)
      const glued = how === 'hand' && layer.kind !== 'tape' && layer.kind !== 'glue' && shown.editMode !== 'dry-fit' && resolveLook(shown, layer).glue.type !== 'none';
      return {
        sprite: spriteOf(shot, a.view, piece.rings, null, piece.print),
        cover: patchOf(a.before, a.view, piece.rings),
        rings: piece.rings,
        startMs: starts[i] + (glued ? GLUE_MS : 0),
        glue: glued,
        tape: layer.kind === 'tape' ? layer.transform.rotation : null,
        how,
        line: piece.line ?? null,
        // (the hand's pace: a careful one is slower)
        ms: how === 'sew' && piece.line ? sewMs(piece.line.points, a.manner.ms / 500) : a.manner.ms,
      };
    });
    a.t0 = now;
    a.totalMs = Math.max(...a.pieces.map((p) => p.startMs + p.ms));
  }

  private paint(now: number, engineDrew: boolean): void {
    const a = this.arrival;
    if (a) {
      const v = this.view(a.project.canvas.dpi);
      // (the card was scrolled or zoomed under it)
      if (v.k !== a.view.k || v.ox !== a.view.ox || v.oy !== a.view.oy) this.arrival = null;
      else if (!a.pieces) {
        if (engineDrew) this.prepare(a, now);
        if (!a.pieces && now - a.bornAt > WAIT_MS) this.arrival = null;
      }
      if (this.arrival?.pieces && now - a.t0 >= a.totalMs) this.arrival = null;
    }
    if (this.carried?.down && now - this.carried.down.at >= SETTLE_MS) this.carried = null;
    if (!this.arrival && !this.carried) return this.stop();
    const src = this.host.source();
    if (!src) return;
    if (this.canvas.width !== src.width || this.canvas.height !== src.height) {
      this.canvas.width = src.width;
      this.canvas.height = src.height;
    }
    const x = this.canvas.getContext('2d')!;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, src.width, src.height);
    this.canvas.style.display = 'block';
    if (this.arrival?.pieces) this.paintArrival(x, this.arrival, now - this.arrival.t0);
    if (this.carried) this.paintCarry(x, this.carried, now);
  }

  private paintArrival(x: CanvasRenderingContext2D, a: Arrival, t: number): void {
    const v = a.view;
    const mm = (): void => x.setTransform(v.k, 0, 0, v.k, v.ox, v.oy);
    const still = (s: Sprite, alpha: number): void => {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalAlpha = alpha;
      x.drawImage(s.canvas, Math.round(s.x * v.k + v.ox), Math.round(s.y * v.k + v.oy));
      x.globalAlpha = 1;
    };
    for (const p of a.pieces!) if (p.cover) still(p.cover, 1 - clamp01((t - (a.totalMs - FADE_MS)) / FADE_MS));
    const dpr = this.host.view().dpr;
    for (const p of a.pieces!) {
      const b = ringBounds(p.rings);
      const u = (t - p.startMs) / p.ms;
      if (p.glue && u < IN_AIR) {
        const box = { x: b.x0 * v.k + v.ox, y: b.y0 * v.k + v.oy, w: (b.x1 - b.x0) * v.k, h: (b.y1 - b.y0) * v.k };
        const line = lineUpTo(glueZigzag(box, Math.round(b.x0 * 31 + b.y0 * 17)), clamp01((t - p.startMs + GLUE_MS) / GLUE_MS));
        if (line.length > 1) {
          x.save();
          mm();
          x.clip(ringsPath(p.rings), 'evenodd');
          x.setTransform(1, 0, 0, 1, 0, 0);
          x.lineCap = x.lineJoin = 'round';
          x.lineWidth = Math.max(2, 1.6 * v.k);
          x.strokeStyle = 'rgba(232, 236, 228, 0.85)';
          x.beginPath();
          line.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
          x.stroke();
          x.restore();
        }
      }
      if (u < 0) continue;
      const s = p.sprite;
      if (p.tape !== null) {
        // rolled down from one end: what is down stays put
        const down = smooth(u / 0.75);
        const c = Math.cos(p.tape), n = Math.sin(p.tape);
        const along = p.rings.flat().map(([px, py]) => px * c + py * n), cross = p.rings.flat().map(([px, py]) => -px * n + py * c);
        const lo = Math.min(...along) - 1, hi = lo + (Math.max(...along) + 1 - lo) * down, y0 = Math.min(...cross) - 2, y1 = Math.max(...cross) + 2;
        const at = (d: number, e: number): Pt => [d * c - e * n, d * n + e * c];
        x.save();
        mm();
        x.clip(ringsPath([[at(lo, y0), at(hi, y0), at(hi, y1), at(lo, y1)]]));
        still(s, 1);
        x.restore();
        continue;
      }
      if (p.how === 'sew') {
        const share = clamp01(u / 0.94);
        x.save();
        mm();
        x.clip(laid(p.line!, share));
        still(s, 1);
        x.restore();
        mm();
        drawNeedle(x, p.line!.points, share, p.line!.thread ?? '#b3262c');
        continue;
      }
      if (p.how === 'lay') {
        // laid out from one end to the other
        x.save();
        mm();
        x.clip(laid(p.line!, smooth(u / 0.92)));
        still(s, 1);
        x.restore();
        continue;
      }
      const pose = p.how === 'drop' ? { dx: 0, dy: 0, push: 0, at: [0.5, 0.5] as Pt, ...dropPose(u, a.manner) } : p.how === 'stick' ? stickPose(u, a.manner) : arrivePose(u, a.manner);
      const lift = pose.lift * dpr;
      const view = liftView(lift), shadow = liftShadow(lift);
      const cx = ((b.x0 + b.x1) / 2) * v.k + v.ox, cy = ((b.y0 + b.y1) / 2) * v.k + v.oy;
      x.setTransform(1, 0, 0, 1, cx + pose.dx * dpr + view.dx, cy + pose.dy * dpr + view.dy);
      x.rotate(pose.rot);
      x.scale(view.scale, view.scale);
      if (lift > 0.2) {
        x.shadowColor = `rgba(0, 0, 0, ${shadow.alpha})`;
        x.shadowBlur = shadow.blur;
        x.shadowOffsetX = shadow.dx;
        x.shadowOffsetY = shadow.dy;
      }
      x.globalAlpha = clamp01(u / 0.08);
      x.drawImage(s.canvas, s.x * v.k + v.ox - cx, s.y * v.k + v.oy - cy);
      x.shadowColor = 'transparent';
      x.globalAlpha = 1;
      // (a sticker takes no shade from the finger: it presses the air out, the sticker stays as bright as it is)
      if (pose.push > 0.02 && p.how !== 'stick') this.press(x, v, p.rings, pose.at, pose.push);
    }
  }

  /** A finger: a soft darkening where it pushes. */
  private press(x: CanvasRenderingContext2D, v: View, rings: Pt[][], at: Pt, push: number): void {
    const b = ringBounds(rings);
    const px = (b.x0 + (b.x1 - b.x0) * at[0]) * v.k + v.ox, py = (b.y0 + (b.y1 - b.y0) * at[1]) * v.k + v.oy;
    const r = Math.max(8, Math.min(b.x1 - b.x0, b.y1 - b.y0) * v.k * 0.45);
    x.save();
    x.setTransform(v.k, 0, 0, v.k, v.ox, v.oy);
    x.clip(ringsPath(rings), 'evenodd');
    x.setTransform(1, 0, 0, 1, 0, 0);
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, `rgba(0, 0, 0, ${0.16 * push})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    x.fillStyle = g;
    x.fillRect(px - r, py - r, 2 * r, 2 * r);
    x.restore();
  }

  /** Only the shadow, around the piece the engine draws under the pointer: the piece itself is never moved. */
  private paintCarry(x: CanvasRenderingContext2D, c: Carry, now: number): void {
    const shown = this.host.shown();
    if (!shown) return;
    const s = c.down ? settlePose(now - c.down.at, c.down.lift) : { lift: carryLift(now - c.t0, c.stuck), push: 0 };
    const layers: Layer[] = shown.layers.filter((l) => c.ids.includes(l.id) && !isInk(l));
    const pieces = layers.flatMap((l) => this.host.pieces(shown, l));
    const v = this.view(shown.canvas.dpi);
    const dpr = this.host.view().dpr;
    const shadow = liftShadow(s.lift * dpr);
    const { width: w, height: h } = this.canvas;
    if (s.lift > 0.2) {
      x.save();
      for (const p of pieces) {
        const hole = new Path2D();
        hole.rect((-v.ox) / v.k, (-v.oy) / v.k, w / v.k, h / v.k);
        hole.addPath(ringsPath(p.rings));
        x.setTransform(v.k, 0, 0, v.k, v.ox, v.oy);
        x.clip(hole, 'evenodd');
      }
      x.shadowColor = `rgba(0, 0, 0, ${shadow.alpha * Math.min(1, s.lift / 6)})`;
      x.shadowBlur = shadow.blur;
      x.shadowOffsetX = shadow.dx;
      x.shadowOffsetY = shadow.dy;
      x.fillStyle = '#000';
      for (const p of pieces) x.fill(ringsPath(p.rings), 'evenodd');
      x.restore();
    }
    if (s.push > 0.02) for (const l of layers) if (howOf(l, false) !== 'stick') for (const p of this.host.pieces(shown, l)) this.press(x, v, p.rings, [0.5, 0.5], s.push);
  }
}
