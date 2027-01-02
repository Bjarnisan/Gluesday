/**
 * Minimal WebGL2 helpers shared by all render passes (renderer, glue/tape passes, viewport).
 * Keep this small and dependency-free.
 */
import { softwareDrawing, type SoftwareDrawing } from '../gpu/software';
import { TEST_SWITCHES } from '../testSwitches';
import { pageGone, whileThere } from './pageSight';
import { ProgramsAhead } from './programsAhead';
import { screenShown } from './screenShown';

/** Off with ?keepprograms=0 in a test build: then the browser forgets the large programs, as before 28 Dec 2026. */
const KEEP_PROGRAMS = !(TEST_SWITCHES && typeof location !== 'undefined' && /[?&]keepprograms=0(&|$)/.test(location.search));

/** So long one poll may ask, ms: each question about a program goes to the graphics process and back. */
const ASK_MS = 4;
/** After this long the questions are asked even if the graphics process has not got through its work, ms. */
const BUSY_MS = 20000;
/** An answer older than this says nothing about now, ms. */
const FRESH_MS = 50;
/** After this long in the second canvas a program is asked about more rarely, also when somebody waits: a stand-in is on screen, ms. */
const LONG_MS = 1000;
/** The time for the answers of a turn, and while those that come first say that they are ready (GLKit.first), ms. */
const ASK_FIRST_MS = 12;
/** The looks come quickly for so long after the start of such a kit, ms. */
const QUICK_MS = 2000;
/** So long a question waits at most for what was sent before it, where programs are made for the first time, ms. */
const HEAP_MS = 2000;
/** What is made ready in one go there: programs of so many letters together (a large one goes alone). */
const SHARE = 60000;
/** So many second canvases for what somebody waits for, at most: a browser allows about 16. */
const WANTED_MOST = 3;
/** Up to this many letters the driver has a compiled program ready so soon that asking at once holds nobody up. */
const SMALL = 100000;

/** Put off for so long, a question comes in the next short pause already: somebody who never rests gets the programs too, ms. */
export const PUT_OFF_MS = 10000;

/** What the hand is doing: nothing (0), something small lately, a move, a click or a key (1), a drag or typing, or the 0.5 s after it (2). */
export type Hand = 0 | 1 | 2;

/** The texture unit left active between bindings, for uploads. WebGL2 has at least 32, a fragment shader reads at most 16 here. */
export const SPARE_UNIT = 31;

interface PendingProgram {
  name: string;
  vs: string;
  fs: string;
  /** Null while it is made in the second canvas first (programsAhead.ts). */
  made: { program: WebGLProgram; shaders: [WebGLShader, WebGLShader] } | null;
  /** The driver has said that it is compiled. */
  compiled?: boolean;
  /** Compiled, and handed to the graphics process to be made ready (poll()). */
  readying?: boolean;
  /** Nobody waits for it yet (programAsync). */
  ahead: boolean;
  since: number;
  askAt: number;
  /** Since when it is put off because of the hand (0: it is not). */
  heldAt: number;
  promise: Promise<Program>;
  resolve: (p: Program) => void;
  reject: (e: Error) => void;
}

