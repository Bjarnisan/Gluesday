/**
 * Shows a blow while it is worked out (GLU-157): the frames of the run (sim2/liveRun.ts) are played at the speed of the
 * clock. What rests on the card is the layer's own drawing, fed from a working copy of the deposit (deposit/live.ts) that
 * each frame's changes are written into; what flies is drawn on a canvas over the card.
 *
 * The show changes nothing: the card gets the run's result in one step from glitter/actions.ts, whether or not this
 * plays, plays to the end or is cut short. `stop()` (any other change of the card, another blow, the tool put away) takes
 * the working copies away at once, and the layer draws what is stored.
 *
 * A flying flake: a small rectangle in the ink's colour that turns (narrow, then wide, then a glint) faster the faster it
 * goes; a soft dark dot that moves away from it as it rises is its shadow. A sliding one lies flat and only glints now
 * and then. Flakes that leave the card come down on the table around it and are gone with the end of the show (the table
 * is not part of the card).
 */
import { liveDepositsChanged, setLiveDeposit } from '../deposit/live';
import { COUNT_MASK, type Deposit } from '../deposit/format';
import { sheenOf } from '../render/look';
import type { LiveFrame } from '../sim2/liveRun';

export interface ShowLayer {
  id: string;
  /** A copy of the layer's deposit in card space; the show writes into it. */
  deposit: Deposit;
}

export interface ShowHost {
  /** The canvas over the card (null: nothing to draw on; the resting glitter still plays). */
  canvas(): HTMLCanvasElement | null;
  /** The engine's canvas (the overlay takes its size). */
  source(): HTMLCanvasElement | null;
  view(): { zoom: number; panX: number; panY: number; dpr: number };
  /** True when the card is seen at an angle: flying flakes are not drawn (the canvas is flat on the screen). */
  tilted(): boolean;
  now(): number;
  raf(fn: () => void): number;
  cancel(id: number): void;
}

export interface ShowStats {
  /** Real ms from start() to the first frame with a moving flake being drawn; frames drawn; real ms played; most flakes drawn in one frame. */
  firstMoveMs: number;
  drawn: number;
  playedMs: number;
  peakFlakes: number;
  /** The longest wait between two drawn frames (ms). */
  worstGapMs: number;
  /** Real ms from the press of Blow to start(), and from start() to: the run set up ('start'), its first frame here ('frame'), its last ('last'). */
  pressToStartMs: number;
  marks: Record<string, number>;
  /** The show's own work per drawn frame (ms): in all, and the most in one frame. */
  workMs: number;
  worstWorkMs: number;
}

const MM_IN = 25.4;
/** Flakes lying on the table fade out over this long once the last frame has played (ms). */
const DESK_FADE_MS = 650;
const DESK_MAX = 5000;
/** How far the playing may fall behind the clock in one step (ms): a hitch slows the show, it does not skip it. */
const MOST_STEP_MS = 50;
/** A flying thing that stands for several flakes is drawn as at most this many. */
const MOST_DOTS = 4;

interface Colours {
  body: string;
  glint: string;
  px: number;
}

export class BlowShow {
  readonly stats: ShowStats = { firstMoveMs: -1, drawn: 0, playedMs: 0, peakFlakes: 0, worstGapMs: 0, pressToStartMs: 0, marks: {}, workMs: 0, worstWorkMs: 0 };
  private frames: LiveFrame[] = [];
  private cur: LiveFrame | null = null;
  private playT = 0;
  private lastReal = 0;
  private startedReal = 0;
  private raf = 0;
  private simDone = false;
  private released = false;
  private over = false;
  private endAt = -1;
  private desk: number[] = [];
  private readonly ends: (() => void)[] = [];
  private readonly cols: Colours[][];

  constructor(private readonly layers: ShowLayer[], private readonly dpi: number, private readonly host: ShowHost) {
    this.cols = layers.map((l) => l.deposit.lattices.map((lat) => ({ ...sheenOf(lat.ink), px: lat.pitchMm })));
    for (const l of layers) setLiveDeposit(l.id, l.deposit);
    this.startedReal = this.lastReal = host.now();
  }

  get playing(): boolean {
    return !this.over;
  }

  /** How far the run is ahead of what has been shown (ms of the blow), and whether all of it has arrived. */
  buffer(): { aheadMs: number; all: boolean } {
    const newest = this.frames.length ? this.frames[this.frames.length - 1].t : this.cur ? this.cur.t : 0;
    return { aheadMs: newest - this.playT, all: this.simDone };
  }

