/**
 * How cord and wool look in 3D paper (scene3d/strand.ts): matt dyed fibres, whose picture is that of a photo's plies (raytrace/shape/yarn.ts), darker where
 * little light comes between them. Wool lets light creep round it and has no hard outline: at its rim one sees between its fibres.
 */
import * as THREE from 'three';
import { cordFibres, yarnFibres } from '../../raytrace/shape/yarn';
import type { Solid3D } from '../scene3d';
import type { Look } from './look';

/** By picture: every strand of a kind and lightness has the same one. */
const pictures = new WeakMap<object, THREE.DataTexture>();
function pictureOf(t: ReturnType<typeof yarnFibres>['tex']): THREE.DataTexture {
  let p = pictures.get(t);
  if (!p) {
    p = new THREE.DataTexture(t.data as Uint8Array<ArrayBuffer>, t.width, t.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    p.colorSpace = THREE.SRGBColorSpace;
    // (there and back again: it has no seam)
    p.wrapS = p.wrapT = THREE.MirroredRepeatWrapping;
    p.generateMipmaps = true; p.minFilter = THREE.LinearMipmapLinearFilter; p.magFilter = THREE.LinearFilter; p.anisotropy = 4; p.needsUpdate = true;
    pictures.set(t, p);
  }
  return p;
}

export function strandLook(s: Solid3D, pass: { value: number }): Look {
  // (light comes through a single hair, and it is a little lighter than the twist)
  const { part, soft, cotton } = s.strand!, hairs = part === 'hairs', haze = part === 'haze', bright = Math.max(...s.color), f = cotton ? cordFibres(bright) : { ...yarnFibres(bright, soft), dim: 1 }, k = hairs ? 1.25 * f.dim : f.dim / f.mean;
  const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(s.color[0] * k, s.color[1] * k, s.color[2] * k), map: hairs ? null : pictureOf(f.tex), roughness: 0.95, ior: 1.05, side: hairs ? THREE.DoubleSide : THREE.FrontSide, depthWrite: !haze, transparent: s.opacity < 1, opacity: s.opacity });
  mat.defines!.GD_OWN = '';
  const top = { value: 0 }, plain = { value: new THREE.Color(s.color[0] * f.dim, s.color[1] * f.dim, s.color[2] * f.dim) };
  for (let i = 2, p = s.mesh.position; i < p.length; i += 3) top.value = Math.max(top.value, p[i]);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { stTop: top, stPlain: plain, stPass: pass });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aStrand; varying vec2 vStrand;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStrand = aStrand;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
varying vec2 vStrand; uniform float stTop; uniform vec3 stPlain; uniform float stPass;
/** litMaterial.ts GD_OWN: fibres shade themselves only in part, a single hair hardly at all. */
vec2 gdOwn() { return vec2(stTop + 0.05, ${hairs || haze ? '0.85' : soft ? '0.45' : '0.15'}); }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>${soft && !hairs ? `
// (loose fibres in a haze of hairs: one sees less of each than on a hard twist)
diffuseColor.rgb = mix(diffuseColor.rgb, stPlain, 0.3);` : ''}
// (a colour lit by itself between its plies is darker and purer there)
${haze ? '' : 'diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(mix(1.25, 1.0, vStrand.x))) * vStrand.x;'}`)
      .replace('#include <normal_fragment_begin>', /* glsl */ `vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;${hairs || !soft ? '' : /* glsl */ `
// (a share of the points is left out, others in each pass: what is left is seen through)
float stDice = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))) + 0.61803399 * stPass);
float stFace = abs(dot(normal, normalize(vViewPosition)));${haze ? /* glsl */ `
// (how far from the middle of the strand one looks past it, 1: at the outer end of its haze. Thick close to the plies, nothing at its end, in wisps)
float stOut = sqrt(max(0.0, 1.0 - stFace * stFace)), stCurl = 0.25 * sin(9.0 * vMapUv.y + 3.0 * vMapUv.x);
float stWisp = 0.55 * texture2D(map, vec2(4.0 * vMapUv.x + 2.2 * vMapUv.y + stCurl, 3.0 * vMapUv.y)).g + 0.55 * texture2D(map, vec2(4.0 * vMapUv.x - 2.6 * vMapUv.y - stCurl, 2.5 * vMapUv.y + 0.4)).g;
if (stDice >= vStrand.x * mix(0.2, 0.9, smoothstep(0.35, 0.66, stOut)) * (1.0 - smoothstep(0.76, 1.0, stOut)) * smoothstep(0.2, 0.7, stWisp)) discard;` : /* glsl */ `
if (stDice >= mix(1.0, smoothstep(0.0, 0.16, stFace), smoothstep(0.85, 1.0, vStrand.y))) discard;`}`}`)
      .replace('#include <lights_physical_pars_fragment>', /* glsl */ `#include <lights_physical_pars_fragment>
void strandDirect(const in IncidentLight dl, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r) {
  float x = dot(gn, dl.direction), w = ${soft ? '0.45' : '0.2'}, nl = x > w ? x : max(x + w, 0.0) * max(x + w, 0.0) / (4.0 * w);
  r.directDiffuse += nl * dl.color * BRDF_Lambert(m.diffuseContribution);
}
#undef RE_Direct
#define RE_Direct strandDirect`);
  };
  mat.customProgramCacheKey = () => `gluesday-strand-${part}-${soft}`;
  // (single hairs and their haze throw no shade worth seeing)
  const caster = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, colorWrite: false, visible: part === 'body', uniforms: { gdPass: pass },
    vertexShader: 'void main() { gl_Position = projectionMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
  });
  return { materials: [mat], caster, dispose: () => mat.dispose() };
}
