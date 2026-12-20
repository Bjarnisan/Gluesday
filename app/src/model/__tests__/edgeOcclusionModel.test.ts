/**
 * Finish.edgeOcclusion in the model (docs/EDGE_OCCLUSION.md sections 4.3, 5, 10b): the style values, the file-load clamp, the
 * default seam (a card or file without the field gets the STYLE's value; a finish built with no field reads 1), the scene
 * key, the Paper section, and the removal of the dead capture field render.occlusion.
 */
import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { createProject, projectScene, styleScene } from '../factory';
import { STYLE_IDS, STYLES } from '../styles';
import { STYLE_FINISH_EXTRA } from '../sceneData';
import {
  DEFAULT_CAPTURE,
  RENDER_VARIANT_PRESETS,
  captureFinish,
  captureFor,
  finishSceneKey,
  migrateFinish,
  normalizeCapture,
  withCapture,
} from '../capture';
import { changedSections, copySection, sectionEquals } from '../scene';
import { normalizeProject, unpackProject } from '../../project/zip';
import { edgeOcclusionStrength } from '../../render/edgeOcclusion';
import type { Finish, Project } from '../types';

const FIN: Finish = { mode: 'photo', vignette: 0.25, grain: 0.15, showSurface: false };

describe('style values (STYLE_FINISH_EXTRA third element)', () => {
  it('the table of section 5', () => {
    const want: Record<string, number> = {
      cutglue: 1.0, // owner note: darker and quicker fade (was 0.7, calibrated on real glued-flat hairlines); every other style is its old value x about 1.4
      diorama: 1.75,
      cartoon: 0.85,
      kindergarten: 1.55,
      scrapbook: 1.4,
      rustic: 1.4,
      zine: 1.25,
      victorian: 1.25,
      matisse: 1.1,
      silhouette: 1.1,
      tissue: 1.1,
    };
    expect(Object.keys(want).sort()).toEqual([...STYLE_IDS].sort());
    for (const id of STYLE_IDS) {
      expect(STYLE_FINISH_EXTRA[id], id).toHaveLength(4); // [paperTexture, handling, edgeOcclusion, edgeFibres]
      expect(STYLE_FINISH_EXTRA[id][2], id).toBe(want[id]);
    }
  });

  it('every style and every new card carries its value in finish.edgeOcclusion (and in the style scene)', () => {
    for (const s of STYLES) {
      expect(s.finish?.edgeOcclusion, s.id).toBe(STYLE_FINISH_EXTRA[s.id][2]);
      expect(createProject({ styleId: s.id }).finish.edgeOcclusion, s.id).toBe(STYLE_FINISH_EXTRA[s.id][2]);
      expect(styleScene(s.id).finish.edgeOcclusion, s.id).toBe(STYLE_FINISH_EXTRA[s.id][2]);
    }
  });

  it('the maker skill never scales it (RND-153): the style scene at every ladder skill carries the same value', () => {
    for (const id of STYLE_IDS) {
      for (const skill of [0.05, 0.3, 0.6, 0.9, 1]) expect(styleScene(id, skill).finish.edgeOcclusion, `${id} ${skill}`).toBe(STYLE_FINISH_EXTRA[id][2]);
    }
  });
});

