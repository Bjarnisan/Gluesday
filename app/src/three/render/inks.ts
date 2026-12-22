/**
 * Handwriting and drawing in 3D (scene3d Ink3D): the front of the sheet it is on, drawn once more with the ink on it, so it bends, tilts and
 * is hidden with the paper. Felt-tip soaks in: it filters what is there. Crayon, pencil and paint lie on top: they are lit, with the relief
 * and the shine of their mark map (the numbers of the standard ink pass, render/inkPass.ts).
 */
import * as THREE from 'three';
import type { BuiltPiece } from '../../build/types';
import type { Ink3D } from '../scene3d';
import { SRGB_MIX, toSrgb } from './mixing';

/** (on the very same triangles as the paper: a hair nearer, or half of it would be hidden) */
const NEARER = { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4, transparent: true, depthWrite: false } as const;

function texture(data: Uint8ClampedArray, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export interface InkTextures {
  ink: THREE.DataTexture;
  map: THREE.DataTexture;
}
export function inkTextures(p: BuiltPiece): InkTextures {
  return { ink: texture(p.albedo.data, p.width, p.height), map: texture(p.ink!.map, p.width, p.height) };
}

const uvMatrix = ([a, b, c, d, e, f]: Ink3D['toUv']) => new THREE.Matrix3().set(a, c, e, b, d, f, 0, 0, 1);

/** `lit`: the material wants the lamps (litBy). `moved`: the mesh says where its points were (Mesh3D.inkXY). */
const PLACE = /* glsl */ `uniform mat3 ikUv; varying vec2 vIk;
#ifdef INK_XY
attribute vec2 aInkXY;
#else
#define aInkXY position.xy
#endif`;

export function inkMaterial(q: Ink3D, t: InkTextures, moved: boolean): { material: THREE.Material; lit: boolean } {
  const uniforms = { ikInk: { value: t.ink }, ikMap: { value: t.map }, ikUv: { value: uvMatrix(q.toUv) }, ikOp: { value: q.opacity } };
  if (q.piece.ink!.multiply)
    return {
      lit: false,
      material: new THREE.ShaderMaterial({
        ...NEARER, uniforms, defines: moved ? { INK_XY: '' } : {},
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        vertexShader: `${PLACE}
void main() { vIk = (ikUv * vec3(aInkXY, 1.0)).xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec2 vIk; uniform sampler2D ikInk; uniform float ikOp;
void main() {
  if (any(lessThan(vIk, vec2(0.0))) || any(greaterThan(vIk, vec2(1.0)))) discard;
  gl_FragColor = vec4(mix(vec3(1.0), pow(texture2D(ikInk, vIk).rgb, vec3(2.2)), ikOp), 1.0);
}`,
      }),
    };
  const m = new THREE.MeshPhysicalMaterial({ ...NEARER, roughness: 0.9, specularIntensity: 0.3 });
  // (the app lays ink on the lit card: it is a little lighter than paper of its colour would be)
  m.defines = { ...m.defines, GD_GAIN: '1.15', ...(moved ? { INK_XY: '' } : {}) };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, { ikUnder: { value: new THREE.Vector3(...q.under.map(toSrgb)) } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${PLACE}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIk = (ikUv * vec3(aInkXY, 1.0)).xy;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vIk; uniform sampler2D ikInk, ikMap; uniform mat3 ikUv; uniform float ikOp; uniform vec3 ikUnder;\n' + SRGB_MIX)
      .replace('#include <color_fragment>', /* glsl */ `
if (any(lessThan(vIk, vec2(0.0))) || any(greaterThan(vIk, vec2(1.0)))) discard;
vec4 ikC = texture2D(ikInk, vIk);
if (ikC.a < 0.004) discard;
vec3 ikRgb = min(ikC.rgb / ikC.a, vec3(1.0));
diffuseColor = gmOver(ikRgb, ikUnder, ikC.a * ikOp);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(0.95, 0.45, texture2D(ikMap, vIk).g);`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
{
  // the map's 1.0 is 1.5 of a unit about 0.11 mm high, lit as if 0.26 mm, as in the standard ink pass (which works on sRGB values)
  vec2 e = 1.0 / vec2(textureSize(ikMap, 0));
  vec2 g = 0.5 * vec2(texture2D(ikMap, vIk + vec2(e.x, 0.0)).r - texture2D(ikMap, vIk - vec2(e.x, 0.0)).r,
                      texture2D(ikMap, vIk + vec2(0.0, e.y)).r - texture2D(ikMap, vIk - vec2(0.0, e.y)).r) / e * (1.5 * 0.26 * 2.0);
  // the slope over the sheet as it lies now, taken from how the ink's coordinates run over the screen (Mikkelsen, as the
  // paper's own relief does it): right on a sheet that is turned, bent or standing
  vec3 p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition);
  vec3 r1 = cross(p2, normal), r2 = cross(normal, p1);
  float det = dot(p1, r1);
  if (abs(det) > 1e-12) normal = normalize(normal - (r1 * dot(g, dFdx(vIk)) + r2 * dot(g, dFdy(vIk))) / det);
}`);
  };
  m.customProgramCacheKey = () => 'gluesday-ink-3';
  return { material: m, lit: true };
}
