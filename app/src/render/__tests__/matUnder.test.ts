/** The mat of the screen under a card in a picture (deskSheet.ts paintMatUnder): when it is there, and the light it is painted with. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import type { Project } from '../../model/types';
import { liesOnMat, matInPicture } from '../deskSheet';
import { plainLightFrom } from '../deskPass';
import { SURFACES, TABLE_FS } from '../shaders/surface';

const card = (surface: Project['background']['surface'], table: boolean): Project => {
  const p = createProject();
  return { ...p, background: { ...p.background, surface }, finish: { ...p.finish, showSurface: table } };
};

describe('the mat in a picture', () => {
  it('is there for a card on it, not for one on a table or without one', () => {
    expect(matInPicture(card('cutting-mat', true))).toBe(true);
    expect(matInPicture(card('cutting-mat', false))).toBe(false);
    for (const s of ['none', 'wood', 'linen', 'kraft-desk', 'felt'] as const) {
      expect(matInPicture(card(s, true)), s).toBe(false);
      expect(liesOnMat(card(s, true)), s).toBe(false);
    }
  });

  it('is no pattern of its own any more', () => {
    expect(SURFACES).not.toContain('kind == 2');
    expect(TABLE_FS).toContain('texelFetch(u_mat');
  });

  it('is painted in its own colour where it lies flat, wherever the lamp stands', () => {
    for (const el of [15, 35, 60, 90]) for (const [intensity, ambient] of [[1, 0.3], [0.4, 0.6], [2, 0]]) {
      const a = (el * Math.PI) / 180, l = plainLightFrom({ dir: [-Math.cos(a), 0, Math.sin(a)], intensity, ambient });
      const z = l.dir[2] / Math.hypot(...l.dir);
      for (let k = 0; k < 3; k++) expect(l.col[k] * z + l.amb[k], `${el} degrees`).toBeCloseTo(1, 6);
    }
  });
});
