/**
 * The Properties panel's order by impact and its fixes, read
 * from static markup (react-dom/server, no DOM library).
 * - sections: the kind section, then Paper, Cut, Position, Glue, Height (PROPS_SECTION_ORDER); Glue and Height start
 *   folded on flat styles;
 * - Paper: Print, Paper colour (photos only), Printed on, Age, Wrinkles; Cut: Margin (photos only), Cut with, Skill
 *   (full ladder names), Roughness, Holes (not for paper shapes), New wobble; Glue: Stuck down with, Mess, Lifted
 *   edges, Amount; Position: Size first;
 * - lettering (Letter height above the font grid, Align only with several lines), tape (Length, Colour, Width),
 *   glue smears (the brush under Paint more); several pieces: "mixed" readouts and the right note.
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

import { useStore } from '../../../state/store';
import { LevelOverride } from '../../level/useInterfaceLevel';
import type { InterfaceLevel } from '../../level/levels';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../../model/factory';
import type { Layer } from '../../../model/types';
import { PROPS_SECTION_ORDER, PropertiesPanel } from '../PropertiesPanel';
import { SKILL_LADDER } from '../../../model/skill';
import { autoBackingFor } from '../../../fonts/backings';
import { contrastRatio } from '../../../fonts/common';

// These tests pin the ALL SETTINGS panel (every row, in order); Simple hides some rows by design (UI-79), covered by simpleSweep.test.tsx.
const html = (el: ReactElement) => renderToStaticMarkup(<LevelOverride level="all">{el}</LevelOverride>);
/** Position of `>text<` (a label's text) in the markup, -1 when missing. */
const at = (h: string, text: string) => h.indexOf(`>${text}<`);
const inOrder = (h: string, ...texts: string[]) => {
  const pos = texts.map((t) => at(h, t));
  return pos.every((p) => p >= 0) && pos.every((p, i) => i === 0 || p > pos[i - 1]);
};
/** The markup of one section (from its class to the next section). */
function sectionOf(h: string, cls: string): string {
  const i = h.indexOf(`pp-section ${cls}`);
  if (i < 0) return '';
  const j = h.indexOf('pp-section ', i + 10);
  return h.slice(i, j < 0 ? undefined : j);
}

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
/** The interface level the panel renders at (the store's initial state is what a static render sees, so the level is forced). */
// All settings by default: this file pins the full panel (rows and order). Tests of what Simple hides set 'simple' (and simpleSweep.test.tsx).
let atLevel: InterfaceLevel = 'all';
const render = (ids: string[]) => {
  useStore.getState().select(ids);
  return html(
    <LevelOverride level={atLevel}>
      <PropertiesPanel />
    </LevelOverride>,
  );
};

beforeEach(() => {
  storage.data.clear();
  atLevel = 'all';
});

describe('section order (plan 1.1, P13)', () => {
  it('PROPS_SECTION_ORDER is paper, cut, position, glue, height', () => {
    expect([...PROPS_SECTION_ORDER]).toEqual(['paper', 'cut', 'position', 'glue', 'height']);
  });

  it.each([
    ['image', 'pp-image'],
    ['text', 'pp-text'],
    ['shape', 'pp-shape'],
  ] as const)('%s: the kind section, then Paper, Cut, Position, Glue, Height', (kind, kindCls) => {
    const L = setup('diorama'); // (Height shows in Simple on a depth style only)
    const id = kind === 'image' ? L.img.id : kind === 'text' ? L.txt.id : L.shp.id;
    const h = render([id]);
    const pos = [kindCls, 'pp-paper', 'pp-cut', 'pp-transform', 'pp-glue', 'pp-height'].map((c) => h.indexOf(`pp-section ${c}`));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
  });

  it('Glue and Height start folded on a flat style; open on diorama; a clicked caret wins', () => {
    atLevel = 'all';
    let L = setup('cutglue');
    let h = render([L.img.id]);
    expect(sectionOf(h, 'pp-glue')).toContain('is-collapsed');
    expect(sectionOf(h, 'pp-height')).toContain('is-collapsed');
    expect(h).not.toContain('>Mess<');
    expect(h).not.toContain('>Raised above the card<');
    // (UI-79: Mess is a more setting, hidden at Simple, so the fold test runs at All settings; the Simple rows are in simpleSweep.test.tsx)
    expect(sectionOf(h, 'pp-paper')).not.toContain('is-collapsed');
    L = setup('diorama');
    h = render([L.img.id]);
    expect(sectionOf(h, 'pp-glue')).not.toContain('is-collapsed');
    expect(h).toContain('>Mess<');
    expect(h).toContain('>Raised above the card<');
    // the user opened Glue on a flat style before: it stays open
    storage.data.set('pp-collapsed:glue', '0');
    L = setup('cutglue');
    h = render([L.img.id]);
    expect(sectionOf(h, 'pp-glue')).not.toContain('is-collapsed');
    expect(h).toContain('>Mess<');
  });
});

