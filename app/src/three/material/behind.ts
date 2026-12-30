/**
 * What lies below a see-through sheet: a copy of the picture so far, taken just before the sheet is drawn.
 *
 * WHY NOT three's TRANSMISSION PASS: it draws every opaque object a second time, and tape, glue and other see-through sheets are missing
 * from it. See-through sheets are drawn in the transparent queue instead (renderOrder = stacking order), without blending: each one
 * copies the target, films and lower tissue included, and mixes it in its own shader (glsl.ts FRAG_SEE).
 */
import { Box3, FramebufferTexture, HalfFloatType, LinearFilter, Matrix4, SRGBColorSpace, UnsignedByteType, Vector2, Vector4, type BufferAttribute, type BufferGeometry, type Camera, type Object3D, type TextureDataType, type WebGLRenderer } from 'three';

let tex: FramebufferTexture | null = null;

/** Shared by all see-through materials: the copy is only valid while its sheet is drawn. */
export const behindUniforms = {
  pBehind: { value: null as FramebufferTexture | null },
  /** 1 = the copy is an sRGB canvas, not a linear target. */
  pBehindSrgb: { value: 0 },
};

const size = new Vector2();

/** How far from its own dot a sheet reads the copy, px: the look-through's 14 px (glsl.ts FRAG_SEE) and a texel of linear filtering, rounded up. */
export const BEHIND_REACH = 16;

/** Each geometry's bounding box, while its positions are the same. */
const boxes = new WeakMap<BufferGeometry, { version: number; box: Box3 }>();
const corner = new Vector4(), toClip = new Matrix4(), view = new Vector4();

/**
 * The target px [x0, y0, x1, y1) a mesh can read the copy at when drawn by this camera: its box on the target, rounded outward, and
 * BEHIND_REACH more, clipped to the target (w x h). null: the whole target (a corner lies behind the camera).
 */
export function behindBox(geometry: BufferGeometry, object: Object3D, camera: Camera, vp: Vector4, w: number, h: number): number[] | null {
  const pos = geometry.attributes.position as BufferAttribute;
  let had = boxes.get(geometry);
  if (!had || had.version !== pos.version) boxes.set(geometry, (had = { version: pos.version, box: new Box3().setFromBufferAttribute(pos) }));
  const { min, max } = had.box;
  if (min.x > max.x) return [0, 0, 0, 0];
  toClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(object.matrixWorld);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z, 1).applyMatrix4(toClip);
    if (!(corner.w > 0)) return null;
    const x = vp.x + ((corner.x / corner.w + 1) / 2) * vp.z, y = vp.y + ((corner.y / corner.w + 1) / 2) * vp.w;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const b = [Math.max(0, Math.floor(x0) - BEHIND_REACH), Math.max(0, Math.floor(y0) - BEHIND_REACH), Math.min(w, Math.ceil(x1) + BEHIND_REACH), Math.min(h, Math.ceil(y1) + BEHIND_REACH)];
  return b[2] > b[0] && b[3] > b[1] ? b : [0, 0, 0, 0];
}

/**
 * Before a see-through sheet is drawn: a copy of the target. With the mesh and camera it is drawn by, only the part it can read
 * (behindBox), into the same place in the texture; the rest of the texture is left as it was and not read by this sheet.
 */
export function copyBehind(gl: WebGLRenderer, camera?: Camera, geometry?: BufferGeometry, object?: Object3D): void {
  const rt = gl.getRenderTarget();
  if (rt) size.set(rt.width, rt.height);
  else gl.getDrawingBufferSize(size);
  // (a copy between float and byte formats is not allowed)
  const type: TextureDataType = rt ? rt.texture.type : UnsignedByteType;
  let whole = false;
  if (!tex || tex.image.width !== size.x || tex.image.height !== size.y || tex.type !== type) {
    whole = true;
    tex?.dispose();
    tex = new FramebufferTexture(size.x, size.y);
    tex.type = type;
    tex.minFilter = type === UnsignedByteType || type === HalfFloatType ? LinearFilter : tex.minFilter;
    tex.magFilter = tex.minFilter === LinearFilter ? LinearFilter : tex.magFilter;
    behindUniforms.pBehind.value = tex;
  }
  behindUniforms.pBehindSrgb.value = !rt && gl.outputColorSpace === SRGBColorSpace ? 1 : 0;
  const box = !whole && !(globalThis as { __behindWhole?: boolean }).__behindWhole && camera && geometry && object ? behindBox(geometry, object, camera, gl.getCurrentViewport(view), size.x, size.y) : null;
  if (!box) return void gl.copyFramebufferToTexture(tex);
  if (box[2] <= box[0]) return;
  // (three copies only to the texture's corner: the same steps as its copyFramebufferToTexture, through its own state, to the box)
  const c = gl.getContext();
  gl.state.bindTexture(c.TEXTURE_2D, (gl.properties.get(tex) as { __webglTexture: WebGLTexture }).__webglTexture, c.TEXTURE0);
  c.copyTexSubImage2D(c.TEXTURE_2D, 0, box[0], box[1], box[0], box[1], box[2] - box[0], box[3] - box[1]);
  gl.state.unbindTexture();
}

export function disposeBehind(): void {
  tex?.dispose();
  tex = null;
  behindUniforms.pBehind.value = null;
}
