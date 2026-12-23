/**
 * EXPERIMENT (spill): the mug of cocoa on the desk, traced as a solid (distance field) from a camera above, so that it
 * can stand, rock and fall over. Its own small canvas pass, with its shadow on the desk and the card.
 */
import { releaseGpu, watchGpu } from '../gpu/loss';

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0,0,1); }`;

export const MUG_R = 30;
export const MUG_H = 66;

const FS = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 u_origin, u_look, u_pos, u_dir;
uniform float u_ppm, u_height, u_tip, u_spin, u_fill, u_time, u_lift;
const float R = ${MUG_R}.0, HH = ${MUG_H}.0;
const vec3 L = vec3(-0.40,-0.57,0.72);

mat3 rot(vec3 a, float t){ float c=cos(t), s=sin(t); return mat3(c) + s*mat3(0,a.z,-a.y, -a.z,0,a.x, a.y,-a.x,0) + (1.0-c)*outerProduct(a,a); }
mat3 toLocal; vec3 pivot;
vec3 local(vec3 p){
  vec3 q = toLocal*(p - pivot);
  return q + vec3(u_dir*R, 0.0);
}
float cyl(vec3 p, float r, float z0, float z1){
  vec2 d = vec2(length(p.xy)-r, abs(p.z-(z0+z1)*0.5)-(z1-z0)*0.5);
  return min(max(d.x,d.y),0.0) + length(max(d,0.0));
}
vec2 map(vec3 p){   // distance, material
  vec3 q = local(p);
  float c = cos(u_spin), s = sin(u_spin);
  vec3 hq = vec3(c*q.x + s*q.y, -s*q.x + c*q.y, q.z);
  float body = cyl(q, R-1.2, 0.0, HH-1.2) - 1.2;
  float inner = cyl(q, R-3.6, 7.0, HH+20.0);
  body = max(body, -inner);
  vec2 t = vec2(length(vec2(hq.x-R+2.0, hq.z-HH*0.52)) - 18.0, hq.y);
  float handle = max(length(vec2(t.x, t.y*0.62)) - 4.2, R-1.5-length(q.xy));
  float m = smin(body, handle);
  vec2 res = vec2(m, 1.0);
  float liquid = max(cyl(q, R-3.5, 6.0, HH), 0.0);
  // the cocoa's top stays level with the world while the mug leans
  float lv = max(cyl(q, R-3.5, 6.0, HH-1.0), local(p).z - (7.0 + (HH-19.0)*u_fill));
  if (u_fill > 0.01 && lv < res.x) res = vec2(lv, 2.0);
  return res;
}
vec3 normal(vec3 p){
  vec2 e = vec2(0.25,-0.25);
  return normalize(e.xyy*map(p+e.xyy).x + e.yyx*map(p+e.yyx).x + e.yxy*map(p+e.yxy).x + e.xxx*map(p+e.xxx).x);
}
float hs(vec2 i){ vec3 q=fract(vec3(i.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float a=hs(i), b=hs(i+vec2(1,0)), c=hs(i+vec2(0,1)), d=hs(i+vec2(1,1));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }

void main(){
  vec2 px = vec2(gl_FragCoord.x, u_height - gl_FragCoord.y);
  vec2 m = (px - u_origin)/u_ppm;
  vec3 eye = vec3(u_look, 620.0);
  vec3 rd = normalize(vec3(m, 0.0) - eye);
  vec3 axis = normalize(vec3(-u_dir.y, u_dir.x, 0.0));
  toLocal = rot(axis, -u_tip);
  // it rocks on the edge of its foot; lying down, its side rests on the desk
  pivot = vec3(u_pos + u_dir*R, u_lift);
  // bounding ball
  vec3 centre = pivot + rot(axis, u_tip)*vec3(-u_dir*R, HH*0.5);
  vec3 oc = eye - centre;
  float b = dot(oc, rd), cc = dot(oc,oc) - 62.0*62.0;
  float t = 0.0; vec2 hit = vec2(1e9, 0.0); bool got = false;
  if (b*b - cc > 0.0) {
    t = max(-b - sqrt(b*b-cc), 0.0);
    float far = -b + sqrt(b*b-cc);
    for (int i=0;i<110;i++) {
      hit = map(eye + rd*t);
      if (hit.x < 0.04) { got = true; break; }
      t += hit.x*0.9;
      if (t > far) break;
    }
  }
  vec4 res = vec4(0);
  // shadow on the desk
  {
    vec3 p = vec3(m, 0.3); float s = 1.0; float d = 2.0;
    vec3 ld = normalize(vec3(L.xy, L.z));
    vec3 co = p - centre; float bb = dot(co, ld), c2 = dot(co,co) - 66.0*66.0;
    if (bb*bb - c2 > 0.0) {
      d = max(-bb - sqrt(bb*bb-c2), 0.6);
      for (int i=0;i<60;i++) {
        float h = map(p + ld*d).x;
        s = min(s, 5.0*h/d);
        d += clamp(h, 0.7, 12.0);
        if (s < 0.0 || d > 160.0) break;
      }
    }
    float contact = 1.0 - smoothstep(0.0, 9.0, map(vec3(m, 1.5)).x);
    res.a = clamp((1.0 - clamp(s,0.0,1.0))*0.38 + contact*0.3, 0.0, 0.55);
    res.rgb = vec3(0.06,0.03,0.02)*res.a;
  }
  if (got) {
    vec3 p = eye + rd*t, n = normal(p), q = local(p);
    float diff = max(dot(n,L),0.0);
    vec3 col;
    vec3 ref = reflect(rd, n);
    float win = smoothstep(0.93,0.99, dot(ref, normalize(vec3(-0.45,-0.5,0.74))));
    if (hit.y < 1.5) {
      float rr = length(q.xy);
      // cream stoneware, a red dipped band, the inside plain
      col = vec3(0.93,0.89,0.80);
      float c = cos(u_spin), s = sin(u_spin);
      if (rr > R-2.0) {
        float band = smoothstep(0.7,-0.7, q.z - HH*0.62 - 2.5*vn(vec2(atan(q.y,q.x)*7.0, 1.0)));
        col = mix(col, vec3(0.66,0.11,0.09), band);
      }
      if (q.z > HH-2.2) col = mix(col, vec3(0.66,0.11,0.09), 0.9);
      col *= 0.96 + 0.08*vn(q.xy*0.9 + q.z*0.7);
      float ao = rr < R-3.0 ? 0.55 + 0.45*smoothstep(7.0, HH, q.z) : 1.0;
      col *= (0.52 + 0.55*diff)*ao;
      col += win*0.55 + pow(max(dot(ref,L),0.0),60.0)*0.5;
    } else {
      vec2 c = q.xy;
      float rr = length(c);
      float swirl = vn(c*0.1 + 3.0*vec2(vn(c*0.07+4.0), vn(c*0.07+19.0)));
      col = vec3(0.34,0.19,0.10)*(0.9+0.22*swirl);
      float foam = smoothstep(R-9.0 + 4.0*vn(c*0.16), R-3.8, rr) + 0.35*smoothstep(0.62,0.9,swirl);
      col = mix(col, vec3(0.70,0.53,0.37), clamp(foam,0.0,1.0)*(0.65+0.35*vn(c*1.3)));
      col *= 0.75 + 0.3*diff;
      col += win*0.5;
      col *= 0.45 + 0.55*smoothstep(0.1, 0.7, u_fill);
      // three marshmallows
      for (int i=0;i<(u_fill > 0.5 ? 3 : 0);i++) {
        vec2 at = vec2(i==0?-8.0:i==1?7.0:3.0, i==0?-3.0:i==1?-7.0:9.0);
        float a = float(i)*1.9 + 0.5;
        vec2 d = c - at; d = vec2(cos(a)*d.x+sin(a)*d.y, -sin(a)*d.x+cos(a)*d.y);
        float sd = length(max(abs(d)-vec2(2.4,2.9),0.0)) - 1.9;
        col *= 1.0 - 0.4*smoothstep(3.0,0.0,sd - dot(d,vec2(0.3,0.4)))*step(0.0,sd);
        if (sd < 0.0) col = vec3(0.98,0.95,0.9)*(1.0 - 0.14*smoothstep(-2.4,0.0,sd)*(1.0+dot(normalize(d+1e-4),vec2(0.6,0.8))));
      }
    }
    res = vec4(clamp(col,0.0,1.0), 1.0);
  }
  o = res;
}`.replace('vec2 map(vec3 p){', 'float smin(float a, float b){ float k=2.0; float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0); return mix(b,a,h)-k*h*(1.0-h); }\nvec2 map(vec3 p){');

