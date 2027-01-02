/** Print and writing break along the creases of the paper they are on (Project.crackedAs, CUT-245): where the creases themselves say, and only on cards with the mark. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { CreaseMap } from '../../crumple/bake';
import { decodeSmoothed } from '../../raytrace/smoothed';

const baked = vi.hoisted(() => ({ map: null as unknown }));
// (node:fs without @types/node: the app's tsconfig is for the browser)
const fsName = 'node:fs', { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: string): Uint8Array };
const large = decodeSmoothed(new Uint8Array(readFileSync('src/raytrace/smoothed.png')));
vi.mock('../../raytrace/smoothed', async (real) => ({ ...(await real<object>()), smoothedPicture: () => large }));
vi.mock('../../render/foldsDraw', () => ({ foldsReady: () => true }));
vi.mock('../../crumple/maps', async (real) => ({ ...(await real<object>()), creaseMap: (id: string) => (id === 'sheet' ? baked.map : undefined) }));
vi.mock('../marks/tooth', () => {
  const n = 1024, tile = new Uint8Array(n * n * 4).fill(128), warp = new Uint8Array(16 * 16 * 4).fill(128);
  return { paperData: () => ({ tile, warp }), toothSampler: () => () => {} };
});
const { paintRubbed } = await import('../rubbed');
const { crumpleBreaks, pinchBreaks, wornPiece, wrinkleBreaks } = await import('../worn');
const { bedOf, settledInk } = await import('../settle');
const { layGrip, onPaper } = await import('../marks/bite');
const { createProject, createShapeLayer, createImageLayer } = await import('../../model/factory');
const { getPaperType } = await import('../../model/papers');
const { mat3Invert, mat3Mul, mat3Translate } = await import('../../render/glkit');
const { bakeSheet, TORN_PX } = await import('../../crumple/bake');
const { runStory } = await import('../../crumple/story');
const { paperSpot } = await import('../../render/paperGrainAngle');
const { packProject, unpackProject } = await import('../../project/zip');
const { olderLook, toNewestLook } = await import('../../project/newestLook');
import type { Layer, PaperTypeId, Project } from '../../model/types';
type Rl = Parameters<typeof wornPiece>[1];

const card = (): Project => { const p = createProject({ dpi: 254, sizeMm: { w: 60, h: 84 } }); p.id = 'worn'; p.crackedAs = 2; delete p.rubbedAs; p.finish = { ...p.finish, handling: 0 }; return p; }; // (10 px a mm)
const S = 400;
/** A printed sheet of 40 x 40 mm: black, with a white half below. */
function print(p: Project, type: PaperTypeId = 'printer', paper: object = {}, at: [number, number] = [0, 0]): Rl {
  const layer = { ...createImageLayer(p, { sourceAssetId: 'a', maskAssetId: null, crop: { x: 0, y: 0, w: S, h: S } }), id: 'print' } as Layer, data = new Uint8ClampedArray(S * S * 4).fill(255), fields = new Float32Array(S * S * 4).fill(9);
  for (let i = 0; i < (S * S) / 2; i++) data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = 20;
  const look = { paper: { type, printMode: 'inkjet', wrinkle: 0, folds: 2, ...paper } };
  layer.transform = { ...layer.transform, x: at[0], y: at[1], rotation: 0, scale: 1 };
  return { layer, layerMatrix: mat3Translate(...at), elevationMm: 0, baseHeightMm: 0, built: { version: 'b', buildScale: 1, pieces: [{ key: 'main', seed: 3, x: 0, y: 0, width: S, height: S, rings: [[[0, 0], [S, 0], [S, S], [0, S]]], paper: getPaperType(type), look, elevationMm: 0, version: 'v', albedo: { width: S, height: S, data }, fields }] } } as never;
}
const picture = (rl: Rl): Uint8ClampedArray => rl.built!.pieces[0].albedo.data;
/** The paper of that print where nothing is on it. */
const pieceWhite = (): number => 255;
/** Share of the black half that is black no more. */
const bare = (d: Uint8ClampedArray): number => { let n = 0; for (let i = 0; i < (S * S) / 2; i++) if (d[4 * i] > 110) n++; return n / ((S * S) / 2); };

