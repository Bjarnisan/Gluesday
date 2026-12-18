/**
 * h1-verify (adversarial): property-style fuzzing of diff / apply / validate through the FILE path
 * (JSON text) and the RECORD path (structured clone), with values a card can hold in memory:
 * undefined, NaN, ±Infinity, -0, holes, numeric-like and Object.prototype-named ids, type changes.
 */
import { describe, expect, it } from 'vitest';
import { apply, deepEqualJson, diff, encodeHistorySides, validateStepNode } from '../diff';
import { encodeFileHistory } from '../file';
import { encodeRecordHistory } from '../record';
import { mulberry32, smallCard } from './helpers';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const jsonClone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const ODD_IDS = ['0', '1', '10', 'constructor', 'toString', 'hasOwnProperty', 'valueOf', 'a b', 'ü', 'x.y', ''];

function leaf(r: () => number): Any {
  const k = Math.floor(r() * 12);
  switch (k) {
    case 0:
      return null;
    case 1:
      return Math.round(r() * 1000) / 10;
    case 2:
      return 'txt' + Math.floor(r() * 50);
    case 3:
      return r() < 0.5;
    case 4:
      return NaN;
    case 5:
      return r() < 0.5 ? Infinity : -Infinity;
    case 6:
      return -0;
    case 7:
      return undefined;
    case 8:
      return 1e308;
    case 9:
      return '\ud800 lone surrogate';
    default:
      return Math.floor(r() * 100);
  }
}

function value(r: () => number, depth: number): Any {
  if (depth > 4 || r() < 0.35) return leaf(r);
  const k = Math.floor(r() * 4);
  if (k === 0) {
    const n = Math.floor(r() * 5);
    return Array.from({ length: n }, () => value(r, depth + 1));
  }
  if (k === 1) {
    // keyed list (ids unique, sometimes odd)
    const n = Math.floor(r() * 5);
    const ids = new Set<string>();
    const out: Any[] = [];
    for (let i = 0; i < n; i++) {
      const id = r() < 0.3 ? ODD_IDS[Math.floor(r() * ODD_IDS.length)] : `e${Math.floor(r() * 20)}`;
      if (ids.has(id)) continue;
      ids.add(id);
      out.push({ id, v: value(r, depth + 1) });
    }
    return out;
  }
  const o: Any = {};
  const n = Math.floor(r() * 5);
  for (let i = 0; i < n; i++) o[r() < 0.15 ? ODD_IDS[Math.floor(r() * ODD_IDS.length)] : `k${Math.floor(r() * 8)}`] = value(r, depth + 1);
  return o;
}

/** A copy-on-write edit (untouched subtrees keep their references, as immer does). */
function mutate(v: Any, r: () => number, depth: number): Any {
  if (depth > 5 || v === null || typeof v !== 'object' || r() < 0.25) return r() < 0.5 ? value(r, depth) : leaf(r);
  if (Array.isArray(v)) {
    const a = v.slice();
    const op = Math.floor(r() * 7);
    if (op === 0 && a.length) {
      const i = Math.floor(r() * a.length);
      a[i] = mutate(a[i], r, depth + 1);
    } else if (op === 1) a.push(value(r, depth + 1));
    else if (op === 2 && a.length) a.splice(Math.floor(r() * a.length), 1);
    else if (op === 3 && a.length > 1) a.reverse();
    else if (op === 4 && a.length) a[Math.floor(r() * a.length)] = undefined; // a cleared slot
    else if (op === 5) {
      // a hole (sparse array), as `arr[n] = x` past the end makes
      a[a.length + 1] = leaf(r);
    } else if (a.length) {
      const i = Math.floor(r() * a.length);
      a[i] = mutate(a[i], r, depth + 1);
    }
    return a;
  }
  const o: Any = { ...v };
  const keys = Object.keys(o);
  const op = Math.floor(r() * 4);
  if (op === 0 && keys.length) {
    const k = keys[Math.floor(r() * keys.length)];
    o[k] = mutate(o[k], r, depth + 1);
  } else if (op === 1) o[`k${Math.floor(r() * 8)}`] = value(r, depth + 1);
  else if (op === 2 && keys.length) delete o[keys[Math.floor(r() * keys.length)]];
  else if (keys.length) o[keys[Math.floor(r() * keys.length)]] = undefined;
  return o;
}

/** What a reader of the FILE gets for the far state: apply(JSON(near), JSON(diff)). */
function viaJson(near: Any, far: Any): { ok: boolean; got?: Any; problem?: string | null } {
  const d = diff(near, far);
  const dj = d === null ? null : jsonClone(d);
  const problem = validateStepNode(dj);
  if (problem) return { ok: false, problem };
  const got = apply(jsonClone({ root: near }).root ?? null, dj as Any);
  return { ok: deepEqualJson(got, jsonClone({ root: far }).root ?? null), got };
}

