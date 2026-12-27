/**
 * Burn and crease run in steps on the page's thread (util/stepRunner.ts). The steps may change nothing: the values were
 * taken before they were written in steps.
 */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '../../cut';
import { lookFor, MM as CUT_MM, treeSource } from '../../cut/__tests__/fixtures';
import { emptyGrid, encodeBurn } from '../../model/burn';
import { burnPieces } from '../burnPiece';
import { pinchPieces } from '../pinchPiece';
import { rasterizePiece } from '../rasterize';
import type { BuiltPiece } from '../types';

const MM = CUT_MM / 2.5;

function pieces(): BuiltPiece[] {
  return [40, 60].map((S, i) => {
    const src = { ...treeSource(S, lookFor(i ? 'torn' : 'scissors', 0.5)), seed: 5 + i };
    return rasterizePiece(src, cutPiece(src, MM), MM);
  });
}

function print(list: BuiltPiece[]): string {
  let h = 2166136261;
  const eat = (a: ArrayBufferView | string) => {
    const bytes = typeof a === 'string' ? new TextEncoder().encode(a) : new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
  };
  for (const q of list) {
    for (const d of [q.albedo.data, q.plain?.data, q.fields, q.glue, q.byFire]) if (d) eat(d as ArrayBufferView);
    eat(JSON.stringify([q.rings, q.version, q.paper.coreColor ?? null]));
  }
  return `${list.length} ${q0(list)} ${h}`;
}
const q0 = (list: BuiltPiece[]) => `${list[0].width}x${list[0].height}`;

function burnt(p: BuiltPiece): BuiltPiece {
  const cell = 2, w = Math.ceil(p.width / cell), h = Math.ceil(p.height / cell), g = emptyGrid(p.x, p.y, cell, w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const far = Math.hypot(i - w / 2, j - h * 0.6);
    g.gone[j * w + i] = far < w / 6 ? 255 : 0;
    g.scorch[j * w + i] = Math.max(0, Math.min(255, 255 * (1 - (far - w / 6) / (w / 8))));
  }
  return burnPieces([p], { map: encodeBurn(g), buildScale: 1, pxPerMm: MM, tag: 'b' })[0];
}

const creased = (list: BuiltPiece[]) =>
  pinchPieces(list, { pinches: { v: 1, list: [{ kind: 'crease', x: -20, y: -10, x2: 90, y2: 80, much: 0.6, skill: 0.4, n: 9 }] }, buildScale: 1, pxPerMm: MM, tag: 'p' });

describe('burn and crease, in steps or not', () => {
  it('are bit for bit what they were', () => {
    expect([print(pieces()), print(pieces().map(burnt)), print(creased(pieces()))]).toMatchInlineSnapshot(`
      [
        "2 623x548 3883485008",
        "2 623x548 2187268782",
        "2 623x548 670061058",
      ]
    `);
  }, 120_000);
});
