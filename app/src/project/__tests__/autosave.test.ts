/**
 * Autosave must never lose data. These tests drive the real autosave module against an in-memory
 * IndexedDB stand-in (the idb module is mocked; writes are atomic like a transaction) and a stand-in
 * for the session markers (which windows are alive, which one crashed):
 *   - each window writes only its own pair ('autosave:<session>', 'autosave-prev:<session>')
 *   - the pairs of windows that are gone are offered for restoring, and nothing is moved or lost:
 *     not by "later" / "Start fresh", not by a second window, not by a failing startup check
 *   - the blob garbage collection keeps every asset id of this window's pair and of every
 *     recoverable pair, and does nothing while another window autosaves or the check failed
 *   - restoring (the card or the earlier copy) and discarding keep the right records
 *   - the change debounce: 2.5 s after the last change, at most 12 s into continuous editing
 *   - two failures in a row: one toast, again only after a success and new failures
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetMeta, Project } from '../../model/types';

const fake = vi.hoisted(() => {
  const state = {
    records: new Map<string, unknown>(),
    blobs: new Map<string, unknown>(),
    /** Make the next N read-write transactions fail (QuotaExceededError). */
    failNext: 0,
    /** Make the next N reads fail (UnknownError: a transient IndexedDB error). */
    failReads: 0,
    writes: 0,
  };
  function quota(): Error {
    const e = new Error('The quota has been exceeded.');
    e.name = 'QuotaExceededError';
    return e;
  }
  function readError(): Error {
    const e = new Error('Internal error.');
    e.name = 'UnknownError';
    return e;
  }
  type Op = ['put' | 'delete', 'records' | 'blobs', string, unknown?];
  function apply(ops: Op[]): void {
    for (const [kind, store, key, value] of ops) {
      const m = store === 'records' ? state.records : state.blobs;
      if (kind === 'put') m.set(key, value);
      else m.delete(key);
    }
  }
  /** An IDBRequest-like object that answers on the next tick. */
  function req<T>(get: () => T): { result?: T; error?: Error | null; onsuccess?: () => void; onerror?: () => void } {
    const r: { result?: T; error?: Error | null; onsuccess?: () => void; onerror?: () => void } = {};
    setTimeout(() => {
      if (state.failReads > 0) {
        state.failReads--;
        r.error = readError();
        r.onerror?.();
        return;
      }
      r.result = get();
      r.onsuccess?.();
    }, 0);
    return r;
  }
  const db = {
    transaction(_stores: unknown, mode: 'readonly' | 'readwrite' = 'readonly') {
      const ops: Op[] = [];
      let aborted = false;
      const tx: Record<string, unknown> & { oncomplete?: () => void; onerror?: () => void; onabort?: () => void; error?: Error | null } = {
        error: null,
        objectStore(name: 'records' | 'blobs') {
          const m = () => (name === 'records' ? state.records : state.blobs);
          return {
            put: (v: unknown, k: string) => void ops.push(['put', name, k, v]),
            delete: (k: string) => void ops.push(['delete', name, k]),
            get: (k: string) => req(() => m().get(k)),
            getAllKeys: () => req(() => [...m().keys()]),
          };
        },
        abort() {
          aborted = true;
        },
      };
      if (mode === 'readwrite')
        setTimeout(() => {
          if (aborted) return tx.onabort?.();
          if (state.failNext > 0) {
            state.failNext--;
            tx.error = quota();
            return tx.onerror?.();
          }
          apply(ops);
          state.writes++;
          tx.oncomplete?.();
        }, 0);
      return tx;
    },
  };
  return {
    state,
    module: {
      idbAvailable: () => true,
      openDb: async () => db,
      getRecord: async (k: string) => {
        await new Promise((r) => setTimeout(r, 0));
        if (state.failReads > 0) {
          state.failReads--;
          throw readError();
        }
        return state.records.get(k);
      },
      getBlobKeys: async () => [...state.blobs.keys()],
      getBlobRecord: async (k: string) => state.blobs.get(k),
      writeBatch: async (op: { records?: Record<string, unknown>; putBlobs?: Record<string, unknown>; deleteBlobs?: string[]; deleteRecords?: string[] }) => {
        await new Promise((r) => setTimeout(r, 0));
        if (state.failNext > 0) {
          state.failNext--;
          throw quota();
        }
        const ops: Op[] = [];
        for (const [k, v] of Object.entries(op.putBlobs ?? {})) ops.push(['put', 'blobs', k, v]);
        for (const k of op.deleteBlobs ?? []) ops.push(['delete', 'blobs', k]);
        for (const [k, v] of Object.entries(op.records ?? {})) ops.push(['put', 'records', k, v]);
        for (const k of op.deleteRecords ?? []) ops.push(['delete', 'records', k]);
        apply(ops);
        state.writes++;
      },
      clearAll: async () => {
        state.records.clear();
        state.blobs.clear();
      },
    },
  };
});

vi.mock('../idb', () => fake.module);

/** The session markers: this window's id, the windows still open, the one that crashed. */
const sess = vi.hoisted(() => ({ me: null as string | null, alive: [] as string[], crashed: null as string | null }));
vi.mock('../../diag/session', () => ({
  currentSessionId: () => sess.me,
  updateSession: () => undefined,
  aliveSessionIds: async () => sess.alive.slice(),
  previousCrash: async () => (sess.crashed ? { session: { id: sess.crashed } } : null),
}));

const ui = vi.hoisted(() => ({ toasts: [] as { text: string; tone: string }[], confirm: true }));
vi.mock('../../ui/project/overlays', () => ({
  toast: (text: string, tone = 'ok') => void ui.toasts.push({ text, tone }),
  confirmBox: async () => ui.confirm,
  showRestoreNote: async () => 'later',
  askText: async () => null,
}));

const ahead = vi.hoisted(() => ({ card: null as null | { key: string; read: (s: AbortSignal) => Promise<unknown> } }));
vi.mock('../openAhead', () => ({ workAhead: (c: typeof ahead.card) => void (ahead.card = c), openingNow: () => undefined, letGo: () => undefined }));

type AutosaveModule = typeof import('../autosave');
type Ctx = {
  id: string;
  as: AutosaveModule;
  store: typeof import('../../state/store');
  assets: typeof import('../../assets/assetStore');
  factory: typeof import('../../model/factory');
};

/**
 * A fresh page load (a new window session `id`): new module instances (empty asset store, no
 * in-memory autosave state); the database stays. `alive`: other windows still open.
 */
