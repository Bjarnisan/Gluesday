/**
 * What lies below a see-through sheet: a copy of the picture so far, taken just before the sheet is drawn.
 *
 * WHY NOT three's TRANSMISSION PASS: it draws every opaque object a second time, and tape, glue and other see-through sheets are missing
 * from it. See-through sheets are drawn in the transparent queue instead (renderOrder = stacking order), without blending: each one
 * copies the target, films and lower tissue included, and mixes it in its own shader (glsl.ts FRAG_SEE).
 */
import { FramebufferTexture, HalfFloatType, LinearFilter, SRGBColorSpace, UnsignedByteType, Vector2, type TextureDataType, type WebGLRenderer } from 'three';

let tex: FramebufferTexture | null = null;

/** Shared by all see-through materials: the copy is only valid while its sheet is drawn. */
export const behindUniforms = {
  pBehind: { value: null as FramebufferTexture | null },
  /** 1 = the copy is an sRGB canvas, not a linear target. */
  pBehindSrgb: { value: 0 },
};

const size = new Vector2();

export function copyBehind(gl: WebGLRenderer): void {
  const rt = gl.getRenderTarget();
  if (rt) size.set(rt.width, rt.height);
  else gl.getDrawingBufferSize(size);
  // (a copy between float and byte formats is not allowed)
  const type: TextureDataType = rt ? rt.texture.type : UnsignedByteType;
  if (!tex || tex.image.width !== size.x || tex.image.height !== size.y || tex.type !== type) {
    tex?.dispose();
    tex = new FramebufferTexture(size.x, size.y);
    tex.type = type;
    tex.minFilter = type === UnsignedByteType || type === HalfFloatType ? LinearFilter : tex.minFilter;
    tex.magFilter = tex.minFilter === LinearFilter ? LinearFilter : tex.magFilter;
    behindUniforms.pBehind.value = tex;
  }
  behindUniforms.pBehindSrgb.value = !rt && gl.outputColorSpace === SRGBColorSpace ? 1 : 0;
  gl.copyFramebufferToTexture(tex);
}

export function disposeBehind(): void {
  tex?.dispose();
  tex = null;
  behindUniforms.pBehind.value = null;
}
