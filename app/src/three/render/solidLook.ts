/**
 * Foam and glue: how the solids of the scene (scene3d/types.ts Solid3D) are drawn.
 *
 * Clear glue is drawn twice over the finished paper, without a picture of the scene behind it (three's transmission would cost a scene
 * render per pass): first it MULTIPLIES what is below by what gets through (tint, steep flanks, light gathered on the side away from the
 * lamp), then it ADDS what the glue itself sends to the eye: a milky veil and the reflections, both lit by litBy() as everything else.
 * Its shadow is as dense as the glue is thick or steep, so the paper below a clear bead stays bright.
 */
import * as THREE from 'three';
import type { Solid3D } from '../scene3d';
import { isGlueMesh, type GlueMesh } from '../scene3d/glueMesh';
import { craftLook } from './craftLook';
import { pomLook } from './pomLook';
import { strandLook } from './strandLook';
import { casterFor, type Look } from './look';
import { CLEAR_GLUE, FILM_GLUE, SET_GLUE, GLITTER_GLUE as GG, MILK_GLUE, type ClearGlue } from './markLook';
import { STREW, STREW_GLSL } from './glitterStrew';

/** vGlue: thickness mm, distance to the outline mm, haze or flakes, slope. gsBody: origin x, y, opacity, seed. */
const VARY = 'varying vec4 vGlue; varying vec3 vUp; varying vec3 vAt; uniform vec4 gsBody;';
const TOOLS = /* glsl */ `
float gsRamp(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float gsFresnel(float c) { return 0.039 + 0.961 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
`;

type Shader = THREE.WebGLProgramParametersWithUniforms;
const bodyOf = (m: GlueMesh) => ({ value: new THREE.Vector4(m.origin[0], m.origin[1], m.opacity, m.seed % 97) });

function vertex(sh: Shader, m: GlueMesh): void {
  sh.uniforms.gsBody = bodyOf(m);
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aGlue; varying vec4 vGlue; varying vec3 vUp; varying vec3 vAt;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlue = aGlue; vUp = normal; vAt = position;');
}

/**
 * three's direct light for glue. The lamp's own reflection is kept in gsGlint: litBy() leaves it out when the lamps are painted in the
 * room map, which is too soft for something as small and glossy as a bead (the painted glue keeps its glint too).
 * `inside`: light goes round inside clear glue, so its veil is lit from everywhere, not only from the side of the surface. `soft`: how
 * much of a broad soft reflection there is round the sharp glint. `more`: GLSL for each lamp.
 */
const direct = (inside: boolean, soft = 0, more = '') => /* glsl */ `#include <lights_physical_pars_fragment>
vec3 gsGlint = vec3(0.0);
int gsLight = 0;
void gsDirect(const in IncidentLight dl, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r) {
  vec3 keep = r.directDiffuse, spec = r.directSpecular;
  RE_Direct_Physical(dl, gp, gn, gv, cn, m, r);
  if (gsLight++ < gdLamps && gdLampSpec < 0.5) {
    gsGlint += r.directSpecular - spec;${inside ? `
    // round the sharp glint a broad soft one: the shade of the lamp, and glue that is never quite smooth
    PhysicalMaterial soft = m;
    soft.roughness = 0.42;
    gsGlint += ${soft.toFixed(3)} * dl.color * saturate(dot(gn, dl.direction)) * BRDF_GGX(dl.direction, gv, gn, soft);` : ''}${more}
  }${inside ? `
  vec3 up = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
  float w = 0.65 * saturate(dot(up, dl.direction)) + 0.35 * saturate(dot(gn, dl.direction));
  r.directDiffuse = keep + w * dl.color * BRDF_Lambert(m.diffuseContribution);` : ''}
}
#undef RE_Direct
#define RE_Direct gsDirect`;

const vec = (v: readonly number[]) => `vec3(${v.map((x) => x.toFixed(4)).join()})`;

