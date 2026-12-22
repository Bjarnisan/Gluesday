/**
 * The hands of the film (View > Show hands): which cut-out does the work at every moment, and where. They follow the hands the story works
 * the paper with (story.ts), so they are where the paper moves. Loaded only when hands are shown.
 */
import { handsOf, type CutHand } from '../../hands/cut';
import { closeRound, corners, Feel, heightsOf, layFlat, pinchAt, type Heights } from '../../hands/fold';
import type { HandCard } from '../../hands/settings';
import type { PoseId } from '../../hands/shape';
import type { Project, Vec2 } from '../../model/types';
import type { Hand, Marks, Phase } from '../story';

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => ((t = clamp(t)), t * t * (3 - 2 * t));

export interface Moment {
  phase: Phase;
  time: number;
  pos: Float32Array;
  hands: readonly [Hand, Hand];
  marks: Marks | null;
  /** The palm goes over the card once more (story.ts oneMoreStroke). */
  again?: boolean;
}
export type Shown = { i: number; corners: Float32Array }[];

export class FilmHands {
  /** Every cut-out of the film, in the order `at` counts them. */
  readonly pictures: CutHand[] = [];
  private readonly from = new Map<string, number>();
  private readonly feel: [Feel, Feel] = [new Feel(), new Feel()];
  private readonly was: [string, string] = ['', ''];
  private last = 0;
  private released: number | null = null;

  /** `big`: how much larger than a 5 x 7 inch card this one is: its hands are, too. `lefty`: the left hand throws, fetches and smooths. */
  constructor(project: Project, skill: number, card: HandCard, private readonly big: number, private readonly lefty: boolean) {
    for (const pose of ['open', 'flat', 'pinch'] as const) for (const left of [true, false]) {
      this.from.set(`${pose}${left}`, this.pictures.length);
      this.pictures.push(...handsOf(pose, left, project, skill, card));
    }
  }

  at(m: Moment): Shown {
    const b = this.big;
    const pos = m.pos.map((v) => v / b);
    const high = heightsOf(pos);
    let c = [0, 0];
    for (let i = 0; i < pos.length; i += 3) (c[0] += pos[i]), (c[1] += pos[i + 1]);
    c = c.map((v) => v / (pos.length / 3));
    const dt = Math.abs(m.time - this.last);
    this.last = m.time;
    this.feel.forEach((f) => (dt > 0.3 ? f.forget() : f.tick(dt)));
    const out: Shown = [];
    for (const k of [0, 1] as const) for (const q of this.hand(m, k, high, c as Vec2)) {
      for (let i = 0; i < q.corners.length; i += 8) for (let e = 0; e < 3; e++) q.corners[i + e] *= b;
      out.push(q);
    }
    return out;
  }

  private hand(m: Moment, k: 0 | 1, high: Heights, c: Vec2): Shown {
    const b = this.big, h = m.hands[k];
    if (h.on < 0.01) return [];
    let left = k === 0;
    let x = h.x / b, turn = h.turn;
    const y = h.y / b, z = h.z / b, { curl } = h;
    const { marks, phase } = m;
    const flying = phase === 'throw' && !!marks && m.time > marks.release;
    // (one hand leads from the throw on, whichever the maker uses; the other one helps)
    if (this.lefty && phase !== 'squeeze' && phase !== 'open') {
      if (k && flying) this.released ??= x;
      const about = !k ? 0 : flying ? this.released! : phase === 'lie' ? c[0] : null;
      if (about !== null) x = 2 * about - x;
      left = !left;
      turn = -turn;
    }
    const side = left ? 0 : 1;
    const use = (pose: PoseId): { feel: Feel; hands: CutHand[]; first: number } => {
      if (this.was[side] !== pose) (this.was[side] = pose), this.feel[side].forget();
      const first = this.from.get(`${pose}${left}`)!;
      return { feel: this.feel[side], hands: this.pictures.slice(first, first + (pose === 'pinch' ? 2 : 1)), first };
    };
    const f: Vec2 = [-Math.sin(turn), Math.cos(turn)];
    const ahead = 66 * (1 - 0.5 * curl);
    const tip: Vec2 = [x + f[0] * ahead, y + f[1] * ahead];

    if (phase === 'open') {
      // two corners between finger and thumb; let go, across, and hold again
      const go = h.lift ?? 0;
      const { feel, hands, first } = use('pinch');
      const [under, over] = pinchAt(hands[0], { left, turn, high, feel, tip, open: Math.min(1, go * 1.6), lift: 30 * go });
      return [{ i: first, corners: corners(hands[0], under) }, { i: first + 1, corners: corners(hands[1], over) }];
    }
    if (phase === 'smooth') {
      const { feel, hands, first } = use('flat');
      const down = 1 - (z - 7) / 58;
      return [{ i: first, corners: corners(hands[0], layFlat(hands[0], { left, turn, high, feel, at: [x, y], down: clamp(down), lift: 40 * Math.max(0, -down) })) }];
    }
    const { feel, hands, first } = use('open');
    let shut = curl, lift = 0, to = tip;
    if (phase === 'squeeze') lift = 22 * (h.lift ?? 0) + 34 * (1 - ease(m.time / 0.4));
    else if (k && !flying && phase !== 'lie') {
      // round the ball, a little past its middle
      shut = 1;
      to = [c[0] + f[0] * 6, c[1] + f[1] * 6];
    } else if (k && flying) {
      // it opens to let go, and stays up while it follows through
      shut = 0.85 * (1 - ease((m.time - marks!.release) / 0.07));
      lift = Math.max(0, z - 12);
    } else {
      // (on its way: above whatever is there, down only at the end)
      lift = Math.max(0, z - (k ? 24 : 30)) * 0.9;
      if (phase === 'lie' && marks && m.time > marks.taken) (shut = 1), (to = [c[0] + f[0] * 6, c[1] + f[1] * 6]), (lift = 0);
    }
    return [{ i: first, corners: corners(hands[0], closeRound(hands[0], { left, turn, high, feel, tip: to, curl: shut, lift })) }];
  }
}
