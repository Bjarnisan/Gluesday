/** The soft shadow beside new hot glue in 3D paper (GLU-172): only marked glue casts it, and only by the flank that faces away. */
import { describe, expect, it } from 'vitest';
import { BackSide, DoubleSide, type ShaderMaterial } from 'three';
import type { Solid3D } from '../../scene3d';
import type { GlueMesh } from '../../scene3d/glueMesh';
import { solidLook } from '../solidLook';

const solid = (shade: boolean): Solid3D => ({
  id: 'g', color: [1, 1, 1], roughness: 0.3, ior: 1.5, opacity: 1,
  mesh: { look: 'hot', set: true, foot: 0.5, ...(shade ? { shade: true } : {}), position: new Float32Array(9), normal: new Float32Array(9), index: new Uint32Array(3), topCount: 3, glue: new Float32Array(12), opacity: 1, seed: 1, origin: [0, 0] } as GlueMesh,
}) as unknown as Solid3D;
const caster = (shade: boolean): ShaderMaterial => solidLook(solid(shade), { value: 0 }).caster as ShaderMaterial;

describe('the shadow of hot glue in 3D paper', () => {
  it('new glue casts with the flank of its top that faces away from the lamp; its underside is left as it was', () => {
    const c = caster(true);
    // (the top is turned towards the lamp's camera: with back faces alone it casts nothing)
    expect(c.side).toBe(DoubleSide);
    // (it casts from a raised copy, at the height of the paper under it: a bead's own shadow would end under its rim)
    expect(c.vertexShader).toContain('position.z - aGlue.x + 0.03');
    expect(c.vertexShader).toContain('1.60 * aGlue.x');
    expect(c.fragmentShader).toContain('if (gl_FrontFacing && vDown < 0.5) dense = 0.0;');
    expect(c.fragmentShader).toMatch(/if \(vDown < 0\.5\) dense = max\(dense, 0\.8 \* gsRamp\(0\.05, 0\.50, vGlue\.x\) \* gsRamp\(0\.05, 0\.45, vAway\)\)/);
  });
  it('glue without the mark casts what it did', () => {
    const c = caster(false);
    expect(c.side).toBe(BackSide);
    expect(c.fragmentShader).not.toContain('vAway');
  });
});
