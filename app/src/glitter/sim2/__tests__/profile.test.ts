/**
 * Cost of the wind experiment: the wind alone and a whole blow, best of three. Only runs with GLITTER2_PROF=<file to write>;
 * GLITTER2_CARDS picks the cards (patch, surfaces, letters).
 */
import { it } from 'vitest';
import { planBlow } from '../breath';
import { Blow2 } from '../blow2';
import { patchCard, sprinkle, surfacesCard, lettersCard } from '../testCards';
import { CheapWind, GridWind } from '../wind';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const CARDS = (env.GLITTER2_CARDS ?? 'patch,surfaces,letters').split(',');
const REPS = Number(env.GLITTER2_REPS ?? 3);

it.skipIf(!env.GLITTER2_PROF)(
  'profile',
  async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { writeFileSync(p: string, d: string): void };
    const lines: string[] = [];
    const say = (s: string): void => {
      lines.push(s);
      fs.writeFileSync(env.GLITTER2_PROF as string, lines.join('\n'));
    };
    const all = { patch: () => patchCard('copy'), surfaces: surfacesCard, letters: lettersCard };
    for (const name of CARDS as (keyof typeof all)[]) {
      const card = all[name]();
      const plan = planBlow(card.wMm, card.hMm, { seed: 11, strength: 'normal', skill: 0.5 });
      for (const mk of [() => new GridWind(card, plan, { cw: 2 }), () => new GridWind(card, plan, { cw: 1 }), () => new CheapWind(card, plan, { cw: 2 })]) {
        let best = 1e9;
        let w = mk();
        for (let rep = 0; rep < REPS; rep++) {
          w = mk();
          const dt = w.cw <= 1 ? 2 : 4;
          const t0 = performance.now();
          for (let t = 0; t < plan.totalMs; t += dt) w.advance(t, dt);
          best = Math.min(best, performance.now() - t0);
        }
        say(`${name} ${w.kind} cw=${w.cw} ${w.nx}x${w.ny} sim ${plan.totalMs} ms: wind only ${best.toFixed(0)} ms`);
      }
      for (const wind of ['grid', 'cheap'] as const) {
        let best = 1e9;
        let stats = '';
        let setup = 1e9;
        for (let rep = 0; rep < REPS; rep++) {
          const d = sprinkle(card, 5);
          const t00 = performance.now();
          const sim = new Blow2(d, card, { seed: 11, strength: 'normal', skill: 0.5 }, { wind });
          const t0 = performance.now();
          sim.run();
          best = Math.min(best, performance.now() - t0);
          setup = Math.min(setup, t0 - t00);
          stats = `flakes ${sim.stats.looseAtStart} steps ${sim.stats.windSteps} flakeSteps ${sim.stats.flakeSteps} scans ${sim.stats.scans}`;
        }
        say(`${name} whole blow ${wind}: ${best.toFixed(0)} ms + setup ${setup.toFixed(0)} ms (${stats})`);
      }
    }
  },
  900000,
);
