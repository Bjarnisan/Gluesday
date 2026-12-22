/**
 * WGSL of glitter (photo quality). A flake is a six-sided chip cut from plastic film with a skin of dyed aluminium: a small mirror, nearly
 * flat, that lies as it fell. No glint is painted: a chip that happens to send a lamp or the window to the eye is bright, the others show
 * the dim room, so most of a glittering sheet is dark.
 */
export const GLITTER_WGSL = /* wgsl */ `
/** The topmost chip at a point: how it leans (slope), its middle (mm), how deep it lies in the heap (0 = on top). */
struct Chip { on: bool, lean: vec2f, mid: vec2f, deep: f32 };
const CHIP_BOW = 0.09;     // slope from the middle of a chip to its rim: the film was wound on a roll
const CHIP_ROUGH = 0.045;  // GGX alpha of the metal
/** Chips strewn at random, 'layers' deep. fill: share of the places that have one. pic: material whose picture says where there are any (or NONE). */
fn chipAt(mm: vec2f, size: f32, seed: f32, layers: i32, fill: f32, lean: f32, pic: u32, q: vec2f, perMm: mat2x2f) -> Chip {
  for (var l = 0; l < layers; l++) {
    let turn = 0.7 + 1.9 * f32(l); let c = cos(turn); let s = sin(turn); let M = mat2x2f(c, s, -s, c);
    let g = M * mm / size + vec2f(37.3, 11.9) * f32(l); let id = floor(g); var top = -1.0; var best = Chip(false, vec2f(0.0), vec2f(0.0), f32(l));
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let o = id + vec2f(f32(i), f32(j)); let h = hash4(o + seed * vec2f(91.0, 173.0) + 13.0 * f32(l));
      if (h.w <= top) { continue; }
      let k = hash4(o * 1.7 + 5.3 + seed * 41.0 + 7.0 * f32(l)); let z = min(1.2, lean * 0.7071 * sqrt(-2.0 * log(1.0 - 0.999 * k.x))); let t = 2.0 * PI * k.y; let to = vec2f(cos(t), sin(t));
      // (a chip that leans looks narrow that way)
      let v0 = g - o - h.xy; let v = v0 + M * to * dot(v0 * M, to) * (sqrt(1.0 + z * z) - 1.0); let a = h.z * 1.0472; let r = abs(vec2f(cos(a) * v.x + sin(a) * v.y, cos(a) * v.y - sin(a) * v.x));
      if (max(r.y, 0.866 * r.x + 0.5 * r.y) > 0.5) { continue; }
      var there = fill; let mid = mm - (v0 * M) * size;
      if (pic != NONE) {
        let P0 = &scn.mats[pic]; let at = q + perMm * (mid - mm);
        if (any(at < vec2f(0.0)) || any(at > vec2f(1.0))) { continue; }
        there = min(1.0, 1.5 * textureSampleLevel(atlas, samp, (*P0).uv.xy + at * (*P0).uv.zw, (*P0).layer, 0.0).a);
      }
      if (k.z >= there) { continue; }
      top = h.w; best = Chip(true, z * to + CHIP_BOW * (k.w - 0.3) * 2.0 * (v * M), mid, f32(l));
    } }
    if (best.on) { return best; }
  }
  return Chip(false, vec2f(0.0), vec2f(0.0), f32(layers));
}
/** In a heap much of what a chip mirrors is the next chip, and that one's light in turn: this share comes back from all sides, in their colour. */
const CHIP_GLOW = 0.5;
/** The same for glitter card, where they lie flat in dyed glue, close together: the sheet has its colour, with sparks on it. */
const CARD_GLOW = 0.68;
/** Its share, 1 on average: one lies open and bright, the next in the shade of its neighbours. With the same for all, the card between the sparks was an even ground, like felt. */
fn cardShare(k: Chip) -> f32 { let h = hash4(floor(k.mid * 40.0) + 3.0).x; return (0.35 + 1.0 * h + select(0.0, 0.9, h > 0.88)) * pow(0.7, k.deep); }
const CARD_MEAN = 1.27;   // (makes up for the deeper ones)
/** What a chip of this colour mirrors: the metal through its dye, and the bare plastic over it. Deep in the heap it gets less light. */
fn chipMirrors(dye: vec3f, c: f32, deep: f32) -> vec3f { let skin = schlick(vec3f(0.04), c).x; return (skin + (1.0 - skin) * (1.0 - skin) * schlick(min(dye, vec3f(0.92)), c)) * pow(0.72, deep); }
/** How far one mm on the card is in the uv of a triangle (its two columns). */
fn uvPerMm(i: u32) -> mat2x2f {
  let T = tris[i]; let A = attrs[i]; let det = T.e1.x * T.e2.y - T.e2.x * T.e1.y; if (abs(det) < 1e-9) { return mat2x2f(0.0, 0.0, 0.0, 0.0); }
  let g1 = vec2f(A.u1 - A.u0, A.v1 - A.v0) / det; let g2 = vec2f(A.u2 - A.u0, A.v2 - A.v0) / det;
  return mat2x2f(g1 * T.e2.y - g2 * T.e1.y, g2 * T.e1.x - g1 * T.e2.x);
}
`;