/**
 * three frees a shader with its last material, and glue that is being dragged has a new mesh and look in each frame: the last few looks
 * are kept, so that none is compiled again meanwhile.
 */
const parked: THREE.Material[] = [];
export function park(...m: THREE.Material[]): void {
  parked.push(...m);
  while (parked.length > 16) parked.shift()!.dispose();
}
/** Before a renderer goes: three deletes a program with its last material only, so a look kept past that left its program behind. */
export function unpark(): void {
  for (const m of parked.splice(0)) m.dispose();
}

const linear = (c: readonly [number, number, number]) => new THREE.Color().setRGB(...c, THREE.LinearSRGBColorSpace);
/** (glue and a film at the same place lie at nearly the same height: what comes later wins) */
const NEARER = { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4 } as const;

/**
 * GLSL: the narrow rim of glue whose foot goes by its paper (GlueMesh.foot), as glue/hotGlueShader.ts and the photo (raytrace/matter/clear.ts footTone) have it.
 * vGlue.y: mm from the outline; side: how much its flank faces the lamp, -1..1.
 */
const rim = (drinks: number) => /* glsl */ `
  vec2 rq = vAt.xy * 0.9;
  float uneven = 0.5 + 0.25 * sin(rq.x * 1.7 + 1.3 * sin(rq.y * 1.1)) + 0.25 * sin(rq.y * 2.3 + 1.7 * sin(rq.x * 0.9 + 2.0));
  float wide = 0.1 + ${(0.09 * drinks).toFixed(3)} * uneven;
  float thinIn = 1.0 - gsRamp(0.12, 0.8, vGlue.y);
  T = mix(T, vec3(1.0, 0.985, 0.93), 0.7 * thinIn);
  float rx = (vGlue.y - 0.55 * wide) / wide;
  T *= 1.0 - ${(0.24 + 0.22 * drinks).toFixed(3)} * (0.55 + 0.6 * uneven) * exp(-rx * rx);
  T *= mix(vec3(1.0), vec3(0.9, 0.86, 0.76), ${drinks.toFixed(3)} * (1.0 - gsRamp(0.12, 0.3 + 0.9 * uneven, vGlue.y)));
  float cx = (vGlue.y - 0.44) / 0.2;
  T *= 1.0 + 0.45 * (0.25 + 0.75 * gsRamp(0.25, 0.75, 0.5 + 0.3 * sin(rq.x * 0.8 + 1.1 * sin(rq.y * 0.7)) + 0.2 * sin(rq.y * 1.3 + 0.8))) * exp(-cx * cx) * gsRamp(0.1, 0.8, -side);`;

