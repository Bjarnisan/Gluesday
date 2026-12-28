/**
 * Programs asked for after the start (glitter, the Render tab's, the fuller piece program). Our own context has the extension on by
 * then, and what it links the browser does not keep on disk (glkit.ts, parallel()). So such a program is made in a second, unseen
 * canvas first, whose context has the extension off while it links; ours then gets it from the browser's memory in some ms.
 * One such canvas at a time: a browser allows about 16 contexts and takes the oldest away, which would be the card's.
 */
import type { GLKit } from './glkit';

type Source = readonly [name: string, vs: string, fs: string];

export class ProgramsAhead {
  private waiting: { src: Source; done: () => void }[] = [];
  private kit: GLKit | null = null;
  private running = false;
  private ended = false;

  constructor(
    private readonly kitOn: (gl: WebGL2RenderingContext) => GLKit,
    private readonly context: () => WebGL2RenderingContext | null = secondContext,
  ) {}

  /** Resolves when the browser has the program (or could not make it: then our own context says why). */
  make(...src: Source): Promise<void> {
    return new Promise((done) => {
      this.waiting.push({ src, done });
      if (this.running) return;
      this.running = true;
      // (what is asked for in one go is made together)
      queueMicrotask(() => void this.run());
    });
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
    while (this.waiting.length && !this.ended) {
      const batch = this.waiting;
      this.waiting = [];
      const gl = this.context();
      if (gl) {
        const kit = (this.kit = this.kitOn(gl));
        await Promise.allSettled(batch.map((b) => kit.programAsync(...b.src)));
        if (this.ended) return;
        this.close();
      }
      for (const b of batch) b.done();
    }
    this.running = false;
  }

  private close(): void {
    const kit = this.kit;
    this.kit = null;
    if (!kit) return;
    kit.dispose();
    kit.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

function secondContext(): WebGL2RenderingContext | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  return c.getContext('webgl2');
}
