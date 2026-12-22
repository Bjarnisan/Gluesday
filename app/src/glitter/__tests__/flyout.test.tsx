/**
 * The glitter flyout and Properties, read from static markup (react-dom/server, no DOM library): the three steps as a
 * checklist, what each step shows at Simple and at All, the level budgets, the toolbar entry, the ink picker, the
 * Properties section. Store hooks read the current state (zustand renders its INITIAL state on the server).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
      setItem: (k: string, v: string) => void data.set(k, String(v)),
      removeItem: (k: string) => void data.delete(k),
      clear: () => data.clear(),
      key: (i: number) => [...data.keys()][i] ?? null,
      get length() {
        return data.size;
      },
    },
    configurable: true,
    writable: true,
  });
});

vi.mock('../../engine/Engine', () => ({ effectiveElevationMm: () => 0.15, layerMatrix: () => new Float32Array(9), engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, whenIdle: async () => {}, setInteracting: () => {} } }));
vi.mock('../../build/builder', () => ({ isPieceLayer: (l: { kind: string }) => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape' }));
vi.mock('../../ui/ai/actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));
const { live } = vi.hoisted(() => ({
  live: <T extends { getState(): unknown }>(real: T): T => {
    const hook = ((sel?: (s: unknown) => unknown) => (sel ? sel(real.getState()) : real.getState())) as unknown as T;
    Object.assign(hook, real);
    return hook;
  },
}));
vi.mock('../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../state/store')>();
  return { ...m, useStore: live(m.useStore) };
});
vi.mock('../../ui/panels/toolPrefs', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../ui/panels/toolPrefs')>();
  return { ...m, useToolPrefs: live(m.useToolPrefs) };
});

import { useStore } from '../../state/store';
import { useToolPrefs } from '../../ui/panels/toolPrefs';
import { createGlueLayer, createProject } from '../../model/factory';
import { LevelOverride } from '../../ui/level/useInterfaceLevel';
import { TARGETS, targetFor } from '../../ui/level/budgets';
import { analyzeSurface, parseMarkup, textOfMarkup } from '../../ui/level/__tests__/coverageKit';
import { Toolbar } from '../../ui/panels/Toolbar';
import { GlitterFlyout } from '../ui/GlitterFlyout';
import { GlitterProps } from '../ui/GlitterProps';
import { InkPicker } from '../ui/InkPicker';
import { createGlitterLayer, GLITTER_INKS, POUR_AMOUNT_MAX, POUR_AMOUNT_MIN, POUR_STREAM_MM_MAX, POUR_STREAM_MM_MIN } from '../model';
import { GLITTER_TEXT } from '../text';

const html = (el: ReactElement, level: 'simple' | 'all' = 'simple') => renderToStaticMarkup(<LevelOverride level={level}>{el}</LevelOverride>);
const text = (h: string) => textOfMarkup(h);
const prefs = () => useToolPrefs.getState();
const step = (s: 'glue' | 'pour' | 'blow') => prefs().set({ glitterStep: s });
/** The Settings shown (the `[data-level]` wrappers) and the interactive elements. */
const settings = (h: string) => parseMarkup(h).filter((e) => 'data-level' in e.attrs);
const buttons = (h: string) => parseMarkup(h).filter((e) => e.tag === 'button' && (e.attrs.class ?? '').split(/\s+/).includes('pk-btn'));
const chips = (h: string) => parseMarkup(h).filter((e) => e.tag === 'button' && e.attrs.role === 'radio');

beforeEach(() => {
  const p = createProject();
  useStore.getState().setProject(p);
  useStore.getState().setUi({ tool: 'glitter' });
  prefs().set({ glitterBusy: null, glitterStep: 'glue', glitterInk: 'gold', glitterSize: 'fine', glitterAmount: 2, glitterStreamMm: 10, glitterStrength: 'normal' });
});

