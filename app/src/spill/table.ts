/**
 * Everything that happens on the desk, without React: the mug and its falls, the liquid, the
 * marshmallows, pieces that come unstuck, the paper towel, drying, and keeping the result.
 */
import { pxPerMm } from '../model/units';
import { skillName } from '../model/skill';
import { useStore } from '../state/store';
import type { Project } from '../model/types';
import { readCard, type Card } from './card';
import { MugView, MUG_H, MUG_R, type MugPose } from './mug';
import { Spill } from './sim';
import { keep, type Moved } from './keep';
import { MAX_BEADS, SpillView } from './view';
import { lazyHands, roomOf, whose } from '../hands/who';

export type Phase = 'clean' | 'wet' | 'drying' | 'dry';
export type Mode = 'idle' | 'ring' | 'towel';

interface Mallow {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  va: number;
  deep: number;
}

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** How much of the mug ends up out of it, by skill. */
export function amountFor(skill: number): { kind: 'flood' | 'drop' | 'never'; volume: number; say: string } {
  if (skill < 0.15) return { kind: 'flood', volume: 20000, say: 'Over goes the whole mug.' };
  if (skill < 0.4) return { kind: 'flood', volume: 10000, say: 'Most of the mug.' };
  if (skill < 0.65) return { kind: 'flood', volume: 4200, say: 'A good slosh.' };
  if (skill < 0.95) return { kind: 'drop', volume: 110, say: 'You catch it. One drop gets away.' };
  return { kind: 'never', volume: 0, say: `${skillName(1)} never spills. Click where the mug should stand: it leaves a neat ring.` };
}

/** View > Show hands: the hand at the mug. */
const tableHands = lazyHands(() => import('./hands'));

export class Table {
  readonly view = new SpillView();
  readonly mugView = new MugView();
  readonly towelCanvas = document.createElement('canvas');
  card: Card | null = null;
  sim: Spill | null = null;
  phase: Phase = 'clean';
  mode: Mode = 'idle';
  skill = 0.5;
  tilt: [number, number] = [0, 0];
  pointer: { x: number; y: number } | null = null;
  pressed = false;
  say: (s: string) => void = () => {};
  changed: () => void = () => {};

  private moved: (Moved & { lift: number })[] = [];
  private loose: number[] = [];
  private mallows: Mallow[] = [];
  private mug: MugPose = { x: 0, y: 0, dx: -1, dy: 0.3, tip: 0, spin: 2.6, fill: 1, lift: 0 };
  private home = { x: 0, y: 0 };
  private act: { kind: 'knock' | 'ring' | 'jolt'; t: number; poured: number; to?: { x: number; y: number }; done?: boolean } | null = null;
  private drop: [number, number, number, number] = [0, 0, 0, 0];
  /** round drops lying clear of the puddle; they shrink as they dry */
  private beads: { x: number; y: number; r: number }[] = [];
  private time = 0;
  private wetFor = 0;
  private dirty = true;
  /** the pictures are older than the card: read it again before the next thing */
  private stale = false;
  /** the live picture stays a moment after drying, until the card itself has the stain */
  private linger = 0;
  private seen: Project | null = null;
  private reading: Promise<void> | null = null;
  private lastPointer: { x: number; y: number } | null = null;
  private counter = 1;
  private towelInk: HTMLCanvasElement | null = null;
  private hand: import('./hands').TableHand | null = null;

  /** Another card is on the desk: the view must be stepped back again. */
  refit = true;

  private cardMm(): [number, number] {
    const p = useStore.getState().project;
    const k = pxPerMm(p.canvas.dpi);
    return [p.canvas.widthPx / k, p.canvas.heightPx / k];
  }

  /** Once, at the start: if the mug would stand off the screen, step back until card and mug both fit. */
  fit(width: number, height: number): void {
    const { origin, ppm } = this.place();
    const [w, h] = this.cardMm();
    if (width <= 0 || origin[0] + (w + 74) * ppm <= width) return;
    const s = useStore.getState();
    const zoom = Math.min(s.ui.zoom, (width - 30) / ((w + 80) * pxPerMm(s.project.canvas.dpi)), (height - 120) / s.project.canvas.heightPx);
    const next = zoom * pxPerMm(s.project.canvas.dpi);
    s.setUi({ zoom, panX: (width - (w + 74) * next) / 2, panY: Math.max(16, (height - 60 - h * next) / 2) });
  }

