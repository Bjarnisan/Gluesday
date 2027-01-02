/**
 * Draws new pieces coming down, and the shadow of a carried one, on a canvas of its own over the card. The engine's picture
 * already has the piece on its spot: while one comes down, a patch of the frame from before hides it. Nothing here edits
 * the project, takes a click or lasts past the next edit.
 */
import { glueZigzag, liftShadow, liftView, lineUpTo } from '../../motion/handMotion';
import type { ID, Layer, Project } from '../../model/types';
import { resolveLook } from '../../model/look';
import { effectiveDefault } from '../../state/pieceDefaults';
import { arrivePose, arriveStarts, dropPose, stickPose, type How, carryLift, CARRY_UP_MS, GLUE_MS, IN_AIR, mannerOf, SETTLE_MS, settlePose, type Manner } from '../arriveMotion';
import { ringBounds } from '../rip';
import { clamp01, smooth, type Pt } from '../types';
import { newCanvas, patchOf, ringsPath, spriteOf, takeShot, type Canvas, type Sprite, type View } from './sprites';
import type { StageHost } from './stage';
import { drawNeedle, needleHeld, sewMs } from './needle';
import { handsWanted, taken, useHands } from '../../hands/settings';
import type { BringingHand, CarryingHand, Room, Who } from './placeHands';

/** View > Show hands: loaded when it is on, never otherwise. */
type Hands = typeof import('./placeHands');
let hands: Hands | null = null;
export function readyHands(): void {
  if (!hands && handsWanted()) void import('./placeHands').then((m) => (hands = m), () => undefined); // (decoration only)
}
const handsNow = (): Hands | null => (readyHands(), handsWanted() ? hands : null);
const whoOf = (project: Project, skill: number): Who => ({ project, skill, card: useHands.getState().card, left: !!project.desk?.left });

const WAIT_MS = 600;
/** The picture from before gives way at the end, so the piece's own shadow does not pop in. */
const FADE_MS = 90;
const MM_IN = 25.4;
/** The last stitch is made at this share of the sewing. */
const SEWN = 0.94;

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

/** A strip of tape along its own turn: from `lo` to `hi`, between `y0` and `y1` across. */
function strip(rings: Pt[][], turn: number) {
  const c = Math.cos(turn), n = Math.sin(turn);
  const along = rings.flat().map(([px, py]) => px * c + py * n), cross = rings.flat().map(([px, py]) => -px * n + py * c);
  return { lo: Math.min(...along) - 1, hi: Math.max(...along) + 1, y0: Math.min(...cross) - 2, y1: Math.max(...cross) + 2, at: (d: number, e: number): Pt => [d * c - e * n, d * n + e * c] };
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
  skill: number;
  hand?: BringingHand;
  /** A hand has been carrying it with the pointer: it is there already. */
  held?: boolean;
}
interface Carry {
  ids: ID[];
  t0: number;
  stuck: boolean;
  /** Let go: when, and from how high. */
  down: { at: number; lift: number } | null;
  hand?: CarryingHand;
}

export class Arrivals {
  private arrival: Arrival | null = null;
  private carried: Carry | null = null;
  /** The carried pieces' shadow as one picture (device px), and where it was made: moved, not drawn again, while only their place changes. */
  private carryShot: { sig: string; layers: Layer[]; at: Pt[]; c: Canvas; x0: number; y0: number; ox: number; oy: number } | null = null;
  /** Where the carried layers stand in the card's list (looked up again when that changed). */
  private carryAt: number[] = [];
  private raf = 0;
  private unlisten: (() => void) | null = null;

  constructor(private readonly canvas: Canvas, private readonly host: StageHost) {}

  private view(dpi: number): View {
    const v = this.host.view();
    return { k: (v.zoom * v.dpr * dpi) / MM_IN, ox: v.panX * v.dpr, oy: v.panY * v.dpr };
  }

  private room(v: View, p: Project): Room | null {
    const src = this.host.source(), mm = (px: number): number => (px * MM_IN * v.k) / p.canvas.dpi;
    return src && { w: src.width, h: src.height, mm: v.k, dpr: this.host.view().dpr, card: { x: v.ox, y: v.oy, w: mm(p.canvas.widthPx), h: mm(p.canvas.heightPx) } };
  }

