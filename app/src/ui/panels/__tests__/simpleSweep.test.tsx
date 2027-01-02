/**
 * The Simple interface sweep of the right panel (ledger UI-79 to UI-86): what the Properties panel, the Style tab and the
 * Render tab render at Simple and at All settings, read from static markup (no DOM). Simple hides the `more` rows behind
 * one chip per section and the `all` rows behind the panel footnote; All settings shows every row and no chip.
 * Plain-word and order rules: Simple order = All order minus the hidden rows.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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

vi.mock('../../../engine/Engine', () => ({
  effectiveElevationMm: () => 0.15,
  engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, setInteracting: () => {}, prefetchCapturePrograms: () => () => {} },
}));
vi.mock('../../../build/builder', () => ({ isPieceLayer: (l: { kind: string }) => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape' }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));
vi.mock('../../menus/actions', () => ({ setRenderView: () => {} }));
// zustand renders the store's INITIAL state on the server (getServerSnapshot): read the current state instead
vi.mock('../../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../../state/store')>();
  const real = m.useStore;
  const hook = ((sel?: (s: ReturnType<typeof real.getState>) => unknown) => (sel ? sel(real.getState()) : real.getState())) as typeof real;
  Object.assign(hook, real);
  return { ...m, useStore: hook };
});

import { useStore } from '../../../state/store';
import { LevelOverride } from '../../level/useInterfaceLevel';
import type { InterfaceLevel } from '../../level/levels';
import { USED_PRINTS } from '../../../model/usedPrint';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../../model/factory';
import type { Layer } from '../../../model/types';
import { PropertiesPanel } from '../PropertiesPanel';
import { StylePanel } from '../StylePanel';
import { ScenePanel } from '../scene/ScenePanel';

const unescape = (s: string) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const at = (level: InterfaceLevel, el: ReactElement) => unescape(renderToStaticMarkup(<LevelOverride level={level}>{el}</LevelOverride>));
/** Is this label on screen? (a label's text sits between tags) */
const has = (h: string, label: string) => h.includes(`>${label}<`);
/**
 * How many more settings each section has at All settings = what its chip counts at Simple. (Static markup never runs the
 * layout effects that draw the chip and the footnote, so those are read from the All markup and unit-tested in level/.)
 */
const moreByScope = (all: string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const m of all.matchAll(/data-level="more"[^>]*data-level-scope="([^"]+)"/g)) out[m[1]] = (out[m[1]] ?? 0) + 1;
  return out;
};

function setup(styleId = 'cutglue') {
  const p = createProject({ styleId });
  const img = createImageLayer(p, { sourceAssetId: 'a_src', maskAssetId: 'a_mask', crop: { x: 0, y: 0, w: 800, h: 600 }, name: 'Tree' });
  const txt = createTextLayer(p, 'NOEL');
  const shp = createShapeLayer(p, 'star');
  const tape = createTapeLayer(p, 300, 300);
  const glue = createGlueLayer(p);
  const layers: Layer[] = [img, txt, shp, tape, glue];
  useStore.getState().setProject({ ...p, layers }, { resetHistory: true });
  return { img, txt, shp, tape, glue };
}
const props = (level: InterfaceLevel, id: string) => {
  useStore.getState().select([id]);
  return at(level, <PropertiesPanel />);
};

beforeEach(() => {
  hoisted.data.clear();
  useStore.getState().setProject(createProject(), { resetHistory: true });
});

describe('Properties: a photo (UI-85)', () => {
  it('Simple shows the first-card settings in the order of All settings and hides the polish rows behind a chip', () => {
    const L = setup();
    const s = props('simple', L.img.id);
    const a = props('all', L.img.id);
    const basic = ['Change the cut-out…', 'Printed on', 'Margin around the subject', 'Cut with', 'Skill', 'Rotation', 'Size', 'Stuck down with'];
    for (const l of basic) expect(has(s, l) || s.includes(l), `${l} at Simple`).toBe(true);
    const pos = basic.map((l) => s.indexOf(l));
    expect(pos.every((p) => p >= 0)).toBe(true);
    for (const l of ['Paper colour', 'Age', 'Wrinkles', 'Margin shows', 'Roughness', 'Holes inside the shape', 'New wobble', 'Straighten', 'Over the card’s edge']) {
      expect(has(s, l) || s.includes(`>${l}`), `${l} hidden at Simple`).toBe(false);
      expect(has(a, l) || a.includes(l), `${l} at All settings`).toBe(true);
    }
    // what the chips count (Paper: Print, Paper colour, Age, Wrinkles; Cut: Margin shows, Roughness, Holes, New wobble; Position: X and Y, Flip and Straighten, Over the card's edge)
    expect(moreByScope(a)).toMatchObject({ paper: 4, cut: 4, transform: 3 });
  });

  it('Photo colour (CLR-08): Brightness, Contrast, Colour at Simple; the other four behind the chip; Reset only once something changed', () => {
    const L = setup();
    const s = props('simple', L.img.id);
    const a = props('all', L.img.id);
    for (const l of ['Brightness', 'Contrast', 'Colour']) expect(has(s, l), `${l} at Simple`).toBe(true);
    for (const l of ['Warmth', 'Shadows', 'Highlights', 'Colour cast']) {
      expect(has(s, l), `${l} hidden at Simple`).toBe(false);
      expect(has(a, l), `${l} at All settings`).toBe(true);
    }
    expect(moreByScope(a)['photo-colour']).toBe(4);
    expect(a).not.toContain('Reset colours');
    const img = useStore.getState().project.layers.find((l) => l.id === L.img.id)!;
    (img as typeof L.img).photoAdjust = { v: 1, brightness: 20 };
    expect(props('simple', L.img.id)).toContain('Reset colours');
  });

  it('opening the chip of a section shows its extra rows (the peek) and nothing else', () => {
    const L = setup();
    useStore.getState().select([L.img.id]);
    const h = unescape(renderToStaticMarkup(<LevelOverride level="simple" peeked={['paper']}><PropertiesPanel /></LevelOverride>));
    expect(has(h, 'Age')).toBe(true);
    expect(has(h, 'Wrinkles')).toBe(true);
    expect(has(h, 'Roughness')).toBe(false); // the Cut chip is still closed
  });

  it('Simple does not show the Height section on a flat style (a whole section named in the footnote); All settings does', () => {
    const L = setup();
    expect(props('simple', L.img.id)).not.toContain('pp-section pp-height');
    expect(props('all', L.img.id)).toContain('pp-section pp-height');
  });
});

