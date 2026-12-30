import { BufferAttribute, BufferGeometry, Mesh, OrthographicCamera, PerspectiveCamera, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { BEHIND_REACH, behindBox } from '../behind';

/** A flat square sheet from (x0, y0) to (x1, y1) mm at height z. */
const sheet = (x0: number, y0: number, x1: number, y1: number, z = 0) => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z]), 3));
  const m = new Mesh(g);
  m.updateMatrixWorld();
  return { g, m };
};

// (looking straight down on 0..100 x 0..100 mm, drawn into 200 x 200 px: 2 px a mm)
const top = () => {
  const c = new OrthographicCamera(0, 100, 100, 0, 1, 1000);
  c.position.set(0, 0, 500);
  c.updateMatrixWorld();
  c.updateProjectionMatrix();
  return c;
};
const vp = new Vector4(0, 0, 200, 200);

describe('the copy behind a see-through sheet takes only what it can read (behind.ts)', () => {
  it('its box on the target, rounded outward, and the reach more', () => {
    const { g, m } = sheet(10.2, 20.2, 30.7, 40.7);
    expect(behindBox(g, m, top(), vp, 200, 200)).toEqual([20 - BEHIND_REACH, 40 - BEHIND_REACH, 62 + BEHIND_REACH, 82 + BEHIND_REACH]);
  });

  it('clipped to the target; wholly outside it: nothing', () => {
    const { g, m } = sheet(-50, -50, 5, 5);
    expect(behindBox(g, m, top(), vp, 200, 200)).toEqual([0, 0, 10 + BEHIND_REACH, 10 + BEHIND_REACH]);
    const far = sheet(300, 300, 400, 400);
    expect(behindBox(far.g, far.m, top(), vp, 200, 200)).toEqual([0, 0, 0, 0]);
  });

  it('where it lies after moving, and when its positions change', () => {
    const { g, m } = sheet(0, 0, 10, 10);
    m.position.set(50, 50, 0);
    m.updateMatrixWorld();
    expect(behindBox(g, m, top(), vp, 200, 200)).toEqual([100 - BEHIND_REACH, 100 - BEHIND_REACH, 120 + BEHIND_REACH, 120 + BEHIND_REACH]);
    (g.attributes.position as BufferAttribute).setX(1, 20).needsUpdate = true;
    (g.attributes.position as BufferAttribute).setX(2, 20);
    expect(behindBox(g, m, top(), vp, 200, 200)![2]).toBe(140 + BEHIND_REACH);
  });

  it('a corner behind the eye: the whole target', () => {
    const { g, m } = sheet(0, 0, 100, 100);
    const eye = new PerspectiveCamera(40, 1, 0.5, 1000);
    eye.position.set(50, 50, 2);
    eye.up.set(0, 0, 1);
    eye.lookAt(100, 100, 0);
    eye.updateMatrixWorld();
    expect(behindBox(g, m, eye, vp, 200, 200)).toBeNull();
  });
});
