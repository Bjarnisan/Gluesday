/** One rule for the cut edge and the back of paper (model/paperSides.ts), and every view that shows them keeps to it: 3D, ray traced, doors, pop-up parts. */
import { beforeAll, describe, expect, it } from 'vitest';
import { bareSheet } from '../../mech/art';
import { createProject, createShapeLayer } from '../../model/factory';
import { PAPER_TYPES, getPaperType } from '../../model/papers';
import { foldCard, pageContent } from '../../model/pages';
import { cardSides, sidesOf } from '../../model/paperSides';
import type { PaperTypeId, PrintModeId, RGB } from '../../model/types';
import { resolvePrintMode } from '../../render/Renderer';
import { sheetMaterials } from '../../raytrace/materials';
import { buildScene3D, hexLinear, type Sheet3D } from '../../three/scene3d';
import { pieceSides } from '../pieceColour';

const RED = '#c0202a', GREEN = '#1f7a3c', SKINS: PaperTypeId[] = ['foil', 'glitter', 'glossy-photo', 'wrapping', 'magazine'];
const hex = (c: RGB): RGB => c;

let E: typeof import('../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

/** A green card with one red square on it. */
async function made(card: { type: PaperTypeId; picture?: boolean }, piece: { type: PaperTypeId; print: PrintModeId; tint?: RGB }, before?: 'foiledAs'): Promise<{ card: Sheet3D; piece: Sheet3D; door: readonly number[] }> {
  const p = createProject({ dpi: 100 });
  if (before) delete p[before];
  p.id = 'sides';
  p.background = { ...p.background, color: GREEN, paper: { ...p.background.paper, type: card.type, tint: null } };
  const l = createShapeLayer(p, 'rect', RED);
  l.id = 'square';
  l.look = { ...l.look, paper: { ...l.look.paper, type: piece.type, printMode: piece.print, tint: piece.tint ?? null } };
  p.layers = [l];
  await E.engine.builder.ensure(p, l);
  const input = { ...E.engine.renderInput(p), ...(card.picture ? { backgroundImage: { width: 10, height: 10 } as unknown as ImageBitmap } : {}) };
  const { sheets } = buildScene3D(input), built = E.engine.builder.latest('square')!.pieces[0];
  return {
    card: sheets.find((s) => s.kind === 'card')!, piece: sheets.find((s) => s.layerId === 'square' && s.kind !== 'film')!,
    door: pieceSides(l, built, resolvePrintMode(built.look.paper, built.paper)).back,
  };
}

/** Edge and back in 3D, in both qualities of the ray traced view, and (a piece) on the back of a door. */
function shows(s: Sheet3D, core: RGB, back: RGB, door?: readonly number[]): void {
  const near = (what: string, got: readonly number[], want: RGB): void => hexLinear(want).forEach((v, i) => expect(Math.abs(got[i] - v), `${what} ${got} for ${want}`).toBeLessThan(0.02));
  near('3D edge', s.material.coreColor, core);
  near('3D back', s.material.backColor, back);
  for (const quality of ['live', 'photo'] as const) {
    const m = sheetMaterials(s, { quality });
    near(`${quality} edge`, [...m.wall.color], core);
    near(`${quality} back`, [...m.back.color], back);
  }
  if (door) near('door', door, back);
}

describe('the rule', () => {
  it('one plain colour and nothing printed on it: edge and back in that colour, whatever the paper', () => {
    for (const p of PAPER_TYPES.filter((t) => !SKINS.includes(t.id))) expect(sidesOf(p, GREEN, false, hex), p.id).toEqual({ core: GREEN, back: GREEN });
  });
  it('a printed picture or pattern: edge and back of the paper type, or the sheet below the print when that is dyed', () => {
    for (const p of PAPER_TYPES.filter((t) => !SKINS.includes(t.id))) expect(sidesOf(p, GREEN, true, hex), p.id).toEqual(p.dyedThrough ? { core: GREEN, back: GREEN } : { core: p.coreColor, back: p.backColor });
  });
  it('foil, glitter, glossy photo and gift wrap: pale inside and behind, printed or not', () => {
    for (const id of SKINS) for (const printed of [false, true]) expect(sidesOf(getPaperType(id), GREEN, printed, hex), id).toEqual({ core: getPaperType(id).coreColor, back: getPaperType(id).backColor });
  });
  it('holds for the card itself', () => {
    const { background } = createProject(), of = (type: PaperTypeId, imageAssetId: string | null = null) => cardSides({ ...background, color: GREEN, imageAssetId, paper: { ...background.paper, type, tint: null } });
    expect(of('cardstock')).toEqual({ core: GREEN, back: GREEN });
    expect(of('cardstock', 'a')).toEqual({ core: getPaperType('cardstock').coreColor, back: getPaperType('cardstock').backColor });
    expect(of('construction', 'a').back).toBe(getPaperType('construction').baseColor);
    expect(of('glitter').back).toBe(getPaperType('glitter').backColor);
  });
});

describe('every view', () => {
  it('shows plain coloured card in its own colour all through', async () => {
    const m = await made({ type: 'cardstock' }, { type: 'cardstock', print: 'none' });
    shows(m.card, GREEN, GREEN);
    shows(m.piece, RED, RED, m.door);
  }, 60000);
  it('shows a silhouette in the colour of its sheet', async () => {
    const m = await made({ type: 'construction' }, { type: 'cardstock', print: 'silhouette', tint: GREEN });
    shows(m.card, GREEN, GREEN);
    shows(m.piece, GREEN, GREEN, m.door);
  }, 60000);
  it('shows printed card with a pale edge and back', async () => {
    const { coreColor, backColor } = getPaperType('cardstock'), m = await made({ type: 'cardstock', picture: true }, { type: 'cardstock', print: 'inkjet' });
    shows(m.card, coreColor, backColor);
    shows(m.piece, coreColor, backColor, m.door);
  }, 60000);
  it('shows glitter card and foil with a pale edge and back', async () => {
    const g = getPaperType('glitter'), f = getPaperType('foil'), m = await made({ type: 'glitter' }, { type: 'foil', print: 'none' }, 'foiledAs');
    shows(m.card, g.coreColor, g.backColor);
    shows(m.piece, f.coreColor, f.backColor, m.door);
  }, 60000);
  it('shows foil with an edge of its own metal on a card made since Project.foiledAs (RND-231), and the same pale back', async () => {
    const m = await made({ type: 'glitter' }, { type: 'foil', print: 'none' });
    shows(m.piece, RED, getPaperType('foil').backColor, m.door);
  }, 60000);
  it('is coloured inside too when a card of plain coloured paper is folded, and pale inside glitter card', () => {
    const inside = (type: PaperTypeId, old = false): RGB => { const p = createProject(); if (old) delete p.backedAs; return pageContent(foldCard({ ...p, background: { ...p.background, color: GREEN, paper: { ...p.background.paper, type, tint: null } } }, 'side'), 'inside-right').face.color; };
    expect(inside('cardstock')).toBe(GREEN);
    expect(inside('construction')).toBe(GREEN);
    expect(inside('glitter')).toBe(getPaperType('glitter').backColor);
    // (a card from before Project.backedAs keeps what it had)
    expect(inside('glitter', true)).toBe(getPaperType('glitter').baseColor);
    expect(inside('construction', true)).toBe(GREEN);
  });
  it('cuts the back of a door from a bare sheet: nothing on it, nothing that happened to the card', () => {
    const p = createProject(), q = bareSheet({ ...p, burn: {} as never, peels: [] }, 'kraft', '#ab8150');
    expect(q.layers).toEqual([]);
    expect([q.burn, q.peels, q.crease, q.spill]).toEqual([undefined, undefined, undefined, undefined]);
    expect(q.background).toMatchObject({ color: '#ab8150', imageAssetId: null, edge: 'clean', paper: { type: 'kraft', tint: null, wrinkle: 0, aging: 0 } });
    expect([q.canvas, q.lighting]).toEqual([p.canvas, p.lighting]);
  });
});
