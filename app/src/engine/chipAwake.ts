/**
 * A graphics chip that has nothing to do for a second or two slows itself down, and the next drawing of the card takes it four to eight
 * times as long (16 ms and 130, the same drawing: tests/perf/wake.mjs). That was the first step of nearly every zoom and drag. So while
 * the hand comes to the card after a pause the chip is fed small pieces of work for about 0.2 s, which wakes it every time; and as long as
 * the hand goes on moving a little now and then, which keeps it so. Always two pieces, one behind the other: with a gap after each it
 * never woke. None while something is held, drawn or compiled; none while the hand rests. On the battery only the one round that wakes
 * it when the hand comes after a rest, none to keep it awake while the hand moves about: it goes to sleep again soon (util/battery.ts).
 */
import type { GLKit, Program, RenderTarget } from '../render/glkit';
import { battery } from '../util/battery';

/** So long after work it is still awake (measured: 1.5 s an RTX 3080; an Adreno X2 a little slower after 0.3 s, 1.6 times after 1 s), ms. */
export const AWAKE_MS = 500;
/** After more than this it has to be woken; till then a little work keeps it awake, ms. */
export const DOZED_MS = 900;
/** So much work wakes it, so much keeps it awake (30 did not: 15 to 88 ms for the next drawing; 100: 12 to 23), and a round never lasts longer than that, ms. */
export const WAKE_MS = 220, KEEP_MS = 100, ROUND_MAX_MS = 500;
/** A piece of work takes about so long, asleep or awake (a picture may have to wait for two of them), ms. */
const PIECE_MS = 12;
/** What is over sooner than this was mostly the waiting for the news of it, ms. */
const TELLS_MS = 8;
const FIRST = 16, MOST = 500000;

/** The size of the next piece (steps), after `n` steps that took `ms`. */
export const nextSize = (n: number, ms: number): number => Math.max(FIRST, Math.min(MOST, Math.round(ms < TELLS_MS ? n * 2 : Math.min(n * 2, (n * PIECE_MS) / ms))));
/** So much of it was work. */
export const workIn = (ms: number): number => (ms < TELLS_MS ? 0 : ms);

const VS = `#version 300 es
in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform int u_n;
out vec4 o;
void main() {
  float a = gl_FragCoord.x;
  for (int i = 0; i < u_n; i++) a = fract(sin(a) * 43.5453 + gl_FragCoord.y * 0.37);
  o = vec4(a);
}`;
const NAME = 'chip-awake', SIDE = 256;

export class ChipAwake {
  /** Steps in the next piece; and in the first that was real work of a round that had to wake it. */
  private n = FIRST;
  private asleep = 0;
  /** How quick it was at the end of the last round that woke it, steps a ms. */
  private quick = 0;
  /** Work still to be given in this round, ms. */
  private left = 0;
  private waking = false;
  private program: Program | null = null;
  private asked = false;
  private target: RenderTarget | null = null;
  /** On their way through the chip, the oldest first. */
  private out: { sync: WebGLSync; n: number; at: number }[] = [];
  private since = 0;
  /** When the chip was through with the piece before. */
  private doneAt = 0;
  private timer: ReturnType<typeof setTimeout> | 0 = 0;
  private lastFed = -Infinity;
  private lastMove = -Infinity;
  /** When the hand came after a rest. */
  private arrived = -Infinity;
  /** Pieces given so far (tests). */
  pieces = 0;

  /** `free`: nothing is held, drawn or compiled. */
  constructor(private kit: GLKit, private free: () => boolean, private onBattery: () => boolean = () => battery().on()) {}

  /** The hand moves, with nothing held. `workedAt`: when the chip last had real work. */
  moved(workedAt: number): void {
    const now = performance.now();
    if (now - this.lastMove > DOZED_MS) this.arrived = now;
    this.lastMove = now;
    const idle = now - Math.max(workedAt, this.lastFed);
    if (this.timer || idle < AWAKE_MS || !this.free()) return;
    if (!this.program) {
      if (!this.asked) {
        this.asked = true;
        void this.kit.programAsync(NAME, VS, FS).then((p) => (this.program = p), () => undefined);
      }
      return;
    }
    // (a round that was broken off goes on where it was)
    const waking = idle > DOZED_MS || this.left > KEEP_MS;
    // (on the battery: only in the first moments after the hand itself had rested)
    if (this.onBattery() && !(waking && now - this.arrived < ROUND_MAX_MS)) return;
    this.since = this.doneAt = now;
    this.waking = waking;
    this.left = this.waking ? WAKE_MS : KEEP_MS;
    if (this.waking && this.asleep) this.n = this.asleep;
    this.step();
  }

  private step = (): void => {
    this.timer = 0;
    const gl = this.kit.gl, now = performance.now();
    if (gl.isContextLost()) return void (this.out = []);
    let n = 0, from = 0;
    while (this.out.length && (gl.getSyncParameter(this.out[0].sync, gl.SYNC_STATUS) === gl.SIGNALED || now - this.out[0].at > 1000)) {
      const p = this.out.shift()!;
      gl.deleteSync(p.sync);
      from ||= Math.max(p.at, this.doneAt);
      n += p.n;
    }
    // (two that are found done in one look count as one)
    if (n) {
      const ms = now - from, work = workIn(ms);
      if (work && this.waking && this.left === WAKE_MS) this.asleep = nextSize(this.n, (ms * this.n) / n);
      this.left -= work;
      if (work && this.waking && this.left <= 0) this.quick = n / ms;
      // (it was kept awake with too little: then it is woken again)
      else if (work && !this.waking && n / ms < this.quick * 0.5) (this.waking = true), (this.left = WAKE_MS - 1);
      this.n = nextSize(this.n, (ms * this.n) / n);
      this.doneAt = this.lastFed = now;
    }
    const more = this.left > 0 && now - this.since < ROUND_MAX_MS && this.free();
    if (more) for (let i = this.out.length; i < 2; i++) this.piece(gl);
    if (this.out.length) this.timer = setTimeout(this.step, 1);
  };

  private piece(gl: WebGL2RenderingContext): void {
    this.target ??= this.kit.target(SIDE, SIDE, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    const on = [gl.BLEND, gl.SCISSOR_TEST, gl.DEPTH_TEST].filter((k) => gl.isEnabled(k));
    for (const k of on) gl.disable(k);
    this.target.bind();
    this.program!.use().i('u_n', this.n);
    this.kit.drawQuad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const k of on) gl.enable(k);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (sync) this.out.push({ sync, n: this.n, at: performance.now() });
    this.pieces++;
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = 0;
    for (const p of this.out) this.kit.gl.deleteSync(p.sync);
    this.out = [];
    this.target?.dispose();
    this.target = null;
    this.program = null; // (the kit's own)
  }
}
