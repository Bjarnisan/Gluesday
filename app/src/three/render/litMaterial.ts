/**
 * Puts the sampled light (lighting.ts) into any three.js MeshPhysicalMaterial, on top of whatever its own onBeforeCompile does:
 * three's scene lights stay empty, the material's BRDF is used as it is. OUTPUT UNITS as in scene3d: light 1 on albedo 1 = 1.
 */
import * as THREE from 'three';
import { ENV_SAMPLE } from '../../render/shaders/environment';
import { edgeOcclusionTintGlsl, EDGE_GLSL_CONSTANTS } from '../../render/edgeOcclusion';
import { FOLD_SHADE_GLSL } from '../foldShadows';
import { IN_LIGHT_BLOCK, LIGHT_BLOCK, MAX_LEAVES, MAX_SAMPLES, type LightUniforms } from './lighting';

const TINT = `${EDGE_GLSL_CONSTANTS.filter(([n]) => n.startsWith('EO_TINT')).map(([n, v]) => `const float ${n} = ${v.toFixed(4)};`).join('\n')}\n${edgeOcclusionTintGlsl()}`;

/** Share of the light in the crevice that has bounced off the piece beside it (BOUNCE_K of the standard edge shadow, shaders/shadow.ts). */
export const RING_BOUNCE = 0.6;

const PARS = /* glsl */ `
varying vec3 gdW;
/** Where this is on its page: x, y, number of the page + 1 (0: on none), height. One flat stack: in the world, page 1. */
varying vec4 gdOn;
uniform int gdLeaves;
${LIGHT_BLOCK}
#define GD_LIT
uniform highp sampler2DShadow gdShadow;
uniform highp sampler2D gdGlow;
uniform highp sampler2D gdRing;
uniform highp sampler2D gdEnvTex;
#ifdef P_THIN
uniform float pThickMm;
#endif
#define u_envTex gdEnvTex
#define u_envFloor gdEnvFloor
${ENV_SAMPLE}
#undef u_envTex
#undef u_envFloor
float gdLit(int i, vec3 P, vec3 N) {
  // on a slope one map texel spans some height: step off the surface by that much
  vec3 Q = P + N * (gdTexel * min(1.0, length(N.xy) * 1.2)) + vec3(0.0, 0.0, gdBias);
  vec4 c = gdMat[i] * vec4(Q, 1.0);
  vec3 u = c.xyz / c.w * 0.5 + 0.5;
  if (any(lessThan(u.xy, vec2(0.0006))) || any(greaterThan(u.xy, vec2(0.9994)))) return 1.0;
  // (the table beside the mat lies lower than the map reaches: a depth over 1 would count as covered)
  return texture(gdShadow, vec3(gdTile[i].xy + u.xy * gdTile[i].zw, min(u.z, 1.0)));
}
${FOLD_SHADE_GLSL}${TINT}
/** Each page has a tile of the maps below. */
vec2 gdTileOf(int page, vec2 u) { return gdLeaves == 0 ? u : 0.5 * (u + vec2(float(page % 2), float(page / 2))); }
/**
 * The edge shadow at this point: what it leaves of the light of the sky, per channel of the paper it falls on. gone: what a piece right
 * beside this point takes away of each channel, by its colour: some of the light it blocks comes back off it.
 */
vec3 gdRingAt(vec3 paper, out vec3 gone) {
  gone = vec3(1.0);
  int page = int(gdOn.z + 0.5) - 1;
  if (gdRingOn == 0 || page < 0) return vec3(1.0);
  vec2 u = (gdOn.xy - gdRingBox[page].xy) * gdRingBox[page].zw;
  if (any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) return vec3(1.0);
  u = gdTileOf(page, u);
  vec4 r = textureLod(gdRing, u, 0.0);
  // (only on what the map saw from above: not on the upper side of the step, not under a flap)
  float low = texelFetch(gdRing, ivec2(u * vec2(textureSize(gdRing, 0))), 0).g;
  float here = 1.0 - smoothstep(0.02, 0.05, abs(gdOn.w - low));
  float k = r.r * here;
  gone = 1.0 - here * ${RING_BOUNCE.toFixed(2)} * vec3(r.b, -(0.2126 * r.b + 0.0722 * r.a) / 0.7152, r.a);
  return k > 0.0 ? max(1.0 - k * eoTint(sqrt(clamp(paper, 0.0, 1.0))) * gone, 0.0) : vec3(1.0);
}
/** What the thin sheet above this point (in this pass's direction) lets through, and how far above; 0 under open sky or thick paper. */
vec4 gdThrough(vec3 N) {
  int page = int(gdOn.z + 0.5) - 1;
  if (gdGlowOn == 0 || page < 0) return vec4(0.0);
  vec2 u = (gdGlowMat[page] * vec4(gdOn.xyw, 1.0)).xy * 0.5 + 0.5;
  if (any(lessThan(u, vec2(0.001))) || any(greaterThan(u, vec2(0.999)))) return vec4(0.0);
  vec4 g = textureLod(gdGlow, gdTileOf(page, u), 0.0);
  if (gdLeaves > 0) N = gdLeafM[page] * N;
  float up = g.a - gdOn.w;
  return up > 0.015 + gdGlowTexel * min(2.0, length(N.xy) / max(abs(N.z), 0.2)) && g.r + g.g + g.b > 0.0 ? vec4(g.rgb, up) : vec4(0.0);
}
/** What a glossy sheet mirrors: the app's baked room, or its plain grey one. World direction, y up. */
vec3 gdRoomAt(vec3 R, float rough) {
  vec3 C = vec3(R.x, -R.y, R.z);
  // a gloss mirrors the room; the lobe of a matte surface is as wide as its facets lean, or a lamp shows as a pale patch on it
  float wide = 1.1 * rough * rough;
  float s = max(0.6 * (0.02 + rough * 0.45), wide);
  if (gdEnvOn > 0.5) return gdEnvM * envSample(C, s);
  float blur = 0.03 + rough * 0.45;
  float up = smoothstep(-0.25, 1.0, C.z);
  float cam = smoothstep(cos(0.32 + blur), cos(max(0.32 - blur, 0.0) * 0.6), C.z);
  vec3 W = normalize(vec3(gdKey.y, gdKey.x, 0.9));
  float win = smoothstep(cos(0.5 + blur), cos(max(0.5 - blur, 0.0)), dot(C, W)) * gdKey.w / (1.0 + 4.0 * rough * rough * rough * rough);
  return gdRoom.rgb * (up * (0.22 + 0.5 * gdRoom.w) * (1.0 - 0.5 * cam) + win * 0.35 * gdRoom.w);
}
`;

