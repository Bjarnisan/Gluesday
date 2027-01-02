/** Coloured paper and grey board as measured (PAP-077): only cards with the mark measuredAs; others are drawn as before. */
import { describe, expect, it } from 'vitest';
import { packProject, unpackProject } from '../../project/zip';
import { sheetMaterials } from '../../raytrace/materials';
import { handled } from '../../raytrace/matter/nature';
import { MATTER_FLOATS, matterRows } from '../../raytrace/matter/table';
import type { Sheet3D } from '../../three/scene3d';
import { createProject, createShapeLayer } from '../factory';
import { resolveLook } from '../look';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { linear } from '../../raytrace/photo/things/mesh';
import { flecksOf, MEASURED_GREY_BOARD } from '../measuredPaper';
import { getPaperType } from '../papers';
import type { PaperTypeId } from '../types';

function sheet(id: PaperTypeId, face: readonly number[] = [0.22, 0.49, 0.78]): Sheet3D {
  const paper = getPaperType(id);
  return {
    kind: 'piece', layerId: 'l', materialVersion: id,
    piece: { key: 'k', look: { paper: { type: id, printMode: 'none' }, glue: { type: 'none' }, cut: { skill: 0.5 } } },
    material: { paper, seed: 7, gloss: paper.gloss, thicknessMm: paper.thicknessMm, faceColor: face, backColor: face, coreColor: face, backUp: false, albedo: null, fields: null, mmPerTexel: 0.1, tornBandMm: 0 },
    mesh: { position: new Float32Array(0), paperMm: new Float32Array(0), edgeMm: new Float32Array(0) },
  } as unknown as Sheet3D;
}
const made = (id: PaperTypeId, measured?: 1 | 2) => sheetMaterials(sheet(id), { quality: 'photo', measured }).front;

