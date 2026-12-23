/** What the tracer's shader is told about each paper: print, coating, glitter and foil. */
import { describe, expect, it } from 'vitest';
import { getPaperType } from '../../model/papers';
import type { PaperTypeId, PrintModeId } from '../../model/types';
import { coherentFraction, paperPbr } from '../../three/material/params';
import type { Sheet3D } from '../../three/scene3d';
import { printOf, sheetMaterials } from '../materials';

type Print = Exclude<PrintModeId, 'auto'>;

/** A flat piece of one paper with a 2 x 1 picture: one inked black texel, one bare. */
function sheet(id: PaperTypeId, printMode: Print | 'auto' = 'auto', backUp = false): Sheet3D {
  const paper = getPaperType(id);
  const face = [0.6, 0.05, 0.05];
  const data = new Uint8ClampedArray([0, 0, 0, 255, 203, 63, 63, 0]);
  return {
    kind: 'piece', layerId: 'l', materialVersion: `${id}|${printMode}`,
    piece: { look: { paper: { type: id, printMode } } },
    material: {
      paper, seed: 7, gloss: paper.gloss, thicknessMm: paper.thicknessMm, faceColor: face, backColor: face, coreColor: face, backUp,
      albedo: { width: 2, height: 1, data }, fields: null, mmPerTexel: 0.1, tornBandMm: 0,
    },
  } as unknown as Sheet3D;
}

describe('print', () => {
  it('tells the shader how the face is printed, with the numbers of the 3D paper mode', () => {
    const kinds: Partial<Record<Print, string>> = { inkjet: 'ink', photo: 'ink', photocopy: 'photocopy', halftone: 'screen', riso: 'screen', newsprint: 'screen' };
    for (const [mode, kind] of Object.entries(kinds) as [Print, string][]) {
      const look = sheetMaterials(sheet('printer', mode), {});
      const p = paperPbr(getPaperType('printer'), 'front', { print: mode });
      expect(look.front.print).toMatchObject({ kind, absorption: p.inkAbsorption, floor: p.inkFloor, dotGain: p.dotGain, sheet: [0.6, 0.05, 0.05] });
      expect(look.front.print!.cellMm).toBeCloseTo(25.4 / p.lpi);
      expect(look.back.print).toBeUndefined();
      expect(look.wall.print).toBeUndefined();
    }
  });

  it('prints with the screen the user chose, as 3D paper does (it was always 150 lines)', () => {
    for (const mode of ['halftone', 'newsprint'] as const)
      for (const quality of ['live', 'photo'] as const)
        for (const lpi of [65, 100, 150]) {
          const s = sheet('printer', mode);
          (s.piece as unknown as { look: { paper: { halftoneLpi: number } } }).look.paper.halftoneLpi = lpi;
          const three = paperPbr(getPaperType('printer'), 'front', { print: mode, lpi });
          expect(sheetMaterials(s, { quality }).front.print!.cellMm).toBeCloseTo(25.4 / three.lpi, 6);
          if (mode === 'halftone') expect(sheetMaterials(s, { quality }).front.print!.cellMm).toBeCloseTo(25.4 / lpi, 6);
        }
  });
  it('leaves unprinted, silhouette and turned-over pieces plain', () => {
    expect(sheetMaterials(sheet('construction', 'none'), {}).front.print).toBeUndefined();
    expect(sheetMaterials(sheet('cardstock', 'silhouette'), {}).front.print).toBeUndefined();
    expect(sheetMaterials(sheet('cardstock', 'inkjet', true), {}).front.print).toBeUndefined();
    expect(printOf(paperPbr(getPaperType('foil')), [1, 1, 1])).toBeUndefined();
  });

  it('keeps bare paper at its own colour in the baked picture', () => {
    const face = sheetMaterials(sheet('printer', 'inkjet'), {}).face!;
    expect(Array.from(face.data.slice(4, 7))).toEqual([203, 63, 63]);
    expect(face.data[0]).toBeGreaterThan(0); // black ink is never quite black
  });

  it('lets the print, with its ink, go on past the drawn shape when no margin fill was asked for', () => {
    const s = sheet('printer', 'inkjet'), inside = sheet('printer', 'inkjet');
    (s.piece as unknown as { look: { cut: unknown } }).look.cut = { marginFill: 'source' };
    inside.material.albedo!.data[7] = 255;
    const at = (q: Sheet3D) => Array.from(sheetMaterials(q, {}).face!.data.slice(4, 7));
    expect(at(s)).toEqual(at(inside));
  });

  it('draws the torn band where the second line says, in the view as in the photo', () => {
    // G = distance to the end of the skin - 24 (build/rasterize.ts): the first texel is bare core, the second is printed
    for (const quality of ['live', 'photo'] as const) {
      const s = sheet('printer', 'inkjet');
      Object.assign(s.material, { tornBandMm: 1, coreColor: [0.9, 0.9, 0.9], fields: { width: 2, height: 1, data: new Float32Array([20, -34, 0, 0, 20, -14, 0, 0]) } });
      const d = sheetMaterials(s, { quality }).face!.data;
      expect(d[1]).toBeGreaterThan(200);
      expect(d[5]).toBe(63);
    }
  });
});

