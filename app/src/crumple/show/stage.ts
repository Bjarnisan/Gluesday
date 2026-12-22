/**
 * Draws the moving sheet over the viewport: the user's own card (a picture of it as it is lit now) on the simulated paper, seen from
 * straight above, exactly where the card lies. A see-through canvas: under the sheet the desk stays the desk, only darker where the
 * sheet throws its shadow.
 *
 * The light is many small lamps, each with a shadow map of the moving mesh, added up: the crevices of the ball are dark because the
 * folds are in the way of the light. A slow graphics card gets fewer lamps (`samples`).
 */
import { LINES_CRACK_MM, LINES_SLOPE } from '../bake';
import { eyeOver, type Hand, type StoryFrame } from '../story';
import type { M3, V3 } from '../throw';

export type { V3 };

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
  /** Left and right; only their shadows are seen. */
  hands: readonly [Hand, Hand] | null;
  /** Pieces that came off and are in the air: which one (setBits), where its middle is, how it is turned. */
  bits?: readonly { i: number; at: V3; m: M3 }[];
  /** Things cut out of card that lie about (example.ts): which picture (setBits), and corners x y z, normal, u v, three to a triangle. */
  cards?: readonly { i: number; corners: Float32Array }[];
  /** The shadows of the hands half as dark, and softer (example.ts). */
  pale?: boolean;
  /** Which moment it is: places whose piece has gone by now show the card without it (setGone). */
  now?: number;
  /** 0 .. 1: how far the sheet has turned into the picture of the card that stays (setAfter), whose light is in the picture. */
  after?: number;
  /** The card itself lies on the desk again and throws its own shadow there. */
  landed?: boolean;
}

