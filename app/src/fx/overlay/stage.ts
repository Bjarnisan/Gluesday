/**
 * Plays leaving and returning pieces on one 2D canvas over the card (DOC-163, 164, 172..176, 179, 180, 182). It is handed
 * jobs by the director and asks the app only for pictures and outlines, so it knows no store and no WebGL.
 *
 * A delete: the last frame is copied at once (one drawImage); the pieces are cut out of it in the next animation frame, lie
 * exactly where they were until the engine has drawn the card without them, and only then does the clock start.
 * An undo plays the same plans backwards over a picture of the empty place, and hands over once the engine shows the piece.
 */
import type { ID, Layer, Project } from '../../model/types';
import { deskPieces, planPiece, type PiecePlan } from '../plan';
import type { Leaving, LeaveJob, Stage } from '../director';
import { keepPicture } from '../../desk/pictures';
import { emitRemoved } from '../events';
import { letterOutcome } from '../outcome';
import { ringBounds } from '../rip';
import { HALF_MAX_MS, jerky, LAST_START_MS, LETTERS_MAX, poseMs, reverseMs, reverseTime, TOTAL_MAX_MS } from '../timing';
import { clamp01, smooth, type Corner, type Pt } from '../types';
import { grainAngleFor } from '../../model/grain';
import type { Eye } from '../../ui/pages/card3d/project';
import { cssOf, groundOf, laidFlat, riseOf, type Ground } from './ground';
import { lightVector, Painter, Pictures } from './paint';
import { dryRing, PICK_CAP_MS, pickMs, tuftSprite, type CraftPlay } from './pickOff';
import { handsWanted } from '../../hands/settings';
import { lazyHands, roomOf, whose } from '../../hands/who';
import type { LeaveHands } from './leaveHands';
import { patchOf, ringsPath, spriteOf, takeShot, type Canvas, type PrintSource, type Sprite, type View } from './sprites';

/** A layer on the card as one or more cut pieces (each letter of a word is one), card mm. */
export interface CardPiece {
  key: string;
  rings: Pt[][];
  print: PrintSource | null;
  /** A thing laid along a line (yarn, a roll of cotton wool): the line, card mm, and how wide the band is. */
  line?: { points: Pt[]; widthMm: number; thread?: string };
}
export interface StageHost {
  /** The engine's canvas (its last frame stays readable), or null while there is none. */
  source(): HTMLCanvasElement | null;
  view(): { zoom: number; panX: number; panY: number; dpr: number; viewportW?: number; viewportH?: number };
  /** The tilted view: its eye, or that the folded card is held up (then nothing lies where it does on the page). Null: straight down. */
  tilted?(): Eye | 'posed' | null;
  /** The pieces of a layer of `p` as they are built right now; [] when it is not built. */
  pieces(p: Project, layer: Layer): CardPiece[];
  /** Is this layer on the card right now (hidden and grouped pieces)? */
  visible(p: Project): (l: Layer) => boolean;
  /** The card the engine draws, whether these layers are built, and a call after every frame. */
  shown(): Project | null;
  built(ids: readonly ID[]): boolean;
  onFrame(fn: () => void): () => void;
  /** The tilted picture on screen is still the one from before (ray traced). */
  waits?(): boolean;
  liftedCorner?(layer: Layer): Corner | undefined;
  /** A sewn piece with the way the needle goes round it as its line. */
  seam?(p: Project, layer: Layer): CardPiece[];
  now(): number;
  raf(fn: () => void): number;
}

/** View > Show hands: loaded when it is on, never otherwise. */
export const leaveHands = lazyHands(() => import('./leaveHands'));

