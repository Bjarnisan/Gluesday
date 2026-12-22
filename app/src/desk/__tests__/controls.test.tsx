/** The broom, the menus and the commands behind them (DOC-187, DOC-196, DOC-202 to DOC-205). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k) },
    configurable: true, writable: true,
  });
  return data;
});
vi.mock('../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: { builder: { latest: () => undefined, onBuilt: () => () => undefined }, setView: () => undefined } }));

import { createProject, createShapeLayer } from '../../model/factory';
import type { Project } from '../../model/types';
import { useStore } from '../../state/store';
import { cardItems } from '../../ui/viewport/ContextMenu';
import { zoomToFit } from '../../ui/viewport/viewActions';
import { currentWorkSurface } from '../../ui/viewport/workSurfaceView';
import { cardBounds, deskScene, sceneBox } from '../scene';
import { getPileUp, PILE_UP_KEY, setPileUp, startDesk, stopDesk } from '../session';
import { cleanUp, deskItems, showWholeDesk, tidyItems, tidyUp, togglePileUp, toggleSwitch, wholeDeskItem } from '../ui/actions';
import { DeskBroom, NOTE_MS } from '../ui/DeskBroom';
import { DeskLayer, deskViewOf, sameForDesk } from '../ui/DeskLayer';
import type { MenuItem } from '../../ui/menus/NotepadMenu';

const st = () => useStore.getState();
const work = (n = 3) => {
  for (let i = 0; i < n; i++) st().addLayer(createShapeLayer(st().project, i % 2 ? 'star' : 'heart'));
};
/** Server rendering reads a store's initial state. */
function html(node: React.ReactNode): string {
  const init = useStore.getInitialState() as { project: Project };
  const was = init.project;
  init.project = st().project;
  try {
    return renderToStaticMarkup(node);
  } finally {
    init.project = was;
  }
}
const labels = (items: MenuItem[]) => items.filter((i) => !i.separator).map((i) => i.label);
const get = (items: MenuItem[], label: string) => items.find((i) => i.label === label)!;

beforeEach(() => {
  setPileUp(true);
  storage.clear();
  st().setProject(createProject(), { resetHistory: true });
  startDesk();
});
afterEach(() => stopDesk());

describe('DOC-205 the broom', () => {
  it('is there only while scraps are on the desk', () => {
    expect(html(<DeskBroom />)).toBe('');
    work();
    const h = html(<DeskBroom />);
    expect(h).toContain('aria-label="Tidy up the desk"');
    expect(h).toContain('aria-haspopup="menu"');
    cleanUp();
    expect(html(<DeskBroom />)).toBe('');
  });
  it('both of its parts are buttons, so the keyboard reaches them', () => {
    work();
    expect(html(<DeskBroom />).match(/<button type="button"/g)).toHaveLength(2);
  });
  it('the first scraps ever bring a note for 6 s, later ones do not', () => {
    work();
    expect(NOTE_MS).toBe(6000);
    expect(html(<DeskBroom />)).toContain('Your scraps land on the desk');
    storage.set('gluesday.deskNote', '1');
    expect(html(<DeskBroom />)).not.toContain('Your scraps land on the desk');
  });
  it('the desk itself is decoration: hidden from assistive tech', () => {
    expect(html(<DeskLayer />)).toMatch(/<canvas[^>]*aria-hidden="true"/);
  });
});

describe('DOC-205 the menus', () => {
  it('the right-click menu beside the card starts with the desk; on the card it does not mention it', () => {
    work();
    const p = st().project;
    expect(labels(cardItems(p, [-50, 100])).slice(0, 7)).toEqual(['The desk', 'Tidy up the desk', 'Clean the desk', 'Show the whole desk', 'Keep it tidy as I go', 'I cut with my left hand', 'Let scraps pile up']);
    expect(labels(cardItems(p, [100, 100]))).not.toContain('Tidy up the desk');
    expect(labels(cardItems(p, [100, 100]))[0]).toBe('The card');
  });
  it('with a clean desk the commands are greyed out and the switches still work', () => {
    const items = deskItems(st().project);
    for (const l of ['Tidy up the desk', 'Clean the desk', 'Show the whole desk']) expect(get(items, l).disabled).toBe(true);
    get(items, 'I cut with my left hand').action!();
    expect(st().project.desk).toEqual({ v: 1, events: [], left: true });
    expect(get(deskItems(st().project), 'I cut with my left hand').checked).toBe(true);
    work();
    expect(tidyItems(st().project).every((i) => !i.disabled)).toBe(true);
    expect(wholeDeskItem(st().project).disabled).toBe(false);
  });
});

