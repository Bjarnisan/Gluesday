/**
 * UI audit (impl-panels, P19-P21, P39-P40, P45, P49): keyboard and screen-reader basics of the panel controls, read
 * from static markup.
 * - a collapsible section's caret is a real button with aria-expanded; `defaultCollapsed` folds it until the user
 *   clicks the caret (the stored choice wins);
 * - the override mark (↺) is in the Tab order and named; a NumField is named "X (mm)";
 * - the layer list is a listbox with one tabbable row; the Card row is a button;
 * - the toolbar's "?" is a button; a capture control with a `disabled` reason is greyed out with the reason as hint.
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

vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, setInteracting: () => {} } }));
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
import { createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../../model/factory';
import { NumField, OvrLabel, Section, numFieldName } from '../controls';
import { LayersPanel } from '../LayersPanel';
import { Toolbar } from '../Toolbar';
import { CaptureControl, disabledReason } from '../scene/CaptureControls';
import type { CameraLayout, CapControl } from '../scene/captureUi';

const html = (el: ReactElement) => renderToStaticMarkup(el);
const noop = () => {};

beforeEach(() => storage.data.clear());

describe('Section caret (P19)', () => {
  it('is a real button with aria-expanded', () => {
    const h = html(
      <Section title="Cut" id="cut" collapsible>
        <p>body</p>
      </Section>,
    );
    expect(h).toContain('<button type="button" class="pp-sec-toggle" aria-expanded="true"');
    expect(h).toContain('<p>body</p>');
  });

  it('defaultCollapsed folds it while nothing is stored; a stored choice wins', () => {
    let h = html(
      <Section title="Glue" id="glue" collapsible defaultCollapsed>
        <p>body</p>
      </Section>,
    );
    expect(h).toContain('aria-expanded="false"');
    expect(h).toContain('is-collapsed');
    expect(h).not.toContain('<p>body</p>');
    storage.data.set('pp-collapsed:glue', '0');
    h = html(
      <Section title="Glue" id="glue" collapsible defaultCollapsed>
        <p>body</p>
      </Section>,
    );
    expect(h).toContain('aria-expanded="true"');
    expect(h).toContain('<p>body</p>');
    storage.data.set('pp-collapsed:cut', '1');
    h = html(
      <Section title="Cut" id="cut" collapsible>
        <p>body</p>
      </Section>,
    );
    expect(h).toContain('aria-expanded="false"');
  });
});

describe('override mark and NumField (P20, P21)', () => {
  it('the ↺ mark is in the Tab order and named', () => {
    const h = html(<OvrLabel text="Skill" overridden onReset={noop} />);
    expect(h).toContain('tabindex="0"');
    expect(h).toContain('aria-label="Follow the style again"');
    expect(h).toContain('role="button"');
    expect(html(<OvrLabel text="Skill" />)).not.toContain('pp-ovr-dot');
  });

  it('NumField is named by its label and unit', () => {
    expect(html(<NumField label="X" suffix="mm" value={12.5} onChange={noop} />)).toContain('aria-label="X (mm)"');
    expect(html(<NumField label="Direction" value={45} onChange={noop} ariaLabel="Light direction (degrees)" />)).toContain('aria-label="Light direction (degrees)"');
    expect(numFieldName('W')).toBe('W');
    expect(numFieldName(<b>W</b>, 'mm')).toBeUndefined();
  });
});

describe('Layers list (P39, P40, P42)', () => {
  it('a listbox with exactly one tabbable row; the Card row is a button', () => {
    const p = createProject();
    const layers = [createShapeLayer(p, 'star'), createTextLayer(p, 'NOEL'), createTapeLayer(p, 200, 200)];
    useStore.getState().setProject({ ...p, layers }, { resetHistory: true });
    useStore.getState().select([layers[1].id]);
    const h = html(<LayersPanel />);
    expect(h).toContain('role="listbox"');
    expect(h).toContain('aria-multiselectable="true"');
    expect(h.match(/role="option"/g)).toHaveLength(3);
    expect(h.match(/role="option"[^>]*tabindex="0"|tabindex="0"[^>]*role="option"/g)).toHaveLength(1);
    // the tabbable row is the selected one
    expect(new RegExp(`aria-selected="true" tabindex="0"[^>]*data-layer-id="${layers[1].id}"`).test(h)).toBe(true);
    expect(h).toMatch(/class="lp-card-row" role="button" tabindex="0"/);
    // the card row is not inside the listbox
    expect(h.indexOf('lp-card-row')).toBeGreaterThan(h.lastIndexOf('role="option"'));
    // the ▲ / ▼ buttons are out of the Tab order; one shortcut style
    expect(h).toContain('tabindex="-1" aria-label="Raise piece"');
    expect(h).toContain('aria-label="Duplicate (Ctrl+D)"');
    expect(h).toContain('aria-label="Bring forward (])"');
  });

  it('nothing selected: the top row is the tabbable one', () => {
    const p = createProject();
    const layers = [createShapeLayer(p, 'star'), createTextLayer(p, 'NOEL')];
    useStore.getState().setProject({ ...p, layers }, { resetHistory: true });
    useStore.getState().select([]);
    const h = html(<LayersPanel />);
    expect(new RegExp(`tabindex="0"[^>]*data-layer-id="${layers[1].id}"`).test(h)).toBe(true);
  });
});

describe('Toolbar help mark (P45)', () => {
  it('is a button named after the tool hint', () => {
    useStore.getState().setUi({ tool: 'select' });
    const h = html(<Toolbar />);
    expect(h).toMatch(/<button type="button" class="tb-help" title="[^"]+" aria-label="Help: [^"]+">\?<\/button>/);
  });
});

describe('capture controls with a reason to be off (P49)', () => {
  const L = {} as CameraLayout;
  const slider = { kind: 'slider', id: 'focus', label: 'Focus', value: 0.5, min: 0, max: 1, step: 0.01, hint: 'Where it is sharp', patch: () => ({}) };

  it('disabledReason reads a non-empty string only', () => {
    expect(disabledReason({ disabled: 'Turn up Depth of field first' })).toBe('Turn up Depth of field first');
    expect(disabledReason({ disabled: '' })).toBeUndefined();
    expect(disabledReason({ disabled: true })).toBeUndefined();
    expect(disabledReason({})).toBeUndefined();
  });

  it('a slider with a reason is disabled and says why; without one it is as before', () => {
    const off = html(<CaptureControl L={L} ctl={{ ...slider, disabled: 'Turn up Depth of field first' } as unknown as CapControl} />);
    expect(off).toContain('is-disabled');
    expect(off).toContain('title="Turn up Depth of field first"');
    expect(off).toMatch(/<input type="range"[^>]*disabled=""/);
    const on = html(<CaptureControl L={L} ctl={slider as unknown as CapControl} />);
    expect(on).not.toContain('is-disabled');
    expect(on).toContain('title="Where it is sharp"');
  });

  it('chips with a reason: every option is off and carries the reason', () => {
    const chips = { kind: 'chips', id: 'lid', label: 'Lid', value: 'open', columns: 2, hint: 'h', options: [{ value: 'open', label: 'Open', hint: 'a' }, { value: 'closed', label: 'Closed', hint: 'b' }], patch: () => ({}), disabled: 'Show the scanner bed first' };
    const h = html(<CaptureControl L={L} ctl={chips as unknown as CapControl} />);
    expect(h.match(/aria-disabled="true"/g)).toHaveLength(2);
    expect(h.match(/title="Show the scanner bed first"/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