async function newSession(id: string, opts: { alive?: string[]; crashed?: string | null } = {}): Promise<Ctx> {
  vi.resetModules();
  sess.me = id;
  sess.alive = opts.alive ?? [];
  sess.crashed = opts.crashed ?? null;
  const [as, store, assets, factory] = await Promise.all([import('../autosave'), import('../../state/store'), import('../../assets/assetStore'), import('../../model/factory')]);
  return { id, as, store, assets, factory };
}

function meta(id: string): AssetMeta {
  return { id, kind: 'source', name: `photo ${id}`, mime: 'image/png', width: 10, height: 10, createdAt: 1 };
}

/** Makes `ids` the project's pictures (registered in the asset store), marks it dirty. */
function setCard(c: Ctx, name: string, ids: string[], opts: { pieces?: number; dirty?: boolean } = {}): Project {
  const p = c.factory.createProject({ name });
  for (const id of ids) {
    const m = meta(id);
    p.assets[id] = m;
    c.assets.registerAsset(m, new Blob([id], { type: 'image/png' }));
  }
  for (let i = 0; i < (opts.pieces ?? 1); i++) p.layers.push(c.factory.createShapeLayer(p, 'star'));
  c.store.useStore.getState().setProject(p);
  c.store.useStore.setState({ dirty: opts.dirty ?? true });
  return c.store.useStore.getState().project;
}

/** An edit (new project object), optionally with a different set of pictures. */
function edit(c: Ctx, ids?: string[]): void {
  c.store.useStore.getState().updateProject((d) => {
    d.name = `${d.name}`;
    if (ids) {
      for (const k of Object.keys(d.assets)) if (!ids.includes(k)) delete d.assets[k];
      for (const id of ids) {
        if (!d.assets[id]) {
          const m = meta(id);
          d.assets[id] = m;
          c.assets.registerAsset(m, new Blob([id], { type: 'image/png' }));
        }
      }
    }
  });
  // these tests are about records, pairs and the blob GC: the undo steps (which keep removed pictures
  // alive, DOC-057) are tested on their own at the end of the file
  c.store.useStore.setState({ past: [], future: [] });
}

type Rec = { project: Project; assetIds: string[]; clean: boolean; savedAt: number; session?: string };
const blobKeys = () => [...fake.state.blobs.keys()].sort();
const rec = (k: string) => fake.state.records.get(k) as Rec | undefined;
const main = (id: string) => rec(`autosave:${id}`);
const prev = (id: string) => rec(`autosave-prev:${id}`);
const recordNames = () =>
  [...fake.state.records.entries()]
    .map(([k, v]) => `${k}=${(v as Rec).project.name}`)
    .sort();

