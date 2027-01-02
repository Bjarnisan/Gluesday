/**
 * Neutral scene for the ray tracers (the WebGPU one here; Mitsuba and Cycles through export.ts).
 *
 * UNITS mm. AXES of the card canvas: x right, y down, z up out of the card (left-handed; the tracer never relies on
 * triangle winding: a face knows which way is out from its vertex normals).
 * COLOURS linear rgb.
 *
 * A sheet is a closed thin solid: a front face, a back face `thicknessMm` below it, and a wall round the cut edge.
 * Light that enters one face and is not reflected or absorbed leaves the OTHER face diffusely (RtMaterial.transmit),
 * which the tracer does by moving the ray through the sheet: the inside of the sheet is never traced.
 */
import type { Flecks } from '../model/measuredPaper';
import type { Mark } from './matter/nature';
import type { Nature, White } from '../model/pulp';
import type { PaperTypeId } from '../model/types';
import type { Sky } from './photo/light';
import type { Age } from './matter/age';
import type { Smoothed } from './smoothed';
import type { MatterId } from './matter/table';

export type V3 = [number, number, number];

export interface RtTexture {
  width: number;
  height: number;
  /** sRGB-encoded RGBA8; alpha counts only on a film (colour multiplied by it). */
  data: Uint8Array | Uint8ClampedArray;
}

export interface RtMaterial {
  /** Reflectance on a thick pile of the same sheet (what the app calls the paper's colour). Multiplies the texture. */
  color: V3;
  /** Index in RtScene.textures. */
  texture?: number;
  /** Diffuse transmittance of the unprinted sheet, 0 = opaque (card stock, table, edge walls). */
  transmit: number;
  /** Way through the sheet along the normal, mm. Must be the real distance between the two faces. */
  thicknessMm: number;
  /** GGX alpha of the surface sheen. Uncoated paper is about 0.5. */
  roughness: number;
  /** Reflectance at normal incidence, 0.04 for paper and ink; 0 switches the sheen off. */
  f0: number;
  /** RMS slope of the paper tooth (0 = smooth). */
  tooth: number;
  /** 0..1: the sheen takes the colour of the material (foil). */
  metal?: number;
  /** Photo: foil that mirrors the room (matter/mirror.ts). 2: under clear tape too. */
  mirrors?: 1 | 2 | 3;
  /** Photo: 0..1, the surface sheen of dark paper (materials.ts darkSheen). */
  sheen?: number;
  /** The colour is what a flat sheet LOOKS like, sheen included (as the app's colours are): the tracer takes the sheen out. */
  netColor?: boolean;
  paper?: RtPaper;
  /** Dark under a shining varnish: the noise filter takes care that its shine stays without colour (shaders.ts denoiseWgsl). */
  varnish?: boolean;
  /** What it is made of, for photo quality (matter/table.ts). None: only its surface is known. */
  matter?: MatterId;
  /** Felt: the face of a sheet that is bent, away from its outline. Where it is steep it is no cut side (matter/pile.ts). */
  bentFace?: true;
  /** An old sheet (matter/age.ts). */
  age?: Age;
  /** Crumpled once and smoothed out again (smoothed.ts). */
  smoothed?: Smoothed;
  /** Where the sheet was bent too far (matter/crease.ts, photo): its picture, which part of that the uv covers (u0, du, v0, dv), the colour under the skin. */
  creases?: { texture: number; uv?: [number, number, number, number]; core: V3 };
  /** Tape: the direction of the strip on the card, radians. */
  grain?: number;
  /** The texture is a painted film: where it is clear a ray goes on, and what the paint lets through it dims by 1 - alpha. */
  film?: {
    /** The part of the uv the texture covers (x, y, width, height); outside it the film is clear. */
    crop: [number, number, number, number];
    /** False: rays towards a lamp pass as if it were not there. */
    shadow: boolean;
    /** What a loose stuff (wool) lets through on top of its holes, 0..1. */
    loose?: number;
    /** The side that is never looked at: it only dims the light that goes up through the film. */
    under?: boolean;
  };
  /** How the surface is bent and how much it mirrors, point by point, where the eye looks (skin.ts). */
  skin?: {
    texture: number;
    /** 'own': the relief shades too (ink). 'painted': its shading is in the colour already. 'whole': the picture's normal takes the place of the mesh's, but on
     *  steep walls; 'soft': there too. */
    relief: 'own' | 'painted' | 'tape' | 'whole' | 'soft';
    /** Share of the light that comes straight from above whatever way the surface faces: it goes round inside (wool, clear glue). */
    round?: number;
    /** This share of its colour is mirrored on top (the aluminium in duct tape). */
    metal?: number;
  };
  /** Writing that catches on the bumps of its sheet (matter/grip.ts, photo): the material of that sheet's face, the tool, and how rough the sheet is to it. */
  grip?: { on: number; tool: 'crayon' | 'pencil' | 'felt' | 'rub'; rough: number };
  /** Ink whose pen pressed its sheet: its skin is the slope of the groove (skin.ts pressedTexel). */
  dent?: true;
  print?: RtPrint;
  coat?: RtCoat;
  /** Size of the glitter flakes, mm; 0 or none = no glitter. */
  flakeMm?: number;
  /** Below 1: see-through stuff (glue with a body). `color` shows by this share, the rest is what lies below; light is not bent. */
  opacity?: number;
  /** See-through stuff that is clearer where it is thin. The mesh's uv is then (thickness mm, distance to its outline mm). */
  body?: {
    /** Absorbed per mm, in and out. */
    absorb: V3;
    /** Share of `color` that shows: of the thinnest film, and what a thick bead adds. */
    veil: [number, number];
    /** How much a steep flank darkens what is seen through it. */
    flank: number;
    /** The card below looks this much deeper. */
    wet: number;
    /** Broad soft reflection beside the sharp one. */
    soft: number;
    /** Pale line in a steep edge. */
    rim: number;
  };
  /** Flakes strewn in clear gel (three/render/markLook.ts GLITTER_GLUE). The mesh's uv is then (distance to its outline mm, density of the flakes). */
  gel?: {
    /** Canvas point the flakes hang on. */
    origin: [number, number];
    seed: number;
    /** Still wet: in milk, nothing shows through. */
    wet: boolean;
    /** A clear gel (GlueLayer.laid.gel): dark shows between the flakes. */
    clear?: boolean;
    /** Gel 2: fewer flakes, in clusters. */
    sparse?: boolean;
  };
  /** A dome is shaded with this many times its slope. */
  dome?: number;
  /** The colour on the other side of a see-through sheet, at the same uv: light that crosses it is dimmed by the darker of the two. */
  behind?: { color: V3; texture?: number; /** Where in that picture, from this side's uv: u0, its step, v0, its step (absent: the same place). */ uv?: [number, number, number, number] };
  /** Photo: it is on a page that does not lie flat. World to the page as it lies, three rows of four (shape/standing.ts leafAt). */
  leaf?: readonly number[];
}

