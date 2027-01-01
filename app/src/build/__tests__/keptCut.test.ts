/**
 * A change to only what is put on the pieces after the cut (burn, spill, holes, creases) does not cut again, and gives bit
 * for bit the pieces that a builder which cuts afresh gives.
 */
import { describe, expect, it } from 'vitest';
import { emptyGrid, encodeBurn } from '../../model/burn';
import { createProject, createShapeLayer } from '../../model/factory';
import { emptySpill, encodeSpill } from '../../model/spill';
import type { Project, ShapeLayer } from '../../model/types';
import { LayerBuilder } from '../builder';
import type { BuiltLayer, BuiltPiece } from '../types';

function card(): { p: Project; l: ShapeLayer } {
  const p = createProject();
  const l = createShapeLayer(p, 'star', '#b03a2e');
  l.transform = { ...l.transform, scale: 0.3 };
  l.width = l.height = 300;
  p.layers.push(l);
  return { p, l };
}

const on = (p: Project, l: ShapeLayer, more: Partial<ShapeLayer>): [Project, ShapeLayer] => {
  const next = { ...l, ...more } as ShapeLayer;
  return [{ ...p, layers: [next] }, next];
};

/** Every byte of the pieces. */
function print(b: BuiltLayer): string {
  let h = 2166136261;
  const eat = (a: ArrayBufferView | string) => {
    const bytes = typeof a === 'string' ? new TextEncoder().encode(a) : new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
  };
  for (const q of b.pieces as BuiltPiece[]) {
    for (const d of [q.albedo.data, q.plain?.data, q.soft?.data, q.fields, q.glue, q.worn, q.byFire]) if (d) eat(d as ArrayBufferView);
    eat(JSON.stringify([q.x, q.y, q.width, q.height, q.pad, q.rings, q.version, q.creases ?? null, q.grainAngle ?? null]));
  }
  return `${b.pieces.length} ${b.version} ${h}`;
}

const burn = () => {
  const g = emptyGrid(-60, -60, 4, 30, 30);
  for (let j = 0; j < 30; j++) for (let i = 0; i < 30; i++) {
    const far = Math.hypot(i - 15, j - 15);
    g.gone[j * 30 + i] = far < 4 ? 255 : 0;
    g.scorch[j * 30 + i] = Math.max(0, Math.min(255, 255 * (1 - (far - 4) / 6)));
  }
  return encodeBurn(g);
};
const spill = () => {
  const g = emptySpill(-100, -100, 5, 40, 40);
  for (let j = 10; j < 30; j++) for (let i = 10; i < 30; i++) g.bytes[j * 40 + i] = g.bytes[2 * 40 * 40 + j * 40 + i] = 90;
  return encodeSpill(g);
};

const LATER: Record<string, Partial<ShapeLayer>> = {
  burn: { burn: burn() },
  spill: { spill: spill() },
  pokes: { pokes: { v: 1, list: [{ x: 5, y: 5, d: 4, t: 'punch', s: 0.5, n: 3, f: 2 }, { x: -20, y: 10, d: 2, t: 'awl', s: 0.5, n: 4 }] } },
  pinches: { pinches: { v: 1, list: [{ kind: 'crease', x: -100, y: -40, x2: 100, y2: 50, much: 0.5, skill: 0.5, n: 9 }] } },
};

describe('a later step put on a piece', () => {
  for (const [name, more] of Object.entries(LATER)) {
    it(`${name}: no new cut, the same bits as a fresh build, and taken off again the same as before`, async () => {
      const kept = new LayerBuilder({ workers: false, pastBytes: 200e6, rapidMs: 0 });
      const a = card();
      const bare = print((await kept.ensure(a.p, a.l))!);
      const [p2, l2] = on(a.p, a.l, more);
      const got = (await kept.ensure(p2, l2))!;
      expect(kept.timings.at(-1)!.path).toBe('kept');
      const fresh = (await new LayerBuilder({ workers: false }).ensure(p2, l2))!;
      expect(print(got)).toBe(print(fresh));
      expect(print(got)).not.toBe(bare);
      // the kept cut was not written into: a second thing on it, and none, come out as ever
      const [p3, l3] = on(p2, l2, { ...more, seed: l2.seed });
      expect(print((await kept.ensure(p3, l3))!)).toBe(print(fresh));
      const [p4, l4] = on(a.p, a.l, { [name]: undefined, name: 'again' });
      expect(print((await kept.ensure(p4, l4))!)).toBe(bare);
    }, 120_000);
  }

  it('a card that is too full for any kept cut: the piece on screen is its own cut, and is not cut again when it burns', async () => {
    const b = new LayerBuilder({ workers: false, pastBytes: 0, rapidMs: 0 }), a = card();
    // (with no corner worn: then the pieces are as they were cut)
    a.p.finish = { ...a.p.finish, handling: 0 };
    await b.ensure(a.p, a.l);
    const [p2, l2] = on(a.p, a.l, { burn: burn() }), got = (await b.ensure(p2, l2))!;
    expect(b.timings.at(-1)!.path).toBe('kept');
    expect(print(got)).toBe(print((await new LayerBuilder({ workers: false }).ensure(p2, l2))!));
  }, 120_000);

  it('cuts anew when what is cut changes too', async () => {
    const b = new LayerBuilder({ workers: false, pastBytes: 200e6, rapidMs: 0 });
    const a = card();
    await b.ensure(a.p, a.l);
    const [p2, l2] = on(a.p, a.l, { seed: a.l.seed + 1, burn: burn() });
    await b.ensure(p2, l2);
    expect(b.timings.at(-1)!.path).not.toBe('kept');
  }, 120_000);
});
