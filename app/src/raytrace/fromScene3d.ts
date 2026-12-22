/**
 * three/scene3d (the card as real sheets, shared by the 3D modes) -> the ray tracer's scene. Pure: no DOM except the
 * card picture, which the caller hands in as pixels.
 *
 * Axes: scene3d has y up, the tracer the card canvas's y down, so y changes sign here and nowhere else.
 */
import { resolvePrintMode } from '../render/Renderer';
import { ambientAt, type Scene3D, type Sheet3D } from '../three/scene3d';
import { paperPbr, type PaperPbr } from '../three/material/params';
import { fbm2D } from '../geometry/noise';
import { paperDetailOf } from './paper';
import { envRadiance, luminance, type RtEnv, type RtMaterial, type RtMesh, type RtRigLight, type RtScene, type RtTexture, type V3 } from './scene';

export interface AdapterOptions {
  /** The card's picture as pixels (background image), sRGB. */
  cardPicture?: RtTexture | null;
  /** What the card lies on: a picture of the table over `rect` (canvas mm: x, y, width, height), or a plain colour. */
  ground: { texture: RtTexture; rect: [number, number, number, number] } | { color: V3 };
  /** What to show, canvas mm. */
  view: RtScene['view'];
  seed: number;
  /** Which tape a tape layer is (the scene does not say). */
  tape?: ReadonlyMap<string, string>;
}

/**
 * The app's ambient light is stored as what a surface RECEIVES per direction (irradiance / pi, 9 coefficients). A tracer
 * needs what the room SENDS from each direction: every band divided by the cosine lobe's share of it (1, 2/3, 1/4).
 * Nine numbers cannot hold a sharp window, and the result is clipped at 0, so it is scaled to give a flat sheet exactly
 * what the app gives it.
 */
export function roomRadiance(ambientSh: Float32Array): RtEnv {
  const sh = new Float32Array(27);
  for (let i = 0; i < 9; i++) for (let c = 0; c < 3; c++) sh[i * 3 + c] = ambientSh[i * 3 + c] * (i === 0 ? 1 : i < 4 ? 1.5 : 4);
  const env: RtEnv = { zenith: [0, 0, 0], horizon: [0, 0, 0], sh };
  const want = ambientAt({ ambientSh }, [0, 0, 1]);
  const got: V3 = [0, 0, 0];
  const N = 32;
  for (let i = 0; i < N; i++) for (let j = 0; j < 2 * N; j++) {
    const s2 = (i + 0.5) / N, ph = ((j + 0.5) / N) * Math.PI;
    const L = envRadiance(env, [Math.sqrt(s2) * Math.cos(ph), Math.sqrt(s2) * Math.sin(ph), Math.sqrt(1 - s2)]);
    for (let c = 0; c < 3; c++) got[c] += L[c] / (2 * N * N);
  }
  for (let c = 0; c < 3; c++) {
    const k = got[c] > 1e-6 ? want[c] / got[c] : 1;
    for (let i = 0; i < 9; i++) sh[i * 3 + c] *= k;
  }
  return env;
}

const dec = (v: number): number => (v <= 10.31 ? v / 3294.6 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
/** One-way transmittance of a tape: crepe paper, rice paper, films. */
const TAPE_T: Record<string, number> = { masking: 0.4, washi: 0.45, clear: 0.85, duct: 0.03, electrical: 0.01 };
const enc = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));

const faces = new WeakMap<object, { key: string; tex: RtTexture }>();

