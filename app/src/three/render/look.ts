/** What a mesh of the scene is drawn with, and how it casts its shadow. */
import * as THREE from 'three';

export interface Look {
  /** One per geometry group. */
  materials: THREE.MeshPhysicalMaterial[];
  caster: THREE.ShaderMaterial | null;
  /** Share of the light the whole sheet lets through (tissue, vellum, thin print paper). */
  open?: number;
  dispose(): void;
}

/**
 * Casts the shadow of a sheet. A painted film lets light through where it is thin: so many texels of the map stay open there. They
 * change from pass to pass, so the average is a shadow of the film's density.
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
  // (golden-ratio steps: after any number of passes each texel was open for its share of them)
  float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))) + 0.61803399 * gdPass);
  if (n < t) discard;
#endif
  gl_FragColor = vec4(1.0);
}`,
  });
}