describe('measured coloured paper', () => {
  it('a new card has the mark, it is saved and opened, and an old card stays without it', () => {
    const p = createProject();
    expect(p.measuredAs).toBe(4);
    for (const mark of [4, 3, 2, 1] as const) {
      p.measuredAs = mark;
      expect(handled(p).measured).toBe(mark);
      expect(unpackProject(packProject(p, [])).project.measuredAs).toBe(mark);
    }
    delete p.measuredAs;
    expect(handled(p).measured).toBeUndefined();
    expect('measuredAs' in unpackProject(packProject(p, [])).project).toBe(false);
  });
  it('without the mark the photo is told what it was told before', () => {
    for (const id of ['construction', 'greyboard', 'cardstock'] as const) {
      const before = sheetMaterials(sheet(id), { quality: 'photo' }).front;
      expect(made(id)).toEqual(before);
      expect(before.paper).not.toHaveProperty('flecks');
    }
    expect(made('cardstock', 2)).toEqual(made('cardstock'));
  });
  it('with it construction paper and grey board have an even matter of their own and flecks', () => {
    expect([made('construction', 2).matter, made('greyboard', 2).matter]).toEqual(['evened', 'board']);
    const row = matterRows([made('construction', 2), made('construction')], ['coarse', 'fine']);
    const at = (k: number) => Array.from(row.slice(k * MATTER_FLOATS, (k + 1) * MATTER_FLOATS));
    expect(at(0)).not.toEqual(at(1));
  });
  it('gives each colour the flecks of the sheet nearest to it', () => {
    expect(flecksOf([0.22, 0.49, 0.78]).orange).toBeCloseTo(0.4, 2);
    expect(flecksOf([0.635, 0.068, 0]).perCm2).toBeCloseTo(4.7, 1);
    expect(flecksOf([0.79, 0.63, 0.52]).perCm2).toBeCloseTo(1.3, 1);
  });
  it('only a blue sheet has orange fibres: on black they were two bright dots in the middle of a clean sheet', () => {
    const of = (hex: string) => flecksOf(linear(hex)).orange;
    // (what stood here before, in whole flecks for 100 cm2: black 5, purple 7, cream 2, grey 39)
    for (const hex of ['#1c1c1e', '#000000', '#5b3a8c', '#1f3a6e', '#c8202c', '#f3efe4', '#f58500', '#2e6b3a', '#f2c4cf', '#8a8a8a', '#6b4a2e']) expect(of(hex), hex).toBe(0);
    // (and the blue ones have all of theirs)
    expect(of('#9cc8ec')).toBeCloseTo(0.389, 3);
    expect(of('#3f7fc4')).toBeCloseTo(0.2289, 3);
  });
  it('a card made before that (measuredAs 1) keeps its orange fibres until Update card, which says so once', () => {
    const black = linear('#1c1c1e');
    expect(flecksOf(black, true).orange * flecksOf(black, true).perCm2 * 100).toBeGreaterThan(3);
    const p = structuredClone(createProject()), says = (q: typeof p) => olderLook(structuredClone(q)).items.map((i) => i.id).filter((i) => i === 'strays' || i === 'sheets');
    p.measuredAs = 1;
    p.background.paper.type = 'construction';
    expect(says(p)).toEqual(['strays']);
    expect(says({ ...p, background: { ...p.background, paper: { ...p.background.paper, type: 'greyboard' } } })).toEqual([]);
    expect(toNewestLook(p).measuredAs).toBe(4);
    expect(says(toNewestLook(p))).toEqual([]);
    // (and the photo is told so)
    const told = (measured: 1 | 2 | 3) => (sheetMaterials(sheet('construction', black), { quality: 'photo', measured }).front.paper as { flecks: { orange: number } }).flecks.orange;
    expect(told(1)).toBeGreaterThan(0);
    expect(told(2)).toBe(0);
    expect(told(3)).toBe(0);
  });
  it('the pale flecks of a bright sheet are as plain as measured on a card made since; one from before is told what it was told', () => {
    const p = createProject(), of = (flecksFull: boolean) => matterRows([sheetMaterials(sheet('construction'), { quality: 'photo', measured: 2, flecksFull }).front], ['coarse', 'fine']), now = of(true), was = of(false);
    const at = Array.from(now).flatMap((v, k) => (v === was[k] ? [] : [k]));
    expect(at).toHaveLength(1);
    expect(now[at[0]]).toBeCloseTo(was[at[0]] + 1, 5);
    expect([handled(p).measured, handled(p).flecksFull]).toEqual([4, true]);
    for (const measuredAs of [1, 2] as const) {
    const old = { ...p, measuredAs, layers: [{ ...createShapeLayer(p, 'rect', '#f4c20d'), look: { paper: { type: 'construction' as const } } }] };
    expect([handled(old).measured, handled(old).flecksFull]).toEqual([measuredAs, false]);
    expect(unpackProject(packProject(old, [])).project.measuredAs).toBe(measuredAs);
    expect(olderLook(old).items.map((i) => i.id)).toContain('flecks');
    // (a colour somebody chose for grey board since is theirs)
    const board = structuredClone(old); board.background.paper.type = 'greyboard'; board.background.paper.tint = null; board.background.color = getPaperType('greyboard').baseColor;
    expect(toNewestLook(board).background.color).toBe(getPaperType('greyboard').baseColor);
    }
  });
  it('a grey board piece of a new card is lighter, unless somebody chose its colour; of an old card it is as it was', () => {
    const p = createProject(), l = createShapeLayer(p, 'rect', '#000000');
    l.look = { paper: { type: 'greyboard' } };
    expect(resolveLook(p, l).paper.tint).toBe(MEASURED_GREY_BOARD);
    l.look = { paper: { type: 'greyboard', tint: '#112233' } };
    expect(resolveLook(p, l).paper.tint).toBe('#112233');
    delete p.measuredAs;
    l.look = { paper: { type: 'greyboard' } };
    expect(resolveLook(p, l).paper.tint).toBeNull();
  });
  it('an old card gets them with Update card: said once, the board of the card itself too, a chosen colour stays', () => {
    const p = structuredClone(createProject()), says = (q: typeof p) => olderLook(structuredClone(q)).items.some((i) => i.id === 'sheets');
    delete p.measuredAs;
    expect(says(p)).toBe(p.background.paper.type === 'construction');
    p.background.paper.type = 'greyboard';
    p.background.paper.tint = null;
    p.background.color = getPaperType('greyboard').baseColor;
    expect(says(p)).toBe(true);
    const now = toNewestLook(p);
    expect(now.measuredAs).toBe(4);
    expect(now.background.color).toBe(MEASURED_GREY_BOARD);
    expect(says(now)).toBe(false);
    expect(toNewestLook({ ...p, background: { ...p.background, color: '#445566' } }).background.color).toBe('#445566');
  });
});

