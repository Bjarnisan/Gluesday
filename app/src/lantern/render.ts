/** EXPERIMENT (lantern): one pass that shows the card on a dark table by lamp light, by candle light from behind, or in the dark. */
import type { Maps } from './stack';

export const VIEW = { w: 1280, h: 960 };

export interface LightState {
  /** room lamp in front, 0..1 */
  lamp: number;
  /** candle behind, 1 = steady */
  candle: number;
  /** flame position, card uv */
  flame: [number, number];
  /** what is left in the glow-in-the-dark film, 0..1 */
  glow: number;
  seed: number;
}

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0,0,1); }`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D u_day, u_t, u_g, u_bloom;
uniform vec2 u_card, u_org, u_flame;
uniform float u_lamp, u_candle, u_glow, u_seed, u_expo, u_dist;
out vec4 o;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
vec3 toLin(vec3 c){ return mix(c/12.92, pow((c+0.055)/1.055, vec3(2.4)), step(0.04045,c)); }
vec3 toSrgb(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308,c)); }
vec3 wood(vec2 p){
  float plank = floor(p.y/230.0);
  float g = vn(vec2(p.x/340.0 + plank*7.0, p.y/9.0 + 2.0*vn(p/130.0)))*0.6 + vn(vec2(p.x/90.0, p.y/3.0))*0.4;
  vec3 c = mix(vec3(0.055,0.028,0.014), vec3(0.13,0.069,0.032), g);
  return c * (0.85+0.3*h21(vec2(plank,3.0))) * (1.0 - 0.5*smoothstep(3.0,0.0,abs(mod(p.y,230.0))));
}
void main(){
  vec2 px = vec2(gl_FragCoord.x, float(textureSize(u_day,0).y)*0.0 + ${VIEW.h}.0 - gl_FragCoord.y);
  vec2 q = px - u_org;
  vec2 uv = q / u_card;
  vec2 d2 = max(max(-q, q-u_card), 0.0);
  float outside = length(d2);
  float inCard = clamp(0.5 - (max(max(-q.x,q.x-u_card.x), max(-q.y,q.y-u_card.y))), 0.0, 1.0);
  vec3 candleCol = vec3(1.0, 0.56, 0.2);

  // ---- the light box behind: inverse square times cosine from the flame, plus what bounces about
  vec2 r = (uv - u_flame) * u_card;
  float fall = pow(u_dist*u_dist/(u_dist*u_dist + dot(r,r)), 1.5);
  float E = u_candle * (0.13 + 0.87*fall);

  // ---- table around the card
  vec2 sh = q - vec2(16.0, 22.0);
  float sd = length(max(max(-sh, sh-u_card), 0.0));
  vec3 table = wood(px);
  vec2 fromLamp = (px - vec2(150.0, -80.0)) / 1200.0;
  vec3 col = table * u_lamp * (1.35/(1.0+dot(fromLamp,fromLamp))) * (1.0 - 0.6*smoothstep(26.0,0.0,sd));
  // the candle stands behind the card: its light spills out over the table round the edges
  vec2 fl = u_org + u_flame*u_card;
  float reach = exp(-outside/70.0)*0.22 + exp(-length(px-fl - vec2(0, u_card.y*0.25))/300.0)*0.16;
  col += (table*0.9+0.004) * candleCol * u_candle * reach * smoothstep(0.0, 5.0, outside);
  col += table * vec3(0.0030,0.0040,0.0075);

  if (inCard > 0.0) {
    vec3 day = toLin(texture(u_day, uv).rgb);
    vec4 T = texture(u_t, uv);
    // what hangs behind moves against the flame
    vec4 G = texture(u_g, uv + (uv - u_flame) * 0.075);
    float leak = texture(u_g, uv).a;
    vec4 bl = texture(u_bloom, uv);
    float lampAt = u_lamp * (1.08 - 0.16*length(uv - vec2(0.2,0.1)));
    vec3 front = day * (lampAt + vec3(0.0030,0.0040,0.0072));
    vec3 through = T.rgb * texture(u_g, uv + (uv-u_flame)*0.075).rgb * candleCol * E * u_expo;
    through += vec3(1.0,0.62,0.26) * leak * E * 0.55;
    // the camera's halation round the bright openings, and their warm spill on the front of the card
    through += bl.rgb * candleCol * E * u_expo * 0.10 + day * bl.rgb * candleCol * E * min(u_expo, 2.5) * 0.35;
    vec3 lit = front + through * (1.0 - 0.8*u_lamp);
    vec3 glowCol = vec3(0.10, 0.75, 0.30);
    float speck = 0.8 + 0.4*vn(q/3.0);
    lit += glowCol * u_glow * (T.a * speck * 0.55 + bl.a * 0.35) * (1.0-u_lamp);
    col = mix(col, lit, inCard);
  }

  // shoulder: bright openings run to yellow-white like on a sensor
  vec3 over = max(col - 0.8, 0.0);
  col += vec3(0.0, 0.42*over.r + 0.05*over.g, 0.14*over.r + 0.2*over.g);
  col = mix(col, 1.0 - 0.2*exp(-(col-0.8)/0.2), step(0.8, col));
  vec3 s = toSrgb(clamp(col,0.0,1.0));
  float dark = 1.0 - clamp(u_lamp,0.0,1.0);
  s += (h21(px + u_seed*17.0) - 0.5) * (0.008 + 0.022*dark);
  s *= 1.0 - 0.18*dark*dot((px/vec2(${VIEW.w}.0,${VIEW.h}.0)-0.5), (px/vec2(${VIEW.w}.0,${VIEW.h}.0)-0.5))*2.0;
  o = vec4(s, 1.0);
}`;

export function makeRenderer(day: TexImageSource, cardW: number, cardH: number, maps: Maps, expo: number) {
  const canvas = document.createElement('canvas');
  canvas.width = VIEW.w;
  canvas.height = VIEW.h;
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true })!;
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const tex = (unit: number, name: string, upload: () => void) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    upload();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(prog, name), unit);
  };
  const float = (w: number, h: number, data: Float32Array) => () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, data);
  tex(0, 'u_day', () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, day));
  tex(1, 'u_t', float(maps.w, maps.h, maps.t));
  tex(2, 'u_g', float(maps.w, maps.h, maps.g));
  tex(3, 'u_bloom', float(maps.bloom.w, maps.bloom.h, maps.bloom.data));
  const u = (n: string) => gl.getUniformLocation(prog, n);
  gl.uniform2f(u('u_card'), cardW, cardH);
  gl.uniform2f(u('u_org'), Math.round((VIEW.w - cardW) / 2), Math.round((VIEW.h - cardH) / 2));
  gl.uniform1f(u('u_expo'), expo);
  gl.uniform1f(u('u_dist'), cardW * 0.4);
  return {
    canvas,
    draw(s: LightState) {
      gl.viewport(0, 0, VIEW.w, VIEW.h);
      gl.uniform1f(u('u_lamp'), s.lamp);
      gl.uniform1f(u('u_candle'), s.candle);
      gl.uniform2f(u('u_flame'), s.flame[0], s.flame[1]);
      gl.uniform1f(u('u_glow'), s.glow);
      gl.uniform1f(u('u_seed'), s.seed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.finish();
    },
  };
}
