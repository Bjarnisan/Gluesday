/**
 * The moving card: draws finished pictures of the parts and lets a hand move them. Used on the card in the program and in the small
 * page the receiver gets, so it knows nothing about projects, only pictures and measures (Canvas 2D, no WebGL, no filters).
 *
 * Everything is in card mm. A part is a flat picture on a sheet that can turn, slide and bend: it is drawn in narrow strips, each at
 * its own height and slope, so paper that is lifted curls, comes nearer to the eye and throws a wider shadow.
 */
import type { MechKind, Vec2 } from '../model/types';
import { LIMB_TURN, apply, gain, inv, mul, shift, turn, type Mat } from './frames';
import { Motion } from './physics';

export interface PartConfig {
  mech: number;
  part: string;
  /** Frame (mm) -> card mm, at rest. */
  m: Mat;
  /** x, y, w, h of the picture in the frame, mm. */
  box: [number, number, number, number];
  /** Number of the picture; `back` = what the other side looks like (doors). */
  pic: number;
  back?: number;
}

export interface MechConfig {
  kind: MechKind;
  name: string;
  seed: number;
  frame: Mat;
  len: number;
  wid: number;
  travel: number;
  /** Wheel: the number of pictures on it. */
  stops: number;
  up: number;
  hold: Vec2;
}

export interface PlayerConfig {
  v: 1;
  /** The card, mm. */
  w: number;
  h: number;
  skill: number;
  /** Towards the light: x right, y down, z up. */
  light: [number, number, number];
  /** Picture 0 is the card without anything that moves. Then in this order, bottom to top: parts, and still pieces that lie over them. */
  order: ({ part: number } | { pic: number; box: [number, number, number, number] })[];
  parts: PartConfig[];
  mechs: MechConfig[];
}

type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Picture = CanvasImageSource & { width: number; height: number };

/** The eye above the card, mm. */
const EYE = 560;
const DOOR_MAX = (165 * Math.PI) / 180;
const STRIPS = 26;

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (t: number): number => {
  const q = clamp(t, 0, 1);
  return q * q * (3 - 2 * q);
};

/** A sheet in space: where a place `u` along its bending direction is (`at`), how high, and how steep. */
interface Sheet {
  m: Mat;
  axis: 'x' | 'y';
  /** Bends from u0 to u1 (frame mm); outside it goes on straight. */
  profile: (u: number) => { at: number; z: number; slope: number };
  flat: boolean;
  z: number;
}

export class Player {
  readonly motions: Motion[];
  private time = 0;
  private readonly swing: { a: number; v: number }[][];
  private grabbed: { mech: number; from: Vec2; pos: number; last: number } | null = null;
  private readonly make: (w: number, h: number) => Canvas;
  private readonly tmp: Canvas;
  private readonly dark: Canvas;
  private readonly forms = new Map<number, Canvas>();

  constructor(readonly c: PlayerConfig, private readonly pics: readonly Picture[], make?: (w: number, h: number) => Canvas) {
    this.make = make ?? ((w, h) => {
      const e = document.createElement('canvas');
      e.width = w;
      e.height = h;
      return e;
    });
    this.tmp = this.make(1, 1);
    this.dark = this.make(1, 1);
    this.motions = c.mechs.map((m) => new Motion({ kind: m.kind, skill: c.skill, seed: m.seed }));
    this.motions.forEach((q, i) => {
      if (c.mechs[i].up > 0) q.pos = q.target = clamp(c.mechs[i].up / Math.max(1, c.mechs[i].travel), 0, 1);
    });
    this.swing = c.mechs.map(() => [0, 1, 2, 3].map(() => ({ a: 0, v: 0 })));
  }

  // ---- hands -----------------------------------------------------------------------------------------------------------------

  /** Where the handle of a mechanism is now, card mm. */
  handle(i: number): Vec2 {
    const m = this.c.mechs[i];
    // (a wheel turns on under the finger that lets it go: the next pull starts where the edge sticks out)
    if (m.kind === 'wheel') return apply(m.frame, m.hold);
    const s = this.sheet(i, this.mainPart(i));
    const [x, y] = m.hold;
    const u = s.axis === 'x' ? x : y;
    const v = s.axis === 'x' ? y : x;
    const q = s.profile(u);
    const [px, py] = this.see(apply(s.m, s.axis === 'x' ? [q.at, v] : [v, q.at]), q.z);
    return [px, py];
  }

