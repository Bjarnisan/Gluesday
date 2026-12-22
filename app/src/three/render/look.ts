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
export function glowFor(through: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    uniforms: { gdT: { value: through } },
    vertexShader: 'varying float vZ; void main() { vZ = position.z; gl_Position = projectionMatrix * vec4(position, 1.0); }',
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
    uniforms: { gdPass: pass, gdFilm: { value: film } },
    vertexShader: 'varying vec2 vUvT; void main() { vUvT = uv; gl_Position = projectionMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUvT; uniform float gdPass; uniform sampler2D gdFilm;
void main() {
#ifdef GD_FILM
  float t = 1.0 - texture2D(gdFilm, vUvT).a;
  // (golden-ratio steps: any run of passes spreads its thresholds evenly)
  if (fract(0.5 + 0.61803399 * gdPass) < t) discard;
#endif
  gl_FragColor = vec4(1.0);
}`,
  });
}
