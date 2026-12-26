/**
 * GLSL main() of the hot-glue surface program (glueFS(6) in shaders.ts; included there).
 *
 * Hot glue is a thick, nearly clear gel: a thin transparent lens on the paper. The map (see
 * hotGlueCodec.ts) gives a signed distance D to the outline (G) and the thickness H (B), plus the
 * distance to thin strings (A), so the shader has a sub-texel accurate outline and a smooth height:
 *   - the paper shows through, shifted by refraction (a lens magnifies: the point seen under a
 *     pixel lies uphill of it), tinted by a Beer-law amber where the glue is thick, with a faint
 *     milky veil that grows with thickness,
 *   - broad soft and sharp specular lobes of the lamp, Fresnel weighted,
 *   - a thin bright rim just inside the outline on the lit side (refracted light entering the flank);
 *     the side away from the lamp only gets a faint darker refracted line, never an outline all round,
 *   - a soft contact shadow cast by the thickness (marched towards the lamp) and a little ambient
 *     occlusion hugging the outline,
 *   - newest glue (u_meet.x 3): instead of the contact shadow a soft one as long as the bead is high, on the side away from the
 *     lamp only, with a broken brighter line in it where light comes through the clear glue (hgCast),
 *   - tiny air bubbles trapped in thick glue, and the fine strings as pale glinting hairs.
 * It uses the helpers and uniforms declared by glueFS (mapAt, hAt, G_COMMON, G_LIGHT).
 */
import { HOT_DR, HOT_STR_TEXELS } from './hotGlueCodec';
import { ENV_SAMPLE, ENV_UNIFORMS } from '../render/shaders/environment';
import { DROP_LIGHT } from '../render/shaders/dropLight';

/**
 * Which light the hot glue gets. true: the droplet model (render/shaders/dropLight.ts, docs/DROPLETS.md): the lamp focused
 * under the crest, darker steep edges, no painted outline. false: the rim-line shading it replaces (kept to compare).
 * Shape, bubbles, strings, shadow and the room in the glass are the same either way.
 */
export const HOT_DROP_LIGHT = true;

