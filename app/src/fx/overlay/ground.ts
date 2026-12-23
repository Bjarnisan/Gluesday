/**
 * The animations in the tilted view. They are drawn as always, straight down on the desk in card mm, but on a canvas that lies on the table:
 * the browser shows it in the perspective of the 3D picture (a CSS matrix3d). So a piece slides over the table to where its scrap then lies.
 * The pictures of the pieces come out of the tilted frame, laid flat again.
 */
import type { V3 } from '../../ui/pages/card3d/book';
import { eyeFrame, eyeProjector, type Eye } from '../../ui/pages/card3d/project';
import { creaseHeights } from '../../crumple/heights';
import { getPaperType } from '../../model/papers';
import type { Project } from '../../model/types';
import { cardSheet } from '../../sheet/card';
import { deskHeight } from '../../desk/top';
import { liesOnMat } from '../../render/deskSheet';
import { currentWorkSurface } from '../../ui/viewport/workSurfaceView';
import { smooth } from '../types';

/** How high the card's face is over the mat at card mm: a bent or crumpled sheet. Beside the card it runs down to 0, beside the mat the table is lower. */
export type Rise = (x: number, y: number) => number;
const RUNS_OUT_MM = 25;
export function riseOf(p: Project): Rise {
  const mm = 25.4 / p.canvas.dpi, w = p.canvas.widthPx * mm, h = p.canvas.heightPx * mm;
  const paper = p.background.paper, thick = paper.thicknessMm ?? getPaperType(paper.type).thicknessMm;
  const sheet = cardSheet(p)?.sheet, folds = creaseHeights(p), mat = liesOnMat(p) ? currentWorkSurface() : null;
  return (x, y) => {
    const cx = Math.min(w, Math.max(0, x)), cy = Math.min(h, Math.max(0, y)), beside = Math.hypot(x - cx, y - cy);
    if (beside >= RUNS_OUT_MM) return deskHeight(mat, x, y);
    return (thick + Math.max(0, sheet?.height(cx, cy) ?? 0) + (folds?.at(cx, cy) ?? 0)) * (1 - smooth(beside / RUNS_OUT_MM));
  };
}

/** Desk round the card that the canvas covers, mm, and the most px it has. */
const REACH_MM = 220;
const MOST_PX = 8e6;

export interface Ground {
  /** Canvas px per mm, and its size in px. */
  k: number;
  w: number;
  h: number;
  /** Card mm of its top left corner. */
  x: number;
  y: number;
  /** The eye: card mm, and its height over the table. */
  eye: { x: number; y: number; z: number };
  /** Canvas px -> place in the viewport (CSS px), row by row, w > 0 in front of the eye. */
  toScreen: number[];
  /** The same for one mm of height. */
  up: number[];
}

/** `dpr`: device px per CSS px. The eye may move while something plays: with the ground from `before` the canvas keeps its size. */
export function groundOf(eye: Eye, card: { w: number; h: number }, dpr: number, before?: Ground | null): Ground {
  const x = -REACH_MM, y = -REACH_MM, wide = card.w + 2 * REACH_MM, high = card.h + 2 * REACH_MM;
  const seen = eyeProjector(eye), at = (px: number, py: number): [number, number] => seen([px, -py, 0]);
  // as sharp as the middle of the card is seen
  const [a, b] = [at(card.w / 2, card.h / 2), at(card.w / 2 + 1, card.h / 2)], c = at(card.w / 2, card.h / 2 + 1);
  const k = before?.k ?? Math.min(Math.sqrt(MOST_PX / (wide * high)), 1.15 * dpr * Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - a[0], c[1] - a[1])));
  // (a plane seen in perspective: x, y and the depth are each linear on it)
  const plane = eyeRows(eye), { pos } = eyeFrame(eye);
  const toScreen = plane.flatMap(([px, py, one]) => [px / k, py / k, one + px * x + py * y]);
  const up = plane.map((r) => r[3]);
  return { k, up, w: Math.round(wide * k), h: Math.round(high * k), x, y, eye: { x: pos[0], y: -pos[1], z: pos[2] }, toScreen };
}