export interface MugPose {
  /** foot centre, mm on the card's plane */
  x: number;
  y: number;
  /** which way it falls (unit) */
  dx: number;
  dy: number;
  tip: number;
  spin: number;
  fill: number;
  lift: number;
}

export class MugView {
  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;

  constructor() {
    watchGpu(this.canvas);
    const gl = this.canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error('WebGL is not available');
    this.gl = gl;
    const compile = (type: number, src: string): WebGLShader => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    this.prog = gl.createProgram()!;
    const vs = compile(gl.VERTEX_SHADER, VS), fs = compile(gl.FRAGMENT_SHADER, FS);
    gl.attachShader(this.prog, vs);
    gl.attachShader(this.prog, fs);
    gl.linkProgram(this.prog);
    if (!gl.getProgramParameter(this.prog, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(this.prog) || 'the mug could not be drawn');
  }

  draw(o: { width: number; height: number; origin: [number, number]; ppm: number; look: [number, number]; mug: MugPose }): void {
    const gl = this.gl;
    if (this.canvas.width !== o.width || this.canvas.height !== o.height) {
      this.canvas.width = o.width;
      this.canvas.height = o.height;
    }
    gl.useProgram(this.prog);
    const at = (name: string) => gl.getUniformLocation(this.prog, name);
    const { mug } = o;
    gl.uniform2f(at('u_origin'), ...o.origin);
    gl.uniform1f(at('u_ppm'), o.ppm);
    gl.uniform1f(at('u_height'), o.height);
    gl.uniform2f(at('u_look'), ...o.look);
    gl.uniform2f(at('u_pos'), mug.x, mug.y);
    gl.uniform2f(at('u_dir'), mug.dx, mug.dy);
    gl.uniform1f(at('u_tip'), mug.tip);
    gl.uniform1f(at('u_spin'), mug.spin);
    gl.uniform1f(at('u_fill'), mug.fill);
    gl.uniform1f(at('u_lift'), mug.lift);
    gl.viewport(0, 0, o.width, o.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // only round the mug: the rest of the desk costs nothing
    const reach = 170 * o.ppm;
    const cx = o.origin[0] + mug.x * o.ppm, cy = o.origin[1] + mug.y * o.ppm;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.floor(cx - reach), Math.floor(o.height - cy - reach), Math.ceil(reach * 2), Math.ceil(reach * 2));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  }

  dispose(): void {
    releaseGpu(this.gl.canvas);
  }
}
