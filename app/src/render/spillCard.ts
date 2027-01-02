/** The card's own cocoa stain (project.spill), drawn over the card right after it: under every piece, under burn marks. */
import type { SpillMap } from '../model/spill';
import { bakeCardSpill } from '../build/spillPiece';
import type { GLKit, Mat3 } from './glkit';

const VS = `#version 300 es
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;
uniform vec2 u_size;
out vec2 v_uv;
void main() { v_uv = a_unit; vec3 p = u_view * vec3(a_unit * u_size, 1.0); gl_Position = vec4(p.xy, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
layout(location=0) out vec4 o;
void main() { o = vec4(texture(u_tex, v_uv).rgb, 1.0); }`;
/** Only some cards need it: render/rarePrograms.ts. */
export const SPILL_CARD = ['render-spill-card', VS, FS] as const;

interface Baked {
  map: SpillMap;
  mul: WebGLTexture;
  add: WebGLTexture;
}

export class SpillCardPass {
  private baked: Baked | null = null;

  constructor(private readonly kit: GLKit) {}

  private bake(map: SpillMap, widthPx: number, heightPx: number, pxPerMm: number): Baked {
    if (this.baked?.map === map) return this.baked;
    this.dispose();
    const k = Math.min(6 / pxPerMm, 1400 / Math.max(widthPx, heightPx));
    const w = Math.max(2, Math.round(widthPx * k)), h = Math.max(2, Math.round(heightPx * k));
    const { mul, add } = bakeCardSpill(map, w, h, k, pxPerMm * k);
    const tex = (data: Uint8ClampedArray) => this.kit.texture({ width: w, height: h, data: new Uint8Array(data.buffer), mipmap: true });
    this.baked = { map, mul: tex(mul), add: tex(add) };
    return this.baked;
  }

  /** What the flat card's colour is multiplied by (also what comes through it with a light behind). */
  mask(map: SpillMap, widthPx: number, heightPx: number, pxPerMm: number): WebGLTexture {
    return this.bake(map, widthPx, heightPx, pxPerMm).mul;
  }

  /** Over the card just drawn. Leaves the blend function at premultiplied over. */
  draw(map: SpillMap, o: { view: Mat3; widthPx: number; heightPx: number; pxPerMm: number }): void {
    const gl = this.kit.gl;
    const b = this.bake(map, o.widthPx, o.heightPx, o.pxPerMm);
    const p = this.kit.program(...SPILL_CARD);
    p.use().mat3('u_view', o.view).f('u_size', o.widthPx, o.heightPx).tex('u_tex', b.mul);
    gl.blendFuncSeparate(gl.DST_COLOR, gl.ZERO, gl.ZERO, gl.ONE);
    this.kit.drawQuad();
    p.tex('u_tex', b.add);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    this.kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  dispose(): void {
    if (!this.baked) return;
    this.kit.gl.deleteTexture(this.baked.mul);
    this.kit.gl.deleteTexture(this.baked.add);
    this.baked = null;
  }
}
