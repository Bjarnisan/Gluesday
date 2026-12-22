/**
 * What the card lies on in the tilted view: the program's own surfaces (render/shaders/surface.ts), the same place of the same table as
 * straight down and as in 3D paper. Painted once by the graphics card, colour and skin, in squares inside each other (photo/table.ts lays
 * them): sharp round the card, coarser further away. A photo has tables of its own.
 */
import type { Project } from '../model/types';
import type { GLKit } from '../render/glkit';
import { COLOR, HEADER, NOISE, VORONOI } from '../render/shaders/common';
import { SURFACES } from '../render/shaders/surface';
import { tablePlacement } from '../render/tablePlace';
import { layoutOf } from '../render/capture/caps';
import { SURFACE_KIND } from '../three/render/table';
import type { Patch } from './photo/table';
import type { RtTexture } from './scene';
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
uniform float u_pix;   // mm per texel
uniform int u_kind;
uniform int u_what;    // 0 colour, 1 skin (skin.ts skinTexel)
${COLOR}
${NOISE}
${VORONOI}
${SURFACES}
void main() {
  mat2 turn = mat2(u_turn.x, u_turn.y, -u_turn.y, u_turn.x);
  vec3 alb; vec2 grad; float gloss, rough;
  surface(u_kind, turn * (u_rect.xy + v_uv * u_rect.zw - u_mid) + u_mid + u_turn.zw, u_pix, alb, grad, gloss, rough);
  if (u_what == 0) { o = vec4(toSrgb(alb), 1.0); return; }
  vec2 n = -(grad * turn) / sqrt(1.0 + dot(grad, grad));
  o = vec4(toSrgb(vec3(${FLAT.toFixed(6)} * (1.0 + 0.98 * clamp(n, -1.0, 1.0)), 0.5 * min(1.0, gloss))), rough * rough);
}`;
export const TABLE_PROGRAM: [name: string, vs: string, fs: string] = ['raytrace-table', VS, FS];

/** The surface that is seen beside the card when the view is tilted: a card without a table lies on the mat, as in 3D paper. */
export const tiltedSurface = (p: Project): string => (layoutOf(p).surround === 'table' ? p.background.surface : 'cutting-mat');

/** Half the side of each square round the middle of the card (mm), and its pixels. Beyond `FADE_MM` nothing is seen of the last one. */
const RINGS = (long: number): { half: number; px: number }[] => [{ half: 0.5 * long + 45, px: 2048 }, { half: 430, px: 2048 }, { half: 1000, px: 1024 }];
/** The table goes over into the dark round it, mm from the middle of the card. */
export const FADE_MM = [420, 900] as const;

export function paintTilted(kit: GLKit, noise: WebGLTexture, project: Project): Patch[] {
  const { gl } = kit, dpmm = project.canvas.dpi / 25.4, w = project.canvas.widthPx / dpmm, h = project.canvas.heightPx / dpmm;
  const { turn } = tablePlacement(project.id, w, h), kind = SURFACE_KIND[tiltedSurface(project)] ?? 1;
  const paint = (rect: Patch['rect'], px: number, what: number): RtTexture => {
    const t = kit.target(px, px, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    try {
      t.bind();
      for (const c of [gl.BLEND, gl.SCISSOR_TEST, gl.DEPTH_TEST, gl.CULL_FACE]) gl.disable(c);
      gl.colorMask(true, true, true, true);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      kit.program(...TABLE_PROGRAM).use().tex('u_noise', noise)
        .f('u_rect', ...rect).f('u_turn', ...turn).f('u_mid', w / 2, h / 2).f('u_pix', rect[2] / px).i('u_kind', kind).i('u_what', what);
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
  return RINGS(Math.max(w, h)).map(({ half, px }): Patch => {
    const rect: Patch['rect'] = [w / 2 - half, h / 2 - half, 2 * half, 2 * half];
    return { rect, tile: rect, colour: paint(rect, px, 0), skin: paint(rect, px, 1) };
  });
}
