/**
 * A small frame drawn as a window of the large picture it goes into (Renderer.patchScene): the thing keeps its corners where the large
 * picture has them, and the viewport is moved so that the wanted part falls on the small target. The chip then gives every pixel the same
 * place on the thing, to the last bit, as in the large picture. With corners of its own the last bit can be another one, and where a
 * shader goes by a limit (which flake glints, whether a ray meets a strand) a dot came out different.
 */
import type { Mat3 } from './glkit';

export interface InPicture {
  /** Canvas px to clip space of the large picture, and its size in px. */
  view: Mat3;
  w: number;
  h: number;
  /** Its pixel that is the small target's first. */
  x: number;
  y: number;
}

interface Seen {
  view: Mat3;
  targetSize: [number, number];
  of?: InPicture;
}

/** What the scale of a drawing is worked out from: view and size of the large picture where there is one. */
export const pictureOf = <T extends Seen>(ctx: T): T => (ctx.of ? { ...ctx, view: ctx.of.view, targetSize: [ctx.of.w, ctx.of.h] } : ctx);

/** Runs draws whose `u_view` is pictureOf(ctx).view, on the target that is bound. */
export function inPicture(gl: WebGL2RenderingContext, ctx: Seen, draw: () => void): void {
  const { of } = ctx;
  if (of) gl.viewport(-of.x, -of.y, of.w, of.h);
  draw();
  if (of) gl.viewport(0, 0, ctx.targetSize[0], ctx.targetSize[1]);
}
