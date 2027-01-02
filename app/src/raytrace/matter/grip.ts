/**
 * Writing on the bumps one sees (photo). The film of a pen with a bite (build/marks/bite.ts) says what a full touch leaves and how hard the tip bore
 * down; here the sheet under it is asked how high it stands at that very point, by the same patterns that give it its light and shade: the
 * pebble of watercolour paper, the felt of toothed and smooth paper (felt.ts), a paper's own tile, and its fibres. The rest is `held` of bite.ts.
 */
import { GRIP } from '../../build/marks/bite';
import { FLAT, GRAPHITE, PRESSED_MOST } from '../skin';

/** Order of RtMaterial.grip.tool in the shader's table. */
export const GRIP_TOOLS = ['crayon', 'pencil', 'felt', 'rub'] as const;
const f = (v: number): string => v.toFixed(4);

/** matter row, nature: x the material of the sheet's face + 1 (0: none), y how rough it is to a pen, z the tool. */
export const GRIP_WGSL = /* wgsl */ `
/** The slope of a pen's groove where the ray went through its line (clear.ts meetClear); the paper below is turned by it (body.ts). */
var<private> pressedIn: vec2f;
const PRESS_LEVEL = ${FLAT.toFixed(6)}; const PRESS_MOST = ${(PRESSED_MOST / 0.98).toFixed(6)}; const LEAD_SHINE = ${(0.5 * GRAPHITE.shine).toFixed(4)};
/** How high the sheet stands at a point: mean 0, spread about 1. */
fn sheetHigh(ix: u32, p: vec2f, fine: f32) -> f32 {
  let M = matter[ix]; if (M.kind > 1.5 || M.kind < 0.5) { return 0.0; }
  var bumps = 0.0; var much = 1.0; let W = weaveOf(scn.mats[ix]);
  if (M.felt.x <= 0.0) { much = 0.0; }
  else if (M.felt.z < -0.5) { bumps = (pebbleAt(M, p).z + 0.21) / 0.35; }
  else {
    let smooth_ = M.felt.z > 0.5; let c = cos(M.nature.z); let s = sin(M.nature.z); let r = p + 53.0 * fract(M.seed * vec2f(9.17, 3.71)); var q = r;
    if (smooth_) { q = vec2f(c * r.x + s * r.y, c * r.y - s * r.x); let e = 5.0 * M.felt.y; q += 2.4 * M.felt.y * (vec2f(vnoise(q / e + 3.0), vnoise(q / e + 83.0)) - 0.5); }
    for (var k = 0; k < 4; k++) {
      let a = select(M.nature.z + 0.4 + 2.1 * f32(k), SMOOTH_TURN[k], smooth_); let u = vec2f(cos(a), sin(a)); let v = vec2f(-u.y, u.x);
      let l = M.felt.y * select(vec4f(0.5, 0.85, 1.5, 2.9)[k] * vec2f(1.2, 0.82), SMOOTH_SIZE[k] * vec2f(1.1, 0.91), smooth_);
      let n = vnoise(vec2f(dot(q, u), dot(q, v)) / l + 19.0 * f32(k));
      bumps += select(vec4f(0.6, 1.0, 0.7, 0.3)[k] * (n - 0.496) / 0.31, vec4f(0.7, 0.8, 0.4, 0.2)[k] * ((1.8 - 0.8 * n) * n - 0.656) / 0.27, smooth_);
    }
    much = select(1.0, 0.8, smooth_);
  }
  var own = 0.0; var its = 0.0;
  if (W.own) { let q = ownPlace(scn.mats[ix], p); own = pH(pTap(q, W.mm, W.tooth, 0.0).a) * W.a + pH(pTap(W.turn * q, W.mm * W.size, W.tooth, 0.0).a) * W.b; its = 0.9; }
  let hair = fine * select(0.6, 0.35, M.felt.z < -0.5);   // (a point goes over single fibres, a blunt stick hardly)
  let thread = clamp(matTap(M, p, 0.0).h / max(1e-5, M.sd * M.relief), -3.0, 3.0);
  return (much * bumps + its * own + hair * thread) / sqrt(much * much + its * its + hair * hair);
}
/** Dry colour catches on all that stands up, also on the knots of fibres that are 0.15 to 0.3 mm wide (on the large bumps alone it lay in flat islands, like mould). */
fn rubHigh(ix: u32, p: vec2f) -> f32 {
  let M = matter[ix]; let sd = max(1e-5, M.sd * M.relief);
  let knots = matTap(M, p, 4.8).h / (0.43 * sd); let strands = matTap(M, p, 3.2).h / (0.72 * sd);
  return 1.0 / (1.0 + exp(-1.7 * (0.24 * sheetHigh(ix, p, 0.5) + 0.3 * clamp(knots, -3.0, 3.0) + 0.64 * clamp(strands, -3.0, 3.0))));
}
const RUB_BREATH = 0.34; const RUB_MEAN = vec2f(1.06, 0.22);
fn gripHigh(ix: u32, p: vec2f, tool: f32) -> f32 { if (tool > 2.5) { return rubHigh(ix, p); } return 1.0 / (1.0 + exp(-1.7 * sheetHigh(ix, p, select(1.0, 1.7, tool == 1.0)))); }
/** build/marks/bite.ts held */
fn gripHeld(tool: f32, press: f32, rough: f32, high: f32) -> f32 {
  if (tool > 2.5) {
    // (dry colour that a hand left: most on the highest bumps, a breath over the hollows)
    let q = clamp(press * (${f(GRIP.rub[0])} - ${f(GRIP.rub[1])} * min(1.3, rough)), 0.0, 1.0); if (q <= 0.0) { return 0.0; }
    // (close up a photo shows more than two greys: the higher, the darker, up to the very top. As dark on average as Standard has it: RUB_MEAN)
    let breath = RUB_BREATH * q; let rest = max(1e-3, (q * (RUB_MEAN.x - RUB_MEAN.y * q) - breath) / (1.0 - breath)); let reach = min(1.0, 2.6 * rest);
    return breath + (1.0 - breath) * pow(clamp((high - 1.0 + reach) / reach, 0.0, 1.0), reach / rest - 1.0) * min(1.0, 8.0 * q);
  }
  let wet = tool > 1.5; let lead = tool > 0.5 && !wet;
  let q = clamp(press * (select(select(${f(GRIP.wax[0])}, ${f(GRIP.graphite[0])}, lead), ${f(GRIP.ink[0])}, wet) - select(select(${f(GRIP.wax[1])}, ${f(GRIP.graphite[1])}, lead), ${f(GRIP.ink[1])}, wet) * min(1.3, rough)), 0.0, 1.0);
  if (q <= 0.0) { return 0.0; }
  let soft = select(${f(GRIP.soft)}, ${f(GRIP.greySoft)}, lead); let on = smoothstep(1.0 - q - soft, 1.0 - q + soft, high) * min(1.0, 5.0 * q);
  if (wet) { return max(on * (1.0 + ${f(GRIP.pooled)} * rough * (0.5 - high)), ${f(GRIP.inkFilm)} * q); }
  return max(on * (${f(1 - GRIP.heap)} + ${f(GRIP.heap)} * clamp((high - 1.0 + q) / 0.45, 0.0, 1.0)), select(${f(GRIP.waxFilm)}, ${f(GRIP.graphiteFilm)}, lead) * q);
}
/** bite.ts onWaxStays: what of a felt pen's ink stays where wax is held. */
fn gripOnWax(wax: f32) -> f32 { return 1.0 - ${f(1 - GRIP.repels[2])} * smoothstep(${f(GRIP.repels[0])}, ${f(GRIP.repels[1])}, wax); }
`;
