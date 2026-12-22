import { describe, expect, it } from 'vitest';
import { getPaperType } from '../../../model/papers';
import { createPaperMaterials } from '../../material';
import { throughOf } from '../sheets';

const front = (id: string, sheetColor?: string, thicknessMm?: number) => createPaperMaterials({ paper: getPaperType(id as never), seed: 1, sheetColor, thicknessMm }).front;

describe('light through thin paper', () => {
  it('thick paper lets nothing through', () => {
    for (const id of ['cardboard', 'foil', 'glitter']) expect(throughOf(front(id)), id).toBeUndefined();
  });

  it('white tissue lets a good part through, evenly; yellow tissue lets yellow through', () => {
    const [r, , b] = throughOf(front('tissue', '#ffffff'))!.toArray();
    expect(r).toBeGreaterThan(0.3);
    expect(r).toBeLessThan(0.8);
    expect(b).toBeCloseTo(r, 3);
    const y = throughOf(front('tissue', '#f2d648'))!.toArray();
    expect(y[0]).toBeGreaterThan(0.8 * r);
    expect(y[2]).toBeLessThan(0.3 * y[0]);
  });

  it('two sheets thick lets less through', () => {
    const one = getPaperType('tissue' as never).thicknessMm;
    expect(throughOf(front('tissue', '#ffffff', 2 * one))!.r).toBeLessThan(0.8 * throughOf(front('tissue', '#ffffff', one))!.r);
  });
});