  /** Called once when the show is over, however it ended. */
  onEnd(fn: () => void): void {
    if (this.over) fn();
    else this.ends.push(fn);
  }

  /** Notes when something happened (ms since the show began), once per name. */
  mark(name: string): void {
    if (!(name in this.stats.marks)) this.stats.marks[name] = Math.round(this.host.now() - this.startedReal);
  }

  /** The run is set up (in the worker: the card's field, then the layers, ms each). */
  started(setupMs: [number, number]): void {
    this.mark('start');
    this.stats.marks.setupField = setupMs[0];
    this.stats.marks.setupLayers = setupMs[1];
  }

  /** A frame of the run arrived. */
  push(f: LiveFrame): void {
    if (this.over) return;
    this.mark('frame');
    if (f.last) this.mark('last');
    this.frames.push(f);
    if (f.last) this.simDone = true;
    if (!this.raf) this.raf = this.host.raf(this.tick);
  }

  /** The card has the result (or the blow was given up): the show may end when it has played out. */
  release(): void {
    this.released = true;
    this.simDone = true;
    if (!this.over && !this.raf) this.raf = this.host.raf(this.tick);
  }

  /** Ends the show now. */
  stop(): void {
    if (this.over) return;
    this.over = true;
    if (this.raf) this.host.cancel(this.raf);
    this.raf = 0;
    this.frames = [];
    this.cur = null;
    this.desk = [];
    for (const l of this.layers) setLiveDeposit(l.id, null);
    const c = this.host.canvas();
    if (c) {
      c.style.display = 'none';
      c.width = c.height = 1;
    }
    for (const f of this.ends.splice(0)) f();
  }

  private readonly tick = (): void => {
    this.raf = 0;
    if (this.over) return;
    endStir(false);
    const real = this.host.now();
    const gap = real - this.lastReal;
    if (this.stats.drawn > 0 && gap > this.stats.worstGapMs) this.stats.worstGapMs = gap;
    const dt = Math.min(MOST_STEP_MS, Math.max(0, gap));
    this.lastReal = real;
    // the clock never runs ahead of what has been worked out
    const newest = this.frames.length ? this.frames[this.frames.length - 1].t : this.cur ? this.cur.t : 0;
    this.playT = Math.min(this.playT + dt, Math.max(newest, this.playT));
    const changed = new Set<number>();
    while (this.frames.length && this.frames[0].t <= this.playT) {
      const f = this.frames.shift() as LiveFrame;
      this.apply(f, changed);
      this.cur = f;
    }
    if (changed.size) liveDepositsChanged([...changed].map((i) => this.layers[i].id));
    const lastPlayed = this.simDone && !this.frames.length && (!this.cur || this.cur.last);
    if (lastPlayed && this.endAt < 0) this.endAt = real + (this.desk.length ? DESK_FADE_MS : 0);
    this.draw(dt, lastPlayed ? Math.max(0, (this.endAt - real) / DESK_FADE_MS) : 1);
    this.stats.drawn++;
    this.stats.playedMs = real - this.startedReal;
    const work = this.host.now() - real;
    this.stats.workMs += work;
    if (work > this.stats.worstWorkMs) this.stats.worstWorkMs = work;
    if (lastPlayed && this.released && real >= this.endAt) {
      this.stop();
      return;
    }
    this.raf = this.host.raf(this.tick);
  };

  /** Writes a frame's changes into the working copies; flakes that left the card go to the table. */
  private apply(f: LiveFrame, changed: Set<number>): void {
    for (let layer = 0; layer < f.slots.length && layer < this.layers.length; layer++) {
      const sl = f.slots[layer];
      const va = f.vals[layer];
      if (!sl.length) continue;
      const lats = this.layers[layer].deposit.lattices;
      for (let i = 0; i < sl.length; i++) {
        const lat = lats[sl[i] >>> 24];
        if (lat) lat.data[sl[i] & 0xffffff] = va[i];
      }
      changed.add(layer);
    }
    const g = f.gone;
    for (let i = 0; i < g.length; i += 6) {
      // (one that stood for several comes down as a few, a little apart)
      const many = Math.min(4, Math.max(1, Math.floor(g[i + 5] / 4096)));
      const what = g[i + 5] % 4096;
      for (let m = 0; m < many; m++) {
        const a = ((i + 1) * (m * 2 + 3) * 0.6180339) % 1;
        const b = ((i + 1) * (m * 2 + 5) * 0.7548776) % 1;
        this.desk.push(g[i] - g[i + 3] * m * 5 + (a - 0.5) * 2 * m, g[i + 1] - g[i + 4] * m * 5 + (b - 0.5) * 2 * m, Math.max(0.3, g[i + 2]) * (0.7 + 0.6 * a), g[i + 3] * (0.85 + 0.3 * b), g[i + 4] * (0.85 + 0.3 * a), what, 0);
      }
    }
    if (this.desk.length > DESK_MAX * 7) this.desk.splice(0, this.desk.length - DESK_MAX * 7);
  }

