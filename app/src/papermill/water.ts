/** EXPERIMENT (paper mill): the water over the tub: a small wave field and a shader that looks through it. */

export class Ripples {
  private a: Float32Array;
  private b: Float32Array;
  constructor(readonly w: number, readonly h: number) {
    this.a = new Float32Array(w * h);
    this.b = new Float32Array(w * h);
  }

  /** A push at (x, y), both 0..1 of the tub. */
  poke(x: number, y: number, strength: number, r = 2): void {
    const cx = Math.round(x * this.w), cy = Math.round(y * this.h);
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        const px = cx + i, py = cy + j;
        if (px > 0 && py > 0 && px < this.w - 1 && py < this.h - 1) this.a[py * this.w + px] += strength * Math.max(0, 1 - Math.hypot(i, j) / (r + 1));
      }
  }

  step(): void {
    const { a, b, w, h } = this;
    for (let y = 1; y < h - 1; y++)
      for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) b[i] = ((a[i - 1] + a[i + 1] + a[i - w] + a[i + w]) / 2 - b[i]) * 0.965;
    this.a = b;
    this.b = a;
  }

  /** As bytes round 128. */
  bytes(out: Uint8Array): Uint8Array {
    for (let i = 0; i < this.a.length; i++) out[i] = Math.max(0, Math.min(255, 128 + this.a[i] * 90));
    return out;
  }
}

const VS = `#version 300 es
out vec2 uv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D u_under, u_h;
uniform vec2 u_texel;
uniform float u_time;
float H(vec2 p) { return texture(u_h, p).r - 0.502; }
float swell(vec2 p) {
  return 0.010 * sin(p.x * 17.0 + u_time * 2.1 + sin(p.y * 9.0 + u_time)) + 0.008 * sin(p.y * 23.0 - u_time * 1.7 + p.x * 7.0);
}
void main() {
  vec2 ex = vec2(u_texel.x, 0.0), ey = vec2(0.0, u_texel.y);
  vec2 g = vec2(H(uv + ex) - H(uv - ex), H(uv + ey) - H(uv - ey));
  g += vec2(swell(uv + ex) - swell(uv - ex), swell(uv + ey) - swell(uv - ey));
  float lap = H(uv + ex) + H(uv - ex) + H(uv + ey) + H(uv - ey) - 4.0 * H(uv);
  vec3 c = texture(u_under, uv + g * 0.10).rgb;
  c *= vec3(0.93, 0.965, 0.965);
  c *= 1.0 + clamp(-lap * 1.6, -0.09, 0.16) + dot(g, vec2(-0.7, -1.0)) * 0.55;
  // the window of the room lies in the water: two panes, bent by every ripple
  vec2 r = uv + g * 1.5;
  vec2 q = vec2(r.x + r.y * 0.28, r.y);
  float pane = smoothstep(0.06, 0.09, q.x) * (1.0 - smoothstep(0.22, 0.245, q.x)) + smoothstep(0.265, 0.29, q.x) * (1.0 - smoothstep(0.39, 0.42, q.x));
  pane *= smoothstep(0.04, 0.09, q.y) * (1.0 - smoothstep(0.30, 0.37, q.y));
  c = mix(c, vec3(0.86, 0.91, 0.97), pane * 0.17);
  // small hard glints on the steep flanks
  c += vec3(pow(max(0.0, dot(g, vec2(-0.6, -0.8)) * 5.0), 3.0)) * 0.55;
  // the wall's shade on the water
  float edge = min(min(uv.x * 1.4, uv.y), min((1.0 - uv.x) * 1.4, 1.0 - uv.y));
  c *= 0.80 + 0.20 * smoothstep(0.0, 0.10, edge + max(0.0, uv.x + uv.y - 1.2) * 0.3);
  o = vec4(c, 1.0);
}`;

export class Water {
  readonly canvas = document.createElement('canvas');
  private gl: WebGL2RenderingContext;
  private tex: WebGLTexture[] = [];
  private prog: WebGLProgram;
  private heights: Uint8Array;
  constructor(w: number, h: number, readonly ripples: Ripples) {
    this.canvas.width = w;
    this.canvas.height = h;
    const gl = this.canvas.getContext('webgl2', { preserveDrawingBuffer: true })!;
    this.gl = gl;
    this.prog = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(this.prog, s);
    }
    gl.linkProgram(this.prog);
    for (let i = 0; i < 2; i++) {
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
      this.tex.push(t);
    }
    this.heights = new Uint8Array(ripples.w * ripples.h);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  }

  draw(under: HTMLCanvasElement, time: number): HTMLCanvasElement {
    const gl = this.gl, r = this.ripples;
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, under);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[1]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, r.w, r.h, 0, gl.RED, gl.UNSIGNED_BYTE, r.bytes(this.heights));
    const u = (n: string) => gl.getUniformLocation(this.prog, n);
    gl.uniform1i(u('u_under'), 0);
    gl.uniform1i(u('u_h'), 1);
    gl.uniform2f(u('u_texel'), 1 / r.w, 1 / r.h);
    gl.uniform1f(u('u_time'), time);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }
}