/*
 * DEFECT REPRODUCTIONS (h1-verify), fixed by h1-fix: these were `it.fails` against the codec the
 * verifier found (H1V-1, H1V-2) and pass now.
 */
describe('h1-verify: diff/apply fuzz through JSON text (the file path)', () => {
  it('a slot set to undefined in a list survives the file round trip as null (JSON semantics)', () => {
    // in memory: [1, 2, 3] -> [1, undefined, 3]; a file reader must see [1, null, 3]
    const near = { list: [1, 2, 3] };
    const far = { list: [1, undefined, 3] };
    const d = diff(near, far);
    const got = apply(jsonClone(near), jsonClone(d) as Any) as Any;
    expect(jsonClone(far)).toEqual({ list: [1, null, 3] });
    expect(got).toEqual({ list: [1, null, 3] }); // was [1, 2, 3]: the "s" entry was dropped by JSON.stringify (H1V-1)
  });

  it('a hole in a list (sparse array) survives the file round trip as null', () => {
    const near = { list: ['a', 'b', 'c', 'd'] };
    const holed: Any[] = ['a', 'b', 'c', 'd'];
    delete holed[2];
    const far = { list: holed };
    const d = diff(near, far);
    const got = apply(jsonClone(near), jsonClone(d) as Any) as Any;
    expect(got).toEqual(jsonClone(far)); // was ['a','b','c','d'] (H1V-1)
  });

  it('a list that grows by undefined entries or holes decodes from the file without a gap', () => {
    // index node (not the append fast path: an element before the tail changed too)
    const near = { list: [1, 2, 3, 4] };
    const grown: Any[] = [9, 2, 3, 4];
    grown[5] = 6; // a hole at 4
    const far = { list: grown };
    const d = diff(near, far);
    expect(validateStepNode(jsonClone(d))).toBeNull();
    expect(apply(jsonClone(near), jsonClone(d) as Any)).toEqual({ list: [9, 2, 3, 4, null, 6] });
    const far2 = { list: [9, 2, 3, 4, undefined] };
    expect(apply(jsonClone(near), jsonClone(diff(near, far2)) as Any)).toEqual({ list: [9, 2, 3, 4, null] });
    // in memory and through structured clone the result is the same under JSON semantics
    expect(deepEqualJson(apply(near, structuredClone(d)), far)).toBe(true);
  });

  it('random edit chains: every far state decodes from JSON to JSON(far) (20 seeds x 150 steps)', () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const r = mulberry32(seed * 7919);
      let cur: Any = { id: 'p', layers: value(r, 1), meta: value(r, 1), list: [1, 2, 3, 4] };
      for (let i = 0; i < 150; i++) {
        const next = mutate(cur, r, 0);
        if (next === null || typeof next !== 'object' || Array.isArray(next)) continue;
        const res = viaJson(cur, next);
        if (!res.ok) bad.push(`seed ${seed} step ${i}: ${res.problem ?? 'decoded state differs from JSON(far)'}`);
        cur = next;
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it('random edit chains in memory and through structured clone (the record path) are exact under JSON semantics', () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const r = mulberry32(seed * 104729);
      let cur: Any = { id: 'p', layers: value(r, 1), meta: value(r, 1) };
      for (let i = 0; i < 150; i++) {
        const next = mutate(cur, r, 0);
        if (next === null || typeof next !== 'object' || Array.isArray(next)) continue;
        const d = diff(cur, next);
        const dc = structuredClone(d);
        const p = validateStepNode(dc);
        if (p) bad.push(`seed ${seed} step ${i}: ${p}`);
        else if (!deepEqualJson(apply(structuredClone(cur), dc), next)) bad.push(`seed ${seed} step ${i}: differs`);
        cur = next;
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it('the encoder never writes a step that the reader refuses (writer and reader agree on what is storable)', () => {
    // a layer added with a "__proto__" key inside (normalizeProject keeps unknown layer keys): the
    // encoder diffs it as one "set" value and does not look inside, the reader refuses it.
    const layer = JSON.parse('{"id":"l1","kind":"shape","__proto__":{"x":1}}');
    const near = { id: 'p', layers: [] as Any[] };
    const far = { id: 'p', layers: [layer] };
    const enc = encodeHistorySides(near, [{ id: 'h1', label: 'Add', at: 1, project: far }], []);
    const readerProblem = enc.undo.length ? validateStepNode(JSON.parse(JSON.stringify(enc.undo[0].d))) : null;
    // either the encoder ends the side (and says why) or the reader accepts what was written
    expect({ written: enc.undo.length, stopped: enc.stopped.undo !== null, readerProblem }).toEqual(
      enc.undo.length ? { written: 1, stopped: false, readerProblem: null } : { written: 0, stopped: true, readerProblem: null },
    );
  });

  /*
   * h1-fix: the verifier's version asserted that the writer STORES a 66-level value and the reader
   * accepts it. Design 2.2 keeps the reader's depth limit (64) and says the encoder ends the side at
   * "absurd nesting" with left.reason 'unreadable'. So the fixed contract is agreement the other way:
   * the writer does not store it, says why, and never writes a step a reader refuses. (Against the
   * old codec this still fails: the step was written and the reader refused it.)
   */
  it('a deep value (66 levels) that the reader refuses is not written: the side ends there and says why', () => {
    let deep: Any = 1;
    for (let i = 0; i < 66; i++) deep = { n: deep };
    const near = { id: 'p', extra: null as Any };
    const far = { id: 'p', extra: deep };
    const enc = encodeHistorySides(near, [{ id: 'h1', label: 'Edit', at: 1, project: far }], []);
    const readerProblem = enc.undo.length ? validateStepNode(JSON.parse(JSON.stringify(enc.undo[0].d))) : null;
    expect({ written: enc.undo.length, readerProblem }).toEqual({ written: 0, readerProblem: null });
    expect(enc.stopped.undo).toMatch(/^step 1: a step is nested too deeply/);
    // a value just inside the limit is still written and read back
    let ok: Any = 1;
    for (let i = 0; i < 60; i++) ok = { n: ok };
    const enc2 = encodeHistorySides(near, [{ id: 'h1', label: 'Edit', at: 1, project: { id: 'p', extra: ok } }], []);
    expect(enc2.undo.length).toBe(1);
    expect(enc2.stopped.undo).toBeNull();
    const d2 = JSON.parse(JSON.stringify(enc2.undo[0].d));
    expect(validateStepNode(d2)).toBeNull();
    expect(apply(far, d2)).toEqual({ id: 'p', extra: ok });
  });

  it('nothing a writer stores is refused by a reader: random chains through encodeHistorySides, JSON and validate', () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 10; seed++) {
      const r = mulberry32(seed * 31337);
      const states: Any[] = [{ id: 'p', layers: value(r, 1), meta: value(r, 1) }];
      for (let i = 0; i < 60; i++) {
        const next = mutate(states[states.length - 1], r, 0);
        if (next !== null && typeof next === 'object' && !Array.isArray(next)) states.push(next);
      }
      const cur = states[states.length - 1];
      const past = states.slice(0, -1).map((project, i) => ({ id: `h${i}`, label: 'Edit', at: i, project }));
      const enc = encodeHistorySides(cur, past, []);
      if (enc.stopped.undo) bad.push(`seed ${seed}: stopped ${enc.stopped.undo}`);
      let s: Any = jsonClone(cur);
      enc.undo.forEach((st, i) => {
        const d = jsonClone(st.d);
        const p = validateStepNode(d);
        if (p) bad.push(`seed ${seed} step ${i + 1}: ${p}`);
        else {
          s = apply(s, d);
          if (!deepEqualJson(s, jsonClone(past[past.length - 1 - i].project))) bad.push(`seed ${seed} step ${i + 1}: differs`);
        }
      });
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it('a "__proto__" key inside a set value ends the side in the file and record encoders too (left.reason unreadable)', () => {
    const base = smallCard();
    const star = base.layers.find((l) => l.id === 'l_star') as Any;
    // a duplicate of the star that carries an own "__proto__" key (kept by normalizeProject from a hand-edited file)
    const dup = JSON.parse(JSON.stringify({ ...star, id: 'l_dup' }).replace(/^\{/, '{"__proto__":{"a":1},'));
    const before = base;
    const withDup = { ...base, layers: [...base.layers, dup] };
    const renamed = { ...withDup, name: 'Renamed' };
    // undo side, nearest first: renamed -> withDup (fine), withDup -> before (removes dup: fine)
    // redo side: renamed -> renamed+dup2 (adds a "__proto__" piece whole: refused)
    const dup2 = JSON.parse(JSON.stringify({ ...star, id: 'l_dup2' }).replace(/^\{/, '{"__proto__":{"a":1},'));
    const past = [
      { id: 'h0', label: 'Duplicate', at: 1, project: before },
      { id: 'h1', label: 'Rename card', at: 2, project: withDup },
    ];
    const future = [{ id: 'h2', label: 'Duplicate', at: 3, project: { ...renamed, layers: [...renamed.layers, dup2] } }];
    const f = encodeFileHistory(renamed as never, past as never, future as never, {
      maxSteps: 50,
      keepRemovedPictures: false,
      packedAssetIds: new Set(Object.keys(base.assets)),
      missingAssetIds: new Set(),
      assetSize: () => 64,
      assetMeta: () => null,
      now: 1,
    })!;
    expect(f.kept).toEqual({ undo: 2, redo: 0 });
    expect(f.left).toEqual({ undo: 0, redo: 1, reason: 'unreadable' });
    const r = encodeRecordHistory(renamed as never, past as never, future as never, { assetSize: () => 64 });
    expect(r.history?.undo.length).toBe(2);
    expect(r.history?.redo.length).toBe(0);
    expect(r.history?.left).toEqual({ undo: 0, redo: 1, reason: 'unreadable' });
  });
});