  private draw(dt: number, deskAlpha: number): void {
    const c = this.host.canvas();
    const src = this.host.source();
    if (!c || !src || src.width < 2) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    if (c.width !== src.width || c.height !== src.height) {
      c.width = src.width;
      c.height = src.height;
    }
    c.style.display = 'block';
    ctx.clearRect(0, 0, c.width, c.height);
    this.fall(dt);
    if (this.host.tilted()) return;
    const v = this.host.view();
    const k = (v.zoom * v.dpr * this.dpi) / MM_IN;
    const ox = v.panX * v.dpr;
    const oy = v.panY * v.dpr;
    const W = c.width;
    const H = c.height;
    const f = this.cur;
    const ahead = f ? Math.min(32, Math.max(0, this.playT - f.t)) : 0;
    // ---- shadows first (two strengths: close to the surface, and high above it)
    if (f && f.n) {
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = pass === 0 ? 'rgba(30,22,12,0.30)' : 'rgba(30,22,12,0.13)';
        for (let i = 0; i < f.n; i++) {
          const z = f.flakes[i * 5 + 2];
          if (z < 0.2 || (z < 2.5 ? 0 : 1) !== pass) continue;
          const tag = f.tag[i];
          const col = this.colOf(tag);
          const s = Math.max(1.4, col.px * k) * (1 + Math.min(1.5, z / 6));
          const x = (f.flakes[i * 5] + f.flakes[i * 5 + 3] * ahead + 0.45 * z) * k + ox;
          const y = (f.flakes[i * 5 + 1] + f.flakes[i * 5 + 4] * ahead + 0.6 * z) * k + oy;
          if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
          const many = Math.min(MOST_DOTS, (tag >>> 16) & 7) || 1;
          const id = tag & 0xffff;
          for (let m = 0; m < many; m++) {
            const jx = m ? (((id * (m * 2 + 3)) % 251) / 251 - 0.5) * 2.2 - f.flakes[i * 5 + 3] * m * 5 : 0;
            const jy = m ? (((id * (m * 2 + 5)) % 241) / 241 - 0.5) * 2.2 - f.flakes[i * 5 + 4] * m * 5 : 0;
            ctx.fillRect(x + jx * k - s / 2, y + jy * k - s / 2, s, s);
          }
        }
      }
    }
    // ---- the table: flakes that left the card
    const d = this.desk;
    if (d.length && deskAlpha > 0) {
      ctx.globalAlpha = deskAlpha;
      let last = '';
      for (let i = 0; i < d.length; i += 7) {
        const col = this.colOf(((d[i + 5] >> 4) << 24) | ((d[i + 5] & 15) << 20));
        if (d[i + 5] < 0) continue;
        const z = d[i + 2];
        const s = Math.max(1.4, col.px * k);
        const x = d[i] * k + ox;
        const y = d[i + 1] * k + oy;
        if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
        const turn = z > 0 ? Math.abs((((i * 0.37 + this.playT * 0.011) % 1) + 1) % 1 - 0.5) * 2 : 1;
        const fill = z > 0 && turn > 0.86 ? col.glint : (i / 7) % 5 === 0 ? col.glint : col.body;
        if (fill !== last) ctx.fillStyle = last = fill;
        const w = s * (0.35 + 0.65 * turn);
        ctx.fillRect(x - w / 2, y - s / 2, w, s);
      }
      ctx.globalAlpha = 1;
    }
    // ---- the flakes in the air and on the slide
    if (f && f.n) {
      if (this.stats.firstMoveMs < 0) this.stats.firstMoveMs = this.host.now() - this.startedReal;
      if (f.n > this.stats.peakFlakes) this.stats.peakFlakes = f.n;
      let last = '';
      for (let i = 0; i < f.n; i++) {
        const tag = f.tag[i];
        const col = this.colOf(tag);
        const z = f.flakes[i * 5 + 2];
        const vx = f.flakes[i * 5 + 3];
        const vy = f.flakes[i * 5 + 4];
        const x = (f.flakes[i * 5] + vx * ahead) * k + ox;
        const y = (f.flakes[i * 5 + 1] + vy * ahead) * k + oy;
        if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
        const sliding = (tag & 0x80000) !== 0;
        const id = tag & 0xffff;
        // one turn per so many ms: a flake in fast air spins fast, a sliding one hardly turns
        const speed = Math.sqrt(vx * vx + vy * vy);
        const rate = sliding ? 0.0012 : 0.004 + 0.006 * Math.min(1, speed / 2);
        const s0 = Math.max(1.4, col.px * k) * (1 + Math.min(0.6, z / 25));
        // (one that stands for several is drawn as a few, strung out behind it: a tongue of glitter)
        const many = Math.min(MOST_DOTS, (tag >>> 16) & 7) || 1;
        for (let m = 0; m < many; m++) {
          const ph = ((id + m * 977) * 0.00131 + this.playT * rate) % 1;
          const turn = Math.abs(ph - 0.5) * 2;
          const glint = turn > (sliding ? 0.93 : 0.84);
          const fill = glint ? col.glint : col.body;
          if (fill !== last) ctx.fillStyle = last = fill;
          const s = s0 * (glint ? 1.35 : 1);
          const w = sliding ? s : s * (0.3 + 0.7 * turn);
          const jx = m ? (((id * (m * 2 + 3)) % 251) / 251 - 0.5) * 2.2 - vx * m * 5 : 0;
          const jy = m ? (((id * (m * 2 + 5)) % 241) / 241 - 0.5) * 2.2 - vy * m * 5 : 0;
          ctx.fillRect(x + jx * k - w / 2, y + jy * k - s / 2, w, s);
        }
      }
    }
  }

  /** The flakes over the table: carried on a little, falling, then lying still. */
  private fall(dt: number): void {
    const d = this.desk;
    if (!d.length || dt <= 0) return;
    const keep = Math.max(0, 1 - dt / 140);
    for (let i = 0; i < d.length; i += 7) {
      if (d[i + 2] <= 0) continue;
      d[i] += d[i + 3] * dt;
      d[i + 1] += d[i + 4] * dt;
      d[i + 3] *= keep;
      d[i + 4] *= keep;
      // (a flake flutters down slowly: a few centimetres a second)
      d[i + 2] -= 0.06 * dt * (0.6 + ((i / 7) % 7) * 0.12);
      if (d[i + 2] <= 0) d[i + 2] = 0;
    }
  }

  private colOf(tag: number): Colours {
    const l = this.cols[tag >>> 24] ?? this.cols[0];
    return l[(tag >>> 20) & 15] ?? l[0] ?? FALLBACK;
  }
}