const MM_IN = 25.4;
/** The old frame gives way to the new one under a leaving piece. */
const PATCH_MS = 60;
/** A busy moment (a long render) pauses the motion instead of skipping it: one picture never moves on by more than this. */
const MOST_STEP_MS = 80;
/** Never wait longer than this for the engine. */
const ENGINE_WAIT_MS = 250;
const BACK_WAIT_MS = 2500;
/** Tilted, a slow renderer shows the card without the pieces, or their scraps, only after a while. */
const SLOW_WAIT_MS = 1500;
/** A new delete hurries the earlier ones along: what is left of them takes at most this long. */
const HURRY_MS = 150;
/** By the real clock a delete is over by then, leaving room in 1 s (1.5 s in half) for the edit itself. */
const CAP_MS = 900;
const HALF_CAP_MS = 1350;
const STALL_MS = 400;
/** Of several pieces deleted together, how many move; the others fade. */
const MOST_FULL = 4;
/** Several pieces at once: the card itself is slow to redraw without them, so their motion is planned shorter. */
const MANY_MS = 450;
const MANY_HALF_MS = 750;
/** It takes a second pull: in half, or a corner that stays. */
const rips = (o: Leaving['outcome']): boolean => o.removal === 'rip' && (o.parts > 1 || o.scrap > 0);
/** The many small pieces of a very large delete. */
const REST_MS = 170;
/** Undo pictures kept: this many steps and this many px. */
const KEEP_STEPS = 12;
const KEEP_PX = 24_000_000;

interface Play {
  pics: Pictures;
  startMs: number;
  /** Outlines of what stays on the card above it. */
  covers: Path2D | null;
  layerId: ID;
  landed: string[];
  done: boolean;
}
interface Show {
  stepId: string;
  plays: Play[];
  /** Craft box things being picked off. */
  picks: Pick_[];
  /** All the small ones in one picture. */
  rest: Sprite | null;
  rings: Pt[][];
  ids: Set<ID>;
  stepMs: number;
  totalMs: number;
  fadeMs: number | null;
}
/** One craft thing and what it is drawn from. */
type Pick_ = CraftPlay;
interface Leave {
  type: 'leave';
  show: Show;
  prepare: (() => void) | null;
  patch: Sprite | null;
  prev: Project;
  bornAt: number;
  /** Real time used so far, when it was last counted, and how much it may use. */
  seenReal: number;
  spentMs: number;
  capMs: number;
  /** The engine has drawn the card without the pieces: when. */
  t0: number | null;
  /** With hands: they come first (`leadMs` before the paper moves) and are the last to go. */
  leadMs: number;
  hands?: LeaveHands | null;
  /** Set by a later delete: from `at` on, when it was `t` ms along, it runs `rate` times as fast. */
  hurry?: { at: number; t: number; rate: number };
  /** Tilted: landed, and lying there until the picture has the scraps: since when, and for how many frames. */
  lies?: { at: number; frames: number };
}
interface Back {
  type: 'back';
  show: Show;
  cover: Sprite | null;
  fromMs: number;
  ms: number;
  jerky: boolean;
  t0: number;
  /** The engine has drawn a frame with the pieces on it. */
  readyAt: number | null;
  sawBuilt: boolean;
}

export class OverlayStage implements Stage {
  private jobs: (Leave | Back)[] = [];
  private kept = new Map<string, Show>();
  private painter: Painter;
  private raf = 0;
  private unlisten: (() => void) | null = null;
  /** The stage's own clock and when it was last read. */
  private clock = 0;
  private lastReal = 0;
  /** The tilted view: the piece of table the canvas is. */
  private ground: Ground | null = null;
  /** The view of the picture that is being drawn. */
  private seen: { project: Project; view: View; centre: Pt } | null = null;
  readonly liftedCorner?: Stage['liftedCorner'];

  constructor(private readonly canvas: Canvas, private readonly host: StageHost) {
    this.painter = new Painter(canvas.getContext('2d')!);
    if (host.liftedCorner) this.liftedCorner = host.liftedCorner.bind(host);
  }

  get busy(): boolean {
    return this.jobs.length > 0;
  }

  /** How the canvas lies: 'posed' = nothing can be drawn now. The ground stays as big as it was while anything plays. */
  private groundNow(p: Project): Ground | 'posed' | null {
    const eye = this.host.tilted?.() ?? null;
    if (!eye || eye === 'posed') return eye;
    const mm = MM_IN / p.canvas.dpi;
    return (this.ground = groundOf(eye, { w: p.canvas.widthPx * mm, h: p.canvas.heightPx * mm }, this.host.view().dpr, this.ground));
  }
  /** The last frame as seen straight down, and its view; null while there is none. (Its canvas is used again: copy what is kept.) */
  private frameNow(p: Project): { src: HTMLCanvasElement; view: View; tilted?: boolean } | null {
    const src = this.host.source(), g = this.groundNow(p);
    if (!src || src.width <= 1 || g === 'posed') return null;
    if (!g) return { src, view: this.viewOf(p.canvas.dpi) };
    const { viewportW: w, viewportH: h } = this.host.view();
    const flat = laidFlat(src, g, { w: w!, h: h! }, riseOf(p));
    return flat && { src: flat, view: onGround(g), tilted: true };
  }