  private mainPart(i: number): string {
    return { flap: 'door', pullup: 'slider', wheel: 'disc', jack: 'string' }[this.c.mechs[i].kind];
  }

  grab(i: number, at: Vec2): void {
    this.motions[i].grab();
    this.grabbed = { mech: i, from: at, pos: this.motions[i].pos, last: this.angle(i, at) };
  }

  private angle(i: number, at: Vec2): number {
    const [x, y] = apply(inv(this.c.mechs[i].frame), at);
    return Math.atan2(y, x);
  }

  /** The pointer is at `at` (card mm). */
  move(at: Vec2): void {
    const g = this.grabbed;
    if (!g) return;
    const m = this.c.mechs[g.mech];
    const q = this.motions[g.mech];
    if (m.kind === 'wheel') {
      const a = this.angle(g.mech, at);
      let d = a - g.last;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      g.last = a;
      q.drag(q.target + d / (2 * Math.PI));
      return;
    }
    const back = inv(m.frame);
    const a = apply(back, g.from);
    const b = apply(back, at);
    if (m.kind === 'flap') {
      // the hand holds the free edge: how far it is from the crease says how far the door stands open
      const start = Math.cos(g.pos * DOOR_MAX) * m.hold[0];
      q.drag(Math.acos(clamp((start + b[0] - a[0]) / m.hold[0], -0.97, 1)) / DOOR_MAX);
    } else if (m.kind === 'pullup') q.drag(g.pos + (a[1] - b[1]) / Math.max(1, m.travel));
    else q.drag(g.pos + (b[1] - a[1]) / m.travel);
  }

  /** A click: it goes by itself. */
  tap(i: number): void {
    const m = this.c.mechs[i];
    this.motions[i].tap(m.stops > 1 ? 1 / m.stops : 1 / 6);
  }

  release(): void {
    if (this.grabbed) this.motions[this.grabbed.mech].release();
    this.grabbed = null;
  }

  get holding(): number {
    return this.grabbed?.mech ?? -1;
  }

  /** Which part is at this place (card mm)? For touching the part itself. */
  hit(at: Vec2, slack = 2): number {
    let best = -1;
    let near = 10 + slack;
    this.c.mechs.forEach((_, i) => {
      const h = this.handle(i);
      const d = Math.hypot(h[0] - at[0], h[1] - at[1]);
      if (d < near) [best, near] = [i, d];
    });
    if (best >= 0) return best;
    // a door may be taken anywhere, a wheel anywhere on its edge
    for (let i = this.c.mechs.length - 1; i >= 0; i--) {
      const m = this.c.mechs[i];
      const [x, y] = apply(inv(m.frame), at);
      if (m.kind === 'flap') {
        const end = Math.cos(this.motions[i].pos * DOOR_MAX) * m.len;
        if (Math.abs(y) < m.wid / 2 && x > Math.min(0, end) - 1 && x < Math.max(0, end) + 1) return i;
      } else if (m.kind === 'wheel' && Math.abs(Math.hypot(x, y) - m.len) < 3 + slack) return i;
    }
    return -1;
  }

  // ---- time ------------------------------------------------------------------------------------------------------------------

  step(dt: number): boolean {
    this.time += dt;
    let busy = this.grabbed !== null;
    this.motions.forEach((q, i) => {
      if (q.step(dt)) busy = true;
      if (this.c.mechs[i].kind !== 'jack') return;
      // arms and legs follow the string, and dangle after it when they were pinned loosely
      const loose = 1 - this.c.skill;
      this.swing[i].forEach((s, n) => {
        const k = 420 - 240 * loose - n * 14 * loose;
        const damp = 2 * Math.sqrt(k) * (1 - 0.78 * loose);
        const h = Math.min(dt, 0.05) / 8;
        for (let r = 0; r < 8; r++) {
          s.v += (k * (q.pos - s.a) - damp * s.v) * h;
          s.a += s.v * h;
        }
        if (Math.abs(s.v) > 0.01 || Math.abs(q.pos - s.a) > 0.004) busy = true;
      });
    });
    return busy;
  }

  get moved(): boolean {
    return this.motions.some((q, i) => Math.abs(q.pos - this.restPos(i)) > 0.001 || q.held);
  }

  restPos(i: number): number {
    const m = this.c.mechs[i];
    return m.up > 0 ? clamp(m.up / Math.max(1, m.travel), 0, 1) : 0;
  }