export class GLKit {
  readonly gl: WebGL2RenderingContext;
  private programs = new Map<string, Program>();
  private pending = new Map<string, PendingProgram>();
  private pollTimer = 0;
  /** Reached once the graphics process has done all it was asked before (askable()). */
  private caughtUp: { sync: WebGLSync; since: number; again?: boolean } | null = null;
  /** When the last mark was made that it has reached. */
  private restedAt = -Infinity;
  private marking = false;
  /** The second canvases: of what somebody waits for, of what nobody does, and of the one long program (16 s), which would hold up what is made with it. */
  private readonly wanted: ProgramsAhead[] = [];
  private ahead: ProgramsAhead | null = null;
  private alone: ProgramsAhead | null = null;
  private disposed = false;
  /** At a start that makes its programs: the marks behind what was sent last and takes long, one for each canvas (sent()). On the kit of the card. */
  private readonly heaps = new Map<GLKit, { sync: WebGLSync; since: number }>();
  /** Since when a question waits for those, ms (0: none does). */
  private heldUp = 0;
  /** The kit of the card, on the kit of the second canvas (programsAhead.ts). */
  private card: GLKit | null = null;
  /**
   * Every question about a program makes the page wait until the graphics process has got to it: up to 0.3 s while the card is drawn.
   * So during a drag none is asked, and what is made after the start comes when the hand is still (the Engine sets this).
   */
  hand: (shortPause?: boolean) => Hand = () => 0;
  /**
   * At a start whose programs are kept: those that are asked about before all others, what any card is drawn with (the renderer sets this). Each answer takes as long as the graphics
   * process has other things to do, 2 ms while it paints the page, and there is time for two or three in a turn. In one line with all the others an empty card came up to 0.3 s later for it.
   */
  first: ((name: string) => boolean) | null = null;
  private readonly born = performance.now();
  private readonly quadBuffer: WebGLBuffer;
  readonly quadVao: WebGLVertexArrayObject;
  readonly floatLinear: boolean;
  readonly colorBufferFloat: boolean;
  /** KHR_parallel_shader_compile, to ask whether a program is ready without waiting for it (undefined: not asked for yet). */
  private parallelCompile: { COMPLETION_STATUS_KHR: number } | null | undefined;
  /** Without a graphics card (null: with one): programs are handed over a few at a time (programSteps.ts). */
  readonly software: SoftwareDrawing | null;
  /** EXT_texture_filter_anisotropic (or null). */
  readonly aniso: { TEXTURE_MAX_ANISOTROPY_EXT: number } | null;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    // Every extension is enabled HERE, before any shader is compiled: enabling one later makes
    // ANGLE rebuild its shader compiler, which waits for every compile in flight (a >1 s stall of
    // the page at start-up while programAsync compiles run). The one exception is parallel().
    this.colorBufferFloat = !!gl.getExtension('EXT_color_buffer_float');
    this.floatLinear = !!gl.getExtension('OES_texture_float_linear');
    if (!KEEP_PROGRAMS) this.parallel();
    this.software = softwareDrawing(gl);
    gl.getExtension('EXT_color_buffer_half_float');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic') as { TEXTURE_MAX_ANISOTROPY_EXT: number } | null;
    // (the 3D paper mode's, on this same context. three.js's own ask for WEBGL_clip_cull_distance stays where it is: enabled
    // here, its shaders then compiled far slower, a 7 s stop instead of 2 s. Measured 25 Dec, NFR-096)
    gl.getExtension('EXT_float_blend');
    // Unit quad (0,0)-(1,1) as two triangles, attribute location 0.
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.quadBuffer = buf;
    this.quadVao = vao;
  }

  /**
   * Asked for at the first poll, after the start's programs are linked: only then does the browser keep them on disk for the next start.
   * Linked with it on, a program gets a query that the graphics process answers before its disk cache is in use, so the program is lost
   * at closing (seen in Chromium's source, CommandBufferStub: MakeCurrent before CreateCacheUse; tested with Edge 159.0.4402.72).
   */
  private parallel(): { COMPLETION_STATUS_KHR: number } | null {
    return (this.parallelCompile ??= this.gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null);
  }

  /**
   * Compile (and cache by name) a program. Vertex shaders get `in vec2 a_unit;` at location 0.
   * If the same program is still compiling asynchronously (programAsync), this waits for it
   * (blocking) instead of compiling it a second time.
   */
  program(name: string, vs: string, fs: string): Program {
    let p = this.programs.get(name);
    if (p && p.vs === vs && p.fs === fs) return p;
    const pend = this.pending.get(name);
    if (pend && pend.vs === vs && pend.fs === fs) return this.finishPending(pend);
    if (pend) this.dropPending(pend);
    if (p) p.dispose();
    p = new Program(this.gl, name, vs, fs);
    this.programs.set(name, p);
    return p;
  }

  /** True when the program is compiled and linked with exactly these sources (program() won't block). */
  isReady(name: string, vs?: string, fs?: string): boolean {
    const p = this.programs.get(name);
    return !!p && (vs === undefined || p.vs === vs) && (fs === undefined || p.fs === fs);
  }

  /** True while exactly these sources are compiling asynchronously. */
  isPending(name: string, vs: string, fs: string): boolean {
    const p = this.pending.get(name);
    return !!p && p.vs === vs && p.fs === fs;
  }

  /** Number of programs still compiling asynchronously. */
  get pendingCount(): number {
    return this.pending.size;
  }

  /**
   * Starts compiling + linking a program without blocking the main thread and resolves when it is
   * ready (rejects with the compile/link log on failure). With KHR_parallel_shader_compile the
   * driver compiles on worker threads (several programs in parallel) and completion is polled
   * (COMPLETION_STATUS_KHR, non-blocking) every ~16 ms; without it, one pending program is
   * finished per poll tick so the page stays responsive between programs. On a disposed kit, and for
   * programs still compiling when it is disposed, the promise never settles: whoever asked was disposed
   * with it, so nothing is logged and no continuation runs against freed objects.
   * `ahead`: nobody waits for it yet, so it gives way to everything else. A later call without it takes that back. 'alone': it takes long, or comes right before that; what is made in the other canvas does not wait for it.
   */
  programAsync(name: string, vs: string, fs: string, how: boolean | 'alone' = false): Promise<Program> {
    const { gl } = this, ahead = !!how;
    const ready = this.programs.get(name);
    if (ready && ready.vs === vs && ready.fs === fs) return Promise.resolve(ready);
    const pend = this.pending.get(name);
    if (pend && pend.vs === vs && pend.fs === fs) {
      if (pend.ahead && !ahead) {
        pend.ahead = false;
        pend.askAt = 0;
        for (const b of [this.ahead, this.alone]) b?.want(name, vs, fs);
      }
      return pend.promise;
    }
    if (pend) this.dropPending(pend);
    if (this.disposed) return new Promise<Program>(() => {});
    let resolve!: (p: Program) => void;
    let reject!: (e: Error) => void;
    const promise = new Promise<Program>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    // nobody may be listening (program() can finish it synchronously): avoid unhandled rejections
    promise.catch(() => {});
    const p: PendingProgram = { name, vs, fs, made: null, ahead, since: performance.now(), askAt: 0, heldAt: 0, promise, resolve, reject };
    this.pending.set(name, p);
    if (KEEP_PROGRAMS && this.parallelCompile) {
      const beside = how === 'alone' ? (this.alone ??= this.beside(Infinity)) : ahead ? (this.ahead ??= this.beside()) : this.forWanted();
      void beside.make(name, vs, fs, ahead).then(() => {
        whileThere(() => {
          if (this.pending.get(name) !== p || p.made) return;
          try {
            this.link(p);
          } catch (e) {
            // (our own context is lost: whoever waits hears of it)
            this.pending.delete(name);
            reject(e instanceof Error ? e : new Error(String(e)));
          }
        });
      });
    } else if (!pageGone()) this.link(p);
    // (the page is being left: nothing more is handed over, unless it comes back)
    else whileThere(() => void (this.pending.get(name) === p && !p.made && !gl.isContextLost() && this.link(p)));
    return promise;
  }

  /** So many programs that nobody waits for are made at once in the second canvas (absent: programsAhead.ts says). Set at a start that makes them for the first time. */
  atATime: number | undefined;
  /** A canvas makes what it was asked for in one go, and only then the next: at a first start, with seconds for each, a card that is opened would wait there for what the
   *  one before it was waited for. So then there are a few. */
  private forWanted(): ProgramsAhead {
    const free = this.wanted.find((b) => !b.busy);
    if (free || (this.wanted.length && !(this.atATime && this.wanted.length < WANTED_MOST))) return free ?? this.wanted[this.wanted.length - 1];
    this.wanted.push(this.beside());
    return this.wanted[this.wanted.length - 1];
  }
  private beside(atATime = this.atATime): ProgramsAhead {
    const kitOn = (gl: WebGL2RenderingContext): GLKit => {
      const kit = new GLKit(gl);
      kit.card = this;
      kit.hand = (pause) => this.hand(pause);
      return kit;
    };
    return new ProgramsAhead(kitOn, undefined, (pause) => this.hand(pause), (surely) => this.through() && this.askable(surely, !surely), this.software ? 1 : atATime, !this.software);
  }

  /** Hands a program to the driver, and asks about it from the next poll on. */
  private link(p: PendingProgram): void {
    const { vs, fs } = p;
    const gl = this.gl;
    const v = gl.createShader(gl.VERTEX_SHADER)!;
    gl.shaderSource(v, vs);
    gl.compileShader(v);
    const f = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(f, fs);
    gl.compileShader(f);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, v);
    gl.attachShader(prog, f);
    gl.bindAttribLocation(prog, 0, 'a_unit');
    gl.linkProgram(prog);
    p.made = { program: prog, shaders: [v, f] };
    // (one mark behind all the programs asked for in one go)
    if (KEEP_PROGRAMS && !this.marking) {
      this.marking = true;
      queueMicrotask(() => {
        this.marking = false;
        if (!this.disposed) this.mark();
      });
    }
    this.schedulePoll();
  }

  private schedulePoll(): void {
    if (this.pollTimer || ![...this.pending.values()].some((p) => p.made)) return;
    this.pollTimer = setTimeout(() => {
      this.pollTimer = 0;
      this.poll();
    }, this.step()) as unknown as number;
  }

  /** ms between two looks. Several follow one another before the first picture, and where the programs are there already the card waits for the looking. */
  private step(): number {
    return this.heldUp || (this.first && performance.now() - this.born < QUICK_MS) ? 4 : 16;
  }

  private poll(): void {
    const gl = this.gl;
    if (gl.isContextLost()) {
      // the programs died with the context: settle every waiter (warmUp must not hang forever)
      for (const p of [...this.pending.values()]) {
        this.pending.delete(p.name);
        p.reject(new Error(`program ${p.name}: WebGL context lost while compiling`));
      }
      return;
    }
    // (the page is being left: each question would hold it until the graphics process has got to it)
    if (pageGone()) return this.schedulePoll();
    // (not before the page's first pictures are on the screen: the answer waited behind their painting, the page with it)
    if (!screenShown()) return this.schedulePoll();
    const now = performance.now();
    const due = [...this.pending.values()].filter((p) => {
      if (!p.made || now < p.askAt) return false;
      const hand = this.hand(!!p.heldAt && now - p.heldAt > PUT_OFF_MS);
      if (hand === 0 || (hand === 1 && !p.ahead)) return true;
      p.heldAt ||= now;
      return false;
    });
    if (!due.length) return this.schedulePoll();
    const making = !!(this.card ?? this).atATime;
    if (making && !this.through()) return this.schedulePoll();
    const first = this.first, rank = (p: PendingProgram): number => (!first?.(p.name) ? 2 : p.readying ? 0 : 1);
    if (first) due.sort((a, b) => rank(a) - rank(b));
    // (a question from the second canvas waits behind the card's drawing just as well)
    // (so does each turn waited here for that: what somebody waits for is asked about without it, unless it takes long)
    const surely = due.every((p) => p.ahead || (this.card && now - p.since > LONG_MS));
    if (KEEP_PROGRAMS && !((!this.card || !surely || this.card.askable(true, due.some((p) => !p.ahead))) && this.askable(surely))) return this.schedulePoll();
    const ext = this.parallel();
    if (ext) {
      const from = performance.now();
      let readied = false, share = 0;
      for (const p of due) {
        if (!p.made) continue;
        const before = !p.ahead && rank(p) < 2;
        const compiled = p.readying || p.compiled || gl.getProgramParameter(p.made.program, ext.COMPLETION_STATUS_KHR);
        // (one that is awaited alone gains nothing by another turn, it came 0.06 s later for it; but a large one after the start does)
        const lone = this.pending.size === 1 && !p.ahead && (p.fs.length < SMALL || !(this.ahead || this.alone || this.wanted.length || this.card));
        if (compiled && (p.readying || lone)) this.tryFinish(p);
        else {
          if (!compiled) {
            const took = now - p.since;
            p.askAt = now + (p.ahead ? Math.min(500, took / 16) : before ? Math.min(50, took / 16) : this.card && took > LONG_MS ? Math.min(250, took / 64) : 0);
          } else if (making) p.compiled = true; // (made ready below, when nothing is asked any more)
          else {
            // whether it is linked is only known once the driver has it ready, up to 45 ms for a large one, and the page would stand
            // still for the answer. This asks for the same without one; the next poll that may ask then has it at once
            gl.validateProgram(p.made.program);
            p.readying = readied = true;
          }
          // (to the back: the next poll begins with those not asked now)
          this.pending.delete(p.name);
          this.pending.set(p.name, p);
        }
        if (performance.now() - from > (before && compiled ? ASK_FIRST_MS : ASK_MS)) break;
      }
      // (a question right behind this would wait for it, and the page with it: 0.1 to 0.45 s, the longest stops of a new browser. So much at a time, as the
      // page's own painting stands in the same line)
      if (making)
        for (const p of due) {
          if (!p.compiled || p.readying || !this.pending.has(p.name) || (share && share + p.fs.length > SHARE)) continue;
          gl.validateProgram(p.made!.program);
          p.readying = readied = true;
          share += p.fs.length;
        }
      if (readied) this.sent();
      if (KEEP_PROGRAMS && readied) this.mark();
    } else {
      // (without the question there is no telling which are linked; the mark behind all of them says that they are: as many answers as there is time for)
      const end = performance.now() + ASK_MS;
      for (const p of due) {
        this.tryFinish(p);
        if (performance.now() > end) break;
      }
    }
    this.schedulePoll();
  }

  /**
   * Something was sent that keeps the graphics process busy for long (programs made ready, their first drawings, a picture). Where programs are made for the first time no question is asked
   * until it is through with that.
   */
  sent(): void {
    const root = this.card ?? this, gl = this.gl;
    if (!root.atATime || gl.isContextLost()) return;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), was = root.heaps.get(this);
    if (was) gl.deleteSync(was.sync);
    if (!sync) return void root.heaps.delete(this);
    gl.flush();
    root.heaps.set(this, { sync, since: performance.now() });
  }

  /** Is the graphics process through with all of that? Not asked of it: the marks say so by themselves. (Always, where the programs are kept.) */
  through(): boolean {
    const heaps = (this.card ?? this).heaps, now = performance.now();
    for (const [kit, { sync, since }] of heaps) {
      const lost = kit.disposed || kit.gl.isContextLost();
      if (!lost && now - since < HEAP_MS && kit.gl.getSyncParameter(sync, kit.gl.SYNC_STATUS) !== kit.gl.SIGNALED) continue;
      if (!lost) kit.gl.deleteSync(sync);
      heaps.delete(kit);
    }
    // (one heap may follow another)
    if (heaps.size && now - (this.heldUp ||= now) < HEAP_MS) return false;
    this.heldUp = 0;
    return true;
  }

  /**
   * True when the graphics process has got through everything asked of it so far. A question about a program waits behind all of
   * that, and the page with it: seconds, right after the start's programs were handed over. `surely`: at rest now, not only a while
   * ago; that takes one turn more, so it is for what nobody waits for. `awaited`: somebody does, and it was asked about for long.
   */
  private askable(surely = false, awaited = false): boolean {
    const gl = this.gl;
    if (gl.isContextLost()) return true;
    const at = this.caughtUp, age = at ? performance.now() - at.since : 0;
    // (this canvas marks anew at every question of its own, and the second one may ask right after that, each time: it never met a mark that was reached, and a
    // small program lay there ready until the long one was made, up to 7 s. For one that somebody waits for, having reached a mark of just now is being at rest. Only at a start that makes its programs for the first time: later they
    // are there in hundredths of a second, and a question, or a canvas opened, while the card is being drawn held the page up at the first drag)
    if (at && gl.getSyncParameter(at.sync, gl.SYNC_STATUS) !== gl.SIGNALED && age < BUSY_MS) return awaited && !!this.atATime && performance.now() - this.restedAt < FRESH_MS;
    if (at) this.restedAt = at.since;
    this.mark();
    // (once: a slow page has no fresh answers)
    if (at && surely && age > FRESH_MS && !at.again && this.caughtUp) {
      this.caughtUp.again = true;
      return false;
    }
    return true;
  }

  private mark(): void {
    const gl = this.gl;
    if (this.caughtUp) gl.deleteSync(this.caughtUp.sync);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    this.caughtUp = sync && { sync, since: performance.now() };
  }

  private tryFinish(p: PendingProgram): void {
    try {
      this.finishPending(p);
    } catch {
      // rejected inside finishPending
    }
  }

  /** Completes a pending program (blocks if the driver is still compiling it). */
  private finishPending(p: PendingProgram): Program {
    const gl = this.gl;
    if (!p.made) {
      // (wanted now, while the second canvas still makes it)
      try {
        for (const b of [...this.wanted, this.ahead, this.alone]) b?.finish(p.name, p.vs, p.fs);
      } catch {
        // our own context says what is wrong with it
      }
      this.link(p);
    }
    this.pending.delete(p.name);
    const { program, shaders: [v, f] } = p.made!;
    // (in the second canvas nobody needs the answer: what is wrong with a program our own context says)
    if (!(this.card && p.readying) && !gl.getProgramParameter(program, gl.LINK_STATUS)) {
      // (validateProgram wrote over what the linking said)
      if (p.readying) gl.linkProgram(program);
      let msg = `link ${p.name}: ${gl.getProgramInfoLog(program)}`;
      for (const [s, src, kind] of [[v, p.vs, 'vs'], [f, p.fs, 'fs']] as const) {
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) msg = compileError(gl.getShaderInfoLog(s) ?? '', src, p.name, kind);
      }
      gl.deleteShader(v);
      gl.deleteShader(f);
      gl.deleteProgram(program);
      const err = new Error(msg);
      p.reject(err);
      throw err;
    }
    gl.deleteShader(v);
    gl.deleteShader(f);
    const old = this.programs.get(p.name);
    if (old) old.dispose();
    const prog = new Program(gl, p.name, p.vs, p.fs, program);
    this.programs.set(p.name, prog);
    p.resolve(prog);
    return prog;
  }

  private freePending(p: PendingProgram): void {
    const gl = this.gl;
    this.pending.delete(p.name);
    if (!p.made) return;
    gl.deleteShader(p.made.shaders[0]);
    gl.deleteShader(p.made.shaders[1]);
    gl.deleteProgram(p.made.program);
  }

  private dropPending(p: PendingProgram): void {
    this.freePending(p);
    p.reject(new Error(`program ${p.name} replaced while compiling`));
  }

  /**
   * Resolves once the GPU has finished every command issued so far, without blocking the main
   * thread (fence polled each ~16 ms; WebGL only updates sync status between tasks). Use it to let
   * lazy driver work (first-draw shader specialisation, uploads) finish off the critical path.
   */
  gpuIdle(timeoutMs = 20000): Promise<void> {
    const gl = this.gl;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) return Promise.resolve();
    const t0 = performance.now();
    return new Promise((res) => {
      const tick = () => {
        if (gl.isContextLost() || performance.now() - t0 > timeoutMs || gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) {
          if (!gl.isContextLost()) gl.deleteSync(sync);
          res();
        } else setTimeout(tick, this.step());
      };
      setTimeout(tick, 0);
    });
  }

  drawQuad(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }

  texture(opts: {
    width: number;
    height: number;
    internalFormat?: number;
    format?: number;
    type?: number;
    data?: ArrayBufferView | null;
    source?: TexImageSource;
    filter?: number;
    wrap?: number;
    mipmap?: boolean;
  }): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const internalFormat = opts.internalFormat ?? gl.RGBA8;
    const format = opts.format ?? gl.RGBA;
    const type = opts.type ?? gl.UNSIGNED_BYTE;
    if (opts.source) {
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, format, type, opts.source);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, opts.width, opts.height, 0, format, type, opts.data ?? null);
    }
    const filter = opts.filter ?? gl.LINEAR;
    const minFilter = opts.mipmap ? gl.LINEAR_MIPMAP_LINEAR : filter;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    const wrap = opts.wrap ?? gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (opts.mipmap) gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return t;
  }

  /** RGBA float32 data -> RGBA16F texture (linear filterable in WebGL2). */
  floatTexture(width: number, height: number, data: Float32Array | null, filter?: number): WebGLTexture {
    const gl = this.gl;
    return this.texture({ width, height, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, data, filter: filter ?? gl.LINEAR });
  }

  /** Render target with one or more colour attachments. */
  target(width: number, height: number, attachments: { internalFormat: number; format: number; type: number; filter?: number }[]): RenderTarget {
    const gl = this.gl;
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const textures: WebGLTexture[] = [];
    attachments.forEach((a, i) => {
      const t = this.texture({ width, height, internalFormat: a.internalFormat, format: a.format, type: a.type, filter: a.filter });
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      textures.push(t);
    });
    gl.drawBuffers(attachments.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    // checkFramebufferStatus is a synchronous round trip to the GPU process: while shaders compile
    // (warm-up) that process can be busy for a long time and the page froze 0.05-0.6 s here (glue
    // pass priming its targets). Every attachment has the same size, so the framebuffer is complete
    // by construction when every format is colour-renderable: only ask the driver otherwise.
    if (!attachments.every((a) => this.colorRenderable(a.internalFormat))) {
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.deleteFramebuffer(fbo);
        textures.forEach((t) => gl.deleteTexture(t));
        throw new Error(`framebuffer incomplete: 0x${status.toString(16)}`);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return new RenderTarget(gl, fbo, textures, width, height);
  }

  /** Frees the programs and the quad (a render mode was switched off; the context lives on). The kit is unusable afterwards. */
  dispose(): void {
    this.disposed = true;
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = 0;
    // (leaving on purpose is not an error: these are dropped without rejecting)
    for (const p of [...this.pending.values()]) this.freePending(p);
    if (this.caughtUp) this.gl.deleteSync(this.caughtUp.sync);
    this.caughtUp = null;
    for (const b of [...this.wanted, this.ahead, this.alone]) b?.dispose();
    for (const p of this.programs.values()) p.dispose();
    this.programs.clear();
    this.gl.deleteVertexArray(this.quadVao);
    this.gl.deleteBuffer(this.quadBuffer);
  }

  /** True if the sized internal format is colour-renderable here (WebGL2 core + enabled extensions). */
  colorRenderable(internalFormat: number): boolean {
    const gl = this.gl;
    const core: number[] = [gl.RGBA8, gl.RGB8, gl.RG8, gl.R8, gl.SRGB8_ALPHA8, gl.RGBA4, gl.RGB5_A1, gl.RGB565, gl.RGB10_A2];
    if (core.includes(internalFormat)) return true;
    const float: number[] = [gl.RGBA16F, gl.RG16F, gl.R16F, gl.RGBA32F, gl.RG32F, gl.R32F, gl.R11F_G11F_B10F];
    return this.colorBufferFloat && float.includes(internalFormat);
  }
}

export class RenderTarget {
  constructor(
    readonly gl: WebGL2RenderingContext,
    readonly fbo: WebGLFramebuffer,
    readonly textures: WebGLTexture[],
    readonly width: number,
    readonly height: number,
  ) {}
  bind(): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.width, this.height);
  }
  /** Bind with only a subset of colour attachments enabled for drawing (others gl.NONE). */
  bindDrawBuffers(enabled: boolean[]): void {
    this.bind();
    const gl = this.gl;
    gl.drawBuffers(this.textures.map((_, i) => (enabled[i] ? gl.COLOR_ATTACHMENT0 + i : gl.NONE)));
  }
  dispose(): void {
    const gl = this.gl;
    gl.deleteFramebuffer(this.fbo);
    this.textures.forEach((t) => gl.deleteTexture(t));
  }
}