/** How the picture on the face is printed; the picture itself already holds the continuous tone on the sheet. */
export interface RtPrint {
  kind: 'ink' | 'photocopy' | 'screen';
  absorption: number;
  /** Lightest reflectance of full black ink, relative to the paper. */
  floor: number;
  /** Cell of the halftone screen, mm. */
  cellMm: number;
  dotGain: number;
  /** Colour of the unprinted sheet. */
  sheet: V3;
  /** A risograph: spot colours, not the four of a press. */
  riso?: boolean;
  /** Width and height of the picture in mm, and where the piece starts in the noise of its print (as in Standard). For a photo. */
  place?: readonly [number, number, number, number];
}

/** The mirror-like second lobe of coated paper. */
export interface RtCoat {
  sigmaUm: number;
  /** GGX alpha of the coating. */
  alpha: number;
  peelSlope: number;
  peelTileMm: number;
  /** RMS slope of the gentle waves of a photo print (0 = flat): they give what it mirrors a broad, soft shape. */
  waveSlope?: number;
  /** A finger mark in the coat, seen only in what it mirrors: 0 or absent = none, 1 = plain. Only for a print (waveSlope > 0). */
  smudge?: number;
}

export interface RtMesh {
  positions: Float32Array;
  /** Unit vertex normals, pointing out of the solid. */
  normals: Float32Array;
  uvs?: Float32Array;
  indices: Uint32Array;
  material: number;
  /** The sheet it is of ('card' for the card itself): for the photo's mask (photo/redraw/) and for holes (shape/poked.ts). */
  layerId?: string;
  /** Of a body that is no sheet (yarn, a button, glue): the layer it is of, for where it lies on a folded card (shape/standing.ts bend). */
  body?: string;
  /** The cut or torn side of a sheet, no face of it. */
  part?: 'side';
  /** (holes in 3D paper, shape/poked.ts) Of its first points: which of the sheet's own they are. Absent: they are those themselves. */
  was?: Uint32Array;
  /** (the same) The side of a hole: so many points all round, a row under the other. */
  round?: number;
  /** (the same) Of each point, how the light falls on it there: 1 as on the flat sheet. */
  lit?: Float32Array;
  /** (the same) The same paper in few triangles, for its shadow. */
  few?: Uint32Array;
}