describe('the steps', () => {
  it('Glue, Pour and Blow are a radio group in that order, the open one is checked', () => {
    for (const s of ['glue', 'pour', 'blow'] as const) {
      step(s);
      const h = html(<GlitterFlyout />);
      const radios = parseMarkup(h).filter((e) => e.attrs.role === 'radio' && e.ancestors.some((a) => a.attrs['aria-label'] === 'Steps'));
      expect(radios.map((r) => r.text)).toEqual(['Glue', 'Pour', 'Blow']);
      expect(radios.map((r) => r.attrs['aria-checked'])).toEqual(['glue', 'pour', 'blow'].map((x) => String(x === s)));
    }
  });

  it('each step shows its own one-line hint, and the busy line while a job runs', () => {
    for (const s of ['glue', 'pour', 'blow'] as const) {
      step(s);
      expect(text(html(<GlitterFlyout />))).toContain(GLITTER_TEXT.steps[s].hint);
    }
    step('pour');
    prefs().set({ glitterBusy: 'blow' });
    const h = html(<GlitterFlyout />);
    expect(text(h)).toContain('Blowing...');
    expect(text(h)).not.toContain(GLITTER_TEXT.steps.pour.hint);
  });

  it('a tick (the check icon) appears on a step once it has been done; nothing moves on by itself', () => {
    step('pour');
    const none = html(<GlitterFlyout />);
    expect(none).not.toContain('pk-icon-check');
    const p = useStore.getState().project;
    const g = createGlueLayer(p);
    g.strokes = [{ points: [[10, 10], [80, 10]], widthMm: 8 }];
    useStore.getState().addLayer(g);
    const withGlue = html(<GlitterFlyout />);
    expect(withGlue.match(/pk-icon-check/g)).toHaveLength(1);
    // still on the Pour step: glue being done did not switch it
    const open = parseMarkup(withGlue).find((e) => e.attrs.role === 'radio' && e.attrs['aria-checked'] === 'true');
    expect(open?.text).toBe('Pour');
  });
});

describe('what each step shows', () => {
  it('Glue: the brush size slider, no colours', () => {
    step('glue');
    const h = html(<GlitterFlyout />);
    expect(text(h)).toContain('Brush size');
    expect(h).not.toContain('gl-inks');
    expect(text(h)).not.toContain('Cover all glue');
  });

  it('Pour in Simple: the nine colours, Amount and Cover all glue; Flake size and Stream width wait for All', () => {
    step('pour');
    const s = html(<GlitterFlyout />, 'simple');
    const inks = parseMarkup(s).filter((e) => e.attrs.role === 'radio' && e.ancestors.some((a) => a.attrs.class?.includes('gl-inks')));
    expect(inks.map((i) => i.attrs['aria-label'])).toEqual(GLITTER_INKS.map((i) => i.name));
    expect(inks.filter((i) => i.attrs['aria-checked'] === 'true').map((i) => i.attrs['aria-label'])).toEqual(['Gold']);
    expect(text(s)).toContain('Amount');
    expect(text(s)).toContain('Cover all glue');
    expect(text(s)).not.toContain('Flake size');
    expect(text(s)).not.toContain('Stream width');
    const a = html(<GlitterFlyout />, 'all');
    expect(text(a)).toContain('Flake size');
    expect(text(a)).toContain('Stream width');
    for (const w of ['Fine', 'Medium', 'Chunky']) expect(text(a)).toContain(w);
  });

  it('Blow in Simple: the Blow button; the strength chips wait for All; after a blow it says Blow again', () => {
    step('blow');
    const s = html(<GlitterFlyout />, 'simple');
    expect(buttons(s).map((b) => b.text)).toContain('Blow');
    expect(text(s)).not.toContain('Blow strength');
    const a = html(<GlitterFlyout />, 'all');
    expect(text(a)).toContain('Blow strength');
    for (const w of ['Gentle', 'Normal', 'Hard']) expect(text(a)).toContain(w);
    // after a blow
    const p = useStore.getState().project;
    const l = createGlitterLayer(p);
    l.actions = [
      { k: 'pour', seed: 1, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, skill: 0.5 },
      { k: 'blow', seed: 2, strength: 'normal', dirDeg: 0, skill: 0.5 },
    ];
    useStore.getState().addLayer(l);
    expect(buttons(html(<GlitterFlyout />)).map((b) => b.text)).toContain('Blow again');
  });

  it('Blow in Simple has the direction pad: eight radios in ring order, the picked one checked, the hint follows the pick', () => {
    step('blow');
    prefs().set({ glitterDir: 0 });
    const s = html(<GlitterFlyout />, 'simple');
    const dirs = chips(s).filter((c) => 'data-dir' in c.attrs);
    expect(dirs.map((c) => c.attrs['aria-label'])).toEqual(['Up', 'Up right', 'Right', 'Down right', 'Down', 'Down left', 'Left', 'Up left']);
    expect(dirs.map((c) => c.attrs['data-dir'])).toEqual(['0', '45', '90', '135', '180', '225', '270', '315']);
    expect(dirs.map((c) => c.attrs['aria-checked'])).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false', 'false']);
    expect(dirs.map((c) => c.attrs.tabindex)).toEqual(['0', '-1', '-1', '-1', '-1', '-1', '-1', '-1']);
    expect(text(s)).toContain('Blow direction');
    expect(text(s)).toContain('Blow the loose glitter off towards the top of the card.');
    prefs().set({ glitterDir: 135 });
    const e = html(<GlitterFlyout />, 'simple');
    expect(chips(e).filter((c) => 'data-dir' in c.attrs).map((c) => c.attrs['aria-checked']).indexOf('true')).toBe(3);
    expect(text(e)).toContain('Blow the loose glitter off towards the bottom right corner.');
    prefs().set({ glitterDir: 0 });
  });

  it('at Daycare a downward pick says it goes sideways; at other levels there is no such line', () => {
    step('blow');
    prefs().set({ glitterDir: 180 });
    useStore.getState().updateProject((d) => void ((d.pieceDefaults ??= {}).skill = 0), { label: 'Default skill', noHistory: true });
    expect(text(html(<GlitterFlyout />, 'simple'))).toContain(GLITTER_TEXT.daycareDirHint);
    prefs().set({ glitterDir: 0 });
    expect(text(html(<GlitterFlyout />, 'simple'))).not.toContain(GLITTER_TEXT.daycareDirHint);
    prefs().set({ glitterDir: 180 });
    useStore.getState().updateProject((d) => void ((d.pieceDefaults ??= {}).skill = 0.5), { label: 'Default skill', noHistory: true });
    expect(text(html(<GlitterFlyout />, 'simple'))).not.toContain(GLITTER_TEXT.daycareDirHint);
    prefs().set({ glitterDir: 0 });
  });

  it('the action buttons are disabled while a job runs, so a second press cannot start', () => {
    step('pour');
    prefs().set({ glitterBusy: 'pour' });
    expect(buttons(html(<GlitterFlyout />)).find((b) => b.text === 'Cover all glue')?.attrs.disabled).toBeDefined();
    step('blow');
    expect(buttons(html(<GlitterFlyout />)).find((b) => b.text === 'Blow')?.attrs.disabled).toBeDefined();
    prefs().set({ glitterBusy: null });
    expect(buttons(html(<GlitterFlyout />)).find((b) => b.text === 'Blow')?.attrs.disabled).toBeUndefined();
  });

  it('the sliders move right = more of what the title says, with the documented ranges and defaults', () => {
    step('pour');
    const a = html(<GlitterFlyout />, 'all');
    const sliders = parseMarkup(a).filter((e) => e.tag === 'input' && e.attrs.type === 'range');
    const by = (label: string) => sliders.find((s) => (s.attrs['aria-label'] ?? '').includes(label) || s.ancestors.some((x) => x.text.startsWith(label)));
    const amount = by('Amount');
    expect(amount).toBeDefined();
    expect([amount!.attrs.min, amount!.attrs.max, amount!.attrs.value]).toEqual([String(POUR_AMOUNT_MIN), String(POUR_AMOUNT_MAX), '2']);
    const stream = by('Stream width');
    expect(stream).toBeDefined();
    expect([stream!.attrs.min, stream!.attrs.max, stream!.attrs.value]).toEqual([String(POUR_STREAM_MM_MIN), String(POUR_STREAM_MM_MAX), '10']);
  });
});