export class Program {
  readonly program: WebGLProgram;
  private uniforms = new Map<string, WebGLUniformLocation | null>();
  private nextUnit = 0;

  constructor(
    readonly gl: WebGL2RenderingContext,
    readonly name: string,
    readonly vs: string,
    readonly fs: string,
    /** An already linked program for these sources (GLKit.programAsync). */
    linked?: WebGLProgram,
  ) {
    if (linked) {
      this.program = linked;
      return;
    }
    const v = compile(gl, gl.VERTEX_SHADER, vs, name);
    const f = compile(gl, gl.FRAGMENT_SHADER, fs, name);
    const p = gl.createProgram()!;
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.bindAttribLocation(p, 0, 'a_unit');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`link ${name}: ${gl.getProgramInfoLog(p)}`);
    }
    gl.deleteShader(v);
    gl.deleteShader(f);
    this.program = p;
  }

  use(): this {
    this.gl.useProgram(this.program);
    this.nextUnit = 0;
    return this;
  }

  loc(name: string): WebGLUniformLocation | null {
    if (!this.uniforms.has(name)) this.uniforms.set(name, this.gl.getUniformLocation(this.program, name));
    return this.uniforms.get(name)!;
  }

  f(name: string, ...v: number[]): this {
    const l = this.loc(name);
    if (!l) return this;
    const gl = this.gl;
    if (v.length === 1) gl.uniform1f(l, v[0]);
    else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
    else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
    else gl.uniform4f(l, v[0], v[1], v[2], v[3]);
    return this;
  }
  i(name: string, v: number): this {
    const l = this.loc(name);
    if (l) this.gl.uniform1i(l, v);
    return this;
  }
  fv(name: string, v: Float32Array | number[]): this {
    const l = this.loc(name);
    if (l) this.gl.uniform1fv(l, v);
    return this;
  }
  /** vec3 array uniform (`u_x[n]`): v holds 3n floats. */
  f3v(name: string, v: Float32Array | number[]): this {
    const l = this.loc(name);
    if (l) this.gl.uniform3fv(l, v);
    return this;
  }
  /** vec4 array uniform (`u_x[n]`): v holds 4n floats. */
  f4v(name: string, v: Float32Array | number[]): this {
    const l = this.loc(name);
    if (l) this.gl.uniform4fv(l, v);
    return this;
  }
  mat3(name: string, m: Float32Array | number[]): this {
    const l = this.loc(name);
    if (l) this.gl.uniformMatrix3fv(l, false, m);
    return this;
  }
  /** Bind a texture to the next free unit and set the sampler uniform. */
  tex(name: string, t: WebGLTexture | null): this {
    const gl = this.gl;
    const unit = this.nextUnit++;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    // (a texture made while this draw is being set up is bound and unbound on the active unit: never on one the draw reads)
    gl.activeTexture(gl.TEXTURE0 + SPARE_UNIT);
    const l = this.loc(name);
    if (l) gl.uniform1i(l, unit);
    return this;
  }

  dispose(): void {
    this.gl.deleteProgram(this.program);
  }
}

