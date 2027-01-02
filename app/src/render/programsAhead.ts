/**
 * Programs asked for after the start (glitter, the Render tab's, the fuller piece program). Our own context has the extension on by
 * then, and what it links the browser does not keep on disk (glkit.ts, parallel()). So such a program is made in a second, unseen
 * canvas first, whose context has the extension off while it links; ours then gets it from the browser's memory in some ms.
 * A few such canvases at most (glkit.ts): a browser allows about 16 contexts and takes the oldest away, which would be the card's.
 * What nobody waits for is made a few at a time, with a rest between, and only while the page is in sight; after `pagehide` nothing is
 * begun at all (pageSight.ts): a page that is left is gone when what it has handed over is made.
 */
import { PUT_OFF_MS, type GLKit, type Hand } from './glkit';
import { inSight, pageGone } from './pageSight';
import { REST_MS } from './programSteps';

type Source = readonly [name: string, vs: string, fs: string];

export class ProgramsAhead {
  private waiting: { src: Source; ahead: boolean; done: () => void }[] = [];
  private making: { src: Source }[] = [];
  private kit: GLKit | null = null;
  private running = false;
  private ended = false;

  constructor(
    private readonly kitOn: (gl: WebGL2RenderingContext) => GLKit,
    private readonly context: () => WebGL2RenderingContext | null = secondContext,
    private readonly hand: (shortPause?: boolean) => Hand = () => 0,
    /** Has the graphics process got through the card's drawing? Opening a canvas waits for that, and the page with it. */
    private readonly free: (surely: boolean) => boolean = () => true,
    /** So many of what nobody waits for at a time: one where every program is made on the processor. */
    private readonly atATime = 2,
    /** What is asked for while a picture is drawn: that picture goes out before a canvas is opened, which waits behind it in the graphics process. */
    private readonly calm = false,
  ) {}

  /** Something is being made, or waits for its turn. */
  get busy(): boolean {
    return this.running;
  }

  /** Resolves when the browser has the program (or could not make it: then our own context says why). `ahead`: nobody waits for it yet. */
  make(name: string, vs: string, fs: string, ahead = false): Promise<void> {
    return new Promise((done) => {
      this.waiting.push({ src: [name, vs, fs], ahead, done });
      if (this.running) return;
      this.running = true;
      // (what is asked for in one go is made together)
      queueMicrotask(() => void this.run());
    });
  }

  /** Somebody waits for it now, and so for what is made before it. */
  want(...src: Source): void {
    for (const w of this.waiting) if (w.src.every((s, i) => s === src[i])) w.ahead = false;
    if (this.waiting.some((w) => !w.ahead)) for (const m of this.making) if (this.kit?.isPending(...m.src)) void this.kit.programAsync(...m.src);
    if (this.kit?.isPending(...src)) void this.kit.programAsync(...src);
  }

  /** Our own context needs it now: waits for what is left of it, if it is being made. */
  finish(...src: Source): void {
    if (this.kit?.isPending(...src)) this.kit.program(...src);
  }

  dispose(): void {
    this.ended = true;
    this.waiting = [];
    this.close();
  }

  private async run(): Promise<void> {
    if (this.calm) await new Promise((r) => setTimeout(r, 0));
    while (this.waiting.length && !this.ended) {
      const wanted = () => this.waiting.some((w) => !w.ahead);
      // (opening the canvas and closing it stop the page too)
      do {
        await this.until(wanted, true);
        while (!this.ended && !this.free(!wanted())) await new Promise((r) => setTimeout(r, 16));
        // (left, or out of sight, while the graphics process was busy)
      } while (!this.ended && !this.may(wanted));
      if (this.ended) return;
      const now = this.waiting.filter((w) => !w.ahead), batch = (this.making = now.length ? now : this.waiting.slice(0, this.atATime));
      this.waiting = this.waiting.filter((w) => !batch.includes(w));
      let gl: WebGL2RenderingContext | null = null;
      try {
        gl = this.context();
        if (gl) {
          const kit = (this.kit = this.kitOn(gl));
          await Promise.allSettled(batch.map((b) => kit.programAsync(...b.src, b.ahead).then(b.done, b.done)));
        }
      } catch {
        // (it can be lost already when it is handed over: our own context makes them all)
      }
      this.making = [];
      for (const b of batch) b.done();
      await this.until(wanted);
      if (this.ended) return;
      this.close(gl);
      for (const t0 = performance.now(); this.waiting.length && !wanted() && !this.ended && performance.now() - t0 < REST_MS; ) await new Promise((r) => setTimeout(r, 50));
    }
    this.running = false;
  }

  private may(wanted: () => boolean): boolean {
    return wanted() ? !pageGone() : inSight();
  }

  /** Until the hand is still, or somebody waits. `begin`: for something new, so only as long as somebody sees the page. */
  private until(wanted: () => boolean, begin = false): Promise<void> {
    const from = performance.now();
    return new Promise((done) => {
      const look = () => (this.ended || ((!begin || this.may(wanted)) && (wanted() || this.hand(performance.now() - from > PUT_OFF_MS) === 0)) ? done() : void setTimeout(look, 50));
      look();
    });
  }

  private close(gl = this.kit?.gl ?? null): void {
    const kit = this.kit;
    this.kit = null;
    try {
      kit?.dispose();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // gone already
    }
  }
}

function secondContext(): WebGL2RenderingContext | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  return c.getContext('webgl2');
}