  private viewOf(dpi: number): View {
    const v = this.host.view();
    const s = v.zoom * v.dpr;
    return { k: (s * dpi) / MM_IN, ox: v.panX * v.dpr, oy: v.panY * v.dpr };
  }

  private tick(): number {
    const real = this.host.now();
    if (this.jobs.length) this.clock += Math.min(MOST_STEP_MS, Math.max(0, real - this.lastReal));
    this.lastReal = real;
    return this.clock;
  }

  /** How far into its course a delete is. */
  private along(j: Leave, now: number): number {
    if (j.t0 === null) return 0;
    return j.hurry ? j.hurry.t + (now - j.hurry.at) * j.hurry.rate : now - j.t0 - j.leadMs;
  }

  // ---- a delete ----------------------------------------------------------------------------------------------------------------

  leave(job: LeaveJob): void {
    const { prev, next } = job;
    const dpi = prev.canvas.dpi;
    const card = { wMm: (prev.canvas.widthPx * MM_IN) / dpi, hMm: (prev.canvas.heightPx * MM_IN) / dpi };
    const frame = this.frameNow(prev);
    const view = frame?.view ?? this.viewOf(dpi);
    const seen = this.host.visible(prev);
    // everything the pictures need is taken now: the engine forgets removed pieces right after this
    const parts = new Map<ID, CardPiece[]>(job.items.map((i) => [i.layer.id, this.host.pieces(prev, i.layer)]));
    const pending = this.pendingPictures(parts);
    const shot = frame && takeShot(frame.src);
    const crafts = (job.crafts ?? []).map((c) => ({ c, pieces: this.host.pieces(prev, c.layer) })).filter((x) => x.pieces.length);
    const rings = [...[...parts.values()].flat(), ...crafts.flatMap((x) => x.pieces)].flatMap((c) => c.rings);
    const show: Show = { stepId: job.stepId, plays: [], picks: [], rest: null, rings, ids: new Set([...parts.keys(), ...crafts.map((x) => x.c.layer.id)]), stepMs: poseMs(job.skill), totalMs: job.fadeMs ?? 0, fadeMs: job.fadeMs };
    this.dropBacks(show.ids);
    const now = this.tick();
    for (const j of this.jobs) {
      if (j.type !== 'leave' || j.t0 === null || j.hurry) continue;
      const t = this.along(j, now);
      const left = j.show.totalMs - t;
      if (left > HURRY_MS) j.hurry = { at: now, t, rate: left / HURRY_MS };
    }

    const lowest = Math.min(...job.items.map((i) => i.z), ...crafts.map((x) => x.c.z));
    const stays = new Set(next.layers.map((l) => l.id));
    const above: { z: number; rings: Pt[][]; stays: boolean }[] = prev.layers.flatMap((l, z) => (z > lowest && seen(l) ? [{ z, rings: parts.get(l.id)?.flatMap((c) => c.rings) ?? this.host.pieces(prev, l).flatMap((c) => c.rings), stays: stays.has(l.id) }] : []));
    // pieces of an earlier delete that the engine has not taken off its picture yet
    for (const j of this.jobs) if (j.type === 'leave' && j.t0 === null) above.push({ z: Infinity, rings: j.show.rings, stays: false });

    const plans: { item: Leaving; piece: CardPiece; startMs: number; full: boolean; plan: PiecePlan; keys?: string[] }[] = [];
    let letters = 0;
    const byArea = (a: CardPiece): number => { const b = ringBounds(a.rings); return -(b.x1 - b.x0) * (b.y1 - b.y0); };
    for (const item of job.items) {
      const ps = parts.get(item.layer.id)!;
      const big = item.kind === 'letter' && ps.length > 1 ? new Set([...ps].sort((a, b) => byArea(a) - byArea(b)).slice(0, Math.max(0, LETTERS_MAX - letters))) : null;
      ps.forEach((piece, i) => {
        const b = ringBounds(piece.rings);
        const outcome = item.kind === 'letter' ? letterOutcome(item.outcome, piece.key, Math.min(b.x1 - b.x0, b.y1 - b.y0)) : item.outcome;
        const startMs = Math.min(LAST_START_MS, item.startMs + (big ? i * 22 : 0));
        const many = job.items.length > 1;
        const maxMs = (rips(outcome) ? (many ? MANY_HALF_MS : HALF_MAX_MS) : many ? MANY_MS : TOTAL_MAX_MS) - startMs;
        const plan = planPiece({ torn: ps.length === 1 ? item.torn : undefined, origin: item.origin, own: item.own, tearR: item.tearR, maxMs, lies: ps.length === 1 ? item.lies : item.lies?.length === ps.length ? [item.lies[i]] : undefined, tint: item.layer.kind === 'shape' && item.layer.fill.kind === 'color' ? item.layer.fill.color : undefined, tearSeed: ps.length === 1 ? item.layer.seed : undefined, flipX: item.layer.transform.flipX, id: `${item.layer.id}${ps.length > 1 ? `:${piece.key}` : ''}`, layerId: item.layer.id, kind: item.kind, outcome, paper: item.paper, rings: piece.rings, rotation: item.layer.transform.rotation, grainAngle: item.layer.transform.rotation + grainAngleFor(item.layer), card });
        const keys = ps.length === 1 ? item.keys : item.keys?.length === ps.length ? [item.keys[i]] : undefined;
        plans.push({ item, piece, startMs, full: item.full && (!big || big.has(piece)), plan, keys });
      });
      if (big) letters += big.size;
    }
    // many at once: the largest few move, the rest just fade (all their pictures at once would take too long to make)
    if (job.items.length > 1) for (const p of [...plans].filter((p) => p.full).sort((a, b) => b.plan.areaMm2 - a.plan.areaMm2).slice(MOST_FULL)) p.full = false;
    // (hands are drawn for straight down only)
    const hands = job.fadeMs === null && frame && !frame.tilted && handsWanted() ? leaveHands() : null, leadMs = hands?.LEAD_MS ?? 0;
    // the desk hears of every piece, also when nothing is animated
    const landed = new Map<PiecePlan, string[]>();
    if (job.stepId)
      for (const p of plans) {
        const desk = deskPieces(p.plan, job.stepId, p.item.paper);
        landed.set(p.plan, desk.map((d) => d.id));
        const inMs = job.fadeMs ?? leadMs + p.startMs + (p.full ? p.plan.time.totalMs : REST_MS);
        for (const piece of desk) emitRemoved({ type: 'leaving', piece, inMs });
      }

    const capMs = job.items.some((i) => rips(i.outcome)) ? HALF_CAP_MS : crafts.length ? Math.max(CAP_MS, PICK_CAP_MS) : CAP_MS;
    const entry: Leave = { type: 'leave', show, patch: null, prev, bornAt: this.tick(), seenReal: this.host.now(), spentMs: 0, capMs: capMs + (hands ? leadMs + hands.TAIL_MS : 0), t0: null, prepare: null, leadMs };
    // bottom to top, as they lie
    const ordered = plans.sort((a, b) => a.item.z - b.item.z);
    show.plays = ordered.map((p): Play => ({ pics: null as unknown as Pictures, startMs: p.startMs, covers: null, layerId: p.item.layer.id, landed: landed.get(p.plan) ?? [], done: false }));
    const animated = job.fadeMs === null;
    if (animated) show.totalMs = Math.max(0, ...ordered.map((p) => p.startMs + (p.full ? p.plan.time.totalMs : REST_MS)), ...crafts.map((x) => pickMs(x.c.holds)));
    entry.prepare = () => {
      entry.prepare = null;
      if (!shot || !rings.length) return;
      entry.patch = patchOf(shot, view, rings);
      if (!animated) return;
      const small: Pt[][] = [];
      const plays: Play[] = [];
      ordered.forEach((p, i) => {
        const play = show.plays[i];
        plays.push(play);
        if (!p.full) {
          small.push(...p.piece.rings);
          return;
        }
        const over = above.filter((a) => a.z > p.item.z && touches(a.rings, p.piece.rings));
        const all = over.flatMap((a) => a.rings), kept = over.filter((a) => a.stays).flatMap((a) => a.rings);
        const sprite = pending.get(p.plan.id) ?? spriteOf(shot, view, p.piece.rings, all.length ? ringsPath(all) : null, p.piece.print, frame?.tilted);
        play.pics = new Pictures(sprite, p.plan);
        if (p.keys && p.plan.toDesk) {
          const pics = play.pics;
          p.plan.parts.forEach((part, j) => {
            const key = p.keys![j];
            if (!key || part.mesh) return;
            const q = pics.part(j);
            keepPicture(key, { canvas: q.front, wMm: q.wMm, hMm: q.hMm, turn: p.item.layer.transform.rotation });
          });
        }
        play.covers = kept.length ? ringsPath(kept) : null;
      });
      if (small.length) show.rest = spriteOf(shot, view, small, null, null);
      show.picks = crafts.map(({ c, pieces }): CraftPlay => {
        const all = pieces.flatMap((p) => p.rings);
        return { layer: c.layer, holds: c.holds, seed: c.seed, rings: all, line: pieces[0].line ?? null, sprite: c.layer.craft === 'cotton' ? tuftSprite(prev, c.layer, shot, view) : spriteOf(shot, view, all, null, null), card, dry: dryRing(prev, c.layer) };
      });
      const src = this.host.source();
      if (hands && src) {
        const moving = ordered.flatMap((p, i) => (p.full ? [{ plan: p.plan, startMs: p.startMs, bar: (which: 'pull' | 'second') => show.plays[i].pics.bar(which) }] : []));
        if (moving.length + show.picks.length) entry.hands = new hands.LeaveHands(whose(prev), roomOf(src.width, src.height, this.host.view().dpr, [view.ox, view.oy], view.k, prev), view, moving, show.picks);
      }
    };
    this.jobs.push(entry);
    this.start();
  }

