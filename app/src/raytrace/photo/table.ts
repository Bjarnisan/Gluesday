/**
 * The program's own tables (render/shaders/surface.ts; the wooden one with a closer look, wood.ts) as something the tracer can lay the
 * card on: their colour and, beside it, how the surface leans, shines and how smooth it is at every point. Painted once by the
 * graphics card in squares inside each other: sharp under and round the card, coarser where the picture ends and beyond.
 */
import type { Project } from '../../model/types';
import type { GLKit } from '../../render/glkit';
import { COLOR, HEADER, NOISE, VORONOI } from '../../render/shaders/common';
import { SURFACES } from '../../render/shaders/surface';
import { tablePlacement } from '../../render/tablePlace';
import { SURFACE_KIND } from '../../three/render/table';
import type { RtCamera, RtMaterial, RtMesh, RtScene, RtTexture } from '../scene';
import { FLAT } from '../skin';
import { breathe } from './heavy';
import { WOOD } from './wood';

const VS = `#version 300 es
layout(location=0) in vec2 a_unit;
out vec2 v_uv;
void main() { v_uv = a_unit; gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = (wood: boolean): string => /* glsl */ `${HEADER}
in vec2 v_uv;
out vec4 o;
uniform vec4 u_rect;   // the part painted: x, y, width, height, canvas mm
uniform vec4 u_turn;   // how the card lies on the table (tablePlace.ts)
uniform vec2 u_mid;
uniform vec2 u_shine;  // times the table's own gloss and roughness
uniform float u_pix;   // mm per texel
uniform int u_kind;
uniform int u_what;    // 0 colour, 1 skin
${COLOR}
${NOISE}
${VORONOI}
${wood ? WOOD : SURFACES}
void main() {
  mat2 turn = mat2(u_turn.x, u_turn.y, -u_turn.y, u_turn.x);
  vec3 alb; vec2 grad; float gloss, rough;
  vec2 p = turn * (u_rect.xy + v_uv * u_rect.zw - u_mid) + u_mid + u_turn.zw;
  ${wood ? 'photoWood(p, u_pix, alb, grad, gloss, rough);' : 'surface(u_kind, p, u_pix, alb, grad, gloss, rough);'}
  if (u_what == 0) { o = vec4(toSrgb(alb), 1.0); return; }
  gloss = min(1.0, gloss * u_shine.x); rough = min(1.0, rough * u_shine.y);
  vec2 n = -(grad * turn) / sqrt(1.0 + dot(grad, grad));
  // (skin.ts skinTexel: the tilt round FLAT, mirroring as a share of 0.08, GGX alpha; all but alpha are read through an sRGB picture)
  o = vec4(toSrgb(vec3(${FLAT.toFixed(6)} * (1.0 + 0.98 * clamp(n, -1.0, 1.0)), 0.5 * gloss)), rough * rough);
}`;

/** How each table shines in a photo: the program's `gloss` suits its own flat light. */
const SHINE: Record<string, [gloss: number, rough: number]> = { 'cutting-mat': [5, 0.8] };

type Rect = [number, number, number, number];
export interface Patch {
  colour: RtTexture;
  skin: RtTexture;
  rect: Rect;
}

/** How far from the middle of the card the picture sees the table (mm), at most `most`: the corners of the picture followed down. */
export function footprint(cam: RtCamera, mid: [number, number], most: number): number {
  let far = 0;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const d = [0, 1, 2].map((k) => cam.forward[k] + sx * cam.right[k] + sy * cam.down[k]);
    if (d[2] > -1e-3) return most;
    const t = -cam.eye[2] / d[2];
    far = Math.max(far, Math.abs(cam.eye[0] + d[0] * t - mid[0]), Math.abs(cam.eye[1] + d[1] * t - mid[1]));
  }
  return Math.min(most, far);
}

const isWood = (project: Project): boolean => (SURFACE_KIND[project.background.surface] ?? 1) === 1;
/** Name and sources of the program that paints this card's table: seconds of work for some drivers, so it is asked for early. */
export const tableProgram = (project: Project): [name: string, vs: string, fs: string] => (isWood(project) ? ['raytrace-photo-wood', VS, FS(true)] : ['raytrace-photo-table', VS, FS(false)]);

/** `rings`: half the side of each square round the middle of the card, mm, and its pixels, from the inner to the outer one. */
export async function paintTable(kit: GLKit, noise: WebGLTexture, project: Project, rings: { half: number; px: number }[]): Promise<Patch[]> {
  const { gl } = kit, dpmm = project.canvas.dpi / 25.4, w = project.canvas.widthPx / dpmm, h = project.canvas.heightPx / dpmm;
  const surface = project.background.surface, wood = isWood(project), { turn } = tablePlacement(project.id, w, h);
  const paint = (rect: Rect, px: number, what: number): RtTexture => {
    const t = kit.target(px, px, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    try {
      t.bind();
      for (const c of [gl.BLEND, gl.SCISSOR_TEST, gl.DEPTH_TEST, gl.CULL_FACE]) gl.disable(c);
      gl.colorMask(true, true, true, true);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      const p = kit.program(...tableProgram(project)).use().tex('u_noise', noise)
        .f('u_rect', ...rect).f('u_turn', ...turn).f('u_mid', w / 2, h / 2).f('u_shine', ...(SHINE[surface] ?? [1, 1])).f('u_pix', rect[2] / px)
        .i('u_what', what);
      if (!wood) p.i('u_kind', SURFACE_KIND[surface]);
      kit.drawQuad();
      const data = new Uint8Array(px * px * 4);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.readPixels(0, 0, px, px, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return { width: px, height: px, data };
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      t.dispose();
    }
  };
  const out: Patch[] = [];
  for (const { half, px } of rings) {
    const rect: Rect = [w / 2 - half, h / 2 - half, 2 * half, 2 * half], colour = paint(rect, px, 0);
    await breathe();
    out.push({ rect, colour, skin: paint(rect, px, 1) });
    await breathe();
  }
  return out;
}

/** The table's top is this far under the lowest point of the card's back (mm). The card bows by itself (shape/life.ts), so its edges stand higher. */
const GAP_MM = 0.05;

/** Puts the table under the card, in place of the plain ground fromScene3D lays (its first mesh and material). */
export function layTable(rt: RtScene, table: Patch[]): void {
  const quad = (x0: number, y0: number, x1: number, y1: number, material: number, r: Rect): RtMesh => {
    const at = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    return {
      positions: Float32Array.from(at.flatMap(([x, y]) => [x, y, -GAP_MM])), normals: Float32Array.from(at.flatMap(() => [0, 0, 1])),
      uvs: Float32Array.from(at.flatMap(([x, y]) => [(x - r[0]) / r[2], (y - r[1]) / r[3]])), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), material,
    };
  };
  table.forEach((p, k) => {
    const look: RtMaterial = { color: [1, 1, 1], texture: rt.textures.push(p.colour) - 1, transmit: 0, thicknessMm: 1, roughness: 0.25, f0: 0.02, tooth: 0, skin: { texture: rt.textures.push(p.skin) - 1, relief: 'own' } };
    const r = p.rect, X0 = r[0], Y0 = r[1], X1 = r[0] + r[2], Y1 = r[1] + r[3];
    if (!k) {
      rt.materials[0] = look;
      rt.meshes[0] = quad(X0, Y0, X1, Y1, 0, r);
      return;
    }
    const m = rt.materials.push(look) - 1, n = table[k - 1].rect, x0 = n[0], y0 = n[1], x1 = n[0] + n[2], y1 = n[1] + n[3];
    rt.meshes.push(quad(X0, Y0, X1, y0, m, r), quad(X0, y1, X1, Y1, m, r), quad(X0, y0, x0, y1, m, r), quad(x1, y0, X1, y1, m, r));
  });
}
