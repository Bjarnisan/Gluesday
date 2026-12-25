/**
 * VHS and CRT looks for the card composite. OWNER: renderer agent.
 *
 * They are NOT branches inside PRESENT_FS / PRESENT_VIEW_FS: those programs stay byte for byte as they were (default output
 * bit-identical, the cold-compile gate of render-present untouched). PRESENT_LOOK_FS / PRESENT_LOOK_VIEW_FS are derived from
 * them by swapping the one place the card colour is fetched for screenLook(), and are only compiled and used while the
 * project's capture mode is VHS or CRT (Renderer.present). u_look picks the look (1 VHS, 2 CRT); at most 8 texture taps.
 */
import { HEADER } from './common';
import { PRESENT_FS, PRESENT_VIEW_FS } from './finish';
import { LOOK_OTHER } from './screenLookOther';
import { OSD_DOT_LINES, OSD_H, OSD_MARGIN_DOTS, OSD_PLAY_GAP_DOTS, OSD_W } from '../capture/osd';

const glf = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** Taps and look, shared by both composites. `lookTap(f)`: the frame colour at frame uv f (0..1 over the picture). */
const LOOK_COMMON = /* glsl */ `
uniform float u_look;       // 1 VHS, 2 CRT, 3 90s art, 4 Studio render, 5 old photo (screenLookOther.ts)
uniform vec4 u_lookA;       // VHS: bleed, wear, tracking, desat | CRT: scanlines, mask, curvature, glow
uniform vec4 u_lookB;       // CRT: vignette, reflections
uniform float u_lookLines;  // raster lines over the frame height
uniform float u_lookTime;   // seconds; 0 = still (exports, and the viewport unless the look animates)
uniform sampler2D u_osdTex; // on-screen display bitmap: R the dots, G their outline, one texel per font dot
uniform vec4 u_osdPlay;     // top-left block: width, height (dots), first texture row, stamp corner code; width 0 = none
uniform vec4 u_osdStamp;    // stamp block (default bottom-right), as above, last = size scale
float lkHash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
float lkY(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

// On-screen display (camcorder text), part of the signal: it is read by every tap, so it smears, jitters and curves with the picture.
vec2 g_lkPx;     // frame size in device px
float g_lkDot;   // one font dot in device px (a fixed fraction of the frame height)
vec2 osdFetch(vec2 p, vec2 org, vec3 blk, float dot1) {
  vec2 q = floor((p - org) / dot1);
  if (blk.x < 0.5 || q.x < 0.0 || q.y < 0.0 || q.x >= blk.x || q.y >= blk.y) return vec2(0.0);
  return textureLod(u_osdTex, (vec2(q.x, q.y + blk.z) + 0.5) / vec2(${glf(OSD_W)}, ${glf(OSD_H)}), 0.0).rg;
}
vec3 osdOver(vec2 f, vec3 c) {
  if (u_osdPlay.x + u_osdStamp.x < 0.5) return c;
  vec2 p = f * g_lkPx;
  float m = ${glf(OSD_MARGIN_DOTS)} * g_lkDot;
  vec2 a = osdFetch(p, vec2(m), u_osdPlay.xyz, g_lkDot);
  // stamp corner in u_osdPlay.w (0 bottom-right, 1 bottom-left, 2 top-right, 3 top-left), size scale in u_osdStamp.w; mirrors osdRect()
  float cc = u_osdPlay.w;
  // never wider than the frame inside its margins; a top stamp sits below PLAY (top-left always, top-right when it would run into it)
  float ds = g_lkDot * min(abs(u_osdStamp.w), max(g_lkPx.x - 2.0 * m, g_lkDot) / max(u_osdStamp.x * g_lkDot, 0.001));
  vec2 sz = u_osdStamp.xy * ds;
  float sx = (cc < 0.5 || (cc > 1.5 && cc < 2.5)) ? g_lkPx.x - m - sz.x : m;
  float playGap = (u_osdPlay.y + ${glf(OSD_PLAY_GAP_DOTS)}) * (u_osdPlay.x > 0.5 ? g_lkDot : 0.0);
  bool clash = cc > 2.5 || (cc > 1.5 && sx < m + (u_osdPlay.x + ${glf(OSD_PLAY_GAP_DOTS)}) * g_lkDot);
  float sy = cc > 1.5 ? m + (clash ? playGap : 0.0) : g_lkPx.y - m - sz.y;
  vec2 b = osdFetch(p, vec2(sx, sy), u_osdStamp.xyz, ds);
  c = mix(c, vec3(0.0), 0.7 * max(a.y, b.y));
  c = mix(c, vec3(0.96), a.x);
  return mix(c, vec3(1.0, 0.93, 0.62), b.x);
}
vec3 lookTap(vec2 f) { return osdOver(f, lookTapRaw(f)); }

// VHS: chroma smeared to the right (4 taps), a luma tap shifted per scan line (wobble), tape noise, a soft tracking bar
vec3 lookVhs(vec2 f) {
  float bleed = u_lookA.x, wear = u_lookA.y, trk = u_lookA.z, des = u_lookA.w;
  float tk = floor(u_lookTime * 12.0);       // 12 jitter steps a second; 0 while still: the picture is then bit for bit the still look
  float n = floor(f.y * u_lookLines);
  float h = lkHash(vec2(n, 7.0 + tk));
  float amt = smoothstep(0.0, 0.6, trk);   // tracking 0.22 (default) -> ~0.3 (visible when you look), 0.5 -> ~0.9
  float barY = fract(0.8 + u_lookTime * 0.025);   // the bar crosses the picture in 40 s; 0.8 while still
  float bd = abs(f.y - barY);
  bd = min(bd, 1.0 - bd);
  float bar = smoothstep(0.03 + 0.1 * trk, 0.0, bd) * amt;
  float jit = (h - 0.5) * wear * 0.006 + bar * (lkHash(vec2(n, 3.0)) - 0.5) * 0.04;
  vec3 c0 = lookTap(vec2(f.x + jit, f.y));
  float w = (0.0008 + bleed * 0.0055) * 1.4;
  vec3 cs = (lookTap(vec2(f.x + jit - w, f.y)) + lookTap(vec2(f.x + jit, f.y)) + lookTap(vec2(f.x + jit + w, f.y)) + lookTap(vec2(f.x + jit + 2.0 * w, f.y))) * 0.25;
  vec3 c = lkY(c0) + (cs - lkY(cs));
  c *= 1.0 + (h - 0.5) * wear * 0.12;
  float nz = lkHash(floor(vec2(f.x * u_lookLines * 1.3 + 31.0 * tk, n))) - 0.5;
  c += nz * (wear * 0.1 + bar * 0.25) + bar * 0.05;
  c = mix(vec3(lkY(c)), c, 1.0 - des);
  return clamp(c, 0.0, 1.0);
}

// CRT: barrel curvature, glow from 4 taps, scan lines, aperture mask (RGB triads), vignette, a glass sheen
vec3 lookCrt(vec2 f, vec2 px) {
  float scan = u_lookA.x, mask = u_lookA.y, curv = u_lookA.z, glow = u_lookA.w;
  vec2 p = f * 2.0 - 1.0;
  float k = curv * 0.1;
  p *= (1.0 + k * dot(p, p)) / (1.0 + 2.0 * k);   // corners stay put, the middle is magnified a little
  vec2 g = clamp(p * 0.5 + 0.5, 0.0, 1.0);
  vec3 c = lookTap(g);
  float r = 0.008;
  vec3 b = (lookTap(g + vec2(r, 0.0)) + lookTap(g - vec2(r, 0.0)) + lookTap(g + vec2(0.0, r)) + lookTap(g - vec2(0.0, r))) * 0.25;
  c += glow * 0.45 * max(b - 0.35, 0.0);
  float lum = lkY(c);
  float yl = g.y * u_lookLines;
  float ppl = px.y / u_lookLines;                   // device px per scan line: no moire when the lines are sub-pixel
  float dark = 0.5 - 0.5 * cos(6.2831853 * yl);
  c *= 1.0 - scan * 0.65 * dark * (1.0 - 0.5 * lum) * smoothstep(1.5, 3.5, ppl);
  float triads = u_lookLines * 1.3333;
  float ph = fract(g.x * triads) * 3.0;
  vec3 d = abs(fract(vec3(ph - 0.5, ph - 1.5, ph - 2.5) / 3.0 + 0.5) - 0.5) * 3.0;
  vec3 tri = clamp(1.5 - d, 0.0, 1.0) * 1.5;
  c *= mix(vec3(1.0), tri, mask * 0.8 * smoothstep(2.0, 5.0, px.x / triads));
  c *= 1.0 - u_lookB.x * dot(p, p) * 0.5;
  float sh = (f.x * 0.7 + (1.0 - f.y) * 0.3 - 0.25) / 0.18;
  c += u_lookB.y * 0.07 * exp(-sh * sh);
  return clamp(c, 0.0, 1.0);
}

${LOOK_OTHER}
// the camcorder's red recording dot, right of "REC" (u_lookB.w = the block's width in dots)
vec3 recDot(vec2 f, vec3 c) {
  if (u_lookB.w < 0.5) return c;
  vec2 at = vec2(${glf(OSD_MARGIN_DOTS)} + u_lookB.w + 5.5, ${glf(OSD_MARGIN_DOTS)} + 4.5) * g_lkDot;
  float a = clamp(3.5 * g_lkDot - length(f * g_lkPx - at) + 0.5, 0.0, 1.0);
  return mix(c, vec3(0.93, 0.08, 0.06), a);
}

vec3 screenLook(vec2 f, vec2 px) {
  g_lkPx = px;
  // (a minus stamp size: the dots are sized by the 4:3 picture a tape holds, not by a tall card's height; mirrors osdRect())
  g_lkDot = max((u_osdStamp.w < 0.0 ? min(px.y, 0.75 * px.x) : px.y) * ${glf(OSD_DOT_LINES)} / 480.0, 0.001);
  if (u_look > 4.5) return lookOld(f, px);
  if (u_look > 3.5) return lookStudio(f, px);
  if (u_look > 2.5) return lookRetro(f, px);
  return recDot(f, u_look > 1.5 ? lookCrt(f, px) : lookVhs(f));
}
`;

