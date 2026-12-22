/**
 * What the card lies on in the tilted view, as in 3D paper: the work mat of the straight-down view (render/deskSheet.ts) as a body on its
 * table, or, when the user chose a table, that surface (render/shaders/surface.ts) at the same place as straight down. Painted once by the
 * graphics card as pictures, sharp round the card and coarser further away. A photo has tables of its own (photo/table.ts).
 */
import type { Project } from '../model/types';
import { DESK_FLAT_LEVEL } from '../render/deskPass';
import { matMesh, paintDesk, type DeskRect } from '../render/deskSheet';
import type { GLKit, RenderTarget } from '../render/glkit';
import { COLOR, HEADER, NOISE, VORONOI } from '../render/shaders/common';
import type { DeskLight } from '../render/shaders/desk';
import { SURFACES } from '../render/shaders/surface';
import { tablePlacement } from '../render/tablePlace';
import type { WorkSurface } from '../render/workSurface';
import { SURFACE_KIND } from '../three/render/table';
import { FADE_MM } from '../three/render/workDesk';
import type { RtMaterial, RtMesh, RtScene, RtTexture } from './scene';
import { FLAT } from './skin';

const VS = `#version 300 es
layout(location=0) in vec2 a_unit;
out vec2 v_uv;
void main() { v_uv = a_unit; gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = /* glsl */ `${HEADER}
in vec2 v_uv;
out vec4 o;
uniform vec4 u_rect;   // the part painted: x, y, width, height, canvas mm
uniform vec4 u_turn;   // how the card lies on the table (tablePlace.ts)
uniform vec2 u_mid;
uniform vec4 u_pix;    // mm per texel of the inner, middle and outer square; w: of this one
uniform vec2 u_half;   // half the side of the inner and the middle one
uniform int u_kind;
uniform int u_what;    // 0 colour, 1 skin (skin.ts skinTexel)
${COLOR}
${NOISE}
${VORONOI}
${SURFACES}
void main() {
  mat2 turn = mat2(u_turn.x, u_turn.y, -u_turn.y, u_turn.x);
  vec3 alb; vec2 grad; float gloss, rough;
  vec2 at = u_rect.xy + v_uv * u_rect.zw - u_mid;
  // (what is too fine to see is left out, more of it further away: the same on both sides of the edge of a square, or the edge shows)
  float r = length(at), fine = mix(mix(u_pix.x, u_pix.y, smoothstep(0.5, 1.0, r / u_half.x)), u_pix.z, smoothstep(0.55, 1.0, r / u_half.y));
  surface(u_kind, turn * at + u_mid + u_turn.zw, max(fine, u_pix.w), alb, grad, gloss, rough);
  if (u_what == 0) { o = vec4(toSrgb(alb), 1.0); return; }
  vec2 n = -(grad * turn) / sqrt(1.0 + dot(grad, grad));
  o = vec4(toSrgb(vec3(${FLAT.toFixed(6)} * (1.0 + 0.98 * clamp(n, -1.0, 1.0)), 0.5 * min(1.0, gloss))), rough * rough);
}`;
export const TABLE_PROGRAM: [name: string, vs: string, fs: string] = ['raytrace-table', VS, FS];

/** A part of the table: a rectangle at a height, with its picture. */
interface Part { rect: DeskRect; z: number; colour: RtTexture; skin?: RtTexture }
export interface Tilted { parts: Part[]; mat?: { spec: WorkSurface; rect: DeskRect; colour: RtTexture } }

/** Reads the picture back and frees it. `turned`: its first row is the lower edge. */
function pixels(gl: WebGL2RenderingContext, t: RenderTarget, turned: boolean): RtTexture {
  const { width, height } = t, data = new Uint8Array(width * height * 4), row = 4 * width;
  t.bind();
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  t.dispose();
  if (turned) for (let a = 0, b = (height - 1) * row, keep = new Uint8Array(row); a < b; a += row, b -= row) {
    keep.set(data.subarray(a, a + row));
    data.copyWithin(a, b, b + row);
    data.set(keep, b);
  }
  return { width, height, data };
}

/** (the tracer lights it: only the colours are painted, as bright as the desk is straight down) */
const EVEN: DeskLight = { dir: [0, 0, 1], col: [0, 0, 0], amb: [DESK_FLAT_LEVEL, DESK_FLAT_LEVEL, DESK_FLAT_LEVEL], dist: 900 };
/** Longest side of the pictures of the mat, of the table near it and of the rest (a page of the tracer's pictures is 4096 px, with a rim). */
const MAT_PX = 4088, NEAR_PX = 2600, FAR_PX = 1400;

export function paintMat(kit: GLKit, spec: WorkSurface): Tilted {
  const { mat: m, card } = spec, near = 150, far = FADE_MM[1] + 40, cx = card.x + card.w / 2, cy = card.y + card.h / 2;
  const paint = (rect: DeskRect, side: number): RtTexture => {
    const k = side / Math.max(rect[2], rect[3]);
    return pixels(kit.gl, paintDesk(kit, spec, EVEN, rect, Math.round(rect[2] * k), Math.round(rect[3] * k)), true);
  };
  const around = (by: number): DeskRect => [m.x - by, m.y - by, m.w + 2 * by, m.h + 2 * by], rest: DeskRect = [cx - far, cy - far, 2 * far, 2 * far];
  return {
    parts: [{ rect: rest, z: -m.thick - 0.05, colour: paint(rest, FAR_PX) }, { rect: around(near), z: -m.thick, colour: paint(around(near), NEAR_PX) }],
    mat: { spec, rect: around(0.5), colour: paint(around(0.5), MAT_PX) },
  };
}

/** Half the side of each square round the middle of the card (mm), and its pixels; the largest first. */
const RINGS = (long: number): { half: number; px: number }[] => [{ half: FADE_MM[1] + 100, px: 1024 }, { half: 430, px: 2048 }, { half: 0.5 * long + 45, px: 2048 }];

export function paintTilted(kit: GLKit, noise: WebGLTexture, project: Project): Tilted {
  const { gl } = kit, dpmm = project.canvas.dpi / 25.4, w = project.canvas.widthPx / dpmm, h = project.canvas.heightPx / dpmm;
  const { turn } = tablePlacement(project.id, w, h), kind = SURFACE_KIND[project.background.surface] ?? 1;
  const rings = RINGS(Math.max(w, h)), [outer, middle, inner] = rings.map((r) => (2 * r.half) / r.px);
  const paint = (rect: DeskRect, px: number, what: number): RtTexture => {
    const t = kit.target(px, px, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    t.bind();
    for (const c of [gl.BLEND, gl.SCISSOR_TEST, gl.DEPTH_TEST, gl.CULL_FACE]) gl.disable(c);
    gl.colorMask(true, true, true, true);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    kit.program(...TABLE_PROGRAM).use().tex('u_noise', noise)
      .f('u_rect', ...rect).f('u_turn', ...turn).f('u_mid', w / 2, h / 2).f('u_pix', inner, middle, outer, rect[2] / px).f('u_half', rings[2].half, rings[1].half).i('u_kind', kind).i('u_what', what);
    kit.drawQuad();
    return pixels(gl, t, false);
  };
  // (inside each other, a hair apart)
  return { parts: rings.map(({ half, px }, i): Part => {
    const rect: DeskRect = [w / 2 - half, h / 2 - half, 2 * half, 2 * half];
    return { rect, z: -0.11 + 0.03 * i, colour: paint(rect, px, 0), skin: paint(rect, px, 1) };
  }) };
}

/** Puts it under the card, in place of the plain ground fromScene3D lays (its first mesh). */
export function layTilted(rt: RtScene, { parts, mat }: Tilted): void {
  const add = (mesh: Omit<RtMesh, 'material'>, colour: RtTexture, more: Partial<RtMaterial>): void => {
    const look: RtMaterial = { color: [1, 1, 1], texture: rt.textures.push(colour) - 1, transmit: 0, thicknessMm: 1, roughness: 0.5, f0: 0.02, tooth: 0, ...more };
    rt.meshes.push({ ...mesh, material: rt.materials.push(look) - 1 });
  };
  for (const { rect: [x, y, w, h], z, colour, skin } of parts) {
    const quad = { positions: Float32Array.of(x, y, z, x + w, y, z, x + w, y + h, z, x, y + h, z), normals: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1), uvs: Float32Array.of(0, 0, 1, 0, 1, 1, 0, 1), indices: Uint32Array.of(0, 1, 2, 0, 2, 3) };
    add(quad, colour, skin ? { roughness: 0.25, skin: { texture: rt.textures.push(skin) - 1, relief: 'own' } } : {});
  }
  if (mat) {
    const { positions, normals, indices, wall } = matMesh(mat.spec), [x, y, w, h] = mat.rect, m = mat.spec.mat, uvs = new Float32Array(2 * wall.length);
    // (the wall has the colour of the rubber just inside the rounded edge, where nothing is printed)
    const inside = (v: number, mid: number, half: number): number => mid + Math.min(half, Math.max(-half, v - mid));
    for (let i = 0; i < wall.length; i++) {
      const d = wall[i] ? 0.3 : 0;
      uvs.set([(inside(positions[3 * i], m.cx, m.w / 2 - d) - x) / w, (inside(positions[3 * i + 1], m.cy, m.h / 2 - d) - y) / h], 2 * i);
      if (!wall[i]) positions[3 * i + 2] -= 0.05; // (the card's back is at 0)
    }
    add({ positions, normals, uvs, indices }, mat.colour, { roughness: 0.7 });
  }
  rt.meshes[0] = rt.meshes.pop()!;
}
