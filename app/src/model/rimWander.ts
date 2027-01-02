/**
 * The pale cut side of printed paper shows as a rim, and no hand makes it the same width all round: the blade tips one way and
 * the next, so the rim is wide here, gone there (a real magazine cut-out: a pale line on some stretches only). Pieces made from now
 * on (drawV 7, CutParams.unevenRim): the width of the cut side goes by `rimShare` along the outline, in Standard (the lip of
 * render/shaders/paper.ts) and in 3D paper and photos (the slant of the wall, three/scene3d/build.ts), at the same places.
 */

/** How far the rim strays from even, one entry per level: Daycare most, God-like exactly even. */
const BY_LEVEL = [1.6, 1.35, 1.15, 0.65, 0];

/** 0 = an even rim (also every piece made before the mark). `skill` is the ladder value. */
export function rimWander(look: { skill: number; unevenRim?: true }): number {
  const { skill, unevenRim } = look;
  if (!unevenRim) return 0;
  const x = Math.min(1, Math.max(0, skill)) * 4, i = Math.min(3, Math.floor(x));
  return BY_LEVEL[i] + (BY_LEVEL[i + 1] - BY_LEVEL[i]) * (x - i);
}

// (three slow waves over the sheet, in mm: stretches of a few mm to a few cm. The same numbers in the shader)
const WAVES = [[0.61, 0.27, 1.3], [-0.31, 0.83, 4.1], [0.19, -0.17, 2.2]] as const;
const SWING = 2.2, LEAN = 0.35, MOST = 2.2;
/** The widest rim there is, as a share of the even one. */
export const RIM_MOST = MOST;

/** The width of the rim where the blades leaned so far (pieces with layer.coreV, cut/lean.ts): 0 = as the usual hand, in standard deviations of it, + outwards. */
export function rimShareOf(lean: number, wander: number): number {
  // (a practised hand leans less, but it leans: on a piece cut by a Master some 30 % of the edge shows nothing, at Kindergarten 40)
  const v = 1 + 1.08 * Math.sqrt(wander) * (1.05 * lean - 0.27), room = MOST - 1;
  // (towards the widest it grows more and more slowly: cut off there, a whole snip had one width, like a ruled line)
  return v <= 0 ? 0 : v <= 1 ? v : 1 + room * (1 - Math.exp(-(v - 1) / room));
}

/** Tools whose blades lean. */
export const bladesLean = (look: { tool: string; leans?: true }): boolean => !!look.leans && (look.tool === 'scissors' || look.tool === 'knife' || look.tool === 'pinking' || look.tool === 'deckle');

/** The width of the rim at a place on the sheet, as a share of the even one: 0 (none) .. 2.2. `x`, `y`: the paper's own mm. */
export function rimShare(x: number, y: number, wander: number): number {
  if (!wander) return 1;
  let v = 0;
  for (const [kx, ky, p] of WAVES) v += Math.sin(kx * x + ky * y + p) / WAVES.length;
  return Math.min(MOST, Math.max(0, 1 + wander * (SWING * v - LEAN)));
}

export const RIM_GLSL = /* glsl */ `
uniform float u_rimWander;
// (u_rimWander below 0: how the blades leaned there, snip by snip, read from the piece's own fields: cut/lean.ts)
float g_rimLean = 1.0;
float rimShare(vec2 p) {
  if (u_rimWander < 0.0) return g_rimLean;
  float v = ${WAVES.map(([kx, ky, p]) => `sin(dot(p, vec2(${kx}, ${ky})) + ${p})`).join(' + ')};
  return clamp(1.0 + u_rimWander * (${SWING} * v / ${WAVES.length}.0 - ${LEAN}), 0.0, ${MOST});
}
`;
