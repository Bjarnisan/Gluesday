/**
 * EXPERIMENT (crumple it): a small offline renderer for the sheet in 3D. G-buffer once, then many shadowed light
 * samples added up (a soft lamp and a dome of room light), so ambient occlusion, contact and soft shadows are real
 * occlusion by the geometry, not effects. Units mm, z up, the table at z = 0.
 */
export type V3 = [number, number, number];

export interface Mesh {
  /** unrolled triangles: position, normal, uv, extra (x = crease 0..1) */
  data: Float32Array;
  count: number;
  /** 0 sheet, 1 raised pieces, 2 loose piece, 3 table, 4 bin metal, 5 cut edge */
  kind: number;
  /** for kind 2: centre uv and radius (uv of the card width) of the piece */
  disc?: [number, number, number];
}
export const STRIDE = 9;

export interface Shot {
  meshes: Mesh[];
  eye: V3;
  at: V3;
  fov: number;
  up?: V3;
  /** lamp direction (towards the lamp) */
  sun: V3;
  /** share of the light on a flat card that comes from the lamp (the rest from the room) */
  lamp: number;
  exposure: number;
  /** centre and half size of the shadow map (mm) */
  focus: V3;
  radius: number;
  /** palm: card mm x, y, height (mm); null = no hand */
  hand: V3 | null;
  /** angular radius of the lamp (rad) */
  spread?: number;
}

