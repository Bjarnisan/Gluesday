/** The wooden tables of boards cut from a log (RND-232): only on cards with the mark; without it the programs that paint a table are the ones they were. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import type { Project } from '../../../model/types';
import { packProject, unpackProject } from '../../../project/zip';
import { tablePrograms } from '../table';
import { usedOf, wornOn } from '../used';
import { VARNISHED } from '../places/varnish';
import { WOOD } from '../wood';

const on = (surface: string, woodAs?: 1 | 2): [string, string, string][] => tablePrograms({ background: { surface }, woodAs } as unknown as Project);
const names = (surface: string, woodAs?: 1 | 2): string[] => on(surface, woodAs).map(([n]) => n.replace('raytrace-photo-', ''));

describe('the wooden table of a photo', () => {
  it('a new card has the mark, it is saved and opened, and an old card stays without it', () => {
    const p = createProject();
    expect(p.woodAs).toBe(2);
    for (const mark of [2, 1] as const) expect(unpackProject(packProject({ ...p, woodAs: mark }, [])).project.woodAs).toBe(mark);
    delete p.woodAs;
    expect('woodAs' in unpackProject(packProject(p, [])).project).toBe(false);
  });
  it('is painted by the new programs only with the mark, under the cutting mat too, and no other table is', () => {
    expect([names('wood'), names('dark-wood'), names('cutting-mat')]).toEqual([['wood'], ['dark'], ['wood', 'mat']]);
    expect([names('wood', 1), names('dark-wood', 1), names('cutting-mat', 1)]).toEqual([['boards'], ['oldBoards'], ['boards', 'mat']]);
    for (const s of ['none', 'linen', 'kraft-desk', 'felt', 'grey-paper']) expect(on(s, 1), s).toEqual(on(s));
  });
  it('the wear follows from the card: the same again, another on another card, no ring of a cup under the card, and none on most tables', () => {
    const ids = Array.from({ length: 200 }, (_, i) => `p_${i}`), w = 148, h = 105;
    const all = ids.map((id) => usedOf(id, w, h));
    expect(usedOf(ids[0], w, h)).toEqual(all[0]);
    expect(new Set(all.map((u) => JSON.stringify(u))).size).toBe(ids.length);
    for (const { cup: [x, y, r] } of all) if (r) expect(Math.hypot(Math.max(Math.abs(x - w / 2) - w / 2, 0), Math.max(Math.abs(y - h / 2) - h / 2, 0))).toBeGreaterThan(40);
    expect(all.filter((u) => !u.cup[2]).length).toBeGreaterThan(110);
  });
  it('is worn on a card made since the wear was, and as new on one made before it', () => {
    expect([wornOn({ woodAs: 2 }), wornOn({ woodAs: 1 }), wornOn({})]).toEqual([1, 0, 0]);
    for (const s of ['wood', 'dark-wood', 'cutting-mat']) expect(on(s, 2), s).toEqual(on(s, 1));
  });
  it('without the mark the program is the older table’s own text, with nothing of the new one in it', () => {
    for (const [surface, text] of [['wood', WOOD], ['dark-wood', VARNISHED]] as const) {
      const [, , fs] = on(surface)[0];
      expect(fs).toContain(text);
      expect(fs).not.toMatch(/logAt|photoBoards|photoOldBoards/);
    }
  });
  it.each([['wood', 'photoBoards'], ['dark-wood', 'photoOldBoards']])('%s: defined once, called once, and nothing left out of its text', (surface, fn) => {
    const [, , fs] = on(surface, 1)[0];
    expect(fs.match(new RegExp(`void ${fn}\\(`, 'g'))).toHaveLength(1);
    expect(fs.match(new RegExp(`${fn}\\(`, 'g'))).toHaveLength(2);
    expect(fs).not.toMatch(/undefined|NaN|\[object/);
  });
});
