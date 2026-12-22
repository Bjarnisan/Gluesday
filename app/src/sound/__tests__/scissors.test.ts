import { describe, expect, it } from 'vitest';
import { peakOf, SR } from '../dsp';
import { eventsFrom } from '../filmSound';
import { inTurn, loadBlades, SCISSOR_FILES } from '../scissors';
import { snipLead, synth } from '../synth';

// node:fs without @types/node (the app tsconfig is browser-only)
const fsName = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsName)) as { readdirSync(p: string): string[]; readFileSync(p: string): Uint8Array };
const bytesOf = (file: string): ArrayBuffer => new Uint8Array(fs.readFileSync(`public/sounds/${file}`)).buffer;
const fromDisk = async (url: string): Promise<Response> => new Response(bytesOf(url.replace('/sounds/', '')));

describe('the real scissors', () => {
  it('are all there, all listed, hold nothing but sound and start and stop quietly', () => {
    expect(fs.readdirSync('public/sounds').filter((f) => f.startsWith('scissors-')).sort()).toEqual(SCISSOR_FILES.map((f) => f.file).sort());
    let total = 0;
    for (const f of SCISSOR_FILES) {
      const b = bytesOf(f.file), v = new DataView(b);
      total += b.byteLength;
      // fmt, then data, then nothing: no names, places or dates
      expect([v.getUint32(12, false), v.getUint32(36, false), v.getUint32(40, true) + 44]).toEqual([0x666d7420, 0x64617461, b.byteLength]);
      expect([v.getUint16(22, true), v.getUint16(34, true), v.getUint32(24, true)]).toEqual([1, 16, 44100]);
      expect(v.getInt16(44, true), f.file).toBe(0);
      expect(v.getInt16(b.byteLength - 2, true), f.file).toBe(0);
    }
    expect(total).toBeLessThan(450_000);
  });

  it('the blades meet where the list says: the loudest thing near there', async () => {
    const blades = (await loadBlades(fromDisk))!;
    expect([blades.short.length, blades.long.length]).toEqual([6, 3]);
    for (const b of [...blades.short, ...blades.long]) {
      const near = peakOf(b.x.subarray(b.click - 0.003 * SR, b.click + 0.003 * SR));
      expect(near).toBeGreaterThan(0.4);
      expect(near).toBeGreaterThan(0.75 * peakOf(b.x.subarray(b.click - 0.04 * SR, b.click + 0.04 * SR)));
    }
  });

  it('never gives the same snip twice running', () => {
    const next = inTurn(4), pool = [0, 1, 2].map((click) => ({ x: new Float32Array(1), click }));
    let last = next(pool);
    for (let i = 0; i < 200; i++) {
      const now = next(pool);
      expect(now).not.toBe(last);
      last = now;
    }
  });

  it('a long cut is a slow closing, and a snip is timed to the picture with the blades shut', () => {
    const [short, long] = eventsFrom([{ kind: 'snip', x: 1, frame: 12, frames: 2 }, { kind: 'snip', x: 1, frame: 24, frames: 4 }], { skill: 0.5 });
    expect([short.t, long.t]).toEqual([13 / 12, 27 / 12]);
    expect(snipLead(short.p)).toBeLessThan(0.2);
    expect(snipLead(long.p)).toBeCloseTo(0.25);
  });

  it('is heard with the blades and, when they cannot be read, as paper alone', async () => {
    const blades = (await loadBlades(fromDisk))!;
    expect(await loadBlades(async () => new Response('', { status: 404 }))).toBeUndefined();
    for (const skill of [0, 1]) {
      const x = synth('snip', { seed: 5, skill, blade: blades.short[0] });
      expect(peakOf(x)).toBeLessThanOrEqual(0.8 + 1e-6);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(0.001);
      expect(x).not.toEqual(synth('snip', { seed: 5, skill }));
    }
  });
});
