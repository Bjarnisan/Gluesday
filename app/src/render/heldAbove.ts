/**
 * A held piece in the standard view, the owner's idea (trial, off unless the address has ?heldabove=1): while a piece is dragged, what
 * lies above it is drawn once and laid over every picture of the drag, instead of being drawn again each time.
 *
 * Everything above draws onto what is below it either over it (ONE, ONE_MINUS_SRC_ALPHA: pieces, tape, glue, glitter) or by multiplying
 * it (DST_COLOR, ZERO: the shadows of pieces; DST_COLOR, SRC_COLOR: some glue). Each of those makes a pixel below b into b * m + c, and so
 * do all of them one after the other: what lies above is two pictures, C (drawn onto 0) and M + C (drawn onto 1), and a picture of the
 * drag is below * M + C. That is before the capture, which runs as ever. It is not exact in three things: tape does not drape over the
 * moved piece, the shadows from above fall at the heights there were when they were made, and the heights of what lies above are left
 * out of the picture (the capture reads them only for its own light). At rest the exact picture is drawn again (Frame.loose).
 *
 * Made in strips over several pictures while the exact way goes on, and only where the exact way was slow in this very drag.
 */
import type { RenderLayer } from './contracts';
import type { GLKit, Program, RenderTarget } from './glkit';
import { sameLayer } from './under';

type Box = [number, number, number, number];

/** The exact way is slow from here on (a picture of the drag, on the page or on the chip), ms. */
export const SLOW_MS = 20;
/** The pictures are made in so many strips, one beside each picture of the drag: a strip costs about the same whatever its height (it is
 * the draws of every layer above, not the pixels), so they are not made smaller when slow. */
const STRIPS = 4;

/** On with ?heldabove=1; a check script may set globalThis.__heldAboveOn to draw a moment both ways (tests/perf/heldabove.mjs). */
export const trialOn = (): boolean =>
  (globalThis as { __heldAboveOn?: boolean }).__heldAboveOn ?? (typeof location !== 'undefined' && new URLSearchParams(location.search).get('heldabove') === '1');

/** Why a drag goes the exact way (shown for the owner's pictures; tests). */
export type Why = 'laid over' | 'peek' | 'off' | 'at rest' | 'not slow' | 'moved apart' | 'nothing above' | 'blurring sheet above' | 'hot glue above changes' | 'layers came or went' | 'not ready';

/**
 * Which layers move in this picture: `was` the layers of the picture before, `now` these. One run of them, lo..hi, with something above;
 * null with the reason where not; 'still' where nothing moved since.
 */
export function movingRun(was: readonly RenderLayer[], now: readonly RenderLayer[]): { lo: number; hi: number } | 'still' | Why {
  if (was.length !== now.length) return 'layers came or went';
  let lo = -1, hi = -1;
  for (let i = 0; i < now.length; i++) {
    if (sameLayer(was[i], now[i])) continue;
    if (now[i].layer.id !== was[i].layer.id) return 'layers came or went';
    if (lo < 0) lo = i;
    else if (hi < i - 1) return 'moved apart';
    hi = i;
  }
  if (lo < 0) return 'still';
  return hi === now.length - 1 ? 'nothing above' : { lo, hi };
}

