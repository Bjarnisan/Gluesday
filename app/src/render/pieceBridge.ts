/**
 * Draws sheets on screen while the whole piece program is still being compiled (about 10 s in a new browser, or after an update that
 * changed it). A file, a photo or a thumbnail is never drawn this way (Renderer.pieceProgram).
 *
 * The renderer sets the values of a sheet on the bridge just as it would on the program. Only right before the draw is it known which
 * small stand-in (shaders/pieceSmall.ts) those values allow; the bridge then hands them all to that one. As soon as the whole program is
 * there it draws everything, and the bridge is never used again.
 *
 * A program keeps its values from one draw to the next, and the renderer relies on it. So the bridge keeps every value ever set and
 * hands over all of them each time: whichever program draws knows what the whole one would have known.
 */
import type { GLKit } from './glkit';
import { Program, SPARE_UNIT } from './glkit';
import { nameIn, smallAll, smallSource, type SmallPiece } from './shaders/pieceSmall';

export type Source = readonly [name: string, vs: string, fs: string];

type Setter = 'f' | 'i' | 'fv' | 'f3v' | 'f4v' | 'mat3';
interface Value {
  by: Setter;
  v: number[];
}

/** (Program's own constructor would compile: the bridge is only an address for values) */
const NONE = {} as WebGLProgram;

export class PieceBridge extends Program {
  private readonly values = new Map<string, Value>();
  private unit = 0;
  /** Stand-ins that did not compile: only the whole program will do for their sheets. */
  private readonly failed = new Set<string>();
  /** Stand-ins asked for so far. */
  private readonly asked = new Set<string>();
  /** The source of each stand-in, made once. */
  private readonly sources = new Map<string, Source>();

  constructor(
    private readonly kit: GLKit,
    private readonly whole: Source,
  ) {
    super(kit.gl, 'piece-bridge', whole[1], whole[2], NONE);
  }

  /** The whole program is there: no more need for this. */
  get over(): boolean {
    return this.kit.isReady(...this.whole);
  }

  override use(): this {
    this.unit = 0;
    return this;
  }

  override loc(): WebGLUniformLocation | null {
    throw new Error('piece bridge: a value goes through f, i, fv, f3v, f4v, mat3 or tex, never to an address');
  }

  private keep(by: Setter, name: string, v: ArrayLike<number>): this {
    this.values.set(name, { by, v: Array.from(v) });
    return this;
  }
  override f(name: string, ...v: number[]): this {
    return this.keep('f', name, v);
  }
  override i(name: string, v: number): this {
    return this.keep('i', name, [v]);
  }
  override fv(name: string, v: Float32Array | number[]): this {
    return this.keep('fv', name, v);
  }
  override f3v(name: string, v: Float32Array | number[]): this {
    return this.keep('f3v', name, v);
  }
  override f4v(name: string, v: Float32Array | number[]): this {
    return this.keep('f4v', name, v);
  }
  override mat3(name: string, m: Float32Array | number[]): this {
    return this.keep('mat3', name, m);
  }
  /** Bound at once, on the units a program would take (GLKit Program.tex); which one it was is a value like the others. */
  override tex(name: string, t: WebGLTexture | null): this {
    const gl = this.gl, unit = this.unit++;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.activeTexture(gl.TEXTURE0 + SPARE_UNIT);
    return this.keep('i', name, [unit]);
  }

  override dispose(): void {
    /* no program of its own */
  }

  /** What a uniform is now; one never set is 0, as in a program. */
  private readonly value = (name: string): number | number[] => {
    const v = this.values.get(name)?.v ?? [0];
    return v.length === 1 ? v[0] : v;
  };

  source(s: SmallPiece): Source {
    let q = this.sources.get(s.name);
    if (!q) this.sources.set(s.name, (q = [s.name, this.whole[1], smallSource(this.whole[2], s)]));
    return q;
  }

  /** Begins to compile a stand-in, unless it is there. Resolves when it is, or when it failed (then the whole one is needed). */
  ask(s: SmallPiece): Promise<void> {
    if (this.failed.has(s.name)) return Promise.resolve();
    this.asked.add(s.name);
    return this.kit.programAsync(...this.source(s)).then(
      () => {},
      (e: unknown) => {
        this.failed.add(s.name);
        console.error(`[renderer] ${s.name}: ${e instanceof Error ? e.message.split('\n')[0] : e}`);
      },
    );
  }

  private hand(p: Program, name: (n: string) => string): void {
    p.use();
    for (const [n, { by, v }] of this.values) {
      if (by === 'f') p.f(name(n), ...v);
      else if (by === 'i') p.i(name(n), v[0]);
      else p[by](name(n), v);
    }
  }

  /**
   * Right before the draw: puts the program that can draw this sheet in place, with all its values, and returns null. When there is none
   * yet: what to wait for. The sheet is NOT to be drawn then: no program is ever compiled while the page waits for it.
   */
  settle(): Promise<unknown> | null {
    if (this.over) {
      this.hand(this.kit.program(...this.whole), (n) => n);
      return null;
    }
    // (whichever is there: a sheet the smallest one fits may be drawn just as well by a larger one. Else the one that is on its way
    // already; else the largest, which will do for the most sheets)
    const all = smallAll(this.value).filter((s) => !this.failed.has(s.name));
    if (!all.length) return this.kit.programAsync(...this.whole);
    const s = all.find((x) => this.kit.isReady(...this.source(x)));
    if (!s) return this.ask(all.find((x) => this.asked.has(x.name)) ?? all[all.length - 1]);
    this.hand(this.kit.program(...this.source(s)), (n) => nameIn(s, n));
    return null;
  }
}
