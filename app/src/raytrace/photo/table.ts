/**
 * The program's own tables (render/shaders/surface.ts; each with a closer look: wood.ts, cloth.ts, kraft.ts) as something the tracer can lay the
 * card on: their colour and, beside it, how the surface leans, shines and how smooth it is at every point. Painted once by the
 * graphics card in square tiles, each as sharp as the picture shows it: a pore of oak is no wider than one or two pixels.
 * "Cutting mat" is the mat of the straight-down view (render/workSurface.ts), a real thing with an edge, lying on the wooden table.
 */
import type { Project } from '../../model/types';
import type { GLKit } from '../../render/glkit';
import { COLOR, HEADER, NOISE, VORONOI } from '../../render/shaders/common';
import { SURFACES } from '../../render/shaders/surface';
import { tablePlacement } from '../../render/tablePlace';
import { SURFACE_KIND } from '../../three/render/table';
import { MAT_BEVEL_MM, matSdf, type WorkMat } from '../../render/workSurface';
import { cutToOutline, matEdge, matOutline } from '../mat';
import type { RtCamera, RtMaterial, RtMesh, RtScene, RtTexture, V3 } from '../scene';
import { FLAT } from '../skin';
import { FELT, LINEN } from './cloth';
import { BOARDS } from './birch';
import { OLD_BOARDS } from './acacia';
import { breathe, painted } from './heavy';
import { KRAFT } from './kraft';
import { MAT, matUniforms } from './matLook';
import { GREY_PAPER } from './places/greyPaper';
import { VARNISHED } from './places/varnish';
import { usedUniforms, wornOn } from './used';
import { LIVED_IN, wearUniforms } from './wear';
import { WOOD } from './wood';

