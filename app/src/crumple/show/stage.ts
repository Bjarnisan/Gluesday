/**
 * Draws the moving sheet over the viewport: the user's own card (a picture of it as it is lit now) on the simulated paper, seen from
 * straight above, exactly where the card lies. A see-through canvas: under the sheet the desk stays the desk, only darker where the
 * sheet throws its shadow.
 *
 * The light is many small lamps, each with a shadow map of the moving mesh, added up: the crevices of the ball are dark because the
 * folds are in the way of the light. A slow graphics card gets fewer lamps (`samples`).
 */
import type { StoryFrame } from '../story';

export type V3 = [number, number, number];

export interface StageView {
  /** Size of the canvas, CSS px, and its device pixels per CSS px. */
  width: number;
  height: number;
  dpr: number;
  /** The middle of the card on the canvas, CSS px, and CSS px per card mm. */
  x: number;
  y: number;
  k: number;
}
export interface Pose {
  /** Mesh points: card mm, x right, y up, z up. */
  pos: Float32Array;
  /** The palm: where (card mm) and how high it is; null = none. */
  hand: V3 | null;
  /** 0..1 of the whole picture. */
  alpha: number;
}

const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The eye is this far above the table, mm. */
export const EYE_MM = 620;
const HEAD = '#version 300 es\nprecision highp float;\n';
const MESH_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv;
uniform vec4 uAt;   // middle of the card and px per mm, in clip units: x, y, kx, ky
uniform mat4 uLight; uniform float uFromLight;
out vec3 vPos; out vec3 vNor; out vec2 vUv;
void main(){
  vPos=aPos; vNor=aNor; vUv=aUv;
  float w=1.0-aPos.z/${EYE_MM}.0;
  gl_Position = uFromLight>0.5 ? uLight*vec4(aPos,1.0) : vec4(uAt.xy*w + aPos.xy*uAt.zw, -aPos.z/600.0*w, w);
}`;
const GEO_FS = `${HEAD}
in vec3 vPos; in vec3 vNor; in vec2 vUv;
uniform sampler2D uCard; uniform vec3 uBack;
layout(location=0) out vec4 oPos; layout(location=1) out vec4 oNor; layout(location=2) out vec4 oAlb;
void main(){
  vec3 N=normalize(vNor);
  vec4 c=texture(uCard,vUv);
  if(c.a<0.5) discard;   // burnt away (holes.ts)
  oPos=vec4(vPos,1.0);
  oNor=vec4(gl_FrontFacing ? N : -N, 1.0);
  oAlb=gl_FrontFacing ? vec4(c.rgb/c.a,1.0) : vec4(uBack,1.0);
}`;
const NONE_FS = `${HEAD}in vec2 vUv; uniform sampler2D uCard; out vec4 o; void main(){ if(texture(uCard,vUv).a<0.5) discard; o=vec4(1); }`;
const QUAD_VS = `${HEAD}void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.0-1.0,0,1); }`;
/** One lamp: light on the sheet, or on the bare desk under it. rgb = arrives, a = would arrive with nothing in the way. */
const LAMP_FS = `${HEAD}precision highp sampler2DShadow;
uniform sampler2D uPos, uNor; uniform sampler2DShadow uShadow;
uniform mat4 uLight; uniform vec3 uL, uCol; uniform vec4 uHand; uniform float uTexel; uniform vec4 uAt; uniform vec2 uRes;
out vec4 o;
float seg(vec2 p, vec2 a, vec2 b, float ra, float rb){ vec2 d=b-a; float t=clamp(dot(p-a,d)/dot(d,d),0.0,1.0); return length(p-a-d*t)-mix(ra,rb,t); }
float palm(vec2 p){
  p/=0.82;
  float d=seg(p, vec2(0,-16), vec2(1,18), 33.0, 37.0);
  d=min(d, seg(p, vec2(-24,22), vec2(-31,70), 12.5, 9.5));
  d=min(d, seg(p, vec2(-7,30), vec2(-9,86), 13.0, 9.5));
  d=min(d, seg(p, vec2(11,29), vec2(13,82), 12.5, 9.5));
  d=min(d, seg(p, vec2(27,19), vec2(34,62), 11.0, 8.5));
  d=min(d, seg(p, vec2(-24,-22), vec2(-52,20), 17.0, 10.5));
  return min(d, seg(p, vec2(2,-30), vec2(52,-200), 29.0, 40.0));
}
void main(){
  ivec2 q=ivec2(gl_FragCoord.xy);
  vec4 P=texelFetch(uPos,q,0);
  vec3 N=texelFetch(uNor,q,0).xyz;
  if(P.w<0.5){ P=vec4((gl_FragCoord.xy/uRes*2.0-1.0-uAt.xy)/uAt.zw,0.0,1.0); N=vec3(0,0,1); }
  float nl=dot(N,uL);
  float open=max(uL.z,0.0);
  if(nl<=0.0){ o=vec4(0,0,0,open*uCol.g); return; }
  vec3 c=(uLight*vec4(P.xyz+N*uTexel*1.4+uL*uTexel*0.8,1.0)).xyz*0.5+0.5;
  float vis=(c.x<0.0||c.x>1.0||c.y<0.0||c.y>1.0) ? 1.0 : texture(uShadow,c);
  if(uHand.w>0.5 && P.z<uHand.z){
    vec3 h=P.xyz+uL*((uHand.z-P.z)/max(uL.z,0.05));
    vis*=smoothstep(-1.5,1.5,palm(h.xy-uHand.xy));
  }
  o=vec4(uCol*nl*vis,open*uCol.g);
}`;
const OUT_FS = `${HEAD}
uniform sampler2D uAcc, uAlb, uPos; uniform int uSS; uniform float uAlpha;
out vec4 o;
void main(){
  ivec2 q=ivec2(gl_FragCoord.xy)*uSS;
  vec4 sum=vec4(0);
  for(int y=0;y<2;y++) for(int x=0;x<2;x++){
    ivec2 t=q+ivec2(min(x,uSS-1),min(y,uSS-1));
    vec4 a=texelFetch(uAcc,t,0);
    vec3 k=a.rgb/max(a.a,1e-4);
    if(texelFetch(uPos,t,0).w<0.5) sum+=vec4(0,0,0,1.0-pow(clamp(k.g,0.0,1.0),1.0/2.2));
    else {
      // the picture is the card as it is lit lying flat: here it only gets more or less of that light (and a little from facet to facet)
      vec3 c=texelFetch(uAlb,t,0).rgb*pow(k*0.94+0.06,vec3(1.0/2.2));
      sum+=vec4(min(c,vec3(1.0)),1.0);
    }
  }
  o=sum*0.25*uAlpha;
}`;

const MAP = 1024;
/** Half the width of what the lamps' maps cover, mm. */
const REACH = 190;

type M4 = Float32Array;
function lightView(d: V3, at: V3): M4 {
  const up: V3 = Math.abs(d[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1];
  const s = norm(cross([-d[0], -d[1], -d[2]], up)), u = cross(s, [-d[0], -d[1], -d[2]]);
  const k = 1 / REACH, z = 1 / 500;
  const dot = (a: V3) => a[0] * at[0] + a[1] * at[1] + a[2] * at[2];
  return new Float32Array([s[0] * k, u[0] * k, -d[0] * z, 0, s[1] * k, u[1] * k, -d[1] * z, 0, s[2] * k, u[2] * k, -d[2] * z, 0, -dot(s) * k, -dot(u) * k, dot(d) * z, 1]);
}

export class Stage {
  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly geo: WebGLProgram;
  private readonly depth: WebGLProgram;
  private readonly lamp: WebGLProgram;
  private readonly out: WebGLProgram;
  private readonly vbo: WebGLBuffer;
  private readonly card: WebGLTexture;
  private readonly map: { fbo: WebGLFramebuffer; tex: WebGLTexture };
  private buf: { key: string; geo: WebGLFramebuffer; acc: WebGLFramebuffer; tex: WebGLTexture[]; depth: WebGLRenderbuffer } | null = null;
  private data: Float32Array<ArrayBuffer>;
  private readonly around: number[][];
  /** Lamps per picture; goes down when pictures take too long. */
  samples = 26;
  /** One sample a pixel instead of four: when fewer lamps were not enough. */
  private coarse = false;

  constructor(mat: Float32Array, private readonly tris: Uint32Array, size: { w: number; h: number }, private readonly look: { sun: V3; share: number; back: V3 }) {
    const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('no WebGL2 for the crumple show');
    this.gl = gl;
    this.geo = this.program(MESH_VS, GEO_FS);
    this.depth = this.program(MESH_VS, NONE_FS);
    this.lamp = this.program(QUAD_VS, LAMP_FS);
    this.out = this.program(QUAD_VS, OUT_FS);
    this.vbo = gl.createBuffer()!;
    this.data = new Float32Array(tris.length * 8);
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    [[0, 3, 0], [1, 3, 3], [2, 2, 6]].forEach(([loc, n, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 32, off * 4);
    });
    this.card = gl.createTexture()!;
    const tex = this.texture(gl.DEPTH_COMPONENT32F, MAP, MAP, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    this.map = { fbo, tex };
    this.around = Array.from({ length: mat.length / 2 }, () => []);
    for (let i = 0; i < tris.length; i++) this.around[tris[i]].push(Math.floor(i / 3));
    for (let i = 0; i < tris.length; i++) {
      this.data[i * 8 + 6] = mat[tris[i] * 2] / size.w + 0.5;
      this.data[i * 8 + 7] = 0.5 - mat[tris[i] * 2 + 1] / size.h;
    }
  }

  private program(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return p;
  }
  /** Resolves when the little programs are compiled: they are, beside the app, not in its way. */
  async ready(): Promise<void> {
    const { gl } = this;
    const ext = gl.getExtension('KHR_parallel_shader_compile');
    for (const p of [this.geo, this.depth, this.lamp, this.out]) {
      while (ext && !gl.isContextLost() && !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 12));
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) || 'the crumple show could not be compiled');
    }
  }
  private texture(format: number, w: number, h: number, filter: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  /** The picture of the card (its first row = the top of the card). */
  setCard(src: ImageBitmap): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.card);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private buffers(w: number, h: number): NonNullable<Stage['buf']> {
    const key = `${w}x${h}`;
    if (this.buf?.key === key) return this.buf;
    this.freeBuffers();
    const gl = this.gl;
    const tex = [this.texture(gl.RGBA32F, w, h, gl.NEAREST), this.texture(gl.RGBA16F, w, h, gl.NEAREST), this.texture(gl.RGBA8, w, h, gl.NEAREST), this.texture(gl.RGBA16F, w, h, gl.NEAREST)];
    const depth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    const geo = gl.createFramebuffer()!, acc = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, geo);
    [0, 1, 2].forEach((i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex[i], 0));
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, acc);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex[3], 0);
    return (this.buf = { key, geo, acc, tex, depth });
  }
  private freeBuffers(): void {
    if (!this.buf) return;
    const gl = this.gl;
    this.buf.tex.forEach((t) => gl.deleteTexture(t));
    gl.deleteRenderbuffer(this.buf.depth);
    gl.deleteFramebuffer(this.buf.geo);
    gl.deleteFramebuffer(this.buf.acc);
    this.buf = null;
  }

  /** Positions and normals of every corner: smooth over a facet, hard over a fold. */
  private mesh(pos: Float32Array): void {
    const { tris, around, data } = this;
    const nt = tris.length / 3;
    const f = new Float32Array(nt * 4);
    for (let t = 0; t < nt; t++) {
      const a = tris[t * 3] * 3, b = tris[t * 3 + 1] * 3, c = tris[t * 3 + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      f[t * 4] = x / l; f[t * 4 + 1] = y / l; f[t * 4 + 2] = z / l; f[t * 4 + 3] = l;
    }
    for (let i = 0; i < tris.length; i++) {
      const v = tris[i], t = Math.floor(i / 3) * 4;
      let x = 0, y = 0, z = 0;
      for (const q of around[v]) {
        const o = q * 4;
        if (f[o] * f[t] + f[o + 1] * f[t + 1] + f[o + 2] * f[t + 2] < 0.9) continue;
        x += f[o] * f[o + 3]; y += f[o + 1] * f[o + 3]; z += f[o + 2] * f[o + 3];
      }
      const o = i * 8;
      data[o] = pos[v * 3]; data[o + 1] = pos[v * 3 + 1]; data[o + 2] = pos[v * 3 + 2];
      data[o + 3] = x; data[o + 4] = y; data[o + 5] = z;
    }
  }

  private lamps(): { d: V3; c: V3 }[] {
    const n = this.samples;
    const near = Math.max(3, Math.round(n * 0.35)), far = n - near;
    const { share } = this.look;
    const sun = norm(this.look.sun);
    const a = norm(cross(sun, Math.abs(sun[2]) > 0.99 ? [0, 1, 0] : [0, 0, 1])), b = cross(a, sun);
    const golden = Math.PI * (3 - Math.sqrt(5));
    const out: { d: V3; c: V3 }[] = [];
    for (let i = 0; i < near; i++) {
      const r = 0.09 * Math.sqrt((i + 0.5) / near), t = i * golden;
      const d = norm([0, 1, 2].map((k) => sun[k] + (a[k] * Math.cos(t) + b[k] * Math.sin(t)) * r) as V3);
      const k = share / near / Math.max(0.2, sun[2]);
      out.push({ d, c: [k * 1.02, k, k * 0.97] });
    }
    for (let i = 0; i < far; i++) {
      const r = Math.sqrt(((i + 0.5) / far) * 0.94), t = i * golden + 1.7;
      const d: V3 = [r * Math.cos(t), r * Math.sin(t), Math.sqrt(1 - r * r)];
      const k = (1 - share) / far;
      out.push({ d, c: [k * 0.98, k, k * 1.03] });
    }
    return out;
  }

  draw(p: Pose, v: StageView): void {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    const W = Math.max(1, Math.round(v.width * v.dpr)), H = Math.max(1, Math.round(v.height * v.dpr));
    if (this.canvas.width !== W || this.canvas.height !== H) (this.canvas.width = W), (this.canvas.height = H);
    const ss = W * H < 2.6e6 && !this.coarse ? 2 : 1;
    const w = W * ss, h = H * ss;
    const buf = this.buffers(w, h);
    this.mesh(p.pos);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
    const n = this.tris.length;
    const at: [number, number, number, number] = [(v.x / v.width) * 2 - 1, 1 - (v.y / v.height) * 2, (2 * v.k) / v.width, (2 * v.k) / v.height];
    const U = (q: WebGLProgram, name: string) => gl.getUniformLocation(q, name);
    // where anything can be: the sheet and its shadow
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, cx = 0, cy = 0, top = 0;
    for (let i = 0; i < p.pos.length; i += 3) {
      const k = 1 / (1 - p.pos[i + 2] / EYE_MM);
      x0 = Math.min(x0, p.pos[i] * k); x1 = Math.max(x1, p.pos[i] * k); y0 = Math.min(y0, p.pos[i + 1] * k); y1 = Math.max(y1, p.pos[i + 1] * k);
      cx += p.pos[i]; cy += p.pos[i + 1]; top = Math.max(top, p.pos[i + 2]);
    }
    const focus: V3 = [cx / (p.pos.length / 3), cy / (p.pos.length / 3), Math.min(60, top / 2)];
    const more = p.hand ? 400 : 25 + top * 2.2;
    const px = (mm: number, axis: 0 | 1) => ((at[axis] + mm * at[axis + 2]) * 0.5 + 0.5) * (axis ? h : w);
    const bx = Math.max(0, Math.floor(px(x0 - more, 0))), by = Math.max(0, Math.floor(px(y0 - more, 1)));
    const bw = Math.max(1, Math.min(w, Math.ceil(px(x1 + more, 0))) - bx), bh = Math.max(1, Math.min(h, Math.ceil(px(y1 + more, 1))) - by);

    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buf.geo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.geo);
    gl.uniform4f(U(this.geo, 'uAt'), ...at);
    gl.uniform1f(U(this.geo, 'uFromLight'), 0);
    gl.uniform3f(U(this.geo, 'uBack'), ...this.look.back);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.card);
    gl.drawArrays(gl.TRIANGLES, 0, n);

    gl.bindFramebuffer(gl.FRAMEBUFFER, buf.acc);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const { d, c } of this.lamps()) {
      const view = lightView(d, focus);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.map.fbo);
      gl.viewport(0, 0, MAP, MAP);
      gl.disable(gl.BLEND);
      gl.disable(gl.SCISSOR_TEST);
      gl.enable(gl.DEPTH_TEST);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.depth);
      gl.uniformMatrix4fv(U(this.depth, 'uLight'), false, view);
      gl.uniform1f(U(this.depth, 'uFromLight'), 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.card); // (light goes through a hole too)
      gl.drawArrays(gl.TRIANGLES, 0, n);

      gl.bindFramebuffer(gl.FRAMEBUFFER, buf.acc);
      gl.viewport(0, 0, w, h);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(bx, by, bw, bh);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.lamp);
      [buf.tex[0], buf.tex[1], this.map.tex].forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.uniform1i(U(this.lamp, ['uPos', 'uNor', 'uShadow'][i]), i);
      });
      gl.uniformMatrix4fv(U(this.lamp, 'uLight'), false, view);
      gl.uniform3f(U(this.lamp, 'uL'), ...d);
      gl.uniform3f(U(this.lamp, 'uCol'), ...c);
      gl.uniform4f(U(this.lamp, 'uHand'), p.hand?.[0] ?? 0, p.hand?.[1] ?? 0, p.hand?.[2] ?? 0, p.hand ? 1 : 0);
      gl.uniform1f(U(this.lamp, 'uTexel'), (2 * REACH) / MAP);
      gl.uniform4f(U(this.lamp, 'uAt'), ...at);
      gl.uniform2f(U(this.lamp, 'uRes'), w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.floor(bx / ss), Math.floor(by / ss), Math.ceil(bw / ss), Math.ceil(bh / ss));
    gl.useProgram(this.out);
    [buf.tex[3], buf.tex[2], buf.tex[0]].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(U(this.out, ['uAcc', 'uAlb', 'uPos'][i]), i);
    });
    gl.uniform1i(U(this.out, 'uSS'), ss);
    gl.uniform1f(U(this.out, 'uAlpha'), p.alpha);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  }

  /** The picture before this one took `ms` in all: fewer lamps if the film stutters. */
  pace(ms: number): void {
    if (ms < 60) return;
    if (this.samples > 9) this.samples = Math.max(9, Math.round(this.samples * 0.65));
    else if (ms > 90) this.coarse = true;
  }

  dispose(): void {
    this.freeBuffers();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.canvas.remove();
  }
}

/** The points between two frames of the story. */
export function between(a: StoryFrame, b: StoryFrame, k: number): Float32Array {
  const out = new Float32Array(a.pos.length);
  for (let i = 0; i < out.length; i++) out[i] = a.pos[i] + (b.pos[i] - a.pos[i]) * k;
  return out;
}
