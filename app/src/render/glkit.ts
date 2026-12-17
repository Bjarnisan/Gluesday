/**
 * Minimal WebGL2 helpers shared by all render passes (renderer, glue/tape passes, viewport).
 * Keep this small and dependency-free.
 */

export class GLKit {
  readonly gl: WebGL2RenderingContext;
  private programs = new Map<string, Program>();
  readonly quadVao: WebGLVertexArrayObject;
  readonly floatLinear: boolean;
  readonly colorBufferFloat: boolean;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.colorBufferFloat = !!gl.getExtension('EXT_color_buffer_float');
    this.floatLinear = !!gl.getExtension('OES_texture_float_linear');
    gl.getExtension('EXT_color_buffer_half_float');
    // Unit quad (0,0)-(1,1) as two triangles, attribute location 0.
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.quadVao = vao;
  }

  /** Compile (and cache by name) a program. Vertex shaders get `in vec2 a_unit;` at location 0. */
  program(name: string, vs: string, fs: string): Program {
    let p = this.programs.get(name);
    if (p && p.vs === vs && p.fs === fs) return p;
    if (p) p.dispose();
    p = new Program(this.gl, name, vs, fs);
    this.programs.set(name, p);
    return p;
  }

  drawQuad(): void {
    const gl = this.gl;
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }

  texture(opts: {
    width: number;
    height: number;
    internalFormat?: number;
    format?: number;
    type?: number;
    data?: ArrayBufferView | null;
    source?: TexImageSource;
    filter?: number;
    wrap?: number;
    mipmap?: boolean;
  }): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const internalFormat = opts.internalFormat ?? gl.RGBA8;
    const format = opts.format ?? gl.RGBA;
    const type = opts.type ?? gl.UNSIGNED_BYTE;
    if (opts.source) {
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, format, type, opts.source);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, opts.width, opts.height, 0, format, type, opts.data ?? null);
    }
    const filter = opts.filter ?? gl.LINEAR;
    const minFilter = opts.mipmap ? gl.LINEAR_MIPMAP_LINEAR : filter;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    const wrap = opts.wrap ?? gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (opts.mipmap) gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return t;
  }

  /** RGBA float32 data -> RGBA16F texture (linear filterable in WebGL2). */
  floatTexture(width: number, height: number, data: Float32Array | null, filter?: number): WebGLTexture {
    const gl = this.gl;
    return this.texture({ width, height, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, data, filter: filter ?? gl.LINEAR });
  }

  /** Render target with one or more colour attachments. */
  target(width: number, height: number, attachments: { internalFormat: number; format: number; type: number; filter?: number }[]): RenderTarget {
    const gl = this.gl;
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const textures: WebGLTexture[] = [];
    attachments.forEach((a, i) => {
      const t = this.texture({ width, height, internalFormat: a.internalFormat, format: a.format, type: a.type, filter: a.filter });
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      textures.push(t);
    });
    gl.drawBuffers(attachments.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`framebuffer incomplete: 0x${status.toString(16)}`);
    return new RenderTarget(gl, fbo, textures, width, height);
  }
}

export class RenderTarget {
  constructor(
    readonly gl: WebGL2RenderingContext,
    readonly fbo: WebGLFramebuffer,
    readonly textures: WebGLTexture[],
    readonly width: number,
    readonly height: number,
  ) {}
  bind(): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.width, this.height);
  }
  /** Bind with only a subset of colour attachments enabled for drawing (others gl.NONE). */
  bindDrawBuffers(enabled: boolean[]): void {
    this.bind();
    const gl = this.gl;
    gl.drawBuffers(this.textures.map((_, i) => (enabled[i] ? gl.COLOR_ATTACHMENT0 + i : gl.NONE)));
  }
  dispose(): void {
    const gl = this.gl;
    gl.deleteFramebuffer(this.fbo);
    this.textures.forEach((t) => gl.deleteTexture(t));
  }
}

export class Program {
  readonly program: WebGLProgram;
  private uniforms = new Map<string, WebGLUniformLocation | null>();
  private nextUnit = 0;

