/**
 * The picture is made in parts only where a change of one piece stays near that piece (NFR-200). Cocoa or paint that was spilled on a
 * PIECE bends the paper round it as well (spill/relief.ts), so in a drag the paper beside the piece kept the waves of its old place.
 */
import { describe, expect, it } from 'vitest';
import { emptySpill, encodeSpill } from '../../model/spill';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Project } from '../../model/types';
import { Renderer } from '../Renderer';

const inParts = (project: Project): boolean => {
  const r = Object.create(Renderer.prototype) as unknown as { patches(input: { project: Project }): boolean };
  return r.patches({ project });
};
const stain = () => encodeSpill(emptySpill(0, 0, 1, 4, 4));

describe('a card that is drawn in parts', () => {
  const plain = createProject({}), piece = createShapeLayer(plain, 'star');
  it('a plain card is', () => expect(inParts({ ...plain, layers: [piece] })).toBe(true));
  it('one with a stain on the card is not', () => expect(inParts({ ...plain, spill: stain(), layers: [piece] })).toBe(false));
  it('nor one with a stain on a piece only', () => expect(inParts({ ...plain, layers: [{ ...piece, spill: stain() }] })).toBe(false));
});
