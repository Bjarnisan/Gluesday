/** Prints in a photo are Standard's: the same noise, the same place in it, the same inks. */
import { describe, expect, it } from 'vitest';
import standard from '../../../render/shaders/paper.ts?raw';
import { createNoiseTexture } from '../../../render/resources';
import type { RtMaterial } from '../../scene';
import { CREASE_FLOATS } from '../crease';
import { PRINT_WGSL, printNoise } from '../print';
import { MATTER_FLOATS, matterRows } from '../table';

describe('prints in a photo', () => {
  it('take their noise from the texture Standard uses, so blotches lie in the same places', () => {
    let theirs = new Uint8Array();
    createNoiseTexture({ gl: { REPEAT: 0, LINEAR: 0 }, texture: (o: { data: Uint8Array<ArrayBuffer> }) => { theirs = o.data; } } as unknown as Parameters<typeof createNoiseTexture>[0]);
    const own = printNoise();
    expect(own.length * 4).toBe(theirs.length);
    expect(own.every((v, i) => Math.abs(v * 255 - theirs[4 * i]) < 1e-3)).toBe(true);
  });

  it('have the measured inks of Standard', () => {
    const numbers = (s: string): string[] => (s.match(/\d*\.\d+/g) ?? []).map((n) => String(+n)), own = new Set(numbers(PRINT_WGSL(16)));
    const inks = [...standard.matchAll(/\b(?:INK|NEWS|RISO)_\w+ = vec3\(([^)]*)\)/g)];
    expect(inks.length).toBeGreaterThanOrEqual(9);
    for (const ink of inks) for (const n of numbers(ink[1])) expect(own.has(n) || Number.isInteger(+n), ink[0]).toBe(true);
  });

  it('are told how large the piece is and where it starts, before its creases', () => {
    const base = { color: [1, 1, 1], transmit: 0, thicknessMm: 0.2, roughness: 1, f0: 0.04, tooth: 0 } as unknown as RtMaterial;
    const print = { kind: 'screen', absorption: 0.2, floor: 0, cellMm: 0.4, dotGain: 0.16, sheet: [1, 1, 1], place: [30, 40, 123, 321] } as RtMaterial['print'];
    const rows = matterRows([base, { ...base, print }], ['coarse', 'fine']), end = 2 * MATTER_FLOATS - CREASE_FLOATS;
    expect(Array.from(rows.slice(end - 4, end))).toEqual([30, 40, 123, 321]);
  });
});
