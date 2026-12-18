/**
 * The structural diff chain (pure, field-agnostic): diff / apply / validate, JSON-semantics
 * equality, sharing rebuilt by `reshare`, and the per-side encoder / decoder.
 *
 * Arrays whose elements all carry a unique string `id` (layers, rig fills) are matched by id;
 * other arrays get an append fast path or an index diff (whole replacement when most of it
 * changed). Identical references are skipped without looking inside, so with immer snapshots a
 * step costs O(changed path). `apply` is copy-on-write: unchanged subtrees keep their references.
 *
 * Untrusted steps (file or record) go through validateStepNode before apply; apply itself also
 * refuses anything that does not fit (HistoryError) and never sets a prototype. The encoder runs
 * the same validateStepNode on every diff it writes, so writer and reader agree on what is storable.
 */
import {
  FORBIDDEN_KEY,
  HistoryError,
  MAX_DECODE_NODES_PER_STEP,
  MAX_DIFF_DEPTH,
  MAX_INDEX_LENGTH,
  errText,
  isPlainObject,
  own,
  type AppendNode,
  type DiffCache,
  type DiffNode,
  type EncodedSides,
  type HistoryEntryV2,
  type IndexNode,
  type KeyedNode,
  type Obj,
  type ObjNode,
  type ReplaceNode,
  type StepRecord,
} from './format';

class SetV {
  readonly v: unknown;
  constructor(v: unknown) {
    this.v = v;
  }
}