/** The folds of a crumpled card (three/foldShadows.ts); nothing of it is in the program of a card without them. */
const FOLD_LINE = `#ifdef GD_FOLDS
// (the facet as it was baked, in place of the mesh's rounded one; the relief of the fibres stays on it)
// (pNd: the paper material's own normal for scattered light, material/glsl.ts)
if (gdFolded > 0.5) {
  vec3 gdLean = (viewMatrix * vec4(gdFoldN(gdW.xy) - gdNw, 0.0)).xyz;
  geometryNormal = normalize(geometryNormal + gdLean);
  pNd = normalize(pNd + gdLean);
  if (gdLamps > 0) material.diffuseContribution *= gdFoldLine(gdW.xy, normalize(gdPos[0].xyz - gdW * gdPos[0].w));
}
#endif
`;
const FOLD_SHADE = `    #ifdef GD_FOLDS
    // (the mesh's own shadow or that of the finer folds, whichever is deeper: they are the same ridge)
    if (!sky && gdFolded > 0.5) lit = min(lit, 1.0 - gdFoldShade(gdW.xy, L));
    #endif
`;

const LOOP = /* glsl */ `
#include <lights_fragment_begin>
// what the relief of a surface takes from the light on average, given back: a sheet is as light as its colour says
#ifndef GD_GAIN
#define GD_GAIN 1.0
#endif
// the sheet itself, without the relief of its fibres: what light can reach it at all
vec3 gdNw = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz);
float gdSky = 0.0;
// The colour of a matte thing is what one sees of it in even light, the reflection off its surface included: take that out of what
// scatters below the surface, or every colour is paler than it was chosen. (A gloss is seen apart from the colour.)
// Dark paper reflects less, and less is taken out of it, or dark green turns grey: its darkest channel is all that can be white light.
vec3 gdOff = (1.0 - metalnessFactor) * smoothstep(0.15, 0.4, material.roughness) * 0.6 * material.specularColor;
float gdLeast = min(material.diffuseContribution.r, min(material.diffuseContribution.g, material.diffuseContribution.b)) / max(gdOff.g, 1e-4);
float gdShare = clamp(gdLeast, 0.3, 1.0);
gdShare = mix(1.0, gdShare, (1.0 - metalnessFactor) * smoothstep(0.15, 0.4, material.roughness));
material.specularColor *= gdShare;
material.specularColorBlended *= gdShare;
material.specularF90 *= gdShare;
material.diffuseContribution = max(material.diffuseContribution - min(1.0, gdLeast / 2.2) * gdOff, vec3(0.0));
${FOLD_LINE}vec3 gdGone;
vec3 gdRingLeft = gdRingAt(material.diffuseContribution, gdGone);
vec4 gdGlowing = gdThrough(gdNw);
#ifdef P_THIN
bool gdThinHere = true;
#else
bool gdThinHere = gdGlowing.a > 0.0;
#endif
// (GD_SHARE: a picture with its light painted in: only how much of the light reaches it is wanted, gdSeen of gdTotal)
vec3 gdSeen = vec3(0.0), gdTotal = vec3(0.0);
#ifdef GD_DENT
// (ink in the groove of a pen, inks.ts: how much more or less light the bent paper gets than the sheet would, lamp by lamp and in every shadow)
vec3 gdFlat = vec3(0.0), gdPressed = vec3(0.0), gdNp = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
#endif
vec3 gdAll = vec3(0.0), gdKeep = vec3(0.0); // light on a flat sheet in the open (on a turned page: on the topmost sheet here); what bounces into full shadow
{
  vec2 gdo = gdW.xy - gdOcc.xy;
  float gdDim = 1.0 - gdOcc.w * exp(-dot(gdo, gdo) * gdOcc.z);
  for (int i = 0; i < ${MAX_SAMPLES}; i++) {
    if (i >= gdN) break;
    vec4 lp = gdPos[i];
    vec3 d = lp.xyz - gdW * lp.w;
    vec3 L = normalize(d);
    #if defined(GD_EVEN) || defined(GD_SHARE)
    // (beside the card: the light of the middle of the card everywhere, as the desk is painted straight down)
    vec3 E = gdCol[i];
    #else
    vec3 E = gdCol[i] * (gdDim * GD_GAIN);
    if (gdFall[i].w > 0.0) E *= pow(max(L.z, 1e-3) * gdFall[i].z * gdFall[i].x / (dot(d, d) + gdFall[i].y), gdFall[i].w);
    #endif
    float lit = dot(gdNw, L) > 0.0 ? gdLit(i, gdW, gdNw) : 0.0;
    #ifdef P_THIN
    // a thin sheet that leans away from the light is lit from behind and glows: what matters is whether its other side is in the light
    if (dot(gdNw, L) <= 0.0) lit = gdLit(i, gdW - gdNw * (2.0 * pThickMm), -gdNw);
    #endif
    #ifdef GD_OWN
    // wool and a clear dome shade themselves only in part: gdOwn() = up to which height, and how much of the light goes on through
    vec2 gdo2 = gdOwn();
    lit = mix(lit, gdLit(i, gdW + L * (max(gdo2.x - gdW.z, 0.0) / max(L.z, 0.2)), vec3(0.0, 0.0, 1.0)), gdo2.y);
    #endif
    bool sky = i >= gdLamps;
${FOLD_SHADE}    if (gdLeaves == 0) gdAll += E;
    else if (gdThinHere && dot(gdNw, L) > 0.0) gdAll += E * (dot(gdNw, L) / max(L.z, 0.05) * gdLit(i, gdW + gdNw * (gdGlowing.a + 0.02), gdNw));
    if (sky) gdKeep += E * gdBounce;
    if (sky) gdSky += lit / float(gdN - gdLamps);
    // (light off the neighbouring paper keeps crevices from going black)
    vec3 v = sky ? max(1.0 - (1.0 - lit) * (1.0 - gdBounce) * gdGone, 0.0) * gdRingLeft : vec3(lit);
    gdSeen += v * E;
    gdTotal += E;
    #ifdef GD_DENT
    gdFlat += v * E * (max(dot(gdNw, L), 0.0) / max(L.z, 0.05));
    gdPressed += v * E * (max(dot(gdNp, L), 0.0) / max(L.z, 0.05));
    #endif
    #ifndef GD_SHARE
    IncidentLight dl;
    dl.direction = normalize((viewMatrix * vec4(L, 0.0)).xyz);
    dl.color = v * E * (PI / max(L.z, 0.05));
    dl.visible = true;
    vec3 keep = reflectedLight.directSpecular;
    #ifdef USE_CLEARCOAT
    vec3 keepCoat = clearcoatSpecularDirect;
    #endif
    RE_Direct(dl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    // the sky's reflection comes from the room map; so do the lamps' when they are painted in it
    if (sky || gdLampSpec < 0.5) {
      reflectedLight.directSpecular = keep;
      #ifdef USE_CLEARCOAT
      clearcoatSpecularDirect = keepCoat;
      #endif
    }
    #endif
  }
  irradiance += PI * gdAll * gdGlowing.rgb;
  // light from below: off the card and the table
  irradiance += PI * gdBounce * (0.5 - 0.5 * gdNw.z) * gdDim;
}
#ifndef GD_SHARE
{
  vec3 Vw = (vec4(geometryViewDir, 0.0) * viewMatrix).xyz;
  float gdOpen = mix(0.35, 1.0, gdSky);
  radiance += gdRoomAt(reflect(-Vw, normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz)), material.roughness) * gdOpen;
  #ifdef USE_CLEARCOAT
  // (a lamp mirrored in the coating is brighter than a camera records next to white paper: roll it off, or the print turns pale)
  vec3 gdCoat = gdRoomAt(reflect(-Vw, normalize((vec4(geometryClearcoatNormal, 0.0) * viewMatrix).xyz)), material.clearcoatRoughness) * gdOpen;
  // (a true mirror shows the lamp small and bright: it stays)
  clearcoatRadiance += gdCoat / (1.0 + 0.15 * smoothstep(0.05, 0.08, material.clearcoatRoughness) * gdCoat);
  #endif
}
#endif
`;

