/**
 * A small camera over the card, laid exactly over the card on screen. Straight down it shows the card pixel for pixel where
 * the desk view has it; as the lamp goes out it leans in a little, so that pieces that stand up can be seen to. Every frame
 * is the average of several exposures, each with one point of the lamp (soft shadows that stay sharp where paper touches)
 * and a sub-pixel offset (clean edges). Everything off the card and the pieces is see-through (shadows aside).
 */
import { releaseGpu, watchGpu } from '../gpu/loss';
import type { V3 } from './motion';

const SW = 1536;
const SH = 1152;
const TILT = (15 * Math.PI) / 180;
const DIST = 1400;

export interface Draw {
  /** xyz position, xyz normal, texture uv per vertex. */
  data: Float32Array;
  index: Uint32Array;
  tex: WebGLTexture;
  /** 0 paper piece, 1 the card, 2 the desk (only shadows fall on it), 3 glue string */
  mode: 0 | 1 | 2 | 3;
  /** Paper from behind, linear. */
  back?: readonly [number, number, number];
}

export interface Shot {
  /** 1 lamp on, 0 the dark room. */
  lamp: number;
  /** 0 straight down .. 1 leant in. */
  lean: number;
  /** Where the card's centre is on the canvas (canvas px), and canvas px per card mm. */
  cx: number;
  cy: number;
  pxPerMm: number;
  passes: number;
}

const VS = `#version 300 es
in vec3 a_pos; in vec3 a_nrm; in vec2 a_uv;
uniform vec3 u_cam, u_d, u_f; uniform vec2 u_jit, u_k, u_c; uniform float u_under;
out vec3 v_p; out vec3 v_n; out vec2 v_uv;
void main() {
  vec3 p = a_pos - a_nrm * (u_under * sign(dot(a_nrm, u_cam - a_pos)));
  vec3 q = p - u_cam;
  float x = q.x, y = dot(u_d, q), z = dot(u_f, q);
  gl_Position = vec4(x * u_k.x + (u_c.x + u_jit.x) * z, -y * u_k.y + (u_c.y + u_jit.y) * z,
                     ((z - 700.0) / 1400.0 * 2.0 - 1.0) * z, z);
  v_p = p; v_n = a_nrm; v_uv = a_uv;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 v_p; in vec3 v_n; in vec2 v_uv;
uniform sampler2D u_tex, u_shadow;
uniform vec3 u_cam, u_L, u_amb, u_dir; uniform float u_under; uniform int u_mode; uniform vec3 u_back; uniform vec4 u_dom; uniform float u_night;
out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
void main() {
  vec4 t = texture(u_tex, v_uv);
  if (u_mode == 0 && t.a < 0.5) discard;
  vec2 s = (v_p.xy - v_p.z * u_L.xy / u_L.z - u_dom.xy) / u_dom.zw;
  float sh = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2(float(i % 2) - 0.5, float(i / 2) - 0.5) / vec2(${SW}.0, ${SH}.0);
    sh += step(v_p.z + 0.45 - u_under, texture(u_shadow, s + d).r) * 0.25;
  }
  if (u_mode == 2) { o = vec4(0.0, 0.0, 0.0, sh * 0.34); return; }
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
      c = mix(u_back, t.rgb, 0.17) * (0.96 + 0.07 * noise(v_uv * 240.0));
      float glue = smoothstep(0.48, 0.56, g);
      c = mix(c, c * vec3(0.87, 0.76, 0.50), glue * 0.85) + glue * pow(max(dot(n, normalize(u_L + view)), 0.0), 24.0) * 0.18 * u_dir;
    }
  }
  if (u_mode == 3) {
    // a thread of glue: amber, with a bright glint down one side
    float x = v_uv.x;
    c = mix(vec3(0.70, 0.50, 0.19), vec3(1.0, 0.97, 0.84), smoothstep(0.52, 0.66, x) * (1.0 - smoothstep(0.76, 0.9, x)));
    c *= 0.82 + 0.18 * sin(x * 3.14159);
    alpha = 0.93;
  }
  float ndl = u_mode == 3 ? 1.0 : clamp(dot(n, u_L) / u_L.z, 0.0, 1.3);
  // (flat paper under the lamp comes out as it went in: the card on screen is matched)
  vec3 light = u_amb + u_dir * ndl * (1.0 - sh);
  // no lamp: a slant of window light lies across the dark table, with the bar of the window in it
  float band = v_p.x * 0.0042 - v_p.y * 0.0030 + 0.5;
  float window = 0.66 + 0.75 * smoothstep(0.28, 0.46, band) * (1.0 - smoothstep(0.78, 0.96, band));
  window *= 1.0 - 0.28 * (1.0 - smoothstep(0.008, 0.022, abs(band - 0.57)));
  light *= mix(1.0, window, u_night);
  o = vec4(c * light * (u_mode == 3 ? 1.7 : 1.0), alpha);
}`;

