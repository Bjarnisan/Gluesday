/**
 * EXAMPLES for a question to the owner, "should you see real hands when the card is crumpled?". Off, and nothing in the program turns
 * them on: only a script that records them calls showHands() (handsShown.ts). They show the crumpling alone, from the first grip until the hands let go of the
 * ball, on an exact clock, so that the same moment of the same crumpling can be compared.
 */
import type { Project } from '../../model/types';
import { ballRadius, type Hand, type StoryFrame } from '../story';
import { handsShown } from './handsShown';
import { cutHand, heightsOf, layHand } from './paperHands';
import { between, type Stage, type StageView } from './stage';

/** After the last press they stay for a moment, and go. */
const HOLD_S = 0.25, GO_S = 0.75, REST_S = 0.5;
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export async function playExample(o: {
  stage: Stage; view(): StageView; frames: readonly StoryFrame[]; ball(): { time: number; bend: Uint32Array; peak: Float32Array } | null; lines(): { width: number; height: number; data: Uint8Array } | null;
  size: { w: number; h: number }; project: Project; skill: number; seed: number; stopped(): boolean; frame(): Promise<number>; shown(): void; started(): void;
}): Promise<void> {
  const { stage, frames } = o;
  const shown = handsShown();
  while ((!o.ball() || !o.lines()) && !o.stopped()) await new Promise((r) => setTimeout(r, 30));
  const ball = o.ball();
  if (!ball) return;
  const cut = shown === 'paper' ? [cutHand(true, o.project, o.skill, o.seed + 3), cutHand(false, o.project, o.skill, o.seed + 40)] : [];
  if (cut.length) stage.setBits(cut);
  const R = ballRadius(o.size.w, o.size.h);
  o.started();
  let last = await o.frame(), t = 0, at = 0, folded = false, lifted = false;
  while (!o.stopped() && t < ball.time + HOLD_S + GO_S + REST_S) {
    const now = await o.frame();
    t += Math.min(0.05, (now - last) / 1000);
    last = now;
    const film = Math.min(t, ball.time);
    while (at + 2 < frames.length && frames[at + 1].time <= film) at++;
    const a = frames[at], b = frames[at + 1];
    const pose = between(a, b, Math.min(1, Math.max(0, (film - a.time) / (b.time - a.time))));
    if (!folded && film >= ball.time - 0.1) (folded = true), stage.setFolds(ball.bend, ball.peak), stage.setLines(o.lines()!);
    // ---- they let go: up, and back to where they came from
    const go = ease((t - ball.time - HOLD_S) / GO_S);
    const hands = pose.hands.map((q, i): Hand => ({ ...q, x: q.x + (i ? 1 : -1) * 250 * go, y: q.y - 150 * go, z: q.z + 60 * go, curl: q.curl * (1 - 0.8 * go), on: go < 1 ? q.on : 0 })) as [Hand, Hand];
    if (shown === 'paper') {
      const high = heightsOf(pose.pos);
      const cards = hands.flatMap((q, i) => {
        if (q.on < 0.01) return [];
        const lift = 24 * (q.lift ?? 0) + 70 * ease((t - ball.time - HOLD_S) / (GO_S * 0.5)) + 30 * (1 - ease(film / 0.4));
        return [{ i, corners: layHand(cut[i], q, high, lift * Math.max(1, R / 29.5)) }];
      });
      stage.draw({ pos: pose.pos, hands: null, cards }, o.view());
    } else stage.draw({ pos: pose.pos, hands: shown === 'pale' ? hands : null, pale: shown === 'pale' }, o.view());
    stage.canvas.style.opacity = String(Math.min(1, t / 0.2));
    if (!lifted && t >= 0.42) (lifted = true), o.shown();
  }
  while (!o.stopped()) await new Promise((r) => setTimeout(r, 50));
}