  /** Pictures of pieces that are only just coming back: the engine may not show them yet, so they are not taken again. */
  private pendingPictures(parts: ReadonlyMap<ID, unknown>): Map<string, Sprite> {
    const out = new Map<string, Sprite>();
    for (const j of this.jobs) {
      if (j.type !== 'back') continue;
      for (const p of j.show.plays) if (p.pics && parts.has(p.layerId)) out.set(p.pics.plan.id, p.pics.sprite);
    }
    return out;
  }
  private dropBacks(ids: ReadonlySet<ID>): void {
    this.jobs = this.jobs.filter((j) => j.type !== 'back' || ![...j.show.ids].some((id) => ids.has(id)));
  }

  // ---- an undone delete --------------------------------------------------------------------------------------------------------

  comeBack(job: Parameters<Stage['comeBack']>[0]): void {
    emitRemoved({ type: 'back', stepId: job.stepId, layerIds: job.ids });
    const now = this.tick();
    const i = this.jobs.findIndex((j) => j.type === 'leave' && j.show.stepId === job.stepId);
    const running = i >= 0 ? (this.jobs.splice(i, 1)[0] as Leave) : null;
    running?.prepare?.();
    const show = running?.show ?? this.kept.get(job.stepId);
    this.kept.delete(job.stepId);
    if (!show || !show.rings.length) return this.start();
    // the engine never got round to drawing the card without them: nothing has to come back
    if (running && running.t0 === null) return this.start();
    const shown = this.host.shown();
    const frame = shown && this.frameNow(shown);
    const cover = frame ? patchOf(frame.src, frame.view, show.rings) : null;
    const fromMs = running ? Math.min(show.totalMs, this.along(running, now)) : show.totalMs;
    const plain = this.host.tilted?.() === 'posed' || job.fadeMs !== null || show.fadeMs !== null || !(show.plays.some((p) => p.pics) || show.picks.length);
    show.stepMs = poseMs(job.skill);
    for (const p of show.plays) p.done = false;
    this.jobs.push({ type: 'back', show, cover, fromMs: plain ? 0 : fromMs, ms: plain ? 0 : reverseMs(fromMs), jerky: job.jerky, t0: now, readyAt: null, sawBuilt: false });
    this.start();
  }

