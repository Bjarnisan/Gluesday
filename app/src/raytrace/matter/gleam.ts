/**
 * What shiny things mirror in a photo besides the lamps (photo quality). The room of a photo is a soft haze that gives an eighth of the light, and
 * the window is a few hundred times brighter: with nothing in between, foil was black but for the facets that faced the window, and glue, tape and
 * stickers shone nowhere else. A real room by day has a second window further on, a ceiling that is lit from the first, and a lamp over the table.
 * Only the sharp part of a mirror's reflection sees them (as the room of the live picture, room.ts), so paper, shadows and colours stay as they are.
 */
export const GLEAM_WGSL = /* wgsl */ `
/** How much of the last bounce was a sharp mirror's. */
var<private> gleam: vec3f;
const GLEAM_WINDOW = 3.2;    // radiance; a white card shows about 0.7
const GLEAM_CEILING = 0.3;
const GLEAM_LAMP = 4.5;
fn gleamL(d: vec3f) -> vec3f {
  let Lt = scn.lights[0];
  if (P.lightCount == 0u || Lt.p1 != 1.0 || d.z <= 0.0) { return vec3f(0.0); }   // (only by day: 1 is a window, photo/light.ts SHAPE)
  let a = -normalize(Lt.dir.xy); let x = dot(d.xy, a); let y = dot(d.xy, vec2f(-a.y, a.x));   // x: towards the window
  // the ceiling, brightest near the window
  var L = vec3f(0.97, 1.0, 1.03) * GLEAM_CEILING * smoothstep(0.45, 0.8, d.z) * (0.65 + 0.35 * x);
  // the lamp, seen a little from below: what lies flat mirrors it to a camera that looks down steeply
  let l = normalize(vec3f(0.42, 0.30, 1.0)); let off = length(vec3f(x, y, d.z) - l); L += vec3f(1.02, 1.0, 0.95) * GLEAM_LAMP * (1.0 - smoothstep(0.125, 0.135, off)) * (1.0 - 25.0 * off * off);
  // the other window, in the same wall: panes, and a frame between
  for (var k = 0; k < 2; k++) {
    let turn = select(0.80, -1.75, k == 1); let c = cos(turn); let s = sin(turn); let ahead = x * c + y * s; if (ahead <= 0.05) { continue; }
    let q = vec2f((y * c - x * s) / ahead / 0.17, (d.z / ahead - 0.86) / 0.3);
    if (max(abs(q.x), abs(q.y)) < 1.0) { let bar = min(abs(q.x), abs(abs(q.y) - 0.34) * 1.5); L += select(vec3f(0.94, 1.0, 1.07), vec3f(0.05), bar < 0.06) * GLEAM_WINDOW * select(1.0, 0.6, k == 1); }
  }
  return L;
}
`;