function clearLook(s: Solid3D, m: GlueMesh, c: ClearGlue, pass: { value: number }): Look {
  const over = {
    ...NEARER, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  } as const;
  const through = new THREE.MeshPhysicalMaterial({ ...over, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor });
  through.onBeforeCompile = (sh) => {
    vertex(sh, m);
    sh.fragmentShader = /* glsl */ `
${VARY}
uniform vec4 gdKey;
${TOOLS}
void main() {
  vec3 N = normalize(vUp);
  vec3 V = normalize(cameraPosition - vAt);
  float t = max(vGlue.x, 0.0), slope = length(N.xy) / max(N.z, 0.05);
  vec3 T = exp(-${vec(c.absorb)} * t * (1.0 + 0.5 * min(slope, 2.0)));
  // a flank sends the eye sideways into the dimmer part of the room; the one towards the lamp sees its bright half
  float side = dot(N.xy / max(length(N.xy), 1e-4), normalize(gdKey.xy + vec2(1e-5)));
  float lit = gsRamp(-0.7, 0.9, side);
  T *= 1.0 - ${c.flank.toFixed(3)} * gsRamp(0.1, 1.3, slope) * mix(1.0, 0.4, lit);
  // light gathered by the dome lands on the side away from the lamp
  T *= 1.0 + 0.2 * gsRamp(0.0, 0.25, slope) * (1.0 - gsRamp(0.45, 1.0, slope)) * (1.0 - lit) * gsRamp(0.1, 0.7, t);
  T *= 1.0 - ${c.wet.toFixed(3)} * gsRamp(0.0, 0.05, t);
  float veil = ${c.veil[0].toFixed(3)} + ${c.veil[1].toFixed(3)} * (1.0 - exp(-t / 1.1));
  T *= (1.0 - veil) * (1.0 - gsFresnel(dot(N, V)));${m.foot === undefined ? '' : rim(m.foot)}
  gl_FragColor = vec4(mix(vec3(1.0), T, gsBody.z), 1.0);
}`;
  };
  through.customProgramCacheKey = () => `gluesday-glue-through-${m.look}${m.film ? '-film' : ''}${m.foot === undefined ? '' : `-foot${m.foot.toFixed(2)}`}`;

  const own = new THREE.MeshPhysicalMaterial({ ...over, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, color: linear(s.color), roughness: s.roughness, ior: s.ior });
  own.onBeforeCompile = (sh) => {
    vertex(sh, m);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${VARY}\n${TOOLS}`)
      .replace('#include <color_fragment>', /* glsl */ `
float gsVeil = ${c.veil[0].toFixed(3)} + ${c.veil[1].toFixed(3)} * (1.0 - exp(-max(vGlue.x, 0.0) / 1.1))${m.look === 'pva' ? ' + 0.05 * vGlue.z' : ''};
// a thin pale line where light is caught in a steep edge
gsVeil += ${c.rim.toFixed(3)} * gsRamp(0.0, 0.05, vGlue.y) * (1.0 - gsRamp(0.08, 0.32, vGlue.y)) * gsRamp(0.2, 0.9, vGlue.w);
diffuseColor.rgb *= gsVeil;`)
      .replace('#include <lights_physical_pars_fragment>', direct(true, c.soft))
      .replace('#include <opaque_fragment>', `outgoingLight = (outgoingLight - ${(1 - c.room).toFixed(3)} * reflectedLight.indirectSpecular + gsGlint) * gsBody.z;\n#include <opaque_fragment>`);
  };
  own.customProgramCacheKey = () => `gluesday-glue-own-${m.look}${m.film ? '-film' : ''}${m.foot === undefined ? '' : '-foot'}`;
  return { materials: [through, own], caster: glueCaster(pass, m), dispose: () => park(through, own) };
}

