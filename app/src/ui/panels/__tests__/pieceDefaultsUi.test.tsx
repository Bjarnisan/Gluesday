/**
 * The piece defaults in the panels, read from static markup with the real store (docs/PIECE_DEFAULTS.md; ledger UI-99,
 * UI-100, UI-101, UI-102):
 * - the Style tab's "Every piece" section: where it sits, its level, the Skill slider (ends, five stops, value), the
 *   "Stuck down with" chips, the source notes, the count line and "Make them follow" only while pieces have their own,
 *   and the reset;
 * - the Follow default | Custom row of the Cut and Glue sections in each state (follow, custom, mixed), without the round
 *   reset mark on those two labels, one undo step for every choice;
 * - the card picture row; the equality that makes the Properties panel redraw when only the defaults change;
 * - the chips are named and in the Tab order; no data name reaches the screen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const storage = vi.hoisted(() => {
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

vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0.15, engine: { builder: { latest: () => undefined, onBuilt: () => () => {} } } }));
vi.mock('../../../build/builder', () => ({ isPieceLayer: (l: { kind: string }) => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape' }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));
// zustand renders the store's INITIAL state on the server (getServerSnapshot): read the current state instead
vi.mock('../../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../../state/store')>();
  const real = m.useStore;
  const hook = ((sel?: (s: ReturnType<typeof real.getState>) => unknown) => (sel ? sel(real.getState()) : real.getState())) as typeof real;
  Object.assign(hook, real);
  return { ...m, useStore: hook };
});

import { endCoalesce, useStore } from '../../../state/store';
import { createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../../model/factory';
import { getStyle } from '../../../model/styles';
import { formatSkill, SKILL_LADDER, skillName } from '../../../model/skill';
import { GLUE_TYPES } from '../../../model/glues';
import type { Layer } from '../../../model/types';
import { effectiveDefault, makePiecesFollow, setFollow, setPieceDefault } from '../../../state/pieceDefaults';
import { StylePanel } from '../StylePanel';
import { PropertiesPanel, lookEqual, sameLooks } from '../PropertiesPanel';
import { chooseFollow, SKILL_STOPS } from '../LookSections';
import { setLook } from '../layerOps';
import { LevelOverride } from '../../level/useInterfaceLevel';
import { isNoopPick } from '../defaultsText';
import { readSrc } from './readSources';

// These tests pin the ALL SETTINGS panel (every row, in order); Simple hides some rows by design (UI-79), covered by simpleSweep.test.tsx.
const html = (el: ReactElement) => renderToStaticMarkup(<LevelOverride level="all">{el}</LevelOverride>);
const unescape = (s: string) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const st = () => useStore.getState();

interface Card {
  img: Layer;
  txt: Layer;
  shp: Layer;
  tape: Layer;
}

/** A card with a photo, lettering, a shape and tape; clean history. */
function open(styleId = 'cutglue'): Card {
  const p = createProject({ styleId });
  const img = createImageLayer(p, { sourceAssetId: 'a_src', maskAssetId: 'a_mask', crop: { x: 0, y: 0, w: 800, h: 600 }, name: 'Tree' });
  const txt = createTextLayer(p, 'NOEL');
  const shp = createShapeLayer(p, 'star');
  const tape = createTapeLayer(p, 300, 300);
  st().setProject({ ...p, layers: [img, txt, shp, tape] }, { resetHistory: true });
  endCoalesce();
  storage.data.set('pp-collapsed:glue', '0'); // (flat styles start the Glue section folded: these tests read it)
  return { img, txt, shp, tape };
}

const styleTab = (level?: 'simple' | 'all') => html(level ? <LevelOverride level={level}><StylePanel /></LevelOverride> : <StylePanel />);
const props = (ids: string[]) => {
  st().select(ids);
  return html(<PropertiesPanel />);
};