const VS = `#version 300 es
in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
// u_add 0: the factor M (= (M + C) - C), drawn with DST_COLOR, ZERO; 1: C, drawn with ONE, ONE
const FS = `#version 300 es
precision highp float;
uniform sampler2D u_c, u_mc;
uniform float u_add;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(u_c, p, 0);
  o = u_add > 0.5 ? c : texelFetch(u_mc, p, 0) - c;
}`;
const NAME = 'held-above';

/** What the pictures were made for: when any of it is not the same, they are made again. */
interface Key {
  frame: object;
  /** The region and everything beside the layers (Renderer.sceneKey). */
  base: unknown[];
  above: readonly RenderLayer[];
  ids: string;
}

export class HeldAbove {
  private program: Program | null = null;
  private asked = false;
  private key: Key | null = null;
  private c: RenderTarget | null = null;
  private mc: RenderTarget | null = null;
  /** Rows made, from the bottom of the frame. */
  private rows = 0;
  private run: { lo: number; hi: number } | null = null;
  private slow = false;
  /** The last picture of the drag drawn the exact way: page ms, and its fence for the chip's time. */
  private timing: { sync: WebGLSync; at: number } | null = null;
  /** What this picture does: lay the pictures over above `from`, or make them (`making`). */
  use: { from: number } | null = null;
  making: { from: number; onto: 0 | 1 } | null = null;
  why: Why = 'off';
  /** Pictures laid over / strips made in this drag (tests, the owner's pictures). */
  laid = 0;
  strips = 0;
  /** The layers that show what is under them blurred (only when counted). */
  blurring: number[] = [];
  /** The layer that sent it the exact way, where one did (-1: none). */
  stopAt = -1;

  constructor(private kit: GLKit, private on: () => boolean = trialOn) {}

  /**
   * Before a picture of the view is drawn. `draft`: a hand moves something; `was`: the layers the frame shows now. `blurs`: a layer
   * shows what lies under it blurred. `unsteady(lo, hi)`: hot glue above the moving layers lies on them, and so changes with them.
   */
  begin(frame: object, base: unknown[], was: readonly RenderLayer[] | null, now: readonly RenderLayer[], draft: boolean, blurs: (rl: RenderLayer) => boolean, unsteady: (lo: number, hi: number) => number): void {
    this.use = null;
    this.noteChip();
    // (a check script counts what blurs on a card: tests/perf/heldabove.mjs --count)
    if ((globalThis as { __countBlurs?: boolean }).__countBlurs) this.blurring = now.flatMap((rl, i) => (blurs(rl) ? [i] : []));
    if (!this.on()) return this.rest('off');
    // (a check script draws one picture the exact way and keeps all else: tests/perf/heldabove.mjs)
    if ((globalThis as { __heldAbovePeek?: boolean }).__heldAbovePeek) return void (this.why = 'peek');
    // (asked at rest: while a hand drags, no program is compiled)
    this.ask();
    if (!draft || !was) return this.rest('at rest');
    const r = movingRun(was, now);
    if (r !== 'still') {
      if (typeof r === 'string') return this.drop(r);
      this.run = r;
    }
    const run = this.run;
    if (!run) return this.drop('at rest');
    const above = now.slice(run.hi + 1);
    const b = above.findIndex(blurs);
    this.stopAt = b < 0 ? -1 : run.hi + 1 + b;
    if (b >= 0) return this.drop('blurring sheet above');
    const hot = unsteady(run.lo, run.hi);
    if (hot >= 0) return (this.stopAt = hot), this.drop('hot glue above changes');
    const ids = now.slice(run.lo, run.hi + 1).map((rl) => rl.layer.id).join();
    const k = this.key;
    if (!k || k.frame !== frame || k.ids !== ids || k.above.length !== above.length || !sameBase(k.base, base) || k.above.some((rl, i) => !sameLayer(rl, above[i]))) {
      this.dropPictures();
      this.key = { frame, base, above, ids };
    }
    if (!this.slow) return void (this.why = 'not slow');
    if (this.c && this.rows >= this.c.height) {
      this.use = { from: run.hi + 1 };
      this.why = 'laid over';
      this.laid++;
    } else this.why = 'not ready';
  }

  /** A picture of the drag was drawn the exact way in `ms` on the page: and on the chip, as the next pictures will tell. */
  drewExact(ms: number): void {
    if (!this.on() || !this.run || this.use) return;
    if (ms > SLOW_MS) this.slow = true;
    const gl = this.kit.gl;
    if (!this.timing && !this.slow) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) this.timing = { sync, at: performance.now() };
    }
  }
  private noteChip(): void {
    const t = this.timing, gl = this.kit.gl;
    if (!t) return;
    if (gl.isContextLost()) return void (this.timing = null);
    const done = gl.getSyncParameter(t.sync, gl.SYNC_STATUS) === gl.SIGNALED;
    if (!done && performance.now() - t.at <= SLOW_MS) return;
    // (still not through after SLOW_MS: slow. Through by now says only "so long at most": not slow, the pictures may be far apart)
    if (!done) this.slow = true;
    gl.deleteSync(t.sync);
    this.timing = null;
  }

  /** The next strip to make (frame px), with `w` x `h` frame; null when there is none to make now. Call made() after it. */
  nextStrip(w: number, h: number): Box | null {
    if (!this.on() || !this.slow || !this.run || !this.key || this.use) return null;
    if (!this.program) return this.ask(), null;
    if (!this.c) {
      const gl = this.kit.gl, cf = { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
      this.c = this.kit.target(w, h, [cf]);
      this.mc = this.kit.target(w, h, [cf]);
      this.rows = 0;
      // (the first strip with the next picture)
      return null;
    }
    if (this.rows >= h) return null;
    this.making = { from: this.run.hi + 1, onto: 0 };
    return [0, this.rows, w, Math.min(h, this.rows + Math.ceil(h / STRIPS))];
  }
  private ask(): void {
    if (this.asked) return;
    this.asked = true;
    void this.kit.programAsync(NAME, VS, FS).then((p) => (this.program = p), () => undefined);
  }
  /** The strip was made. */
  made(box: Box): void {
    this.making = null;
    this.rows = box[3];
    this.strips++;
  }
  /** Where the strip just drawn into the frame's colour (onto 0, then onto 1) goes. */
  into(onto: 0 | 1): RenderTarget {
    return onto ? this.mc! : this.c!;
  }

  /** Lays what lies above over the frame's colour (`acc` bound, its colour only, `w` x `h`): below * M + C. */
  lay(w: number, h: number): void {
    const gl = this.kit.gl, p = this.program!;
    gl.viewport(0, 0, w, h);
    gl.enable(gl.BLEND);
    p.use().tex('u_c', this.c!.textures[0]).tex('u_mc', this.mc!.textures[0]);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    p.f('u_add', 0);
    this.kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE);
    p.f('u_add', 1);
    this.kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Bytes held now. */
  bytes(): number {
    return this.c ? this.c.width * this.c.height * 8 * 2 : 0;
  }

  private drop(why: Why): void {
    this.why = why;
    this.dropPictures();
  }
  /** At rest: everything goes, the next drag begins anew. */
  private rest(why: Why): void {
    this.drop(why);
    this.run = null;
    this.slow = false;
    this.laid = this.strips = 0;
    if (this.timing) this.kit.gl.deleteSync(this.timing.sync);
    this.timing = null;
  }
  private dropPictures(): void {
    this.c?.dispose();
    this.mc?.dispose();
    this.c = this.mc = null;
    this.rows = 0;
    this.key = null;
    this.making = null;
  }

  dispose(): void {
    this.rest('off');
    this.program = null; // (the kit's own)
  }
}

function sameBase(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i] || (Array.isArray(v) && Array.isArray(b[i]) && sameBase(v, b[i] as unknown[])));
}