  clear(): void {
    this.jobs = [];
    this.kept.clear();
    this.start();
  }
  dispose(): void {
    this.clear();
    this.stop();
  }

  // ---- drawing -----------------------------------------------------------------------------------------------------------------

  private start(): void {
    this.unlisten ??= this.host.onFrame(() => this.engineDrew());
    if (!this.raf) this.raf = this.host.raf(() => this.frame());
  }
  private stop(): void {
    this.unlisten?.();
    this.unlisten = null;
    this.canvas.style.display = 'none';
    // an idle overlay holds no memory
    this.canvas.width = this.canvas.height = 1;
    this.ground = null;
  }

  private engineDrew(): void {
    const now = this.tick();
    const shown = this.host.shown();
    if (this.host.waits?.()) return;
    for (const j of this.jobs) {
      if (j.type === 'leave') {
        if (j.t0 === null && !j.prepare && shown !== j.prev && ![...j.show.ids].some((id) => shown?.layers.some((l) => l.id === id))) j.t0 = now;
      } else if (j.readyAt === null && this.host.built([...j.show.ids])) j.readyAt = now;
    }
  }

  private frame(): void {
    this.raf = 0;
    try {
      this.draw(this.tick());
    } catch (e) {
      console.warn('delete animation stopped', e); // decoration only
      for (const j of this.jobs) if (j.type === 'leave') this.land(j, Infinity);
      this.jobs = [];
    }
    if (this.jobs.length) this.raf = this.host.raf(() => this.frame());
    else this.stop();
  }

