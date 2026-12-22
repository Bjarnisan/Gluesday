/**
 * EXPERIMENT (paper mechanisms): how paper moves. The hand sets targets; the parts follow with friction. Skill 1 glides,
 * skill 0 catches, jams, sits crooked and wobbles in place, angle and height.
 */
export interface Hand {
  /** 0..1 how far the tab / the string is pulled. */
  tab: number;
  string: number;
  /** Radians the wheel rim has been dragged to. */
  wheel: number;
  /** 0..1 how far the flap is open. */
  door: number;
}

export interface Pose {
  dx: number;
  dy: number;
  rot: number;
  /** Width factor about the pivot (a flap seen from above). */
  sx: number;
  /** Extra height, mm. */
  dz: number;
}

export const TAB_TRAVEL = 60;
export const SANTA_RISE = 184;
export const STRING_TRAVEL = 80;

interface Slider { p: number; stuck: boolean; jammed: boolean }
interface Swing { a: number; v: number }

export class Mechanism {
  private tab: Slider = { p: 0, stuck: true, jammed: false };
  private cord: Slider = { p: 0, stuck: true, jammed: false };
  private wheel: Slider = { p: 0, stuck: true, jammed: false };
  private door: Swing = { a: 0, v: 0 };
  private limbs: Swing[] = [0, 1, 2, 3].map(() => ({ a: 0, v: 0 }));
  private sway: Swing = { a: 0, v: 0 };
  private santaArm: Swing = { a: 0, v: 0 };
  private tabTension = 0;
  private readonly loose: number;

  constructor(readonly skill: number) {
    this.loose = 1 - skill;
  }

  get pulled(): { tab: number; string: number } {
    return { tab: this.tab.p, string: this.cord.p };
  }

  /** Static friction, then sliding with a lag behind the hand; a jam at `jamAt` that needs a harder pull. */
  private slide(s: Slider, hand: number, dt: number, unit: number, jamAt: number | null): void {
    const L = this.loose;
    const gap = hand - s.p;
    let hold = unit * (0.004 + 0.17 * L * L);
    if (jamAt !== null && !s.jammed && L > 0.5 && gap > 0 && s.p >= jamAt) hold = unit * 0.42;
    if (s.stuck) {
      if (Math.abs(gap) <= hold) return;
      s.stuck = false;
      if (jamAt !== null && s.p >= jamAt) s.jammed = true;
    }
    const lag = unit * 0.055 * L;
    const to = hand - Math.sign(gap) * lag;
    s.p += (to - s.p) * Math.min(1, dt * (16 - 5 * L));
    if (Math.abs(to - s.p) < unit * 0.006) s.stuck = true;
  }

  private spring(s: Swing, to: number, dt: number, w: number, zeta: number): void {
    s.v += (w * w * (to - s.a) - 2 * zeta * w * s.v) * dt;
    s.a += s.v * dt;
  }

  step(hand: Hand, dt: number): void {
    const n = Math.ceil(dt / 0.008);
    for (let i = 0; i < n; i++) this.sub(hand, dt / n);
  }

  private sub(hand: Hand, dt: number): void {
    const L = this.loose;
    this.slide(this.tab, hand.tab, dt, 1, 0.45);
    this.tabTension = Math.max(-0.5, Math.min(0.5, hand.tab - this.tab.p));
    this.slide(this.cord, hand.string, dt, 1, 0.3);
    this.slide(this.wheel, hand.wheel, dt, 1.6, null);
    this.spring(this.door, hand.door, dt, 14 - 5 * L, 0.75 - 0.55 * L);
    // the four pins: at skill 0 each limb has its own reach and its own stiffness
    const gain = [1 - 0.05 * L, 1 - 0.42 * L, 1 + 0.18 * L, 1 - 0.55 * L];
    const freq = [17 - 6 * L, 17 - 10 * L, 16 - 5 * L, 16 - 8 * L];
    this.limbs.forEach((s, i) => this.spring(s, this.cord.p * gain[i], dt, freq[i], 0.6 - 0.48 * L));
    this.spring(this.sway, (this.cord.p - hand.string) * L * 0.5, dt, 7, 0.08 + 0.6 * this.skill);
    this.spring(this.santaArm, this.tab.p, dt, 11, 0.5 - 0.4 * L);
  }

