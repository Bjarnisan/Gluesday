/**
 * Handwriting and drawing in 3D (scene3d Ink3D): the front of the sheet it is on, drawn once more with the ink on it, so it bends, tilts and
 * is hidden with the paper. Felt-tip soaks in: it filters what is there. Crayon, pencil and paint lie on top: they are lit, with the relief
 * and the shine of their mark map (the numbers of the standard ink pass, render/inkPass.ts).
 */
import * as THREE from 'three';
import { DENT } from '../../build/marks/dent';
import type { BuiltPiece } from '../../build/types';
import type { Ink3D } from '../scene3d';
import { INK } from './markLook';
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

/** Turns the normal by g, the slope of a height (mm) over the picture of the ink. */
const BEND = /* glsl */ `  // the slope over the sheet as it lies now, taken from how the ink's coordinates run over the screen (Mikkelsen, as the
  // paper's own relief does it): right on a sheet that is turned, bent or standing
  vec3 p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition);
  vec3 r1 = cross(p2, normal), r2 = cross(normal, p1);
  float det = dot(p1, r1);
  if (abs(det) > 1e-12) normal = normalize(normal - (r1 * dot(g, dFdx(vIk)) + r2 * dot(g, dFdy(vIk))) / det);
`;
/** The groove of a pen (build/marks/dent.ts), added to g. */
const DENT_SLOPE = /* glsl */ `  g += 0.5 * vec2(dot(texture2D(ikMap, vIk + vec2(e.x, 0.0)).ba - texture2D(ikMap, vIk - vec2(e.x, 0.0)).ba, vec2(1.0, 1.0 / 255.0)),
                  dot(texture2D(ikMap, vIk + vec2(0.0, e.y)).ba - texture2D(ikMap, vIk - vec2(0.0, e.y)).ba, vec2(1.0, 1.0 / 255.0))) / e * ${(255 * DENT.mm).toFixed(4)};
`;

/**
 * Ink that filters what is there, in the groove its pen pressed: the sheet below is drawn already, so the light the groove takes or adds is laid
 * on as a factor too (litMaterial.ts GD_DENT). What is there is taken times twice the half of it, for a factor over 1 is cut off where a picture
 * holds no more than 1.
 * `bare`: the groove alone, for a pencil. Its graphite lies on top and is drawn after this; what is beside it, and between its grains, is paper.
 */
