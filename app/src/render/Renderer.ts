/**
 * Card compositor. OWNER: renderer agent.
 * PLACEHOLDER: flat albedo composite, no lighting/shadows. Replace with the real renderer
 * (see render/contracts.ts for the pass structure).
 */
import type { GluePassApi, RenderInput } from './contracts';
import { GLKit, RenderTarget, mat3Mul, mat3Scale, mat3Translate, type Mat3 } from './glkit';
import type { BuiltPiece } from '../build/types';

export interface ViewState {
  zoom: number; // screen CSS px per canvas px
  panX: number; // CSS px
  panY: number;
  viewportW: number; // CSS px
  viewportH: number;
  dpr: number;
}

export interface RenderResult {
  texture: WebGLTexture;
  width: number;
  height: number;
}

const VS = `#version 300 es
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;   // canvas px -> clip
uniform mat3 u_piece;  // texel -> canvas px
uniform vec2 u_size;   // texels
out vec2 v_uv;
void main(){
  vec2 t = a_unit * u_size;
  vec3 c = u_piece * vec3(t, 1.0);
  gl_Position = vec4((u_view * vec3(c.xy, 1.0)).xy, 0.0, 1.0);
  v_uv = a_unit;
}`;

const FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_albedo;
uniform sampler2D u_fields;
uniform float u_scale;
out vec4 o;
void main(){
  vec4 a = texture(u_albedo, v_uv);
  float d = texture(u_fields, v_uv).r;
  float cov = clamp(d * u_scale + 0.5, 0.0, 1.0);
  o = vec4(a.rgb * cov, cov);
}`;

const PRESENT_VS = `#version 300 es
layout(location=0) in vec2 a_unit;
uniform vec4 u_rect; // clip-space x0,y0,x1,y1
out vec2 v_uv;
void main(){
  v_uv = vec2(a_unit.x, 1.0 - a_unit.y);
  gl_Position = vec4(mix(u_rect.xy, u_rect.zw, a_unit), 0.0, 1.0);
}`;
const PRESENT_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
out vec4 o;
void main(){ o = texture(u_tex, v_uv); }`;

export class Renderer {
  readonly kit: GLKit;
  private acc: RenderTarget | null = null;
  private pieceTex = new Map<string, { albedo: WebGLTexture; fields: WebGLTexture }>();

  constructor(kit: GLKit, private glue: GluePassApi) {
    this.kit = kit;
  }

  private ensureTarget(w: number, h: number): RenderTarget {
    if (this.acc && this.acc.width === w && this.acc.height === h) return this.acc;
    this.acc?.dispose();
    const gl = this.kit.gl;
    this.acc = this.kit.target(w, h, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    return this.acc;
  }

  private gpu(p: BuiltPiece) {
    let t = this.pieceTex.get(p.version);
    if (!t) {
      const gl = this.kit.gl;
      t = {
        albedo: this.kit.texture({ width: p.width, height: p.height, data: new Uint8Array(p.albedo.data.buffer, p.albedo.data.byteOffset, p.albedo.data.byteLength) }),
        fields: this.kit.floatTexture(p.width, p.height, p.fields),
      };
      void gl;
      this.pieceTex.set(p.version, t);
    }
    return t;
  }

  render(input: RenderInput, scale: number): RenderResult {
    const gl = this.kit.gl;
    const { widthPx, heightPx } = input.project.canvas;
    const w = Math.max(1, Math.round(widthPx * scale));
    const h = Math.max(1, Math.round(heightPx * scale));
    const acc = this.ensureTarget(w, h);
    acc.bind();
    const bg = hexToRgb(input.project.background.color);
    gl.clearColor(bg[0], bg[1], bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // canvas px -> clip (y down)
    const view: Mat3 = mat3Mul(mat3Translate(-1, -1), mat3Scale(2 / widthPx, 2 / heightPx));
    const prog = this.kit.program('placeholder-piece', VS, FS);
    for (const rl of input.layers) {
      if (!rl.built) continue;
      for (const p of rl.built.pieces) {
        const t = this.gpu(p);
        const m = mat3Mul(rl.layerMatrix, mat3Translate(p.x, p.y));
        prog.use().mat3('u_view', view).mat3('u_piece', m).f('u_size', p.width, p.height).f('u_scale', 1).tex('u_albedo', t.albedo).tex('u_fields', t.fields);
        this.kit.drawQuad();
      }
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { texture: acc.textures[0], width: w, height: h };
  }

  present(result: RenderResult, view: ViewState, input: RenderInput): void {
    const gl = this.kit.gl;
    const W = Math.round(view.viewportW * view.dpr);
    const H = Math.round(view.viewportH * view.dpr);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0.35, 0.3, 0.26, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const { widthPx, heightPx } = input.project.canvas;
    const x0 = view.panX, y0 = view.panY;
    const x1 = x0 + widthPx * view.zoom, y1 = y0 + heightPx * view.zoom;
    const toClipX = (x: number) => (x / view.viewportW) * 2 - 1;
    const toClipY = (y: number) => 1 - (y / view.viewportH) * 2;
    const prog = this.kit.program('placeholder-present', PRESENT_VS, PRESENT_FS);
    prog.use().f('u_rect', toClipX(x0), toClipY(y1), toClipX(x1), toClipY(y0)).tex('u_tex', result.texture);
    this.kit.drawQuad();
  }

  renderToPixels(input: RenderInput, scale: number): { width: number; height: number; data: Uint8Array } {
    const r = this.render(input, scale);
    const gl = this.kit.gl;
    this.acc!.bind();
    const data = new Uint8Array(r.width * r.height * 4);
    gl.readPixels(0, 0, r.width, r.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { width: r.width, height: r.height, data };
  }

  /** Free textures of piece versions not in `keep`. */
  gc(keep: Set<string>): void {
    const gl = this.kit.gl;
    for (const [v, t] of this.pieceTex) {
      if (!keep.has(v)) {
        gl.deleteTexture(t.albedo);
        gl.deleteTexture(t.fields);
        this.pieceTex.delete(v);
      }
    }
  }

  dispose(): void {
    this.gc(new Set());
    this.acc?.dispose();
    this.glue.dispose();
  }
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
