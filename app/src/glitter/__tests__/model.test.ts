/**
 * Glitter layer model and project plumbing (lane G0, docs/GLITTER.md 1.3): createGlitterLayer, normalizeGlitterLayer (the
 * clamping seam), and the project file: LAYER_KINDS, the mime, referencedAssetIds, a pack / unpack round trip with a stub
 * deposit asset, an unknown kind still skipped.
 */
import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { createGlueLayer, createProject } from '../../model/factory';
import type { AssetMeta, GlitterAction, GlitterLayer, Project } from '../../model/types';
import { extForMime, mimeForExt, normalizeProject, packProject, referencedAssetIds, unpackProject } from '../../project/zip';
import {
  createGlitterLayer,
  depositMeta,
  DEFAULT_GLITTER_INK,
  GLITTER_ASSET_NAME,
  GLITTER_INKS,
  GLITTER_MIME,
  MAX_GLITTER_ACTIONS,
  MAX_GLITTER_INKS,
  MAX_POUR_PATH_POINTS,
  normalizeGlitterLayer,
} from '../model';

const DEP = 'gd0123456789abcdef';
const DEP2 = 'gdfedcba9876543210';

const assetsWith = (...ids: string[]): Record<string, AssetMeta> => Object.fromEntries(ids.map((id) => [id, depositMeta(id, 1)]));

const pour = (over: Partial<Extract<GlitterAction, { k: 'pour' }>> = {}): GlitterAction => ({
  k: 'pour', seed: 7, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: [[1, 2], [3, 4]], skill: 0.5, ...over,
});
const blow: GlitterAction = { k: 'blow', seed: 9, strength: 'normal', dirDeg: 0, skill: 0.5 };

function filled(p: Project): GlitterLayer {
  const l = createGlitterLayer(p);
  l.depositId = DEP;
  l.actions = [pour(), blow];
  l.inks = ['gold', 'red'];
  l.seq = 2;
  l.stats = { held: 1200, stray: 30, seam: 12, offCard: 800 };
  return l;
}

/** Bytes of a stub deposit (the real GLS1 codec is lane G1: anything with this mime round-trips). */
const stubBytes = (): Uint8Array => Uint8Array.from([0x47, 0x4c, 0x53, 0x31, 1, ...Array.from({ length: 300 }, (_, i) => (i * 7) & 255)]);