describe('strong colours on cards with measuredAs 4', () => {
  const face = (id: PaperTypeId, hex: string, dyed: boolean) => { const s = sheet(id) as { material: { faceColor: unknown; coreColor: unknown } }; s.material.faceColor = s.material.coreColor = linear(hex); return sheetMaterials(s as never, { quality: 'photo', measured: 3, flecksFull: true, dyed, card: 'c1', fibred: true }); };
  /** What the shader reads: is the sheet one of these, and how uneven from one mm to the next. */
  const told = (id: PaperTypeId, hex: string, dyed = true): { soft: boolean; lumps: number } => {
    const f = face(id, hex, dyed).front.paper!.flecks;
    return { soft: f?.lumps !== undefined, lumps: f?.lumps ?? 0 };
  };
  it('construction paper and strong card stock are; white and pale card stock, and everything on a card from before, are not', () => {
    for (const hex of ['#b3272d', '#1f4e9e', '#2f7a3a', '#1c1c1e']) { expect(told('cardstock', hex).soft, hex).toBe(true); expect(told('cardstock', hex, false).soft, hex).toBe(false); }
    for (const hex of ['#ffffff', '#f4efe4', '#f2c4cf']) expect(told('cardstock', hex).soft, hex).toBe(false);
    for (const hex of ['#b3272d', '#f2c4cf']) { expect(told('construction', hex).soft, hex).toBe(true); expect(told('construction', hex, false).soft, hex).toBe(false); }
    expect(told('printer', '#b3272d').soft).toBe(false);
    // (and what is pressed into card stock does not change its dye)
    for (const id of ['cardstock-ribbed', 'cardstock-canvas'] as const) { expect(told(id, '#b3272d'), id).toEqual(told('cardstock', '#b3272d')); expect(told(id, '#f4efe4').soft).toBe(false); }
  });
  it('red card has no loose threads any more: they were neon red, as evenly strewn as sprinkles', () => {
    const now = face('cardstock', '#b3272d', true).front.paper!, was = face('cardstock', '#b3272d', false).front.paper!;
    expect(was.flecks).toBeUndefined(); // (the shader strews its threads where a dark card says nothing of flecks)
    expect(now.flecks!.perCm2).toBeGreaterThan(0);
    expect(now.flecks!.perCm2).toBeLessThan(4);
    expect(now.flecks!.share).toBeLessThanOrEqual(0.5);
  });
  it('black is the most uneven, pink hardly', () => {
    expect(told('construction', '#1c1c1e').lumps).toBeGreaterThan(1.5 * told('construction', '#2f7a3a').lumps);
    expect(told('construction', '#f2c4cf').lumps).toBeLessThan(0.013);
    expect(told('construction', '#f2c4cf').lumps).toBeGreaterThan(0.006);
  });
  it('the shader is told by the whole part of one number, and the rest of it stays what it was', () => {
    const row = (dyed: boolean): number[] => Array.from(matterRows([face('construction', '#2f7a3a', dyed).front], ['coarse', 'fine'])), now = row(true), was = row(false), at = now.flatMap((v, k) => (v === was[k] ? [] : [k]));
    expect(at.length).toBeLessThanOrEqual(4);
    const z = now[at.find((k) => now[k] >= 1 && was[k] < 1 && Math.floor(now[k]) === 1 + Math.round(1000 * told('construction', '#2f7a3a').lumps))!];
    expect(z % 1).toBeCloseTo(face('construction', '#2f7a3a', true).front.paper!.flecks!.darker, 4);
  });
  it('the cut side of a strong sheet is a hint paler than its face; of a pale one it is as it was', () => {
    const red = linear('#b3272d'), side = face('cardstock', '#b3272d', true).wall.color as number[];
    expect(side[1]).toBeGreaterThan(red[1] + 0.05);
    expect(side[1]).toBeLessThan(red[1] + 0.13);
    expect(face('cardstock', '#b3272d', false).wall.color).toEqual(red);
    expect(face('cardstock', '#f4efe4', true).wall.color).toEqual(linear('#f4efe4'));
  });
  it('a card with measuredAs 3 keeps its papers, and is told what "Update the card" would change', () => {
    const p = { ...createProject(), measuredAs: 3 as const }; p.layers = [{ ...createShapeLayer(p, 'rect', '#b3272d'), look: { paper: { type: 'cardstock' as const } } }];
    expect([handled(p).flecksFull, handled(p).dyed]).toEqual([true, false]);
    expect(unpackProject(packProject(p, [])).project.measuredAs).toBe(3);
    expect(olderLook(p).items.map((i) => i.id)).toContain('strong');
    expect(handled(toNewestLook(p)).dyed).toBe(true);
    const pale = structuredClone(p); pale.background.color = '#f4efe4'; pale.background.paper.type = 'cardstock'; (pale.layers[0] as { fill: unknown }).fill = { kind: 'color', color: '#f4efe4' };
    expect(olderLook(pale).items.map((i) => i.id)).not.toContain('strong');
  });
});
