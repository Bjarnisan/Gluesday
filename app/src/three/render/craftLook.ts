/**
 * How craft box things look in 3D (scene3d/craft.ts): the pictures of their relief on a real mesh, with the numbers of the painted ones
 * (craftbox/craftPass.ts). Light and shadow are the scene's own; wool and a clear dome let most of the light on through themselves.
 */
import * as THREE from 'three';
import type { Skin3D, Solid3D } from '../scene3d';
import type { Look } from './look';

const VARY = 'varying vec2 vSkin; uniform sampler2D csAlb; uniform sampler2D csNrm; uniform sampler2D csExt; uniform sampler2D csSurf;';

interface Maps {
  alb: THREE.DataTexture;
  nrm: THREE.DataTexture;
  ext: THREE.DataTexture;
  surf: THREE.DataTexture;
  users: number;
}
/** Uploads by picture (that of its surface: it says what of the same colours is body and what is not, and a strand that becomes round has another): body and fuzz share them, and a thing that is only moved keeps them. */
const maps = new WeakMap<Uint8Array, Maps>();

function mapsOf(s: Skin3D): Maps {
  let m = maps.get(s.surface);
  if (m) return m;
  const tex = (data: Uint8Array, color = false) => {
    const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, s.width, s.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  m = { alb: tex(s.albedo, true), nrm: tex(s.normal), ext: tex(s.light), surf: tex(s.surface), users: 0 };
  maps.set(s.surface, m);
  return m;
}

function release(s: Skin3D, m: Maps): void {
  if (--m.users > 0) return;
  // (a moved thing gets its new look before or after the old one goes: see whether anyone still wants them)
  queueMicrotask(() => {
    if (m.users > 0) return;
    for (const t of [m.alb, m.nrm, m.ext, m.surf]) t.dispose();
    if (maps.get(s.surface) === m) maps.delete(s.surface);
  });
}

export function craftLook(s: Solid3D, skin: Skin3D, pass: { value: number }): Look {
  const m = mapsOf(skin);
  m.users++;
  const fuzz = skin.part === 'fuzz';
  const soft = fuzz || skin.airy;
  const uniforms = {
    csAlb: { value: m.alb }, csNrm: { value: m.nrm }, csExt: { value: m.ext }, csSurf: { value: m.surf },
    csTurn: { value: new THREE.Vector4(...skin.turn) },
    /** Highest point (world), height of the thing, opacity. */
    csTop: { value: new THREE.Vector3(skin.topZ, skin.topMm, skin.opacity) },
    csSize: { value: new THREE.Vector2(...skin.sizeMm) },
  };
  const mat = new THREE.MeshPhysicalMaterial({
    roughness: 0.6, ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.2, transparent: soft || skin.opacity < 1, depthWrite: !fuzz,
    polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4,
  });
  mat.defines!.GD_OWN = '';
  // (gold: a metal, without the clear coat that plastic mirrors in)
  if (skin.metal) (mat.metalness = skin.metal === 'powder' ? 0.9 : skin.metal === 'tinsel' ? 0.8 : 0.72), (mat.clearcoat = 0.001); // (not 0: the shader below writes the coat's normal)
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aSkin; varying vec2 vSkin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = aSkin;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
${VARY}
uniform vec4 csTurn; uniform vec3 csTop; uniform vec2 csSize;
vec4 csE, csS;
float csGloss = 0.0;
/** litMaterial.ts GD_OWN: up to which height the thing's own shade counts only in part, and how much of the light gets through. */
vec2 gdOwn() {
  float own = csS.r > 0.95 ? 0.0 : ${skin.wool ? '0.3' : 'mix(0.85, 0.12, smoothstep(0.3, 1.0, csE.a))'};
  return vec2(csTop.x + 0.05, 1.0 - own);
}
vec3 csWorld(vec2 n, float z) { return normalize(vec3(csTurn.xy * n.x + csTurn.zw * n.y, z)); }`)
      .replace('#include <color_fragment>', /* glsl */ `
csE = texture2D(csExt, vSkin);
csS = texture2D(csSurf, vSkin);
vec4 csN = texture2D(csNrm, vSkin);
vec2 csAt = vSkin;
${skin.part === 'body' ? /* glsl */ `if (csS.r > 0.95) {
  // under a clear dome: what one sees lies on the plate below it
  vec3 V = normalize(cameraPosition - gdW);
  vec3 In = refract(-V, vec3(0.0, 0.0, 1.0), 1.0 / 1.5);
  float deep = max(csS.a * csTop.y - 0.35 * csTop.y, 0.0);
  vec2 go = In.xy / max(-In.z, 0.3) * deep;
  // (world -> sprite; its axes are at right angles)
  vec2 to = vSkin + vec2(dot(go, csTurn.xy), dot(go, csTurn.zw)) / csSize;
  if (texture2D(csSurf, to).r > 0.95 && texture2D(csAlb, to).a > 0.9) csAt = to;
}` : ''}
vec4 csA = texture2D(csAlb, csAt);
diffuseColor.rgb = csA.rgb * mix(1.0, csN.a, 0.4); // (less than painted: the sky's own shadows do the rest)
diffuseColor.a = csTop.z * ${fuzz ? 'csA.a * (1.0 - csS.b)' : skin.airy ? 'csA.a' : '1.0'};
${soft ? 'if (diffuseColor.a < 0.004) discard;' : ''}
csGloss = csS.r;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = max(csS.g, 0.045);${skin.metal === 'powder' ? '\n// (powder: the lamps of this view are many and broad, and every grain hides some of them from the next)\ndiffuseColor.rgb *= 0.66; roughnessFactor = min(1.0, roughnessFactor + 0.08);' : ''}`)
      .replace('#include <clearcoat_normal_fragment_maps>', /* glsl */ `
// the walls have only the mesh's own normal; what is seen from above has the relief's
vec3 csGeo = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz);
float csUp = smoothstep(0.05, 0.3, csGeo.z);${skin.airy && !skin.wool && !fuzz ? '\n// (the side of a strand is not a row of single fibres)\ndiffuseColor.a = mix(csTop.z, diffuseColor.a, csUp);' : ''}
vec3 csD = csWorld(csN.xy * 2.0 - 1.0, max(csN.z * 2.0 - 1.0, 0.02));
vec2 csXy = csE.rg * 2.0 - 1.0;
vec3 csC = csWorld(csXy, sqrt(max(1.0 - dot(csXy, csXy), 0.05)));
normal = normalize((viewMatrix * vec4(mix(csGeo, csD, csUp), 0.0)).xyz);
clearcoatNormal = normalize((viewMatrix * vec4(mix(csGeo, csC, csUp), 0.0)).xyz);`)
      .replace('#include <lights_physical_fragment>', skin.metal ? '#include <lights_physical_fragment>' : /* glsl */ `#include <lights_physical_fragment>
// (plastic mirrors once: in its coat)
material.specularColor *= 1.0 - csGloss;
material.specularColorBlended *= 1.0 - csGloss;
material.clearcoat = csGloss;
material.clearcoatRoughness = max(csS.g, 0.045);`)
      .replace('#include <lights_physical_pars_fragment>', /* glsl */ `#include <lights_physical_pars_fragment>
vec3 csGlint = vec3(0.0);
int csLight = 0;
void csDirect(const in IncidentLight dl, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r) {
  vec3 keep = r.directDiffuse;
  RE_Direct_Physical(dl, gp, gn, gv, cn, m, r);
  vec3 up = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
  float flatly = saturate(dot(up, dl.direction));
  // light creeps round a soft thing
  float x = dot(gn, dl.direction), w = max(csE.a, 0.001);
  float turned = x > w ? x : max(x + w, 0.0) * max(x + w, 0.0) / (4.0 * w);
  float nl = turned;
  ${skin.wool ? 'nl = 0.52 * flatly + 0.56 * nl;' : ''}
  r.directDiffuse = keep + nl * dl.color * BRDF_Lambert(m.diffuseContribution);
  if (csLight++ < gdLamps && gdLampSpec < 0.5 && csGloss > 0.3) {
    // the lamps mirrored in plastic: the painted thing's own numbers
    bool dome = csGloss > 0.95, glue = csGloss > 0.8 && !dome;
    float n = dome ? 350.0 : glue ? 55.0 : 45.0;
    float k = (dome ? 2.6 : glue ? 1.3 : 0.3) * csGloss;
    csGlint += k * flatly * RECIPROCAL_PI * dl.color *${skin.metal ? ' m.diffuseColor.rgb * 1.6 *' : ''} pow(max(dot(reflect(-gv, cn), dl.direction), 0.0), n);
  }
}
#undef RE_Direct
#define RE_Direct csDirect`)
      .replace('#include <opaque_fragment>', 'outgoingLight += csGlint;\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => `gluesday-craft-${skin.part}-${skin.airy}-${skin.wool}${skin.metal ? `-${skin.metal}` : ''}`;
  return { materials: [mat], caster: craftCaster(skin, m, pass), dispose: () => (mat.dispose(), release(skin, m)) };
}

/** As dense as the thing is: wool and fibres let light through (other texels in each pass, as glueCaster in solidLook.ts). */
function craftCaster(skin: Skin3D, m: Maps, pass: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    colorWrite: false,
    uniforms: { gdPass: pass, csExt: { value: m.ext }, csSurf: { value: m.surf } },
    vertexShader: 'attribute vec2 aSkin; varying vec2 vSkin; void main() { vSkin = aSkin; gl_Position = projectionMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vSkin; uniform float gdPass; uniform sampler2D csExt; uniform sampler2D csSurf;
void main() {
  float dense = ${skin.opacity.toFixed(3)} * ${skin.part === 'fuzz' ? 'texture2D(csExt, vSkin).b * (1.0 - texture2D(csSurf, vSkin).b)' : skin.wool ? 'texture2D(csExt, vSkin).b' : '1.0'};
  float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))) + 0.61803399 * gdPass);
  if (n >= dense) discard;
  gl_FragColor = vec4(1.0);
}`,
  });
}
