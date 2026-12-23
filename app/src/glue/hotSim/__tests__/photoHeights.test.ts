import { beforeEach, describe, expect, it } from 'vitest';
import { createGlueLayer, createProject } from '../../../model/factory';
import { hotLayer } from '../../../three/scene3d/glueField';
import { HOT_HEIGHT_MM } from '../../hotGlueCodec';
import { buildHotLayerMap } from '../../strokes';
import { shapeAt } from '../apply';
import { clearHotSim } from '../cache';

const PPM = 10;

describe('hot glue from the glue gun study, as the photo gets it', () => {
  beforeEach(() => clearHotSim());

  it('has the study\'s own heights in the photo (also above the map\'s 2.4 mm), and an outline that holds the live one and the skirt', () => {
    const layer = createGlueLayer(createProject());
    layer.glue = 'hot-glue';
    layer.seed = 5;
    // a fat dab: its top stands higher than the map can hold
    layer.strokes = [{ points: [[300, 300]], widthMm: 9 }, { points: [[100, 600], [700, 600]], widthMm: 4 }];
    const hand = { skill: 1, mess: 0 };
    const live = hotLayer(layer, PPM, hand).fields[0], photo = hotLayer(layer, PPM, hand, true), f = photo.fields[0];
    expect(photo.sim!.parts.length).toBe(2);
    // what is glue in the live views is glue in the photo; the photo's outline lies a little further out (the thin skirt)
    let more = 0, lost = 0;
    for (let k = 0; k < f.d.length; k++) { if (live.d[k] > 0 && f.d[k] <= 0) lost++; if (f.d[k] > 0 && live.d[k] <= 0) more++; }
    expect(lost).toBe(0);
    expect(more).toBeGreaterThan(0);
    let top = 0, liveTop = 0, worst = 0, inside = 0;
    for (let j = 0, k = 0; j < f.h; j++)
      for (let i = 0; i < f.w; i++, k++) {
        top = Math.max(top, f.z[k]);
        liveTop = Math.max(liveTop, live.z[k]);
        if (f.d[k] < 0.6) continue;
        // well inside, the height is the shape's own to the hundredth of a mm
        const x = (f.x0 + i * f.step) / PPM - photo.sim!.x0Mm, y = (f.y0 + j * f.step) / PPM - photo.sim!.y0Mm;
        const h = Math.max(...photo.sim!.parts.map((p) => shapeAt(p.shape, x - p.x, y - p.y)));
        worst = Math.max(worst, Math.abs(f.z[k] - h));
        inside++;
      }
    expect(inside).toBeGreaterThan(500);
    expect(worst).toBeLessThan(0.01);
    expect(liveTop).toBeLessThanOrEqual(HOT_HEIGHT_MM + 1e-6);
    expect(top).toBeGreaterThan(HOT_HEIGHT_MM);
    // and never a step at the rim: just inside the outline the glue is thin
    let rim = 0;
    for (let k = 0; k < f.z.length; k++) if (f.d[k] > 0 && f.d[k] < 0.08) rim = Math.max(rim, f.z[k]);
    expect(rim).toBeLessThan(0.12);
    // without the photo nothing of this is made
    expect(buildHotLayerMap(layer.strokes, PPM, layer.seed, 1)!.sim).toBeUndefined();
  }, 60_000);
});