describe('a sheet dyed in its own colour', () => {
  /** An unprinted piece cut from paper of this colour (its colour sits in its picture alone). */
  const cut = (rgb: number[], mode: Print = 'none', id: PaperTypeId = 'cardstock', seed = 7) => {
    const s = sheet(id, mode);
    s.piece!.albedo = s.material.albedo = { width: 1, height: 1, data: new Uint8ClampedArray([...rgb, 255]) } as never;
    s.material.seed = seed;
    return s;
  };
  const BLUE = [40, 80, 150], WHITE = [252, 252, 252];
  const paper = (s: Sheet3D) => sheetMaterials(s, { quality: 'photo' }).front.paper!;
  it('has stronger clouds and pale specks, white has neither (papers.ts gainOf, specksOf)', () => {
    expect(paper(cut(BLUE)).form.mottleCv).toBeGreaterThan(1.5 * paper(cut(WHITE)).form.mottleCv);
    expect(paper(cut(BLUE)).specks).toBeGreaterThan(0);
    expect(paper(cut(WHITE)).specks).toBe(0);
  });
  it('differs a little in shade from the next piece; a white or printed one does not', () => {
    const shade = (rgb: number[], mode: Print, seed: number) => sheetMaterials(cut(rgb, mode, 'cardstock', seed), { quality: 'photo' }).face!.data[2];
    const blues = [1, 2, 3, 4, 5, 6].map((k) => shade(BLUE, 'none', k));
    expect(new Set(blues).size).toBeGreaterThan(2);
    for (const b of blues) expect(Math.abs(b - BLUE[2])).toBeLessThan(5);
    expect(shade(WHITE, 'none', 1)).toBe(shade(WHITE, 'none', 2));
    expect(shade(BLUE, 'inkjet', 1)).toBe(shade(BLUE, 'inkjet', 2));
  });
});

describe('coating, glitter and foil', () => {
  it('gives coated paper a second lobe and leaves its sheen out of the colour only where 3D paper does', () => {
    for (const id of ['glossy-photo', 'magazine', 'wrapping', 'matte-photo', 'vellum'] as PaperTypeId[]) {
      const m = sheetMaterials(sheet(id), {}).front;
      const p = paperPbr(getPaperType(id));
      expect(m.coat!.sigmaUm).toBe(p.coatSigmaUm);
      expect(m.coat!.alpha).toBeCloseTo(p.coatRoughness ** 2);
      expect(m.roughness).toBeCloseTo(p.roughness ** 2);
      expect(m.netColor).toBe(p.coatSigmaUm >= 0.3);
    }
    expect(sheetMaterials(sheet('cardstock'), {}).front.coat).toBeUndefined();
    // a mirror straight down on a photo, next to none on a magazine page (the shader has the same law)
    expect(coherentFraction(0.03, 1)).toBeGreaterThan(0.5);
    expect(coherentFraction(0.18, 1)).toBeLessThan(0.001);
  });

  it('gives glitter card flakes and foil a mirror with some diffuse light left', () => {
    const g = sheetMaterials(sheet('glitter'), {});
    expect(g.front.flakeMm).toBeGreaterThan(0);
    expect(g.back.flakeMm).toBeFalsy();
    const f = sheetMaterials(sheet('foil'), {}).front;
    expect(f.metal).toBeGreaterThan(0.3);
    expect(f.metal).toBeLessThan(1);
    expect(f.paper!.crumple.slope).toBeGreaterThan(paperPbr(getPaperType('foil')).crumpleSlope);
  });
});
