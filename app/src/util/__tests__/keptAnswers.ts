/**
 * For tests that put the same question to a slow, pure function again and again on their way to what they check (the same snowflake for every
 * level of skill, the same card put down under every lamp): the real function answers each question once, and a question that is the same,
 * number for number, gets a copy of that answer. Never where a test
 * asks twice to see that the answer is the same.
 *
 *   vi.mock('../thing', async (orig) => {
 *     const real = await orig<typeof import('../thing')>(), { keptAnswers } = await import('../../util/__tests__/keptAnswers');
 *     return { ...real, slow: keptAnswers(real.slow) };
 *   });
 *
 * Only calls from other modules go through it: a module calls its own functions as ever.
 */

/** The same question: the same numbers (0 is not -0), texts, rows and plain things, all the way in. */
export function sameQuestion(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (ArrayBuffer.isView(a)) {
    const v = b as ArrayBufferView;
    if (a.byteLength !== v.byteLength) return false;
    // (four bytes at a time where they lie so, a picture is large)
    const Unit = (a.byteOffset | v.byteOffset | a.byteLength) % 4 ? Uint8Array : Uint32Array, n = a.byteLength / Unit.BYTES_PER_ELEMENT;
    const x = new Unit(a.buffer as ArrayBuffer, a.byteOffset, n), y = new Unit(v.buffer as ArrayBuffer, v.byteOffset, n);
    for (let i = 0; i < n; i++) if (x[i] !== y[i]) return false;
    return true;
  }
  if (Array.isArray(a)) {
    const y = b as unknown[];
    if (a.length !== y.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameQuestion(a[i], y[i])) return false;
    return true;
  }
  // (a Map, a Date or a thing of a class: not looked into, so never the same)
  if (Object.getPrototypeOf(a) !== Object.prototype) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => k in b && sameQuestion((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** `fn` that answers a question it knows from memory. The `most` questions that were asked last are kept. */
export function keptAnswers<A extends unknown[], R>(fn: (...args: A) => R, most = 100): (...args: A) => R {
  const known: { args: A; answer: R }[] = [];
  return (...args) => {
    for (let i = known.length - 1; i >= 0; i--) {
      if (!sameQuestion(known[i].args, args)) continue;
      const [hit] = known.splice(i, 1);
      known.push(hit);
      return structuredClone(hit.answer);
    }
    // (copies: what comes in and what goes out may be changed later by whoever has it)
    const args_ = structuredClone(args), answer = fn(...args);
    known.push({ args: args_, answer: structuredClone(answer) });
    if (known.length > most) known.shift();
    return answer;
  };
}
