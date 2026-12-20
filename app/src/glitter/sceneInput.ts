/**
 * What the glitter simulation is told about the card (docs/GLITTER.md 1.5, "Inputs"): the visible glue as strokes in card
 * millimetres with how well each glue holds a flake, and every visible piece as its outline in card millimetres with the
 * height of its edge. Built on the main thread at the start of a pour or a blow; the simulation itself stays DOM-free and
 * receives plain data.
 *
 * Pure: the engine's two lookups (the latest build of a layer, and the layer's matrix) come in as `deps`, so the tests
 * need no engine. Cells covered by a piece above a glue layer are zeroed by the simulation from the `order` numbers.
 */
import type { Layer, Project } from '../model/types';
import { groupIndex } from '../model/groups';
import type { Mat3 } from '../render/glkit';
import { mat3Apply } from '../render/glkit';
import type { Pt, SimGlueLayer, SimPiece, SimScene } from './simPort';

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
      if (strokes.length) glue.push({ order, grab, strokes });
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

/** True when the card has any glue a pour could land on. */
export const sceneHasGlue = (s: SimScene): boolean => s.glue.some((g) => g.strokes.length > 0);
