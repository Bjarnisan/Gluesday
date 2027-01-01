/**
 * Crumpled, torn on the desk and burnt pieces are made in a piece worker (build/beside.ts): bit for bit what the page makes, whatever the
 * piece is, and the page makes them when the worker cannot.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyGrid, encodeBurn, type BurnMap } from '../../model/burn';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import type { FromDesk } from '../../model/fromDesk';
import type { Layer, Project } from '../../model/types';
import { LayerBuilder } from '../builder';
import type { BuiltLayer } from '../types';
import { PieceWorkerPool } from '../worker/pool';
import type { ToWorker } from '../worker/protocol';
import { InProcessWorker } from './fakeWorker';

const m = vi.hoisted(() => ({ pool: null as unknown }));
vi.mock('../worker/pool', async (orig) => ({ ...(await orig<object>()), getPiecePool: () => m.pool }));

const workers: InProcessWorker[] = [];
/** Jobs of this kind fail in the worker. */
let fails: ToWorker['type'] | null = null;
class Worker_ extends InProcessWorker {
  override postMessage(msg: unknown, transfer: Transferable[] = []): void {
    const job = msg as ToWorker;
    if (job.type === fails && 'id' in job) this.received.push(job), this.emit({ type: 'error', id: job.id, message: 'no' });
    else super.postMessage(msg, transfer);
  }
}
beforeEach(() => {
  workers.length = 0;
  fails = null;
  m.pool = new PieceWorkerPool(2, () => {
    const w = new Worker_();
    workers.push(w);
    return w as unknown as Worker;
  });
});
const jobs = (type: ToWorker['type']): number => workers.flatMap((w) => w.received).filter((q) => q.type === type).length;

/** A corner of the piece burnt away, brown round it; `far`: nowhere near it. */
function fire(widthPx: number, heightPx: number, far = false): BurnMap {
  const w = 60, h = 45, g = emptyGrid((far ? 5 : -0.5) * widthPx, -heightPx / 2, widthPx / w, w, h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const d = Math.hypot(i, j) / 22 + 0.07 * Math.sin(i * 1.7 + j);
      g.gone[j * w + i] = d < 1 ? 255 : 0;
      g.scorch[j * w + i] = Math.round(255 * Math.min(1, Math.max(0, 1.7 - d)));
    }
  return encodeBurn(g);
}
const KEEP: FromDesk = { v: 1, keep: [[-70, -50, 40, -50, 30, 0, 45, 50, -70, 50]], torn: [[40, -50, 30, 0, 45, 50]] };
const CREASED: FromDesk = { v: 1, creased: 4711, folds: 2 }, CREASED_BEFORE: FromDesk = { v: 1, creased: 99 };

function card(more: Partial<Layer>, kind: 'shape' | 'text' = 'shape', paper?: string): { p: Project; l: Layer } {
  const p = { ...createProject({ dpi: 80 }), id: 'one card' };
  const l = { ...(kind === 'text' ? createTextLayer(p, 'Noel') : { ...createShapeLayer(p, 'rect', '#b03a2e'), width: 150, height: 110 }), id: 'l1', seed: 5, ...more } as Layer;
  if (paper) l.look = { ...l.look, paper: { ...l.look.paper, type: paper as never } };
  p.layers = [l];
  return { p, l };
}
/** Everything of the built pieces, every byte. */
function print(b: BuiltLayer): string {
  let h = 2166136261;
  const eat = (a: ArrayBufferView | string): void => {
    const bytes = typeof a === 'string' ? new TextEncoder().encode(a) : new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
  };
  for (const q of b.pieces) {
    for (const name of Object.keys(q).filter((k) => k !== 'shade').sort()) {
      const v = (q as unknown as Record<string, unknown>)[name], data = name === 'albedo' || name === 'plain' || name === 'soft' ? (v as { data: Uint8ClampedArray } | undefined)?.data : v;
      if (v === undefined) continue;
      eat(name);
      eat(ArrayBuffer.isView(data) ? data : (JSON.stringify(data) ?? ''));
    }
  }
  return `${b.pieces.length} ${b.version} ${h}`;
}
const made = async (p: Project, l: Layer, inWorkers: boolean): Promise<BuiltLayer> => (await new LayerBuilder({ workers: inWorkers, quickLooks: false, pastBytes: 200e6 }).ensure(p, l))!;