const FALLBACK: Colours = { body: '#a8741a', glint: '#f0b030', px: 0.2 };

// ---------------------------------------------------------------------------------------------------------------------
// the one show of the app
// ---------------------------------------------------------------------------------------------------------------------

let host: ShowHost | null = null;
let current: BlowShow | null = null;
let lastStats: ShowStats | null = null;

/** The canvas over the card is there (glitter/ui/BlowFx.tsx); null when it is taken away. */
export function setBlowShowHost(h: ShowHost | null): void {
  if (!h) stopBlowShow();
  host = h;
}

/** False where nothing can be shown: no canvas, or the card is seen at an angle (the blow is then worked out unseen and the card changes in one go). */
export function canShowBlow(): boolean {
  return host !== null && !host.tilted();
}

/** Starts a show (ending one that still plays). Null when there is nothing to show it on. */
export function beginBlowShow(layers: ShowLayer[], dpi: number, pressedAt?: number): BlowShow | null {
  current?.stop();
  if (!host || !layers.length) {
    endStir(true);
    return null;
  }
  const show = new BlowShow(layers, dpi, host);
  if (pressedAt !== undefined) show.stats.pressToStartMs = Math.round(host.now() - pressedAt);
  current = show;
  show.onEnd(() => {
    lastStats = show.stats;
    if (current === show) current = null;
  });
  return show;
}

export function stopBlowShow(): void {
  current?.stop();
  endStir(true);
}

// ---------------------------------------------------------------------------------------------------------------------
// before the run is set up: the breath is felt
// ---------------------------------------------------------------------------------------------------------------------

/** Flakes that stir at most, and how near the mouth's side of the card they lie (mm). */
const STIR_MAX = 90;
const STIR_BAND_MM = 34;

let stir: { pts: number[]; cols: Colours[]; t0: number; raf: number } | null = null;

function endStir(wipe: boolean): void {
  if (!stir) return;
  if (stir.raf && host) host.cancel(stir.raf);
  stir = null;
  const c = host?.canvas();
  if (wipe && c) {
    c.style.display = 'none';
    c.width = c.height = 1;
  }
}

