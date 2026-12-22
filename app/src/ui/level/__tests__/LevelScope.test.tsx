/**
 * LevelScope, the chip and the footnote (docs/SIMPLE_INTERFACE.md sections 3 and 4, A2, A10): a hidden scope renders nothing,
 * the exact words of the chip and its names, the exact footnote strings, markup of the chip / footnote / Section, and the
 * fail-safes. The live behaviour that needs effects (the chip appearing, the peek, the lone row) is in the headless scripts.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Section } from '../../panels/controls';
import { Footnote } from '../LevelRoot';
import { LevelRoot } from '../LevelRoot';
import { LevelScope } from '../LevelScope';
import { MoreSettings, MoreSettingsView } from '../MoreSettings';
import { PeekLink } from '../PeekLink';
import { Setting } from '../Setting';
import { LevelOverride } from '../useInterfaceLevel';
import { missingDeclarations, resetDeclarationWarnings } from '../warn';
import { chipWords, footnoteText, joinNames, moreCount, resetNote, singularNoun } from '../wording';
import { readSrc } from './nodeFs';

const html = (el: ReactElement) => renderToStaticMarkup(el);
const at = (level: 'simple' | 'all', node: ReactNode, peeked: string[] = []) => html(<LevelOverride level={level} peeked={peeked}>{node}</LevelOverride>);
/** The visible text of a piece of markup. */
const text = (h: string) => h.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

beforeEach(() => resetDeclarationWarnings({ echo: false }));

/** What the types no longer allow, and the run time must survive: no level, no id. */
const UNDECLARED = {} as { id: string; level: 'simple' };

describe('LevelScope', () => {
  it('a hidden scope (level all, at Simple) renders nothing: its children never mount', () => {
    const scope = <LevelScope id="props:height" title="Height" level="all"><p>child</p></LevelScope>;
    expect(at('simple', scope)).toBe('');
    expect(at('all', scope)).toBe('<p>child</p>');
  });

  it('a simple scope shows its children at both levels and adds no markup of its own', () => {
    const scope = <LevelScope id="props:paper" title="Paper" level="simple"><p>child</p></LevelScope>;
    expect(at('simple', scope)).toBe('<p>child</p>');
    expect(at('all', scope)).toBe('<p>child</p>');
  });

  it('a scope that has no level at run time is inert (renders its children, nothing else) and is noted once', () => {
    const scope = <LevelScope {...UNDECLARED} id="props:old" title="Old"><p>child</p></LevelScope>;
    expect(at('simple', scope)).toBe('<p>child</p>');
    expect(at('simple', scope)).toBe('<p>child</p>');
    expect(missingDeclarations().filter((m) => m.startsWith('scope-level:props:old'))).toHaveLength(1);
  });

  it('a scope that has no id at run time uses its title and is noted once', () => {
    at('simple', <LevelScope {...UNDECLARED} title="Paper" level="simple"><p>x</p></LevelScope>);
    expect(missingDeclarations().some((m) => m.startsWith('scope-id:Paper'))).toBe(true);
  });

  it('a Setting inside a hidden scope is not rendered either (the whole section is gone)', () => {
    const h = at('simple', <LevelScope id="props:height" title="Height" level="all"><Setting level="simple"><b>Height</b></Setting></LevelScope>);
    expect(h).toBe('');
  });

  it('nested scopes: the nearest one decides', () => {
    const h = at(
      'simple',
      <LevelScope id="outer" title="Outer" level="simple">
        <Setting level="more"><i>hidden</i></Setting>
        <LevelScope title="Inner" id="inner" level="simple">
          <Setting level="simple"><i>kept</i></Setting>
        </LevelScope>
      </LevelScope>,
    );
    expect(h).toContain('kept');
    expect(h).not.toContain('hidden');
    // the inner one is peeked on its own id
    const open = at('simple', <LevelScope id="outer" title="Outer" level="simple"><LevelScope title="Inner" id="inner" level="simple"><Setting level="more"><i>inner more</i></Setting></LevelScope></LevelScope>, ['inner']);
    expect(open).toContain('inner more');
    expect(at('simple', <LevelScope id="outer" title="Outer" level="simple"><LevelScope title="Inner" id="inner" level="simple"><Setting level="more"><i>inner more</i></Setting></LevelScope></LevelScope>, ['outer'])).toBe('');
  });
});