beforeEach(() => {
  fake.state.records.clear();
  fake.state.blobs.clear();
  fake.state.failNext = 0;
  fake.state.failReads = 0;
  fake.state.writes = 0;
  ui.toasts.length = 0;
  ui.confirm = true;
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------

describe('blobsToDelete (the GC keep-set)', () => {
  it('keeps every id any record lists, deletes only the rest', async () => {
    const { as } = await newSession('s-1');
    const del = as.blobsToDelete(['a', 'b', 'c', 'd', 'e', 'f'], [['a'], new Set(['b']), null, undefined, ['c', 'zz'], new Set(['d'])]);
    expect(del.sort()).toEqual(['e', 'f']);
  });

  it('with nothing to keep deletes everything, with nothing stored deletes nothing', async () => {
    const { as } = await newSession('s-1');
    expect(as.blobsToDelete(['a'], [])).toEqual(['a']);
    expect(as.blobsToDelete([], [['a']])).toEqual([]);
  });
});

describe('planRecovery (which stored pairs are offered, kept or deleted)', () => {
  const r = (name: string, savedAt: number, opts: { clean?: boolean; layers?: number } = {}) =>
    ({ v: 1, project: { name, layers: Array.from({ length: opts.layers ?? 1 }), referenceAssetIds: [], assets: {} }, savedName: null, savedAt, clean: !!opts.clean, assetIds: [] }) as never;
  const pair = (owner: string, m: unknown, p: unknown = null) => ({ owner, mainKey: `autosave:${owner}`, prevKey: `autosave-prev:${owner}`, main: m as never, prev: p as never });

  it('never touches this window or windows that are still open', async () => {
    const { as } = await newSession('s-1');
    const plan = as.planRecovery([pair('s-me', r('mine', 5)), pair('s-open', r('open', 6)), pair('s-gone', r('gone', 4))], { me: 's-me', alive: ['s-open'] });
    expect(plan.recoverable.map((p) => p.owner)).toEqual(['s-gone']);
    expect(plan.deleteKeys).toEqual([]);
  });

  it('a saved or empty card has nothing to recover (deleted); an empty card with an earlier copy keeps the copy', async () => {
    const { as } = await newSession('s-1');
    const plan = as.planRecovery(
      [pair('s-saved', r('saved', 5, { clean: true }), r('older', 4)), pair('s-empty', r('empty', 5, { layers: 0 })), pair('s-cleared', r('cleared', 6, { layers: 0 }), r('before clearing', 5))],
      { me: 's-me', alive: [] },
    );
    expect(plan.recoverable.map((p) => [p.owner, p.main?.project.name ?? null, p.prev?.project.name ?? null])).toEqual([['s-cleared', null, 'before clearing']]);
    expect(plan.deleteKeys.sort()).toEqual(['autosave-prev:s-empty', 'autosave-prev:s-saved', 'autosave:s-empty', 'autosave:s-saved']);
  });

  it('the crashed window first, then the newest; at most 10 kept (the oldest are dropped)', async () => {
    const { as } = await newSession('s-1');
    const pairs = Array.from({ length: 12 }, (_, i) => pair(`s-${i}`, r(`card ${i}`, 1000 + i)));
    const plan = as.planRecovery(pairs, { me: 's-me', alive: [], prefer: 's-3' });
    expect(plan.recoverable.map((p) => p.owner)).toEqual(['s-3', 's-11', 's-10', 's-9', 's-8', 's-7', 's-6', 's-5', 's-4', 's-2']);
    expect(plan.dropped.map((p) => p.owner)).toEqual(['s-0', 's-1']);
    expect(plan.deleteKeys).toEqual(['autosave:s-0', 'autosave-prev:s-0', 'autosave:s-1', 'autosave-prev:s-1']);
  });

  it('older versions’ keys belong to pairs of their own', async () => {
    const { as } = await newSession('s-1');
    expect(as.slotOf('autosave')).toEqual({ owner: as.LEGACY_AUTOSAVE, part: 'main' });
    expect(as.slotOf('recovery-prev')).toEqual({ owner: as.LEGACY_RECOVERY, part: 'prev' });
    expect(as.slotOf('autosave-prev:s-9')).toEqual({ owner: 's-9', part: 'prev' });
    expect(as.slotOf('something else')).toBeNull();
    expect(as.pairKeys(as.LEGACY_RECOVERY)).toEqual({ main: 'recovery', prev: 'recovery-prev' });
  });
});

describe('this window’s records and blob GC', () => {
  it('writes the card and its pictures; a later write without a picture keeps it while the earlier copy needs it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_000_000);
    const c = await newSession('s-a');
    setCard(c, 'Card A', ['x', 'y']);
    expect(await c.as.autosaveNow()).toBe(true);
    expect(blobKeys()).toEqual(['x', 'y']);
    expect(main('s-a')?.project.name).toBe('Card A');
    expect(main('s-a')?.clean).toBe(false);
    expect(main('s-a')?.session).toBe('s-a');

    // the picture y is removed from the card: the first overwrite rotates the old record into
    // the earlier copy (first rotation of the session), which still needs y
    vi.setSystemTime(1_010_000);
    edit(c, ['x']);
    expect(await c.as.autosaveNow()).toBe(true);
    expect(prev('s-a')?.assetIds.sort()).toEqual(['x', 'y']);
    expect(blobKeys()).toEqual(['x', 'y']);

    // within 5 minutes no new rotation: the earlier copy (with y) stays and y stays
    vi.setSystemTime(1_070_000);
    edit(c, ['x', 'z']);
    expect(await c.as.autosaveNow()).toBe(true);
    expect(prev('s-a')?.assetIds.sort()).toEqual(['x', 'y']);
    expect(blobKeys()).toEqual(['x', 'y', 'z']);

    // 5 minutes after the last rotation the earlier copy moves on: y is no longer needed
    vi.setSystemTime(1_010_000 + 5 * 60_000 + 1);
    edit(c, ['x', 'z']);
    expect(await c.as.autosaveNow()).toBe(true);
    expect(prev('s-a')?.assetIds.sort()).toEqual(['x', 'z']);
    expect(blobKeys()).toEqual(['x', 'z']);
  });

  it('a card that could not be restored does not replace the last copy that can; said once', async () => {
    const c = await newSession('s-a');
    const small = setCard(c, 'Fits', ['x']);
    expect(await c.as.autosaveNow()).toBe(true);
    ui.toasts.length = 0;
    const size = (widthPx: number) => c.store.useStore.getState().updateProject((d) => void (d.canvas.widthPx = widthPx));
    for (const w of [9000, 9001, 9002]) {
      size(w);
      expect(await c.as.autosaveNow()).toBe(false);
    }
    expect(main('s-a')?.project).toEqual(small);
    expect(ui.toasts.map((t) => t.text)).toEqual([expect.stringMatching(/too large to open: 9002? by|too large to open: 9000 by .*copy from before is kept/)]);
    // smaller again: written again
    size(small.canvas.widthPx);
    expect(await c.as.autosaveNow()).toBe(true);
    expect(ui.toasts).toHaveLength(1);
  });

  it('a card that only a card file could not hold is still copied here, and said once', async () => {
    const c = await newSession('s-a');
    setCard(c, 'Heavy', ['x']);
    const heavy = new Blob(['x'], { type: 'image/png' });
    Object.defineProperty(heavy, 'size', { value: 1024 ** 3 + 1 });
    c.assets.registerAsset(meta('x'), heavy);
    ui.toasts.length = 0;
    expect(await c.as.autosaveNow()).toBe(true);
    edit(c);
    expect(await c.as.autosaveNow()).toBe(true);
    expect(main('s-a')?.assetIds).toEqual(['x']);
    expect(ui.toasts.map((t) => t.text)).toEqual([expect.stringMatching(/too big to be opened again from a saved file/)]);
  });

  it('a clean (saved) card writes no pictures, is never offered, and its records are cleaned up', async () => {
    const c = await newSession('s-a');
    setCard(c, 'Saved card', ['s'], { dirty: false });
    expect(await c.as.autosaveNow(true)).toBe(true);
    expect(main('s-a')?.clean).toBe(true);
    expect(blobKeys()).toEqual([]);
    const next = await newSession('s-b');
    expect(await next.as.getRecoveryInfo()).toBeNull();
    expect(main('s-a')).toBeUndefined();
  });

  it('nothing changed: no write', async () => {
    const c = await newSession('s-a');
    setCard(c, 'Card', ['a']);
    expect(await c.as.autosaveNow()).toBe(true);
    const n = fake.state.writes;
    expect(await c.as.autosaveNow()).toBe(false);
    expect(fake.state.writes).toBe(n);
    // a write with nothing to do finishes at once: it must not block the next one
    edit(c);
    expect(await c.as.autosaveNow()).toBe(true);
    expect(c.as.getAutosaveStats().writing).toBe(false);
  });
});

describe('after a crash or close: recovery', () => {
  async function crashedSessionWithEarlierCopy(): Promise<void> {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(2_000_000);
    const a = await newSession('s-a');
    setCard(a, 'Crashed card', ['p1', 'p2']);
    await a.as.autosaveNow();
    vi.setSystemTime(2_010_000);
    edit(a, ['p2', 'p3']); // p1 only in the earlier copy
    await a.as.autosaveNow();
    expect(prev('s-a')?.assetIds.sort()).toEqual(['p1', 'p2']);
    expect(main('s-a')?.assetIds.sort()).toEqual(['p2', 'p3']);
    vi.useRealTimers();
  }

  it('the next start offers the card and its earlier copy, moves nothing, and keeps all their pictures', async () => {
    await crashedSessionWithEarlierCopy();
    const b = await newSession('s-b', { crashed: 's-a' });
    const d = await b.as.getRecoveryDetails();
    expect(d.card).toMatchObject({ name: 'Crashed card', session: 's-a' });
    expect(d.earlier?.name).toBe('Crashed card');
    expect(main('s-a')?.assetIds.sort()).toEqual(['p2', 'p3']);
    expect(prev('s-a')?.assetIds.sort()).toEqual(['p1', 'p2']);

    // the user starts fresh with a new card: its autosave must not GC the recoverable pictures
    setCard(b, 'New card', ['n1']);
    expect(await b.as.autosaveNow()).toBe(true);
    expect(blobKeys()).toEqual(['n1', 'p1', 'p2', 'p3']);
    expect(main('s-a')).toBeDefined();
    expect(prev('s-a')).toBeDefined();
    expect(main('s-b')?.project.name).toBe('New card');
  });

  it('a forced write right at startup never touches the earlier session’s records', async () => {
    await crashedSessionWithEarlierCopy();
    const b = await newSession('s-b');
    setCard(b, 'Early card', ['e1']);
    // e.g. the error boundary's forced autosave right at startup
    expect(await b.as.autosaveNow(true)).toBe(true);
    expect(main('s-a')?.project.name).toBe('Crashed card');
    expect(main('s-b')?.project.name).toBe('Early card');
    expect(blobKeys()).toEqual(['e1', 'p1', 'p2', 'p3']);
  });

  it('restoring the card: it and its pictures come back; its earlier copy becomes this window’s earlier copy', async () => {
    await crashedSessionWithEarlierCopy();
    const b = await newSession('s-b');
    expect(await b.as.restoreRecoveryNow('recovery')).toBe(true);
    const st = b.store.useStore.getState();
    expect(st.project.name).toBe('Crashed card');
    expect(st.dirty).toBe(true);
    expect(Object.keys(st.project.assets).sort()).toEqual(['p2', 'p3']);
    expect(b.assets.getAssetBlob('p2')).toBeDefined();
    expect(main('s-a')).toBeUndefined();
    expect(prev('s-a')).toBeUndefined();
    expect(main('s-b')?.project.name).toBe('Crashed card');
    expect(prev('s-b')?.assetIds.sort()).toEqual(['p1', 'p2']);
    expect((await b.as.getRecoveryDetails()).card).toBeNull();
    // keep editing: p1 (only in the earlier copy) must survive the GC
    edit(b, ['p3']);
    expect(await b.as.autosaveNow()).toBe(true);
    expect(blobKeys()).toEqual(['p1', 'p2', 'p3']);
    // and a crash right after restoring still has the earlier copy
    const c = await newSession('s-c', { crashed: 's-b' });
    const d = await c.as.getRecoveryDetails();
    expect(d.card).toMatchObject({ name: 'Crashed card', session: 's-b' });
    expect(d.earlier?.layers).toBeGreaterThan(0);
    expect(prev('s-b')?.assetIds.sort()).toEqual(['p1', 'p2']);
  });

  it('DOC-024: the restored card goes through normalizeProject (a malformed autosave gets its defaults)', async () => {
    await crashedSessionWithEarlierCopy();
    const { canvas: _c, styleId: _s, ...broken } = main('s-a')!.project as unknown as Record<string, unknown>;
    fake.state.records.set('autosave:s-a', { ...main('s-a')!, project: broken });
    const b = await newSession('s-b');
    expect(await b.as.restoreRecoveryNow('recovery')).toBe(true);
    const p = b.store.useStore.getState().project;
    expect(p.canvas.widthPx).toBeGreaterThan(0);
    expect(typeof p.styleId).toBe('string');
    expect(p.name).toBe('Crashed card');
    expect(Object.keys(p.assets).sort()).toEqual(['p2', 'p3']);
  });

  it('restoring the earlier copy keeps the later card (not lost) and its pictures', async () => {
    await crashedSessionWithEarlierCopy();
    const b = await newSession('s-b');
    expect(await b.as.restoreRecoveryNow('recovery-prev')).toBe(true);
    expect(Object.keys(b.store.useStore.getState().project.assets).sort()).toEqual(['p1', 'p2']);
    expect(main('s-a')?.assetIds.sort()).toEqual(['p2', 'p3']);
    expect(prev('s-a')).toBeUndefined();
    edit(b, ['p1']);
    expect(await b.as.autosaveNow()).toBe(true);
    expect(blobKeys()).toEqual(['p1', 'p2', 'p3']);
    // offered again at a later start (here a second window, while B is still open)
    const c = await newSession('s-c', { alive: ['s-b'] });
    expect((await c.as.getRecoveryDetails()).card?.session).toBe('s-a');
  });

  it('discarding throws away the card and its earlier copy; their pictures go at the next write unless the card uses them', async () => {
    await crashedSessionWithEarlierCopy();
    const b = await newSession('s-b');
    await b.as.getRecoveryDetails();
    setCard(b, 'Other', ['p3', 'o1']);
    await b.as.discardRecovery();
    // discardRecovery runs a forced autosave itself
    await b.as.autosaveNow(true);
    expect(main('s-a')).toBeUndefined();
    expect(prev('s-a')).toBeUndefined();
    expect(blobKeys()).toEqual(['o1', 'p3']);
  });

  it('a checkpoint before opening another card keeps the replaced card as the earlier copy', async () => {
    const c = await newSession('s-a');
    setCard(c, 'First', ['f']);
    await c.as.autosaveNow();
    edit(c);
    await c.as.autosaveNow(); // first rotation of the session
    edit(c);
    expect(await c.as.checkpoint('before opening another card', { keepAsEarlier: true })).toBe(true);
    // the other card opens (clean, from a file)
    setCard(c, 'Second', ['s'], { dirty: false });
    await c.as.autosaveNow();
    expect(prev('s-a')?.project.name).toBe('First');
    expect(blobKeys()).toContain('f');
  });

  it('older versions’ records are offered too, and restoring removes them', async () => {
    const a = await newSession('s-a');
    setCard(a, 'Old version card', ['v1']);
    await a.as.autosaveNow();
    // as an older version would have left it
    fake.state.records.set('recovery', { ...main('s-a'), session: undefined });
    fake.state.records.delete('autosave:s-a');
    const b = await newSession('s-b');
    expect((await b.as.getRecoveryDetails()).card?.name).toBe('Old version card');
    expect(await b.as.restoreRecoveryNow()).toBe(true);
    expect(rec('recovery')).toBeUndefined();
    expect(main('s-b')?.project.name).toBe('Old version card');
    expect(blobKeys()).toEqual(['v1']);
  });
});

describe('nothing is lost (critic findings E2E-1, E2E-3, F1–F4)', () => {
  it('F1: a startup check that fails once is retried, and the crashed card is offered', async () => {
    const a = await newSession('s-a');
    setCard(a, 'Crashed card', ['c1', 'c2']);
    await a.as.autosaveNow();
    const b = await newSession('s-b', { crashed: 's-a' });
    fake.state.failReads = 1;
    setCard(b, 'New card', ['n1']);
    expect(await b.as.autosaveNow()).toBe(true);
    expect((await b.as.getRecoveryDetails()).card?.name).toBe('Crashed card');
    expect(main('s-a')?.project.name).toBe('Crashed card');
    expect(blobKeys()).toEqual(['c1', 'c2', 'n1']);
  });

  it('F1: a startup check that keeps failing deletes nothing: the crashed card and its pictures stay for the next start', async () => {
    const a = await newSession('s-a');
    setCard(a, 'Crashed card', ['c1']);
    await a.as.autosaveNow();
    // an older picture nobody needs any more: the GC would normally delete it
    fake.state.blobs.set('stale', { meta: meta('stale'), blob: new Blob(['s']) });
    const b = await newSession('s-b', { crashed: 's-a' });
    fake.state.failReads = 6; // every read of the check and its 2 retries (2 reads each) fails
    setCard(b, 'New card', ['n1']);
    expect(await b.as.autosaveNow()).toBe(true);
    expect(fake.state.failReads).toBe(0);
    expect(main('s-a')?.project.name).toBe('Crashed card');
    expect(main('s-b')?.project.name).toBe('New card');
    expect(blobKeys()).toEqual(['c1', 'n1', 'stale']);
    // the next start works normally and offers it
    const c = await newSession('s-c', { crashed: 's-a' });
    expect((await c.as.getRecoveryDetails()).card?.name).toBe('Crashed card');
  });

  it('F1: a quota error while cleaning up at startup loses nothing', async () => {
    const a = await newSession('s-a');
    setCard(a, 'Saved card', [], { dirty: false });
    await a.as.autosaveNow(true);
    const x = await newSession('s-x', { alive: ['s-a'] });
    setCard(x, 'Unsaved card', ['u1']);
    await x.as.autosaveNow();
    const b = await newSession('s-b');
    fake.state.failNext = 1; // the clean-up of s-a's saved card fails once
    expect((await b.as.getRecoveryDetails()).card?.name).toBe('Unsaved card');
    setCard(b, 'New', ['n1']);
    expect(await b.as.autosaveNow()).toBe(true);
    expect(main('s-x')?.project.name).toBe('Unsaved card');
    expect(blobKeys()).toEqual(['n1', 'u1']);
  });

  it('E2E-3 / F2: "Start fresh (keep the autosave)" keeps it, even after the next session has unsaved work of its own', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(10_000_000);
    const a = await newSession('s-a');
    setCard(a, 'W1 (kept on purpose)', ['w1']);
    await a.as.autosaveNow();
    // session B: the note was answered "Start fresh (keep the autosave)" / "later"
    vi.setSystemTime(10_100_000);
    const b = await newSession('s-b', { crashed: 's-a' });
    expect((await b.as.getRecoveryDetails()).card?.name).toBe('W1 (kept on purpose)');
    setCard(b, 'W2', ['w2a']);
    await b.as.autosaveNow();
    vi.setSystemTime(10_110_000);
    edit(b, ['w2a', 'w2b']);
    await b.as.autosaveNow(); // the first overwrite of the session rotates an earlier copy in
    // session B ends with unsaved work; session C starts
    vi.setSystemTime(10_200_000);
    const c = await newSession('s-c');
    const d = await c.as.getRecoveryDetails();
    expect(d.card?.name).toBe('W2');
    expect(d.more).toBe(1);
    setCard(c, 'Third', ['t']);
    await c.as.autosaveNow();
    expect(recordNames()).toContain('autosave:s-a=W1 (kept on purpose)');
    expect(blobKeys()).toEqual(['t', 'w1', 'w2a', 'w2b']);
    // once W2 is answered, the next start offers W1 again (window C is still open)
    await c.as.discardRecovery();
    await c.as.autosaveNow(); // the write discardRecovery started (it must not land in the next test)
    const e = await newSession('s-e', { alive: ['s-c'] });
    expect((await e.as.getRecoveryDetails()).card?.name).toBe('W1 (kept on purpose)');
  });

  it('F3 / E2E-1: a second window never takes the first window’s live card; GC waits while both autosave; the crashed window’s own card is offered', async () => {
    const a = await newSession('s-a'); // window A, stays open
    setCard(a, 'Card in window A', ['a1']);
    await a.as.autosaveNow();
    const b = await newSession('s-b', { alive: ['s-a'] }); // window B opens while A is open
    expect((await b.as.getRecoveryDetails()).card).toBeNull();
    // A adds a picture; B (which never saw it) autosaves its own card
    edit(a, ['a1', 'a2']);
    expect(await a.as.autosaveNow()).toBe(true);
    setCard(b, 'Card in window B', ['b1']);
    await b.as.autosaveNow();
    expect(blobKeys()).toEqual(['a1', 'a2', 'b1']);
    expect(main('s-a')?.project.name).toBe('Card in window A');
    // window A crashes; the next start (B still open) offers A's card, not B's
    const c = await newSession('s-c', { alive: ['s-b'], crashed: 's-a' });
    const d = await c.as.getRecoveryDetails();
    expect(d.card).toMatchObject({ name: 'Card in window A', session: 's-a' });
    expect(d.more).toBe(0);
    expect(await c.as.restoreRecoveryNow()).toBe(true);
    expect(Object.keys(c.store.useStore.getState().project.assets).sort()).toEqual(['a1', 'a2']);
    expect(main('s-b')?.project.name).toBe('Card in window B');
  });

  it('F4: the crashed window’s card is offered first, even when another unanswered card is newer', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(20_000_000);
    const b = await newSession('s-b');
    setCard(b, 'Foo', ['f']);
    await b.as.autosaveNow();
    // another window (opened while B runs) leaves a newer unsaved card behind
    vi.setSystemTime(20_000_000 + 3_600_000);
    const a = await newSession('s-a', { alive: ['s-b'] });
    setCard(a, 'Bar', ['b']);
    await a.as.autosaveNow();
    // then B crashes
    const c = await newSession('s-c', { crashed: 's-b' });
    const d = await c.as.getRecoveryDetails();
    expect(d.card).toMatchObject({ name: 'Foo', session: 's-b' });
    expect(d.more).toBe(1);
  });
});