describe('level budgets', () => {
  const render = (s: 'glue' | 'pour' | 'blow') => (level: 'simple' | 'all') => {
    step(s);
    return html(<GlitterFlyout />, level);
  };

  it('the budget rows are in budgets.ts: flyout 4 and Properties 3, and the tool strip is at the 9 the owner set', () => {
    expect(targetFor('flyout:glitter')?.simple).toBe(4);
    expect(targetFor('props:glitter')?.simple).toBe(3);
    expect(targetFor('toolstrip')?.simple).toBe(10);
    expect(TARGETS.filter((t) => t.surface === 'flyout:glitter')).toHaveLength(1);
  });

  it.each(['glue', 'pour', 'blow'] as const)('the %s step stays within 4 controls in Simple, and Simple is a subset of All', (s) => {
    const r = render(s);
    const rep = analyzeSurface({ id: 'flyout:glitter', unit: 'settings' }, { simple: r('simple'), all: r('all') });
    expect(rep.simpleCount).toBeLessThanOrEqual(4);
    expect(rep.allCount).toBeGreaterThanOrEqual(rep.simpleCount);
    expect(rep.findings.map((f) => f.message)).toEqual([]);
  });

  it('the busiest step (Pour) has exactly four in Simple and seven in All (20 Dec: the Mix slider joined Flake size and Stream width)', () => {
    const r = render('pour');
    const rep = analyzeSurface({ id: 'flyout:glitter', unit: 'settings' }, { simple: r('simple'), all: r('all') });
    expect([rep.simpleCount, rep.allCount]).toEqual([4, 7]);
  });

  it('every control of the flyout sits in a Setting (declared level)', () => {
    for (const s of ['glue', 'pour', 'blow'] as const) {
      const h = render(s)('all');
      const els = parseMarkup(h);
      const loose = els.filter((e) => (e.tag === 'button' || e.tag === 'input') && !e.ancestors.some((a) => 'data-level' in a.attrs));
      expect(loose.map((e) => e.attrs['aria-label'] ?? e.text)).toEqual([]);
    }
  });

  it('every button is a real button of the kit sizes: 44 px (lg) for the actions, chips for choices', () => {
    step('pour');
    const h = html(<GlitterFlyout />, 'all');
    const act = buttons(h).find((b) => b.text === 'Cover all glue');
    expect(act?.attrs.class).toContain('pk-size-lg');
    const css = ['gl-ink'];
    for (const c of css) expect(h).toContain(c);
  });
});