describe('createGlitterLayer', () => {
  it('is an empty, visible, unlocked layer with the identity transform', () => {
    const p = createProject();
    const l = createGlitterLayer(p);
    expect(l).toMatchObject({
      kind: 'glitter', v: 2, name: 'Glitter', visible: true, locked: false, depositId: null, actions: [], inks: [], seq: 0,
      stats: { held: 0, stray: 0, seam: 0, offCard: 0 }, elevationMm: 0, opacity: 1,
    });
    expect(l.transform).toEqual({ x: 0, y: 0, rotation: 0, scale: 1, flipX: false });
    expect(createGlitterLayer(p).id).not.toBe(l.id);
  });

  it('the ink list leads with gold and has no brand names', () => {
    expect(DEFAULT_GLITTER_INK).toBe('gold');
    expect(GLITTER_INKS.map((i) => i.id)).toEqual(['gold', 'silver', 'red', 'green', 'blue', 'copper', 'pink', 'purple', 'snow', 'holo']);
    for (const i of GLITTER_INKS) expect(i.hex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('the deposit asset record is kind glitter, not a picture', () => {
    expect(depositMeta(DEP, 5)).toEqual({ id: DEP, kind: 'glitter', name: GLITTER_ASSET_NAME, mime: GLITTER_MIME, width: 0, height: 0, createdAt: 5 });
  });
});

describe('normalizeGlitterLayer', () => {
  it('keeps the mark of the brighter metal, and never gives it to a saved layer (nor does createGlitterLayer: zip.ts lays it under every file)', () => {
    const l = createGlitterLayer({ canvas: {} as never });
    expect(l.metal).toBeUndefined();
    expect(normalizeGlitterLayer(l, {}).metal).toBeUndefined();
    expect(normalizeGlitterLayer({ ...l, metal: 2 }, {}).metal).toBe(2);
    expect(normalizeGlitterLayer({ ...l, metal: 7 }, {}).metal).toBeUndefined();
  });

  const p = createProject();

  it('keeps a good layer as it is', () => {
    const l = filled(p);
    expect(normalizeGlitterLayer(l, assetsWith(DEP))).toEqual(l);
  });

  it('is idempotent', () => {
    const once = normalizeGlitterLayer({ ...filled(p), seq: -4, stats: { held: -1, stray: 1.7, seam: NaN, offCard: 5 } }, assetsWith(DEP));
    expect(normalizeGlitterLayer(once, assetsWith(DEP))).toEqual(once);
  });

  it('drops a deposit that is not in the asset table, with the lattice order and the counts that describe it; keeps the recipe', () => {
    const l = normalizeGlitterLayer(filled(p), {});
    expect(l.depositId).toBeNull();
    expect(l.inks).toEqual([]);
    expect(l.stats).toEqual({ held: 0, stray: 0, seam: 0, offCard: 0 });
    expect(l.actions).toHaveLength(2);
    expect(l.seq).toBe(2);
  });

  it('drops a deposit id that is not a deposit id, or whose asset is not a glitter asset', () => {
    const bad = { ...depositMeta(DEP), kind: 'source' as const };
    expect(normalizeGlitterLayer(filled(p), { [DEP]: bad }).depositId).toBeNull();
    const odd = { ...filled(p), depositId: 'a_picture' };
    expect(normalizeGlitterLayer(odd, assetsWith('a_picture')).depositId).toBeNull();
    expect(normalizeGlitterLayer({ ...filled(p), depositId: 42 }, assetsWith(DEP)).depositId).toBeNull();
  });

  it('forces the identity transform and no elevation: a deposit is in absolute card millimetres', () => {
    const l = normalizeGlitterLayer({ ...filled(p), transform: { x: 90, y: 40, rotation: 1, scale: 2, aspect: 3, flipX: true }, elevationMm: 4 }, assetsWith(DEP));
    expect(l.transform).toEqual({ x: 0, y: 0, rotation: 0, scale: 1, flipX: false });
    expect(l.elevationMm).toBe(0);
  });

  it('clamps the numbers of an action', () => {
    const l = normalizeGlitterLayer(
      { ...filled(p), actions: [pour({ amount: 99, streamMm: 1, skill: 7 }), pour({ amount: 0, streamMm: 500, skill: -1 }), { ...blow, seed: -1.5 }] },
      assetsWith(DEP),
    );
    const [a, b, c] = l.actions as [Extract<GlitterAction, { k: 'pour' }>, Extract<GlitterAction, { k: 'pour' }>, Extract<GlitterAction, { k: 'blow' }>];
    expect([a.amount, a.streamMm, a.skill]).toEqual([6, 4, 1]);
    expect([b.amount, b.streamMm, b.skill]).toEqual([0.6, 30, 0]);
    expect(c.seed).toBe(Math.floor(-1.5) >>> 0);
    expect(c.dirDeg).toBe(0);
  });

  it('puts an unknown size, strength or ink back to the default', () => {
    const l = normalizeGlitterLayer(
      { ...filled(p), actions: [{ ...pour(), size: 'huge', ink: '' }, { ...blow, strength: 'gale' }] },
      assetsWith(DEP),
    );
    expect(l.actions[0]).toMatchObject({ size: 'fine', ink: 'gold' });
    expect(l.actions[1]).toMatchObject({ strength: 'normal' });
  });

  it('drops damaged actions; a pour with a damaged path is dropped, not widened to all the glue', () => {
    const l = normalizeGlitterLayer(
      { ...filled(p), actions: [null, 5, { k: 'stir' }, pour({ path: 'x' as unknown as null }), pour({ path: [] }), pour({ path: null }), pour({ path: [[1, 'a'], [2, 3]] as never })] },
      assetsWith(DEP),
    );
    expect(l.actions).toHaveLength(2);
    expect((l.actions[0] as { path: unknown }).path).toBeNull(); // "over all the glue" is a real recipe
    expect((l.actions[1] as { path: unknown }).path).toEqual([[2, 3]]);
  });

  it('keeps at most 200 actions (the newest), 128 path points and 8 distinct inks', () => {
    const many = Array.from({ length: MAX_GLITTER_ACTIONS + 5 }, (_, i) => pour({ seed: i }));
    const long = Array.from({ length: 300 }, (_, i): [number, number] => [i, i]);
    const l = normalizeGlitterLayer(
      { ...filled(p), actions: [...many, pour({ path: long })], inks: ['a', 'b', 'a', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] },
      assetsWith(DEP),
    );
    expect(l.actions).toHaveLength(MAX_GLITTER_ACTIONS);
    expect(l.actions[0]).toMatchObject({ seed: 6 }); // the first 6 of 206 went
    expect((l.actions[MAX_GLITTER_ACTIONS - 1] as { path: unknown[] }).path).toHaveLength(MAX_POUR_PATH_POINTS);
    expect(l.inks).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
    expect(l.inks.length).toBeLessThanOrEqual(MAX_GLITTER_INKS);
  });

  it('clamps the counts to whole non-negative numbers and the sequence counter', () => {
    const l = normalizeGlitterLayer({ ...filled(p), seq: -3, stats: { held: -5, stray: 2.9, seam: Infinity, offCard: '7' } }, assetsWith(DEP));
    expect(l.seq).toBe(0);
    expect(l.stats).toEqual({ held: 0, stray: 2, seam: 0, offCard: 0 });
  });

  it('turns garbage into a plain empty layer instead of throwing', () => {
    for (const junk of [null, undefined, 5, 'x', [], {}]) {
      const l = normalizeGlitterLayer(junk, {});
      expect(l).toMatchObject({ kind: 'glitter', v: 2, depositId: null, actions: [], inks: [], seq: 0, visible: true, locked: false });
      expect(typeof l.id).toBe('string');
    }
  });
});

describe('the project file', () => {
  /** A card with one glitter layer, its stub deposit asset and a glue layer under it. */
  function card(): { project: Project; layer: GlitterLayer } {
    const project = createProject({ name: 'Sparkle' });
    const glue = createGlueLayer(project);
    glue.strokes = [{ points: [[10, 10], [60, 40]], widthMm: 8 }];
    const layer = filled(project);
    project.assets[DEP] = depositMeta(DEP, 3);
    project.layers.push(glue, layer);
    return { project, layer };
  }

  it('the deposit mime has its own file extension and reads back', () => {
    expect(GLITTER_MIME).toBe('application/x-gluesday-glitter');
    expect(extForMime(GLITTER_MIME)).toBe('glitter');
    expect(extForMime('Application/X-Gluesday-Glitter; charset=x')).toBe('glitter');
    expect(mimeForExt('glitter')).toBe(GLITTER_MIME);
    expect(mimeForExt('.glitter')).toBe(GLITTER_MIME);
  });

  it('referencedAssetIds lists the deposit of a glitter layer, and nothing for an empty one', () => {
    const { project } = card();
    expect(referencedAssetIds(project).has(DEP)).toBe(true);
    const empty = createProject();
    empty.layers.push(createGlitterLayer(empty));
    expect([...referencedAssetIds(empty)]).toEqual([]);
  });

  it('round-trips through packProject / unpackProject: the layer, its recipe and the deposit bytes', () => {
    const { project, layer } = card();
    const bytes = stubBytes();
    const zip = packProject(project, [{ id: DEP, mime: GLITTER_MIME, bytes }]);
    const back = unpackProject(zip);
    expect(back.warnings).toEqual([]);
    const l = back.project.layers.find((x) => x.kind === 'glitter') as GlitterLayer;
    expect(l).toEqual(layer);
    expect(back.project.layers.map((x) => x.kind)).toEqual(['glue', 'glitter']);
    expect(back.project.assets[DEP]).toMatchObject({ kind: 'glitter', mime: GLITTER_MIME, name: GLITTER_ASSET_NAME });
    const a = back.assets.get(DEP)!;
    expect(a.mime).toBe(GLITTER_MIME);
    expect(Array.from(a.bytes)).toEqual(Array.from(bytes));
    // and the file names the deposit as assets/<id>.glitter
    expect(JSON.stringify(Object.keys(unzipSync(zip)))).toContain(`assets/${DEP}.glitter`);
    // packing what was read gives the same project
    const again = unpackProject(packProject(back.project, [{ id: DEP, mime: a.mime, bytes: a.bytes }]));
    expect(again.project.layers).toEqual(back.project.layers);
  });

  it('a glitter layer file without its deposit bytes opens, says so in plain words, and draws nothing', () => {
    const { project } = card();
    const back = unpackProject(packProject(project, []));
    expect(back.warnings.some((w) => /glitter/i.test(w) && !/picture/i.test(w))).toBe(true);
    expect(back.assets.has(DEP)).toBe(false);
    expect((back.project.layers.find((x) => x.kind === 'glitter') as GlitterLayer).depositId).toBe(DEP); // the asset record is still in the file
  });

  it('a layer whose deposit record is missing from the file loses its deposit on open (and its counts)', () => {
    const { project } = card();
    delete project.assets[DEP];
    const back = normalizeProject(JSON.parse(JSON.stringify(project)));
    const l = back.layers.find((x) => x.kind === 'glitter') as GlitterLayer;
    expect(l.depositId).toBeNull();
    expect(l.stats.held).toBe(0);
    expect(l.actions).toHaveLength(2);
  });

  it('a partial glitter layer gets its defaults and is clamped after the defaults spread', () => {
    const json = { format: 'gluesday', version: 1, layers: [{ kind: 'glitter', id: 'l_g', transform: { x: 50, y: 60, rotation: 2, scale: 3, flipX: true }, actions: [{ k: 'blow', seed: 1, strength: 'hard', dirDeg: 90, skill: 9 }] }], assets: {} };
    const l = normalizeProject(json).layers[0] as GlitterLayer;
    expect(l).toMatchObject({ kind: 'glitter', id: 'l_g', v: 2, depositId: null, inks: [], seq: 0, name: 'glitter' });
    expect(l.transform).toEqual({ x: 0, y: 0, rotation: 0, scale: 1, flipX: false });
    expect(l.actions).toEqual([{ k: 'blow', seed: 1, strength: 'hard', dirDeg: 90, skill: 1 }]);
  });

  it('a stored blow direction is one of the eight, anything else is the top', () => {
    const dirOf = (dirDeg: unknown) => {
      const json = { format: 'gluesday', version: 1, layers: [{ kind: 'glitter', id: 'l_g', actions: [{ k: 'blow', seed: 1, strength: 'normal', dirDeg, skill: 0.5 }] }], assets: {} };
      return ((normalizeProject(json).layers[0] as GlitterLayer).actions[0] as { dirDeg: number }).dirDeg;
    };
    expect([0, 45, 90, 135, 180, 225, 270, 315].map(dirOf)).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
    expect(dirOf(100)).toBe(100); // a free angle is kept (20 Dec: it used to snap to the nearest of eight)
    expect(dirOf(100.4)).toBe(100);
    expect(dirOf(-45)).toBe(315);
    expect(dirOf(720)).toBe(0);
    expect(dirOf('up')).toBe(0);
    expect(dirOf(null)).toBe(0);
    expect(dirOf(undefined)).toBe(0);
  });

  it('an unknown kind is still skipped with a warning (an old build\'s rule is unchanged)', () => {
    const warnings: string[] = [];
    const p = normalizeProject({ format: 'gluesday', version: 1, layers: [{ kind: 'glitterball', id: 'x' }, { kind: 'glitter', id: 'y' }] }, warnings);
    expect(p.layers.map((l) => l.id)).toEqual(['y']);
    expect(warnings).toEqual(['Skipped an unknown layer of kind "glitterball".']);
  });
});