  /** Called at once after the edit, while the engine's picture is still the one from before. `held`: the pointer let go of it just now. */
  arrive(project: Project, ids: ID[], skill: number, held = false): void {
    this.finish();
    const src = this.host.source();
    if (!src || src.width <= 1) return;
    this.arrival = { ids, project, before: takeShot(src), view: this.view(project.canvas.dpi), manner: mannerOf(skill), bornAt: this.host.now(), pieces: null, t0: 0, totalMs: 0, skill, held };
    this.start();
  }

  /** Pieces that lay there have just been sewn on: the needle goes round them. */
  sew(project: Project, ids: ID[], skill: number): void {
    this.arrive(project, ids, skill);
    if (this.arrival) this.arrival.sewing = true;
  }

  /** A press anywhere ends the sewing at once (it takes longer than the other animations). */
  skipSewing(): void {
    // (nor does a hand stay in the way of somebody who wants to click)
    if (this.arrival?.hand || this.arrival?.pieces?.some((p) => p.how === 'sew')) {
      this.arrival = null;
      this.draw();
    }
  }

  grab(project: Project, ids: ID[], stuck: boolean): void {
    this.finish();
    if (!project || !ids.length) return;
    this.carried = { ids, t0: this.host.now(), stuck, down: null };
    this.carryShot = null;
    this.carryAt = [];
    const h = handsNow(), room = h && this.room(this.view(project.canvas.dpi), project);
    if (h && room) this.carried.hand = new h.CarryingHand(whoOf(project, effectiveDefault(project, 'skill')), room, this.host.now());
    this.start();
  }
  release(): void {
    const c = this.carried;
    if (!c || c.down) return;
    c.down = { at: this.host.now(), lift: carryLift(this.host.now() - c.t0, c.stuck) };
    this.start();
  }

