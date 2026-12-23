/**
 * The blow as the program runs and shows it (GLU-157): one breath over the card on the cheap wind (wind.ts), worked out a
 * frame at a time, so that whoever shows it can draw the very run that makes the result.
 *
 * A job is a scene, the deposits of the glitter layers that are blown, and the blow. All layers are stepped together (the
 * same breath passes over them). Every FRAME_MS of simulated time `next()` gives a frame:
 *   - `flakes`: the flakes that are moving now, at most FLY_MAX of them (when more are in the air, the ones whose own hash
 *     is below a share: the same flakes from frame to frame). x, y, z (mm), vx, vy (mm/ms) each;
 *   - `tag`: per flake `layer << 24 | lattice << 20 | sliding << 19 | how many fly as this one (1..7) << 16 | 16 bits of its hash` (a name to tell flakes apart);
 *   - `slots` / `vals`: per layer the deposit slots that changed since the last frame (`lattice << 24 | slot`) and their
 *     new bytes: applied to a copy of the deposit they give the resting glitter of that moment;
 *   - `gone`: flakes that left the card in this frame (x, y, z, vx, vy, lattice + 16 x layer + 4096 x how many), a sample of them.
 * The frames never change the run: with or without anybody looking, the same job gives the same bytes.
 * Pure and DOM-free (it runs in a worker, glitter/blow.worker.ts, or in slices on the page).
 */
import { depositCounts, encodeDeposit } from '../deposit/format';
import { depositForJob, sceneToFieldSpec } from '../sim/sceneField';
import { buildField } from '../sim/field';
import type { SimOutcome, SimScene } from '../simPort';
import type { Strength } from '../sim/blowDir';
import { Blow2 } from './blow2';
import { cardOfField, surfRings, type Card2 } from './card';
import { SURF, surfaceOfPaper } from './surfaces';

export const FRAME_MS = 16;
/** The time step of the run (ms). The bench of round 1 used 4; at 8 the blow leaves the same within a few per cent and costs half. */
const STEP_MS = 8;
export const FLY_MAX = 7000;
const GONE_MAX = 1500;

export interface LiveLayer {
  deposit: Uint8Array;
  seed: number;
}

export interface LiveJob {
  scene: SimScene;
  layers: LiveLayer[];
  strength: Strength;
  dirDeg: number;
  skill: number;
}

export interface LiveFrame {
  /** Simulated time of this frame (ms). */
  t: number;
  /** Flakes in `flakes` (5 numbers each) and how many are moving in all. */
  n: number;
  moving: number;
  flakes: Float32Array;
  tag: Uint32Array;
  slots: Uint32Array[];
  vals: Uint8Array[];
  gone: Float32Array;
  /** The breath at this moment: where it aims (card mm) and how hard (0..1 of this blow's strongest), null between puffs. */
  aim: [number, number, number] | null;
  last: boolean;
}

let kept: { key: string; card: Card2 } | null = null;

/**
 * The card of a scene as the blow sees it: heights, surfaces, wet glue. The last one is kept, so that a blow on a card
 * that was got ready (the worker's `prepare`, sent when the Blow step is taken up) starts without building it again.
 */
export function cardOfScene(scene: SimScene): Card2 {
  const key = JSON.stringify(scene);
  if (kept && kept.key === key) return kept.card;
  const card = cardOfField(buildField(sceneToFieldSpec(scene)), SURF.card);
  // the field only knows cling classes: every piece gets the surface of its own paper, lowest first
  for (const pc of [...scene.pieces].sort((a, b) => a.order - b.order)) surfRings(card, pc.rings as [number, number][][], pc.tape ? SURF.tape : surfaceOfPaper(pc.paperId));
  kept = { key, card };
  return card;
}

export class LiveRun {
  readonly sims: Blow2[];
  /** Length of the breath (ms of simulated time); the run goes on a little after it. */
  readonly breathMs: number;
  done = false;
  /** What the setting up took (ms, for the cost figures; 0 where there is no clock): the card's field, then the layers. */
  readonly setupMs: [number, number] = [0, 0];
  private readonly per: number;

  readonly job: LiveJob;

  constructor(job: LiveJob) {
    this.job = job;
    const clock = (): number => (typeof performance !== 'undefined' ? performance.now() : 0);
    const t0 = clock();
    const card = cardOfScene(job.scene);
    const t1 = clock();
    this.sims = job.layers.map(
      (l) => new Blow2(depositForJob(l.deposit, job.scene), card, { seed: l.seed, strength: job.strength, dirDeg: job.dirDeg, skill: job.skill, oneBreath: true }, { wind: 'cheap', track: true, dtMs: STEP_MS }),
    );
    this.setupMs = [Math.round(t1 - t0), Math.round(clock() - t1)];
    this.breathMs = this.sims.length ? this.sims[0].plan.totalMs : 0;
    this.per = Math.max(1, Math.round(FRAME_MS / STEP_MS));
    if (!this.sims.length) this.done = true;
  }

