/**
 * EXPERIMENT (the card comes alive): a small camera over the card. Every frame is the average of a couple of dozen exposures,
 * each with one point of the lamp (soft shadows that stay sharp where paper touches) and a sub-pixel offset (clean edges).
 */
import type { V3 } from './motion';

export const VW = 1280;
export const VH = 900;
const SW = 1792;
const SH = 1344;
/** The area the shadow map covers, card mm. */
const DOM = { x: -160, y: -125, w: 320, h: 240 };
const TILT = (20 * Math.PI) / 180;
const DIST = 660;
const FOCAL = (1120 * DIST) / 210;
const PASSES = 20;

export interface Draw {
  /** xyz position, xyz normal, texture uv per vertex. */
  data: Float32Array;
  index: Uint32Array;
  tex: WebGLTexture;
  /** 0 paper piece, 1 the card, 2 the table, 3 glue string, 4 tape */
  mode: 0 | 1 | 2 | 3 | 4;
}

export interface Lamp {
  /** 1 lamp on, 0 the dark room. */
  on: number;
}

const VS = `#version 300 es
in vec3 a_pos; in vec3 a_nrm; in vec2 a_uv;
uniform vec3 u_cam, u_r, u_d, u_f; uniform vec2 u_jit; uniform float u_under;
out vec3 v_p; out vec3 v_n; out vec2 v_uv;
void main() {
  vec3 p = a_pos - a_nrm * (u_under * sign(dot(a_nrm, u_cam - a_pos)));
  vec3 q = p - u_cam;
  float x = dot(u_r, q), y = dot(u_d, q), z = dot(u_f, q);
  gl_Position = vec4(x * ${((2 * FOCAL) / VW).toFixed(5)} + u_jit.x * z, -y * ${((2 * FOCAL) / VH).toFixed(5)} + u_jit.y * z,
                     ((z - 150.0) / 1050.0 * 2.0 - 1.0) * z, z);
  v_p = p; v_n = a_nrm; v_uv = a_uv;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 v_p; in vec3 v_n; in vec2 v_uv;
uniform sampler2D u_tex, u_shadow;
uniform vec3 u_cam, u_L, u_amb, u_dir; uniform float u_under; uniform int u_mode;
out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
void main() {
  vec4 t = texture(u_tex, v_uv);
  if (u_mode == 0 && t.a < 0.5) discard;
  vec3 view = normalize(u_cam - v_p);
  vec3 n = normalize(v_n);
  bool back = dot(n, view) < 0.0;
  if (back) n = -n;
  vec3 c = t.rgb;
  float alpha = 1.0;
  if (u_mode == 0) {
    if (u_under > 0.0) c = mix(vec3(0.86, 0.83, 0.77), c, 0.3);
    else if (back) {
      // the back of the sheet: plain paper, the print faintly through, and the glue it was stuck with
      float g = noise(v_uv * 9.0) * 0.65 + noise(v_uv * 31.0) * 0.35;
      c = mix(vec3(0.92, 0.90, 0.84), t.rgb, 0.17) * (0.96 + 0.07 * noise(v_uv * 240.0));
      float glue = smoothstep(0.48, 0.56, g);
      c = mix(c, c * vec3(0.87, 0.76, 0.50), glue * 0.85) + glue * pow(max(dot(n, normalize(u_L + view)), 0.0), 24.0) * 0.18 * u_dir;
    }
  }
  if (u_mode == 3) { c = mix(vec3(0.74, 0.56, 0.24), vec3(1.0, 0.96, 0.82), smoothstep(0.55, 0.75, v_uv.x) * (1.0 - smoothstep(0.8, 0.95, v_uv.x))); alpha = 0.86; }
  if (u_mode == 4) { c = vec3(0.90, 0.85, 0.66) * (0.93 + 0.12 * noise(v_p.xy * 1.7)); alpha = 0.55; }
  vec2 s = (v_p.xy - v_p.z * u_L.xy / u_L.z - vec2(${DOM.x}.0, ${DOM.y}.0)) / vec2(${DOM.w}.0, ${DOM.h}.0);
  float sh = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2(float(i % 2) - 0.5, float(i / 2) - 0.5) / vec2(${SW}.0, ${SH}.0);
    sh += step(v_p.z + 0.2 - u_under, texture(u_shadow, s + d).r) * 0.25;
  }
  float ndl = u_mode == 3 ? 1.0 : clamp(dot(n, u_L) / u_L.z, 0.0, 1.3);
  // (a thread of glue is glossy: it catches what light there is)
  o = vec4(c * (u_amb + u_dir * ndl * (1.0 - sh)) * (u_mode == 3 ? 1.55 : 1.0), alpha);
}`;