/** Every element is a plain object with a unique string id (an empty array counts). */
export function isKeyedArray(arr: readonly unknown[]): boolean {
  if (arr.length && !isPlainObject(arr[0])) return false; // point lists: no Set per call
  const seen = new Set<string>();
  for (const e of arr) {
    if (!isPlainObject(e)) return false;
    const id = e.id;
    if (typeof id !== 'string' || id === FORBIDDEN_KEY || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

const bothNaN = (a: unknown, b: unknown): boolean => typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b);

function dv(a: unknown, b: unknown): DiffNode | SetV | null {
  if (a === b || bothNaN(a, b)) return null;
  if (isPlainObject(a) && isPlainObject(b)) return diffObj(a, b);
  if (Array.isArray(a) && Array.isArray(b)) return diffArr(a, b);
  return new SetV(b);
}

function diffObj(a: Obj, b: Obj): ObjNode | null {
  let s: Obj | undefined;
  let x: string[] | undefined;
  let c: Record<string, DiffNode> | undefined;
  for (const k of Object.keys(b)) {
    const bv = b[k];
    if (bv === undefined) continue;
    if (k === FORBIDDEN_KEY) throw new HistoryError('a "__proto__" key cannot be stored in the history');
    const av = own(a, k) ? a[k] : undefined;
    if (av === undefined) {
      (s ??= {})[k] = bv;
      continue;
    }
    const r = dv(av, bv);
    if (r === null) continue;
    if (r instanceof SetV) (s ??= {})[k] = r.v;
    else (c ??= {})[k] = r;
  }
  for (const k of Object.keys(a)) if (a[k] !== undefined && (!own(b, k) || b[k] === undefined)) (x ??= []).push(k);
  if (!s && !x && !c) return null;
  const n: ObjNode = {};
  if (s) n.s = s;
  if (x) n.x = x;
  if (c) n.c = c;
  return n;
}

/**
 * A list entry stored in an index node's `s` map. JSON semantics: an `undefined` entry (or a hole in
 * a sparse list) IS `null`. Written as undefined, JSON.stringify would drop the map entry, and a
 * file reader would keep the old value (or find a gap) where the in-memory and record paths set it.
 */
const listSlot = (v: unknown): unknown => (v === undefined ? null : v);

function diffArr(a: readonly unknown[], b: readonly unknown[]): KeyedNode | AppendNode | IndexNode | SetV | null {
  if ((a.length || b.length) && isKeyedArray(a) && isKeyedArray(b)) {
    const am = new Map<string, unknown>();
    for (const e of a) am.set((e as Obj).id as string, e);
    let s: Obj | undefined;
    let c: Record<string, DiffNode> | undefined;
    let reordered = a.length !== b.length;
    for (let i = 0; i < b.length; i++) {
      const e = b[i] as Obj;
      const id = e.id as string;
      if (!reordered && (a[i] as Obj).id !== id) reordered = true;
      const old = am.get(id);
      if (old === undefined) {
        (s ??= {})[id] = e;
        continue;
      }
      const r = dv(old, e);
      if (r === null) continue;
      if (r instanceof SetV) (s ??= {})[id] = e;
      else (c ??= {})[id] = r;
    }
    if (!reordered && !s && !c) return null;
    const n: KeyedNode = { t: 'k' };
    if (reordered) n.k = b.map((e) => (e as Obj).id as string);
    if (s) n.s = s;
    if (c) n.c = c;
    return n;
  }
  // append fast path: b = a + tail, the prefix identical by reference
  if (b.length > a.length) {
    let prefix = true;
    for (let i = 0; i < a.length; i++)
      if (a[i] !== b[i]) {
        prefix = false;
        break;
      }
    if (prefix) return { t: 'a', v: b.slice(a.length) };
  }
  let s: Obj | undefined;
  let c: Record<string, DiffNode> | undefined;
  let changed = 0;
  for (let i = 0; i < b.length; i++) {
    if (i >= a.length) {
      (s ??= {})[i] = listSlot(b[i]);
      changed++;
      continue;
    }
    const r = dv(a[i], b[i]);
    if (r === null) continue;
    changed++;
    if (r instanceof SetV) (s ??= {})[i] = listSlot(r.v);
    else (c ??= {})[i] = r;
  }
  if (!changed && a.length === b.length) return null;
  // mostly rewritten (palettes, point lists): replace the whole array
  if (changed > 2 && changed > b.length / 2) return new SetV(b);
  const n: IndexNode = { t: 'i' };
  if (a.length !== b.length) n.n = b.length;
  if (s) n.s = s;
  if (c) n.c = c;
  return n;
}

/**
 * Node that turns `a` into `b` (null = equal under JSON semantics: an undefined-valued key counts as
 * absent, and an undefined list entry or a hole is stored as null). Throws HistoryError for a
 * "__proto__" key it walks into, and may overflow the stack on absurd nesting (callers catch per
 * step). It does not look inside set values: encodeHistorySides validates what it writes.
 */
export function diff(a: unknown, b: unknown): DiffNode | null {
  const r = dv(a, b);
  if (r instanceof SetV) return { r: r.v };
  return r;
}

function put(o: Obj, k: string, v: unknown): void {
  if (k === FORBIDDEN_KEY) Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
  else o[k] = v;
}

function copyObj(a: Obj): Obj {
  if (!own(a, FORBIDDEN_KEY)) return Object.assign({}, a);
  const out: Obj = {};
  for (const k of Object.keys(a)) put(out, k, a[k]);
  return out;
}

const HOLE: unique symbol = Symbol('hole');
const INDEX_RE = /^(0|[1-9][0-9]*)$/;

function indexKey(k: string, limit: number): number {
  if (!INDEX_RE.test(k)) throw new HistoryError(`bad array index "${k.slice(0, 20)}"`);
  const i = Number(k);
  if (i >= limit) throw new HistoryError('array index out of range');
  return i;
}

/**
 * Applies a node copy-on-write: unchanged subtrees keep `a`'s references (sharing is rebuilt).
 * Throws HistoryError when the node does not fit `a` (a corrupt or foreign step).
 */
export function apply(a: unknown, n: DiffNode | null | undefined): unknown {
  if (n === null || n === undefined) return a;
  if (!isPlainObject(n as unknown)) throw new HistoryError('a step is not readable');
  if (own(n, 'r')) return (n as ReplaceNode).r;
  const t = (n as { t?: unknown }).t;
  if (t === 'k') return applyKeyed(a, n as KeyedNode);
  if (t === 'a') {
    const v = (n as AppendNode).v;
    if (!Array.isArray(a) || !Array.isArray(v)) throw new HistoryError('a step does not fit the card (expected a list)');
    return a.concat(v);
  }
  if (t === 'i') return applyIndex(a, n as IndexNode);
  if (t !== undefined) throw new HistoryError('a step has an unknown kind');
  if (!isPlainObject(a)) throw new HistoryError('a step does not fit the card (expected an object)');
  const o = n as ObjNode;
  const out = copyObj(a);
  if (o.s) for (const k of Object.keys(o.s)) put(out, k, o.s[k]);
  if (o.x) for (const k of o.x) delete out[k];
  if (o.c)
    for (const k of Object.keys(o.c)) {
      if (!own(a, k)) throw new HistoryError('a step changes something that is not there');
      put(out, k, apply(a[k], o.c[k]));
    }
  return out;
}

function applyKeyed(a: unknown, n: KeyedNode): unknown[] {
  if (!Array.isArray(a) || !isKeyedArray(a)) throw new HistoryError('a step does not fit the card (expected a list of pieces)');
  const am = new Map<string, unknown>();
  for (const e of a) am.set((e as Obj).id as string, e);
  const order: unknown[] = n.k ?? a.map((e) => (e as Obj).id);
  const seen = new Set<string>();
  const out = order.map((id) => {
    if (typeof id !== 'string' || id === FORBIDDEN_KEY || seen.has(id)) throw new HistoryError('a step has a bad piece list');
    seen.add(id);
    if (n.s && own(n.s, id)) return n.s[id];
    const old = am.get(id);
    if (old === undefined) throw new HistoryError('a step refers to a piece that is not there');
    if (n.c && own(n.c, id)) return apply(old, n.c[id]);
    return old;
  });
  if (n.c) for (const id of Object.keys(n.c)) if (!seen.has(id)) throw new HistoryError('a step changes a piece that is not there');
  if (n.s) for (const id of Object.keys(n.s)) if (!seen.has(id)) throw new HistoryError('a step adds a piece it does not place');
  return out;
}

function applyIndex(a: unknown, n: IndexNode): unknown[] {
  if (!Array.isArray(a)) throw new HistoryError('a step does not fit the card (expected a list)');
  const len = n.n ?? a.length;
  if (!Number.isInteger(len) || len < 0 || len > MAX_INDEX_LENGTH) throw new HistoryError('a step has a bad list length');
  const out: unknown[] = a.slice(0, len);
  const from = out.length;
  while (out.length < len) out.push(HOLE);
  if (n.s) for (const k of Object.keys(n.s)) out[indexKey(k, len)] = n.s[k];
  if (n.c)
    for (const k of Object.keys(n.c)) {
      const i = indexKey(k, Math.min(len, a.length));
      out[i] = apply(a[i], n.c[k]);
    }
  for (let i = from; i < len; i++) if (out[i] === HOLE) throw new HistoryError('a step leaves a gap in a list');
  return out;
}

/**
 * Structural check of an untrusted step (file or record) BEFORE apply: allowed keys per node kind,
 * index keys, keyed elements carry their key as id, no "__proto__" anywhere (set values included),
 * depth and node count limits. Returns the problem, or null.
 */
export function validateStepNode(n: unknown): string | null {
  const budget = { left: MAX_DECODE_NODES_PER_STEP };
  try {
    if (n === null) return null;
    vNode(n, 0, budget);
    return null;
  } catch (e) {
    return e instanceof HistoryError ? e.message : 'a step is not readable';
  }
}

function tick(depth: number, budget: { left: number }): void {
  if (depth > MAX_DIFF_DEPTH) throw new HistoryError('a step is nested too deeply');
  if (--budget.left < 0) throw new HistoryError('a step is too big');
}

function vValue(v: unknown, depth: number, budget: { left: number }): void {
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint') throw new HistoryError('a step holds a value that is not data');
    return;
  }
  tick(depth, budget);
  if (Array.isArray(v)) {
    for (const e of v) vValue(e, depth + 1, budget);
    return;
  }
  for (const k of Object.keys(v)) {
    if (k === FORBIDDEN_KEY) throw new HistoryError('a step holds a forbidden key');
    vValue((v as Obj)[k], depth + 1, budget);
  }
}

function vKeys(n: Obj, allowed: readonly string[]): void {
  for (const k of Object.keys(n)) if (!allowed.includes(k)) throw new HistoryError(`a step has an unknown field "${k.slice(0, 20)}"`);
}

function vMap(m: unknown, depth: number, budget: { left: number }, each: (k: string, v: unknown) => void): void {
  if (m === undefined) return;
  if (!isPlainObject(m)) throw new HistoryError('a step is not readable');
  tick(depth, budget);
  for (const k of Object.keys(m)) {
    if (k === FORBIDDEN_KEY) throw new HistoryError('a step holds a forbidden key');
    each(k, m[k]);
  }
}

function vNode(n: unknown, depth: number, budget: { left: number }): void {
  if (!isPlainObject(n)) throw new HistoryError('a step is not readable');
  tick(depth, budget);
  if (own(n, 'r')) {
    vKeys(n, ['r']);
    vValue(n.r, depth + 1, budget);
    return;
  }
  const t = n.t;
  if (t === 'k') {
    vKeys(n, ['t', 'k', 's', 'c']);
    if (n.k !== undefined) {
      if (!Array.isArray(n.k)) throw new HistoryError('a step has a bad piece list');
      const seen = new Set<string>();
      for (const id of n.k) {
        if (typeof id !== 'string' || id === FORBIDDEN_KEY || seen.has(id)) throw new HistoryError('a step has a bad piece list');
        seen.add(id);
      }
    }
    vMap(n.s, depth + 1, budget, (k, v) => {
      if (!isPlainObject(v) || v.id !== k) throw new HistoryError('a step adds a piece without its id');
      vValue(v, depth + 2, budget);
    });
    vMap(n.c, depth + 1, budget, (_k, v) => vNode(v, depth + 2, budget));
    return;
  }
  if (t === 'a') {
    vKeys(n, ['t', 'v']);
    if (!Array.isArray(n.v)) throw new HistoryError('a step is not readable');
    vValue(n.v, depth + 1, budget);
    return;
  }
  if (t === 'i') {
    vKeys(n, ['t', 'n', 's', 'c']);
    if (n.n !== undefined && (!Number.isInteger(n.n) || (n.n as number) < 0 || (n.n as number) > MAX_INDEX_LENGTH)) throw new HistoryError('a step has a bad list length');
    vMap(n.s, depth + 1, budget, (k, v) => {
      if (!INDEX_RE.test(k)) throw new HistoryError('bad array index');
      vValue(v, depth + 2, budget);
    });
    vMap(n.c, depth + 1, budget, (k, v) => {
      if (!INDEX_RE.test(k)) throw new HistoryError('bad array index');
      vNode(v, depth + 2, budget);
    });
    return;
  }
  if (t !== undefined) throw new HistoryError('a step has an unknown kind');
  vKeys(n, ['s', 'x', 'c']);
  vMap(n.s, depth + 1, budget, (_k, v) => vValue(v, depth + 2, budget));
  if (n.x !== undefined) {
    if (!Array.isArray(n.x)) throw new HistoryError('a step is not readable');
    for (const k of n.x) if (typeof k !== 'string' || k === FORBIDDEN_KEY) throw new HistoryError('a step removes a bad key');
  }
  vMap(n.c, depth + 1, budget, (_k, v) => vNode(v, depth + 2, budget));
}

/** Deep equality under JSON semantics (undefined key = absent, undefined in a list = null, NaN/±Infinity = null). */
export function deepEqualJson(a: unknown, b: unknown): boolean {
  return eqJ(a, b, false);
}
function leafJ(v: unknown, inList: boolean): unknown {
  if (inList && v === undefined) return null;
  if (typeof v === 'number' && !Number.isFinite(v)) return null;
  return v;
}
function eqJ(a0: unknown, b0: unknown, inList: boolean): boolean {
  if (a0 === b0) return true;
  const a = leafJ(a0, inList);
  const b = leafJ(b0, inList);
  if (a === b) return true;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!eqJ(a[i], b[i], true)) return false;
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    for (const k of Object.keys(a)) if (a[k] !== undefined && !eqJ(a[k], own(b, k) ? b[k] : undefined, false)) return false;
    for (const k of Object.keys(b)) if (b[k] !== undefined && (!own(a, k) || a[k] === undefined)) return false;
    return true;
  }
  return false;
}