/**
 * A blow was asked for and its run is not set up yet: until its first frame plays, a few loose flakes nearest the mouth
 * tremble where they lie. This is only drawn (over the resting glitter, which stays as it is); it is not the run and has
 * no say in the result. `wind` is the unit vector the breath goes along (card space, y down). Ends by itself with the
 * show's first frame, or with stopBlowShow().
 */
export function beginBlowStir(deposits: readonly Deposit[], wind: readonly [number, number], dpi: number): void {
  stopBlowShow();
  const h = host;
  if (!h || !deposits.length || h.tilted()) return;
  const pts: number[] = [];
  const cols: Colours[] = [];
  for (const d of deposits) {
    // how far down the wind the card begins
    let tMin = Infinity;
    for (const [x, y] of [[0, 0], [d.wMm, 0], [0, d.hMm], [d.wMm, d.hMm]]) tMin = Math.min(tMin, x * wind[0] + y * wind[1]);
    for (const lat of d.lattices) {
      let found = 0;
      let s = (Math.imul(lat.w, 0x9e3779b1) + lat.h) >>> 0;
      for (let tries = 0; tries < 6000 && found < STIR_MAX / deposits.length && pts.length < STIR_MAX * 3; tries++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        const i = (s >>> 8) % lat.w;
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        const j = (s >>> 8) % lat.h;
        if (!(lat.data[j * lat.w + i] & COUNT_MASK)) continue;
        const x = (i + 0.5) * lat.pitchMm;
        const y = (j + 0.5) * lat.pitchMm;
        if (x * wind[0] + y * wind[1] - tMin > STIR_BAND_MM) continue;
        pts.push(x, y, cols.length);
        found++;
      }
      cols.push({ ...sheenOf(lat.ink), px: lat.pitchMm });
    }
  }
  if (!pts.length) return;
  const mine = (stir = { pts, cols, t0: h.now(), raf: 0 });
  const tick = (): void => {
    if (stir !== mine || host !== h) return;
    mine.raf = 0;
    const c = h.canvas();
    const src = h.source();
    const ctx = c && src && src.width >= 2 ? c.getContext('2d') : null;
    if (c && src && ctx) {
      if (c.width !== src.width || c.height !== src.height) {
        c.width = src.width;
        c.height = src.height;
      }
      c.style.display = 'block';
      ctx.clearRect(0, 0, c.width, c.height);
      const v = h.view();
      const k = (v.zoom * v.dpr * dpi) / MM_IN;
      const t = h.now() - mine.t0;
      // the breath comes on: the tremble grows over a third of a second (to about a third of a millimetre)
      const amp = 0.35 * Math.min(1, t / 320);
      let last = '';
      for (let i = 0; i < pts.length; i += 3) {
        const col = mine.cols[pts[i + 2]];
        const ph = i * 1.7;
        const x = (pts[i] + amp * (Math.sin(t * 0.045 + ph) + wind[0] * 0.8)) * k + v.panX * v.dpr;
        const y = (pts[i + 1] + amp * (Math.cos(t * 0.038 + ph * 1.3) + wind[1] * 0.8)) * k + v.panY * v.dpr;
        const turn = Math.abs(((t * 0.004 + ph * 0.137) % 1) - 0.5) * 2;
        const fill = turn > 0.8 ? col.glint : col.body;
        if (fill !== last) ctx.fillStyle = last = fill;
        const sz = Math.max(1.4, col.px * k);
        ctx.fillRect(x - sz / 2, y - sz / 2, sz * (0.5 + 0.5 * turn), sz);
      }
    }
    mine.raf = h.raf(tick);
  };
  mine.raf = h.raf(tick);
}

/** True while flakes stir ahead of a show (tests, the film script). */
export function blowStirring(): boolean {
  return stir !== null;
}

let committing = false;
/** Runs the blow's own change of the card: the one change that does not end the show. */
export function blowCommit(fn: () => void): void {
  committing = true;
  try {
    fn();
  } finally {
    committing = false;
  }
}
/** True while the blow's own result is being put on the card. */
export function isBlowCommit(): boolean {
  return committing;
}

export function blowShowPlaying(): boolean {
  return current !== null;
}

/** The show that plays now: how far the run is ahead of it (null when none plays). */
export function blowShowBuffer(): { aheadMs: number; all: boolean } | null {
  return current ? current.buffer() : null;
}

/** Figures of the show that played last (tests, the film script). */
export function lastBlowShowStats(): ShowStats | null {
  return current ? current.stats : lastStats;
}