const BURN = fire(150, 110);
const CASES: [string, Partial<Layer>, ('shape' | 'text')?, string?][] = [
  ['burnt', { burn: BURN }],
  ['burnt, dark paper that is one colour right through', { burn: BURN }, 'shape', 'kraft'],
  ['burnt, foil', { burn: BURN }, 'shape', 'foil'],
  ['burnt letters, some of them untouched', { burn: fire(400, 120) }, 'text'],
  ['the fire was elsewhere', { burn: fire(150, 110, true) }],
  ['crumpled and flattened', { fromDesk: CREASED }],
  ['crumpled, as it was drawn before 25 December', { fromDesk: CREASED_BEFORE }],
  ['torn on the desk', { fromDesk: KEEP }],
  ['torn, crumpled and then burnt', { fromDesk: { ...KEEP, creased: 7, folds: 2 }, burn: BURN }],
];

describe('crumpled and burnt pieces in the piece workers', () => {
  it.each(CASES)('%s: every byte is the page’s', async (_name, more, kind, paper) => {
    const { p, l } = card(more, kind, paper), there = await made(p, l, true), here = await made(p, l, false);
    // (one for every piece the fire came near: burn/ask.ts)
    if (more.burn) expect(jobs('burn')).toBeGreaterThan(0);
    else expect(jobs('burn')).toBe(0);
    expect(jobs('kept')).toBe(more.fromDesk ? 1 : 0);
    expect(here.pieces.length).toBeGreaterThan(0);
    expect(print(there)).toBe(print(here));
    // (and what was put on it shows)
    if (!_name.includes('elsewhere')) expect(print(here)).not.toBe(print(await made(p, { ...l, burn: undefined, fromDesk: undefined } as Layer, false)));
  });

  it('the page makes them when the worker cannot', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const kind of ['kept', 'burn'] as const) {
      fails = kind;
      const { p, l } = card({ fromDesk: CREASED, burn: BURN });
      expect(print(await made(p, l, true))).toBe(print(await made(p, l, false)));
      expect(jobs(kind)).toBeGreaterThan(0);
    }
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('a build that is not wanted any more ends without a word', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), b = new LayerBuilder({ workers: true, quickLooks: false, pastBytes: 200e6 });
    const { p, l } = card({ burn: BURN }), first = b.ensure(p, l);
    await vi.waitFor(() => expect(jobs('burn')).toBe(1));
    const next = { ...l, burn: fire(150, 110, true) } as Layer, last = await b.ensure({ ...p, layers: [next] }, next);
    await first;
    expect(print(last!)).toBe(print(await made({ ...p, layers: [next] }, next, false)));
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

it('a knocked corner of a new piece is pressed blunt by the workers as on the page (handV 3), and broken off on one from before', async () => {
  const kinds = new Map<number, Set<string>>([[2, new Set()], [3, new Set()]]);
  for (const [handV, seen] of kinds)
    for (let seed = 1; seed < 60 && seen.size < 2; seed++) {
      const { p, l } = card({ seed, handV } as Partial<Layer>);
      p.pieceDefaults = { ...p.pieceDefaults, skill: 0 };
      if (p.finish) p.finish = { ...p.finish, handling: 1 };
      const beside = await made(p, l, true), of = /worn:(.*)$/.exec(beside.pieces[0].version)?.[1];
      if (!of) continue;
      expect(print(await made(p, l, false)), `${handV} ${seed}`).toBe(print(beside));
      for (const c of of.split(';')) seen.add(c[0]);
    }
  expect([...kinds.get(2)!].sort()).toEqual(['b', 'c']);
  expect([...kinds.get(3)!].sort()).toEqual(['b', 'p']);
}, 60000);