describe('Height in Simple (owner answer interface-height-simple)', () => {
  it('Simple: a depth style shows the Height section with its slider; a flat style does not show it at all', () => {
    atLevel = 'simple';
    let L = setup('diorama');
    let h = render([L.img.id]);
    expect(sectionOf(h, 'pp-height')).toContain('>Raised above the card<');
    expect(sectionOf(h, 'pp-height')).not.toContain('is-collapsed');
    L = setup('cutglue');
    h = render([L.img.id]);
    expect(h).not.toContain('pp-section pp-height');
    expect(h).not.toContain('>Raised above the card<');
  });

  it('All settings: Height is there on both, folded on the flat style; the skill never decides', () => {
    atLevel = 'all';
    let L = setup('cutglue');
    expect(render([L.img.id])).toContain('pp-section pp-height');
    L = setup('diorama');
    expect(sectionOf(render([L.img.id]), 'pp-height')).toContain('>Raised above the card<');
    // a master crafter and a beginner see the same on a flat style in Simple
    atLevel = 'simple';
    for (const skill of [0.05, 0.95]) {
      L = setup('cutglue');
      useStore.getState().updateProject((d) => {
        const t = d.layers.find((l) => l.id === L.img.id)!;
        t.look = { ...t.look, cut: { skill } };
      });
      expect(render([L.img.id])).not.toContain('pp-section pp-height');
    }
  });

  it('tape and glue smears have no Height section either way (as before)', () => {
    const L = setup('diorama');
    expect(render([L.tape.id])).not.toContain('pp-section pp-height');
    expect(render([L.glue.id])).not.toContain('pp-section pp-height');
  });
});
describe('photo: Paper, Cut, Glue, Position bodies (P2, P5, P10, P14)', () => {
  it('Paper: Print, Paper colour, Printed on, Age, Wrinkles; 3 paper columns; Age New … Old', () => {
    const L = setup('diorama');
    const h = render([L.img.id]);
    const s = sectionOf(h, 'pp-paper');
    expect(inOrder(s, 'Print', 'Paper colour', 'Printed on', 'Age', 'Wrinkles')).toBe(true);
    expect(s).toContain('repeat(3, minmax(0,1fr))');
    expect(inOrder(s, 'New', 'Old')).toBe(true);
  });

  it('Cut: Margin, Margin shows, Cut with, Skill, the five ladder stops, Roughness, Holes, New wobble', () => {
    const L = setup('diorama');
    const s = sectionOf(render([L.img.id]), 'pp-cut');
    expect(inOrder(s, 'Margin around the subject', 'Margin shows', 'Cut with', 'Skill', 'Roughness', 'Holes inside the shape', 'New wobble')).toBe(true);
    const stops = /<div class="pp-stops">(.*?)<\/div>/.exec(s)?.[1] ?? '';
    for (const st of SKILL_LADDER) expect(stops).toContain(`>${st.name}<`);
    expect(stops).not.toMatch(/>(Crafter|Master)</);
    expect(at(s, 'Skill')).toBeLessThan(s.indexOf('pp-stops'));
    expect(s.indexOf('pp-stops')).toBeLessThan(at(s, 'Roughness'));
    expect(s).not.toContain('>Re-cut<');
  });

  it('Glue: Stuck down with, Mess, Lifted edges, Amount (A dab … Lots); "Rubber cement"', () => {
    const L = setup('diorama');
    const s = sectionOf(render([L.img.id]), 'pp-glue');
    expect(inOrder(s, 'Stuck down with', 'Mess', 'Lifted edges', 'Amount')).toBe(true);
    expect(inOrder(s, 'A dab', 'Lots')).toBe(true);
    expect(s).toContain('>Rubber cement<');
  });

  it('Position: Size before X, Rotation with a hint; readouts in the panel style', () => {
    const L = setup('diorama');
    const h = render([L.img.id]);
    const s = sectionOf(h, 'pp-transform');
    expect(inOrder(s, 'Size', 'X', 'Y', 'Rotation', 'Flipped (mirror)')).toBe(true);
    expect(s).toContain('title="Turn the piece (or drag the round handle on the card)"');
    expect(s).toMatch(/class="pk-slider-value">-?\d+\.\d°</);
    expect(s).toContain('step="0.1" aria-label="Rotation"');
    // Height: two decimals below 1 mm (the engine mock says 0.15 mm)
    expect(sectionOf(h, 'pp-height')).toContain('≈ 0.15 mm incl. glue');
    // amounts as "NN%" (Wrinkles, Roughness)
    expect(sectionOf(h, 'pp-paper')).toMatch(/class="pk-slider-value">\d+%</);
    expect(sectionOf(h, 'pp-cut')).toMatch(/>Roughness<[\s\S]*?class="pk-slider-value">\d+%</);
  });

  it('Photo cut-out is one row: the button and the dpi', () => {
    const L = setup();
    const s = sectionOf(render([L.img.id]), 'pp-image');
    expect(s).toContain('pp-image-row');
    expect(s).toContain('Change the cut-out…');
    expect(s).toMatch(/\d+ dpi/);
    expect(s).not.toContain('<br');
  });
});

