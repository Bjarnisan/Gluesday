/** Runs work that is written in steps (a generator that stops now and then so that the page can answer) to its end at once. */
export function finish<T>(steps: Generator<void, T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