const SVS = `#version 300 es
in vec3 a_pos; in vec2 a_uv; uniform vec3 u_L; out float v_z; out vec2 v_uv;
void main() {
  vec2 s = (a_pos.xy - a_pos.z * u_L.xy / u_L.z - vec2(${DOM.x}.0, ${DOM.y}.0)) / vec2(${DOM.w}.0, ${DOM.h}.0);
  gl_Position = vec4(s * 2.0 - 1.0, 0.0, 1.0); v_z = a_pos.z; v_uv = a_uv;
}`;
const SFS = `#version 300 es
precision highp float; in float v_z; in vec2 v_uv; uniform sampler2D u_tex; uniform int u_mode; out vec4 o;
void main() { if (u_mode == 0 && texture(u_tex, v_uv).a < 0.5) discard; o = vec4(v_z); }`;

const QVS = `#version 300 es
out vec2 v_uv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const COPY = `#version 300 es
precision highp float; in vec2 v_uv; uniform sampler2D u_tex; out vec4 o; void main() { o = texture(u_tex, v_uv); }`;
const FINAL = `#version 300 es
precision highp float; in vec2 v_uv; uniform sampler2D u_tex; uniform float u_on, u_seed; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + u_seed) * 43758.5453); }
void main() {
  vec3 c = texture(u_tex, v_uv).rgb;
  // lamp: a warm pool from the upper left; no lamp: a cold slant of window light across a dark table
  vec2 q = v_uv - vec2(0.34, 0.66);
  float pool = 1.08 - 0.42 * dot(q, q);
  float band = v_uv.x * 0.8 + v_uv.y * 0.55;
  float win = 0.62 + 0.62 * smoothstep(0.42, 0.56, band) * (1.0 - smoothstep(1.02, 1.16, band));
  win *= 1.0 - 0.3 * (1.0 - smoothstep(0.004, 0.012, abs(band - 0.79)));
  c *= mix(win, pool, u_on);
  c += (hash(floor(v_uv * vec2(${VW}.0, ${VH}.0))) - 0.5) * 0.018;
  o = vec4(c, 1.0);
}`;

export class Camera {
  readonly gl: WebGL2RenderingContext;
  private main: WebGLProgram;
  private shadow: WebGLProgram;
  private copy: WebGLProgram;
  private final: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private ibo: WebGLBuffer;
  private shadowFb: WebGLFramebuffer;
  private shadowTex: WebGLTexture;
  private sceneFb: WebGLFramebuffer;
  private sceneTex: WebGLTexture;
  private accFb: WebGLFramebuffer;
  private accTex: WebGLTexture;

  constructor(canvas: HTMLCanvasElement) {
    canvas.width = VW;
    canvas.height = VH;
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true })!;
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float targets');
    this.main = this.program(VS, FS);
    this.shadow = this.program(SVS, SFS);
    this.copy = this.program(QVS, COPY);
    this.final = this.program(QVS, FINAL);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    this.ibo = gl.createBuffer()!;
    [this.shadowFb, this.shadowTex] = this.target(SW, SH, gl.RGBA16F, gl.NEAREST, false);
    [this.sceneFb, this.sceneTex] = this.target(VW, VH, gl.RGBA8, gl.NEAREST, true);
    [this.accFb, this.accTex] = this.target(VW, VH, gl.RGBA16F, gl.NEAREST, false);
  }

  private program(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    ['a_pos', 'a_nrm', 'a_uv'].forEach((n, i) => gl.bindAttribLocation(p, i, n));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    return p;
  }

  private target(w: number, h: number, format: number, filter: number, depth: boolean): [WebGLFramebuffer, WebGLTexture] {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (depth) {
      const rb = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    return [fb, tex];
  }

  texture(src: HTMLCanvasElement, into?: WebGLTexture): WebGLTexture {
    const gl = this.gl;
    const tex = into ?? gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** `view`: what the camera is pushed in on (card mm) and how far (1 = the whole card). */
  shot(draws: readonly Draw[], lamp: Lamp, seed: number, view = { x: 0, y: 0, zoom: 1 }): void {
    const gl = this.gl;
    const on = lamp.on;
    const mix = (a: V3, b: V3): V3 => [a[0] + (b[0] - a[0]) * on, a[1] + (b[1] - a[1]) * on, a[2] + (b[2] - a[2]) * on];
    const amb = mix([0.23, 0.26, 0.36], [0.53, 0.515, 0.5]);
    const dir = mix([0.27, 0.32, 0.43], [0.49, 0.465, 0.425]);
    // the lamp stands up and to the left; the window is low on the right
    const az = ((on > 0.5 ? 122 : -38) * Math.PI) / 180;
    const el = ((on > 0.5 ? 50 : 47) * Math.PI) / 180;
    const spread = on > 0.5 ? 0.12 : 0.06;
    const c = Math.cos(TILT), s = Math.sin(TILT);
    const cam: V3 = [view.x, view.y + (DIST * s) / view.zoom, (DIST * c) / view.zoom];

    const offsets: number[] = [];
    let ni = 0, nv = 0;
    for (const d of draws) {
      offsets.push(ni);
      ni += d.index.length;
      nv += d.data.length;
    }
    const vertices = new Float32Array(nv);
    const indices = new Uint32Array(ni);
    let v = 0, i = 0;
    for (const d of draws) {
      vertices.set(d.data, v);
      for (let k = 0; k < d.index.length; k++) indices[i + k] = d.index[k] + v / 8;
      v += d.data.length;
      i += d.index.length;
    }
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
    for (const [loc, size, off] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 32, off);
    }
    const uni = (p: WebGLProgram, n: string): WebGLUniformLocation | null => gl.getUniformLocation(p, n);
    const each = (p: WebGLProgram, pick: (d: Draw) => boolean, modeAt: WebGLUniformLocation | null): void => {
      draws.forEach((d, k) => {
        if (!pick(d)) return;
        gl.uniform1i(modeAt, d.mode);
        gl.bindTexture(gl.TEXTURE_2D, d.tex);
        gl.drawElements(gl.TRIANGLES, d.index.length, gl.UNSIGNED_INT, offsets[k] * 4);
      });
    };

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.accFb);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (let pass = 0; pass < PASSES; pass++) {
      const r = Math.sqrt((pass + 0.5) / PASSES) * spread, a = pass * 2.39996;
      const la = az + (r * Math.cos(a)) / Math.cos(el), le = el + r * Math.sin(a);
      const L: V3 = [Math.cos(la) * Math.cos(le), -Math.sin(la) * Math.cos(le), Math.sin(le)];

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb);
      gl.viewport(0, 0, SW, SH);
      gl.clearColor(-20, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.useProgram(this.shadow);
      gl.uniform3fv(uni(this.shadow, 'u_L'), L);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(uni(this.shadow, 'u_tex'), 0);
      each(this.shadow, (d) => d.mode === 0 || d.mode === 1, uni(this.shadow, 'u_mode'));
      gl.blendEquation(gl.FUNC_ADD);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFb);
      gl.viewport(0, 0, VW, VH);
      gl.clearColor(0.12, 0.08, 0.05, 1);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      const P = this.main;
      gl.useProgram(P);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.uniform1i(uni(P, 'u_shadow'), 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(uni(P, 'u_tex'), 0);
      gl.uniform3fv(uni(P, 'u_cam'), cam);
      gl.uniform3f(uni(P, 'u_r'), 1, 0, 0);
      gl.uniform3f(uni(P, 'u_d'), 0, c, -s);
      gl.uniform3f(uni(P, 'u_f'), 0, -s, -c);
      gl.uniform3fv(uni(P, 'u_L'), L);
      gl.uniform3fv(uni(P, 'u_amb'), amb);
      gl.uniform3fv(uni(P, 'u_dir'), dir);
      const ja = (pass + 0.5) / PASSES, jb = (pass * 0.61803) % 1;
      gl.uniform2f(uni(P, 'u_jit'), ((ja - 0.5) * 2) / VW, ((jb - 0.5) * 2) / VH);
      const mode = uni(P, 'u_mode'), under = uni(P, 'u_under');
      gl.uniform1f(under, 0);
      each(P, (d) => d.mode < 3, mode);
      gl.uniform1f(under, 0.38);
      each(P, (d) => d.mode === 0, mode);
      gl.uniform1f(under, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      each(P, (d) => d.mode >= 3, mode);
      gl.depthMask(true);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.accFb);
      gl.disable(gl.DEPTH_TEST);
      gl.blendColor(0, 0, 0, 1 / (pass + 1));
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      gl.useProgram(this.copy);
      gl.uniform1i(uni(this.copy, 'u_tex'), 0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, VW, VH);
    gl.useProgram(this.final);
    gl.uniform1i(uni(this.final, 'u_tex'), 0);
    gl.uniform1f(uni(this.final, 'u_on'), on);
    gl.uniform1f(uni(this.final, 'u_seed'), seed);
    gl.bindTexture(gl.TEXTURE_2D, this.accTex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
  }
}