/** Rows (factor of x, of y, constant, of the height) of card mm -> screen x * w, y * w, w. */
function eyeRows(e: Eye): [number, number, number, number][] {
  const { pos, f, r, u, half, mid } = eyeFrame(e), s = e.viewH / (2 * half);
  const row = (v: V3): number[] => [v[0], -v[1], -(v[0] * pos[0] + v[1] * pos[1] + v[2] * pos[2]), v[2]];
  const F = row(f), R = row(r), U = row(u), d = 1 / Math.max(1, Math.hypot(...pos));
  const mix = (a: number[], ka: number, b: number[], kb: number): [number, number, number, number] => [0, 1, 2, 3].map((i) => (a[i] * ka + b[i] * kb) * d) as [number, number, number, number];
  return [mix(F, mid[0], R, s), mix(F, mid[1], U, -s), mix(F, 1, F, 0)];
}

export const cssOf = ({ toScreen: [a, b, c, d, e, f, g, h, i] }: Ground): string => `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, i].map((v) => +v.toPrecision(10)).join(',')})`;

const VS = `#version 300 es
in vec3 p; // (0..1 over the canvas; mm over the table)
out vec3 q;
uniform vec2 size;
uniform mat3 m;
uniform vec3 up;
void main() { q = m * vec3(p.xy * size, 1.0) + up * p.z; gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
in vec3 q;
out vec4 o;
uniform vec2 view;
uniform sampler2D t;
void main() {
  vec2 s = q.xy / q.z / view;
  bool off = q.z <= 0.0 || any(lessThan(s, vec2(0.0))) || any(greaterThan(s, vec2(1.0)));
  o = off ? vec4(0.0) : vec4(texture(t, s).rgb, 1.0);
}`;

let made: { gl: WebGL2RenderingContext; prog: WebGLProgram } | null = null;
function flattener(): typeof made {
  if (made && !made.gl.isContextLost()) return made;
  const gl = document.createElement('canvas').getContext('webgl2', { alpha: true, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const prog = gl.createProgram()!;
  for (const [kind, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const s = gl.createShader(kind)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.bindAttribLocation(prog, 0, 'p');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
  return (made = { gl, prog });
}

/** Cells of the net that is laid over the canvas, both ways. */
const NET = 80;
function netOf(g: Ground, rise: Rise): Float32Array {
  const out: number[] = [], at = (i: number, j: number): number[] => [i / NET, j / NET, rise(g.x + ((i / NET) * g.w) / g.k, g.y + ((j / NET) * g.h) / g.k)];
  const rows = Array.from({ length: NET + 1 }, (_, j) => Array.from({ length: NET + 1 }, (_, i) => at(i, j)));
  for (let j = 0; j < NET; j++) for (let i = 0; i < NET; i++) out.push(...rows[j][i], ...rows[j][i + 1], ...rows[j + 1][i], ...rows[j + 1][i], ...rows[j][i + 1], ...rows[j + 1][i + 1]);
  return new Float32Array(out);
}

/** The tilted frame as the card and the table are seen straight down; the canvas is used again by the next call. Null: no WebGL to spare. */
export function laidFlat(src: HTMLCanvasElement, g: Ground, view: { w: number; h: number }, rise: Rise): HTMLCanvasElement | null {
  const m = flattener();
  if (!m) return null;
  const { gl, prog } = m, canvas = gl.canvas as HTMLCanvasElement;
  if (canvas.width !== g.w || canvas.height !== g.h) (canvas.width = g.w), (canvas.height = g.h);
  gl.viewport(0, 0, g.w, g.h);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.useProgram(prog);
  gl.uniform2f(gl.getUniformLocation(prog, 'size'), g.w, g.h);
  gl.uniform2f(gl.getUniformLocation(prog, 'view'), view.w, view.h);
  gl.uniformMatrix3fv(gl.getUniformLocation(prog, 'm'), true, g.toScreen);
  gl.uniform3fv(gl.getUniformLocation(prog, 'up'), g.up);
  gl.bufferData(gl.ARRAY_BUFFER, netOf(g, rise), gl.DYNAMIC_DRAW);
  gl.drawArrays(gl.TRIANGLES, 0, 6 * NET * NET);
  return canvas;
}