describe('races with another card and another window', () => {
  it('a write still running when another card opens keeps the pictures its record lists (the open clears them)', async () => {
    const a = await newSession('s-a');
    setCard(a, 'Card A', ['a1']);
    await a.as.autosaveNow();
    edit(a, ['a1', 'a2']); // the newest photo
    const before = a.as.checkpoint('before opening another card', { keepAsEarlier: true });
    a.assets.clearAssets(); // the open gave up waiting for it (2 s) and goes on
    expect(await before).toBe(true);
    expect(main('s-a')?.assetIds.sort()).toEqual(['a1', 'a2']);
    expect(blobKeys()).toEqual(['a1', 'a2']);
  });

  it('a window back from the back/forward cache: a window that took its card for gone never cleans up its new pictures', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(30_000_000);
    const b = await newSession('s-b');
    setCard(b, 'Card in window B', ['b1']);
    await b.as.autosaveNow();
    // B is closed (pagehide) but kept in the back/forward cache; A starts and finds B's card to restore
    vi.setSystemTime(30_100_000);
    const a = await newSession('s-a');
    expect((await a.as.getRecoveryDetails()).card?.session).toBe('s-b');
    setCard(a, 'Card in window A', ['a1']);
    await a.as.autosaveNow();
    // B comes back, imports a photo and autosaves it
    vi.setSystemTime(30_200_000);
    edit(b, ['b1', 'p']);
    expect(await b.as.autosaveNow()).toBe(true);
    expect(main('s-b')?.assetIds.sort()).toEqual(['b1', 'p']);
    // A's next write has a picture of its own to clean up
    edit(a, ['a2']);
    expect(await a.as.autosaveNow()).toBe(true);
    expect(blobKeys()).toEqual(expect.arrayContaining(['a2', 'b1', 'p']));
  });
});

