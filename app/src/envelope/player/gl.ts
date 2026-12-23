/** The envelope page's own very small WebGL2 renderer: every thing on the table is a lit grid of paper with a shadow map. */
export type V3 = [number, number, number];

export interface Vert {
  p: V3;
  u: number;
  v: number;
  /** Distance (mm) to a torn edge, and the width of the pale core there. Far from any tear: 999, 0. */
  d?: number;
  g?: number;
}

export interface Mesh {
  data: Float32Array;
  index: Uint32Array;
}

const STRIDE = 10;

/** A grid of (nx+1) x (ny+1) points with normals from its own shape. u runs with i, v with j. */
export function grid(nx: number, ny: number, f: (i: number, j: number) => Vert): Mesh {
  const w = nx + 1, h = ny + 1;
  const data = new Float32Array(w * h * STRIDE);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const v = f(i, j);
      data.set([v.p[0], v.p[1], v.p[2], 0, 0, 1, v.u, v.v, v.d ?? 999, v.g ?? 0], (j * w + i) * STRIDE);
    }
  }
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const a = (j * w + Math.max(0, i - 1)) * STRIDE, b = (j * w + Math.min(nx, i + 1)) * STRIDE;
      const c = (Math.max(0, j - 1) * w + i) * STRIDE, d = (Math.min(ny, j + 1) * w + i) * STRIDE;
      const ax = data[b] - data[a], ay = data[b + 1] - data[a + 1], az = data[b + 2] - data[a + 2];
      const bx = data[d] - data[c], by = data[d + 1] - data[c + 1], bz = data[d + 2] - data[c + 2];
      const nxv = ay * bz - az * by, nyv = az * bx - ax * bz, nzv = ax * by - ay * bx;
      const l = Math.hypot(nxv, nyv, nzv) || 1;
      data.set([nxv / l, nyv / l, nzv / l], (j * w + i) * STRIDE + 3);
    }
  }
  const index = new Uint32Array(nx * ny * 6);
  let k = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * w + i;
      index.set([a, a + 1, a + w + 1, a, a + w + 1, a + w], k);
      k += 6;
    }
  }
  return { data, index };
}

export interface Draw {
  mesh: Mesh;
  front: WebGLTexture;
  /** Seen from behind; absent = front. */
  back?: WebGLTexture;
  /** Gloss (red channel) in texture space: tape, foil. */
  gloss?: WebGLTexture;
  /** Size of the sheet in mm, for the fibre grain. */
  mm: [number, number];
  shine?: number;
  grain?: number;
  flat?: boolean;
}