/** One-sided rectangular lamp facing `dir`. */
export interface RtLight {
  center: V3;
  /** Half extents (mm vectors, perpendicular). */
  u: V3;
  v: V3;
  /** Unit vector the lamp faces. */
  dir: V3;
  radiance: V3;
  /** Photo quality: how the rectangle glows (photo/light.ts SHAPE). */
  shape?: number;
  /** The camera's own flash (photo/device.ts). */
  flash?: boolean;
}

/** A lamp of the card's light rig (three/scene3d AreaLight3D, in canvas axes): the app's own even falloff, soft by its size. */
export interface RtRigLight {
  position: V3 | null;
  direction: V3;
  /** What a white flat sheet at the card centre shows from this lamp alone. */
  color: V3;
  radius: number;
  falloff: { d2a2: number; a2: number; tau: number } | null;
}

/** What mirrors see (room.ts): the upper hemisphere, hemi-octahedral, linear rgb in output units, 4 floats a texel. */
export interface RtRoom {
  size: number;
  data: Float32Array<ArrayBuffer>;
  /** Where the standard renderer's camera is (card mm): the straight-down picture mirrors the room as seen from there. */
  eye: [number, number, number];
}

export interface RtEnv {
  /** Radiance straight up and at the horizon; blended with the sine of the height. */
  zenith: V3;
  horizon: V3;
  /** Extra radiance towards the bright side of the room, times max(0, dot). */
  side?: { dir: V3; radiance: V3 };
  /** Instead of all that: RADIANCE as 9 x rgb in the folded polynomial basis of render/contracts.ts EnvAmbient (canvas axes). */
  sh?: Float32Array;
}

/**
 * Fine structure of a real paper (three/material/params.ts), seen only where the eye looks: relief for the sheen and, softer,
 * for the diffuse light; uneven colour; fibres and flecks. Lengths mm, slopes RMS.
 */
export interface RtPaper {
  fibre: { tileMm: number; slope: number; diffuse: number; cv: number };
  tooth: { tileMm: number; slope: number; diffuse: number };
  form: { tileMm: number; mottleCv: number; blotchCv: number; glossMottle: number };
  lightFibres: number;
  darkFlecks: number;
  /** Undyed specks of a deep coloured sheet (three/material/params.ts). */
  specks?: number;
  fleckTint: V3;
  /** Foil whose creases go with the piece (three/scene3d/build.ts lainAs); it has no flecks, and this lies in their place. */
  lain?: V3;
  /** A paper with a structure of its own (three/material/paperTiles.ts: washi's strands, crepe's ridges, flecks): its id. Its relief is then `tooth`. */
  own?: PaperTypeId;
  /** And what keeps such a sheet at its own colour, whatever the strands and flecks add (paperTiles.ts tileTone). */
  ownTone?: number;
  /** Which way its strands and ridges run on the table, radians. */
  grain?: number;
  /** Darkening of the valleys. */
  cavity?: number;
  crumple: { tileMm: number; slope: number };
  /** Offset of the pattern, 0..1. */
  seed: number;
  /** Photo quality: what this sheet is like, and what happened to it (matter/nature.ts). */
  nature?: Nature;
  /** Measured coloured paper (model/measuredPaper.ts): the flecks on it. */
  flecks?: Flecks;
  /** White paper: its own white (model/pulp.ts), and how much glue below shows through it (0..1). */
  white?: White & { dabs: number };
  marks?: Mark[];
}

/** Perspective camera: the ray through picture point (a, b), both -1..1 from the top left, is forward + a * right + b * down. */
export interface RtCamera {
  eye: V3;
  forward: V3;
  right: V3;
  down: V3;
  /** Photo quality: radius of the lens opening, mm, and the plane that is sharp (a point of it and its normal). */
  lens?: { radius: number; at: V3; normal: V3 };
}