export const HOT_GLUE_MAIN = /* glsl */ `
#define HG_DROP ${HOT_DROP_LIGHT ? 1 : 0}
${ENV_UNIFORMS}
${ENV_SAMPLE}
/** What the glossy bead mirrors: the baked room (skybox, windows, lamps, fairy lights) when there is one, else the plain room. */
uniform sampler2D u_char;      // the card's burn marks (burn/charTex.ts): R = how brown
uniform vec4 u_charRect;       // x0, y0, width, height in canvas px; width 0 = none
uniform vec2 u_meet;           // glue that takes up its paper (hotSim/meet.ts): x = 1 if it does (3: and it throws a soft shadow; 2 and 3: its foot goes by it everywhere, and the map's R says how much the paper drinks there), y = how much the paper drinks
#ifdef HG_OVER
/**
 * Glue that runs over the edges of pieces (hotSim/over.ts; a program of its own, only made when a card has such glue): the
 * height of its surface (R) and of what lies under it (G), mm over the bare card, on the map's cells. The surface is smooth
 * over an edge where the thickness jumps, so what is bright and dark goes by the surface.
 */
uniform highp sampler2D u_steps;
vec2 stepAt(vec2 t) { return texture(u_steps, t / u_size).rg; }
#endif
vec3 hgRoom(vec3 R, float sigma) {
  if (u_envOn > 0.5) return u_envM * envSample(R, sigma);
  return roomL(R) * 0.75;
}
const float HG_DR = ${HOT_DR.toFixed(4)};      // mm range of the distance code (G)
const float HG_SR = ${HOT_STR_TEXELS.toFixed(4)};   // texel range of the string distance code (A)
const float HG_BCELL = 1.6;                    // bubble cell (mm)

#if HG_DROP
/**
 * The finest unevenness of the skin, off while the lamp's focus is worked out: the focus goes by how sharply the surface
 * bends, and ripples this small bend it so hard that their regular spacing shows as a chessboard of light spots.
 */
float dlSkin = 1.0;
#define DL_FOCUS_BEGIN dlSkin = 0.0;
#define DL_FOCUS_END dlSkin = 1.0;
/** Thickness (mm) at a point of the map (mm, texel frame): the stored height, with a sharp edge at the contact angle. */
float dlH(vec2 pMm) {
  vec4 m = mapAt(pMm / u_mmPerTexel);
  float D = (m.g - 0.5) * (2.0 * HG_DR);
  // (the skin is never dead smooth: hundredths of a millimetre, which is what breaks a long highlight)
  float uneven = 1.0 + 0.09 * (vn(pMm * 0.55 + u_seed) - 0.5) + 0.05 * dlSkin * (vn(pMm * 1.5 + 7.0) - 0.5);
#ifdef HG_OVER
  // (over the level the glue has under it at THIS pixel: right in thickness here, and in slope everywhere)
  vec2 here = stepAt(v_tex), there = stepAt(pMm / u_mmPerTexel);
  float base = here.x - mapAt(v_tex).b * u_hmm;
  return min(there.x - base + m.b * u_hmm * (uneven - 1.0), there.y - base + max(D, 0.0) * 4.7);
#else
  return min(m.b * u_hmm * uneven, max(D, 0.0) * 4.7);   // tan 78 degrees
#endif
}
#ifdef HG_OVER
/**
 * Where the glue climbs or leaves an edge its surface bends hard along the bead as well, and the lamp's focus, right for a
 * bead that lies flat, turned the crest into a white line (a traced photo of the same glue has none): less focus the steeper
 * the level the glue lies at.
 */
float hgLevel(vec2 pMm) { vec2 t = pMm / u_mmPerTexel; return stepAt(t).x - mapAt(t).b * u_hmm; }
float hgFocus(vec2 q) {
  float s = length(vec2(hgLevel(q + vec2(0.5, 0.0)) - hgLevel(q - vec2(0.5, 0.0)), hgLevel(q + vec2(0.0, 0.5)) - hgLevel(q - vec2(0.0, 0.5))));
  return mix(4.5, 1.25, ss(0.2, 0.9, s));
}
#define DL_GAIN_MAX(q) hgFocus(q)
#endif
/** The lit card under that point (linear), from the copy of the target. */
vec3 dlPaper(vec2 pMm) {
  vec2 fc = gl_FragCoord.xy + u_t2t * (pMm / u_mmPerTexel - v_tex);
  return toLin(texture(u_backdrop, fc / u_targetSize).rgb);
}
${DROP_LIGHT}
#endif

/** Shadow of the glue's own thickness onto the card, by marching towards the lamp. */
float hgShadow(vec2 t, float h0, vec3 Lt) {
  float lxy = length(Lt.xy);
  if (lxy < 1e-3) return 0.0;
  vec2 d = Lt.xy / lxy;
  float tanE = max(Lt.z / lxy, 0.2);
  float reach = clamp(u_hmm / tanE, 0.4, 5.0);
  float occ = 0.0;
#ifdef HG_OVER
  vec2 at = stepAt(t);
  h0 = h0 > 0.01 ? at.x : at.y;
#endif
  for (int i = 1; i <= 7; i++) {
    float s = reach * float(i) / 7.0;
    float hq = hAt(t + d * s / u_mmPerTexel);
    float ray = h0 + s * tanE;
#ifdef HG_OVER
    float up = hq > 0.01 ? stepAt(t + d * s / u_mmPerTexel).x - hq : -1.0;
    ray -= up;
#endif
    float pen = 0.05 + 0.2 * s * (0.3 + u_soft);
    // thin film casts next to no shadow, a thick blob a soft one
    occ = max(occ, clamp((hq - ray) / pen, 0.0, 1.0) * (0.35 + 0.65 * ss(0.15, 1.1, hq)));
  }
  return occ;
}

/**
 * The soft shadow of a bead (GLU-NEW-1), 0..1: how much of the lamp the glue towards it hides from the paper here. Real beads of hot
 * glue, 1 to 4 mm high, throw one 2 to 3 mm wide on the side away from the lamp (video of glue on brown card, reference 06b); thin
 * glue none. It is as long as the bead is high (never longer than under a lamp 29 degrees up: a lamp overhead still leaves a little
 * of it) and its edge is the softer the further it falls. On a piece or beside one: by the heights of the surfaces (HG_OVER).
 */
float hgCast(vec2 t, float h0, vec3 Lt) {
  float lxy = length(Lt.xy);
  if (lxy < 1e-3) return 0.0;
  vec2 d = Lt.xy / lxy;
  float tanE = clamp(Lt.z / lxy, 0.3, 0.55);
  float reach = min(u_hmm / tanE, 4.0);
  float occ = 0.0;
#ifdef HG_OVER
  vec2 at = stepAt(t);
  h0 = h0 > 0.01 ? at.x : at.y;
#endif
  for (int i = 1; i <= 10; i++) {
    float s = reach * float(i) / 10.0;
    vec2 q = t + d * s / u_mmPerTexel;
    float hq = hAt(q);
    float high = hq - h0;
#ifdef HG_OVER
    // (how high its skin stands over this paper; never more than itself and a little: what a piece under it shades is the piece's own shadow)
    high = hq > 0.01 ? min(stepAt(q).x - h0, hq + 0.3) : -1.0;
#endif
    float over = high - s * tanE;
    float pen = 0.1 + s * (0.12 + 0.24 * u_soft);
    occ = max(occ, clamp(over / pen + 0.5, 0.0, 1.0) * ss(0.25, 0.9, hq));
  }
  return occ;
}

void main() {
  vec4 m = mapAt(v_tex);
  float tpmm = u_tpx / u_mmPerTexel;                 // target px per mm
  float D = (m.g - 0.5) * (2.0 * HG_DR);             // mm, positive inside the glue
  float H = m.b * u_hmm;                             // mm thick
  vec3 Lt = vec3(transpose(u_rot) * u_L.xy, u_L.z);
  // (newest glue: the paper beside it is shaded by hgCast, the glue itself as before)
  bool casts = u_meet.x > 2.5;
  float sh = casts && D < -1.0 / tpmm ? 0.0 : hgShadow(v_tex, H, Lt);
  float shaded = casts && D < 1.0 / tpmm ? hgCast(v_tex, H, Lt) : 0.0;
  if (m.g < 0.004 && m.a < 0.004 && sh < 0.004 && shaded < 0.004) discard;

  // surface slope: central differences over >= ~0.2 mm (the 8-bit height has ~0.01 mm steps)
  float e = max(0.2 / u_mmPerTexel, 0.9 / u_tpx);
  float hl = hAt(v_tex - vec2(e, 0.0)), hr = hAt(v_tex + vec2(e, 0.0));
  float hu = hAt(v_tex - vec2(0.0, e)), hd = hAt(v_tex + vec2(0.0, e));
#ifdef HG_OVER
  hl = stepAt(v_tex - vec2(e, 0.0)).x; hr = stepAt(v_tex + vec2(e, 0.0)).x;
  hu = stepAt(v_tex - vec2(0.0, e)).x; hd = stepAt(v_tex + vec2(0.0, e)).x;
#endif
  vec2 g = vec2(hr - hl, hd - hu) / (2.0 * e * u_mmPerTexel);   // uphill gradient, texel frame
  float gl = length(g);
  vec2 gdir = g / max(gl, 1e-4);
  // shading normals are steeper than the stored height slope: a real bead is a tall, round dome (owner: "looks very 2D")
  vec3 N = normalize(vec3(u_rot * (-g * 2.2), 1.0));
  vec2 pmm = v_tex * u_mmPerTexel + vec2(u_seed * 3.7, u_seed * 1.9);
  vec3 P = vec3(v_canvas / u_pxPerMm, H);
  vec3 V = normalize(u_cam - P);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  vec3 R = reflect(-V, N);
  vec2 fc = gl_FragCoord.xy;
  vec3 C = toLin(texture(u_backdrop, fc / u_targetSize).rgb);
  vec2 ldir = normalize(Lt.xy + vec2(1e-5));

  // ---- the glue body: the card seen through the lens
  float aa = 0.5 / tpmm;
  float cov = clamp(D / (2.0 * aa) + 0.5, 0.0, 1.0);
  cov = cov * cov * (3.0 - 2.0 * cov);
#if HG_DROP
  vec3 Cr = C;
  float onWhite = ss(0.45, 0.72, dot(Cr, vec3(0.2126, 0.7152, 0.0722)));
  float onDark = 1.0 - ss(0.06, 0.22, dot(Cr, vec3(0.2126, 0.7152, 0.0722)));
  float flank = ss(0.05, 0.7, gl);
  vec3 scat = toLin(vec3(0.95, 0.92, 0.82)) * (0.65 * diffuseL(vec3(0.0, 0.0, 1.0)) + 0.35 * diffuseL(N));
  DlMat mat;
  mat.ior = 1.49;
  // (on white card a clear bead all but disappears: less of its faint amber there, or it reads as cream)
  mat.sigA = vec3(0.008, 0.024, 0.08) * (1.0 - 0.7 * onWhite);
  mat.sigS = 0.012;
  mat.scatCol = vec3(0.95, 0.93, 0.86);
  mat.rough = 0.05;
  mat.contact = 0.8;
#ifdef HG_OVER
  // (where it hangs there is air under it: it does not wet the paper there)
  vec2 lies = stepAt(v_tex);
  float hangs = ss(0.08, 0.5, lies.x - lies.y - H);
  mat.contact *= 1.0 - hangs;
#endif
  DlLight lamp;
  lamp.L = normalize(Lt);
  float kd = dot(u_Lcol, vec3(0.333)) * u_int * max(lamp.L.z, 0.05), ad = dot(u_Acol, vec3(0.333)) * u_amb;
  lamp.key = kd / max(kd + ad, 1e-3);
  lamp.amb = 1.0 - lamp.key;
  lamp.lampR = mix(0.06, 0.3, u_soft);
  vec3 Vt = vec3(transpose(u_rot) * V.xy, V.z);
  // slopes over half a millimetre: closer taps show the map's cells through the refraction
  DlOut d = dlShade(v_tex * u_mmPerTexel, Vt, max(0.5, 1.0 / tpmm), mat, lamp, 0.5 * sh);
  vec3 gcol = d.col;
  // the room mirrored in the glass: on dark card half of its grey wash goes (the lamp's glint stays)
  DlLight roomOnly = lamp;
  roomOnly.key = 0.0;
  vec3 wash = dlFres(max(dot(N, V), 0.0), 0.039) * dlMirror(reflect(-Vt, normalize(vec3(transpose(u_rot) * N.xy, N.z))), mat.rough, roomOnly);
  gcol = max(gcol - wash * 0.55 * onDark, vec3(0.0));
  // on white card a thin grey line is what is left of the edge
  gcol *= 1.0 - 0.1 * onWhite * (1.0 - ss(0.0, 0.45, D));
  if (u_meet.x > 1.5) {
    // (photos and video of set glue on kraft, chipboard and cardboard: the glue runs out clear, so the thin rim shows the paper as it is;
    // right at the outline a line of about 0.2 mm where the fibres are soaked, half to two thirds as bright, broken and uneven, hardly
    // there on a coated sheet; and just inside it, away from the lamp, a thin bright one, light thrown down by the far flank)
    float drinks = m.r, uneven = vn(pmm * 0.85 + u_seed * 1.3), broken = 0.55 + 0.6 * vn(pmm * 0.6 + 11.0);
    float wide = max(0.09 + 0.09 * drinks * uneven, 0.7 / tpmm);
    gcol = mix(gcol, C * vec3(1.0, 0.985, 0.93), 0.8 * (1.0 - ss(0.15, 0.85, D)));
    gcol *= mix(vec3(1.0), vec3(0.9, 0.86, 0.76), drinks * (1.0 - ss(0.12, 0.3 + 0.9 * uneven, D)));
    float dark = (D - 0.55 * wide) / wide, caught = (D - 0.44) / 0.2, patchy = 0.25 + 0.75 * ss(0.3, 0.7, vn(pmm * 0.4 + 23.0));
    gcol *= 1.0 - (0.25 + 0.25 * drinks) * broken * exp(-dark * dark);
    gcol += C * 0.45 * patchy * (1.0 - sh) * exp(-caught * caught) * ss(0.1, 0.8, dot(gdir, ldir));
  } else if (u_meet.x > 0.5) {
    // (as in photos of set glue on board: where the thin rim soaked the fibres it is darker and warmer, wider here than
    // there; and a narrow dark line runs where the steep foot meets the paper, plainest away from the lamp, broken)
    float wide = vn(pmm * 0.8 + u_seed * 1.3);
    float rim = (1.0 - ss(0.2, 0.55 + 1.5 * wide * wide, D)) * u_meet.y;
    gcol *= mix(vec3(1.0), vec3(0.8, 0.75, 0.62), rim);
    float line = exp(-pow((D - 0.11) / 0.1, 2.0)) * (0.35 + 0.65 * ss(-0.5, 0.8, dot(gdir, ldir))) * clamp(0.25 + 1.5 * vn(pmm * 0.55 + 11.0), 0.0, 1.0);
    gcol *= 1.0 - (0.36 + 0.16 * u_meet.y) * line;
  }
  if (u_envOn > 0.5) {
    // (a gentle flank shows the window out of focus: no hard-edged patch of it)
    vec3 room = hgRoom(R, 0.04 + 0.2 * (1.0 - nv) + 0.2 * (1.0 - flank));
    // (only the heart of a window shows, fading off: in full, a flat flank facing one turns into a pale block)
    gcol = mix(gcol, room * room / (room + 4.0), 0.015 + 0.06 * flank);
    gcol += min(max(room - 1.0, 0.0), 0.6) * 0.04;
  }
#else
  // a real bead is a strong lens (owner's photo of clear hot glue on cardboard, REAL, 20 Dec): the card's grain and colour
  // under it are visibly shifted and magnified, a touch more for blue than red (dispersion)
  vec2 off = u_t2t * (g * (0.8 * H / u_mmPerTexel));
  vec3 Cr = vec3(
    toLin(texture(u_backdrop, (fc + off * 0.92) / u_targetSize).rgb).r,
    toLin(texture(u_backdrop, (fc + off) / u_targetSize).rgb).g,
    toLin(texture(u_backdrop, (fc + off * 1.08) / u_targetSize).rgb).b);
  // clear amber: the blue goes first (round trip through the glue)
  // (owner's photos: hot glue is almost colourless; a faint warmth only where it is thick)
  vec3 absorb = exp(-vec3(0.006, 0.026, 0.095) * (2.0 * H * (1.0 + 0.5 * gl)));
  // glue wets the fibres: the card looks a touch deeper under it
  vec3 body = satur(Cr, 1.0 + 0.12 * u_porosity) * (1.0 - 0.05 * u_porosity) * absorb;
  // milky veil: light scattered inside the gel
  // (on white paper clear glue all but disappears: glints and a thin grey line, no cream body)
  float onWhite = ss(0.45, 0.72, dot(Cr, vec3(0.2126, 0.7152, 0.0722)));
  body = mix(body, Cr * (1.0 - 0.03 * ss(0.2, 1.5, H)), 0.75 * onWhite);
  float veil = (0.035 + 0.10 * (1.0 - exp(-H / 1.1))) * (1.0 - 0.85 * onWhite);
  vec3 scat = toLin(vec3(0.95, 0.92, 0.82)) * (0.65 * diffuseL(vec3(0.0, 0.0, 1.0)) + 0.35 * diffuseL(N));
  // the room's colour tints the gel's inner scatter (a warm room warms it, a cool window cools it)
  if (u_envOn > 0.5) scat = mix(scat, scat * normalize(u_envM * envSample(N, 0.9) + 0.02) * 1.7, 0.85);
  body = mix(body, scat, veil);
  // light focused through the dome lands on the side away from the lamp
  float away = ss(0.1, 0.7, dot(gdir, ldir)) * ss(0.08, 0.45, gl);
  body += Cr * absorb * away * 0.14;

  // ---- reflections: a sharp glint and a broad soft lobe of the lamp, and the dim room
  float F = fres(nv, 0.045);
  // bright, sharp glints along the crest of the bead and its flanks (the photo's most obvious cue)
  // (with a room environment the room's own lamps and windows are in the map: the glint of the key lamp stays, the rest is
  // the skybox seen in the curved surface, sharper at the crest, blurrier on the flanks)
  vec3 room = hgRoom(R, 0.04 + 0.2 * (1.0 - nv));
  vec3 spec = specL(R, 0.018, 12.0) * 2.1 + specL(R, 0.075, 4.5) * 1.5 + specL(R, 0.22, 1.2) * 0.9 + room * 1.15;
  // dome shading: the flanks refract the dark surroundings in (darker), the crest focuses light (brighter), and the
  // side facing the lamp is brighter than the far side, so the bead reads as a round solid, not a flat decal
  float flank = ss(0.05, 0.7, gl);
  float lit = 0.5 + 0.5 * dot(-gdir, ldir) * flank;
  body *= (1.0 - 0.46 * flank) * (0.74 + 0.52 * lit);
  // thick middle: more body colour; a faint warm subsurface glow where the gel thins out towards the edge
  body *= 1.0 - 0.07 * ss(0.5, 2.5, H);
  body += (1.0 - onWhite) * scat * 0.09 * (1.0 - ss(0.05, 0.9, H)) * ss(0.0, 0.5, D) * (1.0 - ss(0.5, 1.5, D));
  body += Cr * absorb * (1.0 - flank) * ss(0.2, 1.0, H) * 0.22 * (1.0 - 0.9 * onWhite);
  vec3 gcol = body * (1.0 - F) + F * spec;
  // the room must SHOW in the bead (GLU-149): against a bright card the 4 % Fresnel image is invisible, so the curved flanks
  // carry more of the room's picture (its colour, its dark side) and its windows and lamps streak along them
  if (u_envOn > 0.5) {
    gcol = mix(gcol, room, 0.02 + 0.1 * flank);
    gcol += min(max(room - 1.0, 0.0), 0.6) * 0.04;
  }

  // ---- rim: refracted light entering the steep flank, bright on the lit side (not an outline all round)
  // (band edges at least ~1.5 px soft: a sharper band would alias into stair steps on a diagonal outline)
  float pxm = 1.0 / tpmm;
  float rimBand = ss(-0.5 * pxm, 0.04 + 0.8 * pxm, D) * (1.0 - ss(0.05 + 1.0 * pxm, 0.22 + 2.0 * pxm, D));
  float rimW = rimBand * (0.55 + 0.45 * ss(0.05, 0.4, gl));
  vec3 Nh = normalize(vec3(u_rot * (-gdir) * 0.85, 0.55));
  vec3 rimTone = toLin(vec3(0.94)) * diffuseL(Nh) * 1.1;
  // (on dark paper an even pale outline reads as a drawn line: there it only lights up where the edge faces the lamp)
  float onDark = 1.0 - ss(0.06, 0.22, dot(Cr, vec3(0.2126, 0.7152, 0.0722)));
  float rimLit = mix(1.0, 0.12 + 0.88 * ss(-0.2, 0.9, dot(-gdir, ldir)), onDark);
  gcol = mix(gcol, rimTone, 0.5 * rimW * rimLit);
  // the photo shows a pale line along both edges of the bead (light caught in the flank), fainter on the far side
  gcol = mix(gcol, toLin(vec3(0.95)) * diffuseL(vec3(0.0, 0.0, 1.0)), 0.22 * rimBand * rimLit);

#endif

  // ---- burnt: hot glue does not burn away; it browns, goes cloudy and boils full of bubbles
  float burnt = u_charRect.z > 0.0 ? ss(0.2, 0.9, textureLod(u_char, (v_canvas + (vec2(fbm3(pmm * 1.3 + 3.0), fbm3(pmm * 1.3 + 17.0)) - 0.5) * 3.0 * u_pxPerMm - u_charRect.xy) / u_charRect.zw, 0.0).r) : 0.0;
  if (burnt > 0.0) {
    float mott = fbm3(pmm * 0.9);
    vec3 brown = mix(vec3(0.42, 0.19, 0.035), vec3(0.11, 0.042, 0.012), ss(0.5, 0.95, burnt + 0.8 * (mott - 0.5)));
    float light = 0.45 + 0.75 * max(dot(N, normalize(Lt)), 0.0);
    gcol = mix(gcol, brown * light + specL(R, 0.05, 4.5) * 0.18, burnt * 0.97);
    // blisters: domes of two sizes, lit on the side of the lamp
    for (int k = 0; k < 2; k++) {
      float cell = k == 0 ? 1.5 : 0.75;
      vec4 bh = h42(floor(pmm / cell) + 71.0 + float(k) * 13.0 + floor(u_seed));
      if (bh.x > 0.55 * burnt) continue;
      float r = cell * (0.2 + 0.22 * bh.y);
      vec2 d = pmm - (floor(pmm / cell) * cell + r + (cell - 2.0 * r) * bh.zw);
      float in1 = ss(r + 0.5 / tpmm, r - 0.5 / tpmm, length(d));
      gcol *= 1.0 + in1 * (0.55 * dot(d / r, ldir) - 0.1);
      gcol += in1 * toLin(vec3(0.75, 0.5, 0.25)) * ss(0.45, 0.0, length(d / r - ldir * 0.45)) * 0.5;
    }
  }

  // ---- air bubbles trapped in thick glue
  float bw = ss(0.45, 0.85, H) * ss(4.0, 8.0, tpmm);
  if (bw > 0.0) {
    vec2 bi = floor(pmm / HG_BCELL);
    vec4 bh = h42(bi + 41.0 + floor(u_seed));
    if (bh.x < 0.09) {
      float r = 0.1 + 0.17 * bh.y * bh.y;
      vec2 c = (bi + (r + (HG_BCELL - 2.0 * r) * bh.zw) / HG_BCELL) * HG_BCELL;
      vec2 d = pmm - c;
      float dl = length(d);
      float px = 0.5 / tpmm;
      float rq = (dl - r * 0.86) / (0.16 * r + px);
      float ring = exp(-rq * rq) * smoothstep(0.0, 1.0, r * tpmm / 2.5);
      float inner = ss(r + px, r - px, dl);
      vec2 sp = pmm - (c + ldir * 0.38 * r);
      float spot = exp(-dot(sp, sp) / (0.035 * r * r + 1e-6)) * smoothstep(0.0, 1.0, r * tpmm / 2.5);
      gcol = mix(gcol, scat * 1.1, 0.4 * ring * bw);
      gcol *= 1.0 - 0.06 * inner * bw;
      gcol += u_Lcol * u_int * spot * 0.3 * bw;
    }
  }

  // ---- strings: very thin pale hairs lying on the card (A = distance code to the hair)
  vec3 strC = vec3(0.0);
  float sc = 0.0;
  if (m.a > 0.003) {
    // The code is a distance ramp over HG_SR texels. Bilinear filtering of a V shaped ramp reads up to
    // half a texel too far from the line, so the hair is drawn 1.4 texels wide (never thinner than a
    // pixel): a steady thread, not dashes. Everything here is in texels, so it holds at any map resolution.
    float ds = (1.0 - m.a) * HG_SR;                  // texels from the hair's centre line
    float hw = max(0.5 / u_tpx, 0.7);
    float thin = min(1.0, 0.1 / (2.0 * hw * u_mmPerTexel));   // a hair wider than ~0.1 mm gets fainter (same energy)
    float hi = clamp((hw - ds) * u_tpx + 0.5, 0.0, 1.0) * thin * min(1.0, 0.06 * tpmm / 0.9);
    float lo = min(1.0, m.a * 0.9) * thin;           // zoomed out the code is a mip average
    float q = 1.0 / (u_tpx * 2.0 * HG_SR);           // pixel footprint over the code's ramp
    sc = mix(hi, lo * 0.5, ss(0.5, 1.2, q));
    // a thread is a thin glass fibre: it scatters the room light all along (pale, steady) and glints here and there
    float glint = ss(0.4, 0.85, fbm3(pmm * vec2(1.7, 1.7) + 9.0));
    strC = toLin(vec3(0.97, 0.96, 0.92)) * diffuseL(vec3(0.0, 0.0, 1.0)) * 1.05 + u_Lcol * u_int * (0.08 + 0.2 * glint);
  }

  // ---- shadow and ambient occlusion on the card, a little of it through the glue itself
  float ao = 0.1 * exp(-max(-D, 0.0) / 0.28);
  vec3 Cbg = C * (1.0 - 0.32 * sh - ao);
  if (casts) {
    // as dark as the lamp has a share of the light (in the shadow the room still lights it, a little bluer), more here than there;
    // and a broken brighter line in it: light that went through the clear glue
    float kd = dot(u_Lcol, vec3(0.333)) * u_int * max(Lt.z, 0.05), ad = dot(u_Acol, vec3(0.333)) * u_amb;
    float line = (-D - 0.5) / 0.2;
    shaded *= 1.0 - 0.6 * exp(-line * line) * ss(0.3, 0.7, vn(pmm * 0.45 + 31.0));
    float deep = 1.0 * kd / max(kd + ad, 1e-3) * (0.75 + 0.5 * vn(pmm * 0.3 + 5.0));
    Cbg = C * (1.0 - min(deep, 0.72) * shaded * vec3(1.0, 0.97, 0.92) - 0.4 * ao);
  }
  gcol *= 1.0 - 0.12 * sh;
  vec3 col = mix(Cbg, gcol, cov);
  // the faintest thin edge line where the gel meets the card (meniscus), never a heavy outline
  float sg = 0.025 + 0.4 / tpmm;
  col *= 1.0 - 0.2 * float(1 - HG_DROP) * exp(-(D * D) / (2.0 * sg * sg));
  col = mix(col, strC, sc * 0.8);
  col = mix(C, col, clamp(u_opacity, 0.0, 1.0));
  o = vec4(toSrgb(col), 1.0);}`;

