/**
 * The restore pipeline (pure; the normalizer and checks are injected): an untrusted chain (file or
 * autosave record) becomes store entries, one migrated snapshot at a time, newest first.
 *
 * Per side, outward from the current card: validate the step, apply it to the RAW neighbour (the
 * chain is applied to raw JSON, never to migrated objects), then in ONE try pin the ids, normalize
 * (zip.ts normalizeProject: every migration with the snapshot's own styleId), fix up, check the
 * pictures and reshare against the NORMALIZED neighbour. The first failure ends that side and
 * everything nearer is kept. At most MAX_STEPS_PER_SIDE_DECODE steps per side are decoded, and a
 * step that would take the restore over RESTORE_WORK_MAX is refused BEFORE it is read. The work is
 * counted, not timed: the same file always gives the same steps, however busy the computer is.
 * Never throws.
 */
import { finish } from '../../util/steps';
import { reshare, apply, validateStepNode } from './diff';
import {
  MAX_STEPS_PER_SIDE_DECODE,
  RESTORE_NEW_PIECE_UNITS,
  RESTORE_WORK_MAX,
  errText,
  isPlainObject,
  sanitizeStepMeta,
  type DiffNode,
  type HistoryEntryV2,
  type HistoryLeftOut,
  type Obj,
  type RestoreDeps,
  type RestoredHistory,
  type TrimReason,
} from './format';

export { sanitizeStepMeta };

/**
 * The layer kinds zip.ts normalizeProject keeps (its `LAYER_KINDS`, not exported yet). A test
 * asserts this equals zip.ts's list. After Gate 0, zip.ts exports LAYER_KINDS and this constant
 * gives way to the import.
 */
export const CARD_LAYER_KINDS: ReadonlySet<string> = new Set(['image', 'text', 'shape', 'tape', 'glue', 'glitter', 'craft']);

/**
 * The raw (pre-normalize) snapshot must belong to the same card: same project id (a missing id is
 * pinned to the main card's id by copy, never by mutation) and pieces of a known kind with unique
 * non-empty ids (otherwise normalizeProject would invent random ones). Returns the (possibly
 * copied) raw snapshot, or a problem.
 */
export function pinRawSnapshot(raw: unknown, mainId: string, layerKinds: ReadonlySet<string>): { raw: Obj } | { problem: string } {
  if (!isPlainObject(raw)) return { problem: 'a step is not a card' };
  let out = raw;
  if (raw.id === undefined) out = { ...raw, id: mainId };
  else if (raw.id !== mainId) return { problem: 'a step belongs to another card' };
  const layers = out.layers;
  if (layers !== undefined) {
    if (!Array.isArray(layers)) return { problem: 'a step has no piece list' };
    const seen = new Set<string>();
    for (const l of layers) {
      if (!isPlainObject(l) || !layerKinds.has(l.kind as string)) continue; // normalize skips these (with a warning)
      if (typeof l.id !== 'string' || !l.id || seen.has(l.id)) return { problem: 'a step has pieces without stable ids' };
      seen.add(l.id);
    }
  }
  return { raw: out };
}

/** Assets a snapshot needs: its metas plus what its pieces / background / mood board reference. */
export function neededAssetIds<P extends { assets?: Record<string, unknown> }>(snap: P, referenced: (s: P) => Iterable<string>): string[] {
  const ids = new Set<string>(Object.keys(snap.assets ?? {}));
  for (const id of referenced(snap)) ids.add(id);
  return [...ids];
}

/**
 * The reader's picture check (file and record alike): a restored snapshot may need only pictures
 * that are available (registered, or in this file) or that the CARD ITSELF already lacks
 * (brokenAtOpen = neededAssetIds(main) minus available). This mirrors the writer's brokenOk.
 */
export function makePictureCheck<P>(needed: (snap: P) => readonly string[], available: (id: string) => boolean, brokenAtOpen: ReadonlySet<string>): (snap: P) => string | null {
  return (snap) => {
    for (const id of needed(snap)) if (!available(id) && !brokenAtOpen.has(id)) return 'needs a picture the file does not have';
    return null;
  };
}

/**
 * The open-time rename for restored snapshots: only when io.ts renamed the main card (its raw name
 * was a default name), and only snapshots that carry that same raw name.
 */
export function makeOpenRenameFixup<P extends { name: string }>(renamedFrom: string | null): ((snap: P, main: P) => P) | undefined {
  if (renamedFrom === null) return undefined;
  return (snap, main) => (snap.name === renamedFrom && main.name !== renamedFrom ? { ...snap, name: main.name } : snap);
}

/**
 * How much there is to read in a raw snapshot (see RESTORE_WORK_MAX): every piece on every page, dear when it was not in a
 * snapshot before (`seen`), and the entries of the other lists (pictures, groups, marks), three levels down.
 */
