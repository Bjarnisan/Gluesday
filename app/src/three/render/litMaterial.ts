/**
 * Puts the sampled light (lighting.ts) into any three.js MeshPhysicalMaterial, on top of whatever its own onBeforeCompile does:
 * three's scene lights stay empty, the material's BRDF is used as it is. OUTPUT UNITS as in scene3d: light 1 on albedo 1 = 1.
 */
import * as THREE from 'three';
import { ENV_SAMPLE } from '../../render/shaders/environment';
import { edgeOcclusionTintGlsl, EDGE_GLSL_CONSTANTS } from '../../render/edgeOcclusion';
import { MAX_SAMPLES, type LightUniforms } from './lighting';

const TINT = `${EDGE_GLSL_CONSTANTS.filter(([n]) => n.startsWith('EO_TINT')).map(([n, v]) => `const float ${n} = ${v.toFixed(4)};`).join('\n')}\n${edgeOcclusionTintGlsl()}`;

const PARS = /* glsl */ `
varying vec3 gdW;
uniform int gdN;
uniform int gdLamps;
uniform vec4 gdPos[${MAX_SAMPLES}];
uniform vec3 gdCol[${MAX_SAMPLES}];
uniform vec4 gdFall[${MAX_SAMPLES}];
uniform mat4 gdMat[${MAX_SAMPLES}];
uniform vec4 gdTile[${MAX_SAMPLES}];
#define GD_LIT
uniform highp sampler2DShadow gdShadow;
uniform highp sampler2D gdGlow;
uniform mat4 gdGlowMat;
uniform int gdGlowOn;
uniform float gdGlowTexel;
uniform float gdBias;
uniform float gdTexel;
uniform vec3 gdBounce;
uniform vec4 gdOcc;
uniform float gdLampSpec;
uniform float gdEnvOn;
uniform highp sampler2D gdRing;
uniform vec4 gdRingBox;
uniform int gdRingOn;
uniform highp sampler2D gdEnvTex;
uniform vec3 gdEnvFloor;
uniform mat3 gdEnvM;
uniform vec4 gdRoom;
uniform vec4 gdKey;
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
  return texture(gdShadow, vec3(gdTile[i].xy + u.xy * gdTile[i].zw, u.z));
}
${TINT}
/** The edge shadow at this point: what it leaves of the light of the sky, per channel of the paper it falls on. */
vec3 gdRingAt(vec3 P, vec3 paper) {
  if (gdRingOn == 0) return vec3(1.0);
  vec2 u = (P.xy - gdRingBox.xy) * gdRingBox.zw;
  if (any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) return vec3(1.0);
  vec4 r = textureLod(gdRing, u, 0.0);
  // (only on what the map saw from above: not on the upper side of the step, not under a flap)
  float low = texelFetch(gdRing, ivec2(u * vec2(textureSize(gdRing, 0))), 0).g;
  float k = r.r * (1.0 - smoothstep(0.02, 0.05, abs(P.z - low)));
  return k > 0.0 ? max(1.0 - k * eoTint(sqrt(clamp(paper, 0.0, 1.0))), 0.0) : vec3(1.0);
}
/** What the thin sheet above this point (in this pass's direction) lets through; 0 under open sky or thick paper. */
vec3 gdThrough(vec3 P, vec3 N) {
  if (gdGlowOn == 0) return vec3(0.0);
  vec2 u = (gdGlowMat * vec4(P, 1.0)).xy * 0.5 + 0.5;
  if (any(lessThan(u, vec2(0.001))) || any(greaterThan(u, vec2(0.999)))) return vec3(0.0);
  vec4 g = textureLod(gdGlow, u, 0.0);
  return g.a > P.z + 0.015 + gdGlowTexel * min(2.0, length(N.xy) / max(abs(N.z), 0.2)) ? g.rgb : vec3(0.0);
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
vec3 gdRingLeft = gdRingAt(gdW, material.diffuseContribution);
vec3 gdAll = vec3(0.0), gdKeep = vec3(0.0); // light on a flat sheet in the open; what bounces into full shadow
{
  vec2 gdo = gdW.xy - gdOcc.xy;
  float gdDim = 1.0 - gdOcc.w * exp(-dot(gdo, gdo) * gdOcc.z);
  for (int i = 0; i < ${MAX_SAMPLES}; i++) {
    if (i >= gdN) break;
    vec4 lp = gdPos[i];
    vec3 d = lp.xyz - gdW * lp.w;
    vec3 L = normalize(d);
    vec3 E = gdCol[i] * (gdDim * GD_GAIN);
    if (gdFall[i].w > 0.0) E *= pow(max(L.z, 1e-3) * gdFall[i].z * gdFall[i].x / (dot(d, d) + gdFall[i].y), gdFall[i].w);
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
    gdAll += E;
    if (sky) gdKeep += E * gdBounce;
    if (sky) gdSky += lit / float(gdN - gdLamps);
    // (light off the neighbouring paper keeps crevices from going black)
    vec3 v = sky ? mix(gdBounce, vec3(1.0), lit) * gdRingLeft : vec3(lit);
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
  }
  irradiance += PI * gdAll * gdThrough(gdW, gdNw);
  // light from below: off the card and the table
  irradiance += PI * gdBounce * (0.5 - 0.5 * gdNw.z) * gdDim;
}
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
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 gdW;').replace('#include <project_vertex>', '#include <project_vertex>\ngdW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${PARS}`)
      .replace('#include <lights_fragment_begin>', LOOP)
      // straight down the picture is parallel, but the eye is a camera above the card: highlights follow it
      .replace('#include <lights_fragment_maps>', '')
      .replace(LOOP, LOOP.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('( isOrthographic ) ? vec3( 0, 0, 1 ) :', '')));
  };
  m.customProgramCacheKey = () => `${innerKey()}|gd-lit`;
  return m;
}
