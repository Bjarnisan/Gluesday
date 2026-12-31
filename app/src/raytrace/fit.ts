/**
 * Whether a scene fits the graphics card in the one buffer of each kind the tracer binds. Some cards (this one: a laptop chip that shares its
 * memory) let no single binding be over 256 MB. A crowded card's triangles are more than that: there they are bound in two halves (the tracer's
 * "split" program, shaders.ts splitTris), and what does not fit even so is said before the first pass. Every other card and computer runs the
 * program it always ran.
 */

/** Bytes of a triangle and of its attributes on the graphics card (shaders.ts Tri, Attr). */
export const TRI_BYTES = 48, ATTR_BYTES = 64;
/** Storage buffers the tracer binds in one stage, and with the triangles and their attributes in halves. */
export const STORAGE_BUFFERS = 8, SPLIT_STORAGE_BUFFERS = 10;

export interface Limits {
  /** Largest binding of one storage buffer, bytes (as asked for: tracer.ts create). */
  binding: number;
  /** Storage buffers one stage may bind. */
  buffers: number;
}

/** Of an adapter: the binding as the tracer asks for it (at most 1 GB), and the buffers it offers. */
export const limitsOf = (L: { maxStorageBufferBindingSize: number; maxStorageBuffersPerShaderStage: number }): Limits => ({ binding: Math.min(L.maxStorageBufferBindingSize, 1 << 30), buffers: L.maxStorageBuffersPerShaderStage });

export interface Sizes {
  nodes: number;
  tris: number;
  attrs: number;
}

export type Fit = 'whole' | 'split' | 'too big';

/** The first triangle of the second half: as many as fit in one binding of attributes, a whole number of 256 bytes in both (16 triangles). */
export const splitAt = (binding: number): number => Math.floor(binding / ATTR_BYTES / 16) * 16;

/** How `s` can be bound with these limits. */
export function fitOf(s: Sizes, l: Limits): Fit {
  if (s.nodes > l.binding) return 'too big';
  if (s.tris <= l.binding && s.attrs <= l.binding) return 'whole';
  const at = splitAt(l.binding), n = s.tris / TRI_BYTES;
  return l.buffers >= SPLIT_STORAGE_BUFFERS && at > 0 && (n - at) * ATTR_BYTES <= l.binding && (n - at) * TRI_BYTES <= l.binding ? 'split' : 'too big';
}

/** The triangles and their attributes in two halves from triangle `at` on (views, nothing copied): bound at 2, 17 and 3, 18. */
export function halvesOf(p: { tris: Float32Array<ArrayBuffer>; attrs: Float32Array<ArrayBuffer> }, at: number): { tris: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>]; attrs: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] } {
  const t = Math.min(p.tris.length, at * (TRI_BYTES / 4)), a = Math.min(p.attrs.length, at * (ATTR_BYTES / 4));
  return { tris: [p.tris.subarray(0, t), p.tris.subarray(t)], attrs: [p.attrs.subarray(0, a), p.attrs.subarray(a)] };
}

/** What the maker of a photo is told when the card is too much for the graphics card even in halves. */
export const TOO_BIG = 'This card has too many pieces for a photo with this graphics card. Take it on a computer with a larger graphics card, or with fewer pieces on the card.';
/** Bytes a dot of a picture takes in the largest of its buffers (tracer.ts resize: aux). */
export const AUX_BYTES = 32;
/** A binding every graphics card with WebGPU takes (its default limit): a picture under it needs no asking. */
export const SURE_BINDING = 134217728;
/** A picture of this size fits one binding here; one that does not is taken in parts (photo/fine.ts twoParts). */
export const pictureFits = (width: number, height: number, l: Limits): boolean => width * height * AUX_BYTES <= l.binding;

/** What the ray traced view says of a card too large for it (it is never in halves); `photo`: a photo of it can still be taken. */
export const liveTooBig = (photo: boolean): string => `This card has too many pieces to be shown ray traced with this graphics card. Use 3D paper${photo ? ', or take a photo: that still works' : ''}.`;
/** ... and when the graphics card refused the photo's work: nothing is saved. */
export const REFUSED = 'The graphics card refused the work of this photo, so nothing was saved. Try once more; if it happens again, take it with fewer pieces on the card or in another quality.';
/** ... and when what came out is black all over although there is light. */
export const ALL_BLACK = 'The photo came out black all over, so it was not saved. Try once more; if it happens again, restart the browser.';

/** Black all over: no colour in any pixel (RGBA, 8 bits). */
export function allBlack(rgba: ArrayLike<number>): boolean {
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i] | rgba[i + 1] | rgba[i + 2]) return false;
  return true;
}
