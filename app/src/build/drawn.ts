/**
 * A drawing layer: one ink piece per stroke, each rendered once and kept, so a new stroke costs one stroke
 * however many are already there.
 */
import { getPaperType } from '../model/papers';
import type { Project, TextLayer } from '../model/types';
import { hashSeed } from '../util/random';
import type { StoredStroke } from './drawing';
import { inkOffThread } from './inkClient';
import type { BuiltPiece, SourceContext } from './types';
import { paperUnder } from './written';

const KEEP = 1500;
const cache = new Map<string, BuiltPiece>();

export async function buildDrawn(project: Project, layer: TextLayer, strokes: StoredStroke[], ctx: SourceContext, pxPerMm: number): Promise<BuiltPiece[]> {
  const paper = paperUnder(project, layer);
  return Promise.all(
    strokes.map(async (stroke, i) => {
      const version = `draw:${layer.id}:${i}:${hashSeed(0, JSON.stringify(stroke))}:${paper}:${pxPerMm.toFixed(3)}`;
      const had = cache.get(version);
      if (had) {
        cache.delete(version);
        cache.set(version, had);
        return had;
      }
      const ink = await inkOffThread({ stroke, pxPerMm, paper, seed: layer.seed });
      const [a, b, c, d] = ink.box;
      const { width, height } = ink;
      const piece: BuiltPiece = {
        key: `ink${i}`,
        x: ink.x,
        y: ink.y,
        width,
        height,
        pad: 0,
        albedo: { width, height, data: ink.rgba },
        fields: new Float32Array(width * height * 4),
        glue: null,
        look: ctx.look,
        paper: getPaperType(paper),
        elevationMm: 0,
        rings: [[[a, b], [c, b], [c, d], [a, d]]],
        seed: stroke.s,
        version,
        ink: { multiply: ink.multiply, map: ink.map },
      };
      cache.set(version, piece);
      for (const k of cache.keys()) {
        if (cache.size <= KEEP) break;
        cache.delete(k);
      }
      return piece;
    }),
  );
}