describe('the chip: exact words and names', () => {
  it('moreCount: singular and plural, any noun', () => {
    expect(moreCount(3)).toBe('3 more settings');
    expect(moreCount(2)).toBe('2 more settings');
    expect(moreCount(1)).toBe('1 more setting');
    expect(moreCount(5, 'tools')).toBe('5 more tools');
    expect(moreCount(1, 'tools')).toBe('1 more tool');
    expect(moreCount(4, 'options')).toBe('4 more options');
    expect(singularNoun('settings')).toBe('setting');
    expect(singularNoun('s')).toBe('s');
  });

  it('closed, nothing changed: "3 more settings" / "Show 3 more settings in Paper"', () => {
    expect(chipWords({ count: 3, open: false, title: 'Paper' })).toEqual({ label: '3 more settings', name: 'Show 3 more settings in Paper' });
    expect(chipWords({ count: 1, open: false, title: 'Paper' })).toEqual({ label: '1 more setting', name: 'Show 1 more setting in Paper' });
    expect(chipWords({ count: 5, open: false, title: 'Cutting mat', noun: 'tools' })).toEqual({ label: '5 more tools', name: 'Show 5 more tools in Cutting mat' });
  });

  it('closed, with changes: "3 more settings, 1 changed" / "... 1 of them changed from the style"', () => {
    expect(chipWords({ count: 3, changed: 1, open: false, title: 'Paper' })).toEqual({ label: '3 more settings, 1 changed', name: 'Show 3 more settings in Paper, 1 of them changed from the style' });
    expect(chipWords({ count: 4, changed: 2, open: false, title: 'Cut' })).toEqual({ label: '4 more settings, 2 changed', name: 'Show 4 more settings in Cut, 2 of them changed from the style' });
    expect(chipWords({ count: 3, changed: 0, open: false, title: 'Paper' }).label).toBe('3 more settings');
  });

  it('a dialog has no style to differ from: the name says only that they changed', () => {
    expect(chipWords({ count: 7, changed: 2, open: false, title: 'Make a picture', from: null }).name).toBe('Show 7 more settings in Make a picture, 2 of them changed');
  });

  it('closed, only the section is known to differ (A2): the suffix, never a count of changed settings', () => {
    const w = chipWords({ count: 5, differs: true, open: false, title: 'Camera' });
    expect(w).toEqual({ label: '5 more settings', note: '(differs from the style)', name: 'Show 5 more settings in Camera (differs from the style)' });
    expect(w.label).not.toMatch(/changed/);
    // where the per-field baseline exists the count is the more exact word and wins
    expect(chipWords({ count: 5, changed: 2, differs: true, open: false, title: 'Camera' }).note).toBeUndefined();
  });

  it('open: "Fewer settings" / "Show fewer settings in Paper" (and the same for tools)', () => {
    expect(chipWords({ count: 3, changed: 1, open: true, title: 'Paper' })).toEqual({ label: 'Fewer settings', name: 'Show fewer settings in Paper' });
    expect(chipWords({ count: 5, open: true, title: 'Cutting mat', noun: 'tools' })).toEqual({ label: 'Fewer tools', name: 'Show fewer tools in Cutting mat' });
  });

  it('when the visible words fit inside the name it is label-in-name (closed, unchanged; open)', () => {
    const closed = chipWords({ count: 3, open: false, title: 'Paper' });
    expect(closed.name.includes(closed.label)).toBe(true);
    const open = chipWords({ count: 3, open: true, title: 'Paper' });
    expect(open.name.toLowerCase().includes(open.label.toLowerCase())).toBe(true);
  });

  it('never says "level", and never uses a skill name', () => {
    for (const w of [chipWords({ count: 3, changed: 1, open: false, title: 'Paper' }), chipWords({ count: 3, differs: true, open: false, title: 'Paper' }), chipWords({ count: 3, open: true, title: 'Paper' })]) {
      expect(`${w.label} ${w.note ?? ''} ${w.name}`).not.toMatch(/level|daycare|kindergarten|god-like/i);
    }
  });
});