describe('the default seam', () => {
  it('a finish built with no field reads 1 at render time', () => {
    expect(edgeOcclusionStrength(FIN, null)).toBe(1);
    expect(edgeOcclusionStrength(captureFinish(captureFor('clean'), false), null)).toBe(1);
  });

  it('captureFinish passes the paper pick through, including the edge shadow', () => {
    const f = captureFinish(captureFor('clean'), false, { paperTexture: 1, handling: 0, edgeOcclusion: 0.4 });
    expect(f.edgeOcclusion).toBe(0.4);
    expect(f.paperTexture).toBe(1);
  });

  it('migrateFinish: a file without the field gets the style default, a file with it keeps (and clamps) its own', () => {
    const def: Finish = { ...FIN, paperTexture: 0.8, handling: 0.25, edgeOcclusion: 0.85 };
    expect(migrateFinish(def, { mode: 'photo', vignette: 0.1, grain: 0.1, showSurface: false }).edgeOcclusion).toBe(0.85);
    expect(migrateFinish(def, { edgeOcclusion: 1.4 }).edgeOcclusion).toBe(1.4);
    expect(migrateFinish(def, { edgeOcclusion: 0 }).edgeOcclusion).toBe(0);
    expect(migrateFinish(def, { edgeOcclusion: 99 }).edgeOcclusion).toBe(2);
    expect(migrateFinish(def, { edgeOcclusion: -4 }).edgeOcclusion).toBe(0);
    expect(migrateFinish(def, { edgeOcclusion: 'deep' }).edgeOcclusion).toBe(0.85);
    expect(migrateFinish(def, { edgeOcclusion: Number.NaN }).edgeOcclusion).toBe(0.85);
    expect(migrateFinish(def, null).edgeOcclusion).toBe(0.85);
  });

  it('a project file: no field = the style value (NOT the paperTexture rule of 1); a stored value round-trips', () => {
    for (const s of STYLES) {
      const json = JSON.parse(JSON.stringify(createProject({ styleId: s.id }))) as Project & { finish: Record<string, unknown> };
      delete json.finish.edgeOcclusion;
      expect(normalizeProject(json).finish.edgeOcclusion, s.id).toBe(STYLE_FINISH_EXTRA[s.id][2]);
      json.finish.edgeOcclusion = 1.65;
      expect(normalizeProject(json).finish.edgeOcclusion, s.id).toBe(1.65);
      json.finish.edgeOcclusion = 12;
      expect(normalizeProject(json).finish.edgeOcclusion, s.id).toBe(2);
    }
    // an old file (no handling, no paperTexture, no edgeOcclusion): texture 1 / handling 0 as before, the edge shadow is the style's
    const old = JSON.parse(JSON.stringify(createProject({ styleId: 'diorama' }))) as { finish: Record<string, unknown> };
    delete old.finish.paperTexture;
    delete old.finish.handling;
    delete old.finish.edgeOcclusion;
    const up = unpackProject(zipSync({ 'project.json': strToU8(JSON.stringify(old)) })).project;
    expect([up.finish.paperTexture, up.finish.handling, up.finish.edgeOcclusion]).toEqual([1, 0, 1.75]);
  });
});

describe('scene key and Paper section', () => {
  it('finishSceneKey changes with the setting, and a missing field keys as 1', () => {
    const a = finishSceneKey({ ...FIN, edgeOcclusion: 0.5 });
    const b = finishSceneKey({ ...FIN, edgeOcclusion: 1.5 });
    expect(a).not.toBe(b);
    expect(finishSceneKey(FIN)).toBe(finishSceneKey({ ...FIN, edgeOcclusion: 1 }));
    // the capture mirrors still do not count (RV5)
    expect(finishSceneKey({ ...FIN, vignette: 0.9, grain: 0.9, mode: 'scan', edgeOcclusion: 0.5 })).toBe(a);
  });

  it('the Paper section compares, copies and resets the setting', () => {
    const p = createProject({ styleId: 'cutglue' });
    const def = styleScene('cutglue');
    const here = projectScene(p);
    expect(sectionEquals(here, def, 'paper')).toBe(true);
    const edited = { ...here, finish: { ...here.finish, edgeOcclusion: 1.3 } };
    expect(sectionEquals(edited, def, 'paper')).toBe(false);
    expect(changedSections(edited, def, 'cutglue')).toContain('paper');
    const d = { lighting: edited.lighting, finish: { ...edited.finish }, surface: edited.surface };
    copySection(d, def, 'paper');
    expect(d.finish.edgeOcclusion).toBe(STYLE_FINISH_EXTRA.cutglue[2]);
    // a style value of a card with no field compares as 1
    expect(sectionEquals({ ...here, finish: { ...here.finish, edgeOcclusion: undefined } }, { ...def, finish: { ...def.finish, edgeOcclusion: 1 } }, 'paper')).toBe(true);
  });

  it('the capture trim is not part of the finish: moving the capture does not move the setting', () => {
    const p = createProject({ styleId: 'cutglue' });
    const f = withCapture(p.finish, captureFor('render', { render: { variant: 'clay' } }));
    expect(f.edgeOcclusion).toBe(STYLE_FINISH_EXTRA.cutglue[2]);
  });
});

describe('the dead capture slider is gone (render.occlusion)', () => {
  it('no occlusion field in the render capture, its variant presets or the normaliser', () => {
    expect('occlusion' in DEFAULT_CAPTURE.render).toBe(false);
    for (const v of Object.values(RENDER_VARIANT_PRESETS)) expect('occlusion' in v).toBe(false);
    const n = normalizeCapture({ mode: 'render', render: { variant: 'clay', occlusion: 0.9 } }, DEFAULT_CAPTURE);
    expect('occlusion' in n.render).toBe(false);
    expect(n.render.variant).toBe('clay');
    expect('occlusion' in captureFor('render').render).toBe(false);
  });
});