  // ---- drawing ---------------------------------------------------------------------------------------------------------------

  private see([x, y]: Vec2, z: number): Vec2 {
    const f = EYE / (EYE - z);
    return [this.c.w / 2 + (x - this.c.w / 2) * f, this.c.h / 2 + (y - this.c.h / 2) * f];
  }

  /** Where a part is now: also for a photo (left.ts). */
  lies(i: number, part: string): Sheet {
    return this.sheet(i, part);
  }

  private sheet(i: number, part: string): Sheet {
    const m = this.c.mechs[i];
    const q = this.motions[i];
    const loose = 1 - this.c.skill;
    const P = this.c.parts.find((x) => x.mech === i && x.part === part);
    const base = P?.m ?? m.frame;
    if (m.kind === 'flap') {
      // paper lifts at the edge that is pulled and stays behind at the crease; let go, it evens out
      const open = q.pos * DOOR_MAX;
      const lag = clamp(q.target - q.pos, -0.3, 0.3) * (q.held ? 1 : 0) + q.strain * 0.35;
      const bend = (0.16 + 0.5 * loose) * Math.sin(Math.min(Math.PI, open)) + lag * 1.6 + clamp(q.vel, -3, 3) * -0.05;
      const a0 = Math.max(0, open - bend * 0.5);
      const L = m.len;
      const N = 24;
      const xs = [0];
      const zs = [0];
      const slopes: number[] = [];
      for (let n = 0; n < N; n++) {
        const a = clamp(a0 + bend * ((n + 0.5) / N), 0, Math.PI * 0.99);
        slopes.push(a);
        xs.push(xs[n] + (Math.cos(a) * L) / N);
        zs.push(zs[n] + (Math.sin(a) * L) / N);
      }
      const flat = q.pos < 0.002 && q.strain === 0;
      return {
        m: base,
        axis: 'x',
        flat,
        z: 0.3,
        profile: (u) => {
          if (u <= 0 || flat) return { at: u, z: 0.3, slope: 0 };
          const f = (Math.min(u, L) / L) * N;
          const n = Math.min(N - 1, Math.floor(f));
          const over = Math.max(0, u - L);
          return { at: xs[n] + (xs[n + 1] - xs[n]) * (f - n) + over * Math.cos(slopes[N - 1]), z: 0.3 + zs[n] + (zs[n + 1] - zs[n]) * (f - n) + over * Math.sin(slopes[N - 1]), slope: slopes[n] };
        },
      };
    }
    if (m.kind === 'pullup') {
      const lift = m.up - q.pos * m.travel;
      // the opening is wider than the strip: a careless one leans and wanders on its way up
      const tilt = loose * 0.045 * Math.sin(q.pos * 7 + (m.seed % 7)) * smooth(q.pos * 4) + loose * q.strain * 0.05 * Math.sin(this.time * 41);
      const side = loose * 1.1 * Math.sin(q.pos * 5 + (m.seed % 5)) * smooth(q.pos * 4);
      // held by the top it comes away from the card, and bows when it sticks
      const out = Math.max(0, -(m.hold[1] + lift - m.up)) + 6;
      const rise = (q.held ? 5 : 1.6) * smooth(q.pos * 3 + q.strain) + q.strain * 6;
      return {
        m: mul(base, mul(shift(side, lift), turn(tilt))),
        axis: 'y',
        flat: q.pos < 0.002 && q.strain === 0,
        z: 0.4,
        profile: (u) => {
          const above = clamp(-(u + lift) / Math.max(8, out), 0, 1.2);
          return { at: u, z: 0.5 + rise * above * above, slope: -Math.atan((2 * rise * above) / Math.max(8, out)) };
        },
      };
    }
    if (m.kind === 'wheel') {
      const wob = loose * 0.6;
      const a = q.pos * 2 * Math.PI;
      return { m: mul(base, mul(shift(wob * Math.sin(a), wob * (1 - Math.cos(a))), turn(a + q.strain * 0.02))), axis: 'x', flat: true, z: 0.4, profile: (u) => ({ at: u, z: 0.4, slope: 0 }) };
    }
    if (part === 'string') return { m: mul(base, shift(0, q.pos * m.travel)), axis: 'y', flat: true, z: 0.6, profile: (u) => ({ at: u, z: 0.6, slope: 0 }) };
    const n = ['armL', 'armR', 'legL', 'legR'].indexOf(part);
    const s = this.swing[i][Math.max(0, n)];
    // outward is away from the string, also when the figure or one limb was mirrored
    const [side] = apply(inv(m.frame), [base[4], base[5]]);
    const flips = (base[0] * base[3] - base[1] * base[2]) * (m.frame[0] * m.frame[3] - m.frame[1] * m.frame[2]) < 0;
    const dir = side < 0 !== flips ? 1 : -1;
    const reach = part.startsWith('arm') ? LIMB_TURN.arm : LIMB_TURN.leg;
    const bow = clamp(s.v, -8, 8) * 0.35 * (0.4 + loose);
    return {
      m: mul(base, turn(dir * s.a * reach)),
      axis: 'y',
      flat: Math.abs(bow) < 0.05,
      z: 0.8,
      profile: (u) => {
        const f = clamp(u / Math.max(10, m.len), 0, 1.1);
        return { at: u, z: 0.8 + Math.abs(bow) * f * f, slope: Math.atan((Math.abs(bow) * 2 * f) / Math.max(10, m.len)) };
      },
    };
  }

