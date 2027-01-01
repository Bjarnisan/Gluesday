/**
 * Is this drawn without a graphics card? The browser then draws on the processor, and every drawing program is made there too: seconds of
 * the whole computer for each large one, and whatever the page asks the graphics process meanwhile waits behind them. So fewer are handed
 * over at a time (render/programSteps.ts).
 *
 *   'per draw'  SwiftShader and Mesa's: a program is only made at its first real draw, and made anew for another kind of target or
 *               blending. A tiny draw ahead of time (Renderer.prime) then makes it twice.
 *   'at once'   Microsoft's own under Direct3D: made when it is handed over, as with a graphics card
 */
export type SoftwareDrawing = 'per draw' | 'at once';

const PER_DRAW = /swiftshader|llvmpipe|softpipe|software rasterizer/i;
const AT_ONCE = /basic render|\bwarp\b/i;

/** By the name the browser gives the graphics card. */
export const softwareByName = (name: string): SoftwareDrawing | null => (PER_DRAW.test(name) ? 'per draw' : AT_ONCE.test(name) ? 'at once' : null);

/** Null: with a graphics card, or the browser does not say. */
export function softwareDrawing(gl: WebGL2RenderingContext): SoftwareDrawing | null {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? softwareByName(String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))) : null;
  } catch {
    return null;
  }
}