/** White glue still wet: opaque milk under a wet skin. */
function milkLook(s: Solid3D, m: GlueMesh, pass: { value: number }): Look {
  // (not whiter than the card: white glue is white because it lies there in a dome with a light and a dark side)
  const mat = new THREE.MeshPhysicalMaterial({ ...NEARER, color: linear(s.color).multiplyScalar(MILK_GLUE.tone), roughness: s.roughness, ior: s.ior, transparent: m.opacity < 1, opacity: m.opacity });
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
// (a dome of half a millimetre reads as one only with more slope than it has, as in the painted glue)
{ vec3 up = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz); float z = dot(normal, up); normal = normalize(up * max(z, 0.15) + ${MILK_GLUE.slope} * (normal - up * z)); }`)
      .replace('#include <lights_physical_pars_fragment>', direct(false))
      .replace('#include <opaque_fragment>', 'outgoingLight += gsGlint;\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'gluesday-glue-milk-2';
  return { materials: [mat], caster: glueCaster(pass, m), dispose: () => park(mat) };
}

/**
 * Flakes in clear gel, each a little coloured mirror of its own tilt; between them one sees the card, tinted by the gel. Most mirror the
 * dim room, a few the lamp: those are nearly white. (Numbers of the painted glue, glue/shaders.ts glitterFlakes.)
 */
function glitterLook(s: Solid3D, m: GlueMesh, pass: { value: number }): Look {
  if (m.sparse) return suspendedLook(s, m, pass);
  const mat = new THREE.MeshPhysicalMaterial({
    ...NEARER, color: linear(s.color), roughness: s.roughness, metalness: GG.metal, clearcoat: 1, clearcoatRoughness: 0.18, ior: s.ior, transparent: true, opacity: m.opacity,
  });
  mat.onBeforeCompile = (sh) => {
    vertex(sh, m);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
${VARY}
${TOOLS}
float gsShine = 0.0, metalnessFactor0 = ${GG.metal};
vec3 gsPale = vec3(1.0);
vec3 gsHash(vec2 q) { vec3 p = fract(vec3(q.xyx) * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
/** The flake at a point, the nearest of points strewn at 0.2 mm: three random numbers, distance squared. */
vec4 gsFlake(vec2 p) {
  vec2 c = floor(p);
  vec4 best = vec4(0.0, 0.0, 0.0, 9.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = c + vec2(i, j);
    vec2 d = o + 0.15 + 0.7 * gsHash(o + 0.37).xy - p;
    float q = dot(d, d);
    if (q < best.w) best = vec4(gsHash(o + 71.7), q);
  }
  return best;
}`)
      .replace('#include <color_fragment>', /* glsl */ `
// (seen from above a flank is short: the flakes run on down it)
vec4 gsF = gsFlake((vAt.xy - gsBody.xy - 0.2 * vUp.xy * vAt.z) / ${GG.flakeMm} + 2048.0 + gsBody.w);
float gsMirror = 1.0 - gsRamp(0.12, 0.27, gsF.w);
float gsDense = 0.45 + 0.55 * vGlue.z;
gsShine = gsMirror * gsDense;
gsPale = mix(diffuseColor.rgb, vec3(1.0), 0.45);
diffuseColor.rgb *= mix(${GG.between}, 1.0, gsMirror);
// flakes on the flank away from the lamp mirror the dark part of the room
diffuseColor.rgb *= mix(0.3, 0.85, gsRamp(-0.55, 0.15, dot(normalize(vUp).xy, normalize(gdKey.xy + vec2(1e-5)))));
diffuseColor.a *= gsRamp(0.0, 0.1, vGlue.y) * mix(${GG.cover[1]}, ${GG.cover[0]} * gsDense, gsMirror);${m.wet && !m.clear ? `
// still wet: seen through milk
diffuseColor.rgb = mix(diffuseColor.rgb, ${vec(GG.milk)}, ${GG.milkShare});
diffuseColor.a = gsRamp(0.0, 0.1, vGlue.y) * opacity;
metalnessFactor0 = ${GG.wetMetal};` : ''}`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = metalnessFactor0;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
normal = normalize(normal + gsMirror * (viewMatrix * vec4((gsF.xy - 0.5) * ${GG.tilt}, 0.0, 0.0)).xyz);`)
      .replace('#include <lights_physical_pars_fragment>', direct(false, 0, `
    // the gel over the flakes is a glossy dome: a broad pale sheen on the side of the lamp
    PhysicalMaterial gel = m;
    gel.roughness = 0.5;
    gel.specularColor = gel.specularColorBlended = vec3(0.04);
    gel.specularF90 = 1.0;
    gsGlint += ${m.wet && !m.clear ? '1.0' : '5.0'} * dl.color * saturate(dot(cn, dl.direction)) * BRDF_GGX(dl.direction, gv, cn, gel);
    // the flake that mirrors this lamp flashes
    float flash = smoothstep(cos(0.2), cos(0.17), dot(reflect(-gv, gn), dl.direction));
    gsGlint += ${m.wet && !m.clear ? '0.6' : '1.0'} * 7.0 * flash * gsShine * gsPale * dl.color * RECIPROCAL_PI;`))
      .replace('#include <opaque_fragment>', 'outgoingLight += gsGlint;\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => `gluesday-glue-glitter-2-${!!m.wet && !m.clear}`;
  return { materials: [mat], caster: glueCaster(pass, m), dispose: () => park(mat) };
}

/**
 * New glitter glue (laid.gel 2): one bead of clear gel with flakes suspended in it at three depths (glitterStrew.ts). The upper ones are
 * bright and sharp, the deeper ones dimmer, tinted and a little soft; they move against each other as the view turns. The smooth top
 * of the glue passes over them all, so its line of light lies above the flakes.
 */
function suspendedLook(s: Solid3D, m: GlueMesh, pass: { value: number }): Look {
  const mat = new THREE.MeshPhysicalMaterial({
    ...NEARER, color: linear(s.color), roughness: s.roughness, metalness: GG.metal, clearcoat: 1, clearcoatRoughness: 0.1, ior: s.ior, transparent: true, opacity: m.opacity,
  });
  const num = (x: number) => x.toFixed(4);
  const layer = (l: number) => `{
  float depth = vGlue.x * ${num(STREW.depth[l])};
  vec2 at = gsOn + gsInto * depth;
  vec4 h = strewFlake(at / ${num(GG.flakeMm)} + 2048.0 + gsBody.w, ${l}, ${num(GG.few)}, gsPx * ${num(1 + 0.8 * l)});
  float w = (1.0 - gsHit) * h.w * strewThere(${l}, vGlue.x) * ${num(STREW.solid[l])};
  if (w > 0.0) {
    // (the flakes on top throw their faint shadow on the deeper ones)
    float shaded = ${l === 0 ? '0.0' : `strewFlake((at + gsLamp * depth * 0.6) / ${num(GG.flakeMm)} + 2048.0 + gsBody.w, 0, ${num(GG.few)}, gsPx).w`};
    float flat_ = step(fract(h.x * 13.7 + h.y * 5.3), 0.5);
    gsHit += w; gsDim += w * ${num(STREW.dim[l])} * (1.0 - 0.3 * shaded); gsTint += w * ${num(STREW.tint[l])}; gsFlat += w * flat_; gsTilt += w * (h.xy - 0.5);
  }
}`;
  mat.onBeforeCompile = (sh) => {
    vertex(sh, m);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
${VARY}
${TOOLS}
${STREW_GLSL}
float gsShine = 0.0, metalnessFactor0 = 0.0;
vec3 gsPale = vec3(1.0);`)
      .replace('#include <color_fragment>', /* glsl */ `
// where the eye looks into the glue: a deeper flake is seen further along
vec3 gsSee = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
vec2 gsInto = -gsSee.xy / max(gsSee.z, 0.35) / 1.47;
vec2 gsLamp = normalize(gdKey.xy + vec2(1e-5)) * 0.7;
vec2 gsOn = vAt.xy - gsBody.xy;
float gsPx = min(0.7, max(length(dFdx(gsOn)), length(dFdy(gsOn))) / ${num(GG.flakeMm)});
vec3 gsHue = diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 1e-3);
float gsHit = 0.0, gsDim = 0.0, gsTint = 0.0, gsFlat = 0.0; vec2 gsTilt = vec2(0.0);
${[0, 1, 2].map(layer).join('\n')}
if (gsHit > 0.0) { gsDim /= gsHit; gsTint /= gsHit; gsFlat /= gsHit; gsTilt /= gsHit; }
// no flake at the very foot or on an upright side: none sticks out of the glue
gsHit *= gsRamp(0.03, 0.2, vGlue.y) * (1.0 - gsRamp(0.7, 0.93, length(normalize(vUp).xy)));
float gsDense = 0.45 + 0.55 * vGlue.z;
gsShine = gsHit * gsDim * gsDense;
gsPale = mix(diffuseColor.rgb, vec3(1.0), 0.45);
vec3 gsChip = diffuseColor.rgb * gsDim * mix(vec3(1.0), gsHue * 0.8, gsTint);
// about half lie flat enough to give a broad soft light: bright, not dirt
gsChip = mix(gsChip, vec3(0.9) * gsDim, 0.25 * gsFlat);
// flakes on the flank away from the lamp mirror the dark part of the room
gsChip *= mix(0.6, 0.9, gsRamp(-0.55, 0.15, dot(normalize(vUp).xy, normalize(gdKey.xy + vec2(1e-5)))));
// the glue itself: a faint body in the glitter's hue, deeper round its outline and where it turns down, so it reads as one bead
float gsRim = max(1.0 - gsRamp(0.04, 0.4, vGlue.y), gsRamp(0.5, 0.95, length(vUp.xy)));
float gsBodyA = ${num(GG.gelCover)} + 0.08 * (1.0 - min(gsHue.r, min(gsHue.g, gsHue.b))) + 0.08 * gsRim;
vec3 gsBodyC = gsHue * mix(0.24, 0.12, gsRim);
// and the faint shadow of the flakes on the paper, where the glue is thick enough to hold them over it
float gsUnder = strewFlake((gsOn + gsLamp * vGlue.x * 0.9) / ${num(GG.flakeMm)} + 2048.0 + gsBody.w, 0, ${num(GG.few)}, gsPx * 2.0).w * strewThere(1, vGlue.x);
gsBodyC *= 1.0 - 0.8 * gsUnder;
gsBodyA += 0.2 * gsUnder;
diffuseColor.rgb = mix(gsBodyC, gsChip, gsHit);
diffuseColor.a *= gsRamp(0.0, 0.06, vGlue.y) * mix(gsBodyA, ${num(GG.cover[0])}, gsHit);
metalnessFactor0 = ${num(GG.metal)} * gsHit * (1.0 - 0.65 * gsFlat);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = metalnessFactor0;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
normal = normalize(normal + gsHit * (viewMatrix * vec4(gsTilt * ${num(GG.tilt)}, 0.0, 0.0)).xyz);`)
      .replace('#include <lights_physical_pars_fragment>', direct(false, 0, `
    PhysicalMaterial gel = m;
    gel.roughness = ${num(GG.gelRough)};
    gel.specularColor = gel.specularColorBlended = vec3(0.04);
    gel.specularF90 = 1.0;
    gsGlint += 2.2 * dl.color * saturate(dot(cn, dl.direction)) * BRDF_GGX(dl.direction, gv, cn, gel);
    // the flake that mirrors this lamp flashes
    float flash = smoothstep(cos(0.2), cos(0.17), dot(reflect(-gv, gn), dl.direction));
    gsGlint += 7.0 * flash * gsShine * gsPale * dl.color * RECIPROCAL_PI;`))
      // (clear glue hides little, but its shine is not dimmed with it)
      .replace('#include <opaque_fragment>', 'outgoingLight += gsGlint;\ndiffuseColor.a = max(diffuseColor.a, saturate(dot(gsGlint, vec3(0.6))) * step(0.001, diffuseColor.a));\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'gluesday-glue-glitter-suspended';
  return { materials: [mat], caster: glueCaster(pass, m), dispose: () => park(mat) };
}

