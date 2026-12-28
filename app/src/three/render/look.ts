/** What a mesh of the scene is drawn with, and how it casts its shadow. */
import * as THREE from 'three';

export interface Look {
  /** One per geometry group. */
  materials: THREE.MeshPhysicalMaterial[];
  caster: THREE.ShaderMaterial | null;
  /** Light the whole sheet lets through, linear rgb (tissue, vellum, thin print paper); absent: none. */
  through?: THREE.Color;
  dispose(): void;
}

/** For the map of what glows from behind (lighting.ts): what a sheet lets through, and its height. */
export function glowFor(through: THREE.Color, leaves: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    uniforms: { gdT: { value: through }, gdLeaves: leaves },
    // (pages of a folded card: each as it lies flat, Mesh3D.onLeaf)
    vertexShader: 'attribute vec4 aLeaf; uniform int gdLeaves; varying float vZ; void main() { vec3 p = gdLeaves > 0 ? aLeaf.xyw : position; vZ = p.z; gl_Position = projectionMatrix * vec4(p, 1.0); }',
    fragmentShader: 'varying float vZ; uniform vec3 gdT; void main() { gl_FragColor = vec4(gdT, vZ); }',
  });
}

/**
 * Casts the shadow of a sheet. A painted film lets light through where it is thin: in each pass it casts only where it is denser than
 * that pass's threshold, the same one everywhere, so the average is a shadow of the film's density without any pattern.
 */
/** Colour of a sheet's face, for the edge shadow beside it (ring.ts): the uniforms its own material reads it from. */
export interface FaceColour {
  pSheetCol: { value: THREE.Color };
  pAlbedo?: { value: THREE.Texture };
  pAlbedoUv?: { value: THREE.Vector4 };
}

/**
 * A film with a part of it painted sharper (decals.ts Decal3D.sharp): the sharp part where it is, the whole film elsewhere.
 * One program with and without such a part: there is none where gdWin puts every point outside it.
 */
export const FILM_AT = `uniform sampler2D gdSharp; uniform vec4 gdWin; uniform vec4 gdFade;
vec4 gdFilmAt(vec4 whole, vec2 uv) {
  vec2 q = (uv - gdWin.xy) * gdWin.zw;
  vec4 sharp = texture2D(gdSharp, q);
  vec4 in4 = vec4(q, 1.0 - q) / gdFade;
  return mix(whole, sharp, clamp(min(min(in4.x, in4.y), min(in4.z, in4.w)), 0.0, 1.0));
}`;

export interface SharpUniforms {
  gdSharp: { value: THREE.Texture };
  gdWin: { value: THREE.Vector4 };
  gdFade: { value: THREE.Vector4 };
}

/** `uv`: Decal3D.sharp; `fade`: over how much of the part it goes into the whole film at its left, lower, right and upper side. */
export type SharpPart = { tex: THREE.Texture; uv: readonly number[]; fade: readonly number[] };

export function sharpUniforms(whole: THREE.Texture, part?: SharpPart): SharpUniforms {
  const four = (v: readonly number[]) => ({ value: new THREE.Vector4().fromArray(v as number[]) });
  return { gdSharp: { value: part?.tex ?? whole }, gdWin: four(part?.uv ?? [2, 2, 0.001, 0.001]), gdFade: four(part?.fade ?? [1, 1, 1, 1]) };
}

export function casterFor(pass: { value: number }, film: THREE.Texture | null, face?: FaceColour, sharp?: SharpUniforms): THREE.ShaderMaterial {
  const printed = !!face?.pAlbedo;
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    colorWrite: false,
    defines: { ...(film ? { GD_FILM: '' } : {}), ...(printed ? { GD_PRINTED: '' } : {}) },
    // (gdTop: place in the stack and how much of an edge shadow it makes, for ring.ts, which draws the casters with colour; pass -1, or -2: the pages of a folded card as they lie flat)
    uniforms: { ...(film ? (sharp ?? sharpUniforms(film)) : {}), gdPass: pass, gdFilm: { value: film }, gdTop: { value: new THREE.Vector2(0, 0) }, gdFace: face?.pSheetCol ?? { value: new THREE.Color(0, 0, 0) }, ...(printed ? { pAlbedo: face!.pAlbedo!, pAlbedoUv: face!.pAlbedoUv! } : {}) },
    vertexShader: 'attribute vec4 aLeaf; uniform float gdPass; varying vec2 vUvT; varying float vZ; void main() { vec3 p = gdPass < -1.5 ? aLeaf.xyw : position; vUvT = uv; vZ = p.z; gl_Position = projectionMatrix * vec4(p, 1.0); }',
    fragmentShader: `varying vec2 vUvT; varying float vZ; uniform vec2 gdTop; uniform float gdPass; uniform sampler2D gdFilm; uniform vec3 gdFace;
#ifdef GD_PRINTED
uniform sampler2D pAlbedo; uniform vec4 pAlbedoUv;
#endif
#ifdef GD_FILM
${FILM_AT}
#endif
void main() {
  vec3 c = gdFace;
#ifdef GD_PRINTED
  c = texture2D(pAlbedo, vUvT * pAlbedoUv.zw + pAlbedoUv.xy).rgb;
#endif
#ifdef GD_FILM
  vec4 film = gdFilmAt(texture2D(gdFilm, vUvT), vUvT);
  float t = 1.0 - film.a;
  c = film.rgb / max(film.a, 0.01);
  c *= c;
  // (golden-ratio steps: any run of passes spreads its thresholds evenly)
  if (gdPass < 0.0 ? t > 0.95 : fract(0.5 + 0.61803399 * gdPass) < t) discard;
#endif
  // (the colour in one number, 12 steps of each channel: a half float holds every whole number up to 2048)
  c = floor(sqrt(clamp(c, 0.0, 1.0)) * 11.0 + 0.5);
  gl_FragColor = vec4(vZ, gdTop, c.r + 12.0 * c.g + 144.0 * c.b);
}`,
  });
}
