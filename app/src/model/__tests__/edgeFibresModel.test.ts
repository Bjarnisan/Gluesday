/**
 * Finish.edgeFibres in the model (docs/EDGE_FIBRES.md sections 5.1, 7, 12 lane F0): the style values, the file-load clamp, the
 * default seam (a card or file without the field gets the STYLE's value; a finish built with no field reads 1), the scene key,
 * the Paper section, and the per-paper edgeFuzz table.
 */
import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { createProject, projectScene, styleScene } from '../factory';
import { STYLE_IDS, STYLES } from '../styles';
import { STYLE_FINISH_EXTRA } from '../sceneData';
import { PAPER_TYPES, getPaperType } from '../papers';
import { captureFinish, captureFor, finishSceneKey, migrateFinish, withCapture } from '../capture';
import { changedSections, copySection, sectionEquals } from '../scene';
import { normalizeProject, unpackProject } from '../../project/zip';
import { edgeFibresStrength } from '../../render/edgeFibres';
import type { Finish, Project } from '../types';

const FIN: Finish = { mode: 'photo', vignette: 0.25, grain: 0.15, showSurface: false };

describe('style values (STYLE_FINISH_EXTRA fourth element)', () => {
  it('the table of section 7', () => {
    const want: Record<string, number> = {
      cutglue: 1.0, // the default look: real paper
      diorama: 0.8, // boards and foam read cleaner
      cartoon: 0.3, // flat graphic look
      kindergarten: 1.4, // loose, kid cut
      scrapbook: 1.1,
      rustic: 1.2,
      zine: 1.0,
      victorian: 0.9,
      matisse: 0.8,
      silhouette: 0.6,
      tissue: 0.8,
    };
    expect(Object.keys(want).sort()).toEqual([...STYLE_IDS].sort());
    for (const id of STYLE_IDS) {
      expect(STYLE_FINISH_EXTRA[id], id).toHaveLength(4);
      expect(STYLE_FINISH_EXTRA[id][3], id).toBe(want[id]);
      expect(STYLE_FINISH_EXTRA[id][3], id).toBeGreaterThanOrEqual(0);
      expect(STYLE_FINISH_EXTRA[id][3], id).toBeLessThanOrEqual(2);
    }
  });

  it('every style and every new card carries its value in finish.edgeFibres (and in the style scene)', () => {
    for (const s of STYLES) {
      expect(s.finish?.edgeFibres, s.id).toBe(STYLE_FINISH_EXTRA[s.id][3]);
      expect(createProject({ styleId: s.id }).finish.edgeFibres, s.id).toBe(STYLE_FINISH_EXTRA[s.id][3]);
      expect(styleScene(s.id).finish.edgeFibres, s.id).toBe(STYLE_FINISH_EXTRA[s.id][3]);
    }
  });

  it('the maker skill never scales it: the style scene at every ladder skill carries the same value', () => {
    for (const id of STYLE_IDS) {
      for (const skill of [0.05, 0.3, 0.6, 0.9, 1]) expect(styleScene(id, skill).finish.edgeFibres, `${id} ${skill}`).toBe(STYLE_FINISH_EXTRA[id][3]);
    }
  });
});

describe('the default seam', () => {
  it('a finish built with no field reads 1 at render time', () => {
    expect(edgeFibresStrength(FIN, null)).toBe(1);
    expect(edgeFibresStrength(captureFinish(captureFor('clean'), false), null)).toBe(1);
  });

  it('captureFinish passes the paper pick through, including the edge fibres', () => {
    const f = captureFinish(captureFor('clean'), false, { paperTexture: 1, handling: 0, edgeFibres: 0.4 });
    expect(f.edgeFibres).toBe(0.4);
    expect(f.paperTexture).toBe(1);
  });

  it('migrateFinish: a file without the field gets the style default, a file with it keeps (and clamps) its own', () => {
    const def: Finish = { ...FIN, paperTexture: 0.8, handling: 0.25, edgeOcclusion: 0.7, edgeFibres: 1.4 };
    expect(migrateFinish(def, { mode: 'photo', vignette: 0.1, grain: 0.1, showSurface: false }).edgeFibres).toBe(1.4);
    expect(migrateFinish(def, { edgeFibres: 0.6 }).edgeFibres).toBe(0.6);
    expect(migrateFinish(def, { edgeFibres: 0 }).edgeFibres).toBe(0);
    expect(migrateFinish(def, { edgeFibres: 99 }).edgeFibres).toBe(2);
    expect(migrateFinish(def, { edgeFibres: -4 }).edgeFibres).toBe(0);
    expect(migrateFinish(def, { edgeFibres: 'fuzzy' }).edgeFibres).toBe(1.4);
    expect(migrateFinish(def, { edgeFibres: Number.NaN }).edgeFibres).toBe(1.4);
    expect(migrateFinish(def, null).edgeFibres).toBe(1.4);
    // the Edge shadow is not touched by it
    expect(migrateFinish(def, { edgeFibres: 0.2 }).edgeOcclusion).toBe(0.7);
  });

  it('a project file: no field = the style value (NOT the paperTexture rule of 1); a stored value round-trips', () => {
    for (const s of STYLES) {
      const json = JSON.parse(JSON.stringify(createProject({ styleId: s.id }))) as Project & { finish: Record<string, unknown> };
      delete json.finish.edgeFibres;
      expect(normalizeProject(json).finish.edgeFibres, s.id).toBe(STYLE_FINISH_EXTRA[s.id][3]);
      json.finish.edgeFibres = 1.65;
      expect(normalizeProject(json).finish.edgeFibres, s.id).toBe(1.65);
      json.finish.edgeFibres = 12;
      expect(normalizeProject(json).finish.edgeFibres, s.id).toBe(2);
    }
    const old = JSON.parse(JSON.stringify(createProject({ styleId: 'diorama' }))) as { finish: Record<string, unknown> };
    delete old.finish.paperTexture;
    delete old.finish.handling;
    delete old.finish.edgeOcclusion;
    delete old.finish.edgeFibres;
    const up = unpackProject(zipSync({ 'project.json': strToU8(JSON.stringify(old)) })).project;
    expect([up.finish.paperTexture, up.finish.handling, up.finish.edgeOcclusion, up.finish.edgeFibres]).toEqual([1, 0, 1.75, 0.8]);
  });
});