  constructor(
    readonly gl: WebGL2RenderingContext,
    readonly name: string,
    readonly vs: string,
    readonly fs: string,
  ) {
    const v = compile(gl, gl.VERTEX_SHADER, vs, name);
    const f = compile(gl, gl.FRAGMENT_SHADER, fs, name);
    const p = gl.createProgram()!;
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.bindAttribLocation(p, 0, 'a_unit');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`link ${name}: ${gl.getProgramInfoLog(p)}`);
    }
    gl.deleteShader(v);
    gl.deleteShader(f);
    this.program = p;
  }

  use(): this {
    this.gl.useProgram(this.program);
    this.nextUnit = 0;
    return this;
  }

  loc(name: string): WebGLUniformLocation | null {
    if (!this.uniforms.has(name)) this.uniforms.set(name, this.gl.getUniformLocation(this.program, name));
    return this.uniforms.get(name)!;
  }

  f(name: string, ...v: number[]): this {
    const l = this.loc(name);
    if (!l) return this;
    const gl = this.gl;
    if (v.length === 1) gl.uniform1f(l, v[0]);
    else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
    else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
    else gl.uniform4f(l, v[0], v[1], v[2], v[3]);
    return this;
  }
  i(name: string, v: number): this {
    const l = this.loc(name);
    if (l) this.gl.uniform1i(l, v);
    return this;
  }
  fv(name: string, v: Float32Array | number[]): this {
    const l = this.loc(name);
    if (l) this.gl.uniform1fv(l, v);
    return this;
  }
  mat3(name: string, m: Float32Array | number[]): this {
    const l = this.loc(name);
    if (l) this.gl.uniformMatrix3fv(l, false, m);
    return this;
  }
  /** Bind a texture to the next free unit and set the sampler uniform. */
  tex(name: string, t: WebGLTexture | null): this {
    const gl = this.gl;
    const unit = this.nextUnit++;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    const l = this.loc(name);
    if (l) gl.uniform1i(l, unit);
    return this;
  }

  dispose(): void {
    this.gl.deleteProgram(this.program);
  }
}

function compile(gl: WebGL2RenderingContext, type: number, src: string, name: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s) ?? '';
    const lines = src.split('\n').map((l, i) => `${String(i + 1).padStart(4)}: ${l}`).join('\n');
    throw new Error(`compile ${name} (${type === gl.VERTEX_SHADER ? 'vs' : 'fs'}): ${log}\n${lines}`);
  }
  return s;
}

// ---------------------------------------------------------------------------
// 2D affine matrices (column-major 3x3 for GLSL mat3), mapping (x,y,1).
// ---------------------------------------------------------------------------
export type Mat3 = Float32Array;

export function mat3Identity(): Mat3 {
  return new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
}
/** a * b (apply b first, then a). */
export function mat3Mul(a: Mat3, b: Mat3): Mat3 {
  const o = new Float32Array(9);
  for (let c = 0; c < 3; c++)
    for (let r = 0; r < 3; r++) o[c * 3 + r] = a[0 * 3 + r] * b[c * 3 + 0] + a[1 * 3 + r] * b[c * 3 + 1] + a[2 * 3 + r] * b[c * 3 + 2];
  return o;
}
export function mat3Translate(x: number, y: number): Mat3 {
  return new Float32Array([1, 0, 0, 0, 1, 0, x, y, 1]);
}
export function mat3Scale(sx: number, sy: number): Mat3 {
  return new Float32Array([sx, 0, 0, 0, sy, 0, 0, 0, 1]);
}
/** Clockwise in screen space (y down) for positive angles. */
export function mat3Rotate(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float32Array([c, s, 0, -s, c, 0, 0, 0, 1]);
}
export function mat3Invert(m: Mat3): Mat3 {
  const [a, b, , c, d, , e, f] = m;
  const det = a * d - b * c;
  const id = 1 / det;
  return new Float32Array([d * id, -b * id, 0, -c * id, a * id, 0, (c * f - d * e) * id, (b * e - a * f) * id, 1]);
}
export function mat3Apply(m: Mat3, x: number, y: number): [number, number] {
  return [m[0] * x + m[3] * y + m[6], m[1] * x + m[4] * y + m[7]];
}