  /** Whatever is moving is where it belongs already: just stop drawing it. */
  finish(): void {
    this.arrival = null;
    this.carried = this.carryShot = null;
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
    const on = this.moves(); // (asked before: the last one drawn is after the end)
    this.draw();
    if (on && (this.arrival || this.carried)) this.raf = this.host.raf(() => this.frame());
  }
  /**
   * Does anything move by itself? A piece that is up and carried without a hand goes only where the card's own picture takes it, and is drawn with
   * that (onFrame). Asked for all the same, a picture of the whole page was made sixty times a second for as long as the piece was held.
   */
  private moves(): boolean {
    const c = this.carried;
    return !!this.arrival || (!!c && (!!c.down || !!c.hand || this.host.now() - c.t0 <= CARRY_UP_MS));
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
    // (several needles at once are more than one hand can hold)
    const h = found.length > 1 && (a.sewing || found.some((f) => howOf(f.layer, !!f.piece.line) === 'sew')) ? null : handsNow(), slower = h?.SLOWER ?? 1;
    // (with a hand: it has to come first)
    const starts = arriveStarts(found.length, a.manner).map((s) => (h ? (a.held ? 0 : h.COME_MS) + s * slower : s));
    const shot = takeShot(src);
    a.pieces = found.map(({ layer, piece }, i): Piece => {
      const how: How = a.sewing ? 'sew' : howOf(layer, !!piece.line);
      // (a sticker has its own glue; craft box things are dabbed where it cannot be seen)
      const glued = how === 'hand' && layer.kind !== 'tape' && layer.kind !== 'glue' && shown.editMode !== 'dry-fit' && resolveLook(shown, layer).glue.type !== 'none';
      return {
        sprite: spriteOf(shot, a.view, piece.rings, null, piece.print),
        cover: patchOf(a.before, a.view, piece.rings),
        rings: piece.rings,
        startMs: starts[i] + (glued && !h ? GLUE_MS : 0),
        glue: glued,
        tape: layer.kind === 'tape' ? layer.transform.rotation : null,
        how,
        line: piece.line ?? null,
        // (the hand's pace: a careful one is slower)
        ms: how === 'sew' && piece.line ? sewMs(piece.line.points, a.manner.ms / 500) : a.manner.ms * (how === 'drop' ? 1 : slower),
      };
    });
    a.t0 = now;
    a.totalMs = Math.max(...a.pieces.map((p) => p.startMs + p.ms));
    const room = h && this.room(a.view, shown);
    if (h && room) {
      const px = ([x, y]: Pt): Pt => [x * a.view.k + a.view.ox, y * a.view.k + a.view.oy];
      a.hand = new h.BringingHand(whoOf(shown, a.skill), room, a.pieces.map((p) => {
        const s = p.tape === null ? null : strip(p.rings, p.tape);
        return { rings: p.rings.map((r) => r.map(px)), how: p.how, tape: !!s, line: s ? [px(s.at(s.lo, (s.y0 + s.y1) / 2)), px(s.at(s.hi, (s.y0 + s.y1) / 2))] : p.line && p.line.points.length > 1 ? p.line.points.map(px) : null, startMs: p.startMs, ms: p.ms, needle: p.how === 'sew' && p.line ? (u) => px(needleHeld(p.line!.points, u / SEWN, p.line!.thread ?? '')) : undefined };
      }), a.held);
    }
    if (a.held) taken();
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
      if (this.arrival?.pieces && now - a.t0 >= Math.max(a.totalMs, a.hand?.endMs ?? 0)) this.arrival = null;
    }
    if (this.carried?.down && now - this.carried.down.at >= (this.carried.hand && hands ? hands.GO_MS + 60 : SETTLE_MS)) this.carried = this.carryShot = null;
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
    const v = a.view, { hand } = a;
    this.paintCovers(x, a, t);
    if (!hand) return this.paintPieces(x, a, t);
    const p = a.pieces![0], q = this.stand(a, p, t), c = Math.cos(q.rot), n = Math.sin(q.rot);
    const b = ringBounds(p.rings), press: Pt = [(b.x0 + (b.x1 - b.x0) * q.at[0]) * v.k + v.ox, (b.y0 + (b.y1 - b.y0) * q.at[1]) * v.k + v.oy];
    const held = hand.pose(t, ([px, py]) => [q.x + ((px - q.cx) * c - (py - q.cy) * n) * q.view.scale, q.y + ((px - q.cx) * n + (py - q.cy) * c) * q.view.scale], q.rot, q.lift, press);
    const between = held?.pose === 'pinch' || held?.pose === 'tips'; // the piece is between fingers and thumb; else it all lies over it
    if (between) hand.draw(x, held, 'under');
    if (t < a.totalMs) this.paintPieces(x, a, t);
    if (!between) hand.draw(x, held, 'under');
    hand.draw(x, held, 'over');
  }

  /** Where a piece is on its way, px. */
  private stand(a: Arrival, p: Piece, t: number) {
    const v = a.view, dpr = this.host.view().dpr, b = ringBounds(p.rings), u = Math.max(0, (t - p.startMs) / p.ms);
    const pose = p.how === 'drop' ? { dx: 0, dy: 0, push: 0, at: [0.5, 0.5] as Pt, ...dropPose(u, a.manner) } : p.how === 'stick' ? stickPose(u, a.manner) : arrivePose(u, a.manner);
    const lift = pose.lift * dpr, view = liftView(lift), off = a.hand?.shift(t) ?? [0, 0];
    const cx = ((b.x0 + b.x1) / 2) * v.k + v.ox, cy = ((b.y0 + b.y1) / 2) * v.k + v.oy;
    return { ...pose, lift, view, cx, cy, x: cx + pose.dx * dpr + view.dx + off[0], y: cy + pose.dy * dpr + view.dy + off[1] };
  }

  private still(x: CanvasRenderingContext2D, v: View, s: Sprite, alpha: number): void {
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = alpha;
    x.drawImage(s.canvas, Math.round(s.x * v.k + v.ox), Math.round(s.y * v.k + v.oy));
    x.globalAlpha = 1;
  }
  /** The card from before, where the pieces are going to be. */
  private paintCovers(x: CanvasRenderingContext2D, a: Arrival, t: number): void {
    if (t < a.totalMs) for (const p of a.pieces!) if (p.cover) this.still(x, a.view, p.cover, 1 - clamp01((t - (a.totalMs - FADE_MS)) / FADE_MS));
  }

  private paintPieces(x: CanvasRenderingContext2D, a: Arrival, t: number): void {
    const v = a.view;
    const mm = (): void => x.setTransform(v.k, 0, 0, v.k, v.ox, v.oy);
    const still = (s: Sprite, alpha: number): void => this.still(x, v, s, alpha);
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
      if (u < 0 && !a.hand?.carries) continue;
      const s = p.sprite;
      if (p.tape !== null) {
        // rolled down from one end: what is down stays put
        const down = smooth(u / 0.75);
        const { at, lo, y0, y1, hi: end } = strip(p.rings, p.tape), hi = lo + (end - lo) * down;
        x.save();
        mm();
        x.clip(ringsPath([[at(lo, y0), at(hi, y0), at(hi, y1), at(lo, y1)]]));
        still(s, 1);
        x.restore();
        continue;
      }
      if (p.how === 'sew') {
        const share = clamp01(u / SEWN);
        x.save();
        mm();
        x.clip(laid(p.line!, share));
        still(s, 1);
        x.restore();
        mm();
        drawNeedle(x, p.line!.points, share, p.line!.thread ?? '#b3262c', !!a.hand);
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
      const pose = this.stand(a, p, t);
      const { lift, view, cx, cy } = pose, shadow = liftShadow(lift);
      x.setTransform(1, 0, 0, 1, pose.x, pose.y);
      x.rotate(pose.rot);
      x.scale(view.scale, view.scale);
      if (lift > 0.2) {
        x.shadowColor = `rgba(0, 0, 0, ${shadow.alpha})`;
        x.shadowBlur = shadow.blur;
        x.shadowOffsetX = shadow.dx;
        x.shadowOffsetY = shadow.dy;
      }
      x.globalAlpha = a.hand?.carries ? 1 : clamp01(u / 0.08);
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
    const layers = this.carriedIn(shown, c.ids);
    const v = this.view(shown.canvas.dpi);
    const dpr = this.host.view().dpr;
    const shadow = liftShadow(s.lift * dpr);
    const sig = [shadow.alpha * Math.min(1, s.lift / 6), shadow.blur, shadow.dx, shadow.dy, v.k].join(), k0 = this.carryShot;
    // (no hand and no press: where the shadow goes follows from the layers' places, the pieces are not worked out again)
    const by = s.lift > 0.2 && !c.hand && s.push <= 0.02 && k0 && k0.sig === sig && movedOnly(k0.layers, layers) ? movedBy(k0.layers, layers, MM_IN / shown.canvas.dpi) : null;
    // (the view panned since it was made: by as much)
    if (by) return x.drawImage(k0!.c, k0!.x0 + by[0] * v.k + v.ox - k0!.ox, k0!.y0 + by[1] * v.k + v.oy - k0!.oy);
    const pieces = layers.flatMap((l) => this.host.pieces(shown, l));
    if (s.lift > 0.2 && pieces.length) {
      const at = pieces.map((p) => p.rings[0][0]);
      let k = this.carryShot;
      if (!k || k.sig !== sig || !movedOnly(k.layers, layers) || !shiftedAlike(k.at, at)) k = this.carryShot = this.shotOfShadow(pieces, v, shadow, s.lift, sig, layers, at);
      if (k) x.drawImage(k.c, k.x0 + (at[0][0] - k.at[0][0]) * v.k + v.ox - k.ox, k.y0 + (at[0][1] - k.at[0][1]) * v.k + v.oy - k.oy);
    }
    if (c.hand) {
      const rings = pieces.flatMap((p) => p.rings).map((r) => r.map(([px, py]): Pt => [px * v.k + v.ox, py * v.k + v.oy]));
      c.hand.draw(x, c.hand.pose(rings, now, s.lift * dpr * 0.5, c.down?.at ?? null), rings);
    }
    if (s.push > 0.02) for (const l of layers) if (howOf(l, false) !== 'stick') for (const p of this.host.pieces(shown, l)) this.press(x, v, p.rings, [0.5, 0.5], s.push);
  }

  /** The carried layers of the card on screen, in its order (ink left out): their places in the list are kept while the list stays. */
  private carriedIn(shown: Project, ids: readonly ID[]): Layer[] {
    const at = this.carryAt, ls = shown.layers;
    if (!at.length || at.length !== ids.length || !at.every((i) => ls[i] && ids.includes(ls[i].id))) {
      const found = ids.map((id) => ls.findIndex((l) => l.id === id));
      // (in the card's order, the first time as every time after)
      this.carryAt = found.some((i) => i < 0) ? [] : found.sort((a, b) => a - b);
      if (!this.carryAt.length) return ls.filter((l) => ids.includes(l.id) && !isInk(l));
    }
    return this.carryAt.map((i) => ls[i]).filter((l) => !isInk(l));
  }

  /** The shadow of the lifted pieces, with the pieces themselves left out of it, on a canvas of its own just as large as it. */
  private shotOfShadow(pieces: readonly { rings: Pt[][] }[], v: View, shadow: ReturnType<typeof liftShadow>, lift: number, sig: string, layers: Layer[], at: Pt[]): NonNullable<Arrivals['carryShot']> | null {
    const b = ringBounds(pieces.flatMap((p) => p.rings)), m = Math.ceil(2 * shadow.blur + Math.abs(shadow.dx) + Math.abs(shadow.dy) + 2);
    const x0 = Math.floor(b.x0 * v.k + v.ox) - m, y0 = Math.floor(b.y0 * v.k + v.oy) - m;
    const w = Math.ceil(b.x1 * v.k + v.ox) + m - x0, h = Math.ceil(b.y1 * v.k + v.oy) + m - y0;
    if (w <= 0 || h <= 0 || w * h > 4096 * 4096) return null;
    const [c, x] = newCanvas(w, h), ox = v.ox - x0, oy = v.oy - y0;
    x.save();
    for (const p of pieces) {
      const hole = new Path2D();
      hole.rect(-ox / v.k, -oy / v.k, w / v.k, h / v.k);
      hole.addPath(ringsPath(p.rings));
      x.setTransform(v.k, 0, 0, v.k, ox, oy);
      x.clip(hole, 'evenodd');
    }
    x.shadowColor = `rgba(0, 0, 0, ${shadow.alpha * Math.min(1, lift / 6)})`;
    x.shadowBlur = shadow.blur;
    x.shadowOffsetX = shadow.dx;
    x.shadowOffsetY = shadow.dy;
    x.fillStyle = '#000';
    for (const p of pieces) x.fill(ringsPath(p.rings), 'evenodd');
    x.restore();
    return { sig, layers, at, c, x0, y0, ox: v.ox, oy: v.oy };
  }
}

