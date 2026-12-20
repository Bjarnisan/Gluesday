/**
 * The Edge fibres control (docs/EDGE_FIBRES.md section 7, G12; lane F0): the second row of the Render tab's Paper section, under
 * Edge shadow, declared level "all", one undo step labelled "Edge fibres", reset returns the style's value, a registered knob key,
 * plain words (never fibril or hair-field jargon).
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
const rowOf = (h: string) => {
  const i = at(h, '>Edge fibres<');
  const next = h.indexOf('<div class="pk-slider "', i);
  return h.slice(h.lastIndexOf('<div class="lv-setting"', i), next > 0 ? next : i + 20000);
};

beforeEach(() => {
  hoisted.data.clear();
  st().setProject(createProject(), { resetHistory: true });
  st().updateProject((d) => void (d.name = 'Test'), { label: 'reset coalesce' });
  st().setProject(st().project, { resetHistory: true });
});

describe('Edge fibres: the control', () => {
  it('is the second row of the Paper section: under Edge shadow, above Paper texture and Handling marks', () => {
    const h = panel();
    const shadow = at(h, '>Edge shadow<');
    const fibres = at(h, '>Edge fibres<');
    const tex = at(h, '>Paper texture<');
    const hand = at(h, '>Handling marks<');
    expect(shadow).toBeGreaterThan(0);
    expect(fibres).toBeGreaterThan(shadow);
    expect(fibres).toBeLessThan(tex);
    expect(tex).toBeLessThan(hand);
    // exactly two sliders (Edge shadow, Edge fibres) between the Paper heading and Paper texture
    const heading = h.lastIndexOf('>Paper', shadow);
    expect(h.slice(heading, tex).match(/pk-slider-value/g)).toHaveLength(2);
    expect(h.slice(shadow + 1, fibres).match(/pk-slider-value/g)).toHaveLength(1); // the Edge shadow's own value
  });

  it('declares level "all", carries the knob effect key and the plain hint, ends None / Fuzzy, range 0 to 2 step 0.05', () => {
    const row = rowOf(panel());
    expect(row).toContain('data-level="all"');
    expect(row).toContain('data-fx-key="edgeFibres"');
    expect(row).toContain('Loose paper fibres along cut and torn edges (0 = clean edges, 1 = like real paper)');
    expect(row).toContain('<span>None</span><span>Fuzzy</span>');
    expect(row).toMatch(/min="0"/);
    expect(row).toMatch(/max="2"/);
    expect(row).toMatch(/step="0.05"/);
  });

  it('the key is registered: the knob shows a ragged paper edge (an existing kind, no blur)', () => {
    expect(THUMB_FX.edgeFibres).toEqual({ kind: 'ragged' });
    expect(THUMB_FX.roughness).toEqual({ kind: 'ragged' });
    expect(JSON.stringify(THUMB_FX.edgeFibres)).not.toMatch(/blur/i);
  });

  it('shows the style value in plain words: Cut & Glue "natural 1.00×", then faint, fuzzy and none', () => {
    expect(panel()).toContain('natural 1.00×');
    st().updateProject((d) => void (d.finish = { ...d.finish, edgeFibres: 1.4 }));
    expect(panel()).toContain('fuzzy 1.40×');
    st().updateProject((d) => void (d.finish = { ...d.finish, edgeFibres: 0.3 }));
    expect(panel()).toContain('faint 0.30×');
    st().updateProject((d) => void (d.finish = { ...d.finish, edgeFibres: 0 }));
    expect(panel()).toMatch(/Edge fibres<\/span><span class="pk-slider-value">none</);
  });

  it('plain words: no fibril, hair-field, capsule or tuft jargon anywhere in the panel', () => {
    expect(panel()).not.toMatch(/fibril|hair[- ]?field|capsule|tuft|micro-?rough|sdf/i);
  });
});

describe('Edge fibres: edits', () => {
  it('a slider drag is one undo step labelled "Edge fibres", and undo restores the style value', () => {
    const before = st().project.finish.edgeFibres;
    expect(before).toBe(STYLE_FINISH_EXTRA.cutglue[3]);
    for (let i = 0; i <= 12; i++) setPaperLook({ edgeFibres: 0.9 + i * 0.05 }, 'Edge fibres', 'scene:paper:fibres');
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe('Edge fibres');
    expect(st().project.finish.edgeFibres).toBeCloseTo(1.5, 6);
    st().undo();
    expect(st().project.finish.edgeFibres).toBe(before);
  });

  it('moving it leaves the Edge shadow alone, and the Edge shadow leaves it alone', () => {
    const shadow = st().project.finish.edgeOcclusion;
    setPaperLook({ edgeFibres: 0.2 }, 'Edge fibres', 'scene:paper:fibres');
    expect(st().project.finish.edgeOcclusion).toBe(shadow);
    setPaperLook({ edgeOcclusion: 1.3 }, 'Edge shadow', 'scene:paper:edge');
    expect(st().project.finish.edgeFibres).toBe(0.2);
  });

  it('the value is clamped to 0..2', () => {
    setPaperLook({ edgeFibres: 9 }, 'Edge fibres', 'scene:paper:fibres');
    expect(st().project.finish.edgeFibres).toBe(2);
    setPaperLook({ edgeFibres: -1 }, 'Edge fibres', 'scene:paper:fibres');
    expect(st().project.finish.edgeFibres).toBe(0);
  });

  it('moving it changes the Paper section (changed mark on the row) and the scene key; reset returns the style value in one step', () => {
    const def = styleScene(st().project.styleId);
    expect(sectionEquals(projectScene(st().project), def, 'paper')).toBe(true);
    expect(rowOf(panel())).not.toContain('data-changed="true"');
    const k0 = finishSceneKey(st().project.finish);
    setPaperLook({ edgeFibres: 1.6 }, 'Edge fibres', 'scene:paper:fibres');
    expect(sectionEquals(projectScene(st().project), def, 'paper')).toBe(false);
    expect(finishSceneKey(st().project.finish)).not.toBe(k0);
    expect(rowOf(panel())).toContain('data-changed="true"');
    // the Edge shadow row is not marked by it
    const h = panel();
    const shadowRow = h.slice(h.lastIndexOf('<div class="lv-setting"', at(h, '>Edge shadow<')), at(h, '>Edge shadow<'));
    expect(shadowRow).not.toContain('data-changed="true"');
    const n = st().past.length;
    resetScene('paper');
    expect(st().past).toHaveLength(n + 1);
    expect(st().project.finish.edgeFibres).toBe(STYLE_FINISH_EXTRA.cutglue[3]);
    expect(sectionEquals(projectScene(st().project), def, 'paper')).toBe(true);
  });

  it('every style resets to its own value', () => {
    for (const id of STYLE_IDS) {
      st().setProject(createProject({ styleId: id }), { resetHistory: true });
      expect(st().project.finish.edgeFibres, id).toBe(STYLE_FINISH_EXTRA[id][3]);
      setPaperLook({ edgeFibres: 0.1 }, 'Edge fibres');
      resetScene('paper');
      expect(st().project.finish.edgeFibres, id).toBe(STYLE_FINISH_EXTRA[id][3]);
    }
  });
});