/**
 * Returns `older` (e.g. a freshly normalized snapshot) with every subtree that is deep-equal to the
 * matching subtree of `newer` (an already shared neighbour) replaced by newer's reference. One
 * pass, O(size of older). Arrays of id'd elements are matched by id. Recursive: a pathologically
 * deep unknown field can overflow the stack, so restoreHistory calls it inside its per-step try.
 *
 * `memo` (optional, one per restore): older subtrees already found deep-equal to a newer one. The
 * chain is applied copy-on-write, so the unchanged raw subtrees that normalizeProject carries over
 * by reference (point lists, strokes, looks) reappear in every older snapshot: with the memo each
 * is compared once per restore instead of once per step. Only immutable values may be passed
 * (restored snapshots are never mutated). The result is the same with or without the memo.
 */
export function reshare<T>(newer: unknown, older: T, memo?: WeakMap<object, unknown>): T {
  return rs(newer, older, memo)[0] as T;
}
function rs(a: unknown, b: unknown, memo: WeakMap<object, unknown> | undefined): [unknown, boolean] {
  if (a === b) return [a, true];
  if (memo && b !== null && typeof b === 'object' && memo.get(b) === a && a !== undefined) return [a, true];
  const r = rsWalk(a, b, memo);
  if (memo && r[1] && b !== null && typeof b === 'object') memo.set(b, a);
  return r;
}
function rsWalk(a: unknown, b: unknown, memo: WeakMap<object, unknown> | undefined): [unknown, boolean] {
  if (isPlainObject(a) && isPlainObject(b)) {
    let same = true;
    const out: Obj = {};
    for (const k of Object.keys(b)) {
      if (b[k] === undefined) continue;
      const [v, s] = rs(own(a, k) ? a[k] : undefined, b[k], memo);
      put(out, k, v);
      if (!s) same = false;
    }
    if (same) for (const k of Object.keys(a)) if (a[k] !== undefined && (!own(b, k) || b[k] === undefined)) same = false;
    return same ? [a, true] : [out, false];
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    // a list of plain values (a point): compare in place, no copies
    if (a.length === b.length) {
      let flat = true;
      let same = true;
      for (let i = 0; i < b.length; i++) {
        const x = a[i];
        const y = b[i];
        if ((x !== null && typeof x === 'object') || (y !== null && typeof y === 'object')) {
          flat = false;
          break;
        }
        if (x !== y && !bothNaN(x, y)) same = false;
      }
      if (flat && same) return [a, true];
    }
    if (b.length && isKeyedArray(a) && isKeyedArray(b)) {
      const am = new Map<string, unknown>();
      for (const e of a) am.set((e as Obj).id as string, e);
      let same = a.length === b.length;
      const out = b.map((e, i) => {
        const match = am.get((e as Obj).id as string);
        const [v, s] = rs(match, e, memo);
        if (!s || a[i] !== match) same = false;
        return v;
      });
      return same ? [a, true] : [out, false];
    }
    let same = a.length === b.length;
    const out = b.map((e, i) => {
      const [v, s] = rs(a[i], e, memo);
      if (!s) same = false;
      return v;
    });
    return same ? [a, true] : [out, false];
  }
  if (bothNaN(a, b)) return [a, true];
  return [b, false];
}