/** The same layers but for where they lie: nothing else of them changed (their shape, turn, size). */
export function movedOnly(a: readonly Layer[], b: readonly Layer[]): boolean {
  return a.length === b.length && a.every((o, i) => {
    const l = b[i];
    if (o === l) return true;
    if (o.id !== l.id || Object.keys(o).length !== Object.keys(l).length) return false;
    for (const k of Object.keys(l) as (keyof Layer)[]) if (k !== 'transform' && o[k] !== l[k]) return false;
    const t = o.transform as unknown as Record<string, unknown>, u = l.transform as unknown as Record<string, unknown>;
    return Object.keys(u).length === Object.keys(t).length && Object.keys(u).every((k) => k === 'x' || k === 'y' || t[k] === u[k]);
  });
}

/** How far (mm) every layer moved from `a` to `b`, when they all moved alike. */
export function movedBy(a: readonly Layer[], b: readonly Layer[], mmPerPx: number): Pt | null {
  const dx = b[0].transform.x - a[0].transform.x, dy = b[0].transform.y - a[0].transform.y;
  return b.every((l, i) => l.transform.x - a[i].transform.x === dx && l.transform.y - a[i].transform.y === dy) ? [dx * mmPerPx, dy * mmPerPx] : null;
}

/** Every piece moved by the same amount (to a thousandth of a mm). */
export function shiftedAlike(a: readonly Pt[], b: readonly Pt[]): boolean {
  if (a.length !== b.length) return false;
  const dx = b[0][0] - a[0][0], dy = b[0][1] - a[0][1];
  return a.every((p, i) => Math.abs(b[i][0] - p[0] - dx) < 1e-3 && Math.abs(b[i][1] - p[1] - dy) < 1e-3);
}