function pressedInk(uniforms: Record<string, THREE.IUniform>, moved: boolean, bare = false): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({
    ...NEARER, roughness: 1, specularIntensity: 0,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  m.defines = { ...m.defines, GD_DENT: '', ...(moved ? { INK_XY: '' } : {}) };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${PLACE}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIk = (ikUv * vec3(aInkXY, 1.0)).xy;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vIk; uniform sampler2D ikInk, ikMap; uniform float ikOp;')
      .replace('#include <color_fragment>', 'if (any(lessThan(vIk, vec2(0.0))) || any(greaterThan(vIk, vec2(1.0)))) discard;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec2 e = 1.0 / vec2(textureSize(ikMap, 0)), g = vec2(0.0);
${DENT_SLOPE}${bare ? '  if (dot(g, g) < 1e-7) discard; // (flat: no lamp need be asked)\n' : ''}${BEND}}`)
      .replace('#include <opaque_fragment>', `vec3 ikLight = clamp(gdPressed / max(gdFlat, vec3(1e-4)), 0.0, 2.0);
gl_FragColor = vec4(0.5 * ${bare ? 'ikLight' : 'mix(vec3(1.0), pow(texture2D(ikInk, vIk).rgb, vec3(2.2)), ikOp) * ikLight'}, 1.0);`);
  };
  m.customProgramCacheKey = () => (bare ? 'gluesday-ink-pressed-bare' : 'gluesday-ink-pressed');
  return m;
}

/**
 * Of a sheet, the triangles of its front that the picture of an ink reaches: the same points, a list of triangles of its own. Drawn whole, the card was
 * laid down once more for every small mark on it, and all but the mark thrown away again, point by point.
 */
export function reached(sheet: THREE.BufferGeometry, [a, b, c, d, e, f]: Ink3D['toUv']): THREE.BufferGeometry {
  const at = sheet.getAttribute('aInkXY') ?? sheet.getAttribute('position'), all = sheet.index!.array, front = sheet.groups[0] ?? { start: 0, count: all.length }, out = new Uint32Array(front.count);
  let n = 0;
  for (let i = front.start; i < front.start + front.count; i += 3) {
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let k = 0; k < 3; k++) {
      const x = at.getX(all[i + k]), y = at.getY(all[i + k]), u = a * x + c * y + e, v = b * x + d * y + f;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    if (u1 < -0.01 || u0 > 1.01 || v1 < -0.01 || v0 > 1.01) continue;
    for (let k = 0; k < 3; k++) out[n++] = all[i + k];
  }
  const g = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(sheet.attributes)) g.setAttribute(name, attribute);
  g.setIndex(new THREE.BufferAttribute(out.slice(0, n), 1));
  g.addGroup(0, n, 0);
  return g;
}
/** (the points are the sheet's: three.js would take them off the graphics card with this list) */
export function dropReached(g: THREE.BufferGeometry): void {
  for (const name of Object.keys(g.attributes)) g.deleteAttribute(name);
  g.dispose();
}

/** `lit`: the material wants the lamps (litBy). `moved`: the mesh says where its points were (Mesh3D.inkXY). */
const PLACE = /* glsl */ `uniform mat3 ikUv; varying vec2 vIk;
#ifdef INK_XY
attribute vec2 aInkXY;
#else
#define aInkXY position.xy
#endif`;

/** `groove`: to be drawn right before it, wants the lamps too: the sheet round a line that lies on top of it and whose pen pressed it. */
export function inkMaterial(q: Ink3D, t: InkTextures, moved: boolean): { material: THREE.Material; lit: boolean; groove?: THREE.Material } {
  const uniforms = { ikInk: { value: t.ink }, ikMap: { value: t.map }, ikUv: { value: uvMatrix(q.toUv) }, ikOp: { value: q.opacity } };
  if (q.piece.ink!.dent && q.piece.ink!.multiply) return { material: pressedInk(uniforms, moved), lit: true };
  const dent = !!q.piece.ink!.dent;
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
  const gloss = !!q.piece.ink!.gloss;
  // (clear glue shines as much as it does, however little of it there is to see: its colour and its shine are laid on apart)
  const m = new THREE.MeshPhysicalMaterial({ ...NEARER, roughness: 0.9, specularIntensity: gloss ? 1 : INK.shine, ...(gloss ? { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : {}) });
  // (the app lays ink on the lit card: it is a little lighter than paper of its colour would be)
  m.defines = { ...m.defines, GD_GAIN: INK.gain.toFixed(2), ...(moved ? { INK_XY: '' } : {}) };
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
float ikShine = texture2D(ikMap, vIk).g;
if (ikC.a < 0.004 ${gloss ? '&& ikShine < 0.02' : ''}) discard;
vec3 ikRgb = min(ikC.rgb / max(ikC.a, 0.004), vec3(1.0));
diffuseColor = gmOver(ikRgb, ikUnder, ikC.a * ikOp);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = ${gloss ? INK.glossRough.toFixed(2) : `mix(${INK.rough[0]}, ${INK.rough[1]}, texture2D(ikMap, vIk).g)`};`)
      .replace('#include <opaque_fragment>', gloss ? 'gl_FragColor = vec4(totalDiffuse * diffuseColor.a + totalSpecular * ikShine, diffuseColor.a);' : '#include <opaque_fragment>')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
{
  vec2 e = 1.0 / vec2(textureSize(ikMap, 0));
  vec2 g = 0.5 * vec2(texture2D(ikMap, vIk + vec2(e.x, 0.0)).r - texture2D(ikMap, vIk - vec2(e.x, 0.0)).r,
                      texture2D(ikMap, vIk + vec2(0.0, e.y)).r - texture2D(ikMap, vIk - vec2(0.0, e.y)).r) / e * ${INK.heightMm.toFixed(4)};
${dent ? DENT_SLOPE : ''}${BEND}}`);
  };
  m.customProgramCacheKey = () => `gluesday-ink-${gloss ? 'gloss' : '3'}${dent ? '-dent' : ''}`;
  return { material: m, lit: true, ...(dent ? { groove: pressedInk(uniforms, moved, true) } : {}) };
}
