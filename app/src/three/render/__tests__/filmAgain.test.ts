/**
 * The films of what fire left on a folded card's pages, painted in turn while a worker still works the burns out: one that is painted again has a
 * new name every time (by it the sheet takes up the new texture), and until its own burn is there a page does not show another page's.
 */
import { describe, expect, it } from 'vitest';
import type { BurnMap } from '../../../model/burn';
import { createProject } from '../../../model/factory';
import { BurnCardPass } from '../../../render/burnCard';
import type { RenderInput } from '../../../render/contracts';
import type { GLKit } from '../../../render/glkit';
import type { Scene3D } from '../../scene3d';
import type { Decal3D } from '../decals';
import { FlatPainter } from '../flat';

describe('a film painted while something is on its way', () => {
  it('is another one each time it is painted again, and keeps its name once all was there', () => {
    let waiting = true, made = 0;
    const gl = { deleteFramebuffer: () => {}, deleteTexture: () => {} };
    const painter = new FlatPainter({ gl } as unknown as GLKit, () => { throw new Error('not drawn here'); }, () => {}, () => waiting);
    (painter as unknown as { paintPeels(): object }).paintPeels = () => ({ tex: { n: ++made }, fbo: {}, bytes: 0 });
    const project = createProject(), input = { project, layers: [], backgroundImage: null, style: {} } as unknown as RenderInput;
    const scene = { sheets: [{ id: 'card#peels|front', layerId: null, castsShadow: false, material: { decal: { what: 'flat', rect: [0, 0, 100, 150] } } }] } as unknown as Scene3D;
    const names: string[] = [], show = () => {
      const out = new Map<string, Decal3D>();
      painter.sync(scene, input, 4, out, { front: input });
      names.push(out.get('card#peels|front')!.key);
    };
    show(); // without the burn
    show(); // (still on its way: nothing is painted)
    expect([made, names[1]]).toEqual([1, names[0]]);
    // it has come, but while this was painted something else was asked for: early again
    let asked = 0;
    (painter as unknown as { waiting(): boolean }).waiting = () => ++asked % 2 === 0;
    show();
    (painter as unknown as { waiting(): boolean }).waiting = () => false;
    show();
    expect(made).toBe(3);
    expect(new Set(names.slice(1)).size).toBe(3);
    show();
    expect([made, names[4]]).toEqual([3, names[3]]);
  });
});

describe('the burn of one page while it is worked out', () => {
  const map = (n: number) => ({ v: 1, x0: 0, y0: 0, cell: 1, w: 1, h: 1, data: String(n) }) as BurnMap;
  const pass = (former: boolean) => {
    const p = new BurnCardPass({} as GLKit), own = p as unknown as { baked: object; paint(): null; bake(m: BurnMap, w: number, h: number, k: number, foil: boolean, of: string, shape: null): object | null };
    own.baked = { map: map(1), paper: '', of: 'card' };
    own.paint = () => null; // (a worker has it)
    p.later = true;
    p.former = former;
    return own;
  };
  it('is what it was in the view, and nothing in a film: the pages of a folded card all pass for the same card', () => {
    expect(pass(true).bake(map(2), 100, 100, 1, false, 'card', null)).toBeTruthy();
    expect(pass(false).bake(map(2), 100, 100, 1, false, 'card', null)).toBeNull();
  });
});
