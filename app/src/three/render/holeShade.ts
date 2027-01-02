/** The shade in poked holes (holes/shadeSheet.ts) as a mesh of the 3D paper view. */
import * as THREE from 'three';
import type { Project } from '../../model/types';
import type { Graphite, RimsOn } from '../scene3d/bentRims';
import type { Scene3D } from '../scene3d/types';
import type { Held } from './sheets';
import { shadeSheet } from '../../holes/shadeSheet';

type Flat = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
const ONTO = { transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 } as const;
/** Twice its colour times what is there: 0.5 changes nothing, and a flank that looks to the lamp can be lighter than the flat sheet. */
function lightMesh({ light }: RimsOn): Flat {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(light.position, 3));
  g.setAttribute('color', new THREE.BufferAttribute(light.half, 3));
  g.setIndex(new THREE.BufferAttribute(light.index, 1));
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ ...ONTO, vertexColors: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
  return mesh;
}
function greyMesh(of: Graphite): Flat {
  const g = new THREE.BufferGeometry(), map = new THREE.DataTexture(Uint8Array.from(of.picture.data, (v, i) => (i % 4 === 3 ? v : 255)), of.picture.width, of.picture.height, THREE.RGBAFormat);
  g.setAttribute('position', new THREE.BufferAttribute(of.position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(of.uv, 2));
  g.setIndex(new THREE.BufferAttribute(of.index, 1));
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ ...ONTO, map, color: 0x38383a, side: THREE.DoubleSide }));
  return mesh;
}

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

  /** What lies on the bent rims of holes, on the paper itself (scene3d/bentRims.ts): what pencils left, and the light on all of it. */
  private rims: { of: RimsOn; meshes: Flat[] }[] = [];
  readonly onPaper = new THREE.Group();
  private syncRims(scene?: Scene3D, held?: Held | null): boolean {
    const all = scene?.rims ?? [], changed = this.take(all);
    // (after the sheets it lies on and what is written on them, before all that lies higher: render/sheets.ts, inks.ts)
    for (const q of this.rims) {
      const at = scene!.sheets.findIndex((s) => s.id === q.of.on), [a, b, c, d, e, f] = held?.moved.get(q.of.of) ?? [1, 0, 0, 1, 0, 0], up = held?.moved.has(q.of.of) ? held.lift : 0;
      for (const [i, m] of q.meshes.entries()) {
        m.renderOrder = at + 0.95 + 0.001 * i;
        // (a hand has the paper somewhere else: what lies on it goes along)
        m.matrixAutoUpdate = false;
        m.matrix.set(a, c, 0, e, b, d, 0, f, 0, 0, 1, up, 0, 0, 0, 1);
        m.matrixWorldNeedsUpdate = true;
      }
    }
    return changed;
  }
  private take(all: readonly RimsOn[]): boolean {
    if (all.length === this.rims.length && all.every((g, i) => this.rims[i].of === g)) return false;
    const had = new Map(this.rims.map((q) => [q.of, q]));
    this.rims = all.map((of) => {
      const q = had.get(of);
      if (q) return had.delete(of), q;
      return { of, meshes: [...of.graphite.map(greyMesh), lightMesh(of)] };
    });
    for (const q of had.values()) for (const m of q.meshes) this.drop(m);
    this.onPaper.clear();
    for (const q of this.rims) this.onPaper.add(...q.meshes);
    return true;
  }
  private drop(m: Flat): void {
    m.material.map?.dispose();
    m.material.dispose();
    m.geometry.dispose();
  }

  /** null: no card that lies flat. Returns true when something changed. */
  sync(p: Project | null, scene?: Scene3D, held?: Held | null): boolean {
    const s = p && shadeSheet(p), other = this.syncRims(scene, held);
    if (s === this.of) return other;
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
    this.syncRims();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
  }
}
