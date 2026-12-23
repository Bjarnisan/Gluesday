/**
 * Lights the four maps of layers.ts as a table top seen from straight above: one lamp (a soft key light from the side,
 * shadows marched through the height map), a room around it, gold that mirrors a bright window, wet paper that shines.
 * Three passes on WebGL2: the height in px into a float target, the lamp's shadow, then the picture (with the shadow
 * softened between places of about the same height). Runs in software WebGL too.
 */
import type { Channel, Layers } from './layers';

export interface Light {
  /** Direction the lamp shines from, degrees, 0 = from the right, 90 = from the top of the frame. */
  azimuth: number;
  /** Degrees above the table. */
  elevation: number;
  /** Linear colour times strength. */
  key: [number, number, number];
  ambient: [number, number, number];
  /** Multiplies everything before the tone curve. */
  exposure?: number;
  /** Lamp size: wider, softer shadows. 0.02 .. 0.2. */
  softness?: number;
  /** Steps of the shadow march (default 28): more for thin floating things, which a coarse march steps over. */
  steps?: number;
}

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const HEIGHT_FS = `#version 300 es
precision highp float;
uniform sampler2D uHgt, uDet; uniform vec2 uRes; uniform float uHmax, uDetAmp;
out vec4 o;
void main(){
  vec2 uv = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes;
  vec2 tb = texture(uHgt, uv).rg;
  float h = tb.r * uHmax + (texture(uDet, uv).r - 0.5) * 2.0 * uDetAmp;
  o = vec4(h, tb.g * uHmax, 0.0, 1.0);
}`;

const SHADOW_FS = `#version 300 es
precision highp float;
uniform sampler2D uH;
uniform vec2 uRes;
uniform vec3 uL; uniform float uSoft, uMaxH; uniform int uSteps;
out vec4 o;
vec2 TB(vec2 p){ return texture(uH, vec2(p.x, uRes.y - p.y) / uRes).rg; }
void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float h0 = TB(p).x;
  // march toward the lamp over the height field, in even steps (no jitter: jitter shows as dots)
  vec2 dir = normalize(uL.xy); float rise = uL.z / max(length(uL.xy), 1e-3);
  float reach = (uMaxH - h0) / max(rise, 0.05);
  float sh = 1.0;
  if (reach > 0.5) {
    float st = max(reach / float(uSteps), 0.6);
    for (int k = 1; k <= 96; k++) {
      if (k > uSteps) break;
      float s = float(k) * st;
      float lo = h0 + 0.35 + (s - st) * rise, hi = h0 + 0.35 + s * rise;
      vec2 tb = TB(p + dir * s);
      float pen = uSoft * s + 0.35;
      // a solid thing shades the ray where it reaches above it; a floating thing (a leaf, a falling card) only
      // where the ray's height over this whole step overlaps it, so a thin leaf cannot be stepped over
      float floating = step(0.5, tb.y);
      float top = clamp((tb.x - mix(hi, lo, floating)) / pen, 0.0, 1.0);
      float bottom = mix(1.0, clamp((hi - tb.y) / pen + 1.0, 0.0, 1.0), floating);
      sh = min(sh, 1.0 - top * bottom);
      if (s > reach) break;
    }
  }
  o = vec4(sh * sh * (3.0 - 2.0 * sh), 0.0, 0.0, 1.0);
}`;

