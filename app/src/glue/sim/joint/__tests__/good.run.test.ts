/**
 * Runs the slow joint hot glue (good.ts) and SAVES every result as it is done, so nothing is lost and a quick version can
 * be taught by them. Only with GLUE_GOOD_OUT=<folder outside the repository>:
 *   GLUE_GOOD_OUT=<folder> GLUE_GOOD_JOBS="line:1:0.25,line:0.5:0.25,dots:0:0.25" npx vitest run src/glue/sim/joint/__tests__/good.run.test.ts --maxWorkers=1
 * A job is case:skill:cell. A job whose .json exists is skipped. Per job: <case>-<skill>-<cell>.json (sizes, volumes,
 * seed, strands, time) and .height.f32 .land.f32 .end.f32 (and .rest.f32 after a press), row by row, little endian.
 * The inputs are the bench case, the skill and seed 11: the hand and the gun are worked out again from those.
 * GLUE_GOOD_FILM="thetaE=40;slipLog=18" gives the film other numbers (saved in the .json), GLUE_GOOD_TAG=<word> is added to the file names.
 */
import { describe, it } from 'vitest';
import { FLOW_CASES, handFrom, type GlueCase } from '../../bench';
import { CROSS_COLD, CROSS_HOT, DAB, PRESS_EDGE } from '../../film/cases';
import { solveGood } from '../good';
import { JOINT_GUN } from '../params';

const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const OUT = env.GLUE_GOOD_OUT;
/** One log per run (two runs writing one file can fail on Windows). */
const LOG = `${OUT}/log${env.GLUE_GOOD_TAG ? `-${env.GLUE_GOOD_TAG}` : ''}.txt`;
const SHORT: GlueCase = { name: 'short', what: 'A short line, for the test of cell size', w: 44, h: 16, hand: handFrom([{ t: 0, x: 8, y: 8 }, { t: 0.1, trigger: 0.6 }, { t: 0.4, x: 8 }, { t: 1.6, x: 34, trigger: 0.6 }, { t: 1.65, trigger: 0 }, { t: 2, x: 36, z: 1.5 }, { t: 2.4, x: 37, z: 20 }]) };
/** The dab again, with the nozzle held 4 mm up, and with the nozzle rising with the glue: is it the nozzle that presses the dab flat? */
const DAB_HIGH: GlueCase = { ...DAB, name: 'dabhigh', hand: handFrom([{ t: 0, x: 12, y: 12, z: 4, trigger: 0 }, { t: 0.1, trigger: 0.7 }, { t: 0.7, trigger: 0.7 }, { t: 0.76, trigger: 0 }, { t: 1.6, z: 4 }, { t: 2, z: 20 }]) };
const DAB_RISE: GlueCase = { ...DAB, name: 'dabrise', hand: handFrom([{ t: 0, x: 12, y: 12, z: 1.5, trigger: 0 }, { t: 0.1, trigger: 0.7 }, { t: 0.7, z: 4.5, trigger: 0.7 }, { t: 0.76, trigger: 0 }, { t: 1.6, z: 5 }, { t: 2, z: 20 }]) };
const ALL: GlueCase[] = [...FLOW_CASES, DAB, PRESS_EDGE, SHORT, DAB_HIGH, DAB_RISE, CROSS_COLD, CROSS_HOT];
interface Fs { writeFileSync(p: string, d: Uint8Array | string): void; appendFileSync(p: string, d: string): void; existsSync(p: string): boolean; mkdirSync(p: string, o: { recursive: boolean }): void }

describe.skipIf(!OUT)('slow joint hot glue: runs', () => {
  it('runs the jobs', async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as unknown as Fs;
    const proc = (globalThis as unknown as { process: { cpuUsage(): { user: number; system: number } } }).process;
    fs.mkdirSync(OUT!, { recursive: true });
    for (const job of (env.GLUE_GOOD_JOBS ?? 'dab:1:0.25').split(',')) {
      // case:skill:cell[:tag[:film numbers a=1;b=2[:nozzle temperature[:seed]]]]
      const [name, sk, ce, tag = env.GLUE_GOOD_TAG ?? '', filmText = env.GLUE_GOOD_FILM ?? '', hotText = '', seedText = ''] = job.split(':'), skill = Number(sk), cell = Number(ce), seed = seedText ? Number(seedText) : 11;
      const gun = hotText ? { ...JOINT_GUN, hot: Number(hotText) } : undefined;
      const c = ALL.find((q) => q.name === name);
      const stem = `${OUT}/${name}-${sk}-${ce}${tag ? `-${tag}` : ''}`;
      const film = filmText ? Object.fromEntries(filmText.split(';').map((kv) => [kv.split('=')[0], Number(kv.split('=')[1])])) : undefined;
      if (!c || fs.existsSync(`${stem}.json`)) continue;
      fs.appendFileSync(LOG, `start ${job}\n`);
      const t0 = proc.cpuUsage();
      const r = solveGood(c, cell, { skill, seed, film, gun, pressArea: name === 'press-edge' ? PRESS_EDGE.pressArea : undefined, progress: (t) => fs.appendFileSync(LOG, `  ${job} t=${t.toFixed(1)}\n`) });
      const t1 = proc.cpuUsage(), cpu = (t1.user + t1.system - t0.user - t0.system) / 1e6;
      const bytes = (a: Float32Array): Uint8Array => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
      fs.writeFileSync(`${stem}.height.f32`, bytes(r.height));
      fs.writeFileSync(`${stem}.land.f32`, bytes(r.landTemp));
      fs.writeFileSync(`${stem}.end.f32`, bytes(r.endTemp));
      if (r.rest) fs.writeFileSync(`${stem}.rest.f32`, bytes(r.rest));
      let top = 0, cells = 0;
      for (let k = 0; k < r.height.length; k++) { if (r.height[k] > top) top = r.height[k]; if (r.height[k] > 0.02) cells++; }
      fs.writeFileSync(`${stem}.json`, JSON.stringify({ case: name, skill, seed, cell, film, hot: gun?.hot, w: r.w, h: r.h, cpuSeconds: cpu, simSeconds: r.seconds, steps: r.steps, volumeIn: r.volumeIn, volumeOut: r.volumeOut, onNozzle: r.onNozzle, lost: r.lost, made: r.mended, top, areaMm2: cells * cell * cell, pressGap: r.pressGap, pressForce: r.pressForce, strands: r.strands, bubbles: r.bubbles }));
      fs.appendFileSync(LOG, `done ${job}: ${cpu.toFixed(0)} s cpu, top ${top.toFixed(2)} mm, area ${(cells * cell * cell).toFixed(1)} mm2, in ${r.volumeIn.toFixed(1)} out ${r.volumeOut.toFixed(1)} nozzle ${r.onNozzle.toFixed(1)} lost ${r.lost.toFixed(1)}\n`);
    }
  }, 6 * 3600_000);
});
