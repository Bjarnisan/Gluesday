/**
 * One binary file with everything a ray tracer outside the browser needs (Mitsuba: scripts/raytrace/mitsuba_render.py).
 *
 * Layout: "GRT2", uint32 length of the JSON, JSON (padded with spaces to a multiple of 4), then the arrays back to back.
 * Every array is { at: byte offset after the JSON, n: number of elements }.
 * GRT2 added `rigLights`, wrote `env.sh` as a plain array (GRT1 wrote a Float32Array, which JSON turns into an object)
 * and keeps the scene's own `exposure`.
 */
import { flatWhite, luminance, type RtScene } from './scene';

export function exportScene(scene: RtScene): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  let at = 0;
  const add = (a: Float32Array | Uint32Array | Uint8Array | Uint8ClampedArray): { at: number; n: number } => {
    const r = { at, n: a.length };
    const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    parts.push(bytes);
    at += bytes.length;
    const pad = (4 - (at % 4)) % 4;
    if (pad) { parts.push(new Uint8Array(pad)); at += pad; }
    return r;
  };
  const v = scene.view;
  const env = { ...scene.env, sh: scene.env.sh ? Array.from(scene.env.sh) : undefined };
  const head = {
    meshes: scene.meshes.map((m) => ({ material: m.material, positions: add(m.positions), normals: add(m.normals), uvs: m.uvs ? add(m.uvs) : null, indices: add(m.indices) })),
    textures: scene.textures.map((t) => ({ width: t.width, height: t.height, data: add(t.data) })),
    materials: scene.materials, lights: scene.lights, rigLights: scene.rigLights ?? [], env, view: v, cameraHeightMm: scene.cameraHeightMm, seed: scene.seed,
    exposure: scene.exposure ?? 1 / Math.max(1e-9, luminance(flatWhite(scene, [v.x + v.width / 2, v.y + v.height / 2, 0]))),
  };
  let json = new TextEncoder().encode(JSON.stringify(head));
  if (json.length % 4) { const p = new Uint8Array(json.length + 4 - (json.length % 4)).fill(32); p.set(json); json = p; }
  const out = new Uint8Array(8 + json.length + at);
  out.set([71, 82, 84, 50]);
  new DataView(out.buffer).setUint32(4, json.length, true);
  out.set(json, 8);
  let o = 8 + json.length;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
