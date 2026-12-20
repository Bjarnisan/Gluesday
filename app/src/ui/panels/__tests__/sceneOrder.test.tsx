/**
 * The Render tab in impact order (ScenePanel): the sections by how much each changes the picture, Exposure before
 * Warmth, Evenness (right = more even) next to its readout, the Room's More fold, short mood chips, the light's
 * names and the one Distance control.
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
  return { data, sections: [] as string[] };
});

vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: { setInteracting: () => {}, prefetchCapturePrograms: () => () => {} } }));
vi.mock('../../../build/builder', () => ({ isPieceLayer: () => false }));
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
// record the id of every section in the order it is drawn
vi.mock('../controls', async (importOriginal) => {
  const m = await importOriginal<typeof import('../controls')>();
  return {
    ...m,
    Section: (p: Parameters<typeof m.Section>[0]) => {
      if (p.id) hoisted.sections.push(p.id);
      return m.Section(p);
    },
  };
});

import { useStore } from '../../../state/store';
import { createProject } from '../../../model/factory';
import { applyScenePreset, setEvenness } from '../scene/sceneOps';
import { ScenePanel, moodChipLabel } from '../scene/ScenePanel';

// These tests pin the ALL SETTINGS panel (every row, in order); Simple hides some rows by design (UI-79), covered by simpleSweep.test.tsx.
const html = (el: ReactElement) => renderToStaticMarkup(<LevelOverride level="all">{el}</LevelOverride>);
const unescape = (s: string) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const panel = () => unescape(html(<ScenePanel />));
const at = (h: string, text: string, from = 0) => h.indexOf(text, from);

beforeEach(() => {
  hoisted.data.clear();
  hoisted.sections.length = 0;
  useStore.getState().setProject(createProject(), { resetHistory: true });
});

describe('Render tab: section order', () => {
  it('Presets, Mood, Camera, Lights, Paper, Room', () => {
    panel();
    expect(hoisted.sections).toEqual(['scene-presets', 'scene-mood', 'scene-camera', 'scene-lights', 'scene-paper', 'scene-room']);
  });
});

describe('Render tab: Mood', () => {
  it('Exposure comes before the mood chips and Warmth, and reads as a percent change', () => {
    const h = panel();
    expect(at(h, '>Exposure<')).toBeGreaterThan(0);
    expect(at(h, '>Exposure<')).toBeLessThan(at(h, '>Warmth<'));
    expect(at(h, '>Exposure<')).toBeLessThan(at(h, '>Neutral<'));
    expect(h).toMatch(/>Exposure<\/span><span class="pk-slider-value">[+-]?\d+%</);
    expect(h).not.toContain(' EV');
  });

  it('the Device white balance chip is short; its tooltip keeps the full name', () => {
    const h = panel();
    expect(h).toContain('<span class="pk-chip-label">Device</span>');
    expect(h).not.toContain('Like the device<');
    expect(h).toContain('title="Like the real device');
  });

  it("a preset's own mood gets a short chip label with the full name in its tooltip", () => {
    applyScenePreset('cosy-fireside');
    const h = panel();
    expect(h).toContain('<span class="pk-chip-label">Fireside</span>');
    expect(h).not.toContain('Cosy fireside mood</span>');
    expect(h).toContain('title="Cosy fireside mood: colour grade +60%"');
  });

  it('moodChipLabel: the first word, else the last, else the whole name; never a label already taken', () => {
    expect(moodChipLabel('Candlelight', ['Frosty', 'Neutral'])).toBe('Candlelight');
    expect(moodChipLabel('Snowy day', ['Frosty'])).toBe('Snowy');
    expect(moodChipLabel('Cosy fireside', ['Frosty', 'Neutral', 'Cosy', 'Christmas warm'])).toBe('Fireside');
    expect(moodChipLabel('Cosy fireside', ['Cosy', 'Fireside'])).toBe('Cosy fireside');
  });
});

describe('Render tab: Lights', () => {
  it('Evenness runs Natural … Even, sits right under the "Across the card" readout and shows the evenness', () => {
    setEvenness(0.25);
    const h = panel();
    const readout = at(h, 'Across the card');
    const even = at(h, '>Evenness<', readout);
    expect(readout).toBeGreaterThan(0);
    expect(even).toBeGreaterThan(readout);
    // nothing but the readout's own text, its closing tag and the slider's opening markup lies between them
    expect(h.slice(readout, even)).not.toContain('sc-lights');
    expect(at(h, '>Natural<', even)).toBeGreaterThan(even);
    expect(at(h, '>Even<', even)).toBeGreaterThan(at(h, '>Natural<', even));
    // the thumb sits at 1 - the stored unevenness (0.25 drift: 0.75 even) and the readout is the evenness
    const slider = h.slice(even, even + 900);
    expect(slider).toMatch(/value="0\.75"/);
    expect(slider).toContain('>75%<');
    expect(slider).toContain('aria-valuetext="75 percent even"');
  });

  it('Evenness comes before the light list and the light editor', () => {
    const h = panel();
    expect(at(h, '>Evenness<')).toBeLessThan(at(h, 'aria-label="Lights"'));
    expect(at(h, '>Evenness<')).toBeLessThan(at(h, 'aria-label="Kind of light"'));
  });

  it('the light editor: kind, colour, distance, far away, strength, softness', () => {
    const h = panel();
    const kinds = at(h, 'aria-label="Kind of light"');
    const order = ['>Colour<', '>Distance<', 'Far away (like the sun)', '>Strength<', '>Softness<'].map((t) => at(h, t, kinds));
    expect(order.every((p) => p > kinds)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('one Distance control: the slider in the editor, no Distance number field next to the pad', () => {
    const h = panel();
    expect(h.match(/>Distance</g)).toHaveLength(1);
    expect(h).toContain('aria-label="Light direction (degrees)"');
    expect(h).toContain('aria-label="Light height (degrees)"');
  });

  it('the kinds of light are plain buttons with a pressed state, not a radio group', () => {
    const h = panel();
    const kinds = at(h, 'aria-label="Kind of light"');
    expect(h.slice(Math.max(0, kinds - 60), kinds + 40)).toContain('role="group"');
    expect(h).not.toContain('role="radiogroup" aria-label="Kind of light"');
    expect(h).not.toContain('role="radiogroup" aria-label="Room"');
  });

  it('percent readouts have no space before the sign', () => {
    expect(panel()).not.toMatch(/\d %/);
  });
});

describe('Render tab: Room', () => {
  it('rooms, Room light, Reflections, then the More fold with the room turn', () => {
    const h = panel();
    const room = at(h, 'aria-label="Room"');
    const light = at(h, '>Room light<', room);
    const refl = at(h, '>Reflections<', room);
    const more = at(h, 'sc-room-more', room);
    const turns = at(h, 'Room turns with the main light', room);
    expect(room).toBeGreaterThan(0);
    expect(light).toBeGreaterThan(room);
    expect(refl).toBeGreaterThan(light);
    expect(more).toBeGreaterThan(refl);
    expect(turns).toBeGreaterThan(more);
  });

  it('the fold is a closed <details> with a "More…" summary', () => {
    const h = panel();
    expect(h).toMatch(/<details class="sc-room-more"><summary[^>]*>.*More….*<\/summary>/);
    expect(h).not.toMatch(/<details class="sc-room-more" open/);
  });

  it('the tree lights live in the fold, with an honest hint, in rooms that have them', () => {
    applyScenePreset('christmas-evening');
    const h = panel();
    const more = at(h, 'sc-room-more');
    const trees = at(h, 'Tree lights in the room');
    expect(trees).toBeGreaterThan(more);
    expect(h).toContain('Shows only in shiny pieces (foil, glitter)');
  });

  it('the photographer stays above the fold', () => {
    applyScenePreset('christmas-evening');
    const h = panel();
    const photo = at(h, 'Photographer in the room');
    expect(photo).toBeGreaterThan(0);
    expect(photo).toBeLessThan(at(h, 'sc-room-more'));
  });
});

describe('Render tab: flat card note', () => {
  it('a flat style gets the note under the pad; a style with depth does not', () => {
    const note = 'Flat card: the light mostly sets the small edge shadows';
    useStore.getState().updateProject((d) => void (d.styleId = 'cutglue'));
    expect(panel()).toContain(note);
    useStore.getState().updateProject((d) => void (d.styleId = 'diorama'));
    expect(panel()).not.toContain(note);
  });
});
