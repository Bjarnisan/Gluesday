/**
 * Workers that share a row of jobs with the page (raytrace/shape/sheetsBeside.ts). Whoever is free takes the next one: the page does not wait for a job
 * that nobody has begun, it does it itself. So all are done as soon as they can be, and with no workers at all it is as it was.
 *
 * A job is only put together when it is handed over, and few are on their way at a time: what is copied for a worker would else lie there twice.
 */
export interface Turn<Got> {
  done: boolean;
  /** null: it could not be done there; the page does it. */
  got: Got | null;
}

export interface Crew<Job, Got> {
  /** Puts a job in the row. `make`: the job, and memory of it that may be given away; `bytes`: about how large it is. (Those that take longest first.) `then`: called when it is done, before anybody who waits. */
  add(make: () => { job: Job; give?: ArrayBuffer[] }, bytes: number, then?: (got: Got | null) => void): Turn<Got>;
  /** Loads the workers: there will be work in a moment. */
  warm(): void;
  /** For the page: true if nobody has begun this one. It is out of the row then. */
  take(t: Turn<Got>): boolean;
  /** Nothing more comes for now: a worker with nothing left to do goes, and its memory with it (some 90 MB each). They are loaded again for the next job. */
  noMore(): void;
  /** What the page's own work waits for now, or null; and until that has come. */
  waits: Turn<Got> | null;
  there(): Promise<void>;
  /** Until any job has come back (at once, when it is closed). */
  next(): Promise<void>;
  close(): void;
}

/** Of one worker: so many jobs under way (the page looks for answers only now and then, and it should not stand idle until then), and so many bytes. */
const LIMITS = { jobs: 2, bytes: 12e6, greets: false, from: 1 };

interface Row<Job, Got> extends Turn<Got> { make: (() => { job: Job; give?: ArrayBuffer[] }) | null; bytes: number; then?: (got: Got | null) => void }

export function crew<Job, Got>(count: number, make: (i: number) => Worker, { jobs: JOBS, bytes: BYTES, greets, from } = LIMITS): Crew<Job, Got> {
  type R = Row<Job, Got>;
  /** `there`: it has loaded. (`greets`: it says so with a message. Until then it gets nothing: the page would wait for what it could do itself meanwhile.) */
  const pool: { w: Worker; busy: Map<number, R>; bytes: number; there: boolean }[] = [], row: R[] = [];
  let next = 0, over = false, begun = false, call: (() => void)[] = [];
  let last = false;
  /** Ends the workers that have nothing to do and will have nothing. */
  const thin = (): void => {
    if (!last || row.length) return;
    for (const at of pool.filter((q) => !q.busy.size)) { at.w.terminate(); pool.splice(pool.indexOf(at), 1); }
    begun = pool.length > 0;
  };
  const answer = (t: R, got: Got | null): void => {
    t.got = got;
    t.done = true;
    t.then?.(got);
    const c = call;
    call = [];
    c.forEach((f) => f());
  };
  const start = (): void => {
    begun = true;
    try {
      while (pool.length < count) {
        const at = { w: make(pool.length), busy: new Map<number, R>(), bytes: 0, there: !greets };
        at.w.onmessage = ({ data: { id, got, ready } }: MessageEvent<{ id: number; got: Got | null; ready?: true }>) => {
          if (ready) {
            at.there = true;
            return feed();
          }
          const t = at.busy.get(id);
          if (!t) return;
          at.busy.delete(id);
          at.bytes -= t.bytes;
          answer(t, got);
          feed();
          thin();
        };
        // (it could not be loaded, or fell over: what it had is the page's)
        at.w.onerror = () => {
          at.w.terminate();
          pool.splice(pool.indexOf(at), 1);
          for (const t of at.busy.values()) answer(t, null);
          at.busy.clear();
        };
        pool.push(at);
      }
    } catch {
      over = !pool.length;
    }
  };
  const feed = (): void => {
    if (over) return;
    // (`from`: for fewer jobs than that nobody is fetched, the page is done before they are here)
    if (!begun && row.length >= from) start();
    for (let given = true; given && row.length; ) {
      given = false;
      // (one each before anybody gets a second)
      for (const at of [...pool].sort((a, b) => a.busy.size - b.busy.size)) {
        const t = row[0];
        if (!t || !at.there || at.busy.size >= JOBS || (at.busy.size && at.bytes + t.bytes > BYTES)) continue;
        row.shift();
        const { job, give } = t.make!();
        t.make = null;
        at.busy.set(++next, t);
        at.bytes += t.bytes;
        given = true;
        try {
          at.w.postMessage({ id: next, job }, give ?? []);
        } catch {
          // (something in it cannot be copied)
          at.busy.delete(next);
          at.bytes -= t.bytes;
          answer(t, null);
        }
      }
    }
  };
  return {
    waits: null,
    noMore() { last = true; thin(); },
    add(make, bytes, then) {
      last = false;
      const t: R = { done: false, got: null, make, bytes, then };
      row.push(t);
      feed();
      return t;
    },
    warm() { last = false; if (!begun && !over) start(); },
    take(t) {
      const i = row.indexOf(t as R);
      if (i < 0) return false;
      row.splice(i, 1);
      (t as R).make = null;
      thin();
      return true;
    },
    async there() {
      const { waits } = this;
      while (waits && !waits.done && !over) await new Promise<void>((r) => call.push(r));
    },
    next: () => (over ? Promise.resolve() : new Promise((r) => call.push(r))),
    close() {
      over = true;
      row.length = 0;
      for (const { w, busy } of pool.splice(0)) { w.terminate(); busy.clear(); }
      const c = call;
      call = [];
      c.forEach((f) => f());
    },
  };
}