function workOf(raw: Obj, seen: WeakSet<object>, sizes: WeakMap<object, number>): number {
  const entries = (v: unknown, deep: number): number => {
    if (v === null || typeof v !== 'object') return 0;
    const known = sizes.get(v);
    if (known !== undefined) return known;
    let n = 1;
    if (deep > 0) for (const x of Object.values(v)) n += entries(x, deep - 1);
    sizes.set(v, n);
    return n;
  };
  const pieces = (v: unknown): number => {
    if (!Array.isArray(v)) return 0;
    let n = v.length;
    for (const l of v) if (l !== null && typeof l === 'object' && !seen.has(l)) { seen.add(l); n += RESTORE_NEW_PIECE_UNITS; }
    return n;
  };
  let work = 1;
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'layers') work += pieces(v);
    else if (k === 'opening' && isPlainObject(v) && isPlainObject(v.parked)) {
      for (const page of Object.values(v.parked)) if (isPlainObject(page)) for (const [f, x] of Object.entries(page)) work += f === 'layers' ? pieces(x) : entries(x, 2);
    } else work += entries(v, 2);
  }
  return work;
}

/**
 * Untrusted chain -> store entries (see the file comment). `rawBase` is the raw (pre-normalize)
 * value the chain was diffed from; `main` is the normalized current card. Never throws.
 */
export function restoreHistory<P>(rawBase: unknown, main: P, undo: readonly unknown[], redo: readonly unknown[], deps: RestoreDeps<P>): RestoredHistory<P> {
  return finish(restoreHistorySteps(rawBase, main, undo, redo, deps));
}

/** The same with a pause after every undo step it reads (util/stepRunner.ts). */
export function* restoreHistorySteps<P>(rawBase: unknown, main: P, undo: readonly unknown[], redo: readonly unknown[], deps: RestoreDeps<P>): Generator<void, RestoredHistory<P>> {
  const most = deps.maxWork ?? RESTORE_WORK_MAX;
  let work = 0;
  const known = new WeakSet<object>();
  const sizes = new WeakMap<object, number>();
  const problems: string[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  const left: HistoryLeftOut = { undo: 0, redo: 0, reason: null };
  // raw subtrees already found equal to a shared one (see reshare): each is compared once per restore
  const memo = new WeakMap<object, unknown>();
  type Outcome = { snap: P } | { reason: TrimReason; msg: string };
  const migrate = (next: unknown, near: unknown): Outcome => {
    const pinned = deps.pin(next);
    if ('problem' in pinned) return { reason: 'unreadable', msg: pinned.problem };
    let snap = deps.normalize(pinned.raw, warnings);
    if (deps.fixup) snap = deps.fixup(snap, main);
    const bad = deps.check ? deps.check(snap) : null;
    if (bad) return { reason: 'missing-picture', msg: bad };
    return { snap: reshare(near, snap, memo) };
  };
  const side = function* (steps: readonly unknown[], which: 'undo' | 'redo', out: HistoryEntryV2<P>[]): Generator<void, void> {
    let raw: unknown = rawBase;
    let near: unknown = main;
    const n = Math.min(steps.length, MAX_STEPS_PER_SIDE_DECODE);
    for (let i = 0; i < n; i++) {
      const stop = (reason: TrimReason, msg: string): void => {
        left[which] = steps.length - i;
        left.reason = left.reason ?? reason;
        problems.push(`${which} step ${i + 1}: ${msg}`);
      };
      const st = steps[i];
      const d = isPlainObject(st) ? ((st.d as DiffNode | null | undefined) ?? null) : undefined;
      if (d === undefined) {
        stop('unreadable', 'not readable');
        return;
      }
      const p = validateStepNode(d);
      if (p) {
        stop('unreadable', p);
        return;
      }
      let next: unknown;
      let r: Outcome;
      try {
        next = apply(raw, d);
        // an absurd step is not read at all, so its state never becomes an undo / redo step one click from the engine
        const own = isPlainObject(next) ? workOf(next, known, sizes) : 1;
        if (work + own > most) r = { reason: 'work', msg: 'far more than a card holds, it and older steps left out' };
        else {
          work += own;
          r = migrate(next, near);
        }
      } catch (e) {
        r = { reason: 'unreadable', msg: errText(e, 'could not be updated') };
      }
      if ('reason' in r) {
        stop(r.reason, r.msg);
        return;
      }
      out.push({ ...sanitizeStepMeta(st, seen, deps.newStepId), project: r.snap });
      raw = next;
      near = r.snap;
      yield;
    }
    if (steps.length > n) {
      left[which] = steps.length - n;
      left.reason = left.reason ?? 'steps';
    }
  };
  const safeSide = function* (steps: readonly unknown[], which: 'undo' | 'redo'): Generator<void, HistoryEntryV2<P>[]> {
    const out: HistoryEntryV2<P>[] = [];
    try {
      yield* side(Array.isArray(steps) ? steps : [], which, out);
    } catch (e) {
      // belt and braces: nothing above should throw, but opening must never fail because of history
      left[which] = Math.max(left[which], (Array.isArray(steps) ? steps.length : 0) - out.length);
      left.reason = left.reason ?? 'unreadable';
      problems.push(`${which}: ${errText(e)}`);
    }
    return out;
  };
  const pastNearFirst = yield* safeSide(undo, 'undo');
  const future = yield* safeSide(redo, 'redo');
  return { past: pastNearFirst.reverse(), future, problems, warnings, left };
}
