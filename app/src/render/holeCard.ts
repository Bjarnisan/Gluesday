/**
 * The holes poked through the card itself (project.pokes, docs/HOLES.md), drawn over the card right after it: each hole is a small picture of its rim
 * (holes/stamp.ts), all of them in one texture and one buffer. First what the push did to the paper, then the openings, through which the table (or
 * the inside page of a card that opens) shows. Made on the first card that has holes; drawn by BurnCardPass, which keeps what lies under the card.
 */
import type { BurnMap } from '../model/burn';
import { getPaperType } from '../model/papers';
import { cardSides } from '../model/paperSides';
import type { Project } from '../model/types';
import { rasterizeCoverage } from '../geometry/raster';
import type { CardOutline } from '../cut/cardOutline';
import { cardGrain, cardHoles, withHoles, type CardHole } from '../holes/drawn';
import { pictureOf, reachOf, rgb01, shapeIn, sheetOf, stampPaper, tornRim } from '../holes/sheetOf';
import type { HoleStamp } from '../holes/stamp';
import type { GLKit, Mat3 } from './glkit';

const VS = `#version 300 es
layout(location=0) in vec4 a_at;     // canvas px, texel
uniform mat3 u_view;
uniform vec2 u_size, u_atlas;
out vec2 v_uv, v_card;
void main() { v_uv = a_at.zw / u_atlas; v_card = a_at.xy / u_size; vec3 p = u_view * vec3(a_at.xy, 1.0); gl_Position = vec4(p.xy, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
in vec2 v_uv, v_card;
uniform sampler2D u_rim;     // r: half of how it is lit, g: how much of it is the middle of the sheet, b: open, a: shade in the hole
uniform sampler2D u_under, u_table;
uniform int u_pass;          // 0 multiply (twice), 1 add, 2 the openings, 3 the inside page into them
uniform float u_image;
uniform vec2 u_targetSize;
uniform vec3 u_core;
layout(location=0) out vec4 o;
void main() {
  vec4 t = texture(u_rim, v_uv);
  if (u_pass == 0) {
    // (128 is "as it was": paper that nothing happened to keeps every bit)
    float m = t.r * 255.0 / 256.0 * (1.0 - t.g);
    if (abs(m - 0.5) < 0.003) discard;
    o = vec4(vec3(m), 1.0);
  } else if (u_pass == 1) {
    if (t.g < 0.004) discard;
    o = vec4(u_core * t.g * t.r * 2.0, 0.0);
  } else {
    if (t.b < 0.004) discard;
    vec4 under = vec4(texture(u_under, gl_FragCoord.xy / u_targetSize).rgb, 1.0);
    if (u_image > 0.5) {
      under = any(greaterThan(abs(v_card - 0.5), vec2(0.5))) ? vec4(0.0) : texture(u_under, v_card);
      under.rgb += (1.0 - under.a) * texture(u_table, gl_FragCoord.xy / u_targetSize).rgb;
    }
    // (a mix over the edge of the hole counts only what is open)
    under.rgb *= 1.0 - min(1.0, t.a / max(t.b, 0.02));
    o = u_pass == 3 ? under * t.b : vec4(under.rgb * t.b, t.b);
  }
}`;
/** Only some cards need it: render/rarePrograms.ts. */
export const HOLE_CARD = ['render-hole-card', VS, FS] as const;

/** Texels for one mm at the best; less where there are very many holes, or very big ones. */
const BEST = 36;
const SIDE = 230;
/** Texels for all holes together. */
const ROOM = 5_000_000;
const WIDE = 2048;
/** Empty texels round each picture, so that no neighbour is seen in a small view. */
const GAP = 4;

interface Made {
  map: BurnMap;
  key: string;
  tex: WebGLTexture;
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  count: number;
  /** Holes that touch another are drawn after it: where each lot begins and how long it is. */
  lots: [number, number][];
  size: [number, number];
}

const stamps = new WeakMap<object, { key: string; stamp: HoleStamp }>();
/** A hole's picture before the card's edge is taken out of it, per size and paper (never changed: stampOf copies what it takes out of). */
const plain = new WeakMap<object, Map<string, HoleStamp>>();
const PLAIN_KEPT = 4;

const farOf = (q: CardHole): number => {
  const m = q.poke.m ?? [1, 0, 0, 1];
  return reachOf(q.shape) * Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3]));
};
function plainStamp(q: CardHole, k: number, thickMm: number, type: Project['background']['paper']['type']): HoleStamp {
  const key = `${k}|${thickMm}|${type}`;
  let all = plain.get(q.shape);
  const had = all?.get(key);
  if (had) return had;
  const m = q.poke.m ?? [1, 0, 0, 1], n = Math.max(8, 2 * Math.ceil(farOf(q) * k));
  const stamp = pictureOf(q.poke, q.shape, stampPaper(getPaperType(type), thickMm), n, n, n / 2, n / 2, [m[0] * k, m[1] * k, m[2] * k, m[3] * k]);
  if (!all) plain.set(q.shape, (all = new Map()));
  if (all.size >= PLAIN_KEPT) all.delete(all.keys().next().value!);
  all.set(key, stamp);
  return stamp;
}