describe('MoreSettingsView markup', () => {
  const view = (o: Partial<Parameters<typeof MoreSettingsView>[0]> = {}) => html(<MoreSettingsView scopeId="props:paper" words={chipWords({ count: 3, open: false, title: 'Paper' })} open={false} {...o} />);

  it('a real button: 44 px paper chip class, aria-expanded, accessible name, ties to its scope, exempt chrome', () => {
    const h = view();
    expect(h).toMatch(/^<div class="lv-more-wrap" data-level-chrome="chip"><button type="button" class="pk-btn pk-btn-chip pk-size-lg lv-more "/);
    expect(h).toContain('aria-expanded="false"');
    expect(h).toContain('aria-label="Show 3 more settings in Paper"');
    expect(h).toContain('data-level-chip="props:paper"');
    expect(h).toContain('<span class="lv-more-main">3 more settings</span>');
    expect(h).not.toContain('aria-controls'); // the revealed rows are interleaved in All order
    expect(h).toContain('--chip-clip:polygon(');
  });

  it('open: aria-expanded true, "Fewer settings", the same element (is-open)', () => {
    const h = view({ open: true, words: chipWords({ count: 3, open: true, title: 'Paper' }) });
    expect(h).toContain('aria-expanded="true"');
    expect(h).toContain('aria-label="Show fewer settings in Paper"');
    expect(text(h)).toContain('Fewer settings');
    expect(h).toContain('is-open');
  });

  it('with changes, and with a differing section', () => {
    expect(view({ words: chipWords({ count: 3, changed: 1, open: false, title: 'Paper' }) })).toContain('<span class="lv-more-main">3 more settings, 1 changed</span>');
    const d = view({ words: chipWords({ count: 5, differs: true, open: false, title: 'Camera' }) });
    expect(text(d)).toContain('5 more settings (differs from the style)');
    expect(d).toContain('aria-label="Show 5 more settings in Camera (differs from the style)"');
  });

  it('contains: muted under the count while closed and in the tooltip; gone when open', () => {
    const c = view({ contains: 'shape, quality, how many' });
    expect(c).toContain('<span class="lv-more-sub">shape, quality, how many</span>');
    expect(c).toContain('title="Show 3 more settings in Paper. shape, quality, how many"');
    expect(view({ contains: 'shape, quality', open: true, words: chipWords({ count: 3, open: true, title: 'Paper' }) })).not.toContain('lv-more-sub');
    expect(view()).not.toContain('lv-more-sub');
  });

  it('recap: one quiet line while closed (and the chip is described by it); not while open', () => {
    const r = view({ recap: 'Cut-out ready, Square, Fast, 2 pictures' });
    expect(r).toContain('<p class="lv-recap"');
    expect(text(r)).toContain('Cut-out ready, Square, Fast, 2 pictures');
    const id = /aria-describedby="([^"]+)"/.exec(r)?.[1];
    expect(id).toBeTruthy();
    expect(r).toContain(`id="${id}"`);
    const open = view({ recap: 'x', open: true, words: chipWords({ count: 3, open: true, title: 'Paper' }) });
    expect(open).not.toContain('lv-recap');
    expect(open).not.toContain('aria-describedby');
  });

  it('the hand-cut outline is seeded from the scope id: stable for one, different for another', () => {
    expect(view()).toBe(view());
    expect(view()).not.toBe(view({ scopeId: 'props:cut' }).replace('props:cut', 'props:paper'));
  });

  it('MoreSettings outside a scope, in an inert one, or with nothing hidden renders nothing', () => {
    expect(html(<MoreSettings />)).toBe('');
    expect(at('simple', <LevelScope {...UNDECLARED} id="x" title="X"><MoreSettings /></LevelScope>)).toBe('');
    expect(at('simple', <LevelScope id="x" title="X" level="simple" chip="manual"><MoreSettings /></LevelScope>)).toBe(''); // nothing registered
  });
});

