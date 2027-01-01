/** The meshes of a sheet as the tracer has them: y down, its face, its back and its cut side each by itself. */
import type { Mesh3D } from '../three/scene3d/types';
import type { RtMesh } from './scene';

export const down = (a: Float32Array): Float32Array => {
  const o = a.slice();
  for (let i = 1; i < o.length; i += 3) o[i] = -o[i];
  return o;
};

/** Meshes are converted once per Mesh3D object (scene3d keeps the object while the sheet does not change). */
const meshes = new WeakMap<object, RtMesh[]>();
export function sheetMeshes(s: { mesh: Mesh3D }): RtMesh[] {
  let v = meshes.get(s.mesh);
  if (!v) {
    const positions = down(s.mesh.position), normals = down(s.mesh.normal);
    v = s.mesh.groups.map((g) => ({ positions, normals, uvs: s.mesh.uv, indices: s.mesh.index.subarray(g.start, g.start + g.count), material: 0 }));
    meshes.set(s.mesh, v);
  }
  return v;
}
