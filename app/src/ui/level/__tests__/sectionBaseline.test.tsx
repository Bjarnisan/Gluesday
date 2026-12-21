/**
 * The run-time net of the level kit: a panels/controls `Section` without a `level` renders BYTE-IDENTICAL markup to the
 * Section from before the kit landed (docs/SIMPLE_INTERFACE.md, amendment A1 and the rollout note of section 4).
 *
 * `sectionBaseline.json` was recorded from the Section of the commit before the level kit, BEFORE controls.tsx was
 * edited (cases below, static markup, empty fold storage unless the case stores one). It also covers the `useId`
 * values inside the body (a probe child), so the tree around the children has not moved either.
 *
 * Re-record only on purpose (a kit change of Panel / PaperSheet markup): run with RECORD_SECTION_BASELINE=1 and review
 * the diff of the json. Never re-record to make a Section change pass.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { Fragment, useId, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const storage = (() => {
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
})();

import { Section as DeclaredSection } from '../../panels/controls';
import { Button, Slider } from '../../kit';
import baseline from './sectionBaseline.json';

/** The old call shape: the types ask for a level now, the run time must still take a Section without one. */
const Section = DeclaredSection as unknown as (p: Omit<Parameters<typeof DeclaredSection>[0], 'level'>) => ReactElement;

function Probe(props: { name: string }) {
  const id = useId();
  return <i data-probe={props.name} data-id={id} />;
}
const noop = () => {};

interface Case {
  name: string;
  store?: Record<string, string>;
  el: () => ReactElement;
}

/** The cases. Each is a Section WITHOUT a level (the legacy call shape), with children that exercise the tree. */
export const CASES: Case[] = [
  { name: 'plain title string, one child', el: () => <Section title="Cut"><p>body</p></Section> },
  {
    name: 'collapsible, several children incl. a probe, a slider and a label-less button',
    el: () => (
      <Section title="Paper" id="paper" collapsible>
        <Probe name="a" />
        <Slider label="Wrinkles" fx="wrinkles" value={0.3} min={0} max={1} onChange={noop} />
        <Button onClick={noop} title="Nameless">{null}</Button>
        <Probe name="b" />
      </Section>
    ),
  },
  { name: 'defaultCollapsed folds', el: () => <Section title="Glue" id="glue" collapsible defaultCollapsed><Probe name="x" /></Section> },
  {
    name: 'defaultCollapsed with a stored open choice',
    store: { 'pp-collapsed:glue': '0' },
    el: () => <Section title="Glue" id="glue" collapsible defaultCollapsed><Probe name="x" /></Section>,
  },
  {
    name: 'stored fold wins over no default',
    store: { 'pp-collapsed:cut': '1' },
    el: () => <Section title="Cut" id="cut" collapsible><Probe name="x" /></Section>,
  },
  { name: 'reset button enabled', el: () => <Section title="Cut" id="cut" onReset={noop} canReset><Probe name="x" /></Section> },
  { name: 'reset button disabled, custom label and hint', el: () => <Section title="Look" id="look" onReset={noop} canReset={false} resetLabel="Reset all" resetHint="Back to the style"><Probe name="x" /></Section> },
  { name: 'tone alt with a class', el: () => <Section title="Position" id="position" tone="alt" className="my-extra"><Probe name="x" /></Section> },
  { name: 'tone note, node title, no id', el: () => <Section title={<span>Several <b>pieces</b></span>} tone="note"><p>note</p></Section> },
  {
    name: 'a fragment of children and a nested section',
    el: () => (
      <Section title="Outer" id="outer">
        <Fragment>
          <Probe name="f1" />
          <Probe name="f2" />
        </Fragment>
        <Section title="Inner" id="inner" collapsible>
          <Probe name="n" />
        </Section>
      </Section>
    ),
  },
  { name: 'no children', el: () => <Section title="Empty" id="empty">{null}</Section> },
];

function renderAll(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of CASES) {
    storage.data.clear();
    for (const [k, v] of Object.entries(c.store ?? {})) storage.data.set(k, v);
    out[c.name] = renderToStaticMarkup(c.el());
  }
  storage.data.clear();
  return out;
}

beforeEach(() => storage.data.clear());

describe('Section without a level (the run-time net)', () => {
  it('records on demand', async () => {
    const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
    if (env.RECORD_SECTION_BASELINE !== '1') return;
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { writeFileSync(p: string, d: string): void };
    const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
    const dir = cwd.endsWith('/src') ? cwd : cwd + '/src';
    fs.writeFileSync(`${dir}/ui/level/__tests__/sectionBaseline.json`, JSON.stringify(renderAll(), null, 1) + '\n');
  });

  it('the baseline has every case', () => {
    expect(Object.keys(baseline as Record<string, string>).sort()).toEqual(CASES.map((c) => c.name).sort());
  });

  for (const c of CASES) {
    it(`renders byte-identical markup: ${c.name}`, () => {
      storage.data.clear();
      for (const [k, v] of Object.entries(c.store ?? {})) storage.data.set(k, v);
      const got = renderToStaticMarkup(c.el());
      expect(got).toBe((baseline as Record<string, string>)[c.name]);
    });
  }

  it('the cases really exercise the markup (a body, a fold, a reset button, probes with ids)', () => {
    const all = renderAll();
    const joined = Object.values(all).join('\n');
    expect(joined).toContain('pp-sec-toggle');
    expect(joined).toContain('is-collapsed');
    expect(joined).toContain('↺ Reset to style');
    expect(joined).toMatch(/data-probe="a" data-id="[^"]+"/);
    expect(new Set(Object.values(all)).size).toBe(CASES.length);
  });
});