beforeAll(() => {
  const r = runStory({ w: 60, h: 84, seed: 5, step: 4, solid: () => 0 }, () => {}, {}, () => true), { sheet: s, ...end } = r;
  // (its paper is white right through: as it was baked until now there is not one crack on it)
  baked.map = bakeSheet({ w: 60, h: 84, mat: s.mat, tris: s.tris, bend: s.bend, ...end, core: { w: 1, h: 1, data: new Uint8Array(1) }, ruled: true });
});

describe('the lines are those of the creases', () => {
  it('a wrinkled sheet is rubbed along its sharp folds (sheet/__tests__/foldLines.test.ts), more the more it is wrinkled, and not at all from handling', () => {
    const share = (w: number): number => { const f = wrinkleBreaks('printer', { folds: 2, wrinkle: w } as never, [31, 77], 40, 40); let n = 0; for (let y = 0; y < 40; y += 0.25) for (let x = 0; x < 40; x += 0.25) n += f?.(x, y) ?? 0; return n / 25600; };
    expect(share(0.3)).toBe(0);
    expect(share(0.5)).toBeLessThan(0.008);
    expect(share(0.8)).toBeGreaterThan(share(0.6));
    expect(share(0.6)).toBeGreaterThan(share(0.4));
    expect(share(1)).toBeGreaterThan(0.01);
    expect(share(1)).toBeLessThan(0.05);
    expect(wrinkleBreaks('printer', { wrinkle: 1 } as never, [31, 77], 40, 40)).toBeNull(); // (wrinkles of before there were folds)
  });
  it('a crease made by hand breaks it on its ridge, a crumpled card along its folds, over white paper as well', () => {
    const f = pinchBreaks([{ kind: 'crease', x: 5, y: 20, x2: 35, y2: 20, much: 0.8, skill: 1, n: 4 }], (x, y) => [x, y])!, along = Array.from({ length: 300 }, (_, i) => f(8 + i * 0.08, 20));
    expect(along.filter((v) => v > 0.5).length).toBeGreaterThan(60);
    expect(along.filter((v) => v < 0.1).length).toBeGreaterThan(20); // (uneven: whole again in between)
    for (const off of [-1.5, 1.5, 6]) expect(Math.max(...along.map((_, i) => f(8 + i * 0.08, 20 + off)))).toBe(0);
    const { torn, bits } = baked.map as CreaseMap;
    expect(bits!.length).toBe(0);
    expect(torn!.width).toBe(60 * TORN_PX);
    const part = torn!.data.reduce((n, v) => n + (v > 128 ? 1 : 0), 0) / torn!.data.length;
    expect(part).toBeGreaterThan(0.002);
    expect(part).toBeLessThan(0.08);
  });
});