/** A hair of glue: pale, seen by the light it scatters. */
function threadLook(s: Solid3D, m: GlueMesh, pass: { value: number }): Look {
  const mat = new THREE.MeshPhysicalMaterial({ ...NEARER, color: linear(s.color), roughness: s.roughness, ior: s.ior, transparent: true, opacity: s.opacity * m.opacity, depthWrite: false });
  mat.customProgramCacheKey = () => (m.drawn ? 'gluesday-glue-thread-drawn' : 'gluesday-glue-thread');
  // (the thick foot of a drawn thread is as clear as the bead: one sees its rim and its shine, the rest is what lies under it)
  if (m.drawn) mat.onBeforeCompile = (sh) => {
    vertex(sh, m);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${VARY}\n${TOOLS}`)
      .replace('#include <opaque_fragment>', `float gsPale = clamp(vGlue.z, 0.0, 1.0), gsEdge = 1.0 - saturate(abs(dot(normal, normalize(vViewPosition))));
diffuseColor.a *= mix(0.1 + 0.4 * gsEdge * gsEdge, 1.0, gsPale);
diffuseColor.a = max(diffuseColor.a, (1.0 - gsPale) * saturate(0.8 * dot(reflectedLight.directSpecular + reflectedLight.indirectSpecular, vec3(0.6)))) * gsRamp(0.0, 1.0, vGlue.w);
#include <opaque_fragment>`);
  };
  return { materials: [mat], caster: glueCaster(pass, m), dispose: () => park(mat) };
}

