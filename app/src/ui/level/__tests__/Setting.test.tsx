/**
 * `Setting` from static markup (docs/SIMPLE_INTERFACE.md section 4): shown = a display:contents wrapper with data-level /
 * data-changed; hidden = nothing at all; the escapes; the fail-safe outside a scope. (Registration into the scope runs in a
 * layout effect, which static rendering never runs: registry.test.ts covers the store it writes to and the headless
 * scripts cover the live chip.)
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LevelOverride } from '../useInterfaceLevel';
import { LevelScope } from '../LevelScope';
import { Setting } from '../Setting';
import { missingDeclarations, resetDeclarationWarnings } from '../warn';
import { readSrc } from './nodeFs';

const html = (el: ReactElement) => renderToStaticMarkup(el);
const at = (level: 'simple' | 'all', node: ReactNode, peeked: string[] = []) => html(<LevelOverride level={level} peeked={peeked}>{node}</LevelOverride>);
const scope = (children: ReactNode) => <LevelScope id="props:paper" title="Paper" level="simple">{children}</LevelScope>;

beforeEach(() => resetDeclarationWarnings({ echo: false }));

/** What the types no longer allow, and the run time must survive: no level. */
const UNDECLARED = {} as { level: 'simple' };

describe('Setting', () => {
  it('shown: a wrapper that adds no box, with data-level (the declared value) and data-changed', () => {
    const h = at('simple', scope(<Setting level="simple" changed><b>Print</b></Setting>));
    expect(h).toBe('<div class="lv-setting" data-level="simple" data-changed="true" data-level-scope="props:paper"><b>Print</b></div>');
  });

  it('data-changed is left out when not changed; data-keep marks a keepWhen row', () => {
    const h = at('all', scope(<Setting level="more" keepWhen><i>x</i></Setting>));
    expect(h).toContain('data-level="more"');
    expect(h).toContain('data-keep="true"');
    expect(h).not.toContain('data-changed');
    expect(at('all', scope(<Setting level="more"><i>x</i></Setting>))).not.toContain('data-keep');
  });

  it('the wrapper is display: contents (level.css), so wrapping a control never moves it', async () => {
    const css = await readSrc('ui/level/level.css');
    expect(/\.lv-setting\b[^{]*\{[^}]*display:\s*contents/.test(css)).toBe(true);
    expect(/\.lv-root\b[^{]*\{[^}]*display:\s*contents/.test(css)).toBe(true);
  });

  it('hidden: renders nothing at all (no wrapper, no children)', () => {
    expect(at('simple', scope(<Setting level="more"><b>Wrinkles</b></Setting>))).toBe('');
    expect(at('simple', scope(<Setting level="all"><b>Dust</b></Setting>))).toBe('');
  });

  it('Simple shows the simple ones in order and hides the rest; All shows every one in the same order', () => {
    const panel = scope(
      <>
        <Setting level="simple"><u>Print</u></Setting>
        <Setting level="more"><u>Age</u></Setting>
        <Setting level="simple"><u>Colour</u></Setting>
        <Setting level="all"><u>Dust</u></Setting>
        <Setting level="more"><u>Wrinkles</u></Setting>
      </>,
    );
    const labels = (h: string) => [...h.matchAll(/<u>([^<]*)<\/u>/g)].map((m) => m[1]);
    expect(labels(at('simple', panel))).toEqual(['Print', 'Colour']);
    expect(labels(at('all', panel))).toEqual(['Print', 'Age', 'Colour', 'Dust', 'Wrinkles']);
  });

  it('an open chip (a peek) shows `more` settings but never `all` ones', () => {
    const panel = scope(
      <>
        <Setting level="more"><u>Age</u></Setting>
        <Setting level="all"><u>Dust</u></Setting>
      </>,
    );
    const h = at('simple', panel, ['props:paper']);
    expect(h).toContain('<u>Age</u>');
    expect(h).not.toContain('Dust');
    // a peek of another scope does nothing here
    expect(at('simple', panel, ['render:mood'])).toBe('');
  });

  it('escape 1, changed: a hidden `all` setting that differs from the style is treated as `more` (revealed by the peek, not before)', () => {
    const panel = scope(<Setting level="all" changed><u>Dust</u></Setting>);
    expect(at('simple', panel)).toBe('');
    const open = at('simple', panel, ['props:paper']);
    expect(open).toContain('<u>Dust</u>');
    expect(open).toContain('data-level="all"'); // it still reports what it declared
    expect(open).toContain('data-changed="true"');
  });

  it('escape 2, keepWhen: stays visible in Simple without a peek', () => {
    expect(at('simple', scope(<Setting level="all" keepWhen><u>Lock</u></Setting>))).toContain('<u>Lock</u>');
    expect(at('simple', scope(<Setting level="more" keepWhen><u>Brush size</u></Setting>))).toContain('<u>Brush size</u>');
    expect(at('simple', scope(<Setting level="all" keepWhen={false}><u>Lock</u></Setting>))).toBe('');
  });

  it('fail-safe: outside any scope a Setting is always shown, whatever it declares', () => {
    for (const level of ['simple', 'more', 'all'] as const) {
      expect(at('simple', <Setting level={level}><i>x</i></Setting>)).toContain('<i>x</i>');
    }
    // and without a LevelOverride (the store's initial state is Simple)
    expect(html(<Setting level="all"><i>x</i></Setting>)).toContain('<i>x</i>');
  });

  it('inside a scope with no level at run time every Setting is shown: a mistake never hides', () => {
    const inert = <LevelScope {...UNDECLARED} id="props:old" title="Old"><Setting level="all"><i>A</i></Setting><Setting level="more"><i>B</i></Setting></LevelScope>;
    const h = at('simple', inert);
    expect(h).toContain('<i>A</i>');
    expect(h).toContain('<i>B</i>');
    expect(h).not.toContain('data-level-scope'); // it has no scope to name
  });

  it('a Setting with no level is simple and is noted once per scope (the types ask for it; the run time survives without)', () => {
    const a = at('simple', scope(<><Setting {...UNDECLARED}><i>one</i></Setting><Setting {...UNDECLARED}><i>two</i></Setting></>));
    expect(a).toContain('<i>one</i>');
    expect(a).toContain('<i>two</i>');
    expect(a).toContain('data-level="simple"');
    expect(missingDeclarations().filter((m) => m.startsWith('setting:'))).toHaveLength(1);
    expect(missingDeclarations().join('\n')).toContain('props:paper');
  });

  it('a Setting with a level adds nothing to the missing declarations', () => {
    at('simple', scope(<Setting level="more"><i>x</i></Setting>));
    expect(missingDeclarations()).toEqual([]);
  });
});