  /** Reads the card (again). */
  prepare(): Promise<void> {
    if (this.reading) return this.reading;
    this.reading = (async () => {
      try {
        const ui = useStore.getState().ui;
        const project = useStore.getState().project;
        const onScreen = project.canvas.widthPx * ui.zoom * Math.min(window.devicePixelRatio || 1, 1.5);
        const card = await readCard(clamp(onScreen, 1000, 1800));
        const fresh = !this.card;
        this.card = card;
        this.sim = new Spill(card.ground);
        this.view.setCard(card);
        this.seen = project;
        this.stale = false;
        this.reset();
        if (fresh) {
          const [w, h] = this.cardMm();
          this.home = { x: w + 40, y: h * 0.24 };
          this.mug = { ...this.mug, ...this.home };
          this.aim();
        }
      } finally {
        this.reading = null;
      }
    })();
    return this.reading;
  }

  private aim(): void {
    const [w, h] = this.cardMm();
    const tx = w * 0.42 - this.mug.x, ty = h * 0.7 - this.mug.y;
    const l = Math.hypot(tx, ty) || 1;
    this.mug.dx = tx / l;
    this.mug.dy = ty / l;
  }

  /** A dry table: nothing poured that has not been kept. */
  private reset(): void {
    this.sim?.restore(null);
    this.moved = (this.card?.pieces ?? []).map((p) => ({ id: p.id, dx: 0, dy: 0, rot: 0, lift: 0 }));
    this.loose = this.moved.map(() => 0);
    this.mallows = [];
    this.drop = [0, 0, 0, 0];
    this.beads = [];
    this.tilt = [0, 0];
    this.phase = 'clean';
    this.dirty = true;
  }

  /** The card was read before the last thing that was kept: read it again, then do it. */
  private fresh(then: () => void): boolean {
    if (!this.stale && this.card) return true;
    void this.prepare().then(() => {
      then();
      this.changed();
    });
    return false;
  }

  // --- what the user does -------------------------------------------------

  knock(): void {
    if (this.act || !this.fresh(() => this.knock())) return;
    const a = amountFor(this.skill);
    this.say(a.say);
    if (a.kind === 'never') {
      this.mode = 'ring';
      this.changed();
      return;
    }
    this.mode = 'idle';
    this.aim();
    this.act = { kind: a.kind === 'flood' ? 'knock' : 'jolt', t: 0, poured: 0 };
    this.changed();
  }

  ringMode(): void {
    if (this.act) return;
    this.mode = this.mode === 'ring' ? 'idle' : 'ring';
    this.say(this.mode === 'ring' ? 'Click where the mug should stand, or move it with the arrows and press Enter.' : '');
    this.changed();
  }

  towelMode(): void {
    this.mode = this.mode === 'towel' ? 'idle' : 'towel';
    this.say(this.mode === 'towel' ? (this.skill < 0.4 ? 'Press and rub.' : 'Press to dab. Be quick.') : '');
    this.changed();
  }

  setDown(x: number, y: number): void {
    if (this.act || !this.fresh(() => this.setDown(x, y))) return;
    this.mode = 'idle';
    this.act = { kind: 'ring', t: 0, poured: 0, to: { x, y } };
    this.say('');
    this.changed();
  }

  dry(): void {
    if (this.phase !== 'wet') return;
    this.phase = 'drying';
    this.mode = 'idle';
    this.say('Drying…');
    this.changed();
  }

  /** Takes back what has not been kept yet. */
  cancel(): boolean {
    if (this.phase === 'clean' && !this.act) return false;
    this.act = null;
    this.mug = { ...this.mug, ...this.home, tip: 0, lift: 0, fill: 1 };
    this.reset();
    this.say('Taken back.');
    this.changed();
    return true;
  }

  /** What has been poured becomes part of the card (one undo step). */
  commit(label = 'Spill cocoa'): void {
    const { sim, card } = this;
    if (!sim || !card || this.phase === 'clean') return;
    keep(card, sim.snapshot(), this.moved, label);
    this.seen = useStore.getState().project;
    this.stale = true;
    this.phase = 'clean';
    this.mallows = [];
    this.beads = [];
    this.moved = this.moved.map((m) => ({ ...m, dx: 0, dy: 0, rot: 0, lift: 0 }));
    this.linger = 0.9;
  }

  /** Leaving: what is still wet dries at once and is kept. */
  finish(): void {
    if (!this.sim || this.phase === 'clean') return;
    this.act = null;
    for (let i = 0; i < 700 && this.sim.wetness() >= 0.02; i++) this.sim.dry(0.08);
    this.commit();
  }