const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const HEAD = '#version 300 es\nprecision highp float;\n';
const MESH_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv;
uniform vec4 uAt;   // middle of the card and px per mm, in clip units: x, y, kx, ky
uniform mat4 uLight; uniform float uFromLight, uEye;
out vec3 vPos; out vec3 vNor; out vec2 vUv;
void main(){
  vPos=aPos; vNor=aNor; vUv=aUv;
  float w=1.0-aPos.z/uEye;
  gl_Position = uFromLight>0.5 ? uLight*vec4(aPos,1.0) : vec4(uAt.xy*w + aPos.xy*uAt.zw, -aPos.z/uEye*w, w);
}`;
const GEO_FS = `${HEAD}
in vec3 vPos; in vec3 vNor; in vec2 vUv;
uniform sampler2D uCard, uLater, uGone, uLines, uAfter; uniform vec3 uBack, uCore; uniform float uCut, uNow, uFold, uEnd; uniform vec2 uSize;
layout(location=0) out vec4 oPos; layout(location=1) out vec4 oNor; layout(location=2) out vec4 oAlb;
void main(){
  vec3 N=normalize(vNor);
  vec4 c=texture(uCard,vUv);
  vec4 c2=texture(uLater,vUv);
  bool bit=uCut>0.6;
  if(!bit && texture(uGone,vUv).r<uNow) c=c2;
  if(c.a<uCut) discard;   // burnt away (holes.ts), or beside a loose piece
  vec3 a=c.rgb/c.a;
  if(!bit && uFold>0.0){
    // the fine line every fold keeps, and the print that cracked along it: the same ones the card has afterwards (bake.ts)
    vec4 l=texture(uLines,vUv);
    vec2 s=(l.xy*255.0-128.0)/127.0*${LINES_SLOPE};
    vec2 u=vUv*uSize, ux=dFdx(u), uy=dFdy(u);
    vec3 px=dFdx(vPos), py=dFdy(vPos);
    float det=ux.x*uy.y-ux.y*uy.x;
    float fold=uFold*smoothstep(0.75,0.35,fwidth(vUv.x)*uSize.x);
    if(abs(det)>1e-9 && fold>0.0){
      vec3 T=(px*uy.y-py*ux.y)/det, B=(py*ux.x-px*uy.x)/det;
      N=normalize(N-(T*s.x/max(dot(T,T),0.25)+B*s.y/max(dot(B,B),0.25))*fold);
    }
    float d=(l.z*255.0-128.0)/127.0*${LINES_CRACK_MM};
    float aa=max(length(ux)+length(uy),0.02)*0.5;
    a=mix(a,uCore,uFold*smoothstep(aa,-aa,d));
  }
  oPos=vec4(vPos,bit ? 1.0 : 1.0+uEnd);
  N=gl_FrontFacing ? N : -N;
  a=gl_FrontFacing || bit ? a : uBack;
  if(!bit && uEnd>0.0){ vec4 e=texture(uAfter,vUv); a=mix(a,e.rgb/max(e.a,0.01),uEnd); N=normalize(mix(N,vec3(0,0,1),uEnd)); }
  oNor=vec4(N,1.0);
  oAlb=vec4(a,1.0);
}`;
const NONE_FS = `${HEAD}in vec2 vUv; uniform sampler2D uCard; uniform float uCut; out vec4 o; void main(){ if(texture(uCard,vUv).a<uCut) discard; o=vec4(1); }`;
const QUAD_VS = `${HEAD}void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.0-1.0,0,1); }`;
/** One lamp: light on the sheet, or on the bare desk under it. rgb = arrives, a = would arrive with nothing in the way. */
const LAMP_FS = `${HEAD}precision highp sampler2DShadow;
uniform sampler2D uPos, uNor; uniform sampler2DShadow uShadow;
uniform mat4 uLight; uniform vec3 uL, uCol; uniform vec4 uHand[2], uHow[2]; uniform vec2 uPale; uniform float uTexel; uniform vec4 uAt; uniform vec2 uRes;
out vec4 o;
float seg(vec2 p, vec2 a, vec2 b, float ra, float rb){ vec2 d=b-a; float t=clamp(dot(p-a,d)/dot(d,d),0.0,1.0); return length(p-a-d*t)-mix(ra,rb,t); }
/** A right hand from above, fingers up; curl 0 flat .. 1 round a ball (fingers bent down: shorter from above, and closer). */
float palm(vec2 p, float curl){
  p/=0.82;
  float k=1.0-0.55*curl;
  float d=seg(p, vec2(0,-16), vec2(1,18), 33.0, 37.0-4.0*curl);
  d=min(d, seg(p, vec2(-24,22), mix(vec2(-24,22),vec2(-31,70),k)+vec2(6.0*curl,0), 12.5, 9.5));
  d=min(d, seg(p, vec2(-7,30), mix(vec2(-7,30),vec2(-9,86),k)+vec2(2.0*curl,0), 13.0, 9.5));
  d=min(d, seg(p, vec2(11,29), mix(vec2(11,29),vec2(13,82),k)-vec2(1.0*curl,0), 12.5, 9.5));
  d=min(d, seg(p, vec2(27,19), mix(vec2(27,19),vec2(34,62),k)-vec2(7.0*curl,0), 11.0, 8.5));
  d=min(d, seg(p, vec2(-24,-22), mix(vec2(-52,20),vec2(-44,34),curl), 17.0, 10.5));
  return min(d, seg(p, vec2(2,-30), vec2(52,-240), 29.0, 40.0));
}
/** How far it is closed round something, 0 .. 1. */
float holds(int i){ return smoothstep(0.3,0.75,uHow[i].w); }
/**
 * How dark the hand at uHand[i] makes this place, 0 .. 1. By a window a hand above a desk throws a pale shadow without an edge; only where
 * the finger tips touch is it dark. The arm rises from the wrist on, so its shadow runs out before it gets anywhere.
 */