/** The printed face of a piece: its print, the bare core along a torn edge, dark creases. Null = plain paper colour. */
function faceTexture(s: Sheet3D, pbr: PaperPbr): RtTexture | null {
  const m = s.material;
  if (!m.albedo) return null;
  const silhouette = s.piece ? resolvePrintMode(s.piece.look.paper, m.paper) === 'silhouette' : false;
  const key = [s.materialVersion, m.mmPerTexel, m.tornBandMm, m.coreColor, m.backUp, silhouette].join('|');
  const hit = faces.get(m.albedo);
  if (hit && hit.key === key) return hit.tex;
  const { width, height, data } = m.albedo;
  const out = new Uint8Array(data.length);
  out.set(data);
  const f = m.fields?.data;
  const core = m.coreColor.map(enc), plain = (m.backUp ? m.backColor : m.faceColor).map(enc);
  const flat = silhouette || m.backUp;
  // a printed picture is what the ink lets through on this sheet's own colour, and black ink is never quite black
  const ink = !flat && pbr.print !== 'none' ? m.faceColor.map((c) => Uint8Array.from({ length: 256 }, (_, v) => enc(c * (pbr.inkFloor + (1 - pbr.inkFloor) * dec(v))))) : null;
  if (f || flat || ink) {
    for (let i = 0; i < width * height; i++) {
      let r = flat ? plain[0] : data[4 * i], g = flat ? plain[1] : data[4 * i + 1], b = flat ? plain[2] : data[4 * i + 2];
      if (ink && data[4 * i + 3] > 0) {
        const k = data[4 * i + 3] / 255;
        r += (ink[0][r] - r) * k;
        g += (ink[1][g] - g) * k;
        b += (ink[2][b] - b) * k;
      }
      if (f) {
        if (m.tornBandMm > 0) {
          const d = f[4 * i] * m.mmPerTexel;
          if (d < m.tornBandMm * 2) {
            const x = (i % width) * m.mmPerTexel, y = Math.floor(i / width) * m.mmPerTexel;
            const w = m.tornBandMm * (0.75 + 1.1 * fbm2D(x, y, m.seed, 1.6, 3));
            const k = Math.min(1, Math.max(0, (w - d) / 0.12 + 0.5));
            r += (core[0] - r) * k;
            g += (core[1] - g) * k;
            b += (core[2] - b) * k;
          }
        }
        const dark = 1 - 0.35 * Math.min(1, Math.max(0, f[4 * i + 2]));
        r *= dark;
        g *= dark;
        b *= dark;
      }
      out[4 * i] = r;
      out[4 * i + 1] = g;
      out[4 * i + 2] = b;
      out[4 * i + 3] = 255;
    }
  }
  const tex = { width, height, data: out };
  faces.set(m.albedo, { key, tex });
  return tex;
}

const down = (a: Float32Array): Float32Array => {
  const o = a.slice();
  for (let i = 1; i < o.length; i += 3) o[i] = -o[i];
  return o;
};
const v3 = (a: readonly number[], flipY = false): V3 => [a[0], flipY ? -a[1] : a[1], a[2]];

/** Meshes are converted once per Mesh3D object (scene3d keeps the object while the sheet does not change). */
const meshes = new WeakMap<object, RtMesh[]>();
function sheetMeshes(s: Sheet3D): RtMesh[] {
  let v = meshes.get(s.mesh);
  if (!v) {
    const positions = down(s.mesh.position), normals = down(s.mesh.normal);
    v = s.mesh.groups.map((g) => ({ positions, normals, uvs: s.mesh.uv, indices: s.mesh.index.subarray(g.start, g.start + g.count), material: 0 }));
    meshes.set(s.mesh, v);
  }
  return v;
}

