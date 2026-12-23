/**
 * A tear made after the cut (a ripped half) is as wide as the tear cut's own (cut/tornLine.ts tornRun), measured on the built
 * pieces as the card shows them: the area of bare core over the length of the torn line. TORN_STATS=1 prints the numbers.
 */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { keptPieces } from '../../build/keptPiece';
import { rasterizePiece, TORN_LINE_BIAS } from '../../build/rasterize';
import type { BuiltPiece } from '../../build/types';
import type { PaperTypeId, Vec2 } from '../../model/types';
import { lookFor, maskFromRings, MM, source } from './fixtures';

const env: Record<string, string | undefined> = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

const W_MM = 62, H_MM = 40, SEEDS = 4;

function build(tool: 'torn' | 'scissors', ladder: number, paper: PaperTypeId, printMode: 'inkjet' | 'none', seed: number): BuiltPiece {
  const w = Math.round(W_MM * MM), h = Math.round(H_MM * MM), pad = Math.round(12 * MM);
  const ring: Vec2[] = [[pad, pad], [pad + w, pad], [pad + w, pad + h], [pad, pad + h]];
  const look = lookFor(tool, ladder, { seed, marginMm: 0 });
  look.paper.type = paper;
  look.paper.printMode = printMode;
  const outline = [ring.map(([x, y]) => [x - w / 2 - pad, y - h / 2 - pad] as Vec2)];
  const src = { ...source(maskFromRings([ring], w + 2 * pad, h + 2 * pad), look, { outline }), seed };
  return rasterizePiece(src, cutPiece(src, MM), MM);
}

/** Bare core: inside the outline and outside the printed skin, mm². */
function coreMm2(p: BuiltPiece): number {
  let n = 0;
  for (let i = 0; i < p.width * p.height; i++) if (p.fields[4 * i] > 0 && p.fields[4 * i + 1] < -0.5 && p.fields[4 * i + 1] + TORN_LINE_BIAS <= 0) n++;
  return n / MM / MM;
}

describe('a ripped edge is as wide as a torn-cut one of the same paper and level', () => {
  for (const [paper, printMode] of [['printer', 'inkjet'], ['construction', 'none']] as const)
    for (const ladder of [0, 0.75]) {
      it(`${paper}, ${printMode}, level ${ladder}`, () => {
        let cut = 0, rip = 0;
        for (let seed = 1; seed <= SEEDS; seed++) {
          cut += coreMm2(build('torn', ladder, paper, printMode, seed)) / (2 * (W_MM + H_MM)) / SEEDS;
          const p = build('scissors', ladder, paper, printMode, seed);
          // a tear down the sheet, a little aslant, the left part kept
          const x = p.x + p.width / 2;
          const map = { v: 1 as const, keep: [[p.x, p.y, x, p.y, x + 3 * seed, p.y + p.height, p.x, p.y + p.height]], torn: [[x, p.y, x + 3 * seed, p.y + p.height]] };
          rip += coreMm2(keptPieces([p], { map, buildScale: 1, pxPerMm: MM, tag: 't' })[0]) / H_MM / SEEDS;
        }
        if (env.TORN_STATS) console.log('band', paper, printMode, ladder, 'cut', cut.toFixed(2), 'rip', rip.toFixed(2), 'ratio', (rip / cut).toFixed(2));
        expect(rip / cut).toBeGreaterThan(0.7);
        expect(rip / cut).toBeLessThan(1.4);
      }, 300000);
    }
});
