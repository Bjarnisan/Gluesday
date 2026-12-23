/**
 * What the glitter simulation is told about the card (docs/GLITTER.md 1.5, "Inputs"): the visible glue as strokes in card
 * millimetres with how well each glue holds a flake, and every visible piece as its outline in card millimetres with the
 * height of its edge. Built on the main thread at the start of a pour or a blow; the simulation itself stays DOM-free and
 * receives plain data.
 *
 * Pure: the engine's two lookups (the latest build of a layer, and the layer's matrix) come in as `deps`, so the tests
 * need no engine. Cells covered by a piece above a glue layer are zeroed by the simulation from the `order` numbers.
 */
import type { GlueLayer, GlueStroke, Layer, Project } from '../model/types';
import { groupIndex } from '../model/groups';
import type { Mat3 } from '../render/glkit';
import { mat3Apply, mat3Invert } from '../render/glkit';
import { buildStrokeMap, type StrokeMap } from '../glue/strokes';
import { glueLayerMess } from '../glue/gluePass';
import { getStyle } from '../model/styles';
import { effectiveDefault } from '../state/pieceDefaults';
import { hashSeed } from '../util/random';
import { FIELD_CELL_MM } from './sim/field';
import type { GlueCover, Pt, SimGlueLayer, SimPiece, SimScene } from './simPort';

/** How well each paintable glue holds a flake (docs/GLITTER.md 1.5). Gel glitter glue and hot glue hold none: skipped. */
export const GLUE_GRAB: Readonly<Record<string, number>> = {
  pva: 0.95,
  'rubber-cement': 0.9,
  'glue-stick': 0.8,
  spray: 0.6,
};

/** The part of a built layer the scene needs. */
export interface BuiltLike {
  pieces: ReadonlyArray<{
    rings: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
    paper: { id: string; thicknessMm: number };
    elevationMm: number;
  }>;
}

export interface SceneDeps<B extends BuiltLike> {
  /** `engine.builder.latest(id)`. */
  latest(id: string): B | undefined;
  /** `layerMatrix(layer, built)` of engine/Engine.ts: layer-local (build px when built) to canvas px. */
  matrix(layer: Layer, built: B | null): Mat3;
}

/** A strip of tape is about this thick: its own edge is a step the wind barely feels. */
const TAPE_THICKNESS_MM = 0.06;

const PIECE_KINDS =new Set(['image', 'text', 'shape']);

export function buildSimScene<B extends BuiltLike>(project: Project, deps: SceneDeps<B>): SimScene {
  const dpi = project.canvas.dpi;
  const mm = (v: number): number => (v * 25.4) / dpi;
  const gi = groupIndex(project);
  const glue: SimGlueLayer[] = [];
  const pieces: SimPiece[] = [];
  project.layers.forEach((layer, order) => {
    if (!gi.visible(layer)) return;
    if (layer.kind === 'glue') {
      const grab = GLUE_GRAB[layer.glue] ?? 0;
      if (grab <= 0) return;
      const m = deps.matrix(layer, null);
      const strokes = layer.strokes
        .filter((s) => s.points.length > 0)
        .map((s) => ({
          points: s.points.map(([x, y]) => {
            const [cx, cy] = mat3Apply(m, x, y);
            return [mm(cx), mm(cy)] as Pt;
          }),
          widthMm: s.widthMm * layer.transform.scale,
        }));
      if (strokes.length) glue.push({ order, grab, strokes, ...coverOf(project, layer, m) });
      return;
    }
    if (layer.kind === 'tape') {
      // a strip of tape lies on top of whatever is under it: a thin, slippery step (the sim adds it to the height below)
      const m = deps.matrix(layer, null);
      const hl = (Math.max(1, layer.lengthMm) / 2) * (dpi / 25.4);
      const hw = (Math.max(1, layer.widthMm) / 2) * (dpi / 25.4);
      const ring = (
        [
          [-hl, -hw],
          [hl, -hw],
          [hl, hw],
          [-hl, hw],
        ] as const
      ).map(([x, y]) => {
        const [cx, cy] = mat3Apply(m, x, y);
        return [mm(cx), mm(cy)] as Pt;
      });
      pieces.push({ order, rings: [ring], stepMm: TAPE_THICKNESS_MM, paperId: 'tape', tape: true });
      return;
    }
    if (!PIECE_KINDS.has(layer.kind)) return;
    const built = deps.latest(layer.id);
    if (!built) return;
    const m = deps.matrix(layer, built);
    for (const bp of built.pieces) {
      const rings = bp.rings.map((ring) =>
        ring.map(([x, y]) => {
          const [cx, cy] = mat3Apply(m, x, y);
          return [mm(cx), mm(cy)] as Pt;
        }),
      );
      if (!rings.length) continue;
      pieces.push({ order, rings, stepMm: Math.max(0, bp.paper.thicknessMm + bp.elevationMm + layer.elevationMm), paperId: bp.paper.id });
    }
  });
  return { widthMm: mm(project.canvas.widthPx), heightMm: mm(project.canvas.heightPx), glue, pieces };
}