/** How fine the holes of a card are drawn, texels a mm: the same for all of them, less where there are very many or very big ones. */
const bestOf = (holes: readonly CardHole[]): number => Math.min(BEST, Math.sqrt(ROOM / Math.max(1e-6, holes.reduce((n, q) => n + (2 * reachOf(q.shape)) ** 2, 0))));
// (steps of a half: a hole more must not draw all others anew)
const kOf = (q: CardHole, best: number): number => 2 ** (Math.floor(2 * Math.log2(Math.min(best, SIDE / (2 * reachOf(q.shape))))) / 2);
const thickOf = (p: Project): number => p.background.paper.thicknessMm ?? getPaperType(p.background.paper.type).thicknessMm;

/**
 * The slow part of the holes in the card worked out ahead, a hole a step (util/stepRunner.ts), for a card the renderer is about to draw: an
 * old card brought up to date gets them all at once (project/updateCard.ts). The renderer then finds them made; where it draws the card
 * otherwise than guessed here it makes its own, as without this.
 */
export function* cardHoleSteps(project: Project, onStep?: (done: number, all: number) => void): Generator<void, void> {
  const pokes = project.pokes?.list ?? [];
  if (!pokes.length || project.burn?.pokes) return;
  const bg = project.background.paper, sheet = sheetOf(getPaperType(bg.type), bg.thicknessMm), grain = cardGrain(project), all = 2 * pokes.length;
  for (const [i, q] of pokes.entries()) {
    shapeIn(q, grain, sheet);
    onStep?.(i + 1, all);
    yield;
  }
  const map = withHoles(project).burn;
  if (!map?.pokes) return;
  const holes = cardHoles(project, map.pokes, map.fire ?? undefined), best = bestOf(holes), thick = thickOf(project);
  for (const [i, q] of holes.entries()) {
    plainStamp(q, kOf(q, best), thick, bg.type);
    onStep?.(pokes.length + i + 1, all);
    yield;
  }
}

/** One hole's picture at `k` texels a mm, its middle in the middle. Beside the card (`edge`, canvas px) nothing happens. */
function stampOf(q: CardHole, k: number, thickMm: number, project: Project, edge: CardOutline | null, pxPerMm: number): HoleStamp {
  const key = `${k}|${thickMm}|${project.background.paper.type}|${edge?.key ?? `${project.canvas.widthPx}|${project.canvas.heightPx}`}`;
  const had = stamps.get(q.shape);
  if (had?.key === key) return had.stamp;
  const made = plainStamp(q, k, thickMm, project.background.paper.type), n = made.w;
  let stamp = made;
  const { x, y } = q.poke, r = farOf(q) * pxPerMm, { widthPx: W, heightPx: H } = project.canvas;
  if (edge || x - r < 0 || y - r < 0 || x + r > W || y + r > H) {
    const at = k / pxPerMm, rings = edge?.rings ?? [[[0, 0], [W, 0], [W, H], [0, H]] as [number, number][]];
    const paper = rasterizeCoverage(rings.map((e) => e.map(([u, v]): [number, number] => [(u - x) * at + n / 2, (v - y) * at + n / 2])), n, n);
    stamp = { ...made, lit: made.lit.slice(), core: made.core.slice(), shade: made.shade.slice() };
    for (let i = 0; i < n * n; i++) {
      stamp.lit[i] = 1 + (stamp.lit[i] - 1) * paper[i];
      stamp.core[i] *= paper[i];
      stamp.shade[i] *= paper[i];
    }
  }
  stamps.set(q.shape, { key, stamp });
  return stamp;
}

export class HoleCardPass {
  private made: Made | null = null;

  constructor(private readonly kit: GLKit) {}

