/**
 * How each strip of tape drapes over what lies under it (gluePass.ts buildTent), kept from one picture to the next. It is worked out from
 * the height under the whole strip, so a part of the picture could only be drawn with every strip in it from end to end; with this a strip
 * under which nothing has changed is drawn anywhere, just as it was. Who keeps it says when it is out of date (Renderer.sceneOnScreen).
 */
import type { GLKit } from '../render/glkit';

export interface Tent {
  tex: WebGLTexture;
  /** x0, y0 (tape mm of the corner), cell mm. */
  grid: [number, number, number];
  /** Cells. */
  n: [number, number];
  /** Texels of the texture. */
  size: [number, number];
}

/** The next power of two: a place divided by it is exact, so the smaller texture is read as the big one is. */
export const texelsFor = (n: number): number => Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, n))));

/** At most so many strips (a strip at 140 % is about half a megabyte). */
const MOST = 24;
/** And so many textures that wait to be used again. */
const SPARE = 8;

export class TentShelf {
  private kept = new Map<string, Map<string, Tent>>();
  /** Textures nothing is in now: used again, for in a drag the strips over the piece change at every step. */
  private spare: Tent[] = [];
  /** Whether a strip kept here is drawn from here. */
  reading = false;
  /** Which strips are in the picture from end to end: only what is worked out for these is right. */
  whole: (id: string) => boolean = () => true;

  constructor(private kit: GLKit) {}

  has(id: string): boolean {
    return this.kept.has(id);
  }
  get(id: string, key: string): Tent | null {
    return (this.reading && this.kept.get(id)?.get(key)) || null;
  }
  /** `fbo`: what `t` was drawn in. */
  put(id: string, key: string, t: Tent, fbo: WebGLFramebuffer): void {
    if (!this.whole(id) || (!this.kept.has(id) && this.kept.size >= MOST)) return;
    const gl = this.kit.gl, size: [number, number] = [texelsFor(t.n[0]), texelsFor(t.n[1])];
    const mine = this.kept.get(id) ?? new Map<string, Tent>();
    this.kept.set(id, mine);
    const old = mine.get(key);
    if (old) this.spare.push(old);
    const at = this.spare.findIndex((s) => s.size[0] === size[0] && s.size[1] === size[1]);
    let tex = at < 0 ? null : this.spare.splice(at, 1)[0].tex;
    if (!tex) {
      tex = this.kit.texture({ width: size[0], height: size[1], internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, t.n[0], t.n[1]);
    gl.bindTexture(gl.TEXTURE_2D, null);
    mine.set(key, { tex, grid: t.grid, n: t.n, size });
  }
  drop(id: string): void {
    this.spare.push(...(this.kept.get(id)?.values() ?? []));
    this.kept.delete(id);
    for (const t of this.spare.splice(0, Math.max(0, this.spare.length - SPARE))) this.kit.gl.deleteTexture(t.tex);
  }
  /** Only these stay. */
  keep(ids: ReadonlySet<string>): void {
    for (const id of [...this.kept.keys()]) if (!ids.has(id)) this.drop(id);
  }
  clear(): void {
    this.keep(new Set());
  }
  dispose(): void {
    this.clear();
    for (const t of this.spare.splice(0)) this.kit.gl.deleteTexture(t.tex);
  }
}