/** The map the glue pass draws for one stroke (glue/gluePass.ts drawGlueLayer: the same seed, mess, skill and wetness). */
const maps = new WeakMap<GlueStroke, { key: string; map: StrokeMap | null }>();
function strokeMap(project: Project, layer: GlueLayer, i: number): StrokeMap | null {
  const st = layer.strokes[i];
  const pxPerMm = project.canvas.dpi / 25.4;
  const mess = glueLayerMess({ project, style: getStyle(project.styleId) }, layer);
  const skill = layer.laid ? layer.laid.skill : effectiveDefault(project, 'skill');
  const key = `${layer.glue}|${layer.seed}|${i}|${st.widthMm}|${pxPerMm}|${mess}|${skill}|${layer.wet ? 1 : 0}`;
  let hit = maps.get(st);
  if (hit?.key !== key) {
    hit = { key, map: buildStrokeMap(layer.glue, st, pxPerMm, hashSeed(layer.seed, i), mess, skill, layer.wet) };
    maps.set(st, hit);
  }
  return hit.map;
}

/**
 * The glue of a layer as it is drawn, on the simulation's grid: every cell's middle is looked up in the stroke maps
 * (their glue surface, G) through the layer's matrix `m` (layer px to canvas px).
 */
function coverOf(project: Project, layer: GlueLayer, m: Mat3): { cover?: GlueCover } {
  const k = project.canvas.dpi / 25.4;
  const list = layer.strokes.map((_, i) => strokeMap(project, layer, i)).filter((x): x is StrokeMap => !!x);
  if (!list.length) return {};
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const sm of list)
    for (const [u, v] of [[0, 0], [sm.w, 0], [0, sm.h], [sm.w, sm.h]]) {
      const [cx, cy] = mat3Apply(m, sm.x0 + u * sm.cell, sm.y0 + v * sm.cell);
      x0 = Math.min(x0, cx / k), y0 = Math.min(y0, cy / k), x1 = Math.max(x1, cx / k), y1 = Math.max(y1, cy / k);
    }
  const i0 = Math.max(0, Math.floor(x0 / FIELD_CELL_MM)), j0 = Math.max(0, Math.floor(y0 / FIELD_CELL_MM));
  const w = Math.max(0, Math.ceil(x1 / FIELD_CELL_MM) - i0), h = Math.max(0, Math.ceil(y1 / FIELD_CELL_MM) - j0);
  if (!w || !h) return {};
  const data = new Uint8Array(w * h);
  const inv = mat3Invert(m);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [lx, ly] = mat3Apply(inv, (i0 + i + 0.5) * FIELD_CELL_MM * k, (j0 + j + 0.5) * FIELD_CELL_MM * k);
      let v = 0;
      for (const sm of list) {
        const u = Math.floor((lx - sm.x0) / sm.cell), t = Math.floor((ly - sm.y0) / sm.cell);
        if (u >= 0 && t >= 0 && u < sm.w && t < sm.h) v = Math.max(v, sm.data[(t * sm.w + u) * 4 + 1]);
      }
      data[j * w + i] = v;
    }
  return { cover: { i0, j0, w, h, data } };
}

/** True when the card has any glue a pour could land on. */
export const sceneHasGlue = (s: SimScene): boolean => s.glue.some((g) => g.strokes.length > 0);
