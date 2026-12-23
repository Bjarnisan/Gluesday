/**
 * A small renderer for the toy theatre: two-sided paper meshes, three shadowed lights (the room lamp, one footlight of the
 * row, a random direction of the room's soft light) and accumulation: each sample moves every light and the pixel grid a
 * little, so the average has soft shadows, contact darkening under paper and smooth edges.
 */
import { releaseGpu, watchGpu } from '../gpu/loss';

export type V3 = [number, number, number];
export type Mat = Float32Array;

export const identity = (): Mat => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function mul(a: Mat, b: Mat): Mat {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export const chain = (...m: Mat[]): Mat => m.reduce(mul);
export const move = (x: number, y: number, z: number): Mat => {
  const m = identity();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
};
export const rotX = (a: number): Mat => new Float32Array([1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1]);
export const rotY = (a: number): Mat => new Float32Array([Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1]);
export const rotZ = (a: number): Mat => new Float32Array([Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function lookAt(eye: V3, at: V3, up: V3 = [0, 1, 0]): Mat {
  const f = unit(sub(at, eye));
  const s = unit(cross(f, up));
  const u = cross(s, f);
  return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1]);
}
export function perspective(fovy: number, aspect: number, near: number, far: number, jx = 0, jy = 0): Mat {
  const f = 1 / Math.tan(fovy / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, jx, jy, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}

/** Interleaved: position 3, normal 3, uv 2. */
export interface Mesh {
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  count: number;
}

export const KIND = { paper: 0, cardboard: 1, crepe: 2, wood: 3, flame: 5, thread: 6, backdrop: 7 } as const;

export interface Item {
  mesh: Mesh;
  model?: Mat;
  tex?: WebGLTexture;
  color?: string;
  kind?: number;
  alpha?: number;
  noShadow?: boolean;
  /** Light of its own (flames). */
  glow?: number;
  /** Added onto the picture without writing depth (halos). */
  additive?: boolean;
}

const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUv;
uniform mat4 uModel, uView;
out vec3 vW, vN, vO; out vec2 vUv;
void main(){
  vec4 w = uModel * vec4(aPos,1.0);
  vW = w.xyz; vN = mat3(uModel) * aNrm; vO = aPos; vUv = aUv;
  gl_Position = uView * w;
}`;

const DEPTH_FS = `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uTex; uniform bool uUseTex;
void main(){ if (uUseTex && texture(uTex, vUv).a < 0.5) discard; }`;

const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vW, vN, vO; in vec2 vUv;
uniform sampler2D uTex; uniform bool uUseTex;
uniform vec3 uColor, uEye;
uniform int uKind; uniform float uAlpha, uGlow;
uniform mat4 uLamp, uFoot, uSky;
uniform vec3 uLampPos, uFootPos, uSkyDir;
uniform vec3 uLampCol, uFootCol, uSkyCol;
uniform sampler2DShadow uLampMap, uFootMap, uSkyMap;
out vec4 o;
float hash(vec3 p){ p = fract(p*0.3183099 + vec3(0.11,0.27,0.43)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x), f.y), f.z);
}
float shadow(sampler2DShadow m, mat4 M, float bias){
  vec4 p = M * vec4(vW,1.0); vec3 q = p.xyz/p.w*0.5+0.5;
  if (p.w <= 0.0 || q.x<0.0||q.x>1.0||q.y<0.0||q.y>1.0||q.z>1.0) return 1.0;
  float s = 0.0; vec2 d = 0.75/vec2(textureSize(m,0));
  s += texture(m, vec3(q.xy+vec2(-d.x,-d.y), q.z-bias)); s += texture(m, vec3(q.xy+vec2(d.x,-d.y), q.z-bias));
  s += texture(m, vec3(q.xy+vec2(-d.x,d.y), q.z-bias)); s += texture(m, vec3(q.xy+d, q.z-bias));
  return s*0.25;
}
void main(){
  vec3 albedo = uColor;
  if (uUseTex) { vec4 t = texture(uTex, vUv); if (t.a < 0.5) discard; albedo = t.rgb * uColor; }
  vec3 V = normalize(uEye - vW);
  if (uKind == 5) {
    // a flame: blue at the wick, orange, then nearly white, and thin towards its edge
    float h = vUv.y;
    vec3 f = mix(vec3(0.12,0.2,0.7), albedo, smoothstep(0.02, 0.26, h));
    f = mix(f, vec3(1.0,0.86,0.55), smoothstep(0.2, 0.45, h) * (1.0 - smoothstep(0.55, 0.95, h)) * vUv.x);
    float rim = pow(abs(dot(normalize(vN), V)), 1.6);
    o = vec4(f * uGlow, uAlpha * rim * (1.0 - smoothstep(0.7, 1.0, h))); return;
  }
  vec3 N = normalize(vN); if (dot(N,V) < 0.0) N = -N;
  float amp = 0.10, freq = 1.3, mottle = 0.10;
  vec3 q = vO;
  if (uKind == 1) { amp = 0.16; freq = 1.0; mottle = 0.22; }
  if (uKind == 2) { amp = 0.34; freq = 0.5; mottle = 0.12; q = vO * vec3(2.6, 0.45, 2.6); }
  if (uKind == 3) { amp = 0.06; freq = 0.3; mottle = 0.45; q = vec3(vW.x*0.05, vW.y, vW.z*1.1); }
  if (uKind == 7) { amp = 0.03; mottle = 0.025; }
  if (uKind != 6) {
    float n0 = noise(q*freq);
    vec3 g = vec3(noise(q*freq+vec3(0.6,0,0)), noise(q*freq+vec3(0,0.6,0)), noise(q*freq+vec3(0,0,0.6))) - n0;
    N = normalize(N + (g - N*dot(g,N)) * amp * 2.2);
    float m = noise(q*freq*0.11)*0.65 + noise(q*freq*2.7)*0.35;
    albedo *= 1.0 + (m - 0.5) * mottle * 2.0;
    if (uKind == 1) albedo *= 1.0 - 0.3*step(0.83, noise(q*vec3(2.3,0.5,2.3)));
    if (uKind == 3) albedo *= 0.8 + 0.4*noise(vec3(vW.x*0.006, vW.z*0.09, 3.0));
  }
  float wrap = uKind == 2 ? 0.2 : 0.0;
  vec3 toLamp = normalize(uLampPos - vW);
  vec3 toFoot = uFootPos - vW; float d = length(toFoot); toFoot /= d;
  float lamp = max((dot(N,toLamp)+wrap)/(1.0+wrap), 0.0) * shadow(uLampMap, uLamp, 0.0016);
  // (the backdrop is lit evenly by the small lights: a row of them would print each flat on it several times over)
  bool calm = uKind == 7;
  float foot = max((dot(N,toFoot)+wrap)/(1.0+wrap), 0.0) * (calm ? 0.8 : mix(1.0, shadow(uFootMap, uFoot, 0.0012), 0.8)) / (1.0 + (d*d)/(115.0*115.0));
  float sky = calm ? 0.62 : max(dot(N,uSkyDir), 0.0) * shadow(uSkyMap, uSky, 0.003);
  vec3 c = albedo * (uLampCol*lamp + uFootCol*foot + uSkyCol*sky + vec3(0.014,0.016,0.026));
  if (uKind == 6) c = albedo * (uLampCol*0.5 + uFootCol*0.25);
  o = vec4(c, uAlpha);
}`;

const QUAD_VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0,0,1); }`;
const ADD_FS = `#version 300 es
precision highp float; uniform sampler2D uSrc; uniform float uW; out vec4 o;
void main(){ o = vec4(texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0).rgb * uW, 1.0); }`;
const POST_FS = `#version 300 es
precision highp float; uniform sampler2D uSrc; uniform float uExposure, uSeed; uniform vec2 uSize; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec3 c = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0).rgb * uExposure;
  c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14);
  vec2 q = gl_FragCoord.xy/uSize - 0.5; c *= 1.0 - 0.5*smoothstep(0.25, 0.75, length(q));
  c = pow(clamp(c,0.0,1.0), vec3(1.0/2.2));
  c += (h(gl_FragCoord.xy + uSeed) - 0.5) * 0.018;
  o = vec4(c,1.0);
}`;

const lin = (hex: string): V3 => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.pow(v / 255, 2.2)) as V3;
};

export interface Lights {
  /** Flame strength of each footlight, and where each stands. */
  feet: { at: V3; k: number }[];
  lamp: number;
}

export interface Camera {
  eye: V3;
  at: V3;
  fovy: number;
}

const halton = (i: number, b: number): number => {
  let f = 1, r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};

export class Renderer {
  gl: WebGL2RenderingContext;
  private main: WebGLProgram;
  private depth: WebGLProgram;
  private add: WebGLProgram;
  private post: WebGLProgram;
  private locs = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private maps: { fb: WebGLFramebuffer; tex: WebGLTexture }[] = [];
  private mapSize: number;
  private sample: { fb: WebGLFramebuffer; tex: WebGLTexture; rb: WebGLRenderbuffer } | null = null;
  private sum: { fb: WebGLFramebuffer; tex: WebGLTexture } | null = null;
  private w = 0;
  private h = 0;
  private empty: WebGLTexture;

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas, mapSize = 2048) {
    watchGpu(canvas);
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('This computer cannot draw the theatre (no WebGL2).');
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('This computer cannot draw the theatre (no float buffers).');
    this.gl = gl;
    this.mapSize = mapSize;
    this.main = this.program(VS, FS);
    this.depth = this.program(VS, DEPTH_FS);
    this.add = this.program(QUAD_VS, ADD_FS);
    this.post = this.program(QUAD_VS, POST_FS);
    for (let i = 0; i < 3; i++) {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, mapSize, mapSize);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fb = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
      this.maps.push({ fb, tex });
    }
    this.empty = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.empty);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
  }

  private program(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`theatre shader: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`theatre shader: ${gl.getProgramInfoLog(p)}`);
    return p;
  }

  private u(p: WebGLProgram, name: string): WebGLUniformLocation | null {
    let m = this.locs.get(p);
    if (!m) this.locs.set(p, (m = new Map()));
    if (!m.has(name)) m.set(name, this.gl.getUniformLocation(p, name));
    return m.get(name)!;
  }

  mesh(data: Float32Array, dynamic = false, into?: Mesh): Mesh {
    const gl = this.gl;
    if (into) {
      gl.bindBuffer(gl.ARRAY_BUFFER, into.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      into.count = data.length / 8;
      return into;
    }
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    for (const [loc, n, off] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 32, off);
    }
    gl.bindVertexArray(null);
    return { vao, buffer, count: data.length / 8 };
  }

  texture(src: TexImageSource): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private target(w: number, h: number, withDepth: boolean): { fb: WebGLFramebuffer; tex: WebGLTexture; rb: WebGLRenderbuffer } {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const rb = gl.createRenderbuffer()!;
    if (withDepth) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    return { fb, tex, rb };
  }

  private draw(p: WebGLProgram, items: Item[], shadows: boolean): void {
    const gl = this.gl;
    for (const it of items) {
      if (!it.mesh.count || (shadows && (it.noShadow || it.additive))) continue;
      gl.uniformMatrix4fv(this.u(p, 'uModel'), false, it.model ?? identity());
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, it.tex ?? this.empty);
      gl.uniform1i(this.u(p, 'uUseTex'), it.tex ? 1 : 0);
      if (!shadows) {
        gl.uniform3fv(this.u(p, 'uColor'), lin(it.color ?? '#ffffff'));
        gl.uniform1i(this.u(p, 'uKind'), it.kind ?? 0);
        gl.uniform1f(this.u(p, 'uAlpha'), it.alpha ?? 1);
        gl.uniform1f(this.u(p, 'uGlow'), it.glow ?? 1);
        if (it.additive) (gl.blendFunc(gl.SRC_ALPHA, gl.ONE), gl.depthMask(false));
      }
      gl.bindVertexArray(it.mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, it.mesh.count);
      if (!shadows && it.additive) (gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA), gl.depthMask(true));
    }
  }

  /** One picture: `samples` times the whole theatre, averaged. */
  render(items: Item[], cam: Camera, lights: Lights, samples: number, seed: number): void {
    const gl = this.gl;
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      this.sample = this.target(w, h, true);
      this.sum = this.target(w, h, false);
    }
    const sample = this.sample!, sum = this.sum!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, sum.fb);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const view = lookAt(cam.eye, cam.at);
    for (let s = 0; s < samples; s++) {
      const a = halton(s + 1, 2), b = halton(s + 1, 3), c = halton(s + 1, 5), d = halton(s + 1, 7);
      // the lamp is as big as its shade; the footlights are taken one after the other
      const lampPos: V3 = [-250 + (a - 0.5) * 130, 520 + (c - 0.5) * 60, 400 + (b - 0.5) * 130];
      const foot = lights.feet[Math.round(halton(s + 1, 11) * (lights.feet.length - 1))];
      // (the row is one long soft source: any point along it, as strong as the stub nearest to it)
      const along = halton(s + 1, 11);
      const first = lights.feet[0].at, last = lights.feet[lights.feet.length - 1].at;
      const footPos: V3 = [first[0] + (last[0] - first[0]) * along + (c - 0.5) * 14, foot.at[1] + (d - 0.5) * 10, foot.at[2] + (a - 0.5) * 8];
      const r = Math.sqrt(a), phi = b * Math.PI * 2;
      // (the room's soft light: from above and the front, cosine weighted round that axis)
      const axis = unit([0.15, 0.75, 0.65]);
      const t1 = unit(cross(axis, [1, 0, 0])), t2 = cross(axis, t1);
      const lz = Math.sqrt(Math.max(0, 1 - a));
      const skyDir = unit([0, 1, 2].map((i) => axis[i] * lz + t1[i] * r * Math.cos(phi) + t2[i] * r * Math.sin(phi)) as V3);
      const center: V3 = [0, 80, -70];
      const mats = [
        mul(perspective(0.82, 1, 250, 1300), lookAt(lampPos, [0, 40, -60])),
        mul(perspective(2.2, 1, 6, 700), lookAt(footPos, [footPos[0] * 0.4, 105, -100])),
        mul(perspective(0.52, 1, 800, 2200), lookAt([center[0] + skyDir[0] * 1450, center[1] + skyDir[1] * 1450, center[2] + skyDir[2] * 1450], center, Math.abs(skyDir[1]) > 0.98 ? [0, 0, -1] : [0, 1, 0])),
      ];
      gl.useProgram(this.depth);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 2);
      gl.viewport(0, 0, this.mapSize, this.mapSize);
      for (let i = 0; i < 3; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.maps[i].fb);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(this.u(this.depth, 'uView'), false, mats[i]);
        this.draw(this.depth, items, true);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);

      gl.bindFramebuffer(gl.FRAMEBUFFER, sample.fb);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0.006, 0.005, 0.008, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.main);
      const proj = perspective(cam.fovy, w / h, 50, 3000, ((halton(s + 1, 2) - 0.5) * 2) / w, ((halton(s + 1, 3) - 0.5) * 2) / h);
      gl.uniformMatrix4fv(this.u(this.main, 'uView'), false, mul(proj, view));
      gl.uniform3fv(this.u(this.main, 'uEye'), cam.eye);
      const names = ['uLamp', 'uFoot', 'uSky'];
      for (let i = 0; i < 3; i++) {
        gl.uniformMatrix4fv(this.u(this.main, names[i]), false, mats[i]);
        gl.activeTexture(gl.TEXTURE1 + i);
        gl.bindTexture(gl.TEXTURE_2D, this.maps[i].tex);
        gl.uniform1i(this.u(this.main, `${names[i]}Map`), 1 + i);
      }
      gl.uniform1i(this.u(this.main, 'uTex'), 0);
      gl.uniform3fv(this.u(this.main, 'uLampPos'), lampPos);
      gl.uniform3fv(this.u(this.main, 'uFootPos'), footPos);
      gl.uniform3fv(this.u(this.main, 'uSkyDir'), skyDir);
      const L = lights.lamp;
      gl.uniform3fv(this.u(this.main, 'uLampCol'), [1.35 * L, 1.12 * L, 0.86 * L]);
      // (averaged over the samples this is the sum of the whole row)
      const Fc = 2.1 * foot.k;
      gl.uniform3fv(this.u(this.main, 'uFootCol'), [1.25 * Fc, 0.66 * Fc, 0.25 * Fc]);
      gl.uniform3fv(this.u(this.main, 'uSkyCol'), [0.3 + 0.12 * L, 0.34 + 0.12 * L, 0.5 + 0.1 * L]);
      this.draw(this.main, items, false);

      gl.bindFramebuffer(gl.FRAMEBUFFER, sum.fb);
      gl.disable(gl.DEPTH_TEST);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.add);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sample.tex);
      gl.uniform1i(this.u(this.add, 'uSrc'), 0);
      gl.uniform1f(this.u(this.add, 'uW'), 1 / samples);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND);
    gl.useProgram(this.post);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sum.tex);
    gl.uniform1i(this.u(this.post, 'uSrc'), 0);
    gl.uniform1f(this.u(this.post, 'uExposure'), 1.0);
    gl.uniform1f(this.u(this.post, 'uSeed'), seed);
    gl.uniform2f(this.u(this.post, 'uSize'), w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    releaseGpu(this.gl.canvas);
  }
}
