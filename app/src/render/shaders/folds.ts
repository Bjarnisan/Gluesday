/** The folds of a wrinkled sheet in the piece program (sheet/folds.ts, whose foldsAt this repeats from u_seedOff). */
import { FOLDS_AT_GLSL, FOLD_MARKS_GLSL, RAG_FROM, RAG_MM } from '../../sheet/folds';

export const FOLDS_GLSL = /* glsl */ `
uniform sampler2D u_folds;
uniform vec3 u_foldAmt;   // mean slope (0: the sheet has no folds), share of the finer folds, share of the cracks
uniform float u_foldMarks; // 1: the sheet has the mark 2
${FOLDS_AT_GLSL}
${FOLD_MARKS_GLSL}
vec4 foldPlace(vec2 size) {
  float turn = floor(8.0 * fract((u_seedOff.x + u_seedOff.y) / 71.0));
  float len = max(size.x, size.y), side = max(len, min(300.0, max(120.0, 1.35 * len)));
  vec2 ext = (int(turn) & 1) != 0 ? size.yx : size.xy;
  return vec4(0.5 + (fract(u_seedOff / vec2(47.0, 53.0)) - 0.5) * max(vec2(0.0), 1.0 - ext / side), turn, 1.0 / side);
}
float ragMost() { return ${RAG_MM.toFixed(1)} * max(0.0, u_foldAmt.x - ${RAG_FROM.toFixed(3)}); }
/** How far the edge has come in here, mm (sheet/foldRag.ts ragAt). */
float foldRag(vec2 local, vec2 size) {
  vec4 at = foldPlace(size);
  int turn = int(at.z);
  vec2 q = local;
  if ((turn & 1) != 0) q = q.yx;
  if ((turn & 2) != 0) q.x = -q.x;
  if ((turn & 4) != 0) q.y = -q.y;
  q = q * at.w + at.xy;
  bvec2 odd = bvec2((int(floor(q.x)) & 1) != 0, (int(floor(q.y)) & 1) != 0);
  q = fract(q);
  q = mix(q, 1.0 - q, vec2(odd));
  vec2 s = foldSlope(u_folds, q, 5.0);
  s = mix(s, -s, vec2(odd));
  return ${RAG_MM.toFixed(1)} * max(0.0, u_foldAmt.x - ${RAG_FROM.toFixed(3)}) * clamp(0.5 + 0.9 * (s.x + s.y), 0.0, 1.0);
}
/** local: mm from the middle of the sheet, y down; size: of the sheet, mm. Returns the slope (mm per mm) and how torn the print is. */
vec3 folds(vec2 local, vec2 size, float pixMm) {
  vec3 f = foldsUnder(u_folds, local, foldPlace(size), pixMm, u_foldAmt.y);
  return vec3(f.xy * u_foldAmt.x, f.z * u_foldAmt.z);
}
`;