describe('lettering and paper shapes (P2, P3, P5, P28-P31)', () => {
  it('text and shapes: no margin controls and no Paper colour under Paper', () => {
    for (const k of ['txt', 'shp'] as const) {
      const L = setup('diorama');
      const h = render([L[k].id]);
      expect(h).not.toContain('>Margin around the subject<');
      expect(h).not.toContain('>Margin shows<');
      expect(sectionOf(h, 'pp-paper')).not.toContain('>Paper colour<');
    }
  });

  it('a paper shape has no Holes; lettering keeps it (letter counters)', () => {
    const L = setup('diorama');
    expect(render([L.shp.id])).not.toContain('>Holes inside the shape<');
    expect(render([L.txt.id])).toContain('>Holes inside the shape<');
  });

  it('Lettering: Letter height above the font grid; Align only with several lines; % and × readouts', () => {
    const L = setup();
    let s = sectionOf(render([L.txt.id]), 'pp-text');
    expect(at(s, 'Letter height')).toBeGreaterThan(0);
    expect(at(s, 'Letter height')).toBeLessThan(s.indexOf('Font —'));
    expect(s).not.toContain('>Align<');
    expect(s).not.toContain(' em<');
    expect(inOrder(s, 'Letter spacing', 'Wonkiness')).toBe(true);
    useStore.getState().updateProject((d) => {
      const t = d.layers.find((l) => l.id === L.txt.id);
      if (t && t.kind === 'text') t.text = 'A\nB';
    });
    s = sectionOf(render([L.txt.id]), 'pp-text');
    expect(inOrder(s, 'Line spacing', 'Letter spacing', 'Align', 'Wonkiness')).toBe(true);
    expect(s).toMatch(/>\d\.\d\d×</);
  });

  it('Backing: the caption "Behind each letter"', () => {
    const L = setup();
    const s = sectionOf(render([L.txt.id]), 'pp-text-backing');
    expect(s).toContain('>Behind each letter<');
  });
});

describe('tape and glue smears (P32, P33)', () => {
  it('Tape: Kind of tape, Length, Colour, Width', () => {
    const L = setup();
    const s = sectionOf(render([L.tape.id]), 'pp-tape');
    expect(inOrder(s, 'Kind of tape', 'Length', 'Colour', 'Width')).toBe(true);
    expect(s).toContain('title="How long the strip is (or drag its ends on the card)"');
  });

  it('Glue smears: caption "Glue", then the brush for new strokes under Paint more', () => {
    const L = setup();
    const s = sectionOf(render([L.glue.id]), 'pp-gluelayer');
    expect(inOrder(s, 'Glue', 'Paint more', 'Brush for new strokes')).toBe(true);
    expect(s).not.toContain('>Brush size<');
  });
});