/** How dense the shadow is, by vGlue. */
const DENSE: Record<GlueMesh['look'], string> = {
  hot: '0.06 * gsRamp(0.0, 0.3, vGlue.x) + 0.12 * (1.0 - exp(-vGlue.x)) + 0.3 * gsRamp(0.25, 1.4, vGlue.w)',
  pva: '0.05 * gsRamp(0.0, 0.3, vGlue.x) + 0.25 * gsRamp(0.25, 1.4, vGlue.w)',
  milk: '1.0',
  // (the card shows between the flakes, and light reaches it there)
  glitter: '0.55 * gsRamp(0.0, 0.1, vGlue.x)',
  thread: '0.5',
};

/**
 * New hot glue (GlueMesh.shade, GLU-172) throws a soft shadow beside it: so much of the lamp is taken where the flank that faces away from
 * the lamp is thick. Only that flank casts it (the underside keeps its own light share), so the paper under the clear bead, whose way to the
 * lamp goes out through the side that faces it, stays as bright as it was. It casts as if the glue stood \`reach\` times as thick: a bead's
 * own shadow ends under its rim, and the one seen beside a real bead (and in Standard) is some 2 mm wide.
 */
export const GLUE_SHADE = { share: 0.8, fromMm: 0.05, toMm: 0.5, awayFrom: 0.05, awayTo: 0.45, reach: 2.6, liftMm: 0.03 } as const;

