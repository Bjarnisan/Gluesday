import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { darkSheen } from '../../raytrace/materials';
import type { Project } from '../../model/types';
import { toNewestLook } from '../newestLook';
import { packProject, unpackProject } from '../zip';

/** The grey sheen of dark paper (RND-233): new cards have it in a photo, a card saved without the mark is nearly black there until it is updated. */
describe('the sheen of dark paper', () => {
  const card = (marked: boolean): Project => {
    const p = createProject();
    if (!marked) delete p.sheenAs;
    return p;
  };
  const again = (p: Project) => unpackProject(packProject(p, [])).project;

  it('a new card has the mark and keeps it, an old one is opened without it, updating gives it', () => {
    expect(again(card(true)).sheenAs).toBe(1);
    expect('sheenAs' in again(card(false))).toBe(false);
    expect(toNewestLook(again(card(false))).sheenAs).toBe(1);
  });
  it('is all there on black, gone on paper light enough to drown it', () => {
    expect(darkSheen([0.01, 0.01, 0.01])).toBe(1);
    expect(darkSheen([0.5, 0.5, 0.5])).toBe(0);
    expect(darkSheen([0.09, 0.09, 0.09])).toBeGreaterThan(0);
    expect(darkSheen([0.09, 0.09, 0.09])).toBeLessThan(1);
  });
});
