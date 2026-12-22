/**
 * EXPERIMENT (snowflake): a small WebGL2 renderer for cut paper on a card under one warm lamp, with the lace shadow
 * (soft shadow map from the lamp, after exp/origami's render.ts).
 */
import type { V3 } from './geometry';
import { HALF, SENSE, WEDGE } from './geometry';

export const MODE = { paper: 0, card: 1, table: 2, steel: 3, plastic: 4, confetti: 5 } as const;

export interface Draw {
  /** 10 floats a vertex: position, normal, wedge coordinates, sheet coordinates. */
  v: Float32Array;
  mode: number;
  /** Paper / confetti: the wedge textures (after n bites, and after n + 1 for the piece that fell). */
  keepA?: number;
  keepB?: number;
  /** A cut in progress, wedge coordinates. */
  slit?: number[];
  /** A loose part of a fallen-apart flake: its label, and its turn about c then shift. */
  part?: { id: number; c: [number, number]; turn: number; move: V3 };
  /** Paper: how much each crease shows. */
  creases?: number[];
  dim?: number;
  noShadow?: boolean;
}
export interface Scene {
  eye: V3;
  at: V3;
  fov: number;
  lamp: V3;
  /** 0 = the room's light, 1 = the lamp alone, the room dark. */
  drama: number;
  draws: Draw[];
}

