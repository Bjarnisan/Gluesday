/** What a sheet of the 3D scene is made of, for the tracer: its three materials and the picture printed on its face. */
import { fbm2D } from '../geometry/noise';
import { resolvePrintMode } from '../render/Renderer';
import { paperPbr, type PaperPbr } from '../three/material/params';
import type { Sheet3D } from '../three/scene3d';
import { paperDetailOf } from './paper';
import type { RtMaterial, RtTexture, V3 } from './scene';

const v3 = (a: readonly number[]): V3 => [a[0], a[1], a[2]];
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

export interface SheetLook {
  front: RtMaterial;
  back: RtMaterial;
  wall: RtMaterial;
  /** Colour of the front as pixels (it replaces front.color), or null. */
  face: RtTexture | null;
}

export function sheetMaterials(s: Sheet3D, o: { cardPicture?: RtTexture | null; tape?: ReadonlyMap<string, string> }): SheetLook {
  const m = s.material;
  if (s.kind === 'tape') {
    const t = TAPE_T[o.tape?.get(s.layerId ?? '') ?? 'masking'] ?? 0.4;
    const crepe = paperPbr({ ...m.paper, fiberStrength: 0.3 });
    const tape: RtMaterial = { color: v3(m.faceColor), transmit: t, thicknessMm: m.thicknessMm, roughness: Math.max(0.1, 0.6 - 0.6 * m.gloss), f0: 0.04, tooth: 0, netColor: true, paper: m.gloss > 0.3 ? undefined : paperDetailOf(crepe, m.seed) };
    return { front: tape, back: tape, wall: tape, face: null };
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
  return {
    front: { ...surface(up), color: v3(m.faceColor) },
    back: { ...surface(m.backUp ? 'front' : 'back'), color: v3(m.backColor) },
    wall: { ...surface('wall'), thicknessMm: 0.1, color: v3(m.coreColor) },
    face,
  };
}
