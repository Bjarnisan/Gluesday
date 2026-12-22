/** The person's choices of what stands are kept in the card file, and nothing else is believed. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { normalizeProject } from '../../project/zip';

const load = (popup: unknown) => normalizeProject(JSON.parse(JSON.stringify({ ...createProject(), popup }))).popup;

describe('pop-up choices in the card file', () => {
  it('round trip', () => expect(load({ v: 1, stand: { a: true, b: false } })).toEqual({ v: 1, stand: { a: true, b: false } }));
  it('junk and a newer version leave the program to choose', () => {
    for (const bad of [null, 4, {}, { v: 2, stand: { a: true } }, { v: 1 }, { v: 1, stand: {} }, { v: 1, stand: { a: 'yes' } }]) expect(load(bad), JSON.stringify(bad)).toBeUndefined();
  });
});