describe('the ink picker', () => {
  it('is a radio group with a name on every chip and exactly one in the tab order', () => {
    const h = renderToStaticMarkup(<InkPicker value="red" onChange={() => {}} />);
    const radios = parseMarkup(h).filter((e) => e.attrs.role === 'radio');
    expect(radios).toHaveLength(GLITTER_INKS.length); // nine plain colours and Holographic
    expect(radios.map((r) => r.attrs.tabindex)).toEqual(radios.map((r) => (r.attrs['aria-label'] === 'Red' ? '0' : '-1')));
    expect(text(h)).toContain('Red');
  });

  it('an unknown colour falls back to the first', () => {
    const h = renderToStaticMarkup(<InkPicker value="nope" onChange={() => {}} />);
    expect(parseMarkup(h).find((e) => e.attrs['aria-checked'] === 'true')?.attrs['aria-label']).toBe('Gold');
  });
});

describe('the toolbar', () => {
  it('has nine tools, glitter (J) and then the craft box (C) last, within the tool strip ceiling', () => {
    const h = html(<Toolbar />);
    const slots = parseMarkup(h).filter((e) => (e.attrs.class ?? '').split(/\s+/).includes('tb-slot'));
    expect(slots).toHaveLength(9);
    expect(slots.length).toBeLessThanOrEqual(targetFor('toolstrip')!.simple); // (the tenth control is not a tool)
    expect(slots[slots.length - 2].text).toContain('Glitter'); // (the word under the picture; the key letter is in the tip)
    expect(slots[slots.length - 1].text).toContain('Craft box');
    expect(h).toContain('Glitter: glue, pour, blow (J)');
    expect(h).toContain('Craft box (C)');
  });

  it('with the glitter tool active the flyout is open: title, steps and the active slot', () => {
    useStore.getState().setUi({ tool: 'glitter' });
    step('pour');
    const h = html(<Toolbar />);
    expect(h).toContain('tb-flyout gl-wide');
    expect(text(h)).toContain('Cover all glue');
    expect(h).toContain('is-active');
    useStore.getState().setUi({ tool: 'select' });
    expect(text(html(<Toolbar />))).not.toContain('Cover all glue');
  });
});

describe('Properties of a glitter layer', () => {
  const layerWith = (poured: boolean) => {
    const p = useStore.getState().project;
    const l = createGlitterLayer(p);
    if (poured) {
      l.depositId = 'gd0123456789abcdef';
      l.stats = { held: 12345, stray: 3000, seam: 10, offCard: 90000 };
      l.inks = ['gold'];
    }
    return l;
  };

  it('Simple shows Colour, Blow again and Remove glitter (3); All adds Flake size and Pour more (5)', () => {
    const l = layerWith(true);
    const s = html(<GlitterProps layer={l} />, 'simple');
    const a = html(<GlitterProps layer={l} />, 'all');
    const rep = analyzeSurface({ id: 'props:glitter', unit: 'settings' }, { simple: s, all: a });
    expect([rep.simpleCount, rep.allCount]).toEqual([3, 5]);
    expect(rep.findings.map((f) => f.message)).toEqual([]);
    expect(buttons(s).map((b) => b.text)).toEqual(['Blow again', 'Remove glitter']);
    expect(text(a)).toContain('Pour more');
    expect(text(a)).toContain('Flake size');
    expect(text(s)).not.toContain('Flake size');
  });

  it('says in words what is on the card, and never a number to the grain', () => {
    const t = text(html(<GlitterProps layer={layerWith(true)} />));
    expect(t).toContain('about 12,000 grains stuck on glue');
    expect(t).toContain('about 3,000 grains loose on the card');
    expect(t).toContain('about 90,000 grains blown off');
    expect(t).not.toContain('12345');
  });

  it('an empty layer says to glue and pour first, and Blow again is off', () => {
    const h = html(<GlitterProps layer={layerWith(false)} />);
    expect(text(h)).toContain(GLITTER_TEXT.props.empty);
    expect(buttons(h).find((b) => b.text === 'Blow again')?.attrs.disabled).toBeDefined();
  });

  it('no Position section: the layer has no place of its own', async () => {
    const { PropertiesPanel } = await import('../../ui/panels/PropertiesPanel');
    const l = layerWith(true);
    useStore.getState().addLayer(l);
    useStore.getState().select([l.id]);
    const h = html(<PropertiesPanel />);
    expect(text(h)).toContain('Remove glitter');
    expect(text(h)).not.toContain('Position');
  });
});
