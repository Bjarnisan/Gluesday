/**
 * Cheaper new pictures in a glide of the zoom where the chip cannot keep up (trial, off unless the address has ?glidefew=1). After every
 * picture drawn at full size in a glide a fence goes into the chip's queue; when it took the chip more than SLOW_MS, the next new
 * pictures of the glide are drawn at half its scale (and kept while twice theirs is within the glide step of gate G14), until a full one
 * is quick again or a new glide starts (none for GLIDE_GAP_MS). A computer or a card that keeps up never sees it.
 *
 * (The first form, no new picture while the chip is still at the last one, did nothing: the browser gives the page no frame until the
 * chip is through, so a glide never found a fence that was not; tests/zoom/glidefew.mjs.)
 */
export const SLOW_MS = 100;
export const GLIDE_GAP_MS = 500;

export const glideFewOn = (): boolean =>
  (globalThis as { __glideFewOn?: boolean }).__glideFewOn ?? (typeof location !== 'undefined' && new URLSearchParams(location.search).get('glidefew') === '1');

type Gl = Pick<WebGL2RenderingContext, 'fenceSync' | 'getSyncParameter' | 'deleteSync' | 'flush' | 'SYNC_GPU_COMMANDS_COMPLETE' | 'SYNC_STATUS' | 'SIGNALED'>;

export class ChipBehind {
  private fence: { sync: WebGLSync; at: number } | null = null;
  /** The last new picture took the chip more than SLOW_MS. */
  private slow = false;
  private asked = -Infinity;
  /** How long the chip took for the last new picture that is through (ms, at most this: it is seen when asked). */
  lastMs = 0;
  constructor(private gl: Gl, private now: () => number = () => performance.now()) {}

  /** A full new picture was just drawn. */
  drew(): void {
    this.check();
    if (this.fence) this.gl.deleteSync(this.fence.sync);
    const sync = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.gl.flush();
    this.fence = sync ? { sync, at: this.now() } : null;
  }

  /** Did the last full new picture take the chip more than SLOW_MS (or does it still)? */
  behind(): boolean {
    const now = this.now();
    if (now - this.asked > GLIDE_GAP_MS) this.slow = false;
    this.asked = now;
    this.check();
    const f = this.fence;
    return this.slow || (!!f && this.now() - f.at > SLOW_MS);
  }

  private check(): void {
    const f = this.fence;
    if (!f || this.gl.getSyncParameter(f.sync, this.gl.SYNC_STATUS) !== this.gl.SIGNALED) return;
    this.lastMs = this.now() - f.at;
    this.slow = this.lastMs > SLOW_MS;
    this.gl.deleteSync(f.sync);
    this.fence = null;
  }

  dispose(): void {
    if (this.fence) this.gl.deleteSync(this.fence.sync);
    this.fence = null;
  }
}