const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 w; layout(location=3) in vec2 s;
uniform mat4 vp; uniform vec4 part; uniform vec3 move;
out vec3 wp, wn; out vec2 wc, st;
void main(){
  vec3 q=p, m=n;
  if(part.w>0.){ float c=cos(part.z), sn=sin(part.z); mat2 R=mat2(c,sn,-sn,c);
    q.xy=R*(q.xy-part.xy)+part.xy; m.xy=R*m.xy; q+=move; }
  wp=q; wn=m; wc=w; st=s; gl_Position=vp*vec4(q,1.); }`;

const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 wp, wn; in vec2 wc, st;
uniform int mode, depthOnly; uniform vec3 eye, lamp; uniform float drama, dim;
uniform sampler2D keepA, keepB, card, labels; uniform highp sampler2D shadow; uniform mat4 lvp;
uniform vec2 slit[48]; uniform int nslit; uniform vec4 part; uniform float crease[12];
out vec4 o;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
const float NEAR=40., FAR=900.;
float far(float d){ return 2.*NEAR*FAR/(FAR+NEAR-(d*2.-1.)*(FAR-NEAR)); }
float lit(){
  vec4 lp=lvp*vec4(wp,1.); vec3 q=lp.xyz/lp.w*.5+.5;
  if(q.x<0.||q.x>1.||q.y<0.||q.y>1.||q.z>1.) return 1.;
  float me=far(q.z), bias=.7;
  float uvPerMm=1./(1.25*me);
  float ang=hash(gl_FragCoord.xy)*6.283, n=0., depth=0., sum=0.;
  for(int i=0;i<16;i++){ float a=ang+float(i)*2.39996, r=sqrt((float(i)+.5)/16.);
    float d=far(texture(shadow,q.xy+vec2(cos(a),sin(a))*r*5.*uvPerMm).r); if(d<me-bias){ n+=1.; depth+=d; } }
  if(n<.5) return 1.;
  float blk=depth/n;
  float soft=clamp(1.7*(me-blk)/blk, .25, 3.2)*uvPerMm;
  for(int i=0;i<32;i++){ float a=ang+float(i)*2.39996, r=sqrt((float(i)+.5)/32.);
    sum+=step(me-bias, far(texture(shadow,q.xy+vec2(cos(a),sin(a))*r*soft).r)); }
  return sum/32.;
}
float keepAt(sampler2D t, vec2 w){ return texture(t,(w-vec2(${WEDGE.x0}.,${WEDGE.y0}.))/vec2(${WEDGE.w}.,${WEDGE.h}.)).r; }
float sharp(float k){ return clamp((k-.5)/max(fwidth(k),.02)+.5,0.,1.); }
void main(){
  float alpha=1.;
  if(mode==0||mode==5){
    alpha=sharp(keepAt(keepA,wc));
    if(mode==5) alpha=sharp(keepAt(keepA,wc)-keepAt(keepB,wc));
    if(mode==5) alpha*=step(abs(wc.y), wc.x*${Math.tan(Math.PI / 12).toFixed(6)})*step(max(abs(st.x),abs(st.y)),${HALF}.);
    if(nslit>1){ float best=1e9;
      for(int i=0;i<nslit-1;i++){ vec2 a=slit[i], ab=slit[i+1]-a; float t=clamp(dot(wc-a,ab)/max(dot(ab,ab),1e-4),0.,1.);
        best=min(best,length(wc-a-ab*t)); }
      alpha*=smoothstep(.22,.42,best); }
    if(part.w>0.){ float id=floor(texture(labels,st/${2 * HALF}.+.5).r*255.+.5); if(id!=part.w) alpha=0.; }
    if(alpha<.01) discard;
    if(depthOnly==1){ if(alpha<.5) discard; }
  }
  if(depthOnly==1){ o=vec4(1); return; }
  vec3 N=normalize(wn), V=normalize(eye-wp), Ld=lamp-wp; float dist=length(Ld); vec3 L=Ld/dist;
  if(dot(N,V)<0.) N=-N;
  vec3 base; float spec=0., shine=1.;
  if(mode==0||mode==5){
    float fib=noise(st*2.6)*.45+noise(st*vec2(.55,3.4)+9.)*.35+noise(st*.13)*.2;
    base=vec3(.952,.937,.905)*(.955+.09*fib);
    vec2 g=vec2(noise(st*1.7+3.),noise(st*1.7+17.))-.5;
    float a=atan(st.y,st.x), k=floor(a/.5235988+.5), r=length(st);
    int i=int(mod(k,12.));
    float d=r*sin(a-k*.5235988), s=${'crease[i]'};
    float sense=float[12](${SENSE.map((s) => s.toFixed(1)).join(',')})[i];
    vec3 dp1=dFdx(wp), dp2=dFdy(wp); vec2 du1=dFdx(st), du2=dFdy(st); float det=du1.x*du2.y-du2.x*du1.y;
    if(abs(det)>1e-9){
      vec3 Tx=normalize((dp1*du2.y-dp2*du1.y)/det), Ty=normalize((dp2*du1.x-dp1*du2.x)/det);
      vec2 across=vec2(-sin(k*.5235988),cos(k*.5235988));
      float slope=sense*s*sign(d)*.55*exp(-abs(d)/2.3)*smoothstep(0.,.2,abs(d))*(.7+.6*noise(st*.4));
      vec2 tilt=g*.11-slope*across;
      N=normalize(N+tilt.x*Tx+tilt.y*Ty);
    }
    base=mix(base,vec3(1.),s*.35*smoothstep(.45,.05,abs(d))*step(0.,sense)*noise(st*2.));
    base*=1.-.1*s*exp(-d*d/.3)*step(sense,0.);
  } else if(mode==1){
    base=texture(card,st).rgb;
  } else if(mode==2){
    float gr=noise(vec2(wp.x*.012,wp.y*.22)+noise(wp.xy*.015)*3.)*.6+noise(vec2(wp.x*.05,wp.y*1.3))*.4;
    base=mix(vec3(.30,.18,.10),vec3(.47,.30,.17),gr);
  } else if(mode==3){ base=vec3(.36,.39,.43)*(.8+.35*noise(vec2(dot(wp.xy,vec2(.11,.07)),dot(wp.xy,vec2(-.5,.8))))); spec=.28; shine=40.; base*=.75+.6*noise(vec2(dot(wp.xy,vec2(.16,.1)),dot(wp.xy,vec2(-.03,.05)))); }
  else { base=vec3(.66,.09,.08); spec=.25; shine=22.; }
  float ndl=max(dot(N,L),0.);
  float sh=lit();
  float fall=clamp(pow(400./dist,1.4),.45,1.5);
  vec3 key=vec3(1.,.87,.67)*mix(1.0,1.08,drama)*mix(fall,min(fall,1.1),drama);
  vec3 amb=mix(vec3(.46,.45,.48),vec3(.21,.20,.27),drama)*(.9+.1*N.z);
  vec3 c=lin(base)*(amb+key*ndl*sh);
  // thin paper lets some of the lamp through
  if(mode==0) c+=lin(base)*vec3(1.,.62,.34)*.22*drama*max(dot(-N,L),0.);
  if(spec>0.){ vec3 H=normalize(L+V); c+=vec3(1.,.93,.82)*pow(max(dot(N,H),0.),shine)*spec*(.3+.7*sh) + base*.1*max(N.y+N.x*.5,0.); }
  // held up to the lamp: the rest of the room sinks away
  if(mode==1||mode==2) c*=1.-.45*drama*smoothstep(90.,330.,length(wp.xy));
  c*=dim;
  c=c/(1.+max(c-.8,0.)*.8);
  o=vec4(pow(c,vec3(1./2.2))+(hash(gl_FragCoord.xy+.5)-.5)/220., alpha);
}`;