float shade(int i, vec3 P, bool paper){
  float dz=max(uHand[i].z-P.z,0.0);
  vec2 h=(P+uL*(dz/max(uL.z,0.35))).xy-uHand[i].xy;
  vec2 p=vec2((h.x*uHow[i].x+h.y*uHow[i].y)*uHow[i].z, h.y*uHow[i].x-h.x*uHow[i].y);
  float soft=3.0+0.26*dz+0.3*max(0.0,-14.0-p.y);
  float near=exp(-dz/13.0), tip=smoothstep(26.0,58.0,p.y+22.0*uHow[i].w);
  // a hand that closes round the paper is close to it on all sides: hardly any light gets under it, and its edge is clear
  float hold=holds(i)*exp(-max(0.0,dz-24.0)/14.0);
  soft*=(1.0-0.62*hold)*uPale.y;
  float arm=smoothstep(mix(-92.0,-64.0,hold),mix(-6.0,2.0,hold),p.y);
  float dark=(paper ? 0.17 : 0.17+0.15*holds(i))+0.07*near+0.42*near*tip;
  // (it lies on the paper with its fingers; the desk beside it is dark under all of it)
  dark=mix(dark,paper ? 0.46+0.24*tip : 0.86,hold);
  return uPale.x*dark*arm*(1.0-smoothstep(-soft,soft,palm(p,uHow[i].w)));
}
void main(){
  ivec2 q=ivec2(gl_FragCoord.xy);
  vec4 P=texelFetch(uPos,q,0);
  bool paper=P.w>0.5;
  vec3 N=texelFetch(uNor,q,0).xyz;
  if(P.w<0.5){ P=vec4((gl_FragCoord.xy/uRes*2.0-1.0-uAt.xy)/uAt.zw,0.0,1.0); N=vec3(0,0,1); }
  float nl=dot(N,uL);
  float open=max(uL.z,0.0);
  if(nl<=0.0){ o=vec4(0,0,0,open*uCol.g); return; }
  vec3 c=(uLight*vec4(P.xyz+N*uTexel*1.4+uL*uTexel*0.8,1.0)).xyz*0.5+0.5;
  float vis=(c.x<0.0||c.x>1.0||c.y<0.0||c.y>1.0) ? 1.0 : texture(uShadow,c);
  vis=mix(vis,1.0,max(P.w-1.0,0.0)); // (the picture of the card that stays has the shadows of its folds in it)
  for(int i=0;i<2;i++) if(uHand[i].w>0.0){
    // (what stands up higher than the hand is dark only where the hand lies round it)
    float over=P.z<uHand[i].z ? 1.0 : holds(i);
    if(over>0.0) vis*=1.0-uHand[i].w*over*shade(i,P.xyz,paper);
  }
  o=vec4(uCol*nl*vis,open*uCol.g);
}`;
const OUT_FS = `${HEAD}
uniform sampler2D uAcc, uAlb, uPos; uniform int uSS; uniform float uDesk;
out vec4 o;
void main(){
  ivec2 q=ivec2(gl_FragCoord.xy)*uSS;
  vec4 sum=vec4(0);
  for(int y=0;y<2;y++) for(int x=0;x<2;x++){
    ivec2 t=q+ivec2(min(x,uSS-1),min(y,uSS-1));
    vec4 a=texelFetch(uAcc,t,0);
    vec3 k=a.rgb/max(a.a,1e-4);
    if(texelFetch(uPos,t,0).w<0.5) sum+=vec4(0,0,0,uDesk*(1.0-pow(clamp(k.g,0.0,1.0),1.0/2.2)));
    else {
      // the picture is the card as it is lit lying flat: here it only gets more or less of that light (and a little from facet to facet)
      vec3 c=texelFetch(uAlb,t,0).rgb*pow(k*0.94+0.06,vec3(1.0/2.2));
      sum+=vec4(min(c,vec3(1.0)),1.0);
    }
  }
  o=sum*0.25;
}`;

/** Two faces that met in a sharper bend than this in the ball (rad) are a fold (as in bake.ts). */
const FOLDED = 0.5;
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
  private readonly later: WebGLTexture;
  private readonly after: WebGLTexture;
  private readonly gone: WebGLTexture;
  private readonly lines: WebGLTexture;
  private bits: { tex: WebGLTexture; half: number }[] = [];
  /** The fold lines are there (0..1). */
  private fold = 0;
  private readonly map: { fbo: WebGLFramebuffer; tex: WebGLTexture };
  private buf: { key: string; geo: WebGLFramebuffer; acc: WebGLFramebuffer; tex: WebGLTexture[]; depth: WebGLRenderbuffer } | null = null;
  private data: Float32Array<ArrayBuffer>;
  private faces: Float32Array | null = null;
  private readonly around: number[][];
  /** Per corner of a triangle: the triangles its paper goes smoothly over into; once the folds are known. */
  private smooth: number[][] | null = null;
  /** Lamps per picture; goes down when pictures take too long. */
  samples = 26;
  /** One sample a pixel instead of four: when fewer lamps were not enough. */
  private coarse = false;
  private readonly eye: number;

  constructor(mat: Float32Array, private readonly tris: Uint32Array, private readonly size: { w: number; h: number }, private readonly look: { sun: V3; share: number; back: V3; core: V3 }) {
    const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('no WebGL2 for the crumple show');
    this.gl = gl;
    this.eye = eyeOver(size.w, size.h);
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
    this.later = this.blank([0, 0, 0, 0]);
    this.after = this.blank([0, 0, 0, 0]);
    this.lines = this.blank([128, 128, 255, 255]);
    this.gone = this.blank([0, 0, 0, 0]);
    this.setGone(1, 1, new Float32Array([1e9]));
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

  private blank(rgba: number[]): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
    this.wrap(gl.NEAREST);
    return t;
  }
  private wrap(min: number, mag = min === this.gl.NEAREST ? min : this.gl.LINEAR): void {
    const gl = this.gl;
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  private picture(t: WebGLTexture, src: TexImageSource): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.wrap(gl.LINEAR_MIPMAP_LINEAR);
  }
  /** The picture of the card (its first row = the top of the card). */
  setCard(src: ImageBitmap): void {
    this.picture(this.card, src);
  }
  /** The same card without what has come off (setGone says from when on it is seen where). */
  setLater(src: ImageBitmap): void {
    this.picture(this.later, src);
  }
  /** The card as it will lie there, creases and all (Pose.after). */
  setAfter(src: ImageBitmap): void {
    this.picture(this.after, src);
  }
  /** Per cell of the card, first row at the top: the moment (Pose.now) from which the later picture is seen there. */
  setGone(w: number, h: number, at: Float32Array<ArrayBuffer>): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.gone);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, at);
    this.wrap(gl.NEAREST);
  }
  /** Pictures of the loose pieces, `half` mm from their middle to their side. */
  setBits(list: readonly { picture: TexImageSource; half: number }[]): void {
    this.bits.forEach((b) => this.gl.deleteTexture(b.tex));
    this.bits = list.map((b) => {
      const tex = this.gl.createTexture()!;
      this.picture(tex, b.picture);
      return { tex, half: b.half };
    });
  }
  /** The ball is made: from now on the paper is hard at its folds and smooth between them, however flat it is pulled. */
  setFolds(bend: Uint32Array, peak: Float32Array): void {
    const { tris, around } = this;
    const nv = around.length;
    const folded = new Set<number>();
    peak.forEach((p, k) => Math.abs(p) > FOLDED && folded.add(Math.min(bend[k * 4 + 2], bend[k * 4 + 3]) * nv + Math.max(bend[k * 4 + 2], bend[k * 4 + 3])));
    this.smooth = Array.from(tris, (v, i) => {
      const t = Math.floor(i / 3), out = [t];
      for (const start of [1, 2]) {
        let u = tris[t * 3 + ((i % 3) + start) % 3], from = t;
        for (let guard = 0; guard < 12 && !folded.has(Math.min(u, v) * nv + Math.max(u, v)); guard++) {
          const f = around[v].find((q) => q !== from && (tris[q * 3] === u || tris[q * 3 + 1] === u || tris[q * 3 + 2] === u));
          if (f === undefined || f === t || out.includes(f)) break;
          out.push(f);
          u = tris[f * 3] + tris[f * 3 + 1] + tris[f * 3 + 2] - v - u;
          from = f;
        }
      }
      return out;
    });
  }
  /** The fold lines and cracks of the ball (bake.ts bakeLines). */
  setLines(l: { width: number; height: number; data: Uint8Array }): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.lines);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, l.width, l.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, l.data);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.wrap(gl.LINEAR_MIPMAP_LINEAR);
    this.fold = 1;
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
    const { tris, around, data, smooth } = this;
    const flat = smooth ? 0.62 : 0.9;
    const nt = tris.length / 3;
    const f = (this.faces ??= new Float32Array(nt * 4));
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
      for (const q of smooth ? smooth[i] : around[v]) {
        const o = q * 4;
        if (f[o] * f[t] + f[o + 1] * f[t + 1] + f[o + 2] * f[t + 2] < flat) continue;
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

  private last: [Pose, StageView] | null = null;
  /** The card itself lies there again under the last picture: only one of them throws a shadow. */
  land(): void {
    if (this.last) this.draw({ ...this.last[0], landed: true }, this.last[1]);
  }

  draw(p: Pose, v: StageView): void {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    this.last = [p, v];
    const W = Math.max(1, Math.round(v.width * v.dpr)), H = Math.max(1, Math.round(v.height * v.dpr));
    if (this.canvas.width !== W || this.canvas.height !== H) (this.canvas.width = W), (this.canvas.height = H);
    const ss = W * H < 2.6e6 && !this.coarse ? 2 : 1;
    const w = W * ss, h = H * ss;
    const buf = this.buffers(w, h);
    this.mesh(p.pos);
    const n = this.tris.length;
    const bits = (p.bits ?? []).filter((q) => this.bits[q.i]), cards = p.cards ?? [];
    const first_ = n + bits.length * 6, all = first_ + cards.reduce((s, q) => s + q.corners.length / 8, 0);
    if (this.data.length < all * 8) {
      const more = new Float32Array((all + 60) * 8);
      more.set(this.data);
      this.data = more;
    }
    bits.forEach(({ i, at: c, m }, k) => {
      const half = this.bits[i].half;
      [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([x, y], e) => {
        const o = (n + k * 6 + e) * 8;
        for (let r = 0; r < 3; r++) (this.data[o + r] = c[r] + (m[r * 3] * x + m[r * 3 + 1] * y) * half), (this.data[o + 3 + r] = m[r * 3 + 2]);
        this.data[o + 6] = x * 0.5 + 0.5;
        this.data[o + 7] = 0.5 - y * 0.5;
      });
    });
    let from = first_;
    const parts = cards.map(({ i, corners }) => {
      this.data.set(corners, from * 8);
      const part = { i, from, n: corners.length / 8 };
      from += part.n;
      return part;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
    /** The sheet, and every piece in the air with its own picture. */
    const things = (q: WebGLProgram): void => {
      const cut = U(q, 'uCut');
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.card); // (light goes through a hole too)
      gl.uniform1f(cut, 0.5);
      gl.drawArrays(gl.TRIANGLES, 0, n);
      gl.uniform1f(cut, 0.75);
      bits.forEach(({ i }, k) => {
        gl.bindTexture(gl.TEXTURE_2D, this.bits[i].tex);
        gl.drawArrays(gl.TRIANGLES, n + k * 6, 6);
      });
      parts.forEach((c) => {
        gl.bindTexture(gl.TEXTURE_2D, this.bits[c.i].tex);
        gl.drawArrays(gl.TRIANGLES, c.from, c.n);
      });
    };
    const at: [number, number, number, number] = [(v.x / v.width) * 2 - 1, 1 - (v.y / v.height) * 2, (2 * v.k) / v.width, (2 * v.k) / v.height];
    const U = (q: WebGLProgram, name: string) => gl.getUniformLocation(q, name);
    // where anything can be: the sheet and its shadow
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, cx = 0, cy = 0, top = 0;
    for (let i = 0; i < p.pos.length; i += 3) {
      const k = 1 / (1 - p.pos[i + 2] / this.eye);
      x0 = Math.min(x0, p.pos[i] * k); x1 = Math.max(x1, p.pos[i] * k); y0 = Math.min(y0, p.pos[i + 1] * k); y1 = Math.max(y1, p.pos[i + 1] * k);
      cx += p.pos[i]; cy += p.pos[i + 1]; top = Math.max(top, p.pos[i + 2]);
    }
    const focus: V3 = [cx / (p.pos.length / 3), cy / (p.pos.length / 3), Math.min(60, top / 2)];
    const hands = (p.hands ?? []).filter((q) => q.on > 0.01 && q.z > 0);
    for (const q of bits) {
      const k = 1 / (1 - q.at[2] / this.eye), r = this.bits[q.i].half + q.at[2] * 2.2;
      x0 = Math.min(x0, q.at[0] * k - r); x1 = Math.max(x1, q.at[0] * k + r); y0 = Math.min(y0, q.at[1] * k - r); y1 = Math.max(y1, q.at[1] * k + r);
    }
    const more = hands.length || cards.length ? 420 : 25 + top * 2.2;
    const px = (mm: number, axis: 0 | 1) => ((at[axis] + mm * at[axis + 2]) * 0.5 + 0.5) * (axis ? h : w);
    // (whole pixels of the canvas: half a one would have no light, and be a dark line)
    const first = (v: number) => Math.max(0, Math.floor(v / ss) * ss), size = (from: number, to: number) => Math.max(ss, Math.ceil((to - from) / ss) * ss);
    const bx = first(px(x0 - more, 0)), by = first(px(y0 - more, 1));
    const bw = size(bx, Math.min(w, px(x1 + more, 0))), bh = size(by, Math.min(h, px(y1 + more, 1)));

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
    gl.uniform3f(U(this.geo, 'uCore'), ...this.look.core);
    gl.uniform1f(U(this.geo, 'uNow'), p.now ?? 0);
    gl.uniform1f(U(this.geo, 'uFold'), this.fold);
    gl.uniform2f(U(this.geo, 'uSize'), this.size.w, this.size.h);
    gl.uniform1f(U(this.geo, 'uEnd'), p.after ?? 0);
    gl.uniform1f(U(this.geo, 'uEye'), this.eye);
    [this.card, this.later, this.gone, this.lines, this.after].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(U(this.geo, ['uCard', 'uLater', 'uGone', 'uLines', 'uAfter'][i]), i);
    });
    things(this.geo);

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
      gl.uniform1f(U(this.depth, 'uEye'), this.eye);
      things(this.depth);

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
      [0, 1].forEach((i) => {
        const q = hands[i];
        gl.uniform4f(U(this.lamp, `uHand[${i}]`), q?.x ?? 0, q?.y ?? 0, q?.z ?? 0, q?.on ?? 0);
        gl.uniform4f(U(this.lamp, `uHow[${i}]`), Math.cos(q?.turn ?? 0), Math.sin(q?.turn ?? 0), q && q === p.hands![0] ? -1 : 1, q?.curl ?? 0);
      });
      gl.uniform2f(U(this.lamp, 'uPale'), p.pale ? 0.7 : 1, p.pale ? 1.3 : 1);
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
    gl.scissor(bx / ss, by / ss, bw / ss, bh / ss);
    gl.useProgram(this.out);
    [buf.tex[3], buf.tex[2], buf.tex[0]].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(U(this.out, ['uAcc', 'uAlb', 'uPos'][i]), i);
    });
    gl.uniform1i(U(this.out, 'uSS'), ss);
    gl.uniform1f(U(this.out, 'uDesk'), p.landed ? 0 : 1);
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

/** The moment between two frames of the story. */
export function between(a: StoryFrame, b: StoryFrame, k: number): Pick<StoryFrame, 'pos' | 'hands'> {
  const pos = new Float32Array(a.pos.length);
  for (let i = 0; i < pos.length; i++) pos[i] = a.pos[i] + (b.pos[i] - a.pos[i]) * k;
  const hand = (p: Hand, q: Hand): Hand => {
    const m = (x: Exclude<keyof Hand, 'lift'>) => p[x] + (q[x] - p[x]) * k;
    return { x: m('x'), y: m('y'), z: m('z'), turn: m('turn'), curl: m('curl'), on: m('on'), lift: (p.lift ?? 0) * (1 - k) + (q.lift ?? 0) * k };
  };
  return { pos, hands: [hand(a.hands[0], b.hands[0]), hand(a.hands[1], b.hands[1])] };
}