const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
type M4 = Float32Array;
const mul = (a: M4, b: M4): M4 => {
  const r = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k];
  return r;
};
const lookAt = (eye: V3, at: V3, up: V3): M4 => {
  const f = norm([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]);
  const s = norm(cross(f, up));
  const u = cross(s, f);
  return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1]);
};
const persp = (fov: number, asp: number, n: number, f: number): M4 => {
  const t = 1 / Math.tan(fov / 2);
  return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
};
const ortho = (h: number, n: number, f: number): M4 => new Float32Array([1 / h, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);

const GEO_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv; layout(location=3) in float aCrease;
uniform mat4 uVP;
out vec3 vPos; out vec3 vNor; out vec2 vUv; out float vCrease;
void main(){ vPos=aPos; vNor=aNor; vUv=aUv; vCrease=aCrease; gl_Position=uVP*vec4(aPos,1.0); }`;

const COMMON = `
uniform sampler2D uFull, uBase, uBase2, uMask, uCrease;
uniform int uKind; uniform vec3 uDisc; uniform vec4 uLoose[3];
float inDisc(vec2 uv, vec3 d){ vec2 q=(uv-d.xy)*vec2(1.0,1.4); return step(length(q), d.z); }
bool cut(vec2 uv){
  if(uKind==1){ vec3 m=textureLod(uMask,uv,1.6).rgb; float l=0.0; for(int i=0;i<3;i++) l=max(l,inDisc(uv,uLoose[i].xyz)); return m.g<0.42 || l>0.5; }
  if(uKind==2){ vec3 m=texture(uMask,uv).rgb; return max(m.r,m.g)<0.5 || inDisc(uv,uDisc)<0.5; }
  return false;
}`;

const GEO_FS = `#version 300 es
precision highp float;
in vec3 vPos; in vec3 vNor; in vec2 vUv; in float vCrease;
uniform vec3 uEye; uniform float uRelief;
${COMMON}
layout(location=0) out vec4 oPos; layout(location=1) out vec4 oNor; layout(location=2) out vec4 oAlb;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
void main(){
  if(cut(vUv)) discard;
  vec3 N=normalize(vNor);
  vec3 V=normalize(uEye-vPos);
  bool front=gl_FrontFacing;
  if(uKind>=3) front=true;
  if(!front) N=-N;
  vec3 alb; float spec=0.04, gloss=12.0;
  if(uKind<=2){
    vec3 col = texture(uFull,vUv).rgb;
    if(uKind==0){
      // under a piece that has let go: the bare card with the dull patch of old glue
      for(int i=0;i<3;i++) if(inDisc(vUv,uLoose[i].xyz)>0.5){
        vec3 m=texture(uMask,vUv).rgb; vec3 under = i==0 ? texture(uBase,vUv).rgb : texture(uBase2,vUv).rgb;
        if(uLoose[i].w>0.5){ col=under; vec2 q=(vUv-uLoose[i].xy)*vec2(1.0,1.4)/uLoose[i].z;
          float g=smoothstep(0.52,0.4,length(q+0.22*vec2(noise(vUv*90.0),noise(vUv*90.0+7.0))-0.11))*(0.55+0.45*noise(vUv*vec2(60.0,330.0)));
          col*=1.0-0.2*g; col+=vec3(0.035,0.03,0.015)*g*step(0.62,noise(vUv*260.0)); spec+=0.12*g; }
      }
    }
    vec4 c=texture(uCrease,vUv);
    // ridge relief: the slope of the height map in the surface's own frame
    vec3 dp1=dFdx(vPos), dp2=dFdy(vPos); vec2 du1=dFdx(vUv), du2=dFdy(vUv);
    float det=du1.x*du2.y-du2.x*du1.y;
    if(abs(det)>1e-14){
      vec3 T=(dp1*du2.y-dp2*du1.y)/det, B=(dp2*du1.x-dp1*du2.x)/det;
      vec2 e=vec2(1.0/1500.0,1.0/2100.0)*1.6;
      float hx=texture(uCrease,vUv+vec2(e.x,0)).g-texture(uCrease,vUv-vec2(e.x,0)).g;
      float hy=texture(uCrease,vUv+vec2(0,e.y)).g-texture(uCrease,vUv-vec2(0,e.y)).g;
      float on=smoothstep(0.05,0.5,vCrease);
      vec3 grad = T/dot(T,T)*(hx/(2.0*e.x)) + B/dot(B,B)*(hy/(2.0*e.y));
      N=normalize(N - grad*uRelief*on*(front?1.0:-1.0));
    }
    float on=smoothstep(0.1,0.8,vCrease);
    if(front){
      float white = c.r*on;
      col*=1.0-0.2*c.b*on*(1.0-white);
      col=mix(col, vec3(0.93,0.905,0.86)*(0.9+0.14*noise(vUv*vec2(900.0,1260.0))), white*0.92);
      alb=col;
    } else {
      alb=vec3(0.905,0.885,0.84)*(0.96+0.06*noise(vUv*vec2(500.0,700.0))+0.02*noise(vUv*vec2(90.0,1300.0)));
      alb*=1.0-0.06*c.b*on;
    }
  } else if(uKind==3){
    vec2 p=vPos.xy;
    float f=noise(p*0.9)*0.5+noise(p*vec2(0.09,1.7))*0.3+noise(p*0.02)*0.6;
    alb=vec3(0.42,0.37,0.31)*(0.82+0.24*f);
    alb*=1.0-0.35*step(0.93,noise(p*2.3))*noise(p*0.7);
    alb+=0.08*step(0.965,noise(p*vec2(2.9,0.8)+31.0));
    spec=0.015;
  } else if(uKind==4){
    float brushed=noise(vec2(atan(vPos.y,vPos.x)*40.0, vPos.z*3.0));
    alb=vec3(0.19,0.2,0.21)*(0.9+0.2*brushed); spec=0.5; gloss=30.0;
  } else {
    alb=vec3(0.92,0.89,0.83);
  }
  oPos=vec4(vPos,1.0); oNor=vec4(N,gloss); oAlb=vec4(alb,spec);
}`;

const DEPTH_FS = `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vPos; in vec3 vNor; in float vCrease;
${COMMON}
out vec4 o;
void main(){ if(cut(vUv)) discard; o=vec4(1); }`;

const QUAD_VS = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.0-1.0,0,1); }`;

const LIGHT_FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
uniform sampler2D uPos, uNor, uAlb; uniform sampler2DShadow uShadow;
uniform mat4 uSunVP; uniform vec3 uL, uCol, uEye; uniform vec4 uHand; uniform float uTexel;
out vec4 o;
float seg(vec2 p, vec2 a, vec2 b, float ra, float rb){ vec2 d=b-a; float t=clamp(dot(p-a,d)/dot(d,d),0.0,1.0); return length(p-a-d*t)-mix(ra,rb,t); }
float handSdf(vec2 p){
  p/=0.82;
  // fingers lie together, as they do when smoothing; a gap shows only towards the tips
  float d = seg(p, vec2(0,-16), vec2(1,18), 33.0, 37.0);
  d=min(d, seg(p, vec2(-24,22), vec2(-31,70), 12.5, 9.5));
  d=min(d, seg(p, vec2(-7,30), vec2(-9,86), 13.0, 9.5));
  d=min(d, seg(p, vec2(11,29), vec2(13,82), 12.5, 9.5));
  d=min(d, seg(p, vec2(27,19), vec2(34,62), 11.0, 8.5));
  d=min(d, seg(p, vec2(-24,-22), vec2(-52,20), 17.0, 10.5));
  d=min(d, seg(p, vec2(2,-30), vec2(52,-200), 29.0, 40.0));
  return d;
}
void main(){
  ivec2 q=ivec2(gl_FragCoord.xy);
  vec4 P=texelFetch(uPos,q,0);
  if(P.w<0.5){ o=vec4(0); return; }
  vec4 N=texelFetch(uNor,q,0); vec4 A=texelFetch(uAlb,q,0);
  float nl=dot(N.xyz,uL);
  if(nl<=0.0){ o=vec4(0,0,0,1); return; }
  vec4 s=uSunVP*vec4(P.xyz + N.xyz*uTexel*1.3 + uL*uTexel*0.8, 1.0);
  vec3 c=s.xyz*0.5+0.5;
  float vis = (c.x<0.0||c.x>1.0||c.y<0.0||c.y>1.0) ? 1.0 : texture(uShadow, c);
  if(uHand.w>0.5 && P.z<uHand.z){
    vec3 h=P.xyz+uL*((uHand.z-P.z)/max(uL.z,0.05));
    vis*=smoothstep(-1.5,1.5,handSdf(h.xy-uHand.xy));
  }
  vec3 lin=pow(A.rgb, vec3(2.2));
  vec3 H=normalize(uL+normalize(uEye-P.xyz));
  float sp=A.a*pow(max(dot(N.xyz,H),0.0), N.w)*(N.w+2.0)*0.125;
  o=vec4((lin+sp*0.5)*uCol*nl*vis, 1.0);
}`;

const OUT_FS = `#version 300 es
precision highp float;
uniform sampler2D uAcc, uAlb, uPos; uniform float uExposure; uniform int uSS; uniform vec2 uRes;
out vec4 o;
vec3 tone(vec3 c){ c*=uExposure; vec3 k=vec3(0.82); return mix(c, k+(1.0-k)*(1.0-exp(-(c-k)/(1.0-k))), step(k,c)); }
void main(){
  ivec2 q=ivec2(gl_FragCoord.xy)*uSS;
  vec3 sum=vec3(0);
  for(int y=0;y<uSS;y++) for(int x=0;x<uSS;x++){
    ivec2 t=q+ivec2(x,y);
    vec4 a=texelFetch(uAcc,t,0);
    vec3 alb=pow(texelFetch(uAlb,t,0).rgb, vec3(2.2));
    // a little light bounced back up from the table and between the facets
    vec3 c=a.rgb + alb*vec3(0.05,0.042,0.035);
    if(texelFetch(uPos,t,0).w<0.5) c=vec3(0.02);
    sum+=tone(c);
  }
  vec2 v=gl_FragCoord.xy/uRes-0.5;
  o=vec4(pow(sum/float(uSS*uSS), vec3(1.0/2.2)) * (1.0-0.14*dot(v,v)), 1.0);
  o.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453)-0.5)/255.0;
}`;

export class View {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private geo: WebGLProgram;
  private depth: WebGLProgram;
  private light: WebGLProgram;
  private out: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private buffers = new Map<Mesh, WebGLBuffer>();
  private gbuf!: { fbo: WebGLFramebuffer; pos: WebGLTexture; nor: WebGLTexture; alb: WebGLTexture };
  private acc!: { fbo: WebGLFramebuffer; tex: WebGLTexture };
  private shadow: { fbo: WebGLFramebuffer; tex: WebGLTexture };
  private tex: Record<string, WebGLTexture> = {};
  private size = '';
  loose: number[] = new Array(12).fill(0);
  /** how deep the ridges of the height map stand */
  relief = 0.55;
  private static SM = 2048;

  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false })!;
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float targets');
    this.geo = this.program(GEO_VS, GEO_FS);
    this.depth = this.program(GEO_VS, DEPTH_FS);
    this.light = this.program(QUAD_VS, LIGHT_FS);
    this.out = this.program(QUAD_VS, OUT_FS);
    this.vao = gl.createVertexArray()!;
    const tex = this.texture(gl.DEPTH_COMPONENT32F, View.SM, View.SM, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    this.shadow = { fbo, tex };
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
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    return p;
  }

  private texture(format: number, w: number, h: number, filter: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** An image (top row at v = 0) with mipmaps. */
  setImage(name: 'uFull' | 'uBase' | 'uBase2' | 'uMask' | 'uCrease', src: TexImageSource | { data: Uint8Array; w: number; h: number }): void {
    const gl = this.gl;
    if (!this.tex[name]) this.tex[name] = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.tex[name]);
    if ('w' in src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, src.w, src.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }

  private resize(W: number, H: number, ss: number): void {
    const key = `${W}x${H}x${ss}`;
    if (key === this.size) return;
    this.size = key;
    const gl = this.gl;
    this.canvas.width = W;
    this.canvas.height = H;
    if (this.gbuf) {
      for (const t of [this.gbuf.pos, this.gbuf.nor, this.gbuf.alb, this.acc.tex]) gl.deleteTexture(t);
      gl.deleteFramebuffer(this.gbuf.fbo);
      gl.deleteFramebuffer(this.acc.fbo);
    }
    const w = W * ss;
    const h = H * ss;
    const pos = this.texture(gl.RGBA32F, w, h, gl.NEAREST);
    const nor = this.texture(gl.RGBA16F, w, h, gl.NEAREST);
    const alb = this.texture(gl.RGBA8, w, h, gl.NEAREST);
    const depth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT32F, w, h);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    [pos, nor, alb].forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
    this.gbuf = { fbo, pos, nor, alb };
    const tex = this.texture(gl.RGBA16F, w, h, gl.NEAREST);
    const afbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, afbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    this.acc = { fbo: afbo, tex };
  }

  private bindTextures(p: WebGLProgram, list: [string, WebGLTexture][]): void {
    const gl = this.gl;
    list.forEach(([name, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(gl.getUniformLocation(p, name), i);
    });
    gl.activeTexture(gl.TEXTURE0);
  }

  private drawMeshes(p: WebGLProgram, meshes: Mesh[]): void {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    this.bindTextures(p, (['uFull', 'uBase', 'uBase2', 'uMask', 'uCrease'] as const).map((n) => [n, this.tex[n]]));
    gl.uniform4fv(gl.getUniformLocation(p, 'uLoose[0]'), this.loose);
    for (const m of meshes) {
      let b = this.buffers.get(m);
      if (!b) {
        b = gl.createBuffer()!;
        this.buffers.set(m, b);
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, m.data, gl.STATIC_DRAW);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      [[0, 3, 0], [1, 3, 3], [2, 2, 6], [3, 1, 8]].forEach(([loc, size, off]) => {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, off * 4);
      });
      gl.uniform1i(gl.getUniformLocation(p, 'uKind'), m.kind);
      gl.uniform3fv(gl.getUniformLocation(p, 'uDisc'), m.disc ?? [0, 0, 0]);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
    }
  }

  render(s: Shot, W: number, H: number, ss = 2, samples = 56): void {
    this.resize(W, H, ss);
    const gl = this.gl;
    const w = W * ss;
    const h = H * ss;
    const vp = mul(persp(s.fov, W / H, 20, 4000), lookAt(s.eye, s.at, s.up ?? [0, 0, 1]));
    const U = (p: WebGLProgram, n: string) => gl.getUniformLocation(p, n);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.gbuf.fbo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.geo);
    gl.uniformMatrix4fv(U(this.geo, 'uVP'), false, vp);
    gl.uniform3fv(U(this.geo, 'uEye'), s.eye);
    gl.uniform1f(U(this.geo, 'uRelief'), this.relief);
    this.drawMeshes(this.geo, s.meshes);

    // light samples: the lamp (a disc about 4 degrees across) and the room (a cosine-weighted dome)
    const list: { dir: V3; col: V3 }[] = [];
    const nSun = Math.round(samples * 0.3);
    const sun = norm(s.sun);
    const a = norm(cross(sun, [0, 0, 1]));
    const b = cross(a, sun);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < nSun; i++) {
      const r = (s.spread ?? 0.075) * Math.sqrt((i + 0.5) / nSun);
      const t = i * golden;
      const d = norm([sun[0] + (a[0] * Math.cos(t) + b[0] * Math.sin(t)) * r, sun[1] + (a[1] * Math.cos(t) + b[1] * Math.sin(t)) * r, sun[2] + (a[2] * Math.cos(t) + b[2] * Math.sin(t)) * r]);
      const k = s.lamp / nSun / sun[2];
      list.push({ dir: d, col: [k * 1.06, k, k * 0.9] });
    }
    const nSky = samples - nSun;
    for (let i = 0; i < nSky; i++) {
      const u = (i + 0.5) / nSky;
      const r = Math.sqrt(u * 0.96);
      const t = i * golden * 1.0 + 1.7;
      const d: V3 = [r * Math.cos(t), r * Math.sin(t), Math.sqrt(1 - r * r)];
      const k = (1 - s.lamp) / nSky;
      list.push({ dir: d, col: [k * 0.94, k * 0.99, k * 1.08] });
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.acc.fbo);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const l of list) {
      const eye: V3 = [s.focus[0] + l.dir[0] * 700, s.focus[1] + l.dir[1] * 700, s.focus[2] + l.dir[2] * 700];
      const svp = mul(ortho(s.radius, 100, 1400), lookAt(eye, s.focus, Math.abs(l.dir[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1]));
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fbo);
      gl.viewport(0, 0, View.SM, View.SM);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.depth);
      gl.uniformMatrix4fv(U(this.depth, 'uVP'), false, svp);
      this.drawMeshes(this.depth, s.meshes);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.acc.fbo);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.light);
      this.bindTextures(this.light, [['uPos', this.gbuf.pos], ['uNor', this.gbuf.nor], ['uAlb', this.gbuf.alb], ['uShadow', this.shadow.tex]]);
      gl.uniformMatrix4fv(U(this.light, 'uSunVP'), false, svp);
      gl.uniform3fv(U(this.light, 'uL'), l.dir);
      gl.uniform3fv(U(this.light, 'uCol'), l.col);
      gl.uniform3fv(U(this.light, 'uEye'), s.eye);
      gl.uniform4f(U(this.light, 'uHand'), s.hand?.[0] ?? 0, s.hand?.[1] ?? 0, s.hand?.[2] ?? 0, s.hand ? 1 : 0);
      gl.uniform1f(U(this.light, 'uTexel'), (2 * s.radius) / View.SM);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // the shadow map must not stay bound for sampling while the next sample draws into it
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    gl.useProgram(this.out);
    this.bindTextures(this.out, [['uAcc', this.acc.tex], ['uAlb', this.gbuf.alb], ['uPos', this.gbuf.pos]]);
    gl.uniform1f(U(this.out, 'uExposure'), s.exposure);
    gl.uniform1i(U(this.out, 'uSS'), ss);
    gl.uniform2f(U(this.out, 'uRes'), W, H);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
  }

  /** Frees the vertex buffers of meshes that will not be drawn again. */
  drop(meshes: Mesh[]): void {
    for (const m of meshes) {
      const b = this.buffers.get(m);
      if (b) this.gl.deleteBuffer(b);
      this.buffers.delete(m);
    }
  }
}