describe('a print', () => {
  it('shows so much of its paper along the folds of a wrinkled sheet as those say, and only there; white paper stays white', () => {
    const p = card(), was = print(p, 'printer', { wrinkle: 0.9 }), now = wornPiece(p, was), d = picture(now), f = wrinkleBreaks('printer', { folds: 2, wrinkle: 0.9 } as never, paperSpot('print', 'main'), 40, 40)!;
    const core = pieceWhite(), gone = 0.98 - 0.2 * getPaperType('printer').inkAbsorption;
    let most = 0;
    for (let i = 0; i < S * S; i += 7) {
      const b = f(((i % S) + 0.5) / 10, (Math.floor(i / S) + 0.5) / 10);
      if (i < (S * S) / 2) { expect(Math.abs(d[4 * i] - (20 + b * gone * (core - 20)))).toBeLessThan(3); most = Math.max(most, d[4 * i]); }
      if (i >= (S * S) / 2) expect(d[4 * i]).toBe(255);
    }
    expect(most).toBeGreaterThan(60);
    expect(now.built!.version).not.toBe(was.built!.version);
    expect(wornPiece(p, was).built).toBe(now.built); // (worked out once)
    expect(picture(was)[0]).toBe(20);
  });
  it('comes off cleaner and whiter from photo paper, and with handling dirt stays in the lines', () => {
    // (along creases made by hand)
    const at = (type: PaperTypeId, handling: number): { white: number; line: number } => {
      const p = card(), rl = print(p, type); p.finish.handling = handling;
      rl.layer.pinches = { v: 1, list: [[20, 40, 380, 360], [360, 30, 60, 380], [200, 10, 210, 390]].map(([x, y, x2, y2], n) => ({ kind: 'crease', x, y, x2, y2, much: 0.9, skill: 1, n })) };
      const d = picture(wornPiece(p, rl)), all = Array.from({ length: (S * S) / 2 }, (_, i) => d[4 * i]).filter((v) => v > 150).sort((a, b) => a - b), low = Array.from({ length: (S * S) / 2 }, (_, i) => d[4 * ((S * S) / 2 + i)]);
      return { white: all[Math.floor(all.length * 0.9)], line: Math.min(...low) };
    };
    expect(at('glossy-photo', 0.25).white).toBeGreaterThan(at('printer', 0.25).white);
    expect(at('printer', 0.25).line).toBeLessThan(250);
    expect(at('printer', 0.8).line).toBeLessThan(at('printer', 0.25).line);
    expect(at('glossy-photo', 0.8).line).toBeGreaterThan(at('printer', 0.8).line);
  });
  it('splits white along its folds where it has a glossy coat, which is gone there; a matt one and a card of the step before are only rubbed', () => {
    const p = card(), made = (type: PaperTypeId, paper: object = {}, of = p): { d: Uint8ClampedArray; split?: true } => { const q = wornPiece(of, print(of, type, { wrinkle: 0.9, ...paper })).built!.pieces[0]; return { d: q.albedo.data, split: q.split }; };
    for (const [type, paper] of [['glossy-photo', {}], ['wrapping', {}], ['cardstock', { gloss: 0.6 }]] as const) {
      const { d, split } = made(type, paper);
      let white = 0, off = 0;
      for (let i = 0; i < (S * S) / 2; i++) { if (d[4 * i] > 170) { white++; expect(d[4 * i + 3]).toBeLessThan(150); } if (d[4 * i + 3] < 250) off++; }
      expect(split, type).toBe(true);
      // (as on a photo of a real one, sheet/__tests__/coatCracks.test.ts: one net of ragged hairs, about a hundredth strongly white, and most of the coat is whole and shines)
      expect(white / ((S * S) / 2), type).toBeGreaterThan(0.004);
      expect(white / ((S * S) / 2), type).toBeLessThan(0.03);
      expect(off / ((S * S) / 2), type).toBeGreaterThan(0.05);
      expect(off / ((S * S) / 2), type).toBeLessThan(0.25);
    }
    for (const { d, split } of [made('cardstock'), made('matte-photo'), made('glossy-photo', {}, { ...p, crackedAs: 1 })]) {
      expect(split).toBeUndefined();
      expect(bare(d)).toBeLessThan(0.002);
      for (let i = 3; i < d.length; i += 4) expect(d[i]).toBe(255);
    }
  });
  it('cracks a piece with holes too where 3D paper and photos start from it as it was before them; not with the step before', () => {
    for (const step of [1, 2] as const) {
      const p: Project = { ...card(), crackedAs: step }, rl = print(p, 'glossy-photo', { wrinkle: 0.9 }), one = rl.built!.pieces[0];
      one.whole = { ...one, version: 'whole', albedo: { ...one.albedo, data: one.albedo.data.slice() } };
      const now = wornPiece(p, rl).built!.pieces[0];
      expect(now.version).not.toBe(one.version);
      if (step === 1) expect(now.whole).toBe(one.whole);
      else { expect(now.whole!.albedo.data).toEqual(now.albedo.data); expect(now.whole!.split).toBe(true); expect(now.whole!.version).not.toBe('whole'); }
    }
  });
  it('is open to the same white along a fold that a hand pressed in printed card, along one of a worn piece, and at the cut edge: the core of that card', () => {
    const p = card(), core = [1, 3, 5].map((i) => parseInt(getPaperType('cardstock').coreColor.slice(i, i + 2), 16)), rl = print(p, 'cardstock', { thicknessMm: 0.3 });
    p.finish.handling = 1; // (a card that went through many hands)
    (rl.layer as { pinches?: object }).pinches = { v: 1, list: [{ kind: 'crease', x: 20, y: 60, x2: 380, y2: 80, much: 0.9, skill: 0.4, n: 7 }] };
    const pressed = picture(wornPiece(p, rl)), worn = new Uint8ClampedArray(4 * S * S).fill(20);
    paintRubbed(worn, S, S, 0, 0, { rings: [], creases: [{ a: [20, 60], b: [380, 80], strength: 0.5 }] }, { mm: 10, much: 0.9, seed: 5, ridge: 6, core: core as [number, number, number], splits: true });
    for (const d of [pressed, worn]) {
      let best = 0;
      for (let i = 0; i < (S * S) / 2; i++) if (d[4 * i] > d[4 * best]) best = i;
      for (const c of [0, 1, 2]) { expect(d[4 * best + c]).toBeGreaterThan(core[c] - 16); expect(d[4 * best + c]).toBeLessThanOrEqual(core[c] + 1); }
    }
  });
  it('on a crumpled card breaks with it and takes its lines along when it is moved; what was laid on later is whole', () => {
    const p = card(), rl = print(p, 'printer', {}, [50, 60]);
    p.crease = { v: 1, sheets: ['sheet'], relief: 1, at: { print: { ...rl.layer.transform } } };
    const there = picture(wornPiece(p, rl));
    expect(bare(there)).toBeGreaterThan(0.001);
    const moved = { ...rl, layer: { ...rl.layer, transform: { ...rl.layer.transform, x: 130 } }, layerMatrix: mat3Translate(130, 60), built: { ...rl.built! } } as Rl, a = picture(wornPiece(p, moved));
    let off = 0; for (let i = 0; i < a.length; i += 4) off = Math.max(off, Math.abs(a[i] - there[i]));
    expect(off).toBeLessThan(12);
    p.crease.at = {};
    expect(wornPiece(p, { ...rl, built: { ...rl.built! } } as Rl).built!.version).toBe('b');
    expect(crumpleBreaks(p, rl.layer)).toBeNull();
  });
  it('leaves the rim round a picture as it was without the mark of rubbed corners: there the picture has no opacity, and nothing of it breaks', () => {
    const rim = (rubbedAs?: 1): number => {
      const p = { ...card(), crackedAs: 1 as const, rubbedAs }, rl = print(p, 'printer', { wrinkle: 0.9 }), q = rl.built!.pieces[0], data = q.albedo.data.slice();
      p.finish = { ...p.finish, handling: 0.25 };
      for (let i = 3; i < 4 * S * 100; i += 4) data[i] = 0;
      const now = picture(wornPiece(p, { ...rl, built: { ...rl.built!, pieces: [{ ...q, pad: 40, albedo: { ...q.albedo, data }, look: { ...q.look, cut: { tool: 'scissors', skill: 0 } } }] } } as never));
      let n = 0; for (let i = 0; i < 4 * S * 100; i++) if (now[i] !== data[i]) n++; return n;
    };
    expect(rim()).toBe(0);
    expect(rim(1)).toBeGreaterThan(0);
  });
  it('where a fold runs out at a rubbed corner (edgeWear.ts) the print is rubbed once: as much as the stronger of the two', () => {
    const made = (crackedAs: 1 | undefined, rubbedAs: 1 | undefined, wrinkle: number): Uint8ClampedArray => {
      const p = { ...card(), crackedAs, rubbedAs }, rl = print(p, 'printer', { wrinkle }); p.finish = { ...p.finish, handling: 0.25 };
      const q = rl.built!.pieces[0], fields = new Float32Array(S * S * 4);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) fields[4 * (y * S + x)] = Math.min(40, x + 0.5, y + 0.5, S - x - 0.5, S - y - 0.5);
      return picture(wornPiece(p, { ...rl, built: { ...rl.built!, pieces: [{ ...q, pad: 40, fields, look: { ...q.look, cut: { tool: 'scissors', skill: 0 } } }] } } as never));
    };
    const folds = made(1, undefined, 0.9), corners = made(1, 1, 0), both = made(1, 1, 0.9);
    let met = 0;
    for (let i = 0; i < (S * S) / 2; i++) { const most = Math.max(folds[4 * i], corners[4 * i]); expect(Math.abs(both[4 * i] - most)).toBeLessThan(3); if (Math.min(folds[4 * i], corners[4 * i]) > 26) met++; }
    expect(met).toBeGreaterThan(10);
    // (two marks: with the corners alone the folds of the same sheet leave nothing)
    const alone = made(undefined, 1, 0), same = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean => a.every((v, i) => v === b[i]);
    expect(same(made(undefined, 1, 0.9), alone)).toBe(true);
    expect(same(alone, corners)).toBe(true);
    expect(same(folds, both)).toBe(false);
  });
  it('is left alone without the mark, and so is paper of one colour all through', () => {
    const p = card(), rl = print(p, 'printer', { wrinkle: 0.9 });
    delete p.crackedAs;
    expect(wornPiece(p, rl)).toBe(rl);
    const q = card(), plain = print(q, 'construction', { wrinkle: 0.9, printMode: 'none' });
    picture(plain).fill(90);
    for (let i = 3; i < 4 * S * S; i += 4) picture(plain)[i] = 255;
    expect(wornPiece(q, plain)).toBe(plain);
  });
});