  pose(group: string): Pose {
    const L = this.loose;
    const o: Pose = { dx: 0, dy: 0, rot: 0, sx: 1, dz: 0 };
    const t = this.tab.p;
    const sway = this.sway.a;
    if (group === 'tab') {
      o.dy = t * TAB_TRAVEL;
      o.rot = L * (0.045 + this.tabTension * 0.22 + 0.02 * Math.sin(t * 23));
      o.dx = L * 5 * Math.sin(t * 17);
      o.dz = L * Math.abs(this.tabTension) * 2.5;
    } else if (group === 'santa' || group === 'santaArm') {
      // Santa sits on the other end of a lever: at skill 0 he leaves the track
      const bob = L * (9 * Math.sin(t * 27) + 30 * this.tabTension);
      o.dy = -t * SANTA_RISE * (1 - 0.12 * L) + bob + L * 8;
      o.dx = L * (14 * Math.sin(t * 11) - 8);
      o.rot = L * (-0.16 + 0.13 * Math.sin(t * 19) + this.tabTension * 0.35);
      o.dz = L * 1.6 * Math.abs(Math.sin(t * 31));
      if (group === 'santaArm') {
        const a = -this.santaArm.a * (2.5 - 0.5 * L);
        o.rot += a;
      }
    } else if (group === 'wheel') {
      o.rot = this.wheel.p;
      o.dx = L * 7 * Math.sin(this.wheel.p * 1.3);
      o.dy = L * 6 * Math.cos(this.wheel.p * 1.7);
    } else if (group === 'door') {
      const a = Math.max(0, this.door.a) * 2.45;
      o.sx = Math.cos(a);
      o.dz = Math.sin(Math.min(Math.PI, a)) * 5;
      o.rot = L * 0.05 * Math.min(1, this.door.a * 4) + L * 0.025;
    } else if (group === 'elf' || group.startsWith('arm') || group.startsWith('leg')) {
      const hang = L * 0.085;
      const rot = hang + sway * 0.5;
      o.rot = rot;
      o.dx = L * 10 * sway * 4;
      o.dy = -this.cord.p * (4 + 26 * L) + L * Math.abs(sway) * 30;
      o.dz = L * Math.abs(sway) * 6;
      const i = ['armL', 'armR', 'legL', 'legR'].indexOf(group);
      if (i >= 0) {
        const s = this.limbs[i];
        const dir = i % 2 === 0 ? 1 : -1;
        const rest = i < 2 ? 0.62 : 0.1;
        const range = i < 2 ? 1.95 : 1.15;
        o.rot += dir * (rest + s.a * range) + L * [0.12, -0.05, -0.09, 0.14][i];
        // a pin through a hole that is too big: the limb rides about on it
        o.dx += L * Math.max(-9, Math.min(9, s.v * 2.2)) + L * [4, -6, -3, 7][i];
        o.dy += L * (7 * Math.sin(s.a * 9 + i) + [3, 9, -4, 5][i]);
        o.dz += L * Math.min(2.5, Math.abs(s.v) * 0.5);
      }
    }
    return o;
  }
}

/** The pins: centre of the figure they turn about, and each pin's own place (design px). */
export const ELF_CENTRE: [number, number] = [905, 440];
export const PINS: { group: string; at: [number, number] }[] = [
  { group: 'armL', at: [874, 372] },
  { group: 'armR', at: [936, 372] },
  { group: 'legL', at: [872, 537] },
  { group: 'legR', at: [938, 537] },
  { group: 'santaArm', at: [488, 392] },
  { group: 'wheel', at: [178, 590] },
];
