/** The meshes the photo ray tracer is to get from a glue that brings its own shape (raytrace/matter/field.ts). */
import { describe, expect, it } from 'vitest';
import { fieldMesh, threadMesh } from '../../../../raytrace/matter/field';

describe('glue field for the photo ray tracer', () => {
  it('makes a closed dome with unit normals and thickness in uv', () => {
    const nx = 40, ny = 40, cell = 0.25, height = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) height[j * nx + i] = Math.max(0, 2 * (1 - ((i - 19.5) ** 2 + (j - 19.5) ** 2) / 144));
    const m = fieldMesh({ height, nx, ny, cell, x0: 10, y0: 20, z0: 0.3 }, 7);
    expect(m.material).toBe(7);
    expect(m.indices.length).toBeGreaterThan(1000);
    let top = 0, low = 1e9;
    for (let v = 0; v < m.positions.length / 3; v++) {
      top = Math.max(top, m.positions[3 * v + 2]);
      low = Math.min(low, m.positions[3 * v + 2]);
      expect(Math.hypot(m.normals[3 * v], m.normals[3 * v + 1], m.normals[3 * v + 2])).toBeCloseTo(1, 4);
      expect(m.uvs![2 * v]).toBeCloseTo(m.positions[3 * v + 2] - 0.3, 4);
    }
    expect(top).toBeGreaterThan(2.2);
    expect(low).toBeCloseTo(0.3, 5);
  });

  it('makes half tubes for threads', () => {
    const m = threadMesh([{ pts: [[0, 0, 2, 0.05], [1, 0, 1.5, 0.05], [2, 0, 1.2, 0.04]] }], { x0: 0, y0: 0, z0: 0 }, 3);
    expect(m.positions.length / 3).toBe(15);
    expect(m.indices.length).toBe(2 * 4 * 6);
  });
});