const SHADE_FS = `#version 300 es
precision highp float;
uniform sampler2D uH, uAlb, uMat, uS;
uniform vec2 uRes;
uniform vec3 uL; uniform vec3 uKey, uAmb; uniform float uExp, uAoCap;
out vec4 o;
float H(vec2 p){ return texture(uH, vec2(p.x, uRes.y - p.y) / uRes).r; }
vec2 TB(vec2 p){ return texture(uH, vec2(p.x, uRes.y - p.y) / uRes).rg; }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 uv = p / uRes;
  float h0 = H(p);
  // normal from a 3x3 Sobel: the height is 8 bit, a wider stencil hides its steps
  float a = H(p+vec2(-1,-1)), b = H(p+vec2(0,-1)), c = H(p+vec2(1,-1));
  float d = H(p+vec2(-1,0)), f = H(p+vec2(1,0));
  float g = H(p+vec2(-1,1)), hh = H(p+vec2(0,1)), i = H(p+vec2(1,1));
  float dx = ((c + 2.0*f + i) - (a + 2.0*d + g)) / 8.0;
  float dy = ((g + 2.0*hh + i) - (a + 2.0*b + c)) / 8.0;
  vec3 n = normalize(vec3(-dx, -dy, 1.0));
  // the lamp's shadow, worked out in its own pass, softened here only between places of about the same height
  float sh = 0.0, wsum = 0.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 q = p + vec2(float(x), float(y)) * 1.5;
      float w = exp(-abs(H(q) - h0) / 1.5) * (x == 0 && y == 0 ? 2.0 : 1.0);
      sh += texture(uS, vec2(q.x, uRes.y - q.y) / uRes).r * w;
      wsum += w;
    }
  sh /= wsum;
  // ambient occlusion: how much higher the surroundings are
  float occ = 0.0;
  for (int k = 0; k < 8; k++) {
    float ang = float(k) * 0.785398 + 0.39;
    vec2 off = vec2(cos(ang), sin(ang));
    vec2 n1 = TB(p + off * 5.0), n2 = TB(p + off * 14.0);
    // what floats well above does not crowd this place
    float w1 = n1.y > h0 + 2.0 ? 0.25 : 1.0, w2 = n2.y > h0 + 2.0 ? 0.25 : 1.0;
    occ += clamp(min(n1.x - h0, uAoCap) / 5.0, 0.0, 1.0) * 0.6 * w1 + clamp(min(n2.x - h0, uAoCap) / 14.0, 0.0, 1.0) * 0.4 * w2;
  }
  float ao = clamp(1.0 - occ / 8.0 * 1.4, 0.25, 1.0);
  vec3 alb = lin(texture(uAlb, uv).rgb);
  float m = texture(uMat, uv).r;
  float metal = smoothstep(0.75, 0.95, m);
  float gloss = smoothstep(0.2, 0.55, m) * (1.0 - metal);
  vec3 L = normalize(uL);
  float ndl = dot(n, L);
  float wrap = max((ndl + 0.15) / 1.15, 0.0);
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 Hv = normalize(L + V);
  float ndh = max(dot(n, Hv), 0.0);
  // paper and other matte stuff
  vec3 diffuse = alb * (uAmb * ao * (0.55 + 0.45 * n.z) + uKey * wrap * sh);
  vec3 col = diffuse + uKey * gloss * 0.6 * pow(ndh, 90.0) * sh + uAmb * gloss * 0.04;
  // gold: a mirror of the room, a bright window toward the lamp, and the lamp itself
  vec3 r = reflect(-V, n);
  vec3 win = normalize(vec3(L.xy * 0.55, 1.0));
  float env = 0.18 + 0.55 * smoothstep(0.86, 0.995, dot(r, win)) + 0.25 * smoothstep(0.6, 1.0, r.z);
  vec3 metalCol = alb * (uAmb * env * 2.2 * ao + uKey * (0.12 * wrap + 2.6 * pow(ndh, 40.0)) * sh);
  col = mix(col, metalCol, metal);
  // a film-like tone curve (whites roll off, gold highlights stay gold), and a little vignette
  col = 1.0 - exp(-col * uExp);
  vec2 q = uv - 0.5;
  col *= 1.0 - 0.28 * dot(q, q) * 2.0;
  o = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}`;