/** Distinct objects/arrays reachable from the roots (a sharing-aware memory proxy; gate G6). */
export function countDistinct(roots: readonly unknown[]): number {
  const seen = new Set<object>();
  const walk = (v: unknown): void => {
    if (v === null || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) for (const e of v) walk(e);
    else for (const k of Object.keys(v)) walk((v as Obj)[k]);
  };
  for (const r of roots) walk(r);
  return seen.size;
}

/** diff(near, far) through the cache (keyed by the far state; a hit only when it was diffed from the same near state). */
export function cachedDiff(cache: DiffCache | null | undefined, near: unknown, far: unknown): DiffNode | null {
  const key = far !== null && typeof far === 'object' ? (far as object) : null;
  if (cache && key) {
    const hit = cache.get(key);
    if (hit && hit.near === near) return hit.d;
  }
  const d = diff(near, far);
  if (cache && key) cache.set(key, { near, d });
  return d;
}

/** validateStepNode's verdict per diff the encoder made (diff nodes are never mutated; DiffCache hits reuse the verdict). */
const storableCache = new WeakMap<object, string | null>();

/**
 * Why a reader would refuse this diff (validateStepNode: a "__proto__" key anywhere, set values
 * included; depth; node count), else null. The writer runs the reader's own check, so it never
 * stores a step that every reader cuts the history at. Validating the in-memory diff is at least
 * as strict as validating its JSON text or structured clone (those only drop or flatten values).
 */
