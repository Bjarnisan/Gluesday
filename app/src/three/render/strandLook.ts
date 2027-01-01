/**
 * How cord and wool look in 3D paper (scene3d/strand.ts): matt dyed fibres, whose picture is that of a photo's plies (raytrace/shape/yarn.ts), darker where
 * little light comes between them. Wool lets light creep round it and has no hard outline: fine fibres wind over its plies and stand off them as down and in wisps, and its cut ends run out in streaks.
 */
import * as THREE from 'three';
import { cordFibres, yarnFibres } from '../../raytrace/shape/yarn';
import type { Solid3D } from '../scene3d';
import type { Look } from './look';

/** How much finer the fibres of wool are drawn, across and along. */
const FINER = [2.6, 1.7] as const;
/** By picture: every strand of a kind and lightness has the same one. */
const pictures = new WeakMap<object, THREE.DataTexture>();
function pictureOf(t: ReturnType<typeof yarnFibres>['tex'], fine = false): THREE.DataTexture {
  let p = pictures.get(t);
  if (!p) {
    p = new THREE.DataTexture(t.data as Uint8Array<ArrayBuffer>, t.width, t.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    p.colorSpace = THREE.SRGBColorSpace;
    // (wool has finer fibres than that picture was made for. There and back again: it has no seam)
    if (fine) p.repeat.set(FINER[0], FINER[1]);
    p.wrapS = p.wrapT = THREE.MirroredRepeatWrapping;
    p.generateMipmaps = true; p.minFilter = THREE.LinearMipmapLinearFilter; p.magFilter = THREE.LinearFilter; p.anisotropy = 4; p.needsUpdate = true;
    pictures.set(t, p);
  }
  return p;
}

/** What share of a point of the picture the fibres of a band of down or of a wisp cover (stCover): of wool made with 1.1.0, whose down stands up in even rows, ... */
const FIRST = /* glsl */ `float stCover = 0.0, stEdge = max(fwidth(vWisp.x), 1e-4), stUp = vWisp.y;
if (vStrand.y < 0.0) {
  // (down, x in mm: four rows of fibres that lean their own ways, each with its own length, most of them short)
  for (int k = 0; k < 4; k++) {
    float lean = k == 0 ? -0.34 : k == 1 ? -0.1 : k == 2 ? 0.15 : 0.38, x = (vWisp.x + lean * stUp * stUp + 0.03 * sin(7.0 * stUp + 1.7 * vWisp.x + 2.0 * float(k))) * 9.0 + 0.27 * float(k), cell = floor(x);
    vec3 h = stHash(cell + 613.0 * float(k) - 97.0 * floor(vStrand.y + 0.5));
    float at = 0.5 + 0.5 * (h.x - 0.5) + 0.2 * sin(6.3 * h.z + 5.0 * stUp), wide = 0.15 * (1.0 - 0.55 * stUp), e = 9.0 * stEdge;
    stCover = max(stCover, mix(clamp((wide - abs(x - cell - at)) / e + 0.5, 0.0, 1.0) * min(1.0, 2.0 * wide / e), 2.0 * wide, smoothstep(0.6, 1.4, e)) * (1.0 - smoothstep(0.0, 0.16, stUp - 0.12 - 0.88 * pow(h.y, 1.6))));
  }
} else for (int k = 0; k < 7; k++) {
  // (a wisp: they start close together, go apart, curl, and end where they like)
  vec3 h = stHash(floor(vStrand.y * 250.0 + 0.5) + 251.0 * float(k));
  float at = 0.5 + (h.x - 0.5) * mix(0.3, 0.9, stUp) + 0.16 * stUp * sin(6.3 * h.y + (3.0 + 5.0 * h.z) * stUp), wide = 0.05 * (1.0 - 0.65 * stUp);
  stCover = max(stCover, clamp((wide - abs(vWisp.x - at)) / stEdge + 0.5, 0.0, 1.0) * min(1.0, 2.0 * wide / stEdge) * (1.0 - smoothstep(0.0, 0.2, stUp - 0.2 - 0.8 * h.z)));
}
`;
/** ... and of wool with down that lies, and full cut ends (CraftLayer.roundV 2). */
const TUFTED = /* glsl */ `float stCover = 0.0, stEdge = max(fwidth(vWisp.x), 1e-4), stUp = vWisp.y;
if (vStrand.y < 0.0) {
  // (down, x in mm: four rows of fibres that lie over, two each way, the one more and the other less, as it changes along the strand. Most are short; in some places there are more, and longer ones)
  float band = floor(vStrand.y + 0.5), much = 0.5 + 0.28 * sin(0.83 * vWisp.x + 1.9 * band) + 0.22 * sin(2.1 * vWisp.x - 2.7 * band), fringe = step(band, -80.0);
  for (int k = 0; k < 4; k++) {
    float way = (k == 0 ? -1.15 : k == 1 ? -0.5 : k == 2 ? 0.65 : 1.3) * (0.75 + 0.45 * sin(1.3 * vWisp.x + 2.2 * float(k) + band));
    float x = (vWisp.x + way * stUp * (1.25 - 0.5 * stUp) + 0.03 * sin(7.0 * stUp + 1.7 * vWisp.x + 2.0 * float(k))) * 8.0 + 0.27 * float(k), cell = floor(x);
    vec3 h = stHash(cell + 613.0 * float(k) - 97.0 * band);
    float long_ = 0.1 + (0.3 + 0.75 * much) * (fringe > 0.5 ? h.y : h.y * h.y * h.y), at = 0.5 + 0.5 * (h.x - 0.5) + 0.2 * sin(6.3 * h.z + 5.0 * stUp);
    // (one that lies over is cut across at a slant)
    float wide = 0.12 * (1.0 + 0.5 * abs(way)) * (1.0 - 0.55 * stUp) * step(h.z, mix(0.45, 1.0, much)), e = 8.0 * stEdge;
    stCover = max(stCover, mix(clamp((wide - abs(x - cell - at)) / e + 0.5, 0.0, 1.0) * min(1.0, 2.0 * wide / e), 2.0 * wide, smoothstep(0.6, 1.4, e)) * (1.0 - smoothstep(0.0, 0.14, stUp - long_)));
  }
} else for (int k = 0; k < 7; k++) {
  // (a wisp: they start close together, go apart, curl, and end where they like. Three hairs that came loose by themselves, or seven of a cut end)
  bool tuft = vStrand.y > 1.5;
  if (k > 2 && !tuft) break;
  vec3 h = stHash(floor(vStrand.y * 250.0 + 0.5) + 251.0 * float(k));
  float at = 0.5 + (h.x - 0.5) * mix(tuft ? 0.3 : 0.55, 0.9, stUp) + 0.16 * stUp * sin(6.3 * h.y + (3.0 + 5.0 * h.z) * stUp), wide = (tuft ? 0.05 : 0.034) * (1.0 - 0.65 * stUp);
  stCover = max(stCover, clamp((wide - abs(vWisp.x - at)) / stEdge + 0.5, 0.0, 1.0) * min(1.0, 2.0 * wide / stEdge) * (1.0 - smoothstep(0.0, 0.2, stUp - 0.2 - 0.8 * h.z)));
}
`;

export function strandLook(s: Solid3D, pass: { value: number }): Look {
  // (light comes through a single hair, and it is a little lighter than the twist)
  const { part, soft, cotton, tuft } = s.strand!, hairs = part === 'hairs', bright = Math.max(...s.color), f = cotton ? cordFibres(bright) : { ...yarnFibres(bright, soft), dim: 1 }, k = hairs ? (soft ? 1.5 : 1.25) * f.dim : f.dim / f.mean;
  const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(s.color[0] * k, s.color[1] * k, s.color[2] * k), map: hairs ? null : pictureOf(f.tex, soft), roughness: 0.95, ior: 1.05, side: hairs || tuft ? THREE.DoubleSide : THREE.FrontSide, transparent: s.opacity < 1, opacity: s.opacity });
  mat.defines!.GD_OWN = '';
  const top = { value: 0 }, plain = { value: new THREE.Color(s.color[0] * f.dim, s.color[1] * f.dim, s.color[2] * f.dim) };
  for (let i = 2, p = s.mesh.position; i < p.length; i += 3) top.value = Math.max(top.value, p[i]);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { stTop: top, stPlain: plain, stPass: pass, stMean: { value: f.mean } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aStrand; varying vec2 vStrand, vWisp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStrand = aStrand; vWisp = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
varying vec2 vStrand, vWisp; uniform float stTop; uniform vec3 stPlain; uniform float stPass; uniform float stMean;
vec3 stHash(float n) { return fract(sin(vec3(n, n + 71.3, n + 139.7) * 12.9898) * 43758.5453); }
/** litMaterial.ts GD_OWN: fibres shade themselves only in part, a single hair hardly at all. */
vec2 gdOwn() { return vec2(stTop + 0.05, ${hairs ? '0.85' : soft ? '0.5' : '0.15'}); }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>${soft && !hairs ? `
// (loose fibres wind over the ply as well, some one way, some the other: lighter where they are, and deep between them)
float stCurl = 0.10 * sin(13.0 * vMapUv.y + 2.0 * vMapUv.x) + 0.05 * sin(36.0 * vMapUv.y);
float stHair = 0.5 * (texture2D(map, vec2(1.5 * vMapUv.x + 3.4 * vMapUv.y + stCurl, 3.1 * vMapUv.y)).g + texture2D(map, vec2(1.3 * vMapUv.x - 4.1 * vMapUv.y - stCurl + 0.37, 2.7 * vMapUv.y)).g) / stMean;
diffuseColor.rgb = mix(diffuseColor.rgb, stPlain, 0.12) * clamp(1.0 + 1.5 * (stHair - 1.0), 0.45, 1.6);` : ''}
// (a colour lit by itself between its plies is darker and purer there)
diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(mix(1.25, 1.0, min(vStrand.x, 1.0)))) * vStrand.x;${tuft && !hairs ? /* glsl */ `
// (between the streaks of a cut end one looks at the wool behind them)
if (!gl_FrontFacing) diffuseColor.rgb *= 0.75;` : ''}`)
      .replace('#include <normal_fragment_begin>', /* glsl */ `vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;${!soft ? '' : /* glsl */ `
// (a share of the points is left out, others in each pass: what is left is seen through)
float stDice = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))) + 0.61803399 * stPass);
${hairs ? /* glsl */ `
// (of a band or a wisp only its fibres are there. One thinner than a point of the picture covers a part of it, and where several
// stand in one, what they cover together)
${tuft ? TUFTED : FIRST}if (stDice >= stCover) discard;` : /* glsl */ `
// (at a cut end it runs out in streaks along its fibres)
if (vStrand.y < 0.999 && 0.15 + 0.6 * stDice >= 1.5 * vStrand.y - 0.15 + 1.6 * (texture2D(map, vec2(1.7 * vMapUv.x, 0.35 * vMapUv.y)).g / stMean - 1.0)) discard;`}`}`)
      .replace('#include <lights_physical_pars_fragment>', /* glsl */ `#include <lights_physical_pars_fragment>
void strandDirect(const in IncidentLight dl, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r) {
  float x = dot(gn, dl.direction), w = ${soft ? '0.6' : '0.2'}, nl = x > w ? x : max(x + w, 0.0) * max(x + w, 0.0) / (4.0 * w);
  r.directDiffuse += nl * dl.color * BRDF_Lambert(m.diffuseContribution);
}
#undef RE_Direct
#define RE_Direct strandDirect`);
  };
  mat.customProgramCacheKey = () => `gluesday-strand-${part}-${soft}-${!!tuft}`;
  // (single hairs and wisps throw no shade worth seeing)
  const caster = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, colorWrite: false, visible: part === 'body', uniforms: { gdPass: pass },
    vertexShader: 'void main() { gl_Position = projectionMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
  });
  return { materials: [mat], caster, dispose: () => mat.dispose() };
}
