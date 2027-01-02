/**
 * The pieces of the card that a question asks about are made while the question stands (project/openAhead.ts): what is taken
 * over is what would be made, nothing else knows of it, it stops and goes when it is not wanted, and never runs in a ring.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import startup from '../../diag/startup.ts?raw';
import { allAssetIds, getAssetBlob, getAssetMeta, hasAsset, lendAssets, lentAssets } from '../../assets/assetStore';
import { LayerBuilder, setAhead } from '../../build/builder';
import type { BuiltLayer } from '../../build/types';
import { PieceWorkerPool } from '../../build/worker/pool';
import { InProcessWorker, ScriptedWorker, settle } from '../../build/__tests__/fakeWorker';
import { emptyGrid, encodeBurn } from '../../model/burn';
import { createProject, createShapeLayer } from '../../model/factory';
import type { AssetMeta, Project, ShapeLayer } from '../../model/types';
import { useStore } from '../../state/store';
import type { SessionRecord } from '../../diag/session';
import { endedInCrash, readMarks } from '../aheadMark';
import { MAX_AHEAD_BYTES, aheadState, letGo, openingNow, workAhead, type AheadCard } from '../openAhead';

const m = vi.hoisted(() => ({
  pool: null as unknown,
  drawn: true,
  building: 0,
  frames: new Set<() => void>(),
  marks: [] as (string | null)[],
  stopped: [] as string[],
  canMark: true,
  /** The cards whose drawing programs were asked for, and whether the first picture was there by then. */
  expected: [] as [Project, boolean][],
  /** The cards whose first picture was prepared beside their pieces. */
  foreseen: [] as Project[],
}));
vi.mock('../../build/worker/pool', async (orig) => ({ ...(await orig<object>()), getPiecePool: () => m.pool }));
vi.mock('../../engine/Engine', () => ({
  layersToBuild: (p: Project) => p.layers,
  engine: {
    hasDrawn: () => m.drawn,
    expectCard: (c: () => Project) => void m.expected.push([c(), m.drawn]),
    foreseeCard: (p: Project) => void m.foreseen.push(p),
    getStatus: () => ({ warming: false, building: m.building }),
    onFrame: (f: () => void) => {
      m.frames.add(f);
      return () => m.frames.delete(f);
    },
  },
}));
vi.mock('../aheadMark', async (orig) => ({
  ...(await orig<object>()),
  mayWorkAhead: async (c: string) => !m.stopped.includes(c),
  setMark: async (c: string) => {
    m.marks.push(c);
    return m.canMark;
  },
  clearMark: () => {
    if (m.marks.at(-1) !== null) m.marks.push(null);
  },
}));