describe('scene key and Paper section', () => {
  it('finishSceneKey changes with the setting, and a missing field keys as 1', () => {
    const a = finishSceneKey({ ...FIN, edgeFibres: 0.5 });
    const b = finishSceneKey({ ...FIN, edgeFibres: 1.5 });
    expect(a).not.toBe(b);
    expect(finishSceneKey(FIN)).toBe(finishSceneKey({ ...FIN, edgeFibres: 1 }));
    expect(finishSceneKey({ ...FIN, vignette: 0.9, grain: 0.9, mode: 'scan', edgeFibres: 0.5 })).toBe(a); // the capture mirrors still do not count
    // independent of the Edge shadow in the key
    expect(finishSceneKey({ ...FIN, edgeFibres: 0.5, edgeOcclusion: 0.2 })).not.toBe(a);
  });

  it('the Paper section compares, copies and resets the setting', () => {
    const p = createProject({ styleId: 'cutglue' });
    const def = styleScene('cutglue');
    const here = projectScene(p);
    expect(sectionEquals(here, def, 'paper')).toBe(true);
    const edited = { ...here, finish: { ...here.finish, edgeFibres: 1.7 } };
    expect(sectionEquals(edited, def, 'paper')).toBe(false);
    expect(changedSections(edited, def, 'cutglue')).toContain('paper');
    const d = { lighting: edited.lighting, finish: { ...edited.finish }, surface: edited.surface };
    copySection(d, def, 'paper');
    expect(d.finish.edgeFibres).toBe(STYLE_FINISH_EXTRA.cutglue[3]);
    expect(sectionEquals({ ...here, finish: { ...here.finish, edgeFibres: undefined } }, { ...def, finish: { ...def.finish, edgeFibres: 1 } }, 'paper')).toBe(true);
  });

  it('the capture trim is not part of the finish: moving the capture does not move the setting', () => {
    const p = createProject({ styleId: 'cutglue' });
    const f = withCapture(p.finish, captureFor('render', { render: { variant: 'clay' } }));
    expect(f.edgeFibres).toBe(STYLE_FINISH_EXTRA.cutglue[3]);
  });
});

describe('the paper table field edgeFuzz (model/papers.ts)', () => {
  it('every paper has one: a finite number from 0 to 1.5', () => {
    expect(PAPER_TYPES.length).toBeGreaterThanOrEqual(16);
    for (const p of PAPER_TYPES) {
      expect(typeof p.edgeFuzz, p.id).toBe('number');
      expect(Number.isFinite(p.edgeFuzz), p.id).toBe(true);
      expect(p.edgeFuzz, p.id).toBeGreaterThanOrEqual(0);
      expect(p.edgeFuzz, p.id).toBeLessThanOrEqual(1.5);
    }
  });

  it('printer is the reference (1), metal and flake coats grow no paper fibres, coated and photo papers are nearly clean, soft pulp is densest', () => {
    expect(getPaperType('printer').edgeFuzz).toBe(1);
    expect(getPaperType('foil').edgeFuzz).toBe(0);
    expect(getPaperType('glitter').edgeFuzz).toBe(0);
    for (const id of ['glossy-photo', 'vellum'] as const) expect(getPaperType(id).edgeFuzz, id).toBeLessThanOrEqual(0.3);
    for (const id of ['cardstock', 'matte-photo', 'magazine'] as const) expect(getPaperType(id).edgeFuzz, id).toBeLessThanOrEqual(0.6);
    const max = Math.max(...PAPER_TYPES.map((p) => p.edgeFuzz));
    expect(max).toBe(1.4);
    expect(getPaperType('newspaper').edgeFuzz).toBe(max);
    expect(getPaperType('construction').edgeFuzz).toBe(max);
  });
});
