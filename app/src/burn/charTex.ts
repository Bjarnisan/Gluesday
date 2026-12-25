/**
 * The card's own burn marks as a texture, for what lies on the card and is not cut by the fire: hot glue browns and
 * bubbles over a burnt spot, glitter turns black. R = how brown, G = burnt through.
 */
import { decodeBurn, type BurnMap } from '../model/burn';

interface Held {
  map: BurnMap | undefined;
  tex: WebGLTexture;
  /** x0, y0, width, height in canvas px; width 0 = no marks. */
  rect: [number, number, number, number];
}

/**
 * What each context holds. Forgotten when the context is lost (its textures are gone then, the context object is not). Never ask
 * gl.isTexture here: it waits for the graphics card to finish everything before it, for every glue layer of every frame.
 */
const held = new WeakMap<WebGL2RenderingContext, Held>();
const watched = new WeakSet<WebGL2RenderingContext>();

export function charTexture(gl: WebGL2RenderingContext, map: BurnMap | undefined): Held {
  const had = held.get(gl);
  if (had && had.map === map) return had;
  const g = map ? decodeBurn(map) : null;
  const w = g?.w ?? 1, h = g?.h ?? 1;
  const data = new Uint8Array(w * h * 2);
  if (g)
    for (let i = 0; i < w * h; i++) {
      data[i * 2] = g.scorch[i];
      data[i * 2 + 1] = g.gone[i];
    }
  const tex = had?.tex ?? gl.createTexture()!;
  // (a unit of its own, so that the pass's bound textures stay as they are)
  const active = gl.getParameter(gl.ACTIVE_TEXTURE) as number;
  gl.activeTexture(gl.TEXTURE15);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, w, h, 0, gl.RG, gl.UNSIGNED_BYTE, data);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.activeTexture(active);
  const next: Held = { map, tex, rect: g ? [g.x0, g.y0, g.w * g.cell, g.h * g.cell] : [0, 0, 0, 0] };
  // (what is made while the context is lost is no texture: made again when it is back)
  if (!gl.isContextLost()) held.set(gl, next);
  if (!watched.has(gl)) {
    watched.add(gl);
    gl.canvas.addEventListener('webglcontextlost', () => held.delete(gl));
  }
  return next;
}
