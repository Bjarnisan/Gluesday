/** scene3d sheet -> its three paper materials, with the textures they need. Not for kind 'tape'. */
import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, RGBAFormat, SRGBColorSpace, Texture, UnsignedByteType } from 'three';
import { resolvePrintMode } from '../../render/Renderer';
import type { Sheet3D, SheetMaterial } from '../scene3d/types';
import { createPaperMaterials, type PaperMaterials } from './index';

function mipped<T extends Texture>(t: T, srgb: boolean): T {
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

/** Crease / slit darkness (fields.B) as one byte per texel; null when the piece has none. */
export function creaseBytes(f: NonNullable<SheetMaterial['fields']>): Uint8Array<ArrayBuffer> | null {
  const n = f.width * f.height;
  let out: Uint8Array<ArrayBuffer> | null = null;
  for (let i = 0; i < n; i++) {
    const v = f.data[i * 4 + 2];
    if (v > 0.004) (out ??= new Uint8Array(n))[i] = Math.min(255, Math.round(v * 255));
  }
  return out;
}

/**
 * front / back / wall belong to the mesh groups in that order. A flap (backUp) shows the back of its paper on the front group.
 * `envDiffuse` as in PaperMaterialOptions. dispose() frees the textures made here too.
 */
export function paperMaterialsForSheet(s: Sheet3D, o: { envDiffuse?: boolean } = {}): PaperMaterials {
  const m = s.material;
  const own: Texture[] = [];
  let albedo: Texture | null = null;
  if (m.albedo) {
    const a = m.albedo;
    albedo = mipped(new DataTexture(new Uint8Array(a.data.buffer as ArrayBuffer, a.data.byteOffset, a.data.byteLength), a.width, a.height, RGBAFormat, UnsignedByteType), true);
  } else if (m.picture) {
    albedo = mipped(new Texture(m.picture.image as unknown as HTMLImageElement), true);
    albedo.offset.set(...m.picture.offset);
    albedo.repeat.set(...m.picture.scale);
  }
  if (albedo) own.push(albedo);
  const crease = m.fields ? creaseBytes(m.fields) : null;
  let fields: Texture | null = null;
  if (crease && m.fields) {
    fields = mipped(new DataTexture(crease, m.fields.width, m.fields.height, RedFormat, UnsignedByteType), false);
    fields.unpackAlignment = 1;
    own.push(fields);
  }
  const linear = (c: readonly number[]) => new Color(c[0], c[1], c[2]);
  // (the card has no piece: a picture on it is printed the way its paper prints)
  const print = s.piece ? resolvePrintMode(s.piece.look.paper, m.paper) : undefined;
  const mats = createPaperMaterials({
    paper: m.gloss === m.paper.gloss ? m.paper : { ...m.paper, gloss: m.gloss },
    seed: m.seed,
    sheetColor: linear(m.faceColor),
    coreColor: linear(m.coreColor),
    backColor: linear(m.backColor),
    albedo,
    print,
    fields,
    thicknessMm: m.thicknessMm,
    tornBandMm: m.tornBandMm,
    envDiffuse: o.envDiffuse,
  });
  const free = mats.dispose;
  return {
    ...mats,
    front: m.backUp ? mats.back : mats.front,
    back: m.backUp ? mats.front : mats.back,
    dispose() {
      free();
      for (const t of own) t.dispose();
    },
  };
}