describe('the panel footnote: exact strings', () => {
  const sec = (title: string, changed = false) => ({ title, changed });

  it('whole sections hidden', () => {
    expect(footnoteText({ sections: [sec('Glue'), sec('Height')], settings: false })).toBe('Not shown here: Glue and Height.');
    expect(footnoteText({ sections: [sec('Height')], settings: false })).toBe('Not shown here: Height.');
    expect(footnoteText({ sections: [sec('Paper'), sec('Glue'), sec('Height')], settings: false })).toBe('Not shown here: Paper, Glue and Height.');
  });

  it('a changed hidden section says so', () => {
    expect(footnoteText({ sections: [sec('Glue'), sec('Height', true)], settings: false })).toBe('Not shown here: Glue and Height (changed).');
  });

  it('only `all` settings hidden', () => {
    expect(footnoteText({ sections: [], settings: true })).toBe('A few more settings are only in All settings.');
  });

  it('both', () => {
    expect(footnoteText({ sections: [sec('Paper'), sec('Height')], settings: true })).toBe('Not shown here: Paper and Height, and a few more settings.');
  });

  it('nothing hidden: no footnote at all', () => {
    expect(footnoteText({ sections: [], settings: false })).toBe('');
  });

  it('joinNames', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['A'])).toBe('A');
    expect(joinNames(['A', 'B'])).toBe('A and B');
    expect(joinNames(['A', 'B', 'C', 'D'])).toBe('A, B, C and D');
  });

  it('Footnote markup: the sentence, then the 44 px button "Show all settings"', () => {
    const h = html(<Footnote data={{ sections: [{ title: 'Glue', changed: false }, { title: 'Height', changed: false }], settings: false }} />);
    expect(h).toContain('class="lv-footnote"');
    expect(h).toContain('data-level-chrome="footnote"');
    expect(h).toContain('<p class="lv-footnote-text">Not shown here: Glue and Height.</p>');
    expect(h).toMatch(/<button type="button" class="pk-btn pk-btn-chip pk-size-lg\s+lv-footnote-btn[^"]*"[^>]*>.*Show all settings.*<\/button>/);
    expect(h.indexOf('lv-footnote-text')).toBeLessThan(h.indexOf('Show all settings'));
  });

  it('the name of a hidden section is a link that opens it in place; "(changed)" is part of the link, and the sentence reads the same', () => {
    const h = html(<Footnote data={{ sections: [{ title: 'Glue', changed: false, opens: 'glue' }, { title: 'Height', changed: true, opens: 'height' }], settings: false }} />);
    expect(h).toMatch(/<button type="button" class="lv-peek-link" data-level-open="glue" title="Show Glue here\.">Glue<\/button>/);
    expect(h).toMatch(/<button type="button" class="lv-peek-link" data-level-open="height" title="Height was changed on this card\. Show it here\.">Height \(changed\)<\/button>/);
    expect(h.replace(/<[^>]*>/g, '')).toMatch(/^Not shown here: Glue and Height \(changed\)\./);
  });

  it('LevelRoot: the wrapper carries data-level-root, and with nothing registered (static markup) there is no footnote', () => {
    const h = at('simple', <LevelRoot id="props"><p>panel</p></LevelRoot>);
    expect(h).toBe('<div class="lv-root" data-level-root="props"><p>panel</p></div>');
  });
});

describe('the reset note (section 5): said only when hidden changed settings exist', () => {
  it('words', () => {
    expect(resetNote(0)).toBe('');
    expect(resetNote(1)).toBe('This also resets 1 changed setting that Simple does not show.');
    expect(resetNote(2)).toBe('This also resets 2 changed settings that Simple does not show.');
  });
});

