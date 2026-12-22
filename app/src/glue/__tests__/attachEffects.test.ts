import { describe, expect, it } from 'vitest';
import { adhesiveAgeTint, bigSheetBow, glossySlideSmear, tornEdgeCurl, foamPadShow, glitterGlueCurl, glueCockleFactor, hotGlueFoilWarp, hotGlueShow, inkFeatherShow, pressBubbleShow, wetSkillMult } from '../glueMap';
import { PAPER_TYPES, TRANSMIT_MIN_T, getPaperType, sheetTransmittance } from '../../model/papers';
import type { PieceLook } from '../../model/types';

const look = (type: string, skill: number): PieceLook =>
  ({ glue: { type, amount: 0.5, mess: 0.2, lift: 0 }, cut: { skill } }) as unknown as PieceLook;

describe('how the way a piece is stuck down changes the piece', () => {
  it('a clumsy hand wets the paper more: Daycare > Weekend crafter > God-like, Weekend unchanged', () => {
    expect(wetSkillMult(0.5)).toBe(1);
    expect(wetSkillMult(0)).toBeGreaterThan(wetSkillMult(0.5));
    expect(wetSkillMult(1)).toBeLessThan(wetSkillMult(0.5));
    const p = getPaperType('printer');
    expect(glueCockleFactor(look('pva', 0), p)).toBeGreaterThan(glueCockleFactor(look('pva', 1), p));
  });
  it('dry adhesives never wet the paper, whatever the skill', () => {
    const p = getPaperType('printer');
    for (const t of ['hot-glue', 'foam-pads', 'tape-corners']) expect(glueCockleFactor(look(t, 0), p)).toBe(0);
  });
  it('thin paper wets more than card', () => {
    expect(glueCockleFactor(look('pva', 0.5), getPaperType('newspaper'))).toBeGreaterThan(glueCockleFactor(look('pva', 0.5), getPaperType('cardstock')));
  });
  it('foam pads never show through opaque paper, fresh or aged, at any skill', () => {
    const opaque = PAPER_TYPES.filter((p) => sheetTransmittance(p) < TRANSMIT_MIN_T);
    for (const id of ['cardstock', 'construction', 'printer', 'magazine', 'wrapping', 'kraft', 'glossy-photo', 'matte-photo']) expect(opaque.map((p) => p.id)).toContain(id);
    for (const p of opaque) for (const skill of [0, 0.25, 0.5, 0.75, 1]) {
      const l = { ...look('foam-pads', skill), paper: { aging: 1 } } as unknown as PieceLook;
      expect(foamPadShow(l, p), p.id).toBe(0);
      expect(adhesiveAgeTint(l, p), p.id).toBe(0);
    }
    // a sheet made much thinner than its paper type is see-through, and one made thicker is not
    const thick = (mm: number): PieceLook => ({ ...look('foam-pads', 0.5), paper: { thicknessMm: mm } }) as unknown as PieceLook;
    expect(foamPadShow(thick(0.05), getPaperType('printer'))).toBeGreaterThan(0);
    expect(foamPadShow(thick(0.3), getPaperType('newspaper'))).toBe(0);
  });
  it('foam pads show through thin or translucent paper, not through opaque card or with other glues', () => {
    expect(foamPadShow(look('foam-pads', 0.5), getPaperType('cardstock'))).toBe(0);
    expect(foamPadShow(look('foam-pads', 0.5), getPaperType('newspaper'))).toBeGreaterThan(foamPadShow(look('foam-pads', 0.5), getPaperType('printer')));
    expect(foamPadShow(look('foam-pads', 0.5), getPaperType('tissue'))).toBeGreaterThan(0.2);
    expect(foamPadShow(look('glue-stick', 0.5), getPaperType('tissue'))).toBe(0);
    for (const id of ['cardstock', 'tissue', 'vellum', 'magazine'] as const) expect(foamPadShow(look('foam-pads', 0.5), getPaperType(id))).toBeLessThanOrEqual(0.4);
  });
  it('press bubbles: only really wet glue, few, rarer at Weekend crafter, none from Master up', () => {
    for (const t of ['hot-glue', 'foam-pads', 'tape-corners', 'spray', 'rubber-cement', 'glue-stick']) expect(pressBubbleShow(look(t, 0))).toBe(0);
    for (const s of [0.75, 0.9, 1]) expect(pressBubbleShow(look('pva', s))).toBe(0);
    const day = pressBubbleShow(look('pva', 0));
    const weekend = pressBubbleShow(look('pva', 0.5));
    expect(day).toBeLessThanOrEqual(0.3);
    expect(weekend).toBeGreaterThan(0);
    expect(weekend).toBeLessThan(day * 0.4);
  });
  it('ink feathers only with wet glue on thin absorbent paper, small and capped', () => {
    const n = getPaperType('newspaper');
    expect(inkFeatherShow(look('pva', 0.5), n)).toBeGreaterThan(0);
    expect(inkFeatherShow(look('pva', 0), n)).toBeLessThanOrEqual(0.35);
    expect(inkFeatherShow(look('pva', 0), n)).toBeGreaterThan(inkFeatherShow(look('pva', 1), n));
    for (const t of ['hot-glue', 'foam-pads', 'tape-corners', 'glue-stick']) expect(inkFeatherShow(look(t, 0.5), n)).toBe(0);
    for (const id of ['cardstock', 'tissue', 'vellum', 'printer'] as const) expect(inkFeatherShow(look('pva', 0.5), getPaperType(id))).toBe(0);
  });
  it('adhesives yellow with age: rubber cement most, foam and tape medium, others never, nothing at aging 0', () => {
    const aged = (type: string, aging: number): PieceLook =>
      ({ glue: { type, amount: 0.5, mess: 0.2, lift: 0 }, cut: { skill: 0.5 }, paper: { aging } }) as unknown as PieceLook;
    for (const t of ['rubber-cement', 'foam-pads', 'tape-corners', 'pva']) expect(adhesiveAgeTint(aged(t, 0), getPaperType('newspaper'))).toBe(0);
    expect(adhesiveAgeTint(aged('rubber-cement', 1), getPaperType('newspaper'))).toBeGreaterThan(adhesiveAgeTint(aged('foam-pads', 1), getPaperType('newspaper')));
    expect(adhesiveAgeTint(aged('foam-pads', 1), getPaperType('newspaper'))).toBeGreaterThan(0);
    expect(adhesiveAgeTint(aged('tape-corners', 1), getPaperType('newspaper'))).toBeGreaterThan(0);
    expect(adhesiveAgeTint(aged('rubber-cement', 0.5), getPaperType('newspaper'))).toBeLessThan(adhesiveAgeTint(aged('rubber-cement', 1), getPaperType('newspaper')));
    for (const t of ['glue-stick', 'pva', 'hot-glue']) expect(adhesiveAgeTint(aged(t, 1), getPaperType('newspaper'))).toBe(0);
    expect(adhesiveAgeTint(aged('rubber-cement', 5), getPaperType('newspaper'))).toBeLessThanOrEqual(0.75); // cap raised 0.5 -> 0.75 on 21 Dec (look check: yellowing was invisible)
  });
  it('hot glue warps metallic foil only, thin foil more than stiff, capped', () => {
    const foil = getPaperType('foil');
    expect(hotGlueFoilWarp(look('hot-glue', 0.5), foil)).toBeGreaterThan(0);
    expect(hotGlueFoilWarp(look('hot-glue', 0.5), foil)).toBeLessThanOrEqual(1);
    expect(hotGlueFoilWarp(look('hot-glue', 0.5), getPaperType('printer'))).toBe(0);
    expect(hotGlueFoilWarp(look('pva', 0.5), foil)).toBe(0);
    expect(hotGlueFoilWarp(look('hot-glue', 0.5), foil)).toBeGreaterThan(hotGlueFoilWarp(look('hot-glue', 0.5), { ...foil, stiffness: 1 }));
  });
  it('glitter glue curls thin paper: more with more glue, less with stiff paper or a better hand, none from other glues', () => {
    const n = getPaperType('printer');
    const at = (amount: number, skill = 0.5, p = n): number =>
      glitterGlueCurl({ glue: { type: 'glitter-glue', amount, mess: 0.2, lift: 0 }, cut: { skill } } as unknown as PieceLook, p);
    expect(at(1)).toBeGreaterThan(at(0.4));
    expect(at(1)).toBeLessThanOrEqual(0.6);
    expect(at(1)).toBeGreaterThan(at(1, 0.5, getPaperType('cardstock')));
    // drying shrinks the glue whoever laid it: a perfect hand still curls, less
    expect(at(1, 1)).toBeGreaterThan(0);
    expect(at(1, 1)).toBeLessThan(at(1, 0.5));
    expect(at(1, 0)).toBeGreaterThanOrEqual(at(1, 0.5));
    expect(glitterGlueCurl(look('pva', 0), n)).toBe(0);
  });
  it('big thin sheets bow between glue points: more when big, thin, wet; none when small, stiff or foam/tape', () => {
    const n = getPaperType('newspaper');
    expect(bigSheetBow(look('pva', 0.5), n, 60)).toBe(0);
    expect(bigSheetBow(look('pva', 0.5), n, 300)).toBeGreaterThan(bigSheetBow(look('pva', 0.5), n, 150));
    expect(bigSheetBow(look('pva', 0.5), n, 300)).toBeLessThanOrEqual(1);
    expect(bigSheetBow(look('pva', 0.5), n, 300)).toBeGreaterThan(bigSheetBow(look('pva', 0.5), getPaperType('cardstock'), 300));
    expect(bigSheetBow(look('pva', 0.5), n, 300)).toBeGreaterThan(bigSheetBow(look('glue-stick', 0.5), n, 300));
    for (const t of ['none', 'foam-pads', 'tape-corners', 'hot-glue']) expect(bigSheetBow(look(t, 0.5), n, 300)).toBe(0);
  });
  it('torn edges curl: torn only, thin paper more, never from other tools', () => {
    const tornLook = (tool: string, skill: number): PieceLook =>
      ({ glue: { type: 'pva', amount: 0.5, mess: 0.2, lift: 0 }, cut: { skill, tool } }) as unknown as PieceLook;
    const n = getPaperType('newspaper');
    expect(tornEdgeCurl(tornLook('torn', 0.5), n)).toBeGreaterThan(0);
    expect(tornEdgeCurl(tornLook('torn', 0.5), n)).toBeLessThanOrEqual(1);
    expect(tornEdgeCurl(tornLook('scissors', 0.5), n)).toBe(0);
    expect(tornEdgeCurl(tornLook('torn', 0.5), n)).toBeGreaterThan(tornEdgeCurl(tornLook('torn', 0.5), getPaperType('cardstock')));
    expect(tornEdgeCurl(tornLook('torn', 0), n)).toBeGreaterThan(tornEdgeCurl(tornLook('torn', 1), n));
  });
  it('glossy photo paper slides on wet glue: none at God-like, none on matt paper or dry adhesive', () => {
    const g = getPaperType('glossy-photo');
    expect(glossySlideSmear(look('pva', 0.2), g)).toBeGreaterThan(0);
    expect(glossySlideSmear(look('pva', 0.2), g)).toBeLessThanOrEqual(0.9); // cap raised 0.7 -> 0.9 (look check round 2)
    expect(glossySlideSmear(look('pva', 1), g)).toBe(0);
    expect(glossySlideSmear(look('pva', 0.2), g)).toBeGreaterThan(glossySlideSmear(look('pva', 0.9), g));
    expect(glossySlideSmear(look('pva', 0.2), getPaperType('printer'))).toBe(0);
    expect(glossySlideSmear(look('pva', 0.2), getPaperType('foil'))).toBe(0);
    for (const t of ['hot-glue', 'foam-pads', 'tape-corners']) expect(glossySlideSmear(look(t, 0), g)).toBe(0);
  });
  it('hot glue lumps show through thin paper only, weaker than foam pads', () => {
    expect(hotGlueShow(look('hot-glue', 0.5), getPaperType('cardstock'))).toBe(0);
    expect(hotGlueShow(look('pva', 0.5), getPaperType('tissue'))).toBe(0);
    const t = getPaperType('tissue');
    expect(hotGlueShow(look('hot-glue', 0.5), t)).toBeGreaterThan(0);
    expect(hotGlueShow(look('hot-glue', 0.5), t)).toBeLessThanOrEqual(0.3);
    expect(hotGlueShow(look('hot-glue', 0.5), getPaperType('newspaper'))).toBeGreaterThan(hotGlueShow(look('hot-glue', 0.5), getPaperType('printer')));
  });
});
