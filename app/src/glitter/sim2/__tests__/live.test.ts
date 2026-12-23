/**
 * The one-breath blow that the program plays (cheap wind): what is left per surface and what it costs. Only runs with
 * GLITTER2_LIVE=<file to write>; GLITTER2_SKILLS picks the skills (default 0.5).
 */
import { it } from 'vitest';
import { Blow2, countBySurface } from '../blow2';
import { SURFACES } from '../surfaces';
import { demoCard, lettersCard, patchCard, sprinkle } from '../testCards';
import { cardPic, drawDeposit } from './picture';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;

it.skipIf(!env.GLITTER2_LIVE)(
  'live',
  async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { writeFileSync(p: string, d: string | Uint8Array): void };
    const lines: string[] = [];
    const say = (s: string): void => {
      lines.push(s);
      fs.writeFileSync(env.GLITTER2_LIVE as string, lines.join('\n'));
    };
    const card = env.GLITTER2_CARD === 'demo' ? demoCard() : env.GLITTER2_CARD ? patchCard(env.GLITTER2_CARD) : lettersCard();
    const skills = (env.GLITTER2_SKILLS ?? '0.5').split(',').map(Number);
    for (const skill of skills) {
      for (const strength of (env.GLITTER2_STRENGTHS ?? 'gentle,normal,hard').split(',') as ('gentle' | 'normal' | 'hard')[]) for (const mouthMm of (env.GLITTER2_MOUTH ?? '0').split(',').map(Number)) for (const seed of (env.GLITTER2_SEEDS ?? '11').split(',').map(Number)) {
        const d = sprinkle(card, 5);
        const before = countBySurface(d, card);
        const t0 = performance.now();
        const sim = new Blow2(d, card, { seed, strength, skill, oneBreath: true, ...(mouthMm ? { mouthMm } : {}) }, { wind: 'cheap', track: true, dtMs: Number(env.GLITTER2_DT ?? 4) });
        const t1 = performance.now();
        let tw = 0;
        let tl = 0;
        const anySim = sim as unknown as { letGo(): void; wind: { advance(t: number, dt: number): void } };
        const adv = anySim.wind.advance.bind(anySim.wind);
        anySim.wind.advance = (t, dt) => {
          const a = performance.now();
          adv(t, dt);
          tw += performance.now() - a;
        };
        const lg = anySim.letGo.bind(sim);
        anySim.letGo = () => {
          const a = performance.now();
          lg();
          tl += performance.now() - a;
        };
        let cal = 0;
        {
          const a = performance.now();
          let s = 0;
          for (let i = 0; i < 2e7; i++) s += Math.sqrt(i);
          cal = performance.now() - a + (s > 0 ? 0 : 1);
        }
        let first = -1;
        while (!sim.step()) if (first < 0 && sim.n > 0) first = performance.now() - t1;
        const ms = performance.now() - t1;
        const after = countBySurface(d, card);
        const left = SURFACES.map((s, i) => (before.loose[i] > 200 ? `${s.name} ${((100 * after.loose[i]) / before.loose[i]).toFixed(1)}` : '')).filter(Boolean).join(', ');
        const heldB = before.held.reduce((a, b) => a + b, 0);
        const heldA = after.held.reduce((a, b) => a + b, 0);
        const st = sim.stats;
        if (env.GLITTER2_PIC) {
          const pic = cardPic(card, 8);
          drawDeposit(pic, d, 8);
          fs.writeFileSync(`${env.GLITTER2_PIC}/live-${strength}-${skill}-${mouthMm}.png`, pic.png());
        }
        say(`cal ${cal.toFixed(0)} wind ${tw.toFixed(0)} letGo ${tl.toFixed(0)} skill ${skill} ${strength} seed ${seed} mouth ${mouthMm}: setup ${(t1 - t0).toFixed(0)} ms, first flake after ${first.toFixed(0)} ms, run ${ms.toFixed(0)} ms for ${st.simMs} ms; loose ${st.looseAtStart}, letGo ${st.letGo}, off ${st.offCard}, stripped ${st.stripped}, stuck ${st.stuck}, held ${heldB}->${heldA}, peak moving ${st.peakMoving}, scans ${st.scans}, flake steps ${st.flakeSteps}, spit ${sim.plan.spit.length}\n   left %: all ${((100 * after.loose.reduce((a, b) => a + b, 0)) / Math.max(1, st.looseAtStart)).toFixed(1)}; ${left}`);
      }
    }
  },
  600000,
);