  private land(j: Leave, t: number): void {
    for (const p of j.show.plays) {
      const end = j.show.fadeMs ?? p.startMs + (p.pics?.plan.time.totalMs ?? REST_MS);
      if (p.done || t < end) continue;
      p.done = true;
      for (const id of p.landed) emitRemoved({ type: 'landed', id, stepId: j.show.stepId });
    }
  }

  private draw(now: number): void {
    const src = this.host.source();
    const project = this.host.shown();
    if (!src || !project) {
      this.jobs = [];
      return;
    }
    for (const j of this.jobs) {
      if (j.type !== 'leave') continue;
      j.prepare?.();
      // (once it moves, a slow machine gets fewer pictures, not a longer wait; one long stall counts only in part, so it
      // swallows nothing)
      const real = this.host.now();
      if (j.t0 !== null) j.spentMs += Math.min(STALL_MS, real - j.seenReal);
      j.seenReal = real;
      // (one ms over: now - (now - total) can round to a hair under total, and the job would never end)
      if (j.spentMs >= j.capMs) [j.t0, j.hurry, j.hands] = [now - j.leadMs - j.show.totalMs - 1, undefined, null];
      if (j.t0 === null && now - j.bornAt > (this.host.waits?.() ? SLOW_WAIT_MS : ENGINE_WAIT_MS)) j.t0 = now;
      if (j.t0 !== null) this.land(j, this.along(j, now));
    }
    this.jobs = this.jobs.filter((j) => {
      if (j.type === 'back') return !this.backOver(j, now);
      if (j.t0 === null || this.along(j, now) < Math.max(j.show.totalMs, j.hurry ? 0 : (j.hands?.endMs ?? 0))) return true;
      if (this.stillLies(j, now)) return true;
      this.keep(j.show);
      return false;
    });
    if (!this.jobs.length) return;
    const g = this.groundNow(project);
    if (g === 'posed') return void (this.canvas.style.display = 'none');
    const { w, h } = g ?? { w: src.width, h: src.height };
    Object.assign(this.canvas.style, g ? { width: `${w}px`, height: `${h}px`, transformOrigin: '0 0', transform: cssOf(g) } : { width: '100%', height: '100%', transform: '' });
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.canvas.style.display = 'block';
    const dpi = project.canvas.dpi;
    const view = g ? onGround(g) : this.viewOf(dpi);
    const centre: Pt = g ? [g.eye.x, g.eye.y] : [(project.canvas.widthPx * MM_IN) / dpi / 2, (project.canvas.heightPx * MM_IN) / dpi / 2];
    this.seen = { project, view, centre };
    this.painter.begin(w, h, {
      view,
      light: lightVector(project.lighting.azimuthDeg, project.lighting.elevationDeg),
      centre,
      tilt: g ? { eyeMm: g.eye.z, rise: riseOf(project) } : undefined,
    });
    for (const j of this.jobs) j.type === 'leave' ? this.drawLeave(j, now) : this.drawBack(j, now);
  }