const SVS = `#version 300 es
in vec3 a_pos; in vec2 a_uv; uniform vec3 u_L; uniform vec4 u_dom; out float v_z; out vec2 v_uv;
void main() {
  vec2 s = (a_pos.xy - a_pos.z * u_L.xy / u_L.z - u_dom.xy) / u_dom.zw;
  gl_Position = vec4(s * 2.0 - 1.0, 0.0, 1.0); v_z = a_pos.z; v_uv = a_uv;
}`;
const SFS = `#version 300 es
precision highp float; in float v_z; in vec2 v_uv; uniform sampler2D u_tex; uniform int u_mode; out vec4 o;
void main() { if (u_mode == 0 && texture(u_tex, v_uv).a < 0.5) discard; o = vec4(v_z); }`;

const QVS = `#version 300 es
out vec2 v_uv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const COPY = `#version 300 es
precision highp float; in vec2 v_uv; uniform sampler2D u_tex; out vec4 o; void main() { o = texture(u_tex, v_uv); }`;

export class Camera {
  private gl: WebGL2RenderingContext;
  private main: WebGLProgram;
  private shadow: WebGLProgram;
  private copy: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private ibo: WebGLBuffer;
  private shadowFb: WebGLFramebuffer;
  private shadowTex: WebGLTexture;
  private sceneFb!: WebGLFramebuffer;
  private sceneTex!: WebGLTexture;
  private sceneZ!: WebGLRenderbuffer;
  private accFb!: WebGLFramebuffer;
  private accTex!: WebGLTexture;
  private w = 0;
  private h = 0;

  /** Throws without WebGL2 and float targets. */
  constructor(private canvas: HTMLCanvasElement) {
    watchGpu(canvas);
    const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true })!;
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('no float targets');
    this.gl = gl;
    this.main = this.program(VS, FS);
    this.shadow = this.program(SVS, SFS);
    this.copy = this.program(QVS, COPY);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    this.ibo = gl.createBuffer()!;
    [this.shadowFb, this.shadowTex] = this.target(SW, SH, gl.RGBA16F);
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

  private target(w: number, h: number, format: number): [WebGLFramebuffer, WebGLTexture] {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return [fb, tex];
  }

  private size(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    const gl = this.gl;
    if (this.w) {
      gl.deleteFramebuffer(this.sceneFb);
      gl.deleteFramebuffer(this.accFb);
      gl.deleteTexture(this.sceneTex);
      gl.deleteTexture(this.accTex);
      gl.deleteRenderbuffer(this.sceneZ);
    }
    this.w = w;
    this.h = h;
    [this.accFb, this.accTex] = this.target(w, h, gl.RGBA16F);
    [this.sceneFb, this.sceneTex] = this.target(w, h, gl.RGBA8);
    this.sceneZ = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.sceneZ);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.sceneZ);
  }

  texture(src: HTMLCanvasElement, into?: WebGLTexture): WebGLTexture {
    const gl = this.gl;
    const tex = into ?? gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** `dom`: the area of the card plane the shadow map covers [x, y, w, h] mm. */
  shot(draws: readonly Draw[], o: Shot, dom: [number, number, number, number]): void {
    const gl = this.gl;
    const W = this.canvas.width, H = this.canvas.height;
    this.size(W, H);
    const on = o.lamp;
    const mix = (a: V3, b: V3): V3 => [a[0] + (b[0] - a[0]) * on, a[1] + (b[1] - a[1]) * on, a[2] + (b[2] - a[2]) * on];
    // lamp on: a flat piece keeps its own colour; lamp out: cold light low from a window on the right
    const amb = mix([0.13, 0.14, 0.2], [0.54, 0.54, 0.54]);
    const dir = mix([0.19, 0.22, 0.3], [0.46, 0.46, 0.46]);
    const az = ((on > 0.5 ? 122 : -38) * Math.PI) / 180;
    const el = ((on > 0.5 ? 50 : 54) * Math.PI) / 180;
    const spread = on > 0.5 ? 0.12 : 0.05;
    const tilt = TILT * o.lean;
    const c = Math.cos(tilt), s = Math.sin(tilt);
    const cam: V3 = [0, DIST * s, DIST * c];
    // (leaning in: a touch closer, so that the card still covers the card on screen underneath)
    const focal = DIST * o.pxPerMm * (1 + 0.07 * o.lean);

    let ni = 0, nv = 0;
    const offsets = draws.map((d) => {
      const at = ni;
      ni += d.index.length;
      nv += d.data.length;
      return at;
    });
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
    const each = (pick: (d: Draw) => boolean, modeAt: WebGLUniformLocation | null, backAt: WebGLUniformLocation | null = null): void => {
      draws.forEach((d, k) => {
        if (!pick(d)) return;
        gl.uniform1i(modeAt, d.mode);
        if (backAt) gl.uniform3fv(backAt, (d.back ?? [0.83, 0.79, 0.67]).map((v) => v ** (1 / 2.2))); // (this show reckons with the numbers of the picture)
        gl.bindTexture(gl.TEXTURE_2D, d.tex);
        gl.drawElements(gl.TRIANGLES, d.index.length, gl.UNSIGNED_INT, offsets[k] * 4);
      });
    };

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.accFb);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (let pass = 0; pass < o.passes; pass++) {
      const r = Math.sqrt((pass + 0.5) / o.passes) * spread, a = pass * 2.39996;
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
      gl.uniform4fv(uni(this.shadow, 'u_dom'), dom);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(uni(this.shadow, 'u_tex'), 0);
      each((d) => d.mode === 0 || d.mode === 1, uni(this.shadow, 'u_mode'));
      gl.blendEquation(gl.FUNC_ADD);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFb);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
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
      gl.uniform3f(uni(P, 'u_d'), 0, c, -s);
      gl.uniform3f(uni(P, 'u_f'), 0, -s, -c);
      gl.uniform3fv(uni(P, 'u_L'), L);
      gl.uniform3fv(uni(P, 'u_amb'), amb);
      gl.uniform3fv(uni(P, 'u_dir'), dir);
      gl.uniform4fv(uni(P, 'u_dom'), dom);
      gl.uniform1f(uni(P, 'u_night'), 1 - on);
      gl.uniform2f(uni(P, 'u_k'), (2 * focal) / W, (2 * focal) / H);
      gl.uniform2f(uni(P, 'u_c'), (2 * o.cx) / W - 1, 1 - (2 * o.cy) / H);
      const ja = (pass + 0.5) / o.passes, jb = (pass * 0.61803) % 1;
      gl.uniform2f(uni(P, 'u_jit'), ((ja - 0.5) * 2) / W, ((jb - 0.5) * 2) / H);
      const mode = uni(P, 'u_mode'), under = uni(P, 'u_under');
      gl.uniform1f(under, 0);
      each((d) => d.mode < 3, mode, uni(P, 'u_back'));
      gl.uniform1f(under, 0.38);
      each((d) => d.mode === 0, mode);
      gl.uniform1f(under, 0);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      each((d) => d.mode === 3, mode);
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
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.copy);
    gl.uniform1i(uni(this.copy, 'u_tex'), 0);
    gl.bindTexture(gl.TEXTURE_2D, this.accTex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Waits for the frame just drawn (to measure what one costs). */
  wait(): void {
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** Frees the GL context. */
  dispose(): void {
    releaseGpu(this.gl.canvas);
  }
}