export class Relief {
  readonly canvas: OffscreenCanvas;
  private gl: WebGL2RenderingContext;
  private hProg: WebGLProgram;
  private sProg: WebGLProgram;
  private shProg: WebGLProgram;
  private shTex: WebGLTexture;
  private shFbo: WebGLFramebuffer;
  private tex: Record<Channel, WebGLTexture>;
  private hTex: WebGLTexture;
  private fbo: WebGLFramebuffer;
  constructor(readonly width: number, readonly height: number) {
    this.canvas = new OffscreenCanvas(width, height);
    const gl = this.canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('WebGL2 is needed');
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('EXT_color_buffer_float is needed');
    this.gl = gl;
    this.hProg = program(gl, VS, HEIGHT_FS);
    this.sProg = program(gl, VS, SHADE_FS);
    this.shProg = program(gl, VS, SHADOW_FS);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    for (const pr of [this.hProg, this.sProg, this.shProg]) {
      const loc = gl.getAttribLocation(pr, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    }
    const mk = (): WebGLTexture => {
      const t = gl.createTexture();
      if (!t) throw new Error('no texture');
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.tex = { alb: mk(), hgt: mk(), det: mk(), mat: mk() };
    this.hTex = mk();
    // nearest: blending a floating leaf's underside with the paper's at its edge would make walls that are not there
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, width, height, 0, gl.RG, gl.HALF_FLOAT, null);
    const fbo = gl.createFramebuffer();
    if (!fbo) throw new Error('no framebuffer');
    this.fbo = fbo;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.hTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shTex = mk();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, width, height, 0, gl.RED, gl.HALF_FLOAT, null);
    const shFbo = gl.createFramebuffer();
    if (!shFbo) throw new Error('no framebuffer');
    this.shFbo = shFbo;
    gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.shTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  render(layers: Layers, light: Light, detailMm: number): void {
    const gl = this.gl, px = layers.pxPerMm;
    gl.viewport(0, 0, this.width, this.height);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    (['alb', 'hgt', 'det', 'mat'] as const).forEach((ch, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[ch]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layers.canvas[ch]);
    });
    // pass 1: height in px
    gl.useProgram(this.hProg);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.uniform1i(gl.getUniformLocation(this.hProg, 'uHgt'), 1);
    gl.uniform1i(gl.getUniformLocation(this.hProg, 'uDet'), 2);
    gl.uniform2f(gl.getUniformLocation(this.hProg, 'uRes'), this.width, this.height);
    gl.uniform1f(gl.getUniformLocation(this.hProg, 'uHmax'), layers.hmaxMm * px);
    gl.uniform1f(gl.getUniformLocation(this.hProg, 'uDetAmp'), detailMm * px);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const az = (light.azimuth * Math.PI) / 180, el = (light.elevation * Math.PI) / 180;
    // y down on screen: "from the top" is -y
    const Lv: [number, number, number] = [Math.cos(az) * Math.cos(el), -Math.sin(az) * Math.cos(el), Math.sin(el)];
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.hTex);
    // pass 2: the lamp's shadow
    gl.useProgram(this.shProg);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo);
    const us = (n: string) => gl.getUniformLocation(this.shProg, n);
    gl.uniform1i(us('uH'), 4);
    gl.uniform2f(us('uRes'), this.width, this.height);
    gl.uniform3f(us('uL'), ...Lv);
    gl.uniform1f(us('uSoft'), light.softness ?? 0.08);
    gl.uniform1f(us('uMaxH'), (layers.hmaxMm + detailMm) * px);
    gl.uniform1i(us('uSteps'), Math.max(8, Math.min(96, Math.round(light.steps ?? 28))));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // pass 3: the picture
    gl.useProgram(this.sProg);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.shTex);
    const u = (n: string) => gl.getUniformLocation(this.sProg, n);
    gl.uniform1i(u('uH'), 4);
    gl.uniform1i(u('uS'), 5);
    gl.uniform1i(u('uAlb'), 0);
    gl.uniform1i(u('uMat'), 3);
    gl.uniform2f(u('uRes'), this.width, this.height);
    gl.uniform3f(u('uL'), ...Lv);
    gl.uniform3f(u('uKey'), ...light.key);
    gl.uniform3f(u('uAmb'), ...light.ambient);
    gl.uniform1f(u('uExp'), light.exposure ?? 1);
    gl.uniform1f(u('uAoCap'), 1.5 * px);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const sh = (type: number, src: string): WebGLShader => {
    const s = gl.createShader(type);
    if (!s) throw new Error('no shader');
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const p = gl.createProgram();
  if (!p) throw new Error('no program');
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
  return p;
}
