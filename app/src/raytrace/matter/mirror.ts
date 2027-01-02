/**
 * The room as foil mirrors it in a photo (RND-229, cards with `Project.mirroredAs`).
 *
 * Foil has hardly a colour of its own: what one sees on it is the room. Before, a photo's foil saw a haze without edges, a pale ceiling all over
 * and soft spots, drawn wide by a rough skin: every place of it came out about as light as every other. Here a ray that leaves foil and
 * meets nothing of the card or the table goes on into a real, simple room: four walls and a ceiling round the table, as far away as the lamp of the photo
 * stands. They are as light as the lamps of the photo make them at that place (litAt), so the ceiling fades away from the window, the wall round a window is dark
 * and the wall behind a lamp glows. A shelf, a door, a cupboard and a few pictures stand in it, and whoever holds the camera, where the camera is.
 * The window or lamp itself, the card, the pieces beside the foil and the table are found by the ray itself, as they always were.
 *
 * Only what leaves a foil sees it. Lengths in mm, radiance as everywhere: a white card shows about 0.7.
 */
export const MIRROR_WGSL = /* wgsl */ `/*?mirror*/
/** This ray left a foil that mirrors the room. */
var<private> gleamFoil: bool;
const MIRROR_ROUGH = 0.07;   // GGX alpha of metallised paper: the edges of what it mirrors are soft, but they are there
const MIRROR_GLINT = 0.11;   // the same by lamp, and of coloured foil, whose dye is not quite level: the few glints of a dark sheet are drawn a little larger
const MIRROR_FLASH = 0.025;  // and by the flash of a phone: a light so small and strong shows how sharp the metal is. (With 0.07 every facet within 10 degrees of it was burnt out: half of a sheet.) By eye
const MIRROR_DYE = 0.25;     // coloured foil is bright metal under a clear dye. Its colour is saved as the sheet looks on the whole, dark folds and all; the metal
                             // itself mirrors more, in the same hue: its strongest colour to this power. Silver stays as it is
const MIRROR_CALM = 0.35;    // how much of the small unrest between the creases is left: a sheet mirrors one thing over some mm, then the next
const MIRROR_ROUND = 3.0;    // the turns between the creases are this much rounder: light runs over them, it does not jump
const MIRROR_BOW = 1.4;      // mm: a glued sheet is not level over some cm, so its ends see different parts of the room
/**
 * Is this foil, and is its sheet calmer than its creases say (MIRROR_CALM, MIRROR_ROUND)? By a window only. By lamp each small turn that faces the lamp is a glint,
 * and in a dark room the glints are most of what one sees of foil: calmed there, smooth silver came out an even dull grey.
 */
fn calmFoil() -> bool { return gleamFoil && scn.lights[0].p1 == 1.0; }
const MIRROR_SHADE = 0.3;    // of a lamp's light, what goes through its shade to the sides and back
const ROOM_ROOF = 1700.0;    // from the table to the ceiling
const ROOM_BACK = 0.22;      // light that has gone round in the room, of what a white card on the table gets (by lamp ROOM_DARK)
const ROOM_DARK = 0.015;     // one lamp does not fill a room: far from it there is next to nothing
const ROOM_LAMP = 0.35;      // and this much of what wallLit makes of the lamp's own light on the walls
/** What a white thing at q that faces n shows of the lamps of this photo. */
fn litAt(q: vec3f, n: vec3f) -> vec3f {
  var e = vec3f(0.0);
  for (var i = 0u; i < P.lightCount; i++) {
    let Q = scn.lights[i];
    if (Q.p1 < 0.0) { continue; }   // (the flash of a phone shines on the card, not on the room: that stays as dark as it is, and so does whoever holds it)
    if (Q.kind > 0.5) { e += 0.3 * Q.rad; continue; }   // (the sun lights no walls, but what it leaves on the floor does)
    let w = Q.center - q; let r2 = dot(w, w); let t = w / sqrt(max(r2, 1.0));
    // (a window shines only into the room; a lamp to all sides, though its shade keeps most of that back)
    e += Q.rad * (Q.area * select(max(0.0, -dot(Q.dir, t)), max(MIRROR_SHADE, -dot(Q.dir, t)), Q.p1 >= 2.0) * max(0.0, dot(n, t)) / (PI * r2 + Q.area));
  }
  return e;
}
/**
 * The same on a wall or the ceiling. photo/light.ts puts a lamp up to some metres off, so that its light goes evenly over the card, and over the room: every wall was about
 * as light as the card, and foil by lamp an even grey. A real lamp stands near, and its light is gone some way off. So what gets less than the card (own) gets less still,
 * and what gets more is held back to about twice that. (A window is where it would be.)
 */
fn wallLit(q: vec3f, n: vec3f, own: vec3f) -> vec3f { let e = litAt(q, n); if (scn.lights[0].p1 == 1.0) { return e; } let y = vec3f(0.2126, 0.7152, 0.0722); let k = dot(e, y) / max(dot(own, y), 1e-3); return ROOM_LAMP * e * k / ((0.6 + k) * (1.0 + 0.45 * k)); }
/** Does the ray pass within r of the line from a to b? How far off its middle it does, 0..1; 2 = it does not. */
fn meetsRod(o: vec3f, d: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 {
  let u = b - a; let w = o - a; let uu = dot(u, u); let ud = dot(u, d); let uw = dot(u, w); let dw = dot(d, w);
  let s = clamp((uw - ud * dw) / max(uu - ud * ud, 1e-3), 0.0, 1.0); let p = a + u * s; let t = dot(p - o, d);
  if (t <= 0.0) { return 2.0; }
  let off = length(o + d * t - p) / r; return select(2.0, off, off < 1.0);
}
/** Whoever holds the camera: a phone, two hands and arms, a head, a body in dark clothes. w: 1 = the ray meets them. */
fn holder(o: vec3f, d: vec3f, own: vec3f) -> vec4f {
  if (P.tilted < 0.5) { return vec4f(0.0); }
  let E = P.eye; let f = normalize(P.camFwd); let x = normalize(P.camRight); let y = normalize(P.camDown);
  let toMe = normalize(vec3f(y.xy + vec2f(0.0, 1e-4), 0.0)); let up = vec3f(0.0, 0.0, 1.0);
  let head = E - f * 330.0 + toMe * 60.0; let neck = head - up * 190.0 + toMe * 60.0;
  var hit = vec4f(0.0); var off: f32;
  off = meetsRod(o, d, neck - up * 40.0, neck - up * 480.0, 190.0); if (off < 1.5) { hit = vec4f(0.055, 0.06, 0.08, 1.0); }
  for (var i = 0; i < 2; i++) {
    let side = select(-1.0, 1.0, i == 1); let hand = E + x * side * 80.0 - f * 10.0; let elbow = neck + x * side * 270.0 - up * 260.0 - toMe * 90.0;
    off = meetsRod(o, d, elbow, neck + x * side * 190.0 - up * 30.0, 58.0); if (off < 1.5) { hit = vec4f(0.06, 0.065, 0.085, 1.0); }
    off = meetsRod(o, d, hand, elbow, 40.0); if (off < 1.5) { hit = vec4f(0.06, 0.065, 0.085, 1.0); }
    off = meetsRod(o, d, hand - x * side * 25.0, hand + y * 45.0, 24.0); if (off < 1.5) { hit = vec4f(0.45, 0.29, 0.22, 1.0); }
  }
  off = meetsRod(o, d, head + up * 30.0, head - up * 50.0, 88.0); if (off < 1.5) { hit = select(vec4f(0.45, 0.29, 0.22, 1.0), vec4f(0.05, 0.035, 0.025, 1.0), off > 0.72); }
  let c = dot(d, f); if (c < -1e-3) {
    let t = dot(E - o, f) / c; let q = o + d * t - E; let s = select(vec2f(75.0, 37.0), vec2f(37.0, 75.0), P.size.y > P.size.x);
    if (t > 0.0 && abs(dot(q, x)) < s.x && abs(dot(q, y)) < s.y) { hit = vec4f(0.03, 0.03, 0.035, 1.0); }
  }
  // (their front gets what comes back from the card and the table, and some of the lamps)
  return vec4f(hit.rgb * (0.35 * own + litAt(E, -d)), hit.w);
}
fn mirrorL(o: vec3f, d: vec3f) -> vec3f {
  let up = vec3f(0.0, 0.0, 1.0); let own = litAt(o, up);
  let me = holder(o, d, own); if (me.w > 0.0) { return me.rgb; }
  // the room, by the way to the main lamp: a towards it, b to the side
  let Lt = scn.lights[0]; let mid = P.view.xy + 0.5 * P.view.zw; let there = select(Lt.dir.xy * 2000.0, Lt.center.xy - mid, Lt.kind < 0.5);
  let far = max(length(there), 1.0); let a = there / far; let b = vec2f(-a.y, a.x); let day = Lt.p1 == 1.0;
  let roof = max(ROOM_ROOF, select(0.0, Lt.center.z + abs(Lt.v.z) + 120.0, Lt.kind < 0.5));
  let q0 = vec2f(dot(o.xy - mid, a), dot(o.xy - mid, b)); let e = vec2f(dot(d.xy, a), dot(d.xy, b));
  let wall = vec2f(select(-1500.0, far + select(800.0, 40.0, day), e.x > 0.0), select(-1900.0, 1050.0, e.y > 0.0));
  let tw = (wall - q0) / select(vec2f(1e-6), e, abs(e) > vec2f(1e-6)); let tz = (roof - o.z) / max(d.z, 1e-6);
  let t = min(tz, min(tw.x, tw.y)); let q = q0 + e * t; let z = o.z + d.z * t;
  let round_ = own * select(ROOM_DARK, ROOM_BACK, day); let at = vec3f(mid + a * q.x + b * q.y, z);
  if (t == tz) {
    // the ceiling, and a lamp that is not lit
    let off = length(q - vec2f(-260.0, 330.0)); let c = select(vec3f(0.80), vec3f(0.30, 0.28, 0.25), off < 170.0);
    return c * (round_ + wallLit(at, -up, own));
  }
  var n = vec2f(0.0); var s = 0.0; var c = vec3f(0.50, 0.485, 0.45) * mix(0.75, 1.0, smoothstep(0.0, 700.0, z)); var deep = 1.0;
  if (t == tw.x) {
    s = q.y; n = -a * sign(e.x);
    if (e.x > 0.0) {
      // curtains beside the window
      let edge = abs(s) - length(Lt.u); if (day && edge > 0.0 && edge < 320.0) { c = vec3f(0.34, 0.30, 0.25) * (0.8 + 0.2 * sin(s * 0.07)); }
    } else {
      // a dark cupboard, and pictures over it
      if (z < 980.0 && s > -900.0 && s < 700.0) { c = vec3f(0.15, 0.09, 0.05) * select(1.0, 0.3, abs(fract(s / 400.0) - 0.5) > 0.48); }
      else if (abs(z - 1330.0) < 190.0 && abs(fract(s / 620.0) - 0.5) < 0.33) { c = select(vec3f(0.10, 0.14, 0.20), vec3f(0.55, 0.50, 0.42), abs(z - 1330.0) < 120.0 && abs(fract(s / 620.0) - 0.5) < 0.2); }
    }
  } else {
    s = q.x; n = -b * sign(e.y);
    if (e.y > 0.0) {
      // shelves with books
      if (z < 1290.0 && s > -1250.0 && s < 650.0) {
        let row = z / 322.0; let book = hash4(vec2f(floor(s / 46.0) + 300.0, floor(row) + 7.0));
        c = select(book.x * book.x * mix(vec3f(0.55, 0.42, 0.33), vec3f(0.30, 0.38, 0.50), book.y), vec3f(0.02), fract(row) > 0.62 + 0.25 * book.z); if (fract(row) < 0.07) { c = vec3f(0.40, 0.30, 0.20); }
        deep = 0.7;
      }
    } else {
      // an open door to a dark hall, and a picture
      if (z < 1300.0 && s > -1000.0 && s < -150.0) { c = vec3f(0.05); } else if (z < 1370.0 && s > -1070.0 && s < -80.0) { c = vec3f(0.75); }
      else if (abs(z - 1000.0) < 240.0 && abs(s - 480.0) < 330.0) { c = vec3f(0.12, 0.10, 0.09); }
    }
  }
  return c * deep * (round_ + wallLit(at, vec3f(n, 0.0), own));
}
/*!*/`;
