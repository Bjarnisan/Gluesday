/**
 * The quick joint hot glue against SAVED results of the slow one (see good.run.test.ts), and its speed.
 * Only with GLUE_GOOD_OUT=<folder with the saved results>:
 *   GLUE_GOOD_OUT=<folder> GLUE_QUICK_JOBS="dots-1-0.25-e,line-0.5-0.25-e" npx vitest run src/glue/sim/joint/__tests__/quick.run.test.ts --maxWorkers=1
 * Per job the quick result is saved beside the slow one as <job>-q.json and <job>-q.height.f32 (the renderer reads both), and
 * one line of numbers goes to <folder>/quick.txt.
 */
import { describe, it } from 'vitest';
import { FLOW_CASES, handFrom, type GlueCase } from '../../bench';
import { CROSS_COLD, CROSS_HOT, DAB, PRESS_EDGE } from '../../film/cases';
import { compare, glint, solveQuick } from '../quick';

const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const OUT = env.GLUE_GOOD_OUT;
const SHORT: GlueCase = { name: 'short', what: 'A short line', w: 44, h: 16, hand: handFrom([{ t: 0, x: 8, y: 8 }, { t: 0.1, trigger: 0.6 }, { t: 0.4, x: 8 }, { t: 1.6, x: 34, trigger: 0.6 }, { t: 1.65, trigger: 0 }, { t: 2, x: 36, z: 1.5 }, { t: 2.4, x: 37, z: 20 }]) };
const ALL: GlueCase[] = [...FLOW_CASES, DAB, PRESS_EDGE, SHORT, CROSS_COLD, CROSS_HOT];
interface Fs { writeFileSync(p: string, d: Uint8Array | string): void; readFileSync(p: string): Uint8Array; existsSync(p: string): boolean }

describe.skipIf(!OUT)('quick joint hot glue against saved slow results', () => {
  it('compares and times', async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as unknown as Fs;
    if (env.GLUE_QUICK_TUNE) {
      // the rule is tuned on God-like results only: the dab, the long line, the five dots
      const load = (job: string): { c: GlueCase; slow: Float32Array; w: number } => {
        const j = JSON.parse(new TextDecoder().decode(fs.readFileSync(`${OUT}/${job}.json`))) as { case: string; w: number };
        const raw = fs.readFileSync(`${OUT}/${job}.height.f32`);
        return { c: ALL.find((q) => q.name === j.case)!, slow: new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), w: j.w };
      };
      const set = env.GLUE_QUICK_TUNE.split(',').map(load), lines: string[] = [];
      for (const shape of [0.315]) for (const cap of [2.9]) for (const bead of [1, 0.95, 0.9, 0.85, 0.8]) {
        const rs = set.map((s) => compare(solveQuick(s.c, 0.25, { skill: 1, seed: 11, shape, cap, bead }).height, s.slow, s.w, 0.25));
        lines.push(`shape ${shape} cap ${cap} bead ${bead}: ` + rs.map((r) => `${((r.topQuick / r.topSlow - 1) * 100).toFixed(0)} % ${r.outline.toFixed(2)} mm`).join(' | '));
      }
      fs.writeFileSync(`${OUT}/quick-tune.txt`, lines.join('\n') + '\n');
      return;
    }
    const out: string[] = [];
    for (const job of (env.GLUE_QUICK_JOBS ?? '').split(',').filter(Boolean)) {
      const stem = `${OUT}/${job}`;
      if (!fs.existsSync(`${stem}.json`)) { out.push(`${job}: slow result not there`); continue; }
      const j = JSON.parse(new TextDecoder().decode(fs.readFileSync(`${stem}.json`))) as { case: string; skill: number; seed: number; cell: number; w: number; h: number };
      const c = ALL.find((q) => q.name === j.case);
      if (!c) { out.push(`${job}: case unknown`); continue; }
      const raw = fs.readFileSync(`${stem}.height.f32`), slow = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
      const t0 = performance.now(), q = solveQuick(c, j.cell, { skill: j.skill, seed: j.seed, settle: env.GLUE_QUICK_SETTLE === undefined ? undefined : Number(env.GLUE_QUICK_SETTLE) }), ms = performance.now() - t0;
      if (q.w !== j.w || q.h !== j.h) { out.push(`${job}: sizes differ`); continue; }
      const r = compare(q.height, slow, j.w, j.cell), gq = glint(q.height, j.w, j.cell), gs = glint(slow, j.w, j.cell);
      let vs = 0, vq = 0;
      for (let k = 0; k < slow.length; k++) { vs += slow[k]; vq += q.height[k]; }
      out.push(`${job}: top quick ${r.topQuick.toFixed(2)} slow ${r.topSlow.toFixed(2)} mm (${((r.topQuick / r.topSlow - 1) * 100).toFixed(0)} %), outline ${r.outline.toFixed(2)} mm, glint quick ${gq.longest.toFixed(0)}/${gq.mean.toFixed(1)} slow ${gs.longest.toFixed(0)}/${gs.mean.toFixed(1)}, area quick ${r.areaQuick.toFixed(0)} slow ${r.areaSlow.toFixed(0)} mm2, volume quick ${(vq * j.cell * j.cell).toFixed(0)} slow ${(vs * j.cell * j.cell).toFixed(0)} mm3, fit ${q.fit.toFixed(2)}, ${ms.toFixed(1)} ms`);
      let top = 0;
      for (let k = 0; k < q.height.length; k++) if (q.height[k] > top) top = q.height[k];
      fs.writeFileSync(`${stem}-q.height.f32`, new Uint8Array(q.height.buffer, q.height.byteOffset, q.height.byteLength));
      fs.writeFileSync(`${stem}-q.json`, JSON.stringify({ case: j.case, skill: j.skill, seed: j.seed, cell: j.cell, w: q.w, h: q.h, top, quick: true, strands: q.strands, bubbles: q.bubbles }));
    }
    const stroke: GlueCase = { name: 'stroke10', what: '10 cm', w: 120, h: 20, hand: handFrom([{ t: 0, x: 10, y: 10 }, { t: 0.1, trigger: 0.6 }, { t: 0.4, x: 10 }, { t: 5, x: 110, trigger: 0.6 }, { t: 5.05, trigger: 0 }, { t: 5.5, x: 111, z: 20 }]) };
    // times: the clock on the wall (best of 9, the machine is shared) and the processor time of this process (30 strokes)
    const proc = (globalThis as unknown as { process: { cpuUsage(): { user: number; system: number } } }).process;
    const cpuMs = (): number => { const u = proc.cpuUsage(); return (u.user + u.system) / 1000; };
    for (const cell of [0.25, 0.125]) {
      let best = 1e9;
      for (let k = 0; k < 9; k++) { const t0 = performance.now(); solveQuick(stroke, cell, { skill: 0.5, seed: 3 + k }); best = Math.min(best, performance.now() - t0); }
      const c0 = cpuMs(), w0 = performance.now();
      for (let k = 0; k < 30; k++) solveQuick(stroke, cell, { skill: k % 3 === 0 ? 0 : 0.5, seed: 100 + k });
      out.push(`10 cm stroke, ${cell} mm cells: best ${best.toFixed(1)} ms on the wall; 30 strokes (a card; 20 Weekend crafter, 10 Daycare): ${(cpuMs() - c0).toFixed(0)} ms of processor, ${(performance.now() - w0).toFixed(0)} ms on the wall`);
    }
    fs.writeFileSync(`${OUT}/${env.GLUE_QUICK_FILE ?? 'quick.txt'}`, out.join('\n') + '\n');
  }, 3600_000);
});