function unstorable(d: DiffNode | null): string | null {
  if (d === null) return null;
  const hit = storableCache.get(d);
  if (hit !== undefined) return hit;
  const p = validateStepNode(d);
  storableCache.set(d, p);
  return p;
}

/**
 * Encodes both sides from the store's lists. `base` is the current project (or the exact doc
 * written as project.json). maxUndo / maxRedo limit how far outward it goes (nearest steps first).
 * Never throws: the first step that cannot be encoded, or that a reader would refuse
 * (validateStepNode), ends its side (`stopped` says why).
 */
export function encodeHistorySides<P>(
  base: P,
  past: readonly HistoryEntryV2<P>[],
  future: readonly HistoryEntryV2<P>[],
  opts: { maxUndo?: number; maxRedo?: number; cache?: DiffCache | null } = {},
): EncodedSides {
  const stopped: EncodedSides['stopped'] = { undo: null, redo: null };
  const side = (n: number, at: (i: number) => HistoryEntryV2<P>, which: 'undo' | 'redo'): StepRecord[] => {
    const out: StepRecord[] = [];
    let near: unknown = base;
    for (let i = 0; i < n; i++) {
      const e = at(i);
      let d: DiffNode | null;
      try {
        d = cachedDiff(opts.cache, near, e.project);
      } catch (err) {
        stopped[which] = `step ${i + 1}: ${errText(err, 'could not be stored')}`;
        break;
      }
      const bad = unstorable(d);
      if (bad !== null) {
        stopped[which] = `step ${i + 1}: ${bad}`;
        break;
      }
      out.push({ id: e.id, label: e.label, at: e.at, d });
      near = e.project;
    }
    return out;
  };
  const undo = side(Math.max(0, Math.min(past.length, opts.maxUndo ?? past.length)), (i) => past[past.length - 1 - i], 'undo');
  const redo = side(Math.max(0, Math.min(future.length, opts.maxRedo ?? future.length)), (j) => future[j], 'redo');
  return { undo, redo, stopped };
}

/** Decodes one side outward from `base`; stops at the first step that fails (the nearer ones are kept). */
export function decodeSide(base: unknown, steps: readonly { d: DiffNode | null }[]): { states: unknown[]; problem: string | null } {
  const states: unknown[] = [];
  let cur = base;
  for (let i = 0; i < steps.length; i++) {
    const p = validateStepNode(steps[i].d);
    if (p) return { states, problem: `step ${i + 1}: ${p}` };
    try {
      cur = apply(cur, steps[i].d);
    } catch (e) {
      return { states, problem: `step ${i + 1}: ${errText(e)}` };
    }
    states.push(cur);
  }
  return { states, problem: null };
}