  // --- time ---------------------------------------------------------------

  /** A drop that lands on its own: it stands round, and leaves its own little stain. */
  private bead(x: number, y: number, r: number): void {
    if (this.beads.length >= MAX_BEADS) return;
    this.beads.push({ x, y, r });
    // (a little more than covers it: what is under a cell's size would leave nothing)
    this.sim!.pour(x, y, r, 1.3 * r * r, 0, 0, 1.5);
  }

  private wetNow(): void {
    this.phase = 'wet';
    this.wetFor = 0;
    this.changed();
  }

  private animate(dt: number): void {
    const a = this.act;
    if (!a || !this.sim) return;
    a.t += dt;
    const t = a.t, m = this.mug, sim = this.sim;
    if (a.kind === 'knock') {
      // a nudge, a wobble, then over
      if (t < 0.55) m.tip = Math.max(0, Math.sin(t * 17) * 0.13 * (0.4 + t));
      else if (t < 0.95) m.tip = 0.07 + ((t - 0.55) / 0.4) ** 2.2 * (Math.PI / 2 - 0.07);
      else if (t < 2.7) m.tip = Math.PI / 2 - Math.abs(Math.sin((t - 0.95) * 14)) * 0.09 * Math.exp(-(t - 0.95) * 6);
      // then a hand takes it away
      else {
        const u = ease(clamp((t - 2.7) / 0.9));
        m.tip = (Math.PI / 2) * (1 - u);
        m.lift = Math.sin(Math.PI * u) * 34;
        m.x = this.home.x + u * 8;
      }
      const lip = MUG_R + MUG_H * 0.93;
      if (t > 0.86 && t < 2.2) {
        const volume = amountFor(this.skill).volume;
        // most comes out at once, the rest runs out after
        const share = clamp(1 - Math.exp(-(t - 0.86) * 3.6), 0, 0.99);
        const add = volume * (share - a.poured);
        a.poured = share;
        const x = this.home.x + m.dx * lip, y = this.home.y + m.dy * lip;
        const shove = 150 * Math.exp(-(t - 0.86) * 2.5);
        sim.pour(x, y, 9, add, m.dx * shove, m.dy * shove);
        m.fill = 1 - share * 0.93;
        if (this.phase !== 'wet') this.wetNow();
        if (!a.done) {
          a.done = true;
          // drops flung ahead of the slosh, further and smaller to the sides
          const many = this.skill < 0.15 ? 22 : this.skill < 0.4 ? 16 : 11;
          for (let i = 0; i < many; i++) {
            const rnd = (k: number) => Math.abs(Math.sin((i + 1) * 12.9898 * k + this.counter) * 43758.5453) % 1;
            const turn = (rnd(1) - 0.5) * 2.1, far = 30 + 62 * rnd(2) * (1 - 0.4 * Math.abs(turn));
            const dx = m.dx * Math.cos(turn) - m.dy * Math.sin(turn), dy = m.dx * Math.sin(turn) + m.dy * Math.cos(turn);
            this.bead(x + dx * far, y + dy * far, 1.1 + 2.4 * rnd(3) ** 2);
          }
          const n = this.skill < 0.15 ? 3 : this.skill < 0.4 ? 2 : 1;
          this.mallows = [0, 1, 2].slice(0, n).map((i) => ({ x: x + (i - 1) * 7 * -m.dy, y: y + (i - 1) * 7 * m.dx, vx: m.dx * (120 - i * 22) + (i - 1) * 25 * -m.dy, vy: m.dy * (120 - i * 22) + (i - 1) * 25 * m.dx, a: i * 2.1, va: (i - 1) * 5 + 2, deep: 0 }));
        }
      }
      if (t > 3.6) {
        this.act = null;
        m.lift = 0;
        this.changed();
      }
      return;
    }
    if (a.kind === 'jolt') {
      m.tip = Math.max(0, Math.sin(t * 15) * 0.3 * Math.exp(-t * 2.8));
      const never = amountFor(this.skill).kind === 'never';
      const [w, h] = this.cardMm();
      const to = { x: w * 0.56, y: h * 0.42 };
      if (!never) {
        const u = clamp((t - 0.12) / 0.55);
        const from = { x: m.x + m.dx * 30, y: m.y + m.dy * 30 };
        this.drop = t > 0.12 && u < 1 ? [from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u, 70 * (1 - u * u) + 4 * Math.sin(Math.PI * u) * 12, 2.6] : [0, 0, 0, 0];
        if (u >= 1 && !a.done) {
          a.done = true;
          sim.pour(to.x, to.y, 4.6, a.poured || amountFor(this.skill).volume, 0, 0, 1.5);
          // little ones thrown off it
          for (let i = 0; i < 5; i++) {
            const ang = 2.2 + i * 1.33, r = 6 + ((i * 37) % 5);
            this.bead(to.x + Math.cos(ang) * r, to.y + Math.sin(ang) * r, 0.9 + (i % 3) * 0.3);
          }
          this.wetNow();
        }
      }
      if (t > 1.6) {
        this.act = null;
        m.tip = 0;
        if (never) this.mode = 'ring';
        this.changed();
      }
      return;
    }
    // set down on the card, leave a ring, pick it up again
    const to = a.to!;
    const down = ease(clamp(t / 0.55)), up = ease(clamp((t - 1.15) / 0.7));
    m.x = t < 1.15 ? this.home.x + (to.x - this.home.x) * down : to.x + (this.home.x - to.x) * up;
    m.y = t < 1.15 ? this.home.y + (to.y - this.home.y) * down : to.y + (this.home.y - to.y) * up;
    m.lift = t < 1.15 ? Math.sin(Math.PI * clamp(t / 0.55)) * 40 : Math.sin(Math.PI * clamp((t - 1.15) / 0.7)) * 40;
    if (t > 0.6 && !a.done) {
      a.done = true;
      sim.ring(to.x, to.y, MUG_R - 1.5, clamp(1 - this.skill / 0.9), 3 + this.counter++);
      this.wetNow();
    }
    if (t > 1.9) {
      this.act = null;
      m.lift = 0;
      this.changed();
    }
  }

