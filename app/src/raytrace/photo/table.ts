/**
 * The program's own tables (render/shaders/surface.ts; the wooden one with a closer look, wood.ts) as something the tracer can lay the
 * card on: their colour and, beside it, how the surface leans, shines and how smooth it is at every point. Painted once by the
 * graphics card in square tiles, each as sharp as the picture shows it: a pore of oak is no wider than one or two pixels.
 */
import type { Project } from '../../model/types';
import type { GLKit } from '../../render/glkit';
import { COLOR, HEADER, NOISE, VORONOI } from '../../render/shaders/common';
import { SURFACES } from '../../render/shaders/surface';
import { tablePlacement } from '../../render/tablePlace';
import { SURFACE_KIND } from '../../three/render/table';
import type { RtCamera, RtMaterial, RtMesh, RtScene, RtTexture } from '../scene';
import { FLAT } from '../skin';
import { breathe, painted } from './heavy';
import { LIVED_IN, WOOD } from './wood';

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
uniform float u_lived; // wood.ts LIVED_IN
${COLOR}
${NOISE}
${VORONOI}
/** A place on the canvas (mm) -> on the table. */
vec2 laid(vec2 q) { return mat2(u_turn.x, u_turn.y, -u_turn.y, u_turn.x) * (q - u_mid) + u_mid + u_turn.zw; }
${wood ? WOOD : SURFACES}
void main() {
  mat2 turn = mat2(u_turn.x, u_turn.y, -u_turn.y, u_turn.x);
  vec3 alb; vec2 grad; float gloss, rough;
  vec2 p = laid(u_rect.xy + v_uv * u_rect.zw);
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
  /** What is painted, and the part of it that is laid. */
  rect: Rect;
  tile: Rect;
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

/** A square of the table and how many pixels wide it is painted. */
export interface Tile {
  rect: Rect;
  px: number;
}
/** Texels for one pixel of the picture; the most a tile may have, and all of them together (as much memory as two whole pages of each kind). */
const FINER = 1.6, TILE_PX = 1400, ALL_PX = 30e6;

/**
 * The square of 2 x half mm round `mid`, cut up until each part is about as fine as the pictures show it. `tall`: pixels from the top to
 * the bottom of each picture. What no camera sees is painted coarsely: it only gives its colour to the light.
 */
export function tiles(cams: readonly { camera: RtCamera; tall: number }[], mid: [number, number], half: number): Tile[] {
  // pixels of a picture for a mm of table at x, y; 0 = outside all of them
  const fine = (x: number, y: number): number => {
    let most = 0;
    for (const { camera: c, tall } of cams) {
      const d = [x - c.eye[0], y - c.eye[1], -c.eye[2]], dot = (v: readonly number[]): number => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
      const deep = dot(c.forward), r2 = dot3(c.right, c.right), d2 = dot3(c.down, c.down);
      if (deep > 1 && Math.abs(dot(c.right) / r2 / deep) < 1.04 && Math.abs(dot(c.down) / d2 / deep) < 1.04) most = Math.max(most, tall / (2 * Math.sqrt(d2) * deep));
    }
    return most;
  };
  const out: Tile[] = [];
  const part = (x: number, y: number, side: number): void => {
    let most = 0;
    for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) most = Math.max(most, fine(x + (side * i) / 8, y + (side * j) / 8));
    const want = most * side * FINER;
    if (side > 100 || (want > TILE_PX && side > 12)) return [0, 1].forEach((j) => [0, 1].forEach((i) => part(x + (side * i) / 2, y + (side * j) / 2, side / 2)));
    out.push({ rect: [x, y, side, side], px: Math.min(TILE_PX, Math.max(48, Math.ceil(want / 16) * 16)) });
  };
  part(mid[0] - half, mid[1] - half, 2 * half);
  const k = Math.min(1, Math.sqrt(ALL_PX / out.reduce((a, t) => a + t.px ** 2, 0)));
  return out.map((t) => ({ ...t, px: Math.max(48, Math.floor(t.px * k)) }));
}
const dot3 = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const isWood = (project: Project): boolean => (SURFACE_KIND[project.background.surface] ?? 1) === 1;
/** Name and sources of the program that paints this card's table: seconds of work for some drivers, so it is asked for early. */
export const tableProgram = (project: Project): [name: string, vs: string, fs: string] => (isWood(project) ? ['raytrace-photo-wood', VS, FS(true)] : ['raytrace-photo-table', VS, FS(false)]);