export interface RtScene {
  meshes: RtMesh[];
  materials: RtMaterial[];
  textures: RtTexture[];
  lights: RtLight[];
  rigLights?: RtRigLight[];
  env: RtEnv;
  /** Sharp reflections see this instead of `env`; diffuse light and matte paper do not. */
  room?: RtRoom;
  /** Photo quality: the room as a light source, instead of `env` and `room` (photo/light.ts). */
  sky?: Sky;
  /** Photo quality: the hand of whoever takes it, for its shade on the finished light (photo/person/cast.ts). */
  shade?: Float32Array;
  /** Fixed output gain; without it a flat white sheet in the middle of the view shows as white. */
  exposure?: number;
  /** What the straight-down picture shows, mm. */
  view: { x: number; y: number; width: number; height: number };
  /** Camera height above z = 0, mm; 0 = parallel rays (no perspective), like the standard renderer. */
  cameraHeightMm: number;
  /** A tilted look instead of the straight-down view. */
  camera?: RtCamera;
  seed: number;
}

export interface FlatScene {
  /** 9 floats per triangle: v0, v1, v2. */
  verts: Float32Array;
  normals: Float32Array;
  /** 6 floats per triangle. */
  uvs: Float32Array;
  material: Uint32Array;
  count: number;
}

/** Unindexed triangle soup of all meshes. */
export function flatten(scene: RtScene): FlatScene {
  let count = 0;
  for (const m of scene.meshes) count += m.indices.length / 3;
  const out: FlatScene = { verts: new Float32Array(count * 9), normals: new Float32Array(count * 9), uvs: new Float32Array(count * 6), material: new Uint32Array(count), count };
  let t = 0;
  for (const m of scene.meshes) {
    for (let i = 0; i < m.indices.length; i += 3, t++) {
      out.material[t] = m.material;
      for (let k = 0; k < 3; k++) {
        const s = m.indices[i + k];
        for (let c = 0; c < 3; c++) {
          out.verts[t * 9 + k * 3 + c] = m.positions[s * 3 + c];
          out.normals[t * 9 + k * 3 + c] = m.normals[s * 3 + c];
        }
        if (m.uvs) {
          out.uvs[t * 6 + k * 2] = m.uvs[s * 2];
          out.uvs[t * 6 + k * 2 + 1] = m.uvs[s * 2 + 1];
        }
      }
    }
  }
  return out;
}

export const luminance = (c: V3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function envRadiance(env: RtEnv, d: V3): V3 {
  if (env.sh) { // (the same nine terms as envL in shaders.ts)
    const [x, y, z] = d, b = [1, y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y], sh = env.sh;
    return [0, 1, 2].map((c) => Math.max(0, b.reduce((s, v, i) => s + v * sh[3 * i + c], 0))) as V3;
  }
  const t = Math.max(0, d[2]);
  const s = env.side ? Math.max(0, d[0] * env.side.dir[0] + d[1] * env.side.dir[1] + d[2] * env.side.dir[2]) : 0;
  return [0, 1, 2].map((i) => env.horizon[i] + (env.zenith[i] - env.horizon[i]) * t + (env.side ? env.side.radiance[i] * s : 0)) as V3;
}

/**
 * Irradiance / pi of an unshadowed flat sheet at `p` facing up: the value that must show as "exactly the paper's own
 * colour". The tracer divides by its luminance (same convention as render/light.ts).
 */
export function flatWhite(scene: Pick<RtScene, 'lights' | 'env'>, p: V3): V3 {
  const e: V3 = [0, 0, 0];
  const N = 24;
  for (const l of scene.lights) {
    const area = 4 * Math.hypot(...l.u) * Math.hypot(...l.v);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const a = ((i + 0.5) / N) * 2 - 1, b = ((j + 0.5) / N) * 2 - 1;
      const d = [0, 1, 2].map((k) => l.center[k] + l.u[k] * a + l.v[k] * b - p[k]) as V3;
      const r2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
      const r = Math.sqrt(r2);
      const g = (Math.max(0, d[2] / r) * Math.max(0, -(d[0] * l.dir[0] + d[1] * l.dir[1] + d[2] * l.dir[2]) / r)) / r2;
      for (let k = 0; k < 3; k++) e[k] += (l.radiance[k] * g * area) / (N * N);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < N * 2; j++) {
    const s2 = (i + 0.5) / N; // cosine-distributed: every sample weighs pi / count
    const ph = ((j + 0.5) / (N * 2)) * Math.PI * 2;
    const L = envRadiance(scene.env, [Math.sqrt(s2) * Math.cos(ph), Math.sqrt(s2) * Math.sin(ph), Math.sqrt(1 - s2)]);
    for (let k = 0; k < 3; k++) e[k] += (L[k] * Math.PI) / (N * N * 2);
  }
  return e.map((x) => x / Math.PI) as V3;
}
