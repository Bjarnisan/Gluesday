/** scene3d sheet -> its three paper materials, with the textures they need. Not for kind 'tape'. */
import { Color, DataTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, RGBAFormat, SRGBColorSpace, Texture, UnsignedByteType } from 'three';
import { resolvePrintMode } from '../../render/Renderer';
import type { Sheet3D, SheetMaterial } from '../scene3d/types';
import { meanColor as pieceColour } from '../../build/pieceColour';
import type { SheetNature } from '../../sheet/nature';
import { createPaperMaterials, patternAsk, type PaperMaterialOptions, type PaperMaterials } from './index';
import type { PatternAsk } from './textures';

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
 * Mean colour (linear) of an unprinted piece whose raster IS its paper (letters, shapes), or null. Dyed paper has that colour inside and
 * on its back too.
 */
export function meanColor(a: NonNullable<SheetMaterial['albedo']>): Color | null {
  const d = a.data;
  const step = 4 * Math.max(1, Math.floor(Math.sqrt((a.width * a.height) / 4096)) | 1);
  const lin = (v: number) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = 0; y < a.height; y += step / 4)
    for (let x = 0; x < a.width; x += step / 4) {
      const i = 4 * (y * a.width + x);
      if (d[i + 3] < 250) continue;
      r += lin(d[i]);
      g += lin(d[i + 1]);
      b += lin(d[i + 2]);
      n++;
    }
  return n ? new Color(r / n, g / n, b / n) : null;
}

type SheetOptions = { envDiffuse?: boolean; wrinkle?: number; aging?: number; lpi?: number; texture?: number; natureOf?: (paper: string, colour: readonly [number, number, number]) => SheetNature | undefined };
const linear = (c: readonly number[]) => new Color(c[0], c[1], c[2]);
/** All but its textures. */
function optionsOf(s: Sheet3D, o: SheetOptions): PaperMaterialOptions {
  const m = s.material;
  // (the card has no piece: a picture on it is printed the way its paper prints)
  // (a creased card of one colour carries its picture for the broken fibres: that is the paper's own colour, no ink on it)
  const print = s.piece ? resolvePrintMode(s.piece.look.paper, m.paper) : m.marked ? 'none' : undefined;
  const look = s.piece?.look.paper;
  const own1 = m.paper.dyedThrough && m.albedo && print === 'none' ? meanColor(m.albedo) : null;
  const own2 = m.albedo && print === 'none' ? (own1 ?? meanColor(m.albedo)) : null;
  // (the sheet it was cut from: the same colour as the photo and Standard ask for, or it would be another sheet there)
  const sheet = !s.piece || print === 'silhouette' ? m.faceColor : print === 'none' && m.albedo ? pieceColour(s.piece) : print === 'none' ? m.faceColor : m.coreColor;
  return {
    paper: m.gloss === m.paper.gloss ? m.paper : { ...m.paper, gloss: m.gloss },
    seed: m.seed,
    ...(look?.evenSheen ? { stuck: true } : {}),
    clouds: m.clouds,
    texture: o.texture,
    sheetColor: linear(m.faceColor),
    coreColor: own1 ?? linear(m.coreColor),
    backColor: own1 ?? linear(m.backColor),
    dyed: m.paper.dyedThrough || m.ownColour,
    print,
    lpi: o.lpi ?? (look?.halftoneLpi || undefined),
    // (folds are a sheet of their own: not the facets as well)
    wrinkle: m.folds ? 0 : (o.wrinkle ?? look?.wrinkle),
    folds: m.folds,
    aging: o.aging ?? look?.aging,
    thicknessMm: m.thicknessMm,
    tornBandMm: m.tornBandMm,
    lip: m.lip,
    trace: m.trace,
    burned: m.burned,
    envDiffuse: o.envDiffuse,
    whole: s.kind === 'card',
    charred: !!m.charred,
    nature: s.kind === 'tape' ? undefined : o.natureOf?.(m.paper.id, [sheet[0], sheet[1], sheet[2]]),
  };
}
/** What paperMaterialsForSheet() will ask for that takes long to make (patternsSoon.ts). */
export const patternOfSheet = (s: Sheet3D, o: SheetOptions = {}): PatternAsk => patternAsk(optionsOf(s, o));

/**
 * front / back / wall belong to the mesh groups in that order. A flap (backUp) shows the back of its paper on the front group.
 * `envDiffuse` as in PaperMaterialOptions. `wrinkle` and `aging` come from the piece; pass them for the card. dispose() frees the textures made here too.
 */
export function paperMaterialsForSheet(s: Sheet3D, o: SheetOptions = {}): PaperMaterials {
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
  // (the exact distance to the cut is only wanted by what happens along it; other pieces send their creases, if any, in a quarter of the bytes)
  const raw = !!m.fields && (!!m.lip || !!m.trace || m.tornBandMm > 0);
  const crease = m.fields && !raw ? creaseBytes(m.fields) : null;
  let fields: Texture | null = null;
  if (raw && m.fields) {
    fields = mipped(new DataTexture(m.fields.data as Float32Array<ArrayBuffer>, m.fields.width, m.fields.height, RGBAFormat, FloatType), false);
    // (half floats on the card: those can be filtered everywhere)
    fields.internalFormat = 'RGBA16F';
    own.push(fields);
  } else if (crease && m.fields) {
    fields = mipped(new DataTexture(crease, m.fields.width, m.fields.height, RedFormat, UnsignedByteType), false);
    fields.unpackAlignment = 1;
    own.push(fields);
  }
  const mats = createPaperMaterials({ ...optionsOf(s, o), albedo, fields, rawMm: raw ? m.mmPerTexel : undefined });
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