describe('Properties: lettering, shapes, tape and glue (UI-85)', () => {
  it('a shape of gift wrap has no more at Simple than one of any other paper; what it is printed with is behind the chip, plain first', () => {
    const L = setup(), rows = (h: string): number => (h.match(/class="lv-setting"/g) ?? []).length;
    const on = (type: 'construction' | 'wrapping' | 'newspaper' | 'magazine') => {
      const q = useStore.getState().project;
      useStore.getState().setProject({ ...q, layers: q.layers.map((l) => (l.id === L.shp.id ? { ...l, look: { paper: { type } } } : l)) } as typeof q, { resetHistory: true });
      return { simple: props('simple', L.shp.id), all: props('all', L.shp.id) };
    };
    const other = on('construction'), wrap = on('wrapping');
    expect(rows(wrap.simple)).toBe(rows(other.simple));
    expect(has(wrap.simple, 'Printed with')).toBe(false);
    expect(has(other.all, 'Printed with')).toBe(false);
    expect(has(wrap.all, 'Printed with')).toBe(true);
    expect(moreByScope(wrap.all).paper).toBe(moreByScope(other.all).paper + 1);
    useStore.getState().select([L.shp.id]);
    expect(has(unescape(renderToStaticMarkup(<LevelOverride level="simple" peeked={['paper']}><PropertiesPanel /></LevelOverride>)), 'Printed with')).toBe(true);
    expect(USED_PRINTS[0]).toBe('plain');
    // (a page of a newspaper or a magazine: the same row, with its own two choices)
    for (const type of ['newspaper', 'magazine'] as const) {
      const page = on(type);
      expect(has(page.simple, 'Printed with'), type).toBe(false);
      expect(has(page.all, 'Printed with'), type).toBe(true);
      expect(has(page.all, 'Columns, headlines, a picture'), type).toBe(true);
      expect(has(page.all, 'Glad words'), type).toBe(false);
    }
    expect(has(wrap.all, 'Columns, headlines, a picture')).toBe(false);
  });

  it('lettering: text, font and letter height at Simple; Letter spacing, Wonkiness and the Backing rows only behind a chip or All', () => {
    const L = setup();
    const s = props('simple', L.txt.id);
    for (const l of ['Letter height', 'Cut with', 'Skill', 'Printed on', 'Rotation', 'Size']) expect(s.includes(l), l).toBe(true);
    const a = props('all', L.txt.id);
    for (const l of ['Letter spacing', 'Wonkiness']) {
      expect(has(s, l), `${l} hidden at Simple`).toBe(false);
      expect(has(a, l), `${l} at All settings`).toBe(true);
    }
    expect(a.indexOf('Letter height')).toBeLessThan(a.indexOf('Letter spacing'));
  });

  it('a paper shape: shape and colour at Simple; Roughness and New wobble behind the chip', () => {
    const L = setup();
    const s = props('simple', L.shp.id);
    expect(s).toContain('Paper colour');
    expect(has(s, 'Roughness')).toBe(false);
    expect(has(props('all', L.shp.id), 'Roughness')).toBe(true);
    // what it is made of is shown for every kind of piece (UI-85); how it is printed and its glue are behind a chip (budget 8)
    expect(has(s, 'Printed on')).toBe(true);
    for (const l of ['Print', 'Stuck down with', 'W', 'H']) expect(has(s, l), `${l} hidden at Simple`).toBe(false);
    expect(has(props('all', L.shp.id), 'Printed on')).toBe(true);
    expect(props('all', L.shp.id)).toContain('pp-glue'); // (the Glue section starts folded on a flat style, so its rows are not drawn)
    expect(s).toContain('Rotation');
  });

  it('tape: kind, length, colour and width are all basic; only the position details are not', () => {
    const L = setup();
    const s = props('simple', L.tape.id);
    for (const l of ['Kind of tape', 'Length', 'Colour', 'Width', 'Rotation']) expect(s.includes(l), l).toBe(true);
    expect(has(s, 'Straighten')).toBe(false);
    expect(has(props('all', L.tape.id), 'Straighten') || props('all', L.tape.id).includes('Straighten')).toBe(true);
  });

  it('a glue smear: Paint more, Clear and the brush are basic; the Position section is All settings only', () => {
    const L = setup();
    const s = props('simple', L.glue.id);
    expect(s).toContain('Paint more');
    expect(s).toContain('Clear');
    expect(s).toContain('Brush for new strokes');
    expect(s).not.toContain('pp-transform');
    expect(props('all', L.glue.id)).toContain('pp-transform');
  });
});