/** The markup of one section: from its class to the next section. */
function sectionOf(h: string, cls: string): string {
  const i = h.indexOf(`pp-section ${cls}`);
  if (i < 0) return '';
  const j = h.indexOf('pp-section ', i + 10);
  return h.slice(i, j < 0 ? undefined : j);
}
/** The chips of the radio group with this name. */
function groupOf(h: string, name: string): string {
  const m = new RegExp(`role="radiogroup" aria-label="${name}"[^>]*>(.*?)</div>`).exec(h);
  return m ? m[1] : '';
}
/** [label, aria-checked, tabindex] of every chip in a group's markup. */
function chipsOf(group: string): { label: string; checked: boolean; tab: number }[] {
  return [...group.matchAll(/<button type="button" role="radio" aria-checked="(true|false)" tabindex="(-?\d)"[^>]*>.*?<span class="pk-chip-label">([^<]*)<\/span><\/button>/g)].map((m) => ({
    label: unescape(m[3]),
    checked: m[1] === 'true',
    tab: Number(m[2]),
  }));
}

beforeEach(() => {
  storage.data.clear();
  endCoalesce();
});

// ---------------------------------------------------------------------------------------------- Style tab
describe('Style tab: Every piece', () => {
  it('sits under the style cards and above The card; basic level; plain description', () => {
    open();
    const h = styleTab();
    const pos = ['Project style', 'Every piece', 'The card'].map((t) => h.indexOf(`>${t}<`));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    const s = sectionOf(h, 'sp-every');
    expect(s).toContain('Pieces follow these unless you set their own on the piece.');
    // it is a section of its own with a caret, and a reset button
    expect(s).toContain('pp-sec-toggle');
    expect(s).toContain('↺ Reset to style');
  });

  it('is shown at Simple and at All settings, its controls declared simple (basic)', () => {
    open();
    for (const level of ['simple', 'all'] as const) {
      const h = styleTab(level);
      const s = sectionOf(h, 'sp-every');
      expect(s, level).not.toBe('');
      const settings = [...s.matchAll(/<div class="lv-setting" data-level="(\w+)"[^>]*data-level-scope="([^"]+)"/g)];
      // (All settings has one more between them: the faders of the single tasks, SKL-02; Simple is as it was)
      expect(settings.map((m) => m[1]), level).toEqual(level === 'all' ? ['simple', 'all', 'simple'] : ['simple', 'simple']);
      expect(settings.every((m) => m[2] === 'style-defaults')).toBe(true);
    }
  });

  it('the Skill slider: knob effect skill, ends Daycare and God-like, the five stops, the style\'s value', () => {
    open('cutglue');
    const s = unescape(sectionOf(styleTab(), 'sp-every'));
    expect(s).toContain('data-fx-key="skill"');
    expect(s).toMatch(/<input type="range"[^>]*aria-label="Skill"/);
    expect(s).toContain(`<div class="pk-slider-ends"><span>${SKILL_LADDER[0].name}</span><span>${SKILL_LADDER[SKILL_LADDER.length - 1].name}</span></div>`);
    expect(SKILL_LADDER[0].name).toBe('Daycare');
    expect(SKILL_LADDER[SKILL_LADDER.length - 1].name).toBe('God-like');
    // the five stops, in order, with the full names
    const stops = s.slice(s.indexOf('pp-stops'));
    const at = SKILL_STOPS.map((x) => stops.indexOf(`>${x.label}<`));
    expect(SKILL_STOPS).toHaveLength(5);
    expect(at.every((p) => p >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // the readout shows the style's own skill
    const v = effectiveDefault(st().project, 'skill');
    expect(s).toContain(`<span class="pk-slider-value">${formatSkill(v)}</span>`);
  });

  it('"Stuck down with": every glue as a chip, the style\'s one picked, named group', () => {
    open('cutglue');
    const g = groupOf(sectionOf(styleTab(), 'sp-every'), 'Stuck down with');
    const chips = chipsOf(g);
    expect(chips).toHaveLength(GLUE_TYPES.length);
    const picked = chips.filter((c) => c.checked);
    expect(picked).toHaveLength(1);
    expect(picked[0].label).toBe('Glue stick');
    // Tab reaches the picked chip only
    expect(chips.filter((c) => c.tab === 0).map((c) => c.label)).toEqual(['Glue stick']);
  });

  it('source notes: the style\'s own, then "Set by you" with the style name and the mark to go back', () => {
    open('cutglue');
    const style = getStyle('cutglue');
    let s = unescape(sectionOf(styleTab(), 'sp-every'));
    expect((s.match(new RegExp(`The ${style.name} style's own\\.`, 'g')) ?? []).length).toBe(2);
    expect(s).not.toContain('Set by you');
    expect(s).not.toContain('pp-ovr-dot');
    setPieceDefault('skill', 0.25);
    s = unescape(sectionOf(styleTab(), 'sp-every'));
    expect(s).toMatch(new RegExp(`Set by you\\. The ${style.name} style has [^<.]+\\.`));
    expect((s.match(/pp-ovr-dot/g) ?? []).length).toBe(1); // only Skill carries the mark
    expect(s).toContain(`<span class="pk-slider-value">${formatSkill(0.25)}</span>`);
    setPieceDefault('glueType', 'foam-pads');
    s = unescape(sectionOf(styleTab(), 'sp-every'));
    expect((s.match(/Set by you\./g) ?? []).length).toBe(2);
    expect((s.match(/pp-ovr-dot/g) ?? []).length).toBe(2);
    expect(chipsOf(groupOf(s, 'Stuck down with')).find((c) => c.checked)?.label).toBe('Foam pads');
  });

  it('a style whose pieces differ by kind says so while the style decides (Scrapbook), and not once the owner has set the value', () => {
    open('scrapbook');
    let s = unescape(sectionOf(styleTab(), 'sp-every'));
    expect(s).toContain('Some pieces in this style have their own.');
    expect((s.match(/Some pieces in this style have their own\./g) ?? []).length).toBe(2); // Scrapbook differs for skill and glue
    setPieceDefault('glueType', 'glue-stick');
    s = unescape(sectionOf(styleTab(), 'sp-every'));
    expect((s.match(/Some pieces in this style have their own\./g) ?? []).length).toBe(1); // the glue's note is gone, the skill's stays
    setPieceDefault('skill', 0.5);
    s = unescape(sectionOf(styleTab(), 'sp-every'));
    expect(s).not.toContain('Some pieces in this style have their own.');
    open('cutglue');
    expect(unescape(sectionOf(styleTab(), 'sp-every'))).not.toContain('Some pieces in this style');
  });

  it('the count line and "Make them follow" show only while pieces have their own value', () => {
    const L = open();
    let s = sectionOf(styleTab(), 'sp-every');
    expect(s).not.toContain('sp-own');
    expect(s).not.toContain('Make them follow');
    // three pieces with their own skill, one with its own glue
    setLook([L.img.id, L.txt.id, L.shp.id], 'cut', { skill: 0.9 });
    setLook([L.shp.id], 'glue', { type: 'hot-glue' });
    s = unescape(sectionOf(styleTab(), 'sp-every'));
    expect(s).toContain('3 pieces have their own skill');
    expect(s).toContain('1 piece has its own attachment');
    expect((s.match(/>Make them follow</g) ?? []).length).toBe(2);
    // each button is a real button; the count sits next to it
    expect(s).toMatch(/<button type="button"[^>]*title="3 pieces have their own skill[^"]*"[^>]*>(<span class="pk-btn-label">)?Make them follow</);
  });

  it('"Make them follow" clears that one field on every piece, in one undo step, and says so', () => {
    const L = open();
    setLook([L.img.id, L.txt.id, L.shp.id], 'cut', { skill: 0.9 });
    setLook([L.shp.id], 'glue', { type: 'hot-glue' });
    const before = st().past.length;
    expect(makePiecesFollow('cut', 'skill')).toBe(3);
    expect(st().past.length).toBe(before + 1);
    const s = unescape(sectionOf(styleTab(), 'sp-every'));
    expect(s).not.toContain('their own skill');
    expect(s).toContain('1 piece has its own attachment'); // the glue is untouched
  });

  it('Reset is disabled with no default and clears both defaults in one step', () => {
    open();
    const reset = (h: string) => /<button[^>]*title="Use the style&#x27;s own skill[^"]*"[^>]*>/.exec(sectionOf(h, 'sp-every'))?.[0] ?? '';
    expect(reset(styleTab())).toContain('disabled');
    setPieceDefault('skill', 0.5);
    setPieceDefault('glueType', 'spray');
    expect(reset(styleTab())).not.toContain('disabled');
  });

  it('dragging the default Skill slider is one undo step (the run ends on pointer up)', () => {
    open();
    for (const v of [0.1, 0.2, 0.3, 0.4]) setPieceDefault('skill', v, { coalesce: true });
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe(`Default skill: ${skillName(0.4)}`); // named for the value the drag ended on
    endCoalesce();
    setPieceDefault('skill', 0.8, { coalesce: true });
    expect(st().past).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------------------------- Follow default | Custom
describe('Cut and Glue: Follow default | Custom', () => {
  it('following: the Follow chip is picked, the line says which default, the link opens the Style tab, no reset mark', () => {
    const L = open();
    const h = unescape(props([L.img.id]));
    const cut = sectionOf(h, 'pp-cut');
    const g = chipsOf(groupOf(cut, 'Skill: follow the default or custom'));
    expect(g.map((c) => [c.label, c.checked])).toEqual([
      ['Follow default', true],
      ['Custom', false],
    ]);
    const line = cut.slice(cut.indexOf('pp-follow-note'));
    const name = SKILL_LADDER.find((s) => s.name && formatSkill(effectiveDefault(st().project, 'skill')).startsWith(s.name))?.name ?? '';
    expect(name).not.toBe('');
    expect(line).toContain(`Using the default: ${name}`);
    expect(line).toMatch(/<button type="button"[^>]*title="Open the Style tab to change the default"[^>]*>(<span class="pk-btn-label">)?Style tab</);
    // the control is muted while it shows the default, and has no round mark
    expect(cut).toContain('class="pp-follow-on"');
    expect(cut).toMatch(/class="pk-field-label">Skill<\/span>/);
    // glue: the same
    const glue = sectionOf(h, 'pp-glue');
    expect(chipsOf(groupOf(glue, 'Stuck down with: follow the default or custom')).find((c) => c.checked)?.label).toBe('Follow default');
    expect(glue).toContain('Using the default: Glue stick');
    expect(glue).toContain('class="pp-follow-on"');
  });

  it('custom: the Custom chip is picked, no "Using the default" line, the control is not muted, the label has no mark', () => {
    const L = open();
    setLook([L.img.id], 'cut', { skill: 0.9 });
    setLook([L.img.id], 'glue', { type: 'hot-glue' });
    const h = unescape(props([L.img.id]));
    for (const [cls, name] of [
      ['pp-cut', 'Skill: follow the default or custom'],
      ['pp-glue', 'Stuck down with: follow the default or custom'],
    ] as const) {
      const sec = sectionOf(h, cls);
      expect(chipsOf(groupOf(sec, name)).find((c) => c.checked)?.label, cls).toBe('Custom');
      expect(sec, cls).not.toContain('Using the default');
      expect(sec, cls).not.toContain('class="pp-follow-on"');
      expect(sec, cls).toContain('Set on the piece itself.');
    }
    expect(sectionOf(h, 'pp-cut')).toMatch(/class="pk-field-label">Skill<\/span>/);
    expect(sectionOf(h, 'pp-glue')).not.toContain('Follow the style again');
    // every OTHER field keeps its mark: Roughness changed on the piece
    setLook([L.img.id], 'cut', { roughness: 0.7 });
    expect(unescape(props([L.img.id]))).toMatch(/class="pk-field-label">Roughness<span class="pp-ovr-dot"/);
  });

  it('mixed: no chip is picked, the first chip is the Tab stop, the line says some follow', () => {
    const L = open();
    setLook([L.shp.id], 'cut', { skill: 0.9 });
    setLook([L.shp.id], 'glue', { type: 'spray' });
    const h = unescape(props([L.img.id, L.shp.id]));
    for (const [cls, name] of [
      ['pp-cut', 'Skill: follow the default or custom'],
      ['pp-glue', 'Stuck down with: follow the default or custom'],
    ] as const) {
      const sec = sectionOf(h, cls);
      const chips = chipsOf(groupOf(sec, name));
      expect(chips.map((c) => c.checked), cls).toEqual([false, false]);
      expect(chips.map((c) => c.tab), cls).toEqual([0, -1]);
      expect(sec, cls).toContain('Some follow the default, some have their own.');
      expect(sec, cls).not.toContain('Using the default');
    }
  });

  it('tape and glue smears are not pieces: their panels have no Follow row', () => {
    const L = open();
    expect(props([L.tape.id])).not.toContain('follow the default or custom');
  });

  it('the chips are named buttons in the Tab order: one stop per group, every chip a radio with a name', () => {
    const L = open();
    const h = props([L.img.id]);
    for (const name of ['Skill: follow the default or custom', 'Stuck down with: follow the default or custom']) {
      const chips = chipsOf(groupOf(h, name));
      expect(chips.map((c) => c.label)).toEqual(['Follow default', 'Custom']);
      expect(chips.filter((c) => c.tab === 0)).toHaveLength(1);
      expect(chips.every((c) => c.label.length > 0)).toBe(true);
    }
    // the link is a real button too (in the Tab order: no tabindex)
    expect(h).toMatch(/<button type="button"[^>]*title="Open the Style tab to change the default"/);
    expect(h).not.toMatch(/<button[^>]*title="Open the Style tab to change the default"[^>]*tabindex="-1"/);
  });

  it('touching the slider while following writes the custom value in ONE undo step and flips the chip; undo restores follow', () => {
    const L = open();
    const base = st().past.length;
    expect(chipsOf(groupOf(props([L.img.id]), 'Skill: follow the default or custom')).find((c) => c.checked)?.label).toBe('Follow default');
    for (const v of [0.6, 0.65, 0.7]) setLook([L.img.id], 'cut', { skill: v }, 'skill'); // a drag
    expect(st().past.length).toBe(base + 1);
    expect(chipsOf(groupOf(props([L.img.id]), 'Skill: follow the default or custom')).find((c) => c.checked)?.label).toBe('Custom');
    st().undo();
    expect(chipsOf(groupOf(props([L.img.id]), 'Skill: follow the default or custom')).find((c) => c.checked)?.label).toBe('Follow default');
  });

  it('the Follow chip clears the stored value with a status line; Custom keeps the value; Ctrl+Z restores each', () => {
    const L = open();
    setLook([L.img.id], 'cut', { skill: 0.9 });
    const base = st().past.length;
    chooseFollow([L.img.id], 'skill', 'custom', 'follow');
    expect(st().past.length).toBe(base + 1);
    expect(st().project.layers.find((l) => l.id === L.img.id)!.look.cut?.skill).toBeUndefined();
    expect(st().ui.status).toMatch(/^Skill follows the default again \([A-Za-z -]+\)$/);
    // Custom pins the current (default) value
    chooseFollow([L.img.id], 'skill', 'follow', 'custom');
    expect(st().past.length).toBe(base + 2);
    expect(st().project.layers.find((l) => l.id === L.img.id)!.look.cut?.skill).toBe(effectiveDefault(st().project, 'skill'));
    expect(st().ui.status).toMatch(/^Skill is the piece's own now/);
    st().undo();
    expect(st().project.layers.find((l) => l.id === L.img.id)!.look.cut?.skill).toBeUndefined();
    st().undo();
    expect(st().project.layers.find((l) => l.id === L.img.id)!.look.cut?.skill).toBe(0.9);
    // choosing the chip that is already picked does nothing
    const n = st().past.length;
    chooseFollow([L.img.id], 'skill', 'custom', 'custom');
    expect(st().past.length).toBe(n);
  });

  it('glue: the status names the glue; with a default set the line shows the default, not the style', () => {
    const L = open();
    setLook([L.img.id], 'glue', { type: 'hot-glue' });
    setPieceDefault('glueType', 'foam-pads');
    chooseFollow([L.img.id], 'glueType', 'custom', 'follow');
    expect(st().ui.status).toBe('Glue follows the default again (Foam pads)');
    const h = props([L.img.id]);
    expect(sectionOf(h, 'pp-glue')).toContain('Using the default: Foam pads');
  });

  it('a mixed selection: choosing a chip applies to every selected piece', () => {
    const L = open();
    setLook([L.shp.id], 'cut', { skill: 0.9 });
    const ids = [L.img.id, L.shp.id];
    chooseFollow(ids, 'skill', 'mixed', 'follow');
    expect(st().project.layers.filter((l) => ids.includes(l.id)).every((l) => l.look.cut?.skill === undefined)).toBe(true);
    setLook([L.shp.id], 'cut', { skill: 0.9 });
    chooseFollow(ids, 'skill', 'mixed', 'custom');
    // the piece that had its own keeps it, the other pins what it showed
    expect(st().project.layers.find((l) => l.id === L.shp.id)!.look.cut?.skill).toBe(0.9);
    expect(st().project.layers.find((l) => l.id === L.img.id)!.look.cut?.skill).toBe(effectiveDefault(st().project, 'skill'));
  });

  it('picking the value a following piece already has is not a choice; anything else is', () => {
    expect(isNoopPick('follow', false, true)).toBe(true);
    expect(isNoopPick('follow', false, false)).toBe(false);
    expect(isNoopPick('custom', false, true)).toBe(false);
    expect(isNoopPick('mixed', true, true)).toBe(false);
    expect(isNoopPick('follow', true, true)).toBe(false);
  });

  it('the panel shows the DEFAULT value while following: change the default and the Cut section follows it', () => {
    const L = open();
    setPieceDefault('skill', 0.25);
    const cut = sectionOf(props([L.img.id]), 'pp-cut');
    expect(cut).toContain(`<span class="pk-slider-value">${formatSkill(0.25)}</span>`);
    expect(unescape(cut)).toContain('Using the default: Kindergarten');
    // a custom piece keeps its own
    setLook([L.shp.id], 'cut', { skill: 0.9 });
    const cut2 = sectionOf(props([L.shp.id]), 'pp-cut');
    expect(cut2).toContain(`<span class="pk-slider-value">${formatSkill(0.9)}</span>`);
  });

  it('Follow clears with setFollow even for lettering (a font suggestion never wins over the default)', () => {
    const L = open();
    setPieceDefault('skill', 0.25);
    setFollow([L.txt.id], 'cut', 'skill', false);
    expect(st().project.layers.find((l) => l.id === L.txt.id)!.look.cut?.skill).toBe(0.25);
  });
});

// ---------------------------------------------------------------------------------------------- Properties panel redraw
describe('the Properties panel redraws when only the defaults change', () => {
  const layers = (): Layer[] => {
    const L = open();
    return [L.img, L.txt];
  };

  it('same style, same defaults, same looks: no redraw', () => {
    const ls = layers();
    expect(lookEqual({ project: { styleId: 'cutglue', pieceDefaults: undefined }, layers: ls }, { project: { styleId: 'cutglue', pieceDefaults: undefined }, layers: ls })).toBe(true);
  });

  it('only pieceDefaults differs: redraw', () => {
    const ls = layers();
    const a = { styleId: 'cutglue', pieceDefaults: undefined };
    expect(lookEqual({ project: a, layers: ls }, { project: { ...a, pieceDefaults: { skill: 0.2 } }, layers: ls })).toBe(false);
    const d = { skill: 0.2 };
    expect(lookEqual({ project: { ...a, pieceDefaults: d }, layers: ls }, { project: { ...a, pieceDefaults: d }, layers: ls })).toBe(true);
    // cleared again: a change too
    expect(lookEqual({ project: { ...a, pieceDefaults: d }, layers: ls }, { project: a, layers: ls })).toBe(false);
  });

  it('a piece that only moved does not redraw; a changed look, kind, seed or font does', () => {
    const ls = layers();
    const p = { styleId: 'cutglue', pieceDefaults: undefined };
    const moved = ls.map((l) => ({ ...l, transform: { ...l.transform, x: l.transform.x + 5 } }) as Layer);
    expect(lookEqual({ project: p, layers: ls }, { project: p, layers: moved })).toBe(true);
    expect(sameLooks(ls, moved)).toBe(true);
    const looked = ls.map((l, i) => (i === 0 ? ({ ...l, look: { ...l.look, cut: { skill: 0.3 } } } as Layer) : l));
    expect(lookEqual({ project: p, layers: ls }, { project: p, layers: looked })).toBe(false);
    expect(lookEqual({ project: p, layers: ls }, { project: { ...p, styleId: 'diorama' }, layers: ls })).toBe(false);
  });

  it('the real store keeps pieceDefaults identity while it is untouched and changes it when a default is set', () => {
    open();
    setPieceDefault('skill', 0.4);
    const a = st().project;
    st().updateProject((d) => void (d.background.color = '#123456'));
    expect(st().project.pieceDefaults).toBe(a.pieceDefaults); // a card colour change must not redraw the look sections
    setPieceDefault('skill', 0.5);
    expect(st().project.pieceDefaults).not.toBe(a.pieceDefaults);
    expect(lookEqual({ project: a, layers: a.layers }, { project: st().project, layers: st().project.layers })).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------- card picture
describe('The card: a picture of your own', () => {
  it('without a picture: "Choose a picture…" (a button named exactly that), the list says None', () => {
    open();
    const bg = unescape(styleTab());
    expect(bg).toMatch(/<button type="button"[^>]*>(?:(?!<button).)*?<span class="pk-btn-label">Choose a picture…<\/span><\/button>/);
    expect(bg).toContain('<span class="pk-psel-value">None</span>'); // the paper select button shows the current row
    expect(bg).not.toContain('import or generate a picture first');
    expect(bg).not.toContain('>Remove<');
    expect(bg).not.toContain('Choose again');
    // the Select's hint stays
    expect(bg).toContain('A picture printed full-bleed on the card itself');
  });

  it('with a picture: its name, the 56 px box, "Choose again" and "Remove"', () => {
    open();
    st().updateProject((d) => {
      d.assets['a_card'] = { id: 'a_card', kind: 'source', name: 'snow-village.jpg', mime: 'image/jpeg', width: 600, height: 400, createdAt: 1 } as never;
      d.background.imageAssetId = 'a_card';
    });
    const bg = unescape(styleTab());
    expect(bg).toContain('sp-pic-have');
    expect(bg).toContain('title="snow-village"');
    expect(bg).toContain('class="sp-pic-thumb"');
    expect(bg).toContain('>Choose again<');
    expect(bg).toContain('>Remove<');
    expect(bg).not.toContain('>Choose a picture…<');
  });

  it('the picture row declares its level (basic)', () => {
    open();
    expect(styleTab()).toMatch(/<div class="lv-setting" data-level="simple"[^>]*>(?:(?!data-level=)[\s\S])*<div class="sp-pic">/);
  });
});

// ---------------------------------------------------------------------------------------------- plain words
describe('no data name reaches the screen', () => {
  it('rendered markup of the Style tab and the look sections carries no pieceDefaults or glueType', () => {
    const L = open();
    setPieceDefault('skill', 0.3);
    setPieceDefault('glueType', 'tape-corners');
    setLook([L.shp.id], 'cut', { skill: 0.9 });
    const all = [styleTab(), styleTab('simple'), props([L.img.id]), props([L.shp.id]), props([L.img.id, L.shp.id]), props([L.txt.id])].join('\n');
    expect(all).toContain('Every piece');
    expect(all).not.toMatch(/pieceDefaults|glueType|piece defaults|undefined|\[object/i);
  });

  it('no visible string in the sources names a data field', async () => {
    const files = ['ui/panels/EveryPiece.tsx', 'ui/panels/FollowRow.tsx', 'ui/panels/CardPictureRow.tsx', 'ui/panels/defaultsText.ts', 'ui/panels/StylePanel.tsx', 'ui/panels/LookSections.tsx'];
    const bad: string[] = [];
    for (const f of files) {
      const src = await readSrc(f);
      expect(src.length, f).toBeGreaterThan(200);
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      // quoted strings with more than the bare field name (a bare 'glueType' is a key, not a sentence)
      for (const m of code.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)) {
        const s = m[2];
        if (/^(pieceDefaults|glueType)$/.test(s)) continue;
        if (/pieceDefaults|glueType/.test(s) && !/^[./]/.test(s)) bad.push(`${f}: "${s}"`);
      }
      // text between tags
      for (const m of code.matchAll(/>\s*([^<>{}=;()]*?(pieceDefaults|glueType)[^<>{}=;()]*?)\s*</g)) bad.push(`${f}: text ${m[1]}`);
    }
    expect(bad).toEqual([]);
  });
});