describe('DOC-187 / DOC-202 the commands', () => {
  it('each is one undo step with its own name; doing it twice adds none', () => {
    work();
    const n = st().past.length, was = st().project.desk;
    tidyUp();
    expect(st().past.length).toBe(n + 1);
    expect(st().past.at(-1)!.label).toBe('Tidy up the desk');
    tidyUp();
    expect(st().past.length).toBe(n + 1);
    cleanUp();
    expect(st().past.length).toBe(n + 2);
    expect(st().past.at(-1)!.label).toBe('Clean the desk');
    expect(deskScene(st().project).scraps).toHaveLength(0);
    st().undo();
    st().undo();
    expect(st().project.desk).toEqual(was);
  });
  it('they never touch the pieces', () => {
    work();
    const l = st().project.layers;
    tidyUp();
    cleanUp();
    expect(st().project.layers).toBe(l);
  });
});

describe('DOC-203 the switches', () => {
  it("'Keep it tidy as I go' is off by default and kept with the card", () => {
    expect(get(deskItems(st().project), 'Keep it tidy as I go').checked).toBe(false);
    toggleSwitch('auto', 'Keep it tidy as I go');
    expect(st().project.desk?.auto).toBe(true);
    toggleSwitch('auto', 'Keep it tidy as I go');
    expect('desk' in st().project).toBe(false);
  });
  it("'Let scraps pile up' is on by default, remembered by the app, and off hides the desk but keeps it in the card", () => {
    expect(getPileUp()).toBe(true);
    work();
    const was = st().project.desk;
    togglePileUp();
    expect(storage.get(PILE_UP_KEY)).toBe('0');
    expect(html(<DeskBroom />)).toBe('');
    work();
    expect(st().project.desk).toBe(was);
    togglePileUp();
    expect(html(<DeskBroom />)).not.toBe('');
  });
});

describe('DOC-204 the view', () => {
  it('Fit card is the same with and without scraps; Show the whole desk holds every scrap', () => {
    const view = () => (({ zoom, panX, panY }) => ({ zoom, panX, panY }))(st().ui);
    zoomToFit();
    const clean = view();
    work(6);
    zoomToFit();
    expect(view()).toEqual(clean);
    st().removeLayers(st().project.layers.map((l) => l.id)); // (their outlines are kept now: the fake engine builds nothing)
    zoomToFit();
    expect(view()).toEqual(clean);
    expect(deskScene(st().project).scraps.length).toBeGreaterThan(10);
    showWholeDesk();
    const v = view();
    expect(v.zoom).toBeLessThanOrEqual(clean.zoom);
    const b = sceneBox(deskScene(st().project)), k = (st().project.canvas.dpi / 25.4) * v.zoom;
    expect(b.x0 * k + v.panX).toBeGreaterThanOrEqual(0);
    expect(b.y0 * k + v.panY).toBeGreaterThanOrEqual(0);
    expect(b.x1 * k + v.panX).toBeLessThanOrEqual(800);
    expect(b.y1 * k + v.panY).toBeLessThanOrEqual(600);
  });
});

describe('DOC-196 the left hand', () => {
  it('turns the scraps and the free side of the mat round together', () => {
    expect(currentWorkSurface().scrapLane.side).toBe('right');
    toggleSwitch('left', 'I cut with my left hand');
    expect(currentWorkSurface().scrapLane.side).toBe('left');
    expect(cardBounds(st().project).hand).toBe('left');
  });
});

describe('the drawing', () => {
  it('a drag does not work the desk out again; a new cut, a resize and another skill do', () => {
    work();
    const p = st().project, id = p.layers[0].id;
    const after = (fn: () => void) => {
      st().setProject(p);
      fn();
      return sameForDesk(p, st().project);
    };
    expect(after(() => st().updateLayer(id, (l) => { l.transform.x += 40; l.transform.rotation = 1; }))).toBe(true);
    expect(after(() => st().updateLayer(id, (l) => { l.transform.scale = 2; }))).toBe(false);
    expect(after(() => st().updateLayer(id, (l) => { l.look.cut = { ...l.look.cut, tool: 'torn' }; }))).toBe(false);
    expect(after(() => st().updateProject((d) => { d.pieceDefaults = { ...d.pieceDefaults, skill: 1 }; }))).toBe(false);
  });
  it('the painter gets the desk light of the renderer and keeps off the card', () => {
    const v = deskViewOf(st().project, { zoom: 0.5, panX: 10, panY: 20 }, { w: 800, h: 600 }, 2, true);
    expect(v.pxPerMm).toBeCloseTo((0.5 * st().project.canvas.dpi) / 25.4, 6);
    expect(v.light.dir[2]).toBeGreaterThan(0);
    for (const c of v.light.rgb) expect(c).toBeGreaterThan(0.5);
    expect(v.keepOut!.x0).toBeLessThanOrEqual(0);
    expect(v.keepOut!.x1).toBeGreaterThanOrEqual(cardBounds(st().project).w - 1e-6);
  });
});
