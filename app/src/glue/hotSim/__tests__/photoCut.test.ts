import { beforeEach, describe, expect, it } from 'vitest';
import { createGlueLayer, createProject } from '../../../model/factory';
import { fieldAt, hotLayer } from '../../../three/scene3d/glueField';
import { shapesAt } from '../apply';
import { clearHotSim } from '../cache';

const PPM = 10;

describe('the roll beside a pressed piece, as the photo gets it', () => {
  beforeEach(() => clearHotSim());

  it('is in the photo\'s heights as high and as steep as the solver made it', () => {
    const layer = createGlueLayer(createProject());
    layer.glue = 'hot-glue';
    layer.seed = 5;
    // a line 2 mm inside the left edge (x = 28 mm) of a square piece
    layer.strokes = [{ points: [[300, 200], [300, 280]], widthMm: 3 }];
    const piece = { rings: [[[28, 16], [44, 16], [44, 32], [28, 32]] as [number, number][]], pressing: 0.5, mm: 0.3 };
    const photo = hotLayer(layer, PPM, { skill: 0.5, mess: 0, press: { above: [piece], below: [] } }, true), f = photo.fields[0], sim = photo.sim!;
    expect(sim.parts.length).toBe(1);
    const solver: number[] = [], field: number[] = [];
    for (let x = 24; x <= 28.05; x += 0.1) {
      solver.push(shapesAt(sim.parts, x - sim.x0Mm, 24 - sim.y0Mm));
      field.push(fieldAt(f, f.z, x * PPM, 24 * PPM, 0));
    }
    const top = (a: number[]): number => Math.max(...a);
    const say = `solver top ${top(solver).toFixed(2)} mm; photo field top ${top(field).toFixed(2)} mm\nsolver ${solver.map((v) => v.toFixed(2)).join(' ')}\nfield  ${field.map((v) => v.toFixed(2)).join(' ')}`;
    expect(top(solver), say).toBeGreaterThan(0.3);
    expect(top(field), say).toBeGreaterThan(0.9 * top(solver));
    // the front and the body of the roll, up to 0.4 mm before the paper's side: the photo's height is the solver's
    let worst = 0, n = 0;
    for (let i = 0; i < solver.length - 4; i++) if (solver[i] > 0.1) { worst = Math.max(worst, Math.abs(field[i] - solver[i])); n++; }
    expect(n, say).toBeGreaterThan(8);
    expect(worst, say).toBeLessThan(0.05);
  }, 240_000);
});
