/**
 * The Edge shadow control (docs/EDGE_OCCLUSION.md section 5, G14): the first row of the Render tab's Paper section, declared
 * level "all", one undo step labelled "Edge shadow", reset returns the style's value, plain words (never "occlusion" or "AO").
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LevelOverride } from '../../level/useInterfaceLevel';

const hoisted = vi.hoisted(() => {
  const data = new Map<string, string>();
  const fake = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
  return { data };
});

vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: { setInteracting: () => {}, prefetchCapturePrograms: () => () => {} } }));
vi.mock('../../../build/builder', () => ({ isPieceLayer: () => false }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));
vi.mock('../../menus/actions', () => ({ setRenderView: () => {} }));
vi.mock('../../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../../state/store')>();
  const real = m.useStore;
  const hook = ((sel?: (s: ReturnType<typeof real.getState>) => unknown) => (sel ? sel(real.getState()) : real.getState())) as typeof real;
  Object.assign(hook, real);
  return { ...m, useStore: hook };
});

import { useStore } from '../../../state/store';
import { createProject, projectScene, styleScene } from '../../../model/factory';
import { sectionEquals } from '../../../model/scene';
import { STYLE_FINISH_EXTRA } from '../../../model/sceneData';
import { STYLE_IDS } from '../../../model/styles';
import { finishSceneKey } from '../../../model/capture';
import { resetScene, setPaperLook } from '../scene/sceneOps';
import { ScenePanel } from '../scene/ScenePanel';
import { THUMB_FX } from '../../kit/thumbFx';

const st = () => useStore.getState();
// These tests pin the ALL SETTINGS panel (every row, in order); Simple hides some rows by design (UI-79), covered by simpleSweep.test.tsx.
const html = (el: ReactElement) => renderToStaticMarkup(<LevelOverride level="all">{el}</LevelOverride>);
const unescape = (s: string) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const panel = () => unescape(html(<ScenePanel />));
const at = (h: string, text: string, from = 0) => h.indexOf(text, from);

beforeEach(() => {
  hoisted.data.clear();
  st().setProject(createProject(), { resetHistory: true });
  st().updateProject((d) => void (d.name = 'Test'), { label: 'reset coalesce' });
  st().setProject(st().project, { resetHistory: true });
});

describe('Edge shadow: the control', () => {
  it('is the first row of the Paper section, above Edge fibres, Paper texture and Handling marks', () => {
    const h = panel();
    const edge = at(h, '>Edge shadow<');
    const tex = at(h, '>Paper texture<');
    const hand = at(h, '>Handling marks<');
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(tex);
    expect(tex).toBeLessThan(hand);
    // the Edge shadow and the Edge fibres (the second row) are the only sliders between the Paper heading and Paper texture
    const heading = h.lastIndexOf('>Paper', edge);
    expect(heading).toBeGreaterThan(0);
    expect(h.slice(heading, tex).match(/pk-slider-value/g)).toHaveLength(2);
    expect(at(h, '>Edge fibres<')).toBeGreaterThan(edge);
    expect(at(h, '>Edge fibres<')).toBeLessThan(tex);
  });

  it('declares level "all", carries the knob effect key and the plain hint, ends None / Deep, range 0 to 2 step 0.05', () => {
    const h = panel();
    const edge = at(h, '>Edge shadow<');
    const row = h.slice(h.lastIndexOf('<div class="lv-setting"', edge), edge + 1600);
    expect(row).toContain('data-level="all"');
    expect(row).toContain('data-fx-key="edgeShadow"');
    expect(row).toContain('A soft shadow where one piece lies on another (0 = none, 1 = like real paper)');
    expect(row).toContain('<span>None</span><span>Deep</span>');
    expect(row).toMatch(/min="0"/);
    expect(row).toMatch(/max="2"/);
    expect(row).toMatch(/step="0.05"/);
  });

  it('the key is registered: the knob shows a darker foot (an existing kind and mode)', () => {
    expect(THUMB_FX.edgeShadow).toEqual({ kind: 'shadow', mode: 'dark' });
    expect('occlusion' in THUMB_FX).toBe(false);
  });

  it('shows the style value in plain words: Cut & Glue "natural 1.00×", 2.5D "deep 1.25×", Cartoon "faint"/"natural"', () => {
    expect(panel()).toContain('natural 1.00×');
    st().updateProject((d) => void (d.finish = { ...d.finish, edgeOcclusion: 1.25 }));
    expect(panel()).toContain('natural 1.25×');
    st().updateProject((d) => void (d.finish = { ...d.finish, edgeOcclusion: 1.5 }));
    expect(panel()).toContain('deep 1.50×');
    st().updateProject((d) => void (d.finish = { ...d.finish, edgeOcclusion: 0.3 }));
    expect(panel()).toContain('faint 0.30×');
    st().updateProject((d) => void (d.finish = { ...d.finish, edgeOcclusion: 0 }));
    expect(panel()).toMatch(/Edge shadow<\/span><span class="pk-slider-value">none</);
  });

  it('the panel never says occlusion or AO', () => {
    expect(panel()).not.toMatch(/occlusion|\bAO\b|ambient/i);
  });
});

describe('Edge shadow: edits', () => {
  it('a slider drag is one undo step labelled "Edge shadow", and undo restores the style value', () => {
    const before = st().project.finish.edgeOcclusion;
    expect(before).toBe(STYLE_FINISH_EXTRA.cutglue[2]);
    for (let i = 0; i <= 12; i++) setPaperLook({ edgeOcclusion: 0.9 + i * 0.05 }, 'Edge shadow', 'scene:paper:edge');
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe('Edge shadow');
    expect(st().project.finish.edgeOcclusion).toBeCloseTo(1.5, 6);
    st().undo();
    expect(st().project.finish.edgeOcclusion).toBe(before);
  });

  it('the value is clamped to 0..2 and does not turn the Render view on or off (a Paper edit)', () => {
    setPaperLook({ edgeOcclusion: 9 }, 'Edge shadow', 'scene:paper:edge');
    expect(st().project.finish.edgeOcclusion).toBe(2);
    setPaperLook({ edgeOcclusion: -1 }, 'Edge shadow', 'scene:paper:edge');
    expect(st().project.finish.edgeOcclusion).toBe(0);
  });

  it('moving it changes the Paper section (changed mark) and the scene key; reset returns the style value in one step', () => {
    const def = styleScene(st().project.styleId);
    expect(sectionEquals(projectScene(st().project), def, 'paper')).toBe(true);
    const k0 = finishSceneKey(st().project.finish);
    setPaperLook({ edgeOcclusion: 1.4 }, 'Edge shadow', 'scene:paper:edge');
    expect(sectionEquals(projectScene(st().project), def, 'paper')).toBe(false);
    expect(finishSceneKey(st().project.finish)).not.toBe(k0);
    const h = panel();
    const row = h.slice(h.lastIndexOf('<div class="lv-setting"', at(h, '>Edge shadow<')), at(h, '>Edge shadow<'));
    expect(row).toContain('data-changed="true"');
    const n = st().past.length;
    resetScene('paper');
    expect(st().past).toHaveLength(n + 1);
    expect(st().project.finish.edgeOcclusion).toBe(STYLE_FINISH_EXTRA.cutglue[2]);
    expect(sectionEquals(projectScene(st().project), def, 'paper')).toBe(true);
  });

  it('every style resets to its own value', () => {
    for (const id of STYLE_IDS) {
      st().setProject(createProject({ styleId: id }), { resetHistory: true });
      expect(st().project.finish.edgeOcclusion, id).toBe(STYLE_FINISH_EXTRA[id][2]);
      setPaperLook({ edgeOcclusion: 0.1 }, 'Edge shadow');
      resetScene('paper');
      expect(st().project.finish.edgeOcclusion, id).toBe(STYLE_FINISH_EXTRA[id][2]);
    }
  });
});