describe('failures are not silent', () => {
  it('two failures in a row show ONE toast; again only after a success and new failures', async () => {
    const c = await newSession('s-a');
    setCard(c, 'Card', ['a']);
    await c.as.getRecoveryDetails(); // startup check done (it reads only)
    fake.state.failNext = 3;
    expect(await c.as.autosaveNow(true)).toBe(false);
    expect(ui.toasts).toHaveLength(0);
    expect(await c.as.autosaveNow(true)).toBe(false);
    expect(ui.toasts).toHaveLength(1);
    expect(ui.toasts[0].text).toBe("Autosave isn't working (the browser has no storage space left). Save with Ctrl+S to be safe.");
    expect(await c.as.autosaveNow(true)).toBe(false);
    expect(ui.toasts).toHaveLength(1);
    expect(await c.as.autosaveNow(true)).toBe(true);
    fake.state.failNext = 2;
    await c.as.autosaveNow(true);
    await c.as.autosaveNow(true);
    expect(ui.toasts).toHaveLength(2);
  });

  it('createFailureTracker', async () => {
    const { as } = await newSession('s-a');
    const f = as.createFailureTracker(2);
    expect([f.fail(), f.fail(), f.fail()]).toEqual([false, true, false]);
    f.ok();
    expect([f.fail(), f.fail()]).toEqual([false, true]);
  });

  it('describes storage errors in plain words', async () => {
    const { as } = await newSession('s-a');
    const named = (name: string, msg = '') => Object.assign(new Error(msg), { name });
    expect(as.describeAutosaveError(named('QuotaExceededError'))).toBe('the browser has no storage space left');
    expect(as.describeAutosaveError(named('InvalidStateError', 'The database connection is closing.'))).toBe('the browser closed its storage');
    expect(as.describeAutosaveError(named('TimeoutError', 'writing the autosave timed out'))).toBe('the browser storage did not answer');
  });
});