/** The first patch is all of the table, coarse; then the tiles. */
export async function paintTable(kit: GLKit, noise: WebGLTexture, project: Project, parts: readonly Tile[]): Promise<Patch[]> {
  const { gl } = kit, dpmm = project.canvas.dpi / 25.4, w = project.canvas.widthPx / dpmm, h = project.canvas.heightPx / dpmm;
  const surface = project.background.surface, wood = isWood(project), { turn } = tablePlacement(project.id, w, h);
  const paint = async (rect: Rect, px: number, what: number): Promise<RtTexture> => {
    const t = kit.target(px, px, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    try {
      t.bind();
      for (const c of [gl.BLEND, gl.SCISSOR_TEST, gl.DEPTH_TEST, gl.CULL_FACE]) gl.disable(c);
      gl.colorMask(true, true, true, true);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      const p = kit.program(...tableProgram(project)).use().tex('u_noise', noise)
        .f('u_rect', ...rect).f('u_turn', ...turn).f('u_mid', w / 2, h / 2).f('u_shine', ...(SHINE[surface] ?? [1, 1])).f('u_pix', rect[2] / px)
        .i('u_what', what);
      if (wood) p.f('u_lived', LIVED_IN.on);
      else p.i('u_kind', SURFACE_KIND[surface]);
      kit.drawQuad();
      await painted(gl);
      const data = new Uint8Array(px * px * 4);
      t.bind();
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.readPixels(0, 0, px, px, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return { width: px, height: px, data };
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      t.dispose();
    }
  };
  const out: Patch[] = [];
  for (const { rect: [x, y, side], px } of [{ rect: [w / 2 - 1500, h / 2 - 1500, 3000, 3000] as Rect, px: 1000 }, ...parts]) {
    // (one texel more all round, so that a tile goes on where its neighbour ends)
    const e = side / (px - 2), rect: Rect = [x - e, y - e, side + 2 * e, side + 2 * e], colour = await paint(rect, px, 0);
    await breathe();
    out.push({ rect, tile: [x, y, side, side], colour, skin: await paint(rect, px, 1) });
    await breathe();
  }
  return out;
}

/** The table's top is this far under the lowest point of the card's back (mm). The card bows by itself (shape/life.ts), so its edges stand higher. */
const GAP_MM = 0.05;

/** Puts the table under the card, in place of the plain ground fromScene3D lays (its first mesh and material). */
export function layTable(rt: RtScene, table: Patch[]): void {
  const quad = ([x, y, w, h]: Rect, z: number, material: number, r: Rect): RtMesh => {
    const at = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    return {
      positions: Float32Array.from(at.flatMap(([x, y]) => [x, y, z])), normals: Float32Array.from(at.flatMap(() => [0, 0, 1])),
      uvs: Float32Array.from(at.flatMap(([x, y]) => [(x - r[0]) / r[2], (y - r[1]) / r[3]])), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), material,
    };
  };
  table.forEach((p, k) => {
    const look: RtMaterial = { color: [1, 1, 1], texture: rt.textures.push(p.colour) - 1, transmit: 0, thicknessMm: 1, roughness: 0.25, f0: 0.02, tooth: 0, skin: { texture: rt.textures.push(p.skin) - 1, relief: 'own' } };
    // (the coarse one lies under the tiles, a hair lower: no ray slips through between two of them)
    if (k) rt.meshes.push(quad(p.tile, -GAP_MM, rt.materials.push(look) - 1, p.rect));
    else [rt.materials[0], rt.meshes[0]] = [look, quad(p.tile, -GAP_MM - 0.02, 0, p.rect)];
  });
}