function compile(gl: WebGL2RenderingContext, type: number, src: string, name: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(compileError(gl.getShaderInfoLog(s) ?? '', src, name, type === gl.VERTEX_SHADER ? 'vs' : 'fs'));
  }
  return s;
}

function compileError(log: string, src: string, name: string, kind: 'vs' | 'fs'): string {
  const lines = src.split('\n').map((l, i) => `${String(i + 1).padStart(4)}: ${l}`).join('\n');
  return `compile ${name} (${kind}): ${log}\n${lines}`;
}

// ---------------------------------------------------------------------------
// 2D affine matrices (column-major 3x3 for GLSL mat3), mapping (x,y,1).
// ---------------------------------------------------------------------------
export type Mat3 = Float32Array;

export function mat3Identity(): Mat3 {
  return new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
}
/** a * b (apply b first, then a). */
export function mat3Mul(a: Mat3, b: Mat3): Mat3 {
  const o = new Float32Array(9);
  for (let c = 0; c < 3; c++)
    for (let r = 0; r < 3; r++) o[c * 3 + r] = a[0 * 3 + r] * b[c * 3 + 0] + a[1 * 3 + r] * b[c * 3 + 1] + a[2 * 3 + r] * b[c * 3 + 2];
  return o;
}
export function mat3Translate(x: number, y: number): Mat3 {
  return new Float32Array([1, 0, 0, 0, 1, 0, x, y, 1]);
}
export function mat3Scale(sx: number, sy: number): Mat3 {
  return new Float32Array([sx, 0, 0, 0, sy, 0, 0, 0, 1]);
}
/** Clockwise in screen space (y down) for positive angles. */
export function mat3Rotate(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float32Array([c, s, 0, -s, c, 0, 0, 0, 1]);
}
export function mat3Invert(m: Mat3): Mat3 {
  const [a, b, , c, d, , e, f] = m;
  const det = a * d - b * c;
  const id = 1 / det;
  return new Float32Array([d * id, -b * id, 0, -c * id, a * id, 0, (c * f - d * e) * id, (b * e - a * f) * id, 1]);
}
export function mat3Apply(m: Mat3, x: number, y: number): [number, number] {
  return [m[0] * x + m[3] * y + m[6], m[1] * x + m[4] * y + m[7]];
}