describe('change debounce (fake timers)', () => {
  it('saves 2.5 s after the last change', async () => {
    vi.useFakeTimers();
    const { as } = await newSession('s-a');
    const run = vi.fn();
    const s = as.createSaveScheduler({ delayMs: 2500, maxWaitMs: 12_000, run });
    s.poke();
    vi.advanceTimersByTime(1000);
    s.poke();
    vi.advanceTimersByTime(2499);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(s.pending()).toBe(false);
  });

  it('continuous editing saves at most 12 s after the first change, then starts a new window', async () => {
    vi.useFakeTimers();
    const { as } = await newSession('s-a');
    const times: number[] = [];
    const t0 = Date.now();
    const s = as.createSaveScheduler({ delayMs: 2500, maxWaitMs: 12_000, run: () => times.push(Date.now() - t0) });
    for (let t = 0; t < 30_000; t += 500) {
      s.poke();
      vi.advanceTimersByTime(500);
    }
    vi.advanceTimersByTime(3000);
    // 12 s after the first change; the next change (at 12 s) opens a new 12 s window; after the
    // last change (29.5 s) it saves 2.5 s later
    expect(times).toEqual([12_000, 24_000, 32_000]);
  });

  it('a hand that drags holds a due save up until it is still, but never past the longest wait', async () => {
    vi.useFakeTimers();
    const { as } = await newSession('s-a');
    const times: number[] = [];
    let t0 = Date.now(), moving = false;
    const s = as.createSaveScheduler({ delayMs: 2500, maxWaitMs: 12_000, run: () => times.push(Date.now() - t0), held: () => moving, holdMs: 20_000 });
    const from = () => ((t0 = Date.now()), (times.length = 0));
    // due after 2.5 s; the hand is still after 4 s
    s.poke();
    moving = true;
    vi.advanceTimersByTime(4000);
    expect(times).toEqual([]);
    expect(s.pending()).toBe(true);
    moving = false;
    vi.advanceTimersByTime(as.HELD_LOOK_MS);
    expect(times.length).toBe(1);
    expect(times[0]).toBeLessThanOrEqual(4000 + as.HELD_LOOK_MS);
    // the hand does not rest: 12 s after the first change, as without it, also when it goes on changing the card
    for (const changes of [false, true]) {
      from();
      moving = true;
      s.poke();
      for (let t = 0; t < 13_000; t += 100) {
        vi.advanceTimersByTime(100);
        if (changes && t < 11_000) s.poke();
      }
      expect(times).toEqual([12_000]);
    }
    // slower writes have raised the wait to 30 s: a hand holds it up for 20 (the regular save would have come by then)
    s.setTiming(10_000, 30_000);
    from();
    s.poke();
    vi.advanceTimersByTime(40_000);
    expect(times).toEqual([20_000]);
    // asked for at once (the page is hidden, something risky begins): no hand holds that up
    from();
    s.poke();
    s.flush();
    expect(times).toEqual([0]);
  });

  it('the regular save that comes into a drag is made when the hand is still, not at the end of the changes', async () => {
    vi.useFakeTimers();
    const { as } = await newSession('s-a');
    const times: number[] = [], t0 = Date.now();
    let moving = true;
    const s = as.createSaveScheduler({ delayMs: 2500, maxWaitMs: 12_000, run: () => times.push(Date.now() - t0), held: () => moving });
    s.hurry(); // (nothing to save)
    expect(s.pending()).toBe(false);
    s.poke();
    vi.advanceTimersByTime(1000);
    s.hurry();
    for (let t = 0; t < 2000; t += 100) vi.advanceTimersByTime(100), s.poke();
    expect(times).toEqual([]);
    moving = false;
    vi.advanceTimersByTime(100);
    expect(times.length).toBe(1);
    // (and the next change waits its 2.5 s again)
    s.poke();
    vi.advanceTimersByTime(2400);
    expect(times.length).toBe(1);
    vi.advanceTimersByTime(100);
    expect(times.length).toBe(2);
  });

  it('a hand moves while it drags: not when it only passes, rests, or has let go', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    const { handMoves, STILL_MS, watchHand } = await import('../hand');
    const on = new Map<string, (e: object) => void>();
    watchHand({ addEventListener: (type: string, fn: (e: object) => void) => void on.set(type, fn) } as unknown as Window);
    const move = (buttons: number) => on.get('pointermove')!({ buttons });
    expect(handMoves()).toBe(false);
    move(0);
    expect(handMoves()).toBe(false);
    move(1);
    expect(handMoves()).toBe(true);
    vi.advanceTimersByTime(STILL_MS - 1);
    expect(handMoves()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(handMoves()).toBe(false);
    move(1);
    on.get('pointerup')!({});
    expect(handMoves()).toBe(false);
  });

  it('flush and cancel; slower writes raise the debounce', async () => {
    vi.useFakeTimers();
    const { as } = await newSession('s-a');
    const run = vi.fn();
    const s = as.createSaveScheduler({ delayMs: 2500, maxWaitMs: 12_000, run });
    s.poke();
    s.flush();
    expect(run).toHaveBeenCalledTimes(1);
    s.poke();
    s.cancel();
    vi.advanceTimersByTime(20_000);
    expect(run).toHaveBeenCalledTimes(1);
    expect(as.debounceForCost(40)).toEqual({ delayMs: 2500, maxWaitMs: 12_000 });
    expect(as.debounceForCost(151)).toEqual({ delayMs: 5000, maxWaitMs: 15_000 });
    expect(as.debounceForCost(5000).delayMs).toBe(10_000);
    s.setTiming(5000, 15_000);
    s.poke();
    vi.advanceTimersByTime(4999);
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe('autosave keeps the undo history too (DOC-057) and restores it (DOC-024)', () => {
  type HRec = Rec & { history?: { v: 1; undo: unknown[]; redo: unknown[] } };
  const hmain = (id: string) => rec(`autosave:${id}`) as HRec | undefined;

  /** A crashed window with 3 edits, one of them undone (so one redo step), and a picture removed by the first edit. */
  async function crashedWithSteps(): Promise<void> {
    const a = await newSession('s-a');
    setCard(a, 'Steps card', ['p1']);
    const st = () => a.store.useStore.getState();
    st().updateProject((d) => void (d.name = 'One'), { label: 'Rename one' });
    st().updateProject((d) => void delete d.assets.p1, { label: 'Remove photo' });
    st().updateProject((d) => void (d.name = 'Three'), { label: 'Rename three' });
    st().undo();
    expect(await a.as.autosaveNow()).toBe(true);
  }

  it('an unsaved card stores its undo and redo steps; the pictures only the steps need stay in the blobs', async () => {
    await crashedWithSteps();
    const h = hmain('s-a')!.history!;
    expect(h.v).toBe(1);
    expect(h.undo.length).toBe(2);
    expect(h.redo.length).toBe(1);
    // p1 was removed from the card by the second step but the first undo step still shows it
    expect(main('s-a')!.assetIds).toContain('p1');
    expect(blobKeys()).toContain('p1');
  });

  it('a clean (saved) card stores no history', async () => {
    const a = await newSession('s-a');
    setCard(a, 'Saved card', ['p1'], { dirty: false });
    a.store.useStore.getState().updateProject((d) => void (d.name = 'x'), { label: 'Edit' });
    a.store.useStore.setState({ dirty: false });
    expect(await a.as.autosaveNow(true)).toBe(true);
    expect(main('s-a')!.clean).toBe(true);
    expect(hmain('s-a')!.history).toBeUndefined();
  });

  it('restoring brings back the same undo and redo steps and the removed picture; Undo and Redo work', async () => {
    await crashedWithSteps();
    const b = await newSession('s-b', { crashed: 's-a' });
    expect(await b.as.restoreRecoveryNow('recovery')).toBe(true);
    const st = () => b.store.useStore.getState();
    expect(st().project.name).toBe('One');
    expect(st().past.map((e) => e.label)).toEqual(['Rename one', 'Remove photo']);
    expect(st().future.map((e) => e.label)).toEqual(['Rename three']);
    expect(st().dirty).toBe(true);
    expect(b.assets.getAssetBlob('p1')).toBeDefined();
    st().undo(); // undo "Remove photo": the picture is back on the card
    expect(Object.keys(st().project.assets)).toEqual(['p1']);
    st().redo();
    st().redo();
    expect(st().project.name).toBe('Three');
  });

  it('restoring reads with pauses: the card on the screen and its pictures stay until the other is there, all at once', async () => {
    await crashedWithSteps();
    const b = await newSession('s-b', { crashed: 's-a' });
    setCard(b, 'On the screen', ['mine'], { dirty: false });
    const st = () => b.store.useStore.getState(), mine = st().project, seen: string[] = [];
    let over = false, looked = 0;
    const off = b.store.useStore.subscribe((s, was) => {
      if (s.project !== was.project) seen.push(`${s.project.name}: ${b.assets.allAssetIds().join()}`);
    });
    const going = b.as.restoreRecoveryNow('recovery').then((ok) => ((over = true), ok));
    while (!over) {
      if (st().project === mine) expect(b.assets.allAssetIds()).toEqual(['mine']), looked++;
      await new Promise((r) => setTimeout(r, 0));
    }
    off();
    expect(await going).toBe(true);
    expect(looked).toBeGreaterThan(2);
    expect(seen).toEqual(['One: p1']);
    expect(st().past.map((e) => e.label)).toEqual(['Rename one', 'Remove photo']);
  });

  it('what is done on the card on the screen while the other is read becomes the earlier copy', async () => {
    await crashedWithSteps();
    const b = await newSession('s-b', { crashed: 's-a' });
    setCard(b, 'Begun meanwhile', ['mine']);
    const st = () => b.store.useStore.getState();
    expect(await b.as.autosaveNow()).toBe(true);
    const going = b.as.restoreRecoveryNow('recovery');
    st().updateProject((d) => void (d.name = 'Begun, and gone on with'), { label: 'Rename' });
    expect(await going).toBe(true);
    expect(st().project.name).toBe('One');
    expect(main('s-b')!.project.name).toBe('One');
    const earlier = fake.state.records.get('autosave-prev:s-b') as Rec;
    expect(earlier.project.name).toBe('Begun, and gone on with');
    // (and the pictures of both are kept)
    expect(blobKeys()).toEqual(expect.arrayContaining(['mine', 'p1']));
  });

  it('edit and undo between two writes: the record takes the new redo step although the card is the same', async () => {
    const a = await newSession('s-a');
    setCard(a, 'Card', ['p1']);
    const st = () => a.store.useStore.getState();
    expect(await a.as.autosaveNow()).toBe(true);
    const card = st().project;
    st().updateProject((d) => void (d.name = 'x'), { label: 'Rename x' });
    st().undo();
    expect(st().project).toBe(card);
    expect(a.as.hasUnautosavedChanges()).toBe(true);
    expect(await a.as.autosaveNow()).toBe(true);
    expect(hmain('s-a')!.history!.redo).toHaveLength(1);
    expect(a.as.hasUnautosavedChanges()).toBe(false);
  });

  it('a record without history (older version) restores with empty history', async () => {
    await crashedWithSteps();
    const { history: _h, ...noHistory } = hmain('s-a')!;
    fake.state.records.set('autosave:s-a', noHistory);
    const b = await newSession('s-b', { crashed: 's-a' });
    expect(await b.as.restoreRecoveryNow('recovery')).toBe(true);
    expect(b.store.useStore.getState().past).toEqual([]);
    expect(b.store.useStore.getState().future).toEqual([]);
  });

  it('an unreadable history still restores the card (normalised) without steps', async () => {
    await crashedWithSteps();
    fake.state.records.set('autosave:s-a', { ...hmain('s-a')!, history: { v: 1, undo: 'junk', redo: null } });
    const b = await newSession('s-b', { crashed: 's-a' });
    expect(await b.as.restoreRecoveryNow('recovery')).toBe(true);
    expect(b.store.useStore.getState().project.name).toBe('One');
    expect(b.store.useStore.getState().past).toEqual([]);
  });

  it('recovery normalises the card and its steps (a card missing its defaults gets them)', async () => {
    await crashedWithSteps();
    const r = hmain('s-a')!;
    const { canvas: _c, ...broken } = r.project as unknown as Record<string, unknown>;
    fake.state.records.set('autosave:s-a', { ...r, project: broken });
    const b = await newSession('s-b', { crashed: 's-a' });
    expect(await b.as.restoreRecoveryNow('recovery')).toBe(true);
    expect(b.store.useStore.getState().project.canvas.widthPx).toBeGreaterThan(0);
  });

  it('after restoring, this window’s record carries the history again (a second crash keeps it)', async () => {
    await crashedWithSteps();
    const b = await newSession('s-b', { crashed: 's-a' });
    await b.as.restoreRecoveryNow('recovery');
    expect(hmain('s-b')!.history!.undo.length).toBe(2);
    expect(hmain('s-b')!.history!.redo.length).toBe(1);
  });
});

describe('the pieces of the offered card are made while the question stands (project/openAhead.ts)', () => {
  type Read = { project: Project; pictures: [AssetMeta, Blob][] };
  const read = () => ahead.card!.read(new AbortController().signal) as Promise<Read>;

  async function offered(): Promise<Ctx> {
    const a = await newSession('s-a');
    setCard(a, 'Trees', ['p1', 'p2'], { pieces: 2 });
    await a.as.autosaveNow(true);
    ahead.card = null;
    const b = await newSession('s-b');
    await b.as.getRecoveryInfo();
    b.as.workAheadOnOffered();
    return b;
  }

  it('reads the record and writes nothing: neither records, pictures, the store nor "saved / not saved"', async () => {
    const b = await offered();
    const before = structuredClone([...fake.state.records]), blobs = blobKeys(), writes = fake.state.writes, store = b.store.useStore.getState();
    const got = await read();
    expect(got.project.layers).toHaveLength(2);
    expect(got.pictures.map(([m]) => m.id).sort()).toEqual(['p1', 'p2']);
    got.project.layers.length = 0; // (a copy: what is done with it is seen by nobody)
    expect([...fake.state.records]).toEqual(before);
    expect([blobKeys(), fake.state.writes, b.assets.allAssetIds()]).toEqual([blobs, writes, []]);
    expect(b.store.useStore.getState()).toBe(store);
    expect(await b.as.restoreRecoveryNow()).toBe(true);
    expect(b.store.useStore.getState().project.layers).toHaveLength(2);
  });

  it('an autosave in the middle of it is made as ever, and keeps the offered card and its pictures', async () => {
    const b = await offered();
    const reading = read();
    setCard(b, 'Mine', ['p9']);
    await b.as.autosaveNow(true);
    expect(main('s-b')?.project.name).toBe('Mine');
    expect(main('s-a')?.project.name).toBe('Trees');
    expect(blobKeys()).toEqual(['p1', 'p2', 'p9']);
    await reading;
  });

  it('a record that cannot be read is offered as before', async () => {
    await offered();
    const kept = main('s-a')!;
    fake.state.records.set('autosave:s-a', { ...kept, project: { ...kept.project, layers: [null], canvas: null } });
    const c = await newSession('s-c');
    expect((await c.as.getRecoveryInfo())?.name).toBe('Trees');
    c.as.workAheadOnOffered();
    await read().catch(() => null);
    expect((await c.as.getRecoveryInfo())?.name).toBe('Trees');
    expect(main('s-a')?.project.name).toBe('Trees');
  });

  it('a card from an older version gets the pieces it is opened with: the same project both ways', async () => {
    await offered();
    const kept = main('s-a')!;
    const old = structuredClone(kept.project) as unknown as { version?: number; layers: Record<string, unknown>[] };
    for (const l of old.layers) delete l.look;
    fake.state.records.set('autosave:s-a', { ...kept, project: old });
    const c = await newSession('s-c');
    await c.as.getRecoveryInfo();
    c.as.workAheadOnOffered();
    const { project } = await read();
    await c.as.restoreRecoveryNow();
    const { buildKey } = await import('../../build/builder');
    const opened = c.store.useStore.getState().project;
    expect(project.layers.map((l) => buildKey(project, l))).toEqual(opened.layers.map((l) => buildKey(opened, l)));
  });
});