describe('several pieces (P11, P17)', () => {
  it('a value that differs shows "mixed"; the note names paper, cut and glue', () => {
    const L = setup();
    useStore.getState().updateProject((d) => {
      const t = d.layers.find((l) => l.id === L.img.id)!;
      t.look = { ...t.look, cut: { skill: 0.9 } };
    });
    const h = render([L.img.id, L.shp.id]);
    expect(h).toContain('paper, cut and glue changes apply to all of them');
    expect(sectionOf(h, 'pp-cut')).toMatch(/>Skill<[\s\S]*?class="pk-slider-value">mixed</);
    expect(sectionOf(h, 'pp-cut')).toContain('aria-valuetext="mixed values"');
    // with a photo in the selection the margin stays
    expect(h).toContain('>Margin around the subject<');
  });

  it('every look slider has an accessible name, with or without the ↺ mark', () => {
    const L = setup('diorama');
    useStore.getState().updateProject((d) => {
      const t = d.layers.find((l) => l.id === L.img.id)!;
      t.look = { ...t.look, cut: { skill: 0.9 }, paper: { aging: 0.4 } };
    });
    const h = render([L.img.id]);
    for (const name of ['Skill', 'Roughness', 'Age', 'Wrinkles', 'Mess', 'Lifted edges', 'Amount', 'Margin around the subject']) {
      expect(h, name).toMatch(new RegExp(`<input type="range"[^>]*aria-label="${name}"`));
    }
    expect(h.match(/<input type="range"(?![^>]*aria-label=)[^>]*>/g) ?? []).toEqual([]);
    // an overridden Age keeps the ↺ mark next to its name; Skill has no mark any more (the Follow default / Custom chips say it)
    expect(h).toMatch(/class="pk-field-label">Age<span class="pp-ovr-dot" role="button" tabindex="0" aria-label="Follow the style again"/);
    expect(h).toMatch(/class="pk-field-label">Skill<\/span>/);
    expect(h).toMatch(/aria-checked="true"[^>]*><span class="pk-chip-label">Custom</);
  });

  it('tape and glue together: "drag them on the card", no "height changes"', () => {
    const L = setup();
    const h = render([L.tape.id, L.glue.id]);
    expect(h).toContain('drag them on the card to move them together');
    expect(h).not.toContain('height changes');
  });
});

describe('letter spacing and backing colour', () => {
  it('Letter spacing reads the real gap: the stored em times EM (1.4 letter heights), as a share of the letter height', () => {
    const L = setup();
    // the default 0.08 em is 11% of the letter height, not 8%
    expect(sectionOf(render([L.txt.id]), 'pp-text')).toMatch(/>Letter spacing<[\s\S]*?class="pk-slider-value">11%</);
    useStore.getState().updateProject((d) => {
      const t = d.layers.find((l) => l.id === L.txt.id);
      if (t && t.kind === 'text') t.letterSpacing = -0.1;
    });
    expect(sectionOf(render([L.txt.id]), 'pp-text')).toMatch(/>Letter spacing<[\s\S]*?class="pk-slider-value">-14%</);
  });

  it('the Backing colour swatch shows the colour the automatic backing really gets, not a fixed cream', () => {
    const L = setup();
    useStore.getState().updateProject((d) => {
      const t = d.layers.find((l) => l.id === L.txt.id);
      if (t && t.kind === 'text') t.backing = 'chip';
    });
    const { project } = useStore.getState();
    const text = project.layers.find((l) => l.id === L.txt.id)!;
    if (text.kind !== 'text') throw new Error('text layer expected');
    const auto = autoBackingFor(text, project);
    const s = sectionOf(render([L.txt.id]), 'pp-text-backing');
    expect(s).toContain(`--swatch:${auto}`);
    // it stands out from the card (the old cream swatch on a cream card did not)
    expect(contrastRatio(auto, project.background.color)).toBeGreaterThan(1.6);
    expect(s).toContain('title="Let the font pick');
  });

  it('a backing colour the user picked is shown as picked', () => {
    const L = setup();
    useStore.getState().updateProject((d) => {
      const t = d.layers.find((l) => l.id === L.txt.id);
      if (t && t.kind === 'text') {
        t.backing = 'outline';
        t.backingColor = '#123456';
      }
    });
    expect(sectionOf(render([L.txt.id]), 'pp-text-backing')).toContain('--swatch:#123456');
  });
});

// ---- every slider reads like its title: the right end is MORE of what the title says (UI-96, docs/SLIDERS.md) -------------
/** The markup of one slider (from its wrapper to the next slider), found by its accessible name. */
function sliderOf(h: string, name: string): string {
  const i = h.indexOf(`aria-label="${name}"`);
  if (i < 0) return '';
  const start = h.lastIndexOf('class="pk-slider ', i);
  const next = h.indexOf('class="pk-slider ', i);
  return h.slice(start, next < 0 ? undefined : next);
}
const endsOf = (s: string) => /<div class="pk-slider-ends"><span>([^<]*)<\/span><span>([^<]*)<\/span>/.exec(s)?.slice(1, 3);
const pctOf = (s: string) => Number(/--pct:([\d.]+)/.exec(s)?.[1]);

