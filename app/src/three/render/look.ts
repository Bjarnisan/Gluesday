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
export function casterFor(pass: { value: number }, film: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    colorWrite: false,
    defines: film ? { GD_FILM: '' } : {},
    // (gdTop: place in the stack and how much of an edge shadow it makes, for ring.ts, which draws the casters with colour; pass -1, or -2: the pages of a folded card as they lie flat)
    uniforms: { gdPass: pass, gdFilm: { value: film }, gdTop: { value: new THREE.Vector2(0, 0) } },
    vertexShader: 'attribute vec4 aLeaf; uniform float gdPass; varying vec2 vUvT; varying float vZ; void main() { vec3 p = gdPass < -1.5 ? aLeaf.xyw : position; vUvT = uv; vZ = p.z; gl_Position = projectionMatrix * vec4(p, 1.0); }',
    fragmentShader: `varying vec2 vUvT; varying float vZ; uniform vec2 gdTop; uniform float gdPass; uniform sampler2D gdFilm;
void main() {
#ifdef GD_FILM
  float t = 1.0 - texture2D(gdFilm, vUvT).a;
  // (golden-ratio steps: any run of passes spreads its thresholds evenly)
  if (gdPass < 0.0 ? t > 0.95 : fract(0.5 + 0.61803399 * gdPass) < t) discard;
#endif
  gl_FragColor = vec4(vZ, gdTop, 1.0);
}`,
  });
}