/**
 * Shadow of glue: as many texels are open as light gets through there, others in each pass (golden-ratio steps, look.ts). Clear glue
 * takes a little everywhere and bends most of the light away where it is steep: a thin dark line round a bright middle.
 */
function glueCaster(pass: { value: number }, m: GlueMesh): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: m.shade ? THREE.DoubleSide : THREE.BackSide,
    colorWrite: false,
    uniforms: { gdPass: pass, gsBody: bodyOf(m) },
    // (vAway: how far this spot of the surface faces away from this lamp over the card; a point higher up is projected away from the lamp)
    vertexShader: `attribute vec4 aGlue; varying vec4 vGlue;${m.shade ? ' varying float vAway; varying float vDown;' : ''}
void main() {
  vGlue = aGlue;
  gl_Position = projectionMatrix * vec4(position, 1.0);${m.shade ? `
  if (-normal.z < 0.5) {
    // (where the raised spot's shadow falls, but only as high as the paper under the glue: the glue does not shade itself with it)
    vec4 high = projectionMatrix * vec4(position + vec3(0.0, 0.0, ${(GLUE_SHADE.reach - 1).toFixed(2)} * aGlue.x), 1.0);
    gl_Position = projectionMatrix * vec4(position.xy, position.z - aGlue.x + ${GLUE_SHADE.liftMm}, 1.0);
    // (no further out than a lamp 45 degrees up would throw it: a low second lamp else leaves a shadow that has come off the glue)
    vec4 own = projectionMatrix * vec4(position, 1.0);
    vec2 out_ = high.xy / high.w - own.xy / own.w;
    float mm = length(out_ / vec2(projectionMatrix[0][0], projectionMatrix[1][1]));
    out_ *= min(1.0, ${(GLUE_SHADE.reach - 1).toFixed(2)} * aGlue.x / max(mm, 1e-5));
    gl_Position.xy = (own.xy / own.w + out_) * gl_Position.w;
  }
  vec4 base = projectionMatrix * vec4(position, 1.0);
  vec4 up = projectionMatrix * vec4(position + vec3(0.0, 0.0, 1.0), 1.0);
  vec2 fromLamp = (up.xy / up.w - base.xy / base.w) / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  vAway = dot(normal.xy, fromLamp / max(length(fromLamp), 1e-5));
  vDown = -normal.z;` : ''}
}`,
    fragmentShader: `varying vec4 vGlue; uniform vec4 gsBody; uniform float gdPass;${m.shade ? ' varying float vAway; varying float vDown;' : ''}
${TOOLS}
void main() {
  float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))) + 0.61803399 * gdPass);
  float dense = ${m.sparse ? '0.25 * gsRamp(0.0, 0.1, vGlue.x)' : m.drawn ? '(0.15 + 0.35 * vGlue.z) * vGlue.w' : DENSE[m.look]};${m.shade ? `
  if (gl_FrontFacing && vDown < 0.5) dense = 0.0;
  if (vDown < 0.5) dense = max(dense, ${GLUE_SHADE.share} * gsRamp(${GLUE_SHADE.fromMm}, ${GLUE_SHADE.toMm.toFixed(2)}, vGlue.x) * gsRamp(${GLUE_SHADE.awayFrom}, ${GLUE_SHADE.awayTo}, vAway));` : ''}
  if (n >= dense * gsBody.z) discard;
  gl_FragColor = vec4(1.0);
}`,
  });
}