describe('every slider reads like its title (UI-96)', () => {
  it('Paper, Cut and Glue run low to high of their title, and the thumb sits at the stored amount', () => {
    const L = setup('diorama');
    useStore.getState().updateProject((d) => {
      const t = d.layers.find((l) => l.id === L.img.id)!;
      t.look = { ...t.look, cut: { roughness: 0.8 }, paper: { wrinkle: 0.7, aging: 0.1 }, glue: { type: 'glue-stick', mess: 0.9, lift: 0.3, amount: 0.6 } };
    });
    const h = render([L.img.id]);
    const rows: [string, [string, string], number][] = [
      ['Roughness', ['Clean', 'Ragged'], 0.8],
      ['Wrinkles', ['Flat', 'Crumpled'], 0.7],
      ['Age', ['New', 'Old'], 0.1],
      ['Mess', ['Neat', 'Messy'], 0.9],
      ['Lifted edges', ['Flat', 'Curling up'], 0.3],
      ['Amount', ['A dab', 'Lots'], 0.6],
    ];
    for (const [name, ends, stored] of rows) {
      const s = sliderOf(h, name);
      expect(endsOf(s), name).toEqual(ends);
      expect(pctOf(s), `${name}: the thumb is at the stored amount, not 1 minus it`).toBeCloseTo(stored, 5);
      expect(s, name).toContain(`>${Math.round(stored * 100)}%<`);
    }
  });

  it('Wonkiness runs Neat to Ransom note, the thumb at the stored jitter, spoken as percent wonky', () => {
    const L = setup();
    useStore.getState().updateProject((d) => {
      const t = d.layers.find((l) => l.id === L.txt.id);
      if (t && t.kind === 'text') t.jitter = 0.75;
    });
    const s = sliderOf(sectionOf(render([L.txt.id]), 'pp-text'), 'Wonkiness');
    expect(endsOf(s)).toEqual(['Neat', 'Ransom note']);
    expect(pctOf(s)).toBeCloseTo(0.75, 5);
    expect(s).toContain('aria-valuetext="75 percent wonky"');
    expect(s).toContain('Follow the style again');
  });

  it('Wonkiness follows skill until it is moved: the thumb shows what the hand does, without the changed mark', () => {
    const L = setup();
    const at = (skill: number) => {
      useStore.getState().updateProject((d) => void (d.pieceDefaults = { skill }));
      return sliderOf(sectionOf(render([L.txt.id]), 'pp-text'), 'Wonkiness');
    };
    expect(pctOf(at(0.5))).toBeCloseTo(0.367, 2);
    expect(pctOf(at(1))).toBe(0);
    expect(at(0.5)).not.toContain('Follow the style again');
  });

  it('Dot size: right = bigger dots; the thumb and the number are the dot pitch in mm (25.4 / lines per inch)', () => {
    const L = setup('diorama');
    const at = (lpi: number) => {
      useStore.getState().updateProject((d) => {
        const t = d.layers.find((l) => l.id === L.img.id)!;
        t.look = { ...t.look, paper: { printMode: 'halftone', halftoneLpi: lpi } };
      });
      return sliderOf(render([L.img.id]), 'Dot size');
    };
    const coarse = at(30);
    const fine = at(150);
    expect(endsOf(coarse)).toEqual(['Fine dots', 'Big dots']);
    expect(coarse).toContain('min="0.16933333333333334"');
    expect(coarse).toContain('max="1.27"');
    expect(coarse).toContain('step="0.01"');
    expect(coarse).toContain('>0.85 mm<'); // 25.4 / 30
    expect(coarse).toContain('aria-valuetext="0.85 millimetres"');
    expect(fine).toContain('>0.17 mm<');
    expect(pctOf(fine)).toBeCloseTo(0, 5);
    // bigger dots are further right: 30 lines per inch sits right of 100
    expect(pctOf(coarse)).toBeGreaterThan(pctOf(at(100)));
    expect(pctOf(at(20))).toBeCloseTo(1, 2); // the biggest dots sit on the last grid step, 0.06% short of the end
    // the slider exists only for a halftone print
    useStore.getState().updateProject((d) => {
      const t = d.layers.find((l) => l.id === L.img.id)!;
      t.look = { ...t.look, paper: { printMode: 'inkjet' } };
    });
    expect(render([L.img.id])).not.toContain('>Dot size<');
  });
});