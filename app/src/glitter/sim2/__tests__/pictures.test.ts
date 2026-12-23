/**
 * Writes the pictures, film frames and tables of the wind experiment. Only runs with GLITTER2_OUT=<folder>;
 * GLITTER2_WHAT picks the parts (table, strips, wind, film-surfaces, film-letters, again; default: table,strips,wind).
 */
import { describe, expect, it } from 'vitest';
import { cloneDeposit, type Deposit } from '../../deposit/format';
import { blowNow } from '../../sim/run';
import { emptyField, finishField } from '../../sim/field';
import type { Strength } from '../../sim/blowDir';
import { glitterSkillEffects } from '../../skill';
import { Blow2, countBySurface } from '../blow2';
import { fieldOfCard, type Card2 } from '../card';
import { planBlow } from '../breath';
import { SURF, SURFACES } from '../surfaces';
import { lettersCard, patchCard, sprinkle, STRIPS, surfacesCard } from '../testCards';
import { CheapWind, GridWind } from '../wind';
import { cardPic, drawDeposit, drawMoving, Pic, Streaks, windPic } from './picture';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const OUT = env.GLITTER2_OUT;
const WHAT = (env.GLITTER2_WHAT ?? 'table,strips,wind').split(',');
const STRENGTHS: Strength[] = ['gentle', 'normal', 'hard'];

