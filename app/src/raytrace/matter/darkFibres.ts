/**
 * The threads one sees on dark paper (photo quality). Real black and dark coloured paper is full of them: short, curled, most of the sheet's own dye and only a little paler or deeper
 * than it, and they dip into the sheet and come up again. Only a few took no dye. (The hairs of nature.ts are few, long and thin, and on a dark sheet the paler colour they are mixed
 * towards is many times as bright as the sheet: they read as white hairs drawn on.) Measured on a scan of black paper at 8 dots a mm: some 100 threads in a square cm that are a
 * third or more paler than the sheet, 0.35 mm long in the middle one, hardly any over 1 mm.
 */
export const DARK_FIBRES_WGSL = /* wgsl */ `
/** 1: a dark sheet, 0: not one, by the colour of its dye (linear): of the paper and of the place (so neither the char of white paper nor a pale picture on dark card counts). Faces only. */
fn darkOf(M: Matter, paper: vec3f, here: vec3f) -> f32 { return min(darkSheet(M, paper), darkSheet(M, here)); }
fn darkSheet(M: Matter, col: vec3f) -> f32 { return (1.0 - smoothstep(DARK_FULL, DARK_NONE, dot(col, vec3f(0.2126, 0.7152, 0.0722)))) * select(0.0, 1.0, M.gloss > 0.31 && M.wall < 0.5); }
const DARK_FULL = 0.05; const DARK_NONE = 0.13;
/** x: how much paler (below 0: deeper) than the sheet, as a share of what one sees of it; y: an undyed thread here, 0..1. */
fn threads(M: Matter, p: vec2f, px: f32) -> vec2f {
  let q0 = p + 29.0 * fract(M.seed * vec2f(3.17, 8.43));
  var o = vec2f(0.0);
  // (a card with the mark fibredAs, PAP-076: nearer the sheet's own colour, more lengths, and by the sheet few or many of them; smooth card none)
  let mixed = M.nature.w < -0.5; let loose = -1.0 - M.nature.w;
  // (smooth card, which looseOf gives none, has a few all the same: a third of what there were, none of them white)
  let smooth_ = loose < 0.01;
  let many = select(0.85, 0.85 * select(0.67 * min(loose, 1.15), 0.33, smooth_) * (0.25 + 1.5 * smoothstep(0.35, 0.65, vnoise(q0 / 7.0 + 13.0))), mixed);
  // (each lies whole in its own square, and there are several squares laid over each other)
  for (var l = 0; l < 6; l++) {
    let t = 1.3 * f32(l) + 0.4; let size = 1.0 + 0.07 * f32(l); let q = mat2x2f(cos(t), sin(t), -sin(t), cos(t)) * q0 / size + vec2f(7.7, 3.9) * f32(l + 1); let id = floor(q);
    let h = hash4(id + 13.0 * f32(l) + 2.0); if (h.w > many) { continue; }
    let k = hash4(id * 1.9 + 5.0); let half_ = select(0.1 + 0.3 * k.x * k.x, 0.05 + 0.4 * k.x * k.x * k.x, mixed);
    let v = (q - id - 0.4 - 0.2 * h.xy) * size; let a = 6.2831853 * h.z; let u = vec2f(cos(a), sin(a));
    let along = dot(v, u) / half_; if (abs(along) >= 1.0) { continue; }
    // (bent one way, with a small wave in it)
    let across = dot(v, vec2f(-u.y, u.x)) - (k.y - 0.5) * 0.9 * half_ * (along * along - 0.33) - 0.014 * sin(6.0 * along + 6.0 * k.z);
    let wide = 0.04 + 0.04 * k.z; let w = max(wide, 0.6 * px); if (abs(across) > 2.5 * w) { continue; }
    let dips = 0.45 + 0.55 * smoothstep(0.25, 0.7, vnoise(vec2f(along * half_ / 0.11 + 40.0 * h.z, 9.0 * f32(l) + 0.5)));
    // (a thread finer than two dots of the picture fades, it does not sparkle)
    let much = exp(-across * across / (w * w)) * (1.0 - along * along) * dips * wide / w;
    let r = fract(h.w * 71.3);   // (which of them took no dye, which more than the sheet, which less)
    if (r < select(0.025, select(0.008, 0.0, smooth_), mixed)) { o.y += much * (0.5 + 0.5 * k.w); } else { o.x += much * select(select(-0.45, -0.3, mixed), select(0.4 + 0.7 * k.w * k.w, 0.22 + 0.85 * k.w * k.w * k.w * k.w, mixed), r < select(0.65, 0.78, mixed)); }
  }
  // (and under them the grain of those too fine and too many to tell apart. What a dot cannot show is left out)
  let turned = mat2x2f(0.8, 0.6, -0.6, 0.8) * q0;
  let grain = (vnoise(turned / 0.11 + 7.0) - 0.5) * min(1.0, 0.05 / max(px, 1e-4)) + 0.7 * (vnoise(q0 / 0.27 + 19.0) - 0.5) * min(1.0, 0.12 / max(px, 1e-4));
  // (more of the threads in some places than in others)
  return vec2f(o.x * (0.4 + 1.2 * vnoise(q0 / 2.7 + 61.0)) + GRAIN * grain, o.y);
}
/** The tone of the fibre on top (fibres.ts). The few pale ones of the coarse mat are 2 mm long and thin: on a dark sheet they too are many times as bright as it, ruled lines. */
fn darkTone(M: Matter, paper: vec3f, here: vec3f, t: f32) -> f32 { return mix(t, max(t, PALEST_DARK), darkOf(M, paper, here)); }
const PALEST_DARK = -0.45;
/** The colour of a dark sheet with its threads. What one sees of such a sheet is for a good part its sheen (M.f0), which the dye does not change: a thread is paler by that too. */
fn threaded(M: Matter, c: vec3f, dark: f32, p: vec2f, px: f32) -> vec3f {
  let f = threads(M, p, px); let lum = max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 1e-4);
  let tint = mix(vec3f(1.0), c / lum, 0.55);
  let o = max(c + dark * f.x * (lum + M.f0) * tint, 0.4 * c);
  return mix(o, o + UNDYED * select(0.7, 1.0, M.felt.w > 0.5), min(1.0, dark * f.y));
}
const GRAIN = 0.38;
const UNDYED = vec3f(0.085, 0.08, 0.072);
`;