  /** Straight down the desk draws its scraps at once; the tilted picture has them only when it is drawn again. */
  private stillLies(j: Leave, now: number): boolean {
    if (j.show.fadeMs !== null || !this.ground) return false;
    j.lies ??= { at: now, frames: 0 };
    return ++j.lies.frames < 5 || (!!this.host.waits?.() && now - j.lies.at < SLOW_WAIT_MS);
  }

  private drawLeave(j: Leave, now: number): void {
    const t = this.along(j, now);
    const { show } = j;
    if (j.patch) this.painter.still(j.patch, 1 - clamp01(t / (show.fadeMs ?? PATCH_MS)));
    // (until the clock starts the last frame itself is the first frame)
    const src = this.host.source(), { hands } = j;
    if (!hands || !src || this.ground) return void ((t > 0 || !j.patch) && this.drawShow(show, t, true));
    const { project, view, centre } = this.seen!, x = this.canvas.getContext('2d')!, room = roomOf(src.width, src.height, this.host.view().dpr, [view.ox, view.oy], view.k, project);
    // (a piece whose fingers are under it is drawn as soon as they come)
    if (j.t0 !== null) hands.draw(x, room, view, centre, t, true);
    this.drawShow(show, t, true);
    if (j.t0 !== null) hands.draw(x, room, view, centre, t, false);
    x.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** A press of the pointer: nobody wants a hand where they click. The paper goes on its way. */
  dropHands(): void {
    for (const j of this.jobs) if (j.type === 'leave') j.hands = null;
  }

  private drawShow(show: Show, t: number, forwards = false): void {
    if (show.fadeMs !== null) return;
    for (const c of show.picks) this.painter.pick(c, t, 1);
    if (show.rest) this.painter.still(show.rest, 1 - smooth(t / REST_MS));
    // (a landed one is the desk's now: it has just been told, in this same frame; for a tilted picture see `stillLies`)
    for (const p of show.plays) if (p.pics && !(forwards && p.done && !this.ground)) this.painter.piece(p.pics, t - p.startMs, show.stepMs, p.covers);
  }

  private backOver(j: Back, now: number): boolean {
    const t = now - j.t0 - j.ms;
    if (t < 0) return false;
    if (j.readyAt === null) return t > BACK_WAIT_MS;
    return now - Math.max(j.readyAt, j.t0 + j.ms) > (j.show.fadeMs ?? PATCH_MS);
  }
  private drawBack(j: Back, now: number): void {
    const t = now - j.t0;
    // the engine may already show the piece: the picture of the empty place hides it until the moving one has arrived
    const free = j.readyAt === null ? 0 : now - Math.max(j.readyAt, j.t0 + j.ms);
    const a = 1 - clamp01(free / (j.show.fadeMs ?? PATCH_MS));
    // (with a moving piece on top the cover can go at once: fading both would let the card shine through)
    if (j.cover && (a >= 1 || !j.ms)) this.painter.still(j.cover, a);
    if (!j.ms) return;
    const at = t >= j.ms ? 0 : j.jerky ? j.fromMs * (1 - jerky(t / j.ms, j.show.plays[0]?.pics?.plan.outcome.seed ?? 1)) : reverseTime(t, j.ms, j.fromMs);
    if (at > 0) this.drawShow(j.show, at);
    else {
      if (j.show.rest) this.painter.still(j.show.rest, a);
      for (const c of j.show.picks) this.painter.pick(c, 0, a);
      for (const p of j.show.plays) if (p.pics) this.painter.piece(p.pics, 0, 0, p.covers, a);
    }
  }

  private keep(show: Show): void {
    if (!show.stepId) return;
    this.kept.delete(show.stepId);
    this.kept.set(show.stepId, show);
    const px = (): number => [...this.kept.values()].reduce((s, k) => s + k.plays.reduce((n, p) => n + (p.pics?.px ?? 0), 0) + k.picks.reduce((n, c) => n + c.sprite.canvas.width * c.sprite.canvas.height, 0), 0);
    while (this.kept.size > KEEP_STEPS || (this.kept.size > 1 && px() > KEEP_PX)) this.kept.delete(this.kept.keys().next().value as string);
  }
}

const onGround = (g: Ground): View => ({ k: g.k, ox: -g.x * g.k, oy: -g.y * g.k });

function touches(a: Pt[][], b: Pt[][]): boolean {
  if (!a.length || !b.length) return false;
  const p = ringBounds(a), q = ringBounds(b);
  return p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1;
}