  /** Draws the card with everything as it is now. `view`: card mm -> canvas px. `under`: also the card itself. */
  draw(ctx: Ctx, view: Mat, under = true): void {
    const { width: W, height: H } = ctx.canvas;
    if (this.tmp.width !== W || this.tmp.height !== H) {
      this.tmp.width = W;
      this.tmp.height = H;
    }
    ctx.imageSmoothingQuality = 'high';
    if (under) {
      ctx.setTransform(...view);
      ctx.drawImage(this.pics[0], 0, 0, this.c.w, this.c.h);
    }
    const last: number[] = [];
    for (const o of this.c.order) {
      if ('part' in o) {
        const p = this.c.parts[o.part];
        // an open door stands over everything
        if (p.part === 'door' && this.motions[p.mech].pos > 0.004) last.push(o.part);
        else this.part(ctx, view, o.part);
      } else {
        this.shadowOfPicture(ctx, view, o.pic, o.box, 0.7);
        ctx.setTransform(...view);
        ctx.drawImage(this.pics[o.pic], ...o.box);
      }
    }
    for (const n of last) this.part(ctx, view, n);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  }

  /** The picture's shape in one dark colour. */
  private form(pic: number): Canvas {
    let f = this.forms.get(pic);
    if (!f) {
      const p = this.pics[pic];
      const k = Math.min(1, 420 / Math.max(p.width, p.height));
      f = this.make(Math.max(1, Math.round(p.width * k)), Math.max(1, Math.round(p.height * k)));
      const x = f.getContext('2d') as Ctx;
      x.imageSmoothingQuality = 'high';
      x.drawImage(p, 0, 0, f.width, f.height);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = '#1c130c';
      x.fillRect(0, 0, f.width, f.height);
      this.forms.set(pic, f);
    }
    return f;
  }

  /** Offset of the shadow of something `z` mm up. */
  private cast(z: number): Vec2 {
    const [x, y, up] = this.c.light;
    return [(-x / up) * z, (-y / up) * z];
  }

  private shadowOfPicture(ctx: Ctx, view: Mat, pic: number, box: readonly [number, number, number, number], z: number): void {
    const f = this.form(pic);
    const [dx, dy] = this.cast(z);
    ctx.setTransform(...view);
    ctx.globalAlpha = 0.12;
    for (const [a, b] of [[0.6, 0.2], [1, 0], [1.3, 0.35]]) ctx.drawImage(f, box[0] + dx * a + b * 0.3, box[1] + dy * a + b * 0.3, box[2], box[3]);
    ctx.globalAlpha = 1;
  }

  private part(ctx: Ctx, view: Mat, n: number): void {
    const p = this.c.parts[n];
    const s = this.sheet(p.mech, p.part);
    // (parts of the strip that lies behind a pocket come with their own frame)
    const m = s.m;
    if (s.flat) {
      const box = p.box;
      const full = mul(view, m);
      const f = this.form(p.pic);
      const [dx, dy] = this.cast(s.z);
      ctx.globalAlpha = 0.13;
      for (const a of [0.7, 1.2, 1.7]) {
        ctx.setTransform(...mul(view, mul(shift(dx * a, dy * a), m)));
        ctx.drawImage(f, ...box);
      }
      ctx.globalAlpha = 1;
      ctx.setTransform(...full);
      ctx.drawImage(this.pics[p.pic], ...box);
      return;
    }
    this.bent(ctx, view, p, s);
  }

