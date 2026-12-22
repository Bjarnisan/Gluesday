/** Foam and glue: how the solids of the scene (scene3d/types.ts Solid3D) are drawn. */
import * as THREE from 'three';
import type { Solid3D } from '../scene3d';
import { casterFor, type Look } from './look';

export function solidLook(s: Solid3D, pass: { value: number }): Look {
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(...s.color, THREE.LinearSRGBColorSpace), roughness: s.roughness, ior: s.ior });
  return { materials: [m], caster: casterFor(pass, null), dispose: () => m.dispose() };
}

export function solidGeometry(s: Solid3D): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.mesh.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.mesh.normal, 3));
  g.setIndex(new THREE.BufferAttribute(s.mesh.index, 1));
  g.addGroup(0, s.mesh.index.length, 0);
  return g;
}
