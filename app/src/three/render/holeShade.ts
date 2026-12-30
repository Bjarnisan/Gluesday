/** The shade in poked holes (holes/shadeSheet.ts) as a mesh of the 3D paper view. */
import * as THREE from 'three';
import type { Project } from '../../model/types';
import { shadeSheet } from '../../holes/shadeSheet';

export class HoleShade {
  /** Empty while there is nothing to show. */
  readonly root = new THREE.Group();
  private readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  /** What it shows (a new one: it changed). */
  of: unknown = null;

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }

  /** null: no card that lies flat. Returns true when something changed. */
  sync(p: Project | null): boolean {
    const s = p && shadeSheet(p);
    if (s === this.of) return false;
    this.of = s;
    const { mesh } = this;
    mesh.material.map?.dispose();
    mesh.geometry.dispose();
    this.root.clear();
    if (!s) return true;
    this.root.add(mesh);
    const g = (mesh.geometry = new THREE.BufferGeometry());
    // (y is up here, so the triangles turn round)
    g.setAttribute('position', new THREE.BufferAttribute(s.positions.map((v, i) => (i % 3 === 1 ? -v : v)), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(s.positions.map((_v, i) => (i % 3 === 2 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(s.uvs, 2));
    g.setIndex(new THREE.BufferAttribute(s.indices.slice().reverse(), 1));
    const t = (mesh.material.map = new THREE.DataTexture(s.data, s.width, s.height, THREE.RGBAFormat));
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    mesh.material.needsUpdate = true;
    return true;
  }

  dispose(): void {
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
  }
}