const VS = `#version 300 es
layout(location=0) in vec2 a_unit;
out vec2 v_uv;
void main() { v_uv = a_unit; gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
type Look = 'boards' | 'oldBoards' | 'wood' | 'dark' |'grey' | 'mat' | 'linen' | 'kraft' | 'felt' | 'other';
/** Each look: its text, and how it is called. (`other`: the plain backdrop, as everywhere in the program.) */
const LOOKS: Record<Look, [glsl: string, call: string]> = {
  boards: [BOARDS, 'photoBoards(p, pc, '], oldBoards: [OLD_BOARDS, 'photoOldBoards(p, pc, '],
  wood: [WOOD, 'photoWood(p, pc, '], dark: [VARNISHED, 'photoVarnished(p, pc, '], grey: [GREY_PAPER, 'photoStudio(p, pc, '], mat: [MAT, 'photoMat(p, '], linen: [LINEN, 'photoLinen(p, '], kraft: [KRAFT, 'photoKraft(p, '], felt: [FELT, 'photoFelt(p, '], other: [SURFACES, 'surface(u_kind, p, '],
};
/** By the number of the surface (three/render/table.ts SURFACE_KIND); what is not there is `other`. */
const BY_KIND: Partial<Record<number, Look>> = { 1: 'wood', 3: 'linen', 4: 'kraft', 5: 'felt', 6: 'dark', 7: 'grey' };
const FS = (look: Look): string => /* glsl */ `${HEADER}
in vec2 v_uv;
out vec4 o;
uniform vec4 u_rect;   // the part painted: x, y, width, height, canvas mm
uniform vec4 u_turn;   // how the card lies on the table (tablePlace.ts)
uniform vec2 u_mid;
uniform float u_pix;   // mm per texel
uniform int u_kind;
uniform int u_what;    // 0 colour, 1 skin
uniform float u_lived; // wear.ts LIVED_IN
${COLOR}
${NOISE}
${VORONOI}
/** A place on the canvas (mm) -> on the table. */
vec2 laid(vec2 q) { return mat2(u_turn.x, u_turn.y, -u_turn.y, u_turn.x) * (q - u_mid) + u_mid + u_turn.zw; }
${LOOKS[look][0]}
void main() {
  mat2 turn = mat2(u_turn.x, u_turn.y, -u_turn.y, u_turn.x);
  vec3 alb; vec2 grad; float gloss, rough;
  vec2 pc = u_rect.xy + v_uv * u_rect.zw, p = laid(pc);
  ${LOOKS[look][1]}u_pix, alb, grad, gloss, rough);
  if (u_what == 0) { o = vec4(toSrgb(alb), 1.0); return; }
  gloss = min(1.0, gloss); rough = min(1.0, rough);
  vec2 n = -(grad * turn) / sqrt(1.0 + dot(grad, grad));
  // (skin.ts skinTexel: the tilt round FLAT, mirroring as a share of 0.08, GGX alpha; all but alpha are read through an sRGB picture)
  o = vec4(toSrgb(vec3(${FLAT.toFixed(6)} * (1.0 + 0.98 * clamp(n, -1.0, 1.0)), 0.5 * gloss)), rough * rough);
}`;

type Rect = [number, number, number, number];
export interface Patch {
  colour: RtTexture;
  skin: RtTexture;
  /** What is painted, and the part of it that is laid. */
  rect: Rect;
  tile: Rect;
  /** It is the mat, not the table under it. */
  mat?: boolean;
  varnish?: boolean;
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
  mat?: boolean;
}
/** Texels for one pixel of the picture; the most a tile may have, and all of them together (as much memory as two whole pages of each kind). */
const FINER = 1.6, TILE_PX = 1400, ALL_PX = 30e6;

/**
 * The square of 2 x half mm round `mid`, cut up until each part is about as fine as the pictures show it. `tall`: pixels from the top to
 * the bottom of each picture. What no camera sees is painted coarsely: it only gives its colour to the light. With a mat: its own tiles, and
 * those of the table it does not hide.
 */
export function tiles(cams: readonly { camera: RtCamera; tall: number }[], mid: [number, number], half: number, mat: WorkMat | null = null): Tile[] {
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
    const px = Math.min(TILE_PX, Math.max(48, Math.ceil(want / 16) * 16)), rect: Rect = [x, y, side, side];
    if (!mat || ![[x, y], [x + side, y], [x, y + side], [x + side, y + side]].every(([x, y]) => matSdf({ mat }, { x, y }) < -1)) out.push({ rect, px });
    if (mat && x < mat.x + mat.w && x + side > mat.x && y < mat.y + mat.h && y + side > mat.y) out.push({ rect, px, mat: true });
  };
  part(mid[0] - half, mid[1] - half, 2 * half);
  const k = Math.min(1, Math.sqrt(ALL_PX / out.reduce((a, t) => a + t.px ** 2, 0)));
  return out.map((t) => ({ ...t, px: Math.max(48, Math.floor(t.px * k)) }));
}
const dot3 = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const onMat = (project: Project): boolean => project.background.surface === 'cutting-mat';
const program = (look: Look): [name: string, vs: string, fs: string] => [`raytrace-photo-${look}`, VS, FS(look)];
/** A card with Project.woodAs has its wooden tables from birch.ts and acacia.ts (RND-232), the one under a cutting mat too. */
const FROM_LOGS: Partial<Record<Look, Look>> = { wood: 'boards', dark: 'oldBoards' };
const looks = (project: Project): Look[] => {
  const all: Look[] = onMat(project) ? ['wood', 'mat'] : [BY_KIND[SURFACE_KIND[project.background.surface] ?? 1] ?? 'other'];
  return project.woodAs ? all.map((l) => FROM_LOGS[l] ?? l) : all;
};
/** Name and sources of the programs that paint this card's table: seconds of work for some drivers, so they are asked for early. */
export const tablePrograms = (project: Project): [name: string, vs: string, fs: string][] => looks(project).map(program);

/** The first patch is all of the table, coarse, and the second all of the mat if there is one; then the tiles. */
export async function paintTable(kit: GLKit, noise: WebGLTexture, project: Project, parts: readonly Tile[], mat: WorkMat | null = null, fine = false): Promise<Patch[]> {
  const { gl } = kit, dpmm = project.canvas.dpi / 25.4, w = project.canvas.widthPx / dpmm, h = project.canvas.heightPx / dpmm;
  const under = looks(project)[0], { turn } = tablePlacement(project.id, w, h);
  const paint = async (rect: Rect, px: number, what: number, look: Look): Promise<RtTexture> => {
    const t = kit.target(px, px, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    try {
      t.bind();
      for (const c of [gl.BLEND, gl.SCISSOR_TEST, gl.DEPTH_TEST, gl.CULL_FACE]) gl.disable(c);
      gl.colorMask(true, true, true, true);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      // (the card lies straight on the lines of its mat, as one sees it straight down; the mat lies on the table as it was put there)
      const p = kit.program(...program(look)).use().tex('u_noise', noise)
        .f('u_rect', ...rect).f('u_turn', ...(look === 'mat' ? [1, 0, 0, 0] : turn)).f('u_mid', w / 2, h / 2).f('u_pix', rect[2] / px)
        .i('u_what', what);
      if (look === 'other') p.i('u_kind', SURFACE_KIND[project.background.surface]);
      // (no cup ring on the boards of RND-232: it looked drawn)
      const logs = look === 'boards' || look === 'oldBoards';
      if (logs || look === 'wood' || look === 'dark' || look === 'grey' || look === 'mat') for (const [name, ...value] of [['u_lived', logs ? wornOn(project) : LIVED_IN.on] as const, ...wearUniforms(project.id, w, h)]) p.f(name, ...(logs && name === 'u_ring' ? [0, 0, 0, 0] : value));
      if (logs) for (const [name, ...value] of usedUniforms(project.id, w, h)) p.f(name, ...value);
      if (look === 'wood') p.f('u_whole', fine ? 1 : 0);
      if (look === 'mat') for (const [name, ...value] of matUniforms(mat!)) p.f(name, ...value);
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
  const whole: Tile[] = [{ rect: [w / 2 - 1500, h / 2 - 1500, 3000, 3000], px: 1000 }], long = mat ? Math.max(mat.w, mat.h) : 0;
  if (mat) whole.push({ rect: [mat.x, mat.y, long, long], px: 1000, mat: true });
  for (const { rect: [x, y, side], px, mat: own } of [...whole, ...parts]) {
    // (one texel more all round, so that a tile goes on where its neighbour ends)
    const e = side / (px - 2), rect: Rect = [x - e, y - e, side + 2 * e, side + 2 * e], look: Look = own ? 'mat' : under, colour = await paint(rect, px, 0, look);
    await breathe();
    out.push({ rect, tile: [x, y, side, side], colour, skin: await paint(rect, px, 1, look), mat: own, varnish: look === 'dark' });
    await breathe();
  }
  return out;
}

/** The table's top is this far under the lowest point of the card's back (mm). The card bows by itself (shape/life.ts), so its edges stand higher. */
const GAP_MM = 0.05;

/** Puts the table under the card, in place of the plain ground fromScene3D lays (its first mesh and material); with a mat, that on top of it. */
export function layTable(rt: RtScene, table: Patch[], mat: WorkMat | null = null): void {
  const flat = (at: readonly (readonly number[])[], z: number, material: number, r: Rect): RtMesh => ({
    positions: Float32Array.from(at.flatMap(([x, y]) => [x, y, z])), normals: Float32Array.from(at.flatMap(() => [0, 0, 1])),
    uvs: Float32Array.from(at.flatMap(([x, y]) => [(x - r[0]) / r[2], (y - r[1]) / r[3]])), indices: Uint32Array.from({ length: 3 * (at.length - 2) }, (_, i) => (i % 3 ? Math.floor(i / 3) + (i % 3) : 0)), material,
  });
  const quad = ([x, y, w, h]: Rect, z: number, material: number, r: Rect): RtMesh => flat([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], z, material, r);
  const top = mat ? matOutline(mat, MAT_BEVEL_MM) : [], floor = -GAP_MM - (mat?.thick ?? 0);
  if (mat) {
    // (its side, where it was cut to size, takes less light than the top and is rougher)
    const c = mat.colour.map((v) => 0.85 * v ** 2.2) as V3;
    // (its foot goes a little into the wood: no light creeps in under it)
    rt.meshes.push({ ...matEdge(mat, -GAP_MM, floor - 0.3), material: rt.materials.push({ color: c, transmit: 0, thicknessMm: 1, roughness: 0.4, f0: 0.035, tooth: 0 }) - 1 });
  }
  let first = true;
  table.forEach((p, k) => {
    const look: RtMaterial = { color: [1, 1, 1], texture: rt.textures.push(p.colour) - 1, transmit: 0, thicknessMm: 1, roughness: 0.25, f0: 0.02, tooth: 0, skin: { texture: rt.textures.push(p.skin) - 1, relief: 'own' }, ...(p.varnish && { varnish: true }) };
    // (the coarse one lies under the tiles, a hair lower: no ray slips through between two of them)
    if (p.mat) {
      const part = cutToOutline(p.tile, top);
      if (part.length > 2) rt.meshes.push(flat(part, -GAP_MM - (first ? 0.02 : 0), rt.materials.push(look) - 1, p.rect));
      first = false;
    } else if (k) rt.meshes.push(quad(p.tile, floor, rt.materials.push(look) - 1, p.rect));
    else [rt.materials[0], rt.meshes[0]] = [look, quad(p.tile, floor - 0.02, 0, p.rect)];
  });
}