  private bent(ctx: Ctx, view: Mat, p: PartConfig, s: Sheet): void {
    const [bx, by, bw, bh] = p.box;
    const alongX = s.axis === 'x';
    const u0 = alongX ? bx : by;
    const u1 = u0 + (alongX ? bw : bh);
    const v0 = alongX ? by : bx;
    const v1 = v0 + (alongX ? bh : bw);
    // strips: the crease is always a border between two of them
    const cuts: number[] = [];
    const lead = alongX && u0 < 0 && u1 > 0;
    if (lead) cuts.push(u0);
    const a = lead ? 0 : u0;
    for (let i = 0; i <= STRIPS; i++) cuts.push(a + ((u1 - a) * i) / STRIPS);
    const strips = cuts.slice(0, -1).map((u, i) => {
      const from = s.profile(u + 1e-6);
      const to = s.profile(cuts[i + 1] - 1e-6);
      const slope = s.profile((u + cuts[i + 1]) / 2).slope;
      return { u, w: cuts[i + 1] - u, from, to, slope, z: (from.z + to.z) / 2 };
    });
    strips.sort((x, y) => x.z - y.z);
    const corner = (at: number, v: number, z: number, cast: number): Vec2 => {
      const q = apply(s.m, alongX ? [at, v] : [v, at]);
      if (cast < 0) return apply(view, this.see(q, z));
      const [dx, dy] = this.cast(z);
      return apply(view, [q[0] + dx * cast, q[1] + dy * cast]);
    };
    const place = (c: Ctx, img: Picture | Canvas, t: (typeof strips)[number], cast: number, k: number, grow: number): void => {
      const o = corner(t.from.at, v0, t.from.z, cast);
      const x = corner(t.to.at, v0, t.to.z, cast);
      const y = corner(t.from.at, v1, t.from.z, cast);
      const e = corner(t.to.at, v1, t.to.z, cast);
      // the strip is a trapeze: the middle of both ends keeps the seams shut
      const W = img.width;
      const H = img.height;
      const su = ((t.u - u0) / (u1 - u0)) * (alongX ? W : H);
      const sw = (t.w / (u1 - u0)) * (alongX ? W : H);
      const mid = (p1: Vec2, p2: Vec2): Vec2 => [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
      const left = mid(o, y);
      const right = mid(x, e);
      const vv: Vec2 = [(y[0] - o[0] + e[0] - x[0]) / 2, (y[1] - o[1] + e[1] - x[1]) / 2];
      const uu: Vec2 = [right[0] - left[0], right[1] - left[1]];
      const l = Math.hypot(...uu) || 1;
      const g = grow / l;
      // (a hair of overlap: no light between the strips)
      const org: Vec2 = [left[0] - vv[0] / 2 - uu[0] * g, left[1] - vv[1] / 2 - uu[1] * g];
      const U: Vec2 = [uu[0] * (1 + 2 * g), uu[1] * (1 + 2 * g)];
      if (Math.abs(U[0] * vv[1] - U[1] * vv[0]) < 1e-3) return;
      if (alongX) {
        c.setTransform((U[0] / sw) * k, (U[1] / sw) * k, (vv[0] / H) * k, (vv[1] / H) * k, org[0] * k, org[1] * k);
        c.drawImage(img, su, 0, sw, H, 0, 0, sw, H);
      } else {
        c.setTransform((vv[0] / W) * k, (vv[1] / W) * k, (U[0] / sw) * k, (U[1] / sw) * k, org[0] * k, org[1] * k);
        c.drawImage(img, 0, su, W, sw, 0, 0, W, sw);
      }
    };

    // --- the shadow, small and then drawn large: paper high above the card has a wide soft edge -------------------------------
    const high = Math.max(...strips.map((t) => t.z));
    const px = gain(view);
    const q = clamp(5 / (px * (0.5 + high * 0.09)), 0.04, 0.5);
    const { width: W, height: H } = ctx.canvas;
    const dw = Math.max(1, Math.ceil(W * q));
    const dh = Math.max(1, Math.ceil(H * q));
    if (this.dark.width !== dw || this.dark.height !== dh) {
      this.dark.width = dw;
      this.dark.height = dh;
    }
    const d = this.dark.getContext('2d') as Ctx;
    d.setTransform(1, 0, 0, 1, 0, 0);
    d.clearRect(0, 0, dw, dh);
    d.imageSmoothingQuality = 'high';
    const form = this.form(p.pic);
    for (const t of strips) if (t.u + t.w > 0.01 || !alongX) place(d, form, t, 1, q, 0.7);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = 0.3 - clamp(high * 0.0022, 0, 0.12);
    const o = 0.55 / q;
    const n = high > 6 ? [[-o, 0], [o, 0], [0, -o], [0, o]] : [[0, 0]];
    ctx.globalAlpha /= n.length === 1 ? 1 : 3.1;
    for (const [x, y] of n) ctx.drawImage(this.dark, x, y, W, H);
    ctx.globalAlpha = 1;

    // --- the paper ------------------------------------------------------------------------------------------------------------
    const t2 = this.tmp.getContext('2d') as Ctx;
    t2.setTransform(1, 0, 0, 1, 0, 0);
    t2.globalCompositeOperation = 'source-over';
    t2.clearRect(0, 0, W, H);
    t2.imageSmoothingQuality = 'high';
    const front = this.pics[p.pic];
    const back = this.pics[p.back ?? p.pic];
    const [lx, ly, lz] = this.c.light;
    const s0 = apply([...s.m.slice(0, 4), 0, 0] as unknown as Mat, alongX ? [1, 0] : [0, 1]);
    const sl = Math.hypot(...s0) || 1;
    for (const t of strips) {
      const over = Math.cos(t.slope) < 0;
      place(t2, over ? back : front, t, -1, 1, 0.45);
      // how much light this slope gets, against paper lying flat
      const sign = over ? -1 : 1;
      const nx = (-Math.sin(t.slope) * s0[0] * sign) / sl;
      const ny = (-Math.sin(t.slope) * s0[1] * sign) / sl;
      const nz = Math.cos(t.slope) * sign;
      const light = 0.42 + (0.58 * Math.max(0, nx * lx + ny * ly + nz * lz)) / lz;
      if (Math.abs(light - 1) < 0.01) continue;
      const c1 = corner(t.from.at, v0 - 9, t.from.z, -1);
      const c2 = corner(t.to.at, v0 - 9, t.to.z, -1);
      const c3 = corner(t.to.at, v1 + 9, t.to.z, -1);
      const c4 = corner(t.from.at, v1 + 9, t.from.z, -1);
      // (as wide as the strip was drawn, overlap and all: each strip is shaded once)
      const ux = (c2[0] + c3[0] - c1[0] - c4[0]) / 2;
      const uy = (c2[1] + c3[1] - c1[1] - c4[1]) / 2;
      const ul = Math.hypot(ux, uy) || 1;
      const [gx, gy] = [(ux / ul) * 0.45, (uy / ul) * 0.45];
      for (const q of [c1, c4]) [q[0], q[1]] = [q[0] - gx, q[1] - gy];
      for (const q of [c2, c3]) [q[0], q[1]] = [q[0] + gx, q[1] + gy];
      t2.setTransform(1, 0, 0, 1, 0, 0);
      t2.globalCompositeOperation = 'source-atop';
      t2.fillStyle = light < 1 ? `rgba(20,12,6,${((1 - light) * 0.8).toFixed(3)})` : `rgba(255,252,244,${Math.min(0.3, (light - 1) * 0.35).toFixed(3)})`;
      t2.beginPath();
      t2.moveTo(...c1);
      t2.lineTo(...c2);
      t2.lineTo(...c3);
      t2.lineTo(...c4);
      t2.closePath();
      t2.fill();
      t2.globalCompositeOperation = 'source-over';
    }
    if (lead) {
      // the scored line it folds at (only where there is paper)
      const wid = this.c.mechs[p.mech].wid / 2;
      t2.setTransform(1, 0, 0, 1, 0, 0);
      t2.globalCompositeOperation = 'source-atop';
      t2.lineWidth = Math.max(0.6, 0.25 * px);
      t2.strokeStyle = 'rgba(20,12,6,0.35)';
      t2.beginPath();
      t2.moveTo(...corner(0, -wid, 0.3, -1));
      t2.lineTo(...corner(0, wid, 0.3, -1));
      t2.stroke();
      t2.globalCompositeOperation = 'source-over';
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.tmp, 0, 0);
  }
}
