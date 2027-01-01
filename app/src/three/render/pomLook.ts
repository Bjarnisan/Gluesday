/**
 * How a pom-pom looks in 3D paper (scene3d/pom.ts): fur lit as the round soft thing it is part of, darker the deeper it lies, with light
 * creeping round it; strips of film that mirror in their own dye, each a little different. Both are thin strips seen from both sides.
 */
import * as THREE from 'three';
import type { Solid3D } from '../scene3d';
import type { Look } from './look';

export function pomLook(s: Solid3D, pass: { value: number }): Look {
  const { part, tinsel, wool } = s.pom!, film = part === 'film', lies = !!s.stem?.flat, hairs = lies && part === 'fur';
  const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...s.color), roughness: film ? 0.22 : 0.95, metalness: film ? 1 : 0, ior: film ? 1.5 : 1.05, side: part === 'inside' ? THREE.FrontSide : THREE.DoubleSide, ...(s.stem?.flat && s.opacity < 1 ? { transparent: true, opacity: s.opacity } : {}) });
  mat.defines!.GD_OWN = '';
  const top = { value: 0 };
  for (let i = 2, p = s.mesh.position; i < p.length; i += 3) top.value = Math.max(top.value, p[i]);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.pomTop = top; sh.uniforms.pomPass = pass;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aPom; varying vec2 vPom, vBlade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPom = aPom; vBlade = ' + (hairs ? 'uv' : 'vec2(0.0)') + ';');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
varying vec2 vPom, vBlade; uniform float pomTop; uniform float pomPass;
/** litMaterial.ts GD_OWN: fur shades itself only in part, light goes on through it. */
vec2 gdOwn() { return vec2(pomTop + 0.05, ${film ? '0.25' : wool ? '0.7' : lies ? '0.8' : '0.6'}); }`)
      // (film that fire was at is sooty: its tone is kept below that of any other, craftbox/pompom.ts toneOf)
      .replace('#include <color_fragment>', film ? /* glsl */ `
// (the dye at its fullest, no two strips alike)
float pomMost = max(max(diffuseColor.r, diffuseColor.g), max(diffuseColor.b, 0.05));
diffuseColor.rgb = min(diffuseColor.rgb / pomMost * (0.35 + 0.65 * min(1.0, 1.6 * pomMost)) * 0.95 + 0.012, vec3(0.97)) * ${lies ? /* glsl */ `min(vPom.x, 1.25) * 0.72;
// (those that flash are nearly white)
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95), 0.35 * smoothstep(1.5, 2.2, vPom.x))` : 'vPom.x * 0.45 * smoothstep(0.42, 0.8, vPom.x)'};` : wool ? /* glsl */ `
diffuseColor.rgb = min(diffuseColor.rgb * (0.4 + 0.6 * vPom.x), vec3(0.97));` : /* glsl */ `
// deep between the fibres little light comes: a colour lit by itself is darker and purer there
float pomDeep = smoothstep(0.7, 1.0, vPom.y);
diffuseColor.rgb = pow(diffuseColor.rgb, vec3(mix(1.15, 0.94, pomDeep))) * max(0.05, 0.96 + 1.7 * (min(vPom.x, 1.25) - 1.0)) * mix(${part === 'inside' ? (lies ? '1.15, 1.15' : '0.78, 0.78') : lies ? '0.95, 1.3' : '0.7, 1.16'}, pomDeep);`);
    // (seen along its flat side the clear skin of the film would mirror white: a real one is far too creased for that)
    if (film) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = 0.1;');
    // (fur is lit by the way the ball faces, whichever side of the fibre one sees)
    if (!film) sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', `vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;${hairs ? /* glsl */ `
// (a blade is a tuft of five hairs that go apart from where it starts: between them it is left out, part of the points in each pass)
float pomRay = (0.5 + 0.5 * vBlade.x / max(vBlade.y, 0.02)) * 5.0, pomHair = abs(fract(pomRay) - 0.5), pomWide = mix(0.5, 0.27, vBlade.y), pomEdge = max(fwidth(pomRay), 1e-4);
float pomDice = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))) + 0.61803399 * pomPass + 37.0 * vPom.x);
// (from further off, several hairs to a point of the picture: what they cover of it together)
if (pomDice >= mix(clamp((pomWide - pomHair) / pomEdge + 0.5, 0.0, 1.0), min(1.0, 2.0 * pomWide), smoothstep(0.4, 1.0, pomEdge))) discard;` : ''}`)
      .replace('#include <lights_physical_pars_fragment>', /* glsl */ `#include <lights_physical_pars_fragment>
void pomDirect(const in IncidentLight dl, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r) {
  float x = dot(gn, dl.direction), w = ${wool ? '0.85' : '0.6'}, nl = x > w ? x : max(x + w, 0.0) * max(x + w, 0.0) / (4.0 * w);
  r.directDiffuse += nl * dl.color * BRDF_Lambert(m.diffuseContribution);
}
#undef RE_Direct
#define RE_Direct pomDirect`);
  };
  mat.customProgramCacheKey = () => `gluesday-pom-${part}-${tinsel}${wool ? '-wool' : ''}${lies ? '-lies' : ''}`;
  const caster = new THREE.ShaderMaterial({
    side: part === 'inside' ? THREE.BackSide : THREE.DoubleSide,
    colorWrite: false,
    uniforms: { gdPass: pass },
    vertexShader: 'void main() { gl_Position = projectionMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
  });
  return { materials: [mat], caster, dispose: () => mat.dispose() };
}
