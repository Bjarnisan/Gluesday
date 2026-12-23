/**
 * The work surface (workSurface.ts) for a view that is not straight down: the program of the editing view (shaders/desk.ts) paints parts of
 * it as pictures, once, and the 3D renderers lay those on a real mat of 3 mm on a real table. So there is one mat, with the same lines, digits
 * and colours at the same place under the card, and nothing new to compile. Canvas mm, y down, z up; the mat's top is z = 0, where the card lies.
 */
import type { Project } from '../model/types';
import { hasHoles } from '../model/burn';
import { layoutOf } from './capture/caps';
import type { LightInfo, RenderInput } from './contracts';
import { plainLightFrom, surfaceForView } from './deskPass';
import type { GLKit, RenderTarget } from './glkit';
import { DESK_FS, DESK_POST_DEFAULT, DESK_PROGRAM, DESK_UNIFORMS, DESK_VS, deskUniforms, type DeskLight } from './shaders/desk';
import { MAT_BEVEL_MM, type WorkSurface } from './workSurface';

export type DeskRect = readonly [x: number, y: number, w: number, h: number];

/** Does the card lie on the work mat? Otherwise the user chose a table, and that is in the picture straight down too. */
export const liesOnMat = (p: Project): boolean => layoutOf(p).surround !== 'table' || p.background.surface === 'cutting-mat';

/** Is the mat to be seen in a picture of the card straight down? Round the card, or through a hole burnt in one shown without a table. */
export const matInPicture = (p: Project): boolean => (layoutOf(p).surround === 'table' ? p.background.surface === 'cutting-mat' : hasHoles(p.burn));

/**
 * The mat of the screen under a card in a picture (saved, thumbnail, film, print), for exactly the pixels of one frame: the table pass reads it
 * as the colour of the table (shaders/surface.ts, three/render/table.ts). `at`: canvas px of its upper left corner; `scale`: px per canvas px.
 */
export function paintMatUnder(kit: GLKit, { project, workSurface }: RenderInput, light: LightInfo, at: readonly [number, number], w: number, h: number, scale: number): RenderTarget {
  const k = project.canvas.dpi / 25.4, per = k * scale;
  return paintDesk(kit, surfaceForView(workSurface, project.canvas), plainLightFrom(light), [at[0] / k, at[1] / k, w / per, h / per], w, h);
}

/** The mat and the table without the card, as sRGB, `w` x `h` px; the first row of pixels is the LOWER edge of `rect`. */
export function paintDesk(kit: GLKit, spec: WorkSurface, light: DeskLight, [x, y, wide, high]: DeskRect, w: number, h: number): RenderTarget {
  const { gl } = kit, k = w / wide;
  const t = kit.target(w, h, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
  t.bind();
  gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
  for (const c of [gl.BLEND, gl.SCISSOR_TEST, gl.DEPTH_TEST, gl.CULL_FACE]) gl.disable(c);
  gl.colorMask(true, true, true, true);
  const u = deskUniforms(spec, { zoom: 1, dpr: 1, pxPerMm: k, panX: -x * k, panY: h - (y + high) * k, vpW: w, vpH: h }, light, { ...DESK_POST_DEFAULT, vignette: 0, ditherLsb: 0 });
  // (a card turned inside out is infinitely far away from everything: no hole, no shadow; its middle stays, for the lamp)
  const [x0, y0, x1, y1] = u.u_cardRect as readonly number[];
  u.u_cardRect = [x1 + 1e4, y1 + 1e4, x0 - 1e4, y0 - 1e4];
  const p = kit.program(DESK_PROGRAM, DESK_VS, DESK_FS).use();
  for (const { name, type } of DESK_UNIFORMS) {
    const v = u[name];
    if (type === 'int') p.i(name, v as number);
    else p.f(name, ...(typeof v === 'number' ? [v] : v));
  }
  kit.drawQuad();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return t;
}

/** How far down the rounding of the edge goes. */
const BEVEL_DROP_MM = 0.45;
const CORNER_STEPS = 10;

export interface MatMesh {
  /** Canvas mm, y down, z up. */
  positions: Float32Array;
  /** Outwards; straight up on the top. */
  normals: Float32Array;
  /** All faces the same way round: counter-clockwise seen from outside, with y down turned up (x, -y, z). */
  indices: Uint32Array;
  /** Per point: 0 on the top and its rounded edge, else 1 (upper end of the wall) or 2 (its foot). */
  wall: Uint8Array;
}

/** The mat as a body: its flat top, the rounded edge, and the wall down to the table. */
export function matMesh({ mat: m }: Pick<WorkSurface, 'mat'>): MatMesh {
  // the outline: middle of each corner, and the way outwards
  const ring: { cx: number; cy: number; nx: number; ny: number }[] = [];
  const corners = [[m.x + m.w - m.radius, m.y + m.radius, -90], [m.x + m.w - m.radius, m.y + m.h - m.radius, 0], [m.x + m.radius, m.y + m.h - m.radius, 90], [m.x + m.radius, m.y + m.radius, 180]];
  for (const [cx, cy, from] of corners) for (let i = 0; i <= CORNER_STEPS; i++) {
    const a = ((from + (90 * i) / CORNER_STEPS) * Math.PI) / 180;
    ring.push({ cx, cy, nx: Math.cos(a), ny: Math.sin(a) });
  }
  const n = ring.length, positions: number[] = [m.cx, m.cy, 0], normals: number[] = [0, 0, 1], wall: number[] = [0], indices: number[] = [];
  const s = Math.SQRT1_2;
  const loop = (inset: number, z: number, side: number, up: number, part: number): void => {
    for (const { cx, cy, nx, ny } of ring) {
      const r = m.radius - inset;
      positions.push(cx + nx * r, cy + ny * r, z);
      normals.push(nx * side, ny * side, up);
      wall.push(part);
    }
  };
  loop(MAT_BEVEL_MM, 0, 0, 1, 0);
  loop(0, -BEVEL_DROP_MM, s, s, 0);
  loop(0, -BEVEL_DROP_MM, 1, 0, 1);
  // (a little into the table, or light creeps in under it)
  loop(0, -m.thick - 0.3, 1, 0, 2);
  const at = (k: number, i: number): number => 1 + k * n + (i % n);
  for (let i = 0; i < n; i++) {
    indices.push(0, at(0, i + 1), at(0, i));
    for (const k of [0, 2]) indices.push(at(k, i), at(k, i + 1), at(k + 1, i), at(k + 1, i), at(k, i + 1), at(k + 1, i + 1));
  }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), indices: Uint32Array.from(indices), wall: Uint8Array.from(wall) };
}