  private float(dt: number): void {
    const sim = this.sim!;
    for (const m of this.mallows) {
      const [vx, vy, h] = sim.velocity(m.x, m.y);
      const afloat = clamp((h - 0.25) * 2);
      const drag = Math.exp(-dt * (afloat > 0 ? 2.2 : 7));
      m.vx = m.vx * drag + (vx * 1.4 * afloat + sim.tiltX * 900 * afloat) * (1 - drag);
      m.vy = m.vy * drag + (vy * 1.4 * afloat + sim.tiltY * 900 * afloat) * (1 - drag);
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.a += m.va * dt;
      m.va *= Math.exp(-dt * 2.5);
      m.deep = Math.min(1, m.deep + dt * 0.3 * (h > 0.15 ? 1 : 0.3));
    }
  }

  /** Wet glue lets go: the piece creeps downhill, turns a little, and as it dries its corners come up. */
  private unstick(dt: number): void {
    const sim = this.sim!, card = this.card!;
    card.pieces.forEach((p, i) => {
      let wet = 0, under = 0, fx = 0, fy = 0, n = 0;
      for (let c = 0; c < p.cells.length; c += 7) {
        const k = p.cells[c], cap = sim.g.cap[k] || 0.2;
        wet += Math.min(1, sim.s[k] / cap);
        under += sim.h[k] > 0.3 ? 1 : 0;
        if (sim.h[k] > 0.3) {
          const x = sim.g.x0 + ((k % sim.g.w) + 0.5) * sim.g.cell, y = sim.g.y0 + (((k / sim.g.w) | 0) + 0.5) * sim.g.cell;
          const v = sim.velocity(x, y);
          fx += v[0];
          fy += v[1];
        }
        n++;
      }
      wet /= n || 1;
      const soak = p.soluble * Math.max(0, wet + under / (n || 1) - 0.3);
      if (this.phase === 'wet') this.loose[i] = clamp(this.loose[i] + soak * dt * 0.7);
      const L = this.loose[i];
      const m = this.moved[i];
      if (L <= 0.15) return;
      const hash = Math.sin(i * 91.7 + 3) * 0.5;
      const max = 3 * p.soluble;
      if (this.phase === 'wet') {
        m.dx += clamp(fx / (n || 1) / 14 + sim.tiltX * 200 + hash * 1.2, -4, 4) * L * dt;
        m.dy += clamp(fy / (n || 1) / 14 + sim.tiltY * 200 + 0.6, -4, 4) * L * dt;
        const l = Math.hypot(m.dx, m.dy);
        if (l > max * L) {
          m.dx *= (max * L) / l;
          m.dy *= (max * L) / l;
        }
        m.rot += (hash * 0.11 * L - m.rot) * Math.min(1, dt * 1.2);
      }
      m.lift += (L * (this.phase === 'drying' ? 1 : 0.35) - m.lift) * Math.min(1, dt * 1.4);
    });
  }