const seen = new WeakSet<THREE.Material>();

/** Lights `m` with the sampled lights. Idempotent. */
export function litBy<M extends THREE.MeshPhysicalMaterial>(m: M, u: LightUniforms): M {
  if (seen.has(m)) return m;
  seen.add(m);
  const inner = m.onBeforeCompile.bind(m);
  const innerKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    inner(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 gdW; varying vec4 gdOn; attribute vec4 aLeaf; uniform int gdLeaves;').replace('#include <project_vertex>', '#include <project_vertex>\ngdW = (modelMatrix * vec4(transformed, 1.0)).xyz;\ngdOn = gdLeaves > 0 ? aLeaf : vec4(gdW.xy, 1.0, gdW.z);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${PARS}`)
      .replace('#include <lights_fragment_begin>', LOOP)
      // straight down the picture is parallel, but the eye is a camera above the card: highlights follow it
      .replace('#include <lights_fragment_maps>', '')
      .replace(LOOP, LOOP.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('( isOrthographic ) ? vec3( 0, 0, 1 ) :', '')));
    // (what is in the block is not a uniform too: three would send it for every mesh all the same. A shader written anew, without
    // the block, reads the few it declares as uniforms)
    const block = shader.fragmentShader.includes(LIGHT_BLOCK);
    for (const [name, value] of Object.entries(u)) if (!(block && IN_LIGHT_BLOCK.has(name))) shader.uniforms[name] = value;
  };
  m.customProgramCacheKey = () => `${innerKey()}|gd-lit`;
  return m;
}
