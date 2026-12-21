/** Scene3D -> three.js objects: one mesh per sheet (front, back, wall materials), kept while its version stays the same. */
import * as THREE from 'three';
import type { Scene3D, Sheet3D, SheetMaterial } from '../scene3d';
import { litBy } from './litMaterial';
import type { LightUniforms } from './lighting';

interface Entry {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial[]>;
  meshVersion: string;
  materialVersion: string;
  look: Look;
  bytes: number;
}

/** The three materials of a sheet and what they own. */
interface Look {
  front: THREE.MeshPhysicalMaterial;
  back: THREE.MeshPhysicalMaterial;
  wall: THREE.MeshPhysicalMaterial;
  dispose(): void;
}

function geometryOf(s: Sheet3D): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const m = s.mesh;
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('aPaperMm', new THREE.BufferAttribute(m.paperMm, 2));
  g.setAttribute('aEdgeMm', new THREE.BufferAttribute(m.edgeMm, 1));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  m.groups.forEach((q, i) => g.addGroup(q.start, q.count, i));
  return g;
}

function rasterTexture(a: NonNullable<SheetMaterial['albedo']>): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(a.data.buffer, a.data.byteOffset, a.data.byteLength), a.width, a.height, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function plainLook(s: Sheet3D): Look {
  const m = s.material;
  const own: { dispose(): void }[] = [];
  const surface = (c: readonly number[], gloss: number) =>
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(c[0], c[1], c[2]),
      roughness: 0.95 - 0.8 * gloss,
      metalness: m.metallic,
      specularIntensity: 0.25 + 0.75 * gloss,
    });
  const front = surface(m.backUp ? m.backColor : m.faceColor, m.gloss);
  if (m.albedo) {
    front.map = rasterTexture(m.albedo);
    front.color.setRGB(1, 1, 1);
    own.push(front.map);
  } else if (m.picture) {
    const t = new THREE.Texture(m.picture.image as unknown as HTMLImageElement);
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.offset.set(...m.picture.offset);
    t.repeat.set(...m.picture.scale);
    t.anisotropy = 8;
    t.needsUpdate = true;
    front.map = t;
    front.color.setRGB(1, 1, 1);
    own.push(t);
  }
  const back = surface(m.backColor, m.gloss * 0.3);
  const wall = surface(m.coreColor, 0);
  return { front, back, wall, dispose: () => [front, back, wall, ...own].forEach((o) => o.dispose()) };
}

export class SheetSet {
  readonly group = new THREE.Group();
  private entries = new Map<string, Entry>();

  constructor(private u: LightUniforms) {}

  sync(s: Scene3D): void {
    const seen = new Set<string>();
    for (const sheet of s.sheets) {
      seen.add(sheet.id);
      let e = this.entries.get(sheet.id);
      if (!e || e.materialVersion !== sheet.materialVersion) {
        const look = plainLook(sheet);
        const mats = [look.front, look.back, look.wall].map((m) => litBy(m, this.u));
        const mesh: Entry['mesh'] = new THREE.Mesh(e ? e.mesh.geometry : geometryOf(sheet), mats);
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        if (e) {
          this.group.remove(e.mesh);
          e.look.dispose();
        }
        this.group.add(mesh);
        e = { mesh, look, materialVersion: sheet.materialVersion, meshVersion: e?.meshVersion ?? sheet.meshVersion, bytes: (sheet.material.albedo?.data.byteLength ?? 0) * 1.33 };
        this.entries.set(sheet.id, e);
      }
      if (e.meshVersion !== sheet.meshVersion) {
        e.mesh.geometry.dispose();
        e.mesh.geometry = geometryOf(sheet);
        e.meshVersion = sheet.meshVersion;
      }
    }
    for (const [id, e] of this.entries) if (!seen.has(id)) this.drop(id, e);
  }

  get bytes(): number {
    let n = 0;
    for (const e of this.entries.values()) {
      n += e.bytes + (e.mesh.geometry.index?.array.byteLength ?? 0);
      for (const a of Object.values(e.mesh.geometry.attributes)) n += (a as THREE.BufferAttribute).array.byteLength;
    }
    return n;
  }

  private drop(id: string, e: Entry): void {
    this.group.remove(e.mesh);
    e.mesh.geometry.dispose();
    e.look.dispose();
    this.entries.delete(id);
  }

  dispose(): void {
    for (const [id, e] of [...this.entries]) this.drop(id, e);
  }
}