  private make(map: BurnMap, project: Project, edge: CardOutline | null, pxPerMm: number): Made {
    const key = edge?.key ?? '';
    if (this.made?.map === map && this.made.key === key) return this.made;
    this.free();
    const holes = cardHoles(project, map.pokes!, map.fire ?? undefined);
    const thick = thickOf(project), best = bestOf(holes);
    const pics = holes.map((q) => {
      const k = kOf(q, best);
      return { q, k, stamp: stampOf(q, k, thick, project, edge, pxPerMm) };
    });
    // (what each hole reaches, against all others: a row has only its neighbours)
    const reach = pics.map(({ q }) => reachOf(q.shape) * pxPerMm);
    const near = pics.map((a, i) => pics.filter((b, j) => j !== i && Math.hypot(a.q.poke.x - b.q.poke.x, a.q.poke.y - b.q.poke.y) < reach[i] + reach[j]));
    const lotOf = new Map<(typeof pics)[number], number>();
    pics.forEach((s, i) => {
      let lot = 0;
      while (near[i].some((o) => lotOf.get(o) === lot)) lot++;
      lotOf.set(s, lot);
    });
    const byLot = [...pics].sort((a, b) => lotOf.get(a)! - lotOf.get(b)!), lots: [number, number][] = [];
    byLot.forEach((s, i) => {
      const l = lotOf.get(s)!;
      if (!lots[l]) lots[l] = [6 * i, 0];
      lots[l][1] += 6;
    });
    const order = [...pics].sort((a, b) => b.stamp.h - a.stamp.h);
    let x = GAP, y = GAP, row = 0;
    const place = new Map<(typeof pics)[number], [number, number]>();
    for (const s of order) {
      if (x + s.stamp.w + GAP > WIDE) (x = GAP), (y += row + GAP), (row = 0);
      place.set(s, [x, y]);
      x += s.stamp.w + GAP;
      row = Math.max(row, s.stamp.h);
    }
    const W = WIDE, H = Math.max(4, Math.ceil((y + row + GAP) / 4) * 4), data = new Uint8Array(4 * W * H), at = new Float32Array(24 * pics.length);
    for (let i = 0; i < data.length; i += 4) data[i] = 128;
    for (const [i, s] of byLot.entries()) {
      const others = near[pics.indexOf(s)];
      const [ax, ay] = place.get(s)!, { stamp: t, k, q } = s;
      for (let v = 0; v < t.h; v++)
        for (let u = 0; u < t.w; u++) {
          const f = v * t.w + u, o = 4 * ((ay + v) * W + ax + u);
          // (deep in the opening nothing is lit; near its edge a mix of the texels must not darken the paper)
          data[o] = Math.min(255, t.lit[f] * 128);
          data[o + 1] = 255 * t.core[f];
          data[o + 2] = 255 * t.open[f];
          // (in one opening of two holes neither's rim shades what the other laid open)
          let shade = t.shade[f];
          if (shade > 0) for (const b of others) {
            const tb = b.stamp, bu = Math.floor(((u - t.w / 2) / k + (q.poke.x - b.q.poke.x) / pxPerMm) * b.k + tb.w / 2), bv = Math.floor(((v - t.h / 2) / k + (q.poke.y - b.q.poke.y) / pxPerMm) * b.k + tb.h / 2);
            if (bu >= 0 && bv >= 0 && bu < tb.w && bv < tb.h && tb.open[bv * tb.w + bu] > 0) shade = Math.min(shade, 1 - (1 - tb.shade[bv * tb.w + bu]) * tb.open[bv * tb.w + bu]);
          }
          data[o + 3] = 255 * shade * t.open[f];
        }
      const half = (t.w / 2 / k) * pxPerMm, X = q.poke.x, Y = q.poke.y;
      const c = [[X - half, Y - half, ax, ay], [X + half, Y - half, ax + t.w, ay], [X - half, Y + half, ax, ay + t.h], [X + half, Y + half, ax + t.w, ay + t.h]];
      at.set([...c[0], ...c[1], ...c[2], ...c[2], ...c[1], ...c[3]], 24 * i);
    }
    const gl = this.kit.gl, vao = gl.createVertexArray()!, buffer = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return (this.made = { map, key, tex: this.kit.texture({ width: W, height: H, data, mipmap: true }), vao, buffer, count: 6 * pics.length, lots, size: [W, H] });
  }

  /**
   * Over the card just drawn. `under`: what lay there before the card. `closed`: only what the push did to the paper, no opening (the views that cut
   * the paper themselves). Leaves the blend function at premultiplied over.
   */
  draw(map: BurnMap, o: { project: Project; view: Mat3; pxPerMm: number; edge: CardOutline | null; under: WebGLTexture | null; targetSize: [number, number]; inside: WebGLTexture | null; open: boolean; closed: boolean }): void {
    const gl = this.kit.gl, m = this.make(map, o.project, o.edge, o.pxPerMm);
    if (!m.count) return;
    const core = tornRim(rgb01(cardSides(o.project.background).core));
    const p = this.kit.program(...HOLE_CARD);
    p.use()
      .tex('u_rim', m.tex)
      .tex('u_under', o.inside ?? o.under ?? m.tex)
      .tex('u_table', o.under ?? m.tex)
      .f('u_image', o.inside ? 1 : 0)
      .mat3('u_view', o.view)
      .f('u_size', o.project.canvas.widthPx, o.project.canvas.heightPx)
      .f('u_atlas', ...m.size)
      .f('u_targetSize', ...o.targetSize)
      .f('u_core', ...core);
    const pass = (n: number, first = 0, count = m.count): void => {
      p.i('u_pass', n);
      gl.bindVertexArray(m.vao);
      gl.drawArrays(gl.TRIANGLES, first, count);
      gl.bindVertexArray(null);
    };
    for (const lot of m.lots) {
      gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE);
      pass(0, ...lot);
      gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
      pass(1, ...lot);
    }
    if (!o.closed) {
      if (o.open) gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      pass(2);
      if (o.open && o.inside) {
        gl.blendFunc(gl.ONE, gl.ONE);
        pass(3);
      }
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private free(): void {
    if (!this.made) return;
    const gl = this.kit.gl;
    gl.deleteTexture(this.made.tex);
    gl.deleteBuffer(this.made.buffer);
    gl.deleteVertexArray(this.made.vao);
    this.made = null;
  }

  dispose(): void {
    this.free();
  }
}