const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 uv; layout(location=3) in vec2 e;
uniform mat4 vp, lvp;
out vec3 P, N; out vec2 U, E; out vec4 L;
void main(){ P=p; N=n; U=uv; E=e; L=lvp*vec4(p,1.); gl_Position=vp*vec4(p,1.); }`;

const FS = `#version 300 es
precision highp float;
in vec3 P, N; in vec2 U, E; in vec4 L;
uniform sampler2D tf, tb, tg, noise; uniform highp sampler2DShadow sm;
uniform vec2 mm; uniform vec3 eye; uniform float shine, grain, flatK;
out vec4 o;
const vec3 S = normalize(vec3(-.48,.52,.70));
void main(){
  vec2 q = U*mm;
  float fine = texture(noise, q/37.).r, coarse = texture(noise, q/11.).g;
  bool core = false;
  if (E.x < 900.) {
    // ragged outline and the pale fibrous core between the two skins
    float nz = texture(noise, vec2(q.x/9.,q.y/23.)).b;
    if (E.x < (nz-.5)*.9) discard;
    float nz2 = texture(noise, vec2(q.x/5.,q.y/13.)).r;
    core = E.x < E.y + (nz2-.5)*.55;
  }
  vec4 c = gl_FrontFacing ? texture(tf,U) : texture(tb,U);
  if (c.a < .5 || texture(tf,U).a < .5) discard;
  c.rgb /= c.a; // (beyond a wavy edge the picture is empty: nothing dark from there)
  vec3 n = normalize(gl_FrontFacing ? N : -N);
  float hx = texture(noise,(q+vec2(.25,0))/19.).a - texture(noise,(q-vec2(.25,0))/19.).a;
  float hy = texture(noise,(q+vec2(0,.25))/19.).a - texture(noise,(q-vec2(0,.25))/19.).a;
  n = normalize(n - vec3(hx,hy,0)*grain*1.6);
  vec3 alb = c.rgb * (1. + ((fine-.5)*.11 + (coarse-.5)*.06)*grain);
  if (core) {
    float f = texture(noise, q/6.).b;
    alb = mix(vec3(.93,.915,.875), alb, .10) * (.90 + f*.17);
  }
  vec3 lp = L.xyz/L.w*.5+.5;
  float sh = 0.;
  for (int x=-2;x<=2;x++) for (int y=-2;y<=2;y++) sh += texture(sm, vec3(lp.xy+vec2(x,y)*.00065, lp.z-.0012));
  sh /= 25.;
  float nd = max(0., dot(n,S));
  vec3 amb = mix(vec3(.50,.47,.45), vec3(.56,.56,.59), n.z*.5+.5);
  vec3 col = alb*(amb + vec3(.70,.66,.58)*nd*sh);
  float g = texture(tg, U).r;
  if (shine > 0. || g > .02) {
    vec3 h = normalize(S + normalize(eye-P));
    vec2 du = vec2(.35)/mm;
    vec2 wr = g > .02 ? vec2(texture(tg,U+vec2(du.x,0)).r - texture(tg,U-vec2(du.x,0)).r, texture(tg,U+vec2(0,du.y)).r - texture(tg,U-vec2(0,du.y)).r) : vec2(0);
    vec3 nn = normalize(n + vec3(texture(noise,q/8.).g-.5, texture(noise,q/8.).b-.5, 0.)*g*.5 - vec3(wr*.7, 0.));
    col += vec3(1.,.97,.9)*(shine*pow(max(0.,dot(n,h)),28.) + g*(pow(max(0.,dot(nn,h)),40.)*.55+.035))*sh;
  }
  if (flatK > 0.) col = alb;
  o = vec4(col, 1.);
}`;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function lookAt(eye: V3, at: V3): number[] {
  const z = norm(sub(eye, at)), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
}
function mul(a: number[], b: number[]): number[] {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private shadowProg: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private ibo: WebGLBuffer;
  private depth: WebGLTexture;
  private fbo: WebGLFramebuffer;
  private noise: WebGLTexture;
  private black: WebGLTexture;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private vp: number[] = [];
  eye: V3 = [0, 0, 1];
  private at: V3 = [0, 0, 0];
  private fov = 0.5;

  constructor(readonly canvas: HTMLCanvasElement, noise: HTMLCanvasElement, private shadowSize = 2048) {
    const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This card needs WebGL2.');
    this.gl = gl;
    this.prog = this.program(VS, FS);
    this.shadowProg = this.program(VS, `#version 300 es\nprecision highp float; in vec3 P,N; in vec2 U,E; in vec4 L; uniform sampler2D tf; out vec4 o; void main(){ if(texture(tf,U).a<.5) discard; if(E.x<900. && E.x<0.) discard; o=vec4(1.); }`);
    for (const k of ['tf', 'tb', 'tg', 'noise', 'sm', 'mm', 'eye', 'shine', 'grain', 'flatK']) this.loc[k] = gl.getUniformLocation(this.prog, k);
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    this.ibo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    [[0, 3, 0], [1, 3, 3], [2, 2, 6], [3, 2, 8]].forEach(([i, n, at]) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, at * 4);
    });
    this.depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, shadowSize, shadowSize);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.noise = this.texture(noise, true);
    const b = document.createElement('canvas');
    b.width = b.height = 1;
    b.getContext('2d')!.fillRect(0, 0, 1, 1);
    this.black = this.texture(b);
  }

  private program(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(t)!;
      gl.shaderSource(sh, s);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    return p;
  }

  texture(src: HTMLCanvasElement | HTMLImageElement, repeat = false): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }

  camera(at: V3, halfHeight: number): void {
    const w = this.canvas.width, h = this.canvas.height;
    this.fov = 0.46;
    const D = halfHeight / Math.tan(this.fov / 2);
    const tilt = 0.3;
    this.at = at;
    this.eye = [at[0], at[1] - D * Math.sin(tilt), D * Math.cos(tilt)];
    const f = 1 / Math.tan(this.fov / 2), near = 20, far = 3000;
    const proj = [f / (w / h), 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
    this.vp = mul(proj, lookAt(this.eye, at));
  }

  /** World point under a screen point (pixels of the canvas), on the plane z. */
  pick(px: number, py: number, z: number): V3 {
    const w = this.canvas.width, h = this.canvas.height;
    const t = Math.tan(this.fov / 2);
    const sx = ((px / w) * 2 - 1) * t * (w / h), sy = (1 - (py / h) * 2) * t;
    const zc = norm(sub(this.eye, this.at)), xc = norm(cross([0, 1, 0], zc)), yc = cross(zc, xc);
    const d: V3 = [xc[0] * sx + yc[0] * sy - zc[0], xc[1] * sx + yc[1] * sy - zc[1], xc[2] * sx + yc[2] * sy - zc[2]];
    const k = (z - this.eye[2]) / d[2];
    return [this.eye[0] + d[0] * k, this.eye[1] + d[1] * k, z];
  }

  project(p: V3): [number, number] {
    const m = this.vp;
    const c = (r: number) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
    const w = c(3);
    return [((c(0) / w) * 0.5 + 0.5) * this.canvas.width, (0.5 - (c(1) / w) * 0.5) * this.canvas.height];
  }

  render(draws: readonly Draw[]): void {
    const gl = this.gl;
    const L = norm([-0.48, 0.52, 0.7]);
    const c: V3 = [this.at[0], this.at[1], 0];
    const lv = lookAt([c[0] + L[0] * 700, c[1] + L[1] * 700, L[2] * 700], c);
    const R = 260;
    const lvp = mul([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -2 / 700, 0, 0, 0, -1.9, 1], lv);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.DEPTH_TEST);
    const one = (d: Draw) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, d.mesh.data, gl.STREAM_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.mesh.index, gl.STREAM_DRAW);
      gl.drawElements(gl.TRIANGLES, d.mesh.index.length, gl.UNSIGNED_INT, 0);
    };
    // shadow pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shadowProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.shadowProg, 'vp'), false, lvp);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.shadowProg, 'lvp'), false, lvp);
    gl.activeTexture(gl.TEXTURE0);
    for (const d of draws) {
      if (d.flat) continue;
      gl.bindTexture(gl.TEXTURE_2D, d.front);
      one(d);
    }
    // view pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.2, 0.14, 0.1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.prog, 'vp'), false, this.vp);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.prog, 'lvp'), false, lvp);
    gl.uniform3fv(this.loc.eye, this.eye);
    ['tf', 'tb', 'tg', 'noise', 'sm'].forEach((k, i) => gl.uniform1i(this.loc[k], i));
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    for (const d of draws) {
      [d.front, d.back ?? d.front, d.gloss ?? this.black].forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
      });
      gl.uniform2f(this.loc.mm, d.mm[0], d.mm[1]);
      gl.uniform1f(this.loc.shine, d.shine ?? 0);
      gl.uniform1f(this.loc.grain, d.grain ?? 1);
      gl.uniform1f(this.loc.flatK, d.flat ? 1 : 0);
      one(d);
    }
  }
}
