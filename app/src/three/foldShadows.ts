/**
 * The folds of a card that was crumpled as a whole throw their shadows in 3D paper, as they do in Standard and in photos.
 * ?foldshadows=0 in the address leaves them out, in the development server and the test build only: to compare, and to time.
 *
 * Two things were missing before:
 *  - The shadow maps begin at the highest thing on the card (Scene3D.topMm). The card itself was not counted: the ridges of a crumpled one
 *    stand higher than flat card by millimetres, were cut off by the maps and threw nothing (scene3d/build.ts).
 *  - The meshes have a point every 1.3 mm, which rounds a sharp ridge off, and the fine ridges are in the baked slopes only, not in the
 *    heights the meshes are made from. So the lit materials read both as finely as they were baked (`ridgesOf`): each facet leans as it
 *    does in Standard, a ray towards the lamp says what is in the shade of a ridge, and a ridge has the thin pale line, with a dark one
 *    beside it, that Standard gives it. The numbers are those of render/shaders/crease.ts.
 */
import type { CreaseHeights } from '../crumple/heights';
import { TEST_SWITCHES } from '../testSwitches';
import type { Scene3D } from './scene3d/types';

const without = TEST_SWITCHES && typeof location !== 'undefined' && new URLSearchParams(location.search).get('foldshadows') === '0';
/** (a test sets globalThis.__foldShadows to look both ways) */
export const foldShadows = (): boolean => !TEST_SWITCHES || ((globalThis as { __foldShadows?: boolean }).__foldShadows ?? !without);

/** A value every so many mm (the baked picture has one every 0.2). */
const CELL_MM = 0.25;
let last: NonNullable<Scene3D['ridges']> | null = null;

/** The folds as a picture, W x H mm: slope along x and y (y up), height, 0. The last one is kept: a card is built anew at every change of a piece. */
export function ridgesOf(folds: CreaseHeights, W: number, H: number): NonNullable<Scene3D['ridges']> {
  const key = `${folds.key}|${W}|${H}`;
  if (last?.key === key) return last;
  const w = Math.ceil(W / CELL_MM), h = Math.ceil(H / CELL_MM), data = new Float32Array(4 * w * h);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k += 4) {
    const x = (i + 0.5) * CELL_MM, y = (j + 0.5) * CELL_MM, g = folds.slope?.(x, y) ?? [0, 0];
    data[k] = g[0];
    data[k + 1] = -g[1];
    data[k + 2] = folds.at(x, y);
  }
  return (last = { key, w, h, cell: CELL_MM, data });
}

/**
 * For the lit materials of the papers of a crumpled card (render/litMaterial.ts, GD_FOLDS), gdFolded: whether this one has the folds. (One
 * program for both: a piece that is moved has them no longer, and waited 0.7 s for a program of its own at the letting go.) gdW: world mm, y up.
 */
export const FOLD_SHADE_GLSL = /* glsl */ `
#ifdef GD_FOLDS
uniform highp sampler2D gdRidge;
uniform float gdFolded;
uniform vec2 gdRidgeAt;       // 1 / the size of the picture, mm
vec4 gdFoldAt(vec2 p) { return textureLod(gdRidge, vec2(p.x, -p.y) * gdRidgeAt, 0.0); }
float gdRidgeH(vec2 p) { return gdFoldAt(p).z; }
// does the paper stand above the ray to this point of the lamp?
float gdFoldShade(vec2 p, vec3 L) {
  float across = length(L.xy);
  if (across < 1e-3) return 0.0;
  vec2 to = L.xy / across;
  float rise = L.z / across, h0 = gdRidgeH(p), t = 0.0, over = 0.0, stride = 0.4;
  for (int i = 0; i < 7; i++) {
    t += stride;
    over = max(over, gdRidgeH(p + to * t) - h0 - rise * t);
    stride *= 1.3;
  }
  return 0.75 * smoothstep(0.02, 0.25, over);
}
// (+ on a ridge, per mm)
float gdConvex(vec2 p) {
  const float e = 0.4;
  return -(gdFoldAt(p + vec2(e, 0.0)).x - gdFoldAt(p - vec2(e, 0.0)).x + gdFoldAt(p + vec2(0.0, e)).y - gdFoldAt(p - vec2(0.0, e)).y) / (2.0 * e);
}
/** How the paper leans here, world axes. */
vec3 gdFoldN(vec2 p) { return normalize(vec3(-gdFoldAt(p).xy, 1.0)); }
float gdFoldHash(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
float gdFoldNoise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gdFoldHash(i), gdFoldHash(i + vec2(1.0, 0.0)), f.x), mix(gdFoldHash(i + vec2(0.0, 1.0)), gdFoldHash(i + vec2(1.0)), f.x), f.y);
}
// the broken line along a ridge, and a dark one beside it on the side away from the main lamp
float gdFoldLine(vec2 p, vec3 L) {
  vec2 to = L.xy / max(length(L.xy), 1e-4);
  float line = smoothstep(0.35, 1.4, gdConvex(p)), lee = smoothstep(0.35, 1.4, gdConvex(p + to * 0.55)) * (1.0 - line);
  float uneven = smoothstep(0.2, 0.8, gdFoldNoise(p * 0.55)) * (0.6 + 0.8 * gdFoldNoise(p * 2.1 + 17.0));
  return (1.0 + 0.16 * line * uneven) * (1.0 - 0.2 * lee * (0.3 + 0.7 * uneven));
}
#endif
`;
