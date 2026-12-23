import { describe, expect, it } from 'vitest';
import type { Project } from '../../../model/types';
import { SURFACE_KIND } from '../../../three/render/table';
import { denoiseWgsl } from '../../shaders';
import type { RtScene } from '../../scene';
import { layTable, tablePrograms, type Patch } from '../table';

describe('dark varnish', () => {
  const tex = { width: 1, height: 1, data: new Uint8Array(4) }, patch = (varnish?: boolean): Patch => ({ colour: tex, skin: tex, rect: [0, 0, 1, 1], tile: [0, 0, 1, 1], varnish });
  const laid = (varnish?: boolean): RtScene => { const rt = { textures: [], materials: [{}], meshes: [{}] } as unknown as RtScene; layTable(rt, [patch(varnish), patch(varnish)]); return rt; };
  it('tells the noise filter, which any other table leaves as it was', () => {
    expect(laid(true).materials.every((m) => m.varnish)).toBe(true);
    expect(laid(false).materials.some((m) => 'varnish' in m)).toBe(false);
    expect(denoiseWgsl('photo', false)).toBe(denoiseWgsl('photo'));
    expect(denoiseWgsl('photo')).not.toContain('seen(');
    // (divided by and multiplied with the same colour, or the picture changes its brightness)
    expect(denoiseWgsl('photo', true).match(/seen\(i\)/g)).toHaveLength(2);
  });
});

const on = (surface: string): [string, string, string][] => tablePrograms({ background: { surface } } as unknown as Project);

describe('every table has a closer look in a photo', () => {
  it('paints each surface with its own program, the mat together with the wood it lies on', () => {
    const names = (s: string): string[] => on(s).map(([n]) => n.replace('raytrace-photo-', ''));
    expect(Object.fromEntries(Object.keys(SURFACE_KIND).map((s) => [s, names(s)]))).toEqual({
      none: ['other'], wood: ['wood'], 'cutting-mat': ['wood', 'mat'], linen: ['linen'], 'kraft-desk': ['kraft'], felt: ['felt'], 'dark-wood': ['dark'], 'grey-paper': ['grey'],
    });
  });
  it.each([['linen', 'photoLinen'], ['kraft-desk', 'photoKraft'], ['felt', 'photoFelt'], ['dark-wood', 'photoVarnished'], ['grey-paper', 'photoStudio']])('%s: defined once, called once, and nothing left out of its text', (surface, fn) => {
    const [, , fs] = on(surface)[0];
    expect(fs.match(new RegExp(`void ${fn}\\(`, 'g'))).toHaveLength(1);
    expect(fs.match(new RegExp(`${fn}\\(`, 'g'))).toHaveLength(2);
    expect(fs).not.toMatch(/undefined|NaN|\[object/);
    // (a table one looks at from a chair must not start with the seconds of a program it does not use)
    for (const other of ['photoWood', 'photoLinen', 'photoKraft', 'photoFelt', 'photoVarnished', 'photoStudio', 'vec3 surface('].filter((n) => n !== fn)) expect(fs).not.toContain(other);
  });
});
