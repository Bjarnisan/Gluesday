/**
 * In a new browser the page and the drawing programs take turns with the graphics process.
 *
 * It does one thing after the other. What follows once a program has been made (making it ready for use, its first drawing, in which the driver finishes
 * it) takes it 10 to some 100 ms for each, and some forty of them come within three seconds. Handed over in one go that was one or more seconds in which
 * the page could paint nothing: a menu pressed just before opened at once, pressed just after it opened 2.5 s later, and a button could not be pressed
 * before the card was there (RTX 3080, NFR-199). Now a few at a time, with a mark behind each share, then a screen frame for the page; and after a press
 * nothing until what it changed has been painted. How many go together is found out as it goes, by how long the last ones took on this card.
 *
 * What the first picture is drawn with goes before all the rest. Not where the browser has kept the programs: all of them take 0.1 s together there.
 */
/** Two kinds of work, each with a measure of its own: a first drawing takes several times as long as making ready. */
type Kind = 'ready' | 'draw';
/** KB of program text in the first share, and at least and at most. */
const FIRST_KB = 12, LEAST_KB = 4, MOST_KB = 100;
/** A full share that took less than this, ms: more may go together. Longer than that: fewer. */
const SHORT_MS = 50, LONG_MS = 120;
/** After so much work in short shares the page has a frame, ms. */
const FRAME_AFTER_MS = 60;
/** Screen frames that belong to a press: it is heard, drawn, and seen. */
const PRESS_FRAMES = 3;
/** A page out of sight has no frames: nothing waits for one longer than this, ms. */
const NO_FRAME_MS = 100, NO_PRESS_MS = 500;

export interface TurnEnv {
  now(): number;
  /** The next screen frame. */
  frame(cb: () => void): void;
  after(ms: number, cb: () => void): void;
  /** Sets a mark behind all that the graphics process was given so far; the answer says whether it has got there. */
  mark(): () => boolean;
  /** Tells of every press of a button or key, at once. Returns how to stop that. */
  onPress(cb: () => void): () => void;
}

interface Share {
  kind: Kind;
  kb: number;
  /** When the process could begin with it. */
  from: number;
  /** null until the mark is set: what follows at once belongs to it. */
  got: (() => boolean) | null;
}

export class PageTurns {
  private readonly most: Record<Kind, number> = { ready: FIRST_KB, draw: FIRST_KB };
  private used = 0;
  /** How long the last share of each kind took, ms. */
  private readonly took: Record<Kind, number> = { ready: 0, draw: 0 };
  /** What the graphics process was given and has not done yet, in order. */
  private line: Share[] = [];
  /** Work since the page had its last frame, ms. */
  private worked = 0;
  private frameDue = false;
  private press = 0;
  /** What the first picture is drawn with is still being made ready: the first drawings of all others wait for that. */
  private before = true;
  /** So much of it waits for its turn. */
  wanted = 0;
  private readonly off: () => void;

  constructor(private readonly env: TurnEnv) {
    this.off = env.onPress(() => this.pressed());
  }

  dispose(): void {
    this.off();
  }

  /**
   * May the next share go? `behind`: also while one is still being worked on, for what asks nothing (a question would wait for it, and the page too). Only
   * where they are short: two long ones in a row keep the page waiting, and the moment between them is nothing against them.
   */
  free(behind = false): boolean {
    for (let s = this.line[0]; s?.got?.(); s = this.line[0]) {
      this.line.shift();
      const now = this.env.now(), took = now - s.from;
      if (this.line[0]) this.line[0].from = now;
      this.took[s.kind] = took;
      // (only a full share says that more would fit)
      if (took < SHORT_MS && s.kb > this.most[s.kind] / 2) this.most[s.kind] = Math.min(MOST_KB, this.most[s.kind] * 2);
      else if (took > LONG_MS) this.most[s.kind] = Math.max(LEAST_KB, Math.min(this.most[s.kind], s.kb) / 2);
      if ((this.worked += took) >= FRAME_AFTER_MS && !this.frameDue) this.askFrame();
    }
    const s = this.line[0];
    return !this.press && !this.frameDue && (!s || (behind && this.line.length === 1 && this.took[s.kind] <= LONG_MS));
  }

  /** In a turn: does a program of this size still go with the others? The first always does. */
  room(chars: number, kind: Kind = 'ready'): boolean {
    const kb = chars / 1000;
    if (this.used && this.used + kb > this.most[kind]) return false;
    this.used += kb;
    return true;
  }

  /** The share is given (if there was anything in it). */
  end(kind: Kind = 'ready'): void {
    if (!this.used) return;
    const s: Share = { kind, kb: this.used, from: this.env.now(), got: null };
    this.used = 0;
    this.line.push(s);
    this.env.after(0, () => void (s.got = this.env.mark()));
  }

  /** All that the first picture needs is there. */
  firstDone(): void {
    this.before = false;
  }

  /** The first drawings of these, in turns; resolves when the graphics process has done them. `first`: the first picture needs them. */
  async each<T>(list: readonly T[], chars: (x: T) => number, give: (some: readonly T[]) => void, first = false): Promise<void> {
    while (this.before && !first) await this.pause(16);
    let last: Share | undefined;
    for (let i = 0; i < list.length; ) {
      if (first) this.wanted++;
      while (!this.free(true)) await this.pause(4);
      if (first) this.wanted--;
      const from = i;
      while (i < list.length && this.room(chars(list[i]), 'draw')) i++;
      give(list.slice(from, i));
      this.end('draw');
      last = this.line.at(-1);
    }
    while (last && (this.free(), this.line.includes(last))) await this.pause(4);
  }

  private pause(ms: number): Promise<void> {
    return new Promise((ok) => this.env.after(ms, ok));
  }

  private askFrame(): void {
    this.frameDue = true;
    const on = (): void => {
      if (!this.frameDue) return;
      this.frameDue = false;
      this.worked = 0;
    };
    this.env.frame(on);
    this.env.after(NO_FRAME_MS, on);
  }

  private pressed(): void {
    const mine = ++this.press;
    let left = PRESS_FRAMES;
    const over = (): void => void (this.press === mine && (this.press = 0));
    const next = (): void => (left-- ? this.env.frame(next) : over());
    next();
    this.env.after(NO_PRESS_MS, over);
  }
}

/** For a page and its card. (Where there is no page, in tests, nobody waits for a turn.) */
export function pageTurns(gl: WebGL2RenderingContext): PageTurns | null {
  if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') return null;
  const KINDS = ['pointerdown', 'keydown'] as const;
  return new PageTurns({
    now: () => performance.now(),
    frame: (cb) => void requestAnimationFrame(cb),
    after: (ms, cb) => void setTimeout(cb, ms),
    mark: () => {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), at = performance.now();
      gl.flush();
      let got = !sync;
      return () => {
        if (got || !sync) return true;
        // (one that is never answered holds nobody up)
        if (!gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - at < 20_000) return false;
        gl.deleteSync(sync);
        return (got = true);
      };
    },
    onPress: (cb) => {
      for (const k of KINDS) window.addEventListener(k, cb, { capture: true, passive: true });
      return () => KINDS.forEach((k) => window.removeEventListener(k, cb, { capture: true }));
    },
  });
}
