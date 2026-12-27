/**
 * What shiny things mirror in a photo besides the lamps (photo quality). The room of a photo is a soft haze that gives an eighth of the light, and
 * a lamp is hundreds of times brighter: with nothing in between, foil was black but for the facets that faced the lamp, and glue, tape and
 * stickers shone nowhere else. A real room by day has more windows further on, a ceiling that is lit from the first, and a lamp over the table.
 * By night there is what its own lamps light: the wall behind them, and the ceiling above. Nothing there is brighter than the lamps.
 * Only the sharp part of a mirror's reflection sees it (as the room of the live picture, room.ts), so paper, shadows and colours stay as they are.
 */
export const GLEAM_WGSL = /* wgsl */ `
/** How much of the last bounce was a sharp mirror's. */
var<private> gleam: vec3f;
/** The share of the ceiling it sees. (Glue mirrors 4 %: a bright ceiling, the same all over a bead, gave deep red twice the green it has, a grey veil.) */
var<private> gleamRoof: f32;
/** Glossy paper and stickers: never quite even, so what they mirror is drawn wide, sideways most. */
var<private> gleamWave: bool;
/** A glossy photo print (its clear coat mirrors the room as one soft, weak shape). */
var<private> gleamPrint: bool;
// (radiance; a white card shows about 0.7)
const GLEAM_WINDOW = 4.5;
const GLEAM_CEILING = 0.42;
const GLEAM_LAMP = 6.0;
const GLEAM_STREAK = 7.0;     // times what the flame gives a white card
const GLEAM_HEARTH = 4.0;
const GLEAM_ROOF = 1700.0;    // mm from the table to the ceiling
/**
 * The one window a glossy print shows: on the far side of the table, so a camera at the chair finds it and one straight above does not.
 * Its edges are soft and it has two panes: a mirrored window is known by its shape, and one with hard edges lay on the picture like
 * plastic film. Round it a faint glow of the whole far wall, so that black on a print is never pure black. (A print's coat in a
 * photo mirrors 1 to 2 % at these angles: 2.2 here lifts black to a dark grey, and hardly shows on light parts.)
 */
fn printGleam(d: vec3f) -> vec3f {
  let Lt = scn.lights[0];
  var tint = vec3f(0.96, 1.0, 1.05); var much = 1.0;
  if (Lt.p1 != 1.0) {   // (by night: the lamp's own colour on the wall, weaker)
    let c = scn.lights[0].rad; tint = c / max(max(c.x, max(c.y, c.z)), 1e-3); much = 0.6;
  }
  let W = vec3f(-0.10, -0.60, 0.79); let ex = normalize(cross(vec3f(0.0, 0.0, 1.0), W)); let ey = cross(W, ex);
  let ahead = dot(d, W); if (ahead <= 0.5) { return vec3f(0.0); }
  let q = vec2f(dot(d, ex), dot(d, ey)) / ahead;
  // (half as wide as high, the upper part a little brighter)
  let box = (1.0 - smoothstep(0.09, 0.19, abs(q.x))) * (1.0 - smoothstep(0.16, 0.30, abs(q.y)));
  let bar = 1.0 - 0.45 * (1.0 - smoothstep(0.004, 0.026, abs(q.x + 0.012)));
  let wall = 0.1 * smoothstep(0.55, 0.95, ahead);
  return tint * much * (2.2 * box * bar * (1.0 + 1.2 * q.y) + wall);
}
fn gleamL(o: vec3f, d: vec3f) -> vec3f {
  if (gleam.x + gleam.y + gleam.z <= 0.0 || P.lightCount == 0u || d.z <= 0.0) { return vec3f(0.0); }
  if (gleamPrint) { return printGleam(d); }
  let Lt = scn.lights[0]; var L = vec3f(0.0);
  if (Lt.p1 == 1.0) {   // (by day: photo/light.ts SHAPE)
    let a = -normalize(Lt.dir.xy); let x = dot(d.xy, a); let y = dot(d.xy, vec2f(-a.y, a.x));   // x: towards the window
    // the ceiling, brightest near the window
    L = vec3f(0.97, 1.0, 1.03) * GLEAM_CEILING * gleamRoof * smoothstep(0.45, 0.8, d.z) * (0.65 + 0.35 * x);
    // the lamp over the table: what lies flat mirrors it to a camera that looks down steeply
    let l = normalize(vec3f(0.42, 0.30, 1.0)); let off = length(vec3f(x, y, d.z) - l); L += vec3f(1.02, 1.0, 0.95) * GLEAM_LAMP * (1.0 - smoothstep(0.066, 0.074, off)) * (1.0 - 70.0 * off * off);
    // three narrow windows side by side in the same wall, and three behind. (One wide one lay over a whole piece of glossy paper, as an even veil: a mirrored window is known by its edge)
    for (var k = 0; k < 2; k++) {
      let turn = select(0.80, -1.75, k == 1); let c = cos(turn); let s = sin(turn); let ahead = x * c + y * s; if (ahead <= 0.05) { continue; }
      let q = vec2f((y * c - x * s) / ahead, (d.z / ahead - 0.86) / 0.3); let row = clamp(round(q.x / 0.17), -1.0, 1.0); let e = vec2f(abs(q.x - 0.17 * row) / 0.045, abs(q.y));
      if (max(e.x, e.y) < 1.0) { L += select(vec3f(0.94, 1.0, 1.07), vec3f(0.05), abs(e.y - 0.34) < 0.03) * GLEAM_WINDOW * select(1.0, 0.6, k == 1); }
    }
    return L;
  }
  for (var k = 0u; k < P.lightCount; k++) {
    let Q = scn.lights[k]; if (Q.kind > 0.5 || Q.p1 != 2.0) { continue; }
    // what it gives a white card, in its own colour
    let way = Q.center - o; let far = length(way); let to = way / far; let size = length(Q.u); let own = Q.rad * Q.area * max(0.0, -dot(Q.dir, to)) * max(0.0, to.z) / (PI * far * far);
    // the wall behind it (a hearth: all of its stones). On glue and tape narrower and weaker: spread wide it lay over flat glue as an even grey film
    let skin = gleamRoof < 0.5; L += own * select(1.5, 0.8, skin) * exp((dot(d, to) - 1.0) * select(1.0, 2.5, skin) * select(14.0, 6.0, size > 60.0));
    // a flame lights the wall right above it in a tall streak: that is what the waves of glossy paper catch of a candle, which itself stands too low
    if (size < 15.0) { let across = 1.0 - dot(normalize(d.xy + vec2f(1e-5)), normalize(way.xy + vec2f(1e-5))); L += own * GLEAM_STREAK * select(1.0, 0.2, skin) * exp(-across * select(32.0, 5.0, gleamWave)) * smoothstep(0.2, 0.45, d.z) * (1.0 - smoothstep(0.72, 0.93, d.z)); }
    // (a hearth is wider and further off: a glow on that side)
    if (gleamWave && size > 60.0) { L += own * GLEAM_HEARTH * exp((dot(normalize(d.xy + vec2f(1e-5)), normalize(way.xy)) - 1.0) * 2.5) * (1.0 - smoothstep(0.72, 0.93, d.z)); }
    // the ceiling: a lamp shade throws a round pool on it, a flame a soft glow
    let r = length(d.xy / d.z - way.xy / GLEAM_ROOF); L += own * gleamRoof * select(0.5 * exp(-r * r), 1.7 * (1.0 - smoothstep(0.40, 0.45, r)) * exp(-r * r), size > 15.0 && size < 60.0);
  }
  return L;
}
`;