  private towel(dt: number): void {
    const sim = this.sim!;
    const at = this.pointer;
    if (this.mode !== 'towel' || !at || !this.pressed) {
      this.lastPointer = null;
      return;
    }
    const neat = clamp((this.skill - 0.2) / 0.6);
    const first = !this.lastPointer;
    const dx = first ? 0 : at.x - this.lastPointer!.x, dy = first ? 0 : at.y - this.lastPointer!.y;
    const far = Math.hypot(dx, dy);
    const rub = neat < 0.99 && far > sim.g.cell * 0.6 ? { dx: dx * (1 - neat), dy: dy * (1 - neat) } : null;
    if (first || rub || far < sim.g.cell * 0.6) {
      const towel = (this.towelInk ??= Object.assign(document.createElement('canvas'), { width: 96, height: 96 })).getContext('2d')!;
      // the towel browns exactly where it drank
      sim.dab(at.x, at.y, 24, rub, first ? 0.9 : dt * 2.5, (1 - neat) ** 2, (x, y, took) => {
        towel.fillStyle = `rgba(122,72,36,${Math.min(0.5, took * 0.8)})`;
        towel.fillRect(48 + x * 2 - 1.5, 48 + y * 2 - 1.5, 3.5, 3.5);
      });
    }
    // (a small move adds up until it is worth a cell)
    if (first || rub) this.lastPointer = { ...at };
    this.dirty = true;
  }

  /** One frame of `dt` seconds, then the pictures. */
  tick(dt: number, el: HTMLElement): void {
    const state = useStore.getState();
    if (this.seen && state.project !== this.seen && !this.reading) {
      // the card was changed under the liquid (undo, another card, a piece moved): what is not kept is gone
      if (state.project.id !== this.seen.id) {
        this.card = null;
        this.refit = true;
      }
      this.seen = state.project;
      this.stale = true;
      this.act = null;
      this.linger = 0;
      this.mug = { ...this.mug, ...this.home, tip: 0, lift: 0, fill: 1 };
      this.reset();
      this.view.canvas.style.visibility = 'hidden';
      this.changed();
    }
    if (this.linger > 0 && (this.linger -= dt) <= 0) {
      this.reset();
      this.changed();
    }
    const sim = this.sim, card = this.card;
    if (!sim || !card) return;
    this.time += dt;
    this.animate(dt);
    sim.tiltX = this.tilt[0] * 0.11;
    sim.tiltY = this.tilt[1] * 0.11;
    if (this.tilt[0] || this.tilt[1]) this.dirty = true;
    this.towel(dt);
    if (this.phase === 'wet') {
      sim.step(dt);
      this.float(dt);
      this.unstick(dt);
      this.dirty = true;
      this.wetFor += dt;
      if (this.wetFor > 25 && this.mode !== 'towel') this.dry();
    } else if (this.phase === 'drying') {
      for (let i = 0; i < 2; i++) sim.dry(dt * 2.2);
      for (const b of this.beads) b.r = Math.max(0, b.r - dt * 0.45);
      this.unstick(dt);
      this.dirty = true;
      // the marshmallows are picked off
      if (this.mallows.length && sim.wetness() < 0.35) this.mallows = [];
      if (sim.wetness() < 0.02) {
        this.commit();
        this.tilt = [0, 0];
        this.say('Dry. It is part of your card now. Ctrl+Z takes it back.');
        this.changed();
      }
    }
    if (this.refit) {
      this.refit = false;
      this.fit(el.clientWidth, el.clientHeight);
    }
    this.draw(el, dt);
  }

  /** Where the card is on the layer, in CSS px. */
  place(): { origin: [number, number]; ppm: number } {
    const s = useStore.getState();
    const k = pxPerMm(s.project.canvas.dpi);
    return { origin: [s.ui.panX, s.ui.panY], ppm: s.ui.zoom * k };
  }

  get mugAt(): { x: number; y: number; r: number } {
    const { origin, ppm } = this.place();
    return { x: origin[0] + this.mug.x * ppm, y: origin[1] + this.mug.y * ppm, r: MUG_R * ppm };
  }