interface Fs {
  writeFileSync(p: string, d: Uint8Array | string): void;
  mkdirSync(p: string, o: { recursive: boolean }): void;
}
const fsOf = async (): Promise<Fs> => (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs;

/** The old cling class (skill.ts CLING_MULT) nearest to a surface: all today's blow can tell apart. */
const CLING_OF: Record<string, number> = { copy: 0, card: 0, watercolor: 2, glossy: 4, foil: 4, tape: 5, tapeedge: 5, sticker: 4, dryglue: 0, wax: 0, tissue: 1, cardboard: 3 };
const fieldFor = (c: Card2) => fieldOfCard(c, (s) => CLING_OF[SURFACES[s].id] ?? 0, emptyField, finishField);

function today(card: Card2, d: Deposit, seed: number, strength: Strength, dirDeg = 0): Deposit {
  return blowNow(d, fieldFor(card), { seed, strength, effects: glitterSkillEffects(0.5), dirDeg }).deposit;
}
const total = (a: Int32Array): number => a.reduce((s, x) => s + x, 0);

describe.skipIf(!OUT)('sim2 pictures', () => {
  it.skipIf(!WHAT.includes('table'))(
    'retention table',
    async () => {
      const fs = await fsOf();
      const seeds = [5, 6, 7];
      const lines: string[] = ['| Surface | Today G / N / H | Grid wind G / N / H | Cheap wind G / N / H |', '|---|---|---|---|'];
      const json: Record<string, Record<string, number[]>> = {};
      for (const { surf } of STRIPS) {
        const cells: Record<string, number[]> = { today: [], grid: [], cheap: [], heldToday: [], heldGrid: [] };
        for (const strength of STRENGTHS) {
          const acc = { today: 0, grid: 0, cheap: 0, heldToday: 0, heldGrid: 0 };
          for (const seed of seeds) {
            const card = patchCard(surf);
            const d0 = sprinkle(card, seed);
            const before = countBySurface(d0, card);
            const b = total(before.loose);
            const t = countBySurface(today(card, cloneDeposit(d0), seed + 100, strength), card);
            acc.today += total(t.loose) / b;
            acc.heldToday += total(t.held) / Math.max(1, total(before.held));
            for (const wind of ['grid', 'cheap'] as const) {
              const d = cloneDeposit(d0);
              new Blow2(d, card, { seed: seed + 100, strength, skill: 0.5 }, { wind }).run();
              const a = countBySurface(d, card);
              acc[wind] += total(a.loose) / b;
              if (wind === 'grid') acc.heldGrid += total(a.held) / Math.max(1, total(before.held));
            }
          }
          for (const k of Object.keys(acc) as (keyof typeof acc)[]) cells[k].push((100 * acc[k]) / seeds.length);
        }
        json[surf] = cells;
        const f = (a: number[]): string => a.map((v) => v.toFixed(v < 10 ? 1 : 0)).join(' / ');
        const name = surf === 'wetglue' ? 'Wet glue (loose on and beside it)' : SURFACES[SURF[surf]].name;
        lines.push(`| ${name} | ${f(cells.today)} | ${f(cells.grid)} | ${f(cells.cheap)} |`);
        if (surf === 'wetglue') lines.push(`| Wet glue (held flakes, % of before) | ${f(cells.heldToday)} | ${f(cells.heldGrid)} | |`);
        console.log(lines[lines.length - 1]);
      }
      fs.writeFileSync(`${OUT}/retention.md`, lines.join('\n') + '\n');
      fs.writeFileSync(`${OUT}/retention.json`, JSON.stringify(json, null, 1));
      expect(lines.length).toBeGreaterThan(5);
    },
    900000,
  );

  it.skipIf(!WHAT.includes('strips'))(
    'strips: today and new, gentle normal hard',
    async () => {
      const fs = await fsOf();
      for (const [name, card, s] of [['surfaces', surfacesCard(), 5], ['letters', lettersCard(), 7]] as const) {
        const base = cardPic(card, s);
        const d0 = sprinkle(card, 5);
        const rows: [string, Deposit][] = [['BEFORE THE BLOW', d0]];
        for (const st of STRENGTHS) rows.push([`TODAY - ${st}`, today(card, cloneDeposit(d0), 105, st)]);
        for (const wind of ['grid', 'cheap'] as const) {
          for (const st of STRENGTHS) {
            const d = cloneDeposit(d0);
            const sim = new Blow2(d, card, { seed: 105, strength: st, skill: 0.5 }, { wind }).run();
            rows.push([`NEW - ${wind} wind - ${st} - ${Math.round((100 * (sim.stats.looseAtStart - sim.stats.offCard)) / sim.stats.looseAtStart)}% left on the card`, d]);
          }
        }
        const band = 14;
        const cols = name === 'surfaces' ? 1 : 2;
        const nr = Math.ceil(rows.length / cols);
        const out = new Pic(cols * (base.w + 8) + 8, nr * (base.h + band + 4) + 8, [250, 250, 250]);
        rows.forEach(([label, d], k) => {
          const p = new Pic(base.w, base.h);
          p.blit(base, 0, 0);
          drawDeposit(p, d, s);
          const ox = 8 + (k % cols) * (base.w + 8);
          const oy = 6 + Math.floor(k / cols) * (base.h + band + 4);
          out.text(label, ox, oy + 2);
          out.blit(p, ox, oy + band);
          if (k === 0 || k === 2 || k === 5 || k === 8) fs.writeFileSync(`${OUT}/${name}-${['before', '', 'today-normal', '', '', 'grid-normal', '', '', 'cheap-normal'][k]}.png`, p.png());
        });
        fs.writeFileSync(`${OUT}/${name}-strips.png`, out.png());
      }
    },
    900000,
  );

  it.skipIf(!WHAT.includes('again'))(
    'blowing again from another side',
    async () => {
      const fs = await fsOf();
      const card = lettersCard();
      const s = 7;
      const base = cardPic(card, s);
      const d = sprinkle(card, 5);
      const shots: [string, Deposit][] = [];
      const lines: string[] = [];
      for (const [label, dir] of [['1 NORMAL, TOWARDS THE TOP', 0], ['2 AGAIN FROM THE LEFT, TOWARDS THE RIGHT', 90], ['3 AGAIN, TOWARDS THE BOTTOM', 180]] as const) {
        const sim = new Blow2(d, card, { seed: 300 + dir, strength: 'normal', skill: 0.5, dirDeg: dir }, { wind: 'grid' }).run();
        shots.push([`${label} - ${sim.stats.looseAtStart - sim.stats.offCard} FLAKES LEFT`, cloneDeposit(d)]);
        lines.push(`${label}: start ${sim.stats.looseAtStart} left ${sim.stats.looseAtStart - sim.stats.offCard}`);
      }
      const out = new Pic(base.w + 16, shots.length * (base.h + 18) + 8, [250, 250, 250]);
      shots.forEach(([label, dd], k) => {
        const p = new Pic(base.w, base.h);
        p.blit(base, 0, 0);
        drawDeposit(p, dd, s);
        out.text(label, 8, 8 + k * (base.h + 18));
        out.blit(p, 8, 20 + k * (base.h + 18));
      });
      fs.writeFileSync(`${OUT}/letters-again.png`, out.png());
      fs.writeFileSync(`${OUT}/again.txt`, lines.join('\n'));
      console.log(lines.join('\n'));
    },
    900000,
  );

  it.skipIf(!WHAT.includes('wind'))(
    'the wind: grid 1 mm, grid 2 mm, cheap',
    async () => {
      const fs = await fsOf();
      const card = lettersCard();
      const s = 7;
      const plan = planBlow(card.wMm, card.hMm, { seed: 105, strength: 'normal', skill: 0.5 });
      const br = plan.breaths[1];
      const tShot = br.t0 + 0.45 * (br.t1 - br.t0);
      const winds = [new GridWind(card, plan, { cw: 1 }), new GridWind(card, plan, { cw: 2 }), new CheapWind(card, plan, { cw: 2 })];
      const labels = ['GRID FLOW 1 MM / 2 MS', 'GRID FLOW 2 MM / 4 MS', 'CHEAP: FORMULA + CURL NOISE'];
      const pics: Pic[] = [];
      // time-mean speed on the 2 mm cells over the second breath, for the difference figure
      const means: Float32Array[] = [];
      winds.forEach((w) => {
        const dt = w.cw <= 1 ? 2 : 4;
        const nx2 = Math.ceil((card.wMm + 16) / 2);
        const ny2 = Math.ceil((card.hMm + 16) / 2);
        const mean = new Float32Array(nx2 * ny2);
        let n = 0;
        let shot = false;
        for (let t = 0; t < br.t1; t += dt) {
          w.advance(t, dt);
          if (t >= br.t0 + 100) {
            n++;
            for (let j = 0; j < w.ny; j++) for (let i = 0; i < w.nx; i++) {
              const c = j * w.nx + i;
              const q = Math.min(ny2 - 1, Math.floor((j * w.cw) / 2)) * nx2 + Math.min(nx2 - 1, Math.floor((i * w.cw) / 2));
              mean[q] += Math.sqrt(w.ux[c] * w.ux[c] + w.uy[c] * w.uy[c]) * (w.cw <= 1 ? 0.25 : 1);
            }
          }
          if (!shot && t >= tShot) {
            shot = true;
            pics.push(windPic(card, w, s));
          }
        }
        for (let i = 0; i < mean.length; i++) mean[i] /= n;
        means.push(mean);
      });
      const rms = (a: Float32Array, b: Float32Array): string => {
        let s2 = 0;
        let m = 0;
        for (let i = 0; i < a.length; i++) {
          s2 += (a[i] - b[i]) * (a[i] - b[i]);
          m += a[i];
        }
        return `${Math.sqrt(s2 / a.length).toFixed(2)} m/s rms (mean speed ${(m / a.length).toFixed(2)})`;
      };
      const note = `mean speed over breath 2, against grid 1 mm: grid 2 mm ${rms(means[0], means[1])}; cheap ${rms(means[0], means[2])}`;
      console.log(note);
      const out = new Pic(pics.length * (pics[0].w + 8) + 8, pics[0].h + 28, [250, 250, 250]);
      pics.forEach((p, k) => {
        out.text(labels[k], 8 + k * (p.w + 8), 6);
        out.blit(p, 8 + k * (p.w + 8), 20);
      });
      fs.writeFileSync(`${OUT}/wind-compare.png`, out.png());
      fs.writeFileSync(`${OUT}/wind-compare.txt`, note);
    },
    900000,
  );

  for (const which of ['surfaces', 'letters'] as const) {
    it.skipIf(!WHAT.includes(`film-${which}`))(
      `film frames: ${which}`,
      async () => {
        const fs = await fsOf();
        const card = which === 'surfaces' ? surfacesCard() : lettersCard();
        const s = which === 'surfaces' ? 6 : 8;
        const base = cardPic(card, s);
        const d = sprinkle(card, 5);
        const streaks = new Streaks(card, which === 'surfaces' ? 1800 : 1500);
        fs.mkdirSync(`${OUT}/film-${which}-wind`, { recursive: true });
        fs.mkdirSync(`${OUT}/film-${which}-plain`, { recursive: true });
        let n = 0;
        const frameMs = 1000 / 120;
        const strength = (env.GLITTER2_STRENGTH ?? 'normal') as Strength;
        const sim = new Blow2(d, card, { seed: 105, strength, skill: 0.5 }, {
          wind: 'grid',
          cw: 1,
          dtMs: 2,
          frameMs,
          onFrame: (b) => {
            const p = new Pic(base.w, base.h + 16, [250, 250, 250]);
            p.blit(base, 0, 16);
            const q = new Pic(base.w, base.h);
            q.blit(base, 0, 0);
            drawDeposit(q, b.deposit, s);
            const plain = new Pic(base.w, base.h + 16, [250, 250, 250]);
            const label = `${strength} blow   ${(b.tMs / 1000).toFixed(2)} s   4x slowed   ${b.stats.looseAtStart - b.stats.offCard} flakes on the card`;
            plain.blit(q, 0, 16);
            const pm = new Pic(base.w, base.h);
            pm.blit(q, 0, 0);
            drawMoving(pm, b, s);
            plain.blit(pm, 0, 16);
            plain.text(label, 6, 4);
            streaks.draw(pm, b.wind, s, frameMs);
            p.blit(pm, 0, 16);
            p.text(label + '   wind: blue streaks', 6, 4);
            const id = String(n++).padStart(4, '0');
            fs.writeFileSync(`${OUT}/film-${which}-wind/${id}.png`, p.png());
            fs.writeFileSync(`${OUT}/film-${which}-plain/${id}.png`, plain.png());
          },
        });
        sim.run();
        console.log(`${which}: ${n} frames, ${JSON.stringify(sim.stats)}`);
      },
      1800000,
    );
  }
});