  /** Steps every layer by one frame and says what there is to see. `quiet`: nobody looks (no flake lists are made). */
  next(quiet = false): LiveFrame | null {
    if (this.done) return null;
    let all = true;
    let moving = 0;
    for (const s of this.sims) {
      for (let i = 0; i < this.per && !s.done; i++) s.step();
      if (!s.done) all = false;
      moving += s.n;
    }
    this.done = all;
    const t = Math.max(...this.sims.map((s) => s.tMs));
    if (quiet) {
      for (const s of this.sims) s.dirty.length = s.gone.length = 0;
      return { t, n: 0, moving, flakes: new Float32Array(0), tag: new Uint32Array(0), slots: [], vals: [], gone: new Float32Array(0), aim: null, last: all };
    }
    // more in the air than can be drawn: the flakes whose hash is below this share (the same ones in every frame)
    const share = moving > FLY_MAX ? Math.floor((FLY_MAX / moving) * 4096) : 4096;
    const flakes = new Float32Array(Math.min(moving, FLY_MAX + 2048) * 5);
    const tag = new Uint32Array(flakes.length / 5);
    let n = 0;
    const slots: Uint32Array[] = [];
    const vals: Uint8Array[] = [];
    let goneN = 0;
    for (const s of this.sims) goneN += s.gone.length / 6;
    const goneShare = goneN > GONE_MAX ? GONE_MAX / goneN : 1;
    const gone: number[] = [];
    this.sims.forEach((s, layer) => {
      for (let k = 0; k < s.n && n < tag.length; k++) {
        const h = s.fh[k];
        if ((h >>> 20) >= share) continue;
        flakes[n * 5] = s.px[k];
        flakes[n * 5 + 1] = s.py[k];
        flakes[n * 5 + 2] = s.pz[k] - s.groundAt(s.px[k], s.py[k]);
        flakes[n * 5 + 3] = s.vx[k];
        flakes[n * 5 + 4] = s.vy[k];
        tag[n++] = ((layer & 255) << 24) | ((s.fl[k] & 15) << 20) | (s.st[k] ? 1 << 19 : 0) | (Math.min(7, s.wt[k]) << 16) | (h & 0xffff);
      }
      const m = s.dirty.length / 2;
      const sl = new Uint32Array(m);
      const va = new Uint8Array(m);
      for (let i = 0; i < m; i++) {
        const li = s.dirty[2 * i];
        const k = s.dirty[2 * i + 1];
        sl[i] = (li << 24) | k;
        va[i] = s.deposit.lattices[li].data[k];
      }
      s.dirty.length = 0;
      slots.push(sl);
      vals.push(va);
      const g = s.gone;
      let acc = 0;
      for (let i = 0; i < g.length; i += 6) {
        acc += goneShare;
        if (acc < 1) continue;
        acc -= 1;
        gone.push(g[i], g[i + 1], g[i + 2], g[i + 3], g[i + 4], (g[i + 5] % 4096) + 16 * layer + 4096 * Math.floor(g[i + 5] / 4096));
      }
      g.length = 0;
    });
    const pose = this.sims[0].pose();
    const aim: [number, number, number] | null = pose && pose.u0 > 0 ? [pose.ax, pose.ay, pose.u0 / this.sims[0].plan.u0] : null;
    return { t, n, moving, flakes: n * 5 === flakes.length ? flakes : flakes.slice(0, n * 5), tag: n === tag.length ? tag : tag.slice(0, n), slots, vals, gone: Float32Array.from(gone), aim, last: all };
  }

  /** The result (when done): the new deposit of every layer. */
  outcomes(): SimOutcome[] {
    return this.sims.map((s) => {
      const c = depositCounts(s.deposit);
      return { bytes: encodeDeposit(s.deposit), inks: s.deposit.lattices.map((l) => l.key), stats: { held: c.held, stray: c.loose, seam: c.caught, offCard: s.deposit.offCard } };
    });
  }
}

/** The buffers of a frame (to hand it from a worker to the page without copying). */
export function frameBuffers(f: LiveFrame): ArrayBuffer[] {
  return [f.flakes.buffer, f.tag.buffer, f.gone.buffer, ...f.slots.map((s) => s.buffer), ...f.vals.map((v) => v.buffer)] as ArrayBuffer[];
}