const LOOK_TAP_FS = /* glsl */ `
vec2 g_dx, g_dy;
// the mip footprint (frame uv) of the looks that average over their own pixel
void lookFootprint(vec2 df) {
  vec2 k = (u_frameRect.zw - u_frameRect.xy) / (u_texRect.zw - u_texRect.xy);
  g_dx = vec2(df.x * k.x, 0.0); g_dy = vec2(0.0, df.y * k.y);
}
vec3 lookTapRaw(vec2 f) {
  vec2 cp = u_frameRect.xy + f * (u_frameRect.zw - u_frameRect.xy);
  return textureGrad(u_tex, (cp - u_texRect.xy) / (u_texRect.zw - u_texRect.xy), g_dx, g_dy).rgb;
}
`;

// view frame: the region is resampled bilinearly (the pixel-exact texelFetch of the plain view program is not kept under a look)
const LOOK_TAP_VIEW = /* glsl */ `
void lookFootprint(vec2 df) {}
vec3 lookTapRaw(vec2 f) {
  vec2 dev = u_devOrigin + f * (u_frameRect.zw - u_frameRect.xy) * (u_zoom * u_dpr);
  return texture(u_tex, (dev * u_k - u_region.xy) / u_region.zw).rgb;
}
`;

function swap(src: string, from: string, to: string): string {
  if (src.split(from).length !== 2) throw new Error(`screenLook: expected exactly one ${JSON.stringify(from)} in the present shader`);
  return src.replace(from, () => to);
}

