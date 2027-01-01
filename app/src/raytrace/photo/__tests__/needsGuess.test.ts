/**
 * The guess from the card's words (needsOfCard) against what its finished sheets need (needsOf), as a photo lays them out: glue of every
 * kind, wet and dry, thin and thick, on the card and over a piece, at the skill levels; pieces stuck with each glue, as stickers too;
 * tape; craft things. What the guess lacks costs a second build of the photo's program (half a minute on some graphics cards);
 * what it has besides makes the photo with more of the program than it needs.
 *
 * Not here, as only the finished glue can tell: the hairs of hot glue laid by the slow solver before a photo (RayRenderer.photoSheets),
 * which are 'solid', and the white glue squeezed out beside yarn (fromScene3d.ts layYarn), which is 'clear'. Those are built a second time.
 */
import { describe, it } from 'vitest';
import { createCraftLayer } from '../../../craftbox/model';
import { tapeLaid } from '../../../glue/tapeSkill';
import { createGlueLayer, createShapeLayer, createTapeLayer } from '../../../model/factory';
import { glueLaid } from '../../../model/newMarks';
import type { CraftKind, GlueTypeId } from '../../../model/types';
import { MM, agrees, at, card, px, ready } from './guessed';

ready();

const GLUES: GlueTypeId[] = ['pva', 'hot-glue', 'glitter-glue', 'glue-stick', 'rubber-cement', 'spray', 'foam-pads', 'tape-corners', 'stitched'];
const MAKES = new Set<GlueTypeId>(['pva', 'hot-glue', 'glitter-glue', 'glue-stick']);

describe('what a photo needs is guessed from the card', () => {
  it.each(GLUES.filter((g) => !MAKES.has(g)))('glue layer: %s, that makes no glue of its own', async (glue) => {
    const p = card(), g = at(createGlueLayer(p), 'glue');
    Object.assign(g, { glue, laid: glueLaid(glue, 0.5) });
    g.strokes = [{ widthMm: 3, points: Array.from({ length: 21 }, (_, i): [number, number] => [px(i - 10), px(2 * Math.sin(i / 3))]) }];
    p.layers.push(g);
    await agrees(p);
  });

  it.each(GLUES)('piece stuck with %s, plain and as a sticker', async (glue) => {
    for (const backing of [undefined, 'white', 'clear'] as const) {
      const p = card(), s = Object.assign(at(createShapeLayer(p, 'heart', '#c4352f'), 'piece'), { width: px(18), height: px(18) });
      s.look = { ...s.look, glue: { ...(s.look.glue ?? {}), type: glue } } as typeof s.look;
      if (backing) s.sticker = { outlineMm: 1.5, backing, gloss: 0.8 };
      p.layers.push(s);
      // (the guess has hot glue draw threads under a piece, and under a sticker, which drops wet glue (build/stickerSource.ts), even its body)
      await agrees(p, glue !== 'hot-glue' ? [] : backing ? ['clear', 'solid'] : ['solid']);
    }
  }, 120000);

  it.each(['clear', 'masking', 'washi', 'duct', 'electrical'] as const)('tape: %s, from the old hand and at every skill', async (tape) => {
    for (const skill of [undefined, 0, 1]) {
      const p = card(), t = Object.assign(at(createTapeLayer(p, 0, 0), 'tape'), { lengthMm: 22, tape });
      if (skill !== undefined) t.laid = tapeLaid(skill);
      p.layers.push(t);
      await agrees(p);
    }
  }, 120000);

  it.each(['cotton', 'button', 'eyes', 'yarn', 'pin', 'thread', 'pins', 'gold', 'post', 'pompom'] as CraftKind[])('craft: %s', async (kind) => {
    const p = card(), line = kind === 'yarn' || kind === 'thread';
    p.layers.push(Object.assign(createCraftLayer(kind, px(MM / 2), px(MM / 2), { sizeMm: line ? 2.4 : 12, seed: 21, name: kind, ...(line ? { path: Array.from({ length: 9 }, (_, i): [number, number] => [px(-8 + 2 * i), px(4 * Math.sin(i / 2))]) } : {}) }), { id: kind }));
    await agrees(p);
  }, 120000);
});
