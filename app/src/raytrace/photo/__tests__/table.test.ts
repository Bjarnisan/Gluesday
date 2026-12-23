import { describe, expect, it } from 'vitest';
import type { Project } from '../../../model/types';
import { SURFACE_KIND } from '../../../three/render/table';
import { tablePrograms } from '../table';

const on = (surface: string): [string, string, string][] => tablePrograms({ background: { surface } } as unknown as Project);

describe('every table has a closer look in a photo', () => {
  it('paints each surface with its own program, the mat together with the wood it lies on', () => {
    const names = (s: string): string[] => on(s).map(([n]) => n.replace('raytrace-photo-', ''));
    expect(Object.fromEntries(Object.keys(SURFACE_KIND).map((s) => [s, names(s)]))).toEqual({
      none: ['other'], wood: ['wood'], 'cutting-mat': ['wood', 'mat'], linen: ['linen'], 'kraft-desk': ['kraft'], felt: ['felt'],
    });
  });
  it.each([['linen', 'photoLinen'], ['kraft-desk', 'photoKraft'], ['felt', 'photoFelt']])('%s: defined once, called once, and nothing left out of its text', (surface, fn) => {
    const [, , fs] = on(surface)[0];
    expect(fs.match(new RegExp(`void ${fn}\\(`, 'g'))).toHaveLength(1);
    expect(fs.match(new RegExp(`${fn}\\(`, 'g'))).toHaveLength(2);
    expect(fs).not.toMatch(/undefined|NaN|\[object/);
    // (a table one looks at from a chair must not start with the seconds of a program it does not use)
    for (const other of ['photoWood', 'photoLinen', 'photoKraft', 'photoFelt', 'vec3 surface('].filter((n) => n !== fn)) expect(fs).not.toContain(other);
  });
});