describe('the surface of card stock (PAP-079)', () => {
  const on = (type: 'cardstock' | 'cardstock-ribbed' | 'kraft') => {
    const L = setup();
    useStore.getState().updateProject((d) => {
      d.background.paper.type = type;
      const l = d.layers.find((q) => q.id === L.shp.id)!;
      l.look = { ...l.look, paper: { ...l.look.paper, type } };
    });
    return L.shp.id;
  };
  it('is offered for a piece and for the card of card stock from More on, and for no other paper; Simple does not show it', () => {
    for (const type of ['cardstock', 'cardstock-ribbed'] as const) {
      const id = on(type);
      for (const h of [props('all', id), at('all', <StylePanel />)]) {
        expect(h).toContain('aria-label="Surface of the cardstock"');
        for (const l of ['Smooth', 'Ribbed', 'Canvas']) expect(has(h, l), l).toBe(true);
      }
      expect(props('simple', id)).not.toContain('Surface of the cardstock');
      // card stock with ribs is still card stock in the list
      expect(has(props('all', id), 'Cardstock')).toBe(true);
    }
    const kraft = on('kraft');
    expect(props('all', kraft)).not.toContain('Surface of the');
    expect(at('all', <StylePanel />)).not.toContain('Surface of the');
  });
});

describe('Style tab (UI-86)', () => {
  it('Simple: the project style cards, the card colour and picture; Card paper, Age, Wrinkles, Card edge and the post behind a chip', () => {
    setup();
    const s = at('simple', <StylePanel />);
    const a = at('all', <StylePanel />);
    for (const l of ['Card shape', 'Card colour', 'Picture printed on the card']) expect(s.includes(l), l).toBe(true);
    for (const l of ['Card paper', 'Age', 'Wrinkles', 'Card edge', 'Pieces over the edge']) {
      expect(has(s, l), `${l} hidden at Simple`).toBe(false);
      expect(a.includes(l), `${l} at All settings`).toBe(true);
    }
    expect(s).not.toContain('Send it through the post');
    expect(a).toContain('Send it through the post');
    expect(moreByScope(a)['style-bg']).toBe(6);
    // budget 7 (firstcard.mjs): "Reset all pieces to style" is behind the chip until a piece was changed by hand
    expect(s).not.toContain('Reset all pieces to style');
    expect(a).toContain('Reset all pieces to style');
  });
});

describe('Render tab (UI-86)', () => {
  it('Simple: presets, mood, camera and the table; the lights, paper and room are a header plus a chip each', () => {
    setup();
    const s = at('simple', <ScenePanel />);
    const a = at('all', <ScenePanel />);
    for (const l of ['Exposure', 'Warmth', 'Vignette', 'Noise', 'Table']) expect(has(s, l), l).toBe(true);
    for (const l of ['Evenness', 'Room light', 'Reflections', 'Paper texture', 'Handling marks', 'Edge shadow', 'Edge fibres', 'Strength', 'Softness']) {
      expect(has(s, l), `${l} hidden at Simple`).toBe(false);
      expect(has(a, l), `${l} at All settings`).toBe(true);
    }
    const more = moreByScope(a);
    for (const id of ['scene-lights', 'scene-paper', 'scene-room']) expect(more[id], `${id} is a header plus a chip`).toBeGreaterThanOrEqual(2);
    // Simple has no settings of its own in those three sections: the chip is their only content
    expect(s.match(/data-level="simple"[^>]*data-level-scope="(scene-lights|scene-paper|scene-room)"/g)).toBeNull();
  });

  it('the chip and the old More fold never show at the same level (A5)', () => {
    setup();
    const s = at('simple', <ScenePanel />);
    const a = at('all', <ScenePanel />);
    expect(s).not.toContain('sc-room-more');
    expect(s).not.toContain('sc-more-btn');
    expect(a).toContain('sc-room-more');
  });
});