export function fromScene3D(sc: Scene3D, o: AdapterOptions): RtScene {
  const materials: RtMaterial[] = [];
  const textures: RtTexture[] = [];
  const out: RtMesh[] = [];
  const texIx = new Map<RtTexture, number>();
  const tex = (t: RtTexture): number => {
    let i = texIx.get(t);
    if (i === undefined) texIx.set(t, (i = textures.push(t) - 1));
    return i;
  };

  // what the card lies on
  const pad = 400;
  const [gx, gy, gw, gh] = 'rect' in o.ground ? o.ground.rect : [-pad, -pad, sc.widthMm + 2 * pad, sc.heightMm + 2 * pad];
  materials.push({ color: 'color' in o.ground ? o.ground.color : [1, 1, 1], texture: 'texture' in o.ground ? tex(o.ground.texture) : undefined, transmit: 0, thicknessMm: 1, roughness: 0.4, f0: 0.03, tooth: 0 });
  const x0 = -pad, y0 = -pad, x1 = sc.widthMm + pad, y1 = sc.heightMm + pad;
  const gu = (x: number): number => Math.min(1, Math.max(0, (x - gx) / gw)), gv = (y: number): number => Math.min(1, Math.max(0, (y - gy) / gh));
  // 3 x 3 patches: the picture in the middle, its rim repeated outwards (only light bounced from outside the view sees that)
  const xs = [x0, Math.max(x0, gx), Math.min(x1, gx + gw), x1], ys = [y0, Math.max(y0, gy), Math.min(y1, gy + gh), y1];
  const gp: number[] = [], gn: number[] = [], gt: number[] = [], gi: number[] = [];
  for (const y of ys) for (const x of xs) { gp.push(x, y, 0); gn.push(0, 0, 1); gt.push(gu(x), gv(y)); }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const a = j * 4 + i;
    if (xs[i + 1] > xs[i] && ys[j + 1] > ys[j]) gi.push(a, a + 1, a + 5, a, a + 5, a + 4);
  }
  out.push({ positions: new Float32Array(gp), normals: new Float32Array(gn), uvs: new Float32Array(gt), indices: new Uint32Array(gi), material: 0 });

  for (const s of sc.sheets) {
    const m = s.material;
    if (s.kind === 'film') continue; // glue and glitter are painted by the app's own passes, which the tracer has not got
    if (s.kind === 'tape') {
      const t = TAPE_T[o.tape?.get(s.layerId ?? '') ?? 'masking'] ?? 0.4;
      const crepe = paperPbr({ ...m.paper, fiberStrength: 0.3 });
      const tape: RtMaterial = { color: v3(m.faceColor), transmit: t, thicknessMm: m.thicknessMm, roughness: Math.max(0.1, 0.6 - 0.6 * m.gloss), f0: 0.04, tooth: 0, netColor: true, paper: m.gloss > 0.3 ? undefined : paperDetailOf(crepe, m.seed) };
      materials.push(tape);
      for (const g of sheetMeshes(s)) out.push({ ...g, material: materials.length - 1 });
      continue;
    }
    const print = s.piece ? resolvePrintMode(s.piece.look.paper, m.paper) : undefined;
    const surface = (side: 'front' | 'back' | 'wall'): Omit<RtMaterial, 'color'> => {
      const p = paperPbr(m.gloss === m.paper.gloss ? m.paper : { ...m.paper, gloss: m.gloss }, side, { thicknessMm: m.thicknessMm, print });
      const coated = p.coatSigmaUm > 0;
      return {
        thicknessMm: m.thicknessMm, tooth: 0, netColor: true, metal: p.metalness,
        // (a coating's narrow highlight stands in for the wide one under it; the tracer has one lobe)
        roughness: coated ? Math.max(0.03, p.coatRoughness ** 2 + 0.25 * p.coatSigmaUm) : p.roughness ** 2,
        f0: 0.04 * (coated ? 1 : p.specular),
        transmit: side === 'wall' ? 0 : p.transmittance,
        paper: side === 'wall' ? undefined : paperDetailOf(p, m.seed),
      };
    };
    const up = m.backUp ? 'back' : 'front';
    const face = s.kind === 'card' ? (o.cardPicture ?? null) : faceTexture(s, paperPbr(m.paper, up, { print }));
    const front = materials.push({ ...surface(up), color: face ? [1, 1, 1] : v3(m.faceColor), texture: face ? tex(face) : undefined }) - 1;
    const back = materials.push({ ...surface(m.backUp ? 'front' : 'back'), color: v3(m.backColor) }) - 1;
    const wall = materials.push({ ...surface('wall'), thicknessMm: 0.1, color: v3(m.coreColor) }) - 1;
    const ms = sheetMeshes(s);
    const pic = s.kind === 'card' && face ? m.picture : null;
    out.push({ ...ms[0], uvs: pic ? ms[0].uvs!.map((u, i) => u * pic.scale[i & 1] + pic.offset[i & 1]) : ms[0].uvs, material: front }, { ...ms[1], material: back }, { ...ms[2], material: wall });
  }
  for (const s of sc.solids) {
    materials.push({ color: v3(s.color), transmit: 0, thicknessMm: 0.3, roughness: Math.max(0.05, s.roughness), f0: ((s.ior - 1) / (s.ior + 1)) ** 2, tooth: 0 });
    out.push({ positions: down(s.mesh.position), normals: down(s.mesh.normal), indices: s.mesh.index, material: materials.length - 1 });
  }

  const rigLights: RtRigLight[] = sc.lights
    .filter((l) => luminance(v3(l.color)) > 1e-5)
    .map((l) => ({ position: l.position ? v3(l.position, true) : null, direction: v3(l.direction, true), color: v3(l.color), radius: l.radius, falloff: l.falloff }));
  return { meshes: out, materials, textures, lights: [], rigLights, env: roomRadiance(sc.ambientSh), exposure: 1, view: o.view, cameraHeightMm: 0, seed: o.seed };
}