const LOOK_CALL = 'vec3 card = screenLook(clamp(fuv, 0.0, 1.0), fsz * (u_zoom * u_dpr));\n  o = vec4(card * a, a);';

/** The card composite (render/shaders/finish.ts PRESENT_FS) under a VHS or CRT look. */
export const PRESENT_LOOK_FS: string = (() => {
  let s = swap(PRESENT_FS, '  vec3 card = textureGrad(u_tex, tuv, dx, dy).rgb;\n', '  g_dx = dx; g_dy = dy;\n');
  s = swap(s, '  o = vec4(card * a, a);', `  ${LOOK_CALL}`);
  return swap(s, 'void main() {', `${LOOK_TAP_FS}${LOOK_COMMON}void main() {`);
})();

/** The card composite of the view frame (PRESENT_VIEW_FS) under a VHS or CRT look. */
export const PRESENT_LOOK_VIEW_FS: string = (() => {
  const a = PRESENT_VIEW_FS.indexOf('  vec3 card;\n');
  const b = PRESENT_VIEW_FS.indexOf('  vec2 cp = (dev / u_dpr - u_pan) / u_zoom;');
  if (a < 0 || b < a) throw new Error('screenLook: the view present shader changed shape');
  let s = PRESENT_VIEW_FS.slice(0, a) + PRESENT_VIEW_FS.slice(b);
  s = swap(s, '  o = vec4(card * a, a);', `  ${LOOK_CALL}`);
  return swap(s, 'void main() {', `${LOOK_TAP_VIEW}${LOOK_COMMON}void main() {`);
})();

/**
 * The look as a post pass over a finished, whole export frame (Renderer.renderToPixels): u_tex is the frame at its output
 * size (row 0 = the picture's top row), u_size its size in px. Same screenLook() as the viewport, so a VHS / CRT card exports
 * with the look it shows. The frame's own alpha is kept.
 */
export const LOOK_EXPORT_FS: string = `${HEADER}
out vec4 o;
uniform sampler2D u_tex;
uniform vec2 u_size;
void lookFootprint(vec2 df) {}
vec3 lookTapRaw(vec2 f) { return texture(u_tex, f).rgb; }
${LOOK_COMMON}
void main() {
  vec2 f = gl_FragCoord.xy / u_size;
  o = vec4(screenLook(clamp(f, 0.0, 1.0), u_size), texture(u_tex, f).a);
}`;

/** The uniform names the look programs add to the plain composite's (Renderer.present sets them from screenLookFor). */
export const SCREEN_LOOK_UNIFORMS = ['u_look', 'u_lookA', 'u_lookB', 'u_lookLines', 'u_lookTime', 'u_osdTex', 'u_osdPlay', 'u_osdStamp'] as const;