  private draw(el: HTMLElement, dt: number): void {
    // (without the pictures: only the mug and the towel)
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.round(el.clientWidth * dpr), height = Math.round(el.clientHeight * dpr);
    const at = this.place();
    const origin: [number, number] = [at.origin[0] * dpr, at.origin[1] * dpr];
    const ppm = at.ppm * dpr;
    const [w, h] = this.cardMm();
    const live = (this.phase !== 'clean' && this.sim!.touched) || this.linger > 0 || this.drop[3] > 0;
    this.view.canvas.style.visibility = live ? 'visible' : 'hidden';
    if (live) {
      this.view.draw(this.sim!, { width, height, origin, ppm, card: [w, h], tilt: this.tilt, moved: this.moved, mallows: this.mallows, drop: this.drop, beads: this.beads, changed: this.dirty });
      this.dirty = false;
    }
    const hands = tableHands(), who = hands && whose();
    let pose = who && hands ? { ...this.mug, spin: hands.spinFor(who.left) } : this.mug;
    if (this.mode === 'ring' && this.pointer && !this.act) pose = { ...pose, x: this.pointer.x, y: this.pointer.y, lift: 22 };
    this.mugView.draw({ width, height, origin, ppm, look: [w / 2, h / 2], mug: pose });
    this.drawTowel(width, height, origin, ppm);
    if (hands && who) (this.hand ??= new hands.TableHand()).draw(this.towelCanvas.getContext('2d')!, who, roomOf(width, height, dpr, origin, ppm), dt, { what: hands.doing(this.mode, this.act, !!this.pointer), mug: pose, look: [w / 2, h / 2], pointer: this.pointer && [this.pointer.x, this.pointer.y], pressed: this.pressed, px: ([x, y]) => [origin[0] + x * ppm, origin[1] + y * ppm] });
  }

  private drawTowel(width: number, height: number, origin: [number, number], ppm: number): void {
    const c = this.towelCanvas;
    if (c.width !== width || c.height !== height) {
      c.width = width;
      c.height = height;
    }
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, width, height);
    if (this.mode !== 'towel' || !this.pointer) return;
    const s = 48 * ppm;
    g.save();
    g.translate(origin[0] + this.pointer.x * ppm, origin[1] + this.pointer.y * ppm);
    const press = this.pressed ? 1 : 0;
    g.rotate(-0.12);
    const off = press ? 2 * ppm : 9 * ppm;
    g.shadowColor = 'rgba(30,18,8,0.4)';
    g.shadowBlur = press ? 4 * ppm : 10 * ppm;
    g.shadowOffsetX = off * 0.6;
    g.shadowOffsetY = off;
    g.scale(press ? 1 : 1.04, press ? 1 : 1.04);
    // a folded sheet of kitchen roll
    const path = () => {
      g.beginPath();
      const n = 14;
      for (let i = 0; i <= n * 4; i++) {
        const side = Math.floor(i / n) % 4, t = (i % n) / n;
        const j = Math.sin(i * 12.9) * 0.9 * ppm;
        const pts = [[-0.5 + t, -0.5], [0.5, -0.5 + t], [0.5 - t, 0.5], [-0.5, 0.5 - t]][side];
        g.lineTo(pts[0] * s + j, pts[1] * s - j * 0.6);
      }
      g.closePath();
    };
    path();
    g.fillStyle = press ? 'rgba(244,240,232,0.82)' : '#f6f3ec';
    g.fill();
    g.shadowColor = 'transparent';
    path();
    g.clip();
    for (let y = -s / 2; y < s / 2; y += 3.4 * ppm)
      for (let x = -s / 2; x < s / 2; x += 3.4 * ppm) {
        const ox = (Math.round(y / (3.4 * ppm)) % 2) * 1.7 * ppm;
        g.fillStyle = 'rgba(120,105,80,0.13)';
        g.beginPath();
        g.arc(x + ox, y, 0.95 * ppm, 0, 7);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.beginPath();
        g.arc(x + ox - 0.4 * ppm, y - 0.5 * ppm, 0.55 * ppm, 0, 7);
        g.fill();
      }
    if (this.towelInk) {
      g.globalCompositeOperation = 'multiply';
      g.filter = `blur(${0.8 * ppm}px)`;
      g.drawImage(this.towelInk, -s / 2, -s / 2, s, s);
      g.filter = 'none';
      g.globalCompositeOperation = 'source-over';
    }
    // the fold
    g.strokeStyle = 'rgba(110,95,70,0.25)';
    g.lineWidth = 0.6 * ppm;
    g.beginPath();
    g.moveTo(-s / 2, s * 0.16);
    g.lineTo(s / 2, s * 0.12);
    g.stroke();
    g.restore();
  }

  dispose(): void {
    this.view.dispose();
    this.mugView.dispose();
  }
}