function card(n = 3): Project {
  const p = createProject({ dpi: 60 });
  p.layers = Array.from({ length: n }, (_, i) => {
    const l = createShapeLayer(p, i % 2 ? 'heart' : 'star', '#b03a2e');
    l.width = l.height = 200;
    return l;
  });
  return p;
}
const ask = (project: Project, more: Partial<AheadCard> = {}): AheadCard => ({ key: 'a card', read: async () => ({ project, pictures: [] }), ...more });
const until = async (ok: () => boolean): Promise<void> => {
  for (let i = 0; i < 800 && !ok(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(ok()).toBe(true);
};

/** Every byte of the pieces. */
function print(b: BuiltLayer | null): string {
  let h = 2166136261;
  const eat = (bytes: Uint8Array): void => {
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
  };
  for (const q of b!.pieces) {
    for (const d of [q.albedo.data, q.plain?.data, q.soft?.data, q.fields, q.glue, q.worn]) {
      const v = d as ArrayBufferView | null | undefined;
      if (v) eat(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    }
    eat(new TextEncoder().encode(JSON.stringify([q.x, q.y, q.width, q.height, q.pad, q.rings, q.version, q.grainAngle ?? null])));
  }
  return `${b!.pieces.length} ${b!.version} ${h}`;
}

beforeEach(() => {
  Object.assign(m, { pool: new PieceWorkerPool(2, () => new InProcessWorker() as unknown as Worker), drawn: true, building: 0, marks: [], stopped: [], canMark: true });
  m.frames.clear();
});
afterEach(() => {
  letGo();
  setAhead(null);
  vi.useRealTimers();
});

describe('what is taken over', () => {
  it('is bit for bit what opening the card makes, and nothing is made twice', async () => {
    const p = card();
    const plain = new LayerBuilder();
    const want = await Promise.all(p.layers.map(async (l) => print(await plain.ensure(p, l))));
    workAhead(ask(structuredClone(p)));
    await until(() => aheadState.state === 'ready');
    expect(aheadState.made).toBe(3);
    openingNow();
    const b = new LayerBuilder(), heard: string[] = [];
    b.onBuilt((id) => heard.push(id));
    const got = p.layers.map((l) => b.ensure(p, l));
    expect(b.isBusy()).toBe(false);
    expect(await Promise.all(got.map(async (g) => print(await g)))).toEqual(want);
    expect(b.timings).toHaveLength(0);
    expect(heard).toEqual(p.layers.map((l) => l.id));
  });

  it('a changed card gets none of it: another key', async () => {
    const p = card(1);
    workAhead(ask(structuredClone(p)));
    await until(() => aheadState.state === 'ready');
    openingNow();
    const other = { ...(p.layers[0] as ShapeLayer), width: 150 } as ShapeLayer;
    const b = new LayerBuilder();
    expect(print(await b.ensure(p, other))).toBe(print(await new LayerBuilder().ensure(p, other)));
    expect(b.timings).toHaveLength(1);
  });

  it('pressed in the middle: what is being made is waited for, the rest is made, nothing is missing', async () => {
    const p = card(6);
    workAhead(ask(structuredClone(p)));
    await until(() => aheadState.made >= 1);
    openingNow();
    const b = new LayerBuilder();
    const got = await Promise.all(p.layers.map((l) => b.ensure(p, l)));
    const plain = new LayerBuilder();
    for (const [i, l] of p.layers.entries()) expect(print(got[i])).toBe(print(await plain.ensure(p, l)));
  });

  it('a failure ahead does not count: the piece is made at once, not after the pause for failed ones', async () => {
    const p = card(1), l = p.layers[0];
    const failing = new LayerBuilder({ quickLooks: false });
    (failing as unknown as { build: () => Promise<never> }).build = () => new Promise((_, no) => setTimeout(() => no(new Error('picture gone')), 5));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    setAhead(failing);
    void failing.ensure(p, l);
    const b = new LayerBuilder();
    expect(print(await b.ensure(p, l))).toBe(print(await new LayerBuilder().ensure(p, l)));
    quiet.mockRestore();
  });

  it('the kept cut comes with it: a burn put on right after does not cut anew', async () => {
    const p = card(1), l = p.layers[0] as ShapeLayer;
    workAhead(ask(structuredClone(p)));
    await until(() => aheadState.state === 'ready');
    openingNow();
    const b = new LayerBuilder({ pastBytes: 256e6, rapidMs: 0 }); // (0: a single change, not a drag)
    await b.ensure(p, l);
    const g = emptyGrid(-60, -60, 4, 30, 30);
    g.gone.fill(255, 440, 450);
    await b.ensure(p, { ...l, burn: encodeBurn(g) } as ShapeLayer);
    expect(b.timings.map((t) => t.path)).toEqual(['kept']);
  });
});

describe('only reading', () => {
  it('the lent pictures are in no list, and the store is not touched', async () => {
    const meta: AssetMeta = { id: 'a_lent', kind: 'source', name: 'x', mime: 'image/png', width: 9, height: 9, createdAt: 1 };
    lendAssets([[meta, new Blob(['x'])]]);
    expect([hasAsset('a_lent'), getAssetMeta('a_lent'), allAssetIds().includes('a_lent')]).toEqual([false, undefined, false]);
    expect(getAssetBlob('a_lent')).toBeDefined(); // (the builder finds it by its id)
    const before = useStore.getState();
    workAhead(ask(card()));
    await until(() => aheadState.state === 'ready');
    expect(useStore.getState()).toBe(before);
  });
});

describe('it stops and goes', () => {
  it('"Start something new": pieces, pictures and what the workers hold are let go, well within a second', async () => {
    const forget = vi.spyOn(m.pool as PieceWorkerPool, 'forgetPictures');
    workAhead(ask(card(6)));
    await until(() => aheadState.made >= 2);
    const t = performance.now();
    letGo();
    await settle();
    expect(performance.now() - t).toBeLessThan(1000);
    expect([aheadState.state, aheadState.bytes, lentAssets()]).toEqual(['gone', 0, 0]);
    expect(forget).toHaveBeenCalled();
    expect((m.pool as PieceWorkerPool).getStats().queued).toBe(0);
    const made = aheadState.made;
    await new Promise((r) => setTimeout(r, 60));
    expect(aheadState.made).toBe(made);
    const p = card(1), b = new LayerBuilder();
    await b.ensure(p, p.layers[0]);
    expect(b.timings).toHaveLength(1);
  });

  it('anything else begun: the same', async () => {
    workAhead(ask(card(6)));
    await until(() => aheadState.made >= 1);
    useStore.getState().updateProject((d) => void (d.name = 'Mine'));
    expect(aheadState.state).toBe('gone');
  });

  it('a card too large has the rest made when it is opened', async () => {
    const p = card(2);
    const l = p.layers[0] as ShapeLayer;
    l.fill = { kind: 'image', assetId: 'a_huge' } as ShapeLayer['fill'];
    const side = Math.ceil(Math.sqrt(MAX_AHEAD_BYTES / 4)) + 1;
    const huge: AssetMeta = { id: 'a_huge', kind: 'source', name: 'x', mime: 'image/png', width: side, height: side, createdAt: 1 };
    workAhead(ask(p, { read: async () => ({ project: p, pictures: [[huge, new Blob(['x'])]] }) }));
    await until(() => aheadState.state === 'ready');
    expect([aheadState.made, lentAssets()]).toEqual([1, 0]); // (the small one beside it is made)
  });

  it('pieces still being made count as well: never more than the limit at once', async () => {
    const p = card(6);
    // (each about a third of the limit)
    for (const l of p.layers as ShapeLayer[]) l.width = l.height = Math.sqrt(MAX_AHEAD_BYTES / 40 / 3);
    m.pool = new PieceWorkerPool(6, () => new ScriptedWorker() as unknown as Worker);
    workAhead(ask(p));
    await settle(60);
    expect(aheadState.bytes).toBeGreaterThan(MAX_AHEAD_BYTES / 2);
    expect(aheadState.bytes).toBeLessThanOrEqual(MAX_AHEAD_BYTES);
  });

  it('the workers forget pictures, but not those of the job that runs', async () => {
    const w = new ScriptedWorker();
    const pool = new PieceWorkerPool(1, () => w as unknown as Worker);
    const need = (o: object) => ({ id: pool.resourceId(o), install: () => ({ msg: { type: 'mask', id: pool.resourceId(o) } as never }) });
    const a = need({}), b = need({});
    pool.submit((id) => ({ type: 'build', id }) as never, { needs: [a] });
    w.ready();
    await settle();
    w.done(w.jobs()[0]);
    await settle();
    pool.submit((id) => ({ type: 'build', id }) as never, { needs: [b] });
    await settle();
    pool.forgetPictures();
    expect(w.received.filter((x) => x.type === 'forget')).toEqual([{ type: 'forget', id: a.id }]);
  });
});

describe('when nothing is made ahead', () => {
  const none = async (c: AheadCard): Promise<void> => {
    workAhead(c);
    await until(() => aheadState.state === 'not');
    expect([aheadState.made, lentAssets()]).toEqual([0, 0]);
  };

  it('before the first picture is on the screen, and while the card on it is still being made', async () => {
    m.drawn = false;
    const read = vi.fn(async () => null);
    workAhead(ask(card(), { read }));
    await settle(20);
    m.drawn = true;
    m.building = 1;
    m.frames.forEach((f) => f());
    await settle(20);
    expect(read).not.toHaveBeenCalled();
    m.building = 0;
    m.frames.forEach((f) => f());
    await until(() => read.mock.calls.length === 1);
  });

  it('its drawing programs do not wait for the first picture: a card at hand tells them at once, one that is read first when it is read', async () => {
    m.drawn = false;
    const p = card(), q = card();
    m.expected.length = 0;
    workAhead(ask(p, { card: () => p }));
    await vi.waitFor(() => expect(m.expected).toEqual([[p, false]]));
    letGo();
    m.drawn = true;
    workAhead(ask(q));
    await vi.waitFor(() => expect(m.expected).toHaveLength(2));
    expect(m.expected[1]).toEqual([q, true]);
    letGo();
    m.stopped = ['x'];
    workAhead(ask(p, { key: 'x', card: () => p }));
    await new Promise((r) => setTimeout(r, 50));
    expect(m.expected).toHaveLength(2);
    m.stopped = [];
  });
  it('what its first picture is made of beside the pieces is prepared too, once the card has been read', async () => {
    m.foreseen.length = 0;
    const p = card(1);
    workAhead(ask(p));
    await vi.waitFor(() => expect(m.foreseen).toEqual([p]));
    letGo();
  });
  it('a press in the moment the question comes: the yes itself says which card it is, and once at most', async () => {
    m.expected.length = 0;
    vi.resetModules();
    const fresh = await import('../openAhead'), p = card(1);
    fresh.tellEngine(() => p);
    fresh.tellEngine(() => p);
    await vi.waitFor(() => expect(m.expected).toHaveLength(1));
    expect(m.expected[0][0]).toBe(p);
    // (asked about first: the question has said it)
    vi.resetModules();
    m.expected.length = 0;
    const other = await import('../openAhead');
    other.workAhead(ask(p, { card: () => p }));
    await vi.waitFor(() => expect(m.expected).toHaveLength(1));
    other.tellEngine(() => p);
    await new Promise((r) => setTimeout(r, 20));
    expect(m.expected).toHaveLength(1);
    other.letGo();
  });
  it('a card that cannot be read, no workers, no place for the mark', async () => {
    await none(ask(card(), { read: async () => Promise.reject(new Error('damaged')) }));
    expect(m.marks.at(-1)).toBeNull();
    m.canMark = false;
    await none(ask(card()));
    m.canMark = true;
    m.pool = null;
    await none(ask(card()));
  });

  it('after a crash: only the start without one begins it', () => {
    expect(startup.match(/workAheadOnOffered\(\)/g)).toHaveLength(1);
    expect(startup.indexOf('workAheadOnOffered()')).toBeLessThan(startup.indexOf('the crash note owns the restore offer'));
    expect(startup.indexOf('workAheadOnOffered()')).toBeGreaterThan(startup.indexOf('if (!crash) {'));
  });

  it('a mark stands while it works, and is gone when it is done, given up or said yes to', async () => {
    workAhead(ask(card()));
    await until(() => aheadState.state === 'ready');
    expect(m.marks).toEqual(['a card', null]);
    letGo();
    workAhead(ask(card(6)));
    await until(() => aheadState.made >= 1);
    expect(m.marks.at(-1)).toBe('a card');
    openingNow();
    expect(m.marks.at(-1)).toBeNull();
  });

  it('not in the start after a crash that another window told of, again in the one after a start that went well', () => {
    const s = (id: string, state: SessionRecord['state'], lastBeat: number, more: Partial<SessionRecord> = {}): SessionRecord => ({ id, state, startedAt: lastBeat - 10, lastBeat, ...more });
    const old = s('old', 'closed', 100), dead = s('dead', 'crashed', 200, { reviewed: true }), other = s('other', 'running', 300), me = s('me', 'running', 300);
    expect(endedInCrash([me, other, dead, old], 'me', ['other'])).toBe(true);
    // (the other window may have come after this one looked: it is no end of anything)
    expect(endedInCrash([me, other, dead, old], 'me', [])).toBe(true);
    expect(endedInCrash([me, s('good', 'closed', 250), dead, old], 'me', [])).toBe(false);
    // (the crash screen of a window counts from when it came, and not while that window is open)
    expect(endedInCrash([me, s('good', 'closed', 250), s('screen', 'crashed', 240, { crashedAt: 260 })], 'me', [])).toBe(true);
    expect(endedInCrash([me, s('screen', 'crashed', 260), old], 'me', ['screen'])).toBe(false);
    expect(endedInCrash([me], 'me', [])).toBe(false);
  });

  it('a card during which the program was killed: never again; a window that is open or was closed says nothing', async () => {
    const marks: [string, string][] = [['me', 'mine'], ['open', 'theirs'], ['closed', 'closed in the middle'], ['crashed', 'a card'], ['unknown', 'killed before its session was kept'], ['running', 'killed as well']];
    const states = new Map([['closed', 'closed'], ['crashed', 'crashed'], ['running', 'running'], ['open', 'running']] as const);
    expect(readMarks(marks, 'me', ['open'], states)).toEqual({ killed: ['a card', 'killed before its session was kept', 'killed as well'], over: ['closed', 'crashed', 'unknown', 'running'] });
    m.stopped = ['a card'];
    await none(ask(card()));
    m.stopped = ['another card'];
    workAhead(ask(card()));
    await until(() => aheadState.state === 'ready');
  });
});