type M4 = Float32Array;
const mul4 = (a: M4, b: M4): M4 => {
  const r = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) r[c * 4 + row] += a[k * 4 + row] * b[c * 4 + k];
  return r;
};
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function view(eye: V3, at: V3, up: V3): M4 {
  const z = norm([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]), x = norm(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}
const persp = (fov: number, asp: number, n: number, f: number): M4 => {
  const t = 1 / Math.tan((fov * Math.PI) / 360);
  return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
};

export function createRenderer(width: number, height: number, cardPic: TexImageSource) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true, alpha: false })!;
  const shader = (type: number, src: string): WebGLShader => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
  const u = (n: string) => gl.getUniformLocation(prog, n);

  const tex = (img: TexImageSource | ImageData, mips: boolean): WebGLTexture => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img as TexImageSource);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
    if (!mips) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const af = gl.getExtension('EXT_texture_filter_anisotropic');
    if (af && mips) gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  };
  const cardTex = tex(cardPic, true);
  const cache = new Map<TexImageSource | ImageData, WebGLTexture>();
  const texOf = (img: TexImageSource | ImageData, mips: boolean) => cache.get(img) ?? (cache.set(img, tex(img, mips)), cache.get(img)!);

  const SIZE = 2048;
  const depth = gl.createTexture();
  gl.activeTexture(gl.TEXTURE7);
  gl.bindTexture(gl.TEXTURE_2D, depth);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SIZE, SIZE);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);

  const vao = gl.createVertexArray();
  const buf = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  [[3, 0], [3, 3], [2, 6], [2, 8]].forEach(([size, off], i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, 40, off * 4);
  });

  const bind = (unit: number, t: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
  };

  return {
    canvas,
    render(s: Scene, keep: HTMLCanvasElement[], labels: ImageData | null): void {
      gl.useProgram(prog);
      gl.uniform1i(u('keepA'), 0);
      gl.uniform1i(u('keepB'), 1);
      gl.uniform1i(u('card'), 2);
      gl.uniform1i(u('shadow'), 3);
      gl.uniform1i(u('labels'), 4);
      gl.uniform3fv(u('eye'), s.eye);
      gl.uniform3fv(u('lamp'), s.lamp);
      gl.uniform1f(u('drama'), s.drama);
      const lvp = mul4(persp(64, 1, 40, 900), view(s.lamp, [0, 0, 0], [0, 1, 0]));
      const draw = (d: Draw, shadowPass: boolean) => {
        gl.uniform1i(u('mode'), d.mode);
        gl.uniform1f(u('dim'), d.dim ?? 1);
        if (d.keepA !== undefined) bind(0, texOf(keep[d.keepA], true));
        if (d.keepB !== undefined) bind(1, texOf(keep[d.keepB], true));
        bind(2, cardTex);
        if (d.part && labels) bind(4, texOf(labels, false));
        const p = d.part;
        gl.uniform4f(u('part'), p?.c[0] ?? 0, p?.c[1] ?? 0, p?.turn ?? 0, p?.id ?? 0);
        gl.uniform3fv(u('move'), p?.move ?? [0, 0, 0]);
        const n = Math.min(48, (d.slit?.length ?? 0) / 2);
        gl.uniform1i(u('nslit'), n);
        if (n > 1) gl.uniform2fv(u('slit'), d.slit!.slice(0, n * 2));
        gl.uniform1fv(u('crease'), d.creases ?? new Array(12).fill(0));
        const cut = d.mode === MODE.paper || d.mode === MODE.confetti;
        if (cut && !shadowPass) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        else gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        gl.bufferData(gl.ARRAY_BUFFER, d.v, gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, d.v.length / 10);
      };
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      // shadow map, seen from the lamp
      bind(3, cardTex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, SIZE, SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniform1i(u('depthOnly'), 1);
      gl.uniformMatrix4fv(u('vp'), false, lvp);
      gl.uniformMatrix4fv(u('lvp'), false, lvp);
      for (const d of s.draws) if (!d.noShadow) draw(d, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      bind(3, depth!);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0.05, 0.04, 0.04, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1i(u('depthOnly'), 0);
      gl.uniformMatrix4fv(u('vp'), false, mul4(persp(s.fov, width / height, 20, 3000), view(s.eye, s.at, [0, 1, 0])));
      for (const d of s.draws) draw(d, false);
    },
  };
}
