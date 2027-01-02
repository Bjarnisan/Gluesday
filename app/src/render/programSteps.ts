/**
 * Drawing in software (gpu/software.ts), the drawing programs that the first picture does not need are made one after another, with a
 * rest between them, once that picture is there: so the graphics process is never more than one program behind, the first picture does
 * not wait behind programs it does not use, and a page that is left is gone when that one is through. All handed over in one go, as with
 * a graphics card, a page closed 12 s after the start took up to half a minute to go.
 *
 * They give way to everything: none is begun while the page is out of sight or a hand is at work. What somebody waits for (`want`: the
 * card that was opened has such a tape, a file is made) is begun at once.
 */
import { inSight, pageGone } from './pageSight';

/** Rest after each, ms: at least this, and as long as the program itself took, up to the second. */
export const REST_MS = 300, REST_MAX_MS = 2000;
/** It has to be quiet for so long before one is begun, ms: no hand at work, no card opened, nothing drawn. The first drag comes in the
 * first seconds, and a large program would hold it up. */
export const QUIET_MS = 3000;
/** How often it looks whether the hand is still and the page in sight, ms. */
const LOOK_MS = 100;
/** A look that comes so much late, or an answer of the graphics process that takes so long: something was going on, ms. */
const LATE_MS = 100;

interface Step {
  name: string;
  /** `ahead`: nobody waits for it yet. */
  start: (ahead: boolean) => Promise<unknown>;
  /** It was begun ahead, and now somebody waits. */
  press?: () => void;
  ahead?: boolean;
  done: () => void;
}

/** How fast they follow each other. */
export interface Pace {
  quietMs: number;
  restMs: number;
  /** So many at once. */
  atATime: number;
}
/** With a graphics card, in a browser that makes its programs for the first time (madeBefore.ts): they are made beside the page and hold nothing up but each
 * other. So once the card's picture is out all are handed on together, and the second canvas makes BESIDE_AT_A_TIME at once (programsAhead.ts): what a card
 * that is opened meanwhile needs then does not stand behind all of them. */
export const BESIDE: Pace = { quietMs: 250, restMs: 0, atATime: Infinity }, BESIDE_AT_A_TIME = 4;
/** At such a start the piece cut with scissors waits so long for word of the card that comes (the saved one is found after 0.1 to 0.2 s): one without such a piece has its own first, ms. */
export const CARD_KNOWN_MS = 300;

export class ProgramSteps {
  private waiting: Step[] = [];
  private readonly going = new Set<Step>();
  private begun = false;
  private over = false;
  private restUntil = 0;
  private quietSince = 0;
  private asking = false;
  private timer: ReturnType<typeof setTimeout> | 0 = 0;
  private readonly idle = new Set<() => void>();

  /** `free`: no hand is at work. `atRest` resolves when the graphics process has done all it was asked for. */
  constructor(
    private readonly free: () => boolean = () => true,
    private readonly atRest: () => Promise<void> = () => Promise.resolve(),
    private readonly pace: Pace = { quietMs: QUIET_MS, restMs: REST_MS, atATime: 1 },
  ) {}

  /** To be made some time. Resolves when it is through (`start` says how it went), or when all of this is given up. */
  later(name: string, start: (ahead: boolean) => Promise<unknown>, press?: () => void): Promise<void> {
    if (this.over) return Promise.resolve();
    return new Promise((done) => {
      this.waiting.push({ name, start, press, done });
      this.look();
    });
  }

  /** The first picture is there: the rest may come. */
  begin(): void {
    this.begun = true;
    this.hold();
    this.look();
  }

  /** Something is going on (a card was opened, the card was drawn): the quiet begins anew. */
  hold(): void {
    this.quietSince = performance.now();
  }

  /** Somebody waits for these. */
  want(is: (name: string) => boolean): void {
    if (pageGone()) return;
    for (const s of this.going) if (s.ahead && is(s.name)) (s.ahead = false), s.press?.();
    const now = this.waiting.filter((s) => is(s.name));
    if (!now.length) return;
    this.waiting = this.waiting.filter((s) => !now.includes(s));
    now.forEach((s) => this.go(s, false));
  }

  /** Somebody waits for all of them. Resolves when they are through. */
  all(): Promise<void> {
    this.want(() => true);
    return this.left ? new Promise((res) => void this.idle.add(res)) : Promise.resolve();
  }

  /** How many are not through yet. */
  get left(): number {
    return this.waiting.length + this.going.size;
  }

  /** Nothing more is begun, and nobody keeps waiting (the renderer goes away). */
  dispose(): void {
    this.over = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = 0;
    const all = [...this.waiting, ...this.going];
    this.waiting = [];
    this.going.clear();
    all.forEach((s) => s.done());
    this.tellIdle();
  }

  private go(s: Step, ahead: boolean): void {
    const t0 = performance.now();
    s.ahead = ahead;
    this.going.add(s);
    const through = (): void => {
      if (!this.going.delete(s)) return; // (given up meanwhile)
      const now = performance.now();
      this.restUntil = this.pace.restMs ? now + Math.min(REST_MAX_MS, Math.max(this.pace.restMs, now - t0)) : 0;
      s.done();
      this.tellIdle();
      this.look();
    };
    s.start(ahead).then(through, through);
  }

  private tellIdle(): void {
    if (this.left) return;
    const all = [...this.idle];
    this.idle.clear();
    all.forEach((f) => f());
  }

  private look(): void {
    if (this.timer || this.asking || !this.begun || !this.waiting.length || this.going.size >= this.pace.atATime) return;
    const now = performance.now();
    if (!inSight() || !this.free()) this.hold();
    else if (now >= this.restUntil && now - this.quietSince >= this.pace.quietMs) return void this.ask();
    this.timer = setTimeout(() => {
      this.timer = 0;
      // (the page stood still: it is not quiet)
      if (performance.now() - now > LOOK_MS + LATE_MS) this.hold();
      this.look();
    }, LOOK_MS);
  }

  /** All is quiet here: is it in the graphics process too? It may still be drawing what was asked for seconds ago. */
  private async ask(): Promise<void> {
    const t0 = performance.now(), since = this.quietSince;
    this.asking = true;
    await this.atRest();
    this.asking = false;
    if (performance.now() - t0 > LATE_MS) this.hold();
    if (this.quietSince === since && inSight() && this.free() && this.waiting.length) while (this.waiting.length && this.going.size < this.pace.atATime) this.go(this.waiting.shift()!, true);
    this.look();
  }
}
