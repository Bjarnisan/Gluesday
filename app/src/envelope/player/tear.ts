/**
 * The envelope page: the tear that follows the hand. The crack advances along the envelope; where it goes comes from the
 * hand, the paper grain (which pulls it back to the straight), a low wander, and, when the pull is too fast, a dive. The two
 * edges (outline and end of the printed skin) come from cut/tornLine.ts.
 */
import { coreGap, fibreSkips } from '../../cut/tornLine';
import { mulberry32 } from '../../util/random';

/** Column width of the envelope mesh (mm). */
export const DS = 0.45;

export class Tear {
  readonly n: number;
  /** Torn edge height per column (local mm), valid below `tip`. */
  readonly y: Float32Array;
  readonly gap: Float32Array;
  private skips: Float64Array;
  private wander: Float64Array;
  tip = 0;
  private path = 0;
  private slope = 0;
  private dive = 0;
  private r: () => number;
  /** Largest pull speed seen (mm/s). */
  yank = 0;

  constructor(seed: number, readonly width: number, readonly top: number, readonly skill: number) {
    const n = (this.n = Math.round(width / DS) + 1);
    this.y = new Float32Array(n);
    this.gap = new Float32Array(n);
    this.r = mulberry32(seed);
    this.skips = fibreSkips(seed + 11, n, DS, 0.34 - 0.17 * skill);
    const g = coreGap({ seed: seed + 5, n, ds: DS, coreMm: 1.9 - 0.5 * skill, skipMm: 0.16, pulls: [0, n * 0.3, n * 0.55, n * 0.8].map(Math.floor), normal: () => [0, 1], side: 1.2, widthMm: () => 100 });
    for (let i = 0; i < n; i++) this.gap[i] = g.gap[i];
    const ph = [this.r() * 7, this.r() * 7, this.r() * 7];
    this.wander = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const s = i * DS;
      this.wander[i] = Math.sin(s / 9 + ph[0]) * 0.6 + Math.sin(s / 3.7 + ph[1]) * 0.3 + Math.sin(s / 21 + ph[2]);
    }
  }

  get done(): boolean {
    return this.tip >= this.n;
  }

  start(y: number): void {
    this.path = y;
    this.y[0] = y;
    this.tip = 1;
  }

  /** Move the crack to column `to`. `want` = height the hand asks for, `speed` = pull speed in mm/s. */
  advance(to: number, want: number, speed: number): void {
    this.yank = Math.max(this.yank, speed);
    // (a God-like hand never pulls too fast)
    const rough = this.skill >= 1 ? 0 : Math.min(1, Math.max(0, (speed - 230) / 320));
    while (this.tip < Math.min(to, this.n)) {
      const i = this.tip++;
      // the grain is along x: the crack likes to run straight and only slowly turns towards the hand
      const target = Math.max(-0.55, Math.min(0.55, (want - this.path) / 28));
      this.slope += (target - this.slope) * 0.035;
      // pulled too fast: the crack leaves the grain and dives into the face, then comes back
      if (rough > 0.2 && this.dive === 0 && this.r() < 0.012 * rough) this.dive = -(0.35 + 0.8 * this.r()) * rough;
      if (this.dive !== 0) {
        this.dive *= 0.975;
        if (Math.abs(this.dive) < 0.06) this.dive = 0;
      }
      this.path += (this.slope + this.dive) * DS;
      if (this.dive === 0 && this.path < this.top - 14) this.path += (this.top - 14 - this.path) * 0.012;
      this.path = Math.max(this.top - 34, Math.min(this.top - 3.5, this.path));
      const amp = (1 - this.skill) * 1.3 + 0.2 + rough * 1.6;
      this.y[i] = Math.min(this.top - 2, this.path + this.wander[i] * amp * 0.8 + this.skips[i] * (1 + rough * 2.2));
    }
  }
}
