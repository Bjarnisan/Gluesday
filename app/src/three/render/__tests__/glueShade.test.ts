/** The soft shadow beside new hot glue in 3D paper (GLU-172): only marked glue casts it, and only by the flank that faces away. */
import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import type { Solid3D } from '../../scene3d';
import type { GlueMesh } from '../../scene3d/glueMesh';
import { solidLook } from '../solidLook';

const solid = (shade: boolean): Solid3D => ({
  id: 'g', color: [1, 1, 1], roughness: 0.3, ior: 1.5, opacity: 1,
  mesh: { look: 'hot', set: true, foot: 0.5, ...(shade ? { shade: true } : {}), position: new Float32Array(9), normal: new Float32Array(9), index: new Uint32Array(3), topCount: 3, glue: new Float32Array(12), opacity: 1, seed: 1, origin: [0, 0] } as GlueMesh,
}) as unknown as Solid3D;
const caster = (shade: boolean): string => (solidLook(solid(shade), { value: 0 }).caster as THREE.ShaderMaterial).fragmentShader;

describe('the shadow of hot glue in 3D paper', () => {
  it('new glue takes much of the lamp beside it; its underside is left as it was', () => {
    expect(caster(true)).toMatch(/if \(vDown < 0\.5\) dense = max\(dense, 0\.8 \* gsRamp\(0\.05, 0\.50, vGlue\.x\)\)/);
  });
  it('glue without the mark casts what it did', () => {
    expect(caster(false)).not.toContain('vDown <');
  });
});