describe('Section (panels/controls.tsx) with a declared level', () => {
  const panel = (level: 'simple' | 'all') => (
    <Section title="Paper" id="paper" level={level} collapsible>
      <Setting level="simple"><u>Print</u></Setting>
      <Setting level="more"><u>Age</u></Setting>
      <Setting level="all"><u>Dust</u></Setting>
    </Section>
  );

  it('level all: no frame at all in Simple (not even an empty panel), the whole section in All', () => {
    expect(at('simple', panel('all'))).toBe('');
    const all = at('all', panel('all'));
    expect(all).toContain('pp-section');
    expect(all).toContain('<u>Dust</u>');
  });

  it('level simple: the frame, the simple rows at Simple, every row at All, in the same order, caret intact', () => {
    const s = at('simple', panel('simple'));
    expect(s).toContain('pp-section');
    expect(s).toContain('pp-sec-toggle');
    expect([...s.matchAll(/<u>([^<]*)<\/u>/g)].map((m) => m[1])).toEqual(['Print']);
    const a = at('all', panel('simple'));
    expect([...a.matchAll(/<u>([^<]*)<\/u>/g)].map((m) => m[1])).toEqual(['Print', 'Age', 'Dust']);
  });

  it('a declared section has no chip in static markup (nothing has registered yet) and no "differs" text', () => {
    expect(at('simple', panel('simple'))).not.toContain('lv-more');
  });

  it('a Section with no level does not warn about the id when it has one, and warns once about the level', () => {
    at('simple', <Section {...UNDECLARED} title="Cut" id="cut"><p>x</p></Section>);
    at('simple', <Section {...UNDECLARED} title="Cut" id="cut"><p>x</p></Section>);
    expect(missingDeclarations().filter((m) => m.startsWith('scope-level:cut'))).toHaveLength(1);
    expect(missingDeclarations().some((m) => m.startsWith('scope-id'))).toBe(false);
  });

  it('a Section with no level shows its Settings whatever they declare (nothing hides yet)', () => {
    const h = at('simple', <Section {...UNDECLARED} title="Cut" id="cut2"><Setting level="all"><u>Dust</u></Setting></Section>);
    expect(h).toContain('<u>Dust</u>');
  });

  it('a Section with chip="none" and one with chip="manual" both keep the plain structure', () => {
    for (const chip of ['none', 'manual'] as const) {
      const h = at('simple', <Section title="Cut" id="cut" level="simple" chip={chip}><Setting level="simple"><u>Skill</u></Setting></Section>);
      expect(h).toContain('<u>Skill</u>');
      expect(h).not.toContain('lv-more');
    }
  });
});

describe('a section opened from the footnote (level all, its id peeked)', () => {
  const height = (
    <Section title="Height" id="height" level="all" collapsible defaultCollapsed>
      <Setting level="simple"><i>row</i></Setting>
      <Setting level="more"><i>second</i></Setting>
    </Section>
  );
  const opened = html(<LevelOverride level="simple" peeked={['height']}>{height}</LevelOverride>);

  it('is drawn at Simple with every row, unfolded and without a caret (there is one way to close it)', () => {
    expect(opened).toContain('<i>row</i>');
    expect(opened).toContain('<i>second</i>');
    expect(opened).not.toContain('is-collapsed');
    expect(opened).not.toContain('pp-caret');
  });
  it('ends in one button that puts it away', () => {
    expect(opened).toMatch(/aria-expanded="true" aria-label="Hide Height"/);
  });
  it('another id does not open it, and at All it is the plain section', () => {
    expect(html(<LevelOverride level="simple" peeked={['glue']}>{height}</LevelOverride>)).toBe('');
    expect(at('all', height)).not.toContain('Hide Height');
  });
});

describe('a folded section still says that it holds changes', () => {
  const fold = (canReset: boolean) => at('simple', <Section title="Glue" id="glue2" level="simple" collapsible defaultCollapsed onReset={() => {}} canReset={canReset}><Setting level="simple"><i>x</i></Setting></Section>);
  it('"(changed)" beside the title only when something differs from the style', () => {
    expect(fold(true)).toMatch(/lv-fold-note[^>]*>\s*\(changed\)/);
    expect(fold(false)).not.toContain('lv-fold-note');
  });
});

describe('PeekLink (a reason that names a hidden cause carries a link that opens that scope)', () => {
  it('Simple: a real button written as a link, tied to the scope it opens', () => {
    const h = at('simple', <PeekLink scope="render:mood">change in Mood</PeekLink>);
    expect(h).toBe('<button type="button" class="lv-peek-link" data-level-peek-link="render:mood">change in Mood</button>');
  });

  it('All: the cause is already on screen, so no link', () => {
    expect(at('all', <PeekLink scope="render:mood">change in Mood</PeekLink>)).toBe('');
  });

  it('is a 44 px target', async () => {
    const css = await readSrc('ui/level/level.css');
    expect(/\.lv-peek-link\s*\{[^}]*min-height:\s*44px/.test(css)).toBe(true);
  });
});