export function solidLook(s: Solid3D, pass: { value: number }): Look {
  if (s.skin) return craftLook(s, s.skin, pass);
  if (s.pom) return pomLook(s, pass);
  if (s.strand) return strandLook(s, pass);
  if (isGlueMesh(s.mesh)) {
    const c = s.mesh.set && s.mesh.look === 'hot' ? SET_GLUE : s.mesh.film && s.mesh.look === 'pva' ? FILM_GLUE : CLEAR_GLUE[s.mesh.look];
    if (c) return clearLook(s, s.mesh, c, pass);
    const { look } = s.mesh;
    return (look === 'glitter' ? glitterLook : look === 'milk' ? milkLook : threadLook)(s, s.mesh, pass);
  }
  const m = new THREE.MeshPhysicalMaterial({ color: linear(s.color), roughness: s.roughness, ior: s.ior });
  return { materials: [m], caster: casterFor(pass, null), dispose: () => m.dispose() };
}

export function solidGeometry(s: Solid3D): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.mesh.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.mesh.normal, 3));
  if (s.mesh.onLeaf) g.setAttribute('aLeaf', new THREE.BufferAttribute(s.mesh.onLeaf, 4));
  g.setIndex(new THREE.BufferAttribute(s.mesh.index, 1));
  if (isGlueMesh(s.mesh)) {
    // (the underside only casts the shadow; clear glue draws its top once for each pass of its look)
    g.setAttribute('aGlue', new THREE.BufferAttribute(s.mesh.glue, 4));
    for (let i = 0; i < (CLEAR_GLUE[s.mesh.look] ? 2 : 1); i++) g.addGroup(0, s.mesh.topCount, i);
  } else {
    if (s.pom) g.setAttribute('aPom', new THREE.BufferAttribute(s.pom.shade, 2));
    if (s.pom && s.mesh.uv) g.setAttribute('uv', new THREE.BufferAttribute(s.mesh.uv, 2));
    if (s.strand) g.setAttribute('aStrand', new THREE.BufferAttribute(s.strand.shade, 2)).setAttribute('uv', new THREE.BufferAttribute(s.mesh.uv!, 2));
    if (s.skin) g.setAttribute('aSkin', new THREE.BufferAttribute(s.mesh.uv!, 2));
    g.addGroup(0, s.skin ? s.mesh.topCount! : s.mesh.index.length, 0);
  }
  return g;
}