describe('writing', () => {
  const W = 300, H = 120;
  function word(p: Project, tool: 'felt' | 'pencil' | 'crayon'): Rl {
    const g = layGrip(W, H, 0, 0, 10, [{ tool, color: '#101418', widthMm: 2, seed: 3, skill: 1, points: Array.from({ length: 24 }, (_, i) => [1.5 + i * 1.15, 6, 1]) } as never], getPaperType('printer')), ink = onPaper(g, W, H, 0, 0, 10, getPaperType('printer'), () => 0.6);
    return { layer: { id: 'word', kind: 'text', written: { bite: 1 }, transform: { x: 50, y: 150, rotation: 0, scale: 1, flipX: false } }, layerMatrix: mat3Translate(50, 150), elevationMm: 0, built: { version: 'b', buildScale: 1, pieces: [{ key: '0', seed: 4, x: 0, y: 0, width: W, height: H, rings: [], paper: getPaperType('printer'), look: { paper: {} }, elevationMm: 0, version: 'w', albedo: { width: W, height: H, data: ink.rgba }, ink: { ...ink, grip: g } }] } } as never;
  }
  const lies = (rl: Rl): number => picture(rl).reduce((n, v, i) => (i % 4 === 3 ? n + v : n), 0);
  /** Where 30 x 12 mm of the crumpled card broke most, canvas px. */
  const worst = (): [number, number] => {
    const { width, data } = (baked.map as CreaseMap).torn!; let best: [number, number] = [0, 0], most = -1;
    for (let y = 0; y <= 840 - H; y += 40) for (let x = 0; x <= 600 - W; x += 50) { let n = 0; for (let j = y + 50; j < y + 72; j++) for (let i = x + 15; i < x + 280; i++) n += data[j * width + i]; if (n > most) (most = n), (best = [x, y]); }
    return best;
  };
  const kept = (tool: 'felt' | 'pencil' | 'crayon', at = true): number => {
    const p = card(), [x, y] = worst(), w = { ...word(p, tool), layerMatrix: mat3Translate(x, y) } as Rl;
    w.layer = { ...w.layer, transform: { ...w.layer.transform, x, y } } as Layer;
    p.crease = { v: 1, sheets: ['sheet'], relief: 1, at: at ? { word: { ...w.layer.transform } } : {} };
    const old = { ...p }; delete old.crackedAs;
    return lies(settledInk(p, w, [], false)) / lies(settledInk(old, { ...word(p, tool), layerMatrix: mat3Translate(x, y) } as Rl, [], false));
  };
  it('breaks with the crumpled card it was written on, ink most, pencil and crayon less; what was written afterwards does not', () => {
    const felt = kept('felt'), pencil = kept('pencil'), crayon = kept('crayon');
    expect(felt).toBeLessThan(0.995);
    expect(felt).toBeGreaterThan(0.7);
    expect(pencil).toBeGreaterThan(felt);
    expect(crayon).toBeGreaterThan(felt);
    expect(kept('felt', false)).toBe(1);
  });
  it('a drawing breaks stroke by stroke with the sheets it was drawn on, and keeps its groove; on a card that is whole it is the very drawing it was', () => {
    const p = card(), sheet = print(p, 'printer', { wrinkle: 1 }, [40, 140]), w = word(p, 'felt'), q = w.built!.pieces[0];
    // (each stroke remembers its sheets and how they lay then: a step on the drawing from one on the sheet)
    const back = mat3Mul(mat3Invert(sheet.layerMatrix), w.layerMatrix), drawn = (over: { id: string; m: number[] }[], laid: string): Rl => ({ ...w, built: { ...w.built!, pieces: [{ ...q, ink: { ...q.ink!, over, laid, grip: { ...q.ink!.grip!, dent: new Uint8Array(W * H).fill(90) } } }] } }) as never;
    const around = { of: (id: string) => (id === 'print' ? { layer: sheet.layer, built: sheet.built! } : null), thick: () => 0.1 }, old = { ...p }; delete old.crackedAs;
    const on = [{ id: 'print', m: [...back] }], a = drawn(on, ''), b = drawn(on, ''), now = settledInk(p, a, [sheet], false, around as never), was = settledInk(old, b, [sheet], false, around as never);
    expect(lies(now)).toBeLessThan(0.995 * lies(was));
    expect(lies(now)).toBeGreaterThan(0.5 * lies(was));
    expect(now.built!.pieces[0].ink!.grip!.dent).toEqual(was.built!.pieces[0].ink!.grip!.dent);
    // laid by the worker on a card with no crease in it: nothing is done to it; on a crumpled one it breaks like writing
    const laid = bedOf(p, w.layerMatrix).laid, whole = drawn([], laid);
    expect(settledInk(p, whole, [], false, around as never)).toBe(whole);
    const [x, y] = worst(), at = mat3Translate(x, y), c = { ...drawn([], bedOf(p, at).laid), layerMatrix: at } as Rl, fallen = { ...p, crease: { v: 1, sheets: ['sheet'], relief: 1, at: { word: { ...w.layer.transform, x, y } } } } as Project;
    c.layer = { ...c.layer, transform: { ...c.layer.transform, x, y } } as Layer;
    expect(lies(settledInk(fallen, c, [], false, around as never))).toBeLessThan(0.995 * lies(settledInk({ ...fallen, crackedAs: undefined }, { ...c, built: { ...c.built!, pieces: [{ ...c.built!.pieces[0], ink: { ...c.built!.pieces[0].ink!, laid: '' } }] } } as Rl, [], false, around as never)));
  });
  it('poster paint breaks with its sheet, too', () => {
    const p = card(), sheet = print(p, 'printer', { wrinkle: 1 }, [40, 140]), w = word(p, 'felt'), { grip: _, ...ink } = w.built!.pieces[0].ink!, paint = (): Rl => ({ ...w, built: { ...w.built!, pieces: [{ ...w.built!.pieces[0], ink: { ...ink, multiply: false } }] } }) as never;
    const old = { ...p }; delete old.crackedAs;
    const one = paint();
    expect(settledInk(old, one, [sheet], false)).toBe(one);
    expect(lies(settledInk(p, paint(), [sheet], false))).toBeLessThan(0.995 * lies(one));
  });
  it('breaks with the wrinkled sheet under it, along that sheet\'s own lines', () => {
    const p = card(), sheet = print(p, 'printer', { wrinkle: 1 }, [40, 140]), w = word(p, 'felt'), on = picture(settledInk(p, w, [sheet], false)), old = { ...p }; delete old.crackedAs;
    const was = picture(settledInk(old, word(p, 'felt'), [sheet], false)), f = wrinkleBreaks('printer', { folds: 2, wrinkle: 1 } as never, paperSpot('print', 'main'), 40, 40)!;
    let lost = 0, left = 0, much = 0;
    for (let i = 0; i < W * H; i++) {
      const b = f(((i % W) + 10.5) / 10, (Math.floor(i / W) + 10.5) / 10);
      if (b < 0.01) expect(on[4 * i + 3]).toBe(was[4 * i + 3]);
      else if (b > 0.15 && was[4 * i + 3] > 100) { lost++; left += on[4 * i + 3] / was[4 * i + 3]; much += b; }
    }
    expect(lost).toBeGreaterThan(20);
    expect(left / lost).toBeLessThan(1 - (0.4 * much) / lost); // (so much of the ink is off)
  });
});

it('the mark: new cards have it, it is saved and opened, and an old card gets it by "Update the card", which says so where it shows', () => {
  const p = { ...card(), crackedAs: createProject().crackedAs }, l = createShapeLayer(p, 'rect');
  expect(p.crackedAs).toBe(2);
  for (const step of [1, 2] as const) expect(unpackProject(packProject({ ...p, crackedAs: step }, [])).project.crackedAs).toBe(step);
  l.look = { ...l.look, paper: { ...l.look.paper, wrinkle: 0.8 } };
  p.layers = [l]; delete p.crackedAs;
  expect('crackedAs' in unpackProject(packProject(p, [])).project).toBe(false);
  expect(toNewestLook(p).crackedAs).toBe(2);
  expect(olderLook(p).items.map((i) => i.id)).toContain('cracks');
  expect(olderLook({ ...p, layers: [] }).items.map((i) => i.id)).not.toContain('cracks');
});
