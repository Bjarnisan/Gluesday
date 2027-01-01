/** The glue that makes bodies of its own, as needsGuess.test.ts says (a file of its own: the slowest part, run beside the rest). */
import { describe, it } from 'vitest';
import { createGlueLayer, createShapeLayer } from '../../../model/factory';
import { glueLaid } from '../../../model/newMarks';
import type { GlueTypeId } from '../../../model/types';
import { agrees, at, card, px, ready } from './guessed';

ready();

const MAKES: GlueTypeId[] = ['pva', 'hot-glue', 'glitter-glue', 'glue-stick'];

describe('what a photo needs is guessed from the card', () => {
  it.each(MAKES)('glue layer: %s, wet and dry, thin and thick, on the card and over a piece, from the old hand and at every skill', async (glue) => {
    for (const wet of [false, true]) for (const widthMm of [1.5, 6]) for (const over of [false, true]) for (const skill of [undefined, 0, 1]) {
      const p = card();
      if (over) p.layers.push(Object.assign(at(createShapeLayer(p, 'rect', '#3a6fb0'), 'piece'), { width: px(16), height: px(16) }));
      const g = at(createGlueLayer(p), 'glue');
      Object.assign(g, { glue, ...(wet ? { wet } : {}), ...(skill === undefined ? {} : { laid: glueLaid(glue, skill) }) });
      g.strokes = [{ widthMm, points: Array.from({ length: 21 }, (_, i): [number, number] => [px(i - 10), px(2 * Math.sin(i / 3))]) }];
      p.layers.push(g);
      await agrees(p);
    }
  }, 120000);

});